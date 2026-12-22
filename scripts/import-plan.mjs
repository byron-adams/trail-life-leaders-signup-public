#!/usr/bin/env node
// Import a meeting-plan CSV (sync script's format) into D1. Idempotent.
//   node scripts/import-plan.mjs <plan.csv> --local     # local D1 (wrangler pages dev state)
//   node scripts/import-plan.mjs <plan.csv> --remote    # deployed D1 (only after Example Leader approves)
//   node scripts/import-plan.mjs <plan.csv> --sql-only  # just write the SQL file
// Upserts meetings by date and roles by (date, slot type). Never changes a slot's leader;
// only adds open slots until each role has at least `slots needed`.
// Columns used: date, meeting status, start, end, location, program group, branch, step number,
// step name, Connect activity name, leader slot type, slots needed, current signup, source, notes.
// A short plan with only date, branch, step, notes also works (one 'lesson' + one 'games' slot).
import { noExample CampLocation, noExample CampText } from './no-camp-arnold.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

const [csvPath, mode = '--local', ...extra] = process.argv.slice(2); // extra args go to wrangler (e.g. --persist-to DIR)
if (!csvPath) { console.error('usage: import-plan.mjs <plan.csv> [--local|--remote|--sql-only]'); process.exit(1); }

function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); f = ''; if (row.some(v => v !== '')) rows.push(row); row = [];
    } else f += c;
  }
  row.push(f); if (row.some(v => v !== '')) rows.push(row);
  const head = rows.shift().map(h => h.trim().toLowerCase());
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

