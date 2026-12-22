#!/usr/bin/env node
// Load info-only troop events into D1. Idempotent; never touches meetings, roles, slots, or claims.
//   node scripts/import-events.mjs <events.csv> --local|--remote|--sql-only [wrangler args…]
// CSV columns: date, end_date, title, kind, start_time, end_time, location, connect_event_url, notes, source
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const csvPath = args[0], mode = args[1] || '--local';
const extra = args.slice(2);
if (!csvPath) { console.error('usage: import-events.mjs <csv> [--local|--remote|--sql-only]'); process.exit(1); }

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
const s = v => (v == null || v === '') ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`;
const KINDS = new Set(['hit_the_trail', 'campout', 'service', 'court_of_honor', 'event']);

const out = []; let n = 0;
for (const r of parseCSV(readFileSync(csvPath, 'utf8'))) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !r.title) continue;
  const kind = KINDS.has(r.kind) ? r.kind : 'event';
  const endDate = /^\d{4}-\d{2}-\d{2}$/.test(r.end_date || '') ? r.end_date : null;
  const url = connectUrl(r.connect_event_url);
  n++;
  out.push(`INSERT INTO events(date,end_date,title,kind,start_time,end_time,location,connect_event_url,notes,source)
  VALUES(${s(r.date)},${s(endDate)},${s(r.title)},${s(kind)},${s(r.start_time)},${s(r.end_time)},${s(r.location)},${s(url)},${s(r.notes)},${s(r.source)})
  ON CONFLICT(date,title) DO UPDATE SET
    end_date=excluded.end_date, kind=excluded.kind, start_time=excluded.start_time, end_time=excluded.end_time,
    location=excluded.location, notes=excluded.notes, source=excluded.source,
    connect_event_url=COALESCE(excluded.connect_event_url, events.connect_event_url);`);
}

mkdirSync('.import', { recursive: true });
const sqlFile = '.import/events.sql';
writeFileSync(sqlFile, out.join('\n') + '\n');
console.log(`wrote ${sqlFile}: ${n} events`);
if (mode === '--sql-only' || !out.length) process.exit(0);
if (mode !== '--local' && mode !== '--remote') { console.error('mode must be --local, --remote or --sql-only'); process.exit(1); }
execFileSync('npx', ['wrangler', 'd1', 'execute', 'troop-leaders', mode, '--file', sqlFile, ...(mode === '--remote' ? ['-y'] : []), ...extra], { stdio: 'inherit' });
