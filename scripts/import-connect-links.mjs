#!/usr/bin/env node
// Load Trail Life Connect document links into D1. Idempotent; never touches slots/claims.
//   node scripts/import-connect-links.mjs <connect-doc-links.csv> --local|--remote|--sql-only [--only 2026-12-03,2026-12-10] [wrangler args…]
// CSV columns: date, event_url, program_level, branch, step_text, doc1_url, doc1_kind, doc2_url, doc2_kind
// - doc kinds: "activity plan" -> roles.activity_plan_url, "helps" -> roles.helps_url (lesson role of that date)
// - event_url -> meetings.connect_event_url
// - Relative URLs (/getdoc/…) get https://www.traillifeconnect.com prefixed. Only traillifeconnect.com URLs are accepted.
// - A blank value never clears an existing URL; a new value fills a blank or replaces the old URL.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const csvPath = args[0], mode = args[1] || '--local';
let only = null; const extra = [];
for (let i = 2; i < args.length; i++) {
  if (args[i] === '--only') only = new Set(args[++i].split(',').map(s => s.trim()));
  else extra.push(args[i]);
}
if (!csvPath) { console.error('usage: import-connect-links.mjs <csv> [--local|--remote|--sql-only] [--only dates]'); process.exit(1); }

function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(v => v !== '')) rows.push(row); row = []; }
    else f += c;
  }
  row.push(f); if (row.some(v => v !== '')) rows.push(row);
  const head = rows.shift().map(h => h.trim().toLowerCase());
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
const BASE = 'https://www.traillifeconnect.com';
function connectUrl(v) {
  if (!v) return null;
  const u = new URL(v.startsWith('/') ? BASE + v : v);
  if (u.protocol !== 'https:' || u.hostname !== 'www.traillifeconnect.com') throw new Error(`not a Connect URL: ${v}`);
  return u.toString();
}
const s = v => v == null ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`;

const out = []; const stats = { dates: 0, events: 0, activity_plan: 0, helps: 0 };
for (const r of parseCSV(readFileSync(csvPath, 'utf8'))) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || (only && !only.has(r.date))) continue;
  stats.dates++;
  const M = `(SELECT id FROM meetings WHERE date=${s(r.date)})`;
  const ev = connectUrl(r.event_url);
  if (ev) { stats.events++; out.push(`UPDATE meetings SET connect_event_url=${s(ev)} WHERE date=${s(r.date)};`); }
  const docs = {};
  for (const n of [1, 2]) {
    const url = connectUrl(r[`doc${n}_url`]), kind = (r[`doc${n}_kind`] || '').toLowerCase();
    if (!url) continue;
    if (/activity/.test(kind)) docs.activity_plan_url = url;
    else if (/help/.test(kind)) docs.helps_url = url;
    else console.error(`skip unknown doc kind "${kind}" on ${r.date}`);
  }
  for (const [col, url] of Object.entries(docs)) {
    stats[col === 'activity_plan_url' ? 'activity_plan' : 'helps']++;
    out.push(`UPDATE roles SET ${col}=${s(url)} WHERE slot_type='lesson' AND meeting_id=${M};`);
  }
}
mkdirSync('.import', { recursive: true });
const sqlFile = '.import/connect-links.sql';
writeFileSync(sqlFile, out.join('\n') + '\n');
console.log(`wrote ${sqlFile}:`, stats);
if (mode === '--sql-only' || !out.length) process.exit(0);
if (mode !== '--local' && mode !== '--remote') { console.error('mode must be --local, --remote or --sql-only'); process.exit(1); }
execFileSync('npx', ['wrangler', 'd1', 'execute', 'troop-leaders', mode, '--file', sqlFile, ...(mode === '--remote' ? ['-y'] : []), ...extra], { stdio: 'inherit' });