const s = v => (v === null || v === undefined || v === '') ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`;
const slug = v => v.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const slotType = v => /lesson/i.test(v) ? 'lesson' : /activity/i.test(v) ? 'activity'
  : /game/i.test(v) ? 'games' : /ceremon/i.test(v) ? 'ceremony' : slug(v);
const kindOf = v => !v ? 'meeting' : /^no meeting/i.test(v) ? 'no_meeting' : slug(v);
// Only a value explicitly tagged "(SignUpGenius)" with a single name is treated as a sign-up.
const sugName = v => { const m = /^([^;:()]+?)\s*\(SignUpGenius\)$/i.exec(v || ''); return m && !/conflict/i.test(v) ? m[1].trim() : null; };

// Example Leader (Nov 30, 2026, t173u/t174u): Navigators & Adventurers plan differently — never create their sign-up rows.
const SKIP_GROUPS = /navigators|adventurers/i;
const SKIP_TYPES = new Set(['activity']);

// Example Leader (Nov 30, 2026, 8:17 PM): there are no Example Camp meeting locations any more. Any Example Camp location
// (including the old Dec 3 "CONFLICT: … Example Camp" text) becomes EBC, and sentences about Example Camp are
// dropped from role notes, so a re-import of sync script's plan can't bring it back.

const rows = parseCSV(readFileSync(csvPath, 'utf8'));
for (const r of rows) { r.location = noExample CampLocation(r.location); r.notes = noExample CampText(r.notes); }
const out = [];
const seenMeeting = new Set();
let stats = { meetings: 0, roles: 0, historical: 0 };
for (const r of rows) {
  const date = r.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { console.error('skip row without ISO date:', date); continue; }
  const kind = kindOf(r['meeting status']);
  const status = /proposed/i.test(r['meeting status'] || '') || /proposed\s*-\s*Example Leader to confirm/i.test(r.source || '') ? 'proposed' : 'confirmed';
  const M = `(SELECT id FROM meetings WHERE date=${s(date)})`;
  if (!seenMeeting.has(date)) {
    seenMeeting.add(date); stats.meetings++;
    out.push(`INSERT INTO meetings(date,kind,status,start_time,end_time,location,notes) VALUES(${s(date)},${s(kind)},${s(status)},${s(r.start)},${s(r.end)},${s(r.location)},${s(kind === 'no_meeting' ? r.notes : null)})
  ON CONFLICT(date) DO UPDATE SET kind=excluded.kind, status=excluded.status, start_time=excluded.start_time, end_time=excluded.end_time, location=excluded.location, notes=COALESCE(excluded.notes, meetings.notes);`);
  } else if (status === 'proposed') {
    out.push(`UPDATE meetings SET status='proposed' WHERE date=${s(date)};`);
  }
  // Rows that carry a slot: full format has 'leader slot type'; short format (date,branch,step,notes) gets lesson + games.
  const types = 'leader slot type' in r ? (r['leader slot type'] ? [r['leader slot type']] : [])
    : (kind === 'no_meeting' ? [] : ['lesson', 'games']);
  for (const t of types) {
    const st = slotType(t);
    if (SKIP_TYPES.has(st) || SKIP_GROUPS.test(r['program group'] || '')) { stats.skipped = (stats.skipped || 0) + 1; continue; }
    const needed = /^\d+$/.test(r['slots needed'] ?? '1') ? Number(r['slots needed'] ?? 1) : null;
    const cur = r['current signup'] || '';
    const hist = sugName(cur);
    const note = (!cur || /^open$/i.test(cur) || hist) ? null : cur;
    const isShort = !('leader slot type' in r);
    const branch = isShort && st === 'games' ? null : r.branch;
    const stepNo = r['step number'] ?? null;
    const stepName = isShort ? (st === 'games' ? null : r.step) : r['step name'];
    stats.roles++;
    out.push(`INSERT INTO roles(meeting_id,slot_type,plan_status,program_group,branch,step_number,step_name,connect_activity_name,slots_needed,plan_signup_note,source,notes)
  VALUES(${M},${s(st)},${s(status)},${s(r['program group'])},${s(branch)},${s(stepNo)},${s(stepName)},${s(r['connect activity name'])},${needed === null ? 'NULL' : needed},${s(note)},${s(r.source)},${s(r.notes)})
  ON CONFLICT(meeting_id,slot_type) DO UPDATE SET plan_status=excluded.plan_status, program_group=excluded.program_group, branch=excluded.branch, step_number=excluded.step_number, step_name=excluded.step_name, connect_activity_name=excluded.connect_activity_name, slots_needed=excluded.slots_needed, plan_signup_note=CASE WHEN EXISTS (SELECT 1 FROM slots x WHERE x.role_id=roles.id AND x.leader_id IS NOT NULL) THEN roles.plan_signup_note ELSE excluded.plan_signup_note END, source=excluded.source, notes=excluded.notes;`);
    const R = `(SELECT id FROM roles WHERE meeting_id=${M} AND slot_type=${s(st)})`;
    if (hist) {
      stats.historical++;
      out.push(`INSERT INTO slots(meeting_id,role_id,role,historical,historical_name)
  SELECT ${M},${R},${s(st)},1,${s(hist)} WHERE NOT EXISTS (SELECT 1 FROM slots WHERE role_id=${R} AND historical=1 AND historical_name=${s(hist)});`);
    }
    for (let k = 1; k <= (needed ?? 0); k++) {
      out.push(`INSERT INTO slots(meeting_id,role_id,role) SELECT ${M},${R},${s(st)} WHERE (SELECT count(*) FROM slots WHERE role_id=${R}) < ${k};`);
    }
  }
}
mkdirSync('.import', { recursive: true });
const sqlFile = `.import/${basename(csvPath, '.csv')}.sql`;
writeFileSync(sqlFile, out.join('\n') + '\n');
console.log(`wrote ${sqlFile}:`, stats);
if (mode === '--sql-only') process.exit(0);
if (mode !== '--local' && mode !== '--remote') { console.error('mode must be --local, --remote or --sql-only'); process.exit(1); }
execFileSync('npx', ['wrangler', 'd1', 'execute', 'troop-leaders', mode, '--file', sqlFile, ...(mode === '--remote' ? ['-y'] : []), ...extra], { stdio: 'inherit' });
