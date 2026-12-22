#!/usr/bin/env node
// Import adult leaders (name,email CSV) into D1 `leaders` and build the Cloudflare Access allow list.
//   node scripts/import-roster.mjs <roster.csv> --dry-run                 # default: validate + write files, change nothing
//   node scripts/import-roster.mjs <roster.csv> --apply [--deactivate-missing]
// --apply: upserts leaders into REMOTE D1, then updates the Access policy (app-scoped) so it allows
//   leader@example.com + every roster email. The policy update needs CF_ACCESS_API_TOKEN in the
//   environment (API token with "Access: Apps and Policies Edit"); without it the script writes
//   .import/access-policy.json and you apply that body with the Cloudflare connector:
//   PUT /accounts/<YOUR_CLOUDFLARE_ACCOUNT_ID>/access/apps/<YOUR_CLOUDFLARE_ACCESS_APP_ID>/policies/9ad569f9-cd3d-4331-b3ce-e32592be44bf
// Never prints the token. Emails are lower-cased and de-duplicated; bad rows are reported and skipped.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const ACCOUNT = '<YOUR_CLOUDFLARE_ACCOUNT_ID>';
const APP = process.env.CLOUDFLARE_ACCESS_APP_ID || 'REPLACE_WITH_ACCESS_APP_ID';
const POLICY = '9ad569f9-cd3d-4331-b3ce-e32592be44bf';
const ALWAYS = ['leader@example.com'];

const [csvPath, ...flags] = process.argv.slice(2);
const apply = flags.includes('--apply'), deactivate = flags.includes('--deactivate-missing');
if (!csvPath) { console.error('usage: import-roster.mjs <roster.csv> [--dry-run|--apply] [--deactivate-missing]'); process.exit(1); }

function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(v => v.trim() !== '')) rows.push(row); row = []; }
    else f += c;
  }
  row.push(f); if (row.some(v => v.trim() !== '')) rows.push(row);
  const head = rows.shift().map(h => h.trim().toLowerCase().replace(/^\ufeff/, ''));
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
const s = v => `'${String(v).replace(/'/g, "''")}'`;
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i;

const leaders = new Map(), problems = [];
for (const [i, r] of parseCSV(readFileSync(csvPath, 'utf8')).entries()) {
  const name = (r.name || [r.first_name, r.last_name].filter(Boolean).join(' ')).replace(/\s+/g, ' ').trim();
  const email = (r.email || '').toLowerCase();
  if (!name || !EMAIL.test(email)) { problems.push(`row ${i + 2}: missing name or bad email`); continue; }
  if (leaders.has(email)) { problems.push(`row ${i + 2}: duplicate email (kept first)`); continue; }
  leaders.set(email, name);
}
const sql = [...leaders].map(([email, name]) =>
  `INSERT INTO leaders(name,email,active) VALUES(${s(name)},${s(email)},1) ON CONFLICT(email) DO UPDATE SET name=excluded.name, active=1;`);
if (deactivate && leaders.size) sql.push(`UPDATE leaders SET active=0 WHERE lower(email) NOT IN (${[...leaders.keys(), ...ALWAYS].map(s).join(',')});`);
const allow = [...new Set([...ALWAYS, ...leaders.keys()])].sort();
const policy = { name: 'Leaders: roster emails', decision: 'allow', include: allow.map(email => ({ email: { email } })), precedence: 1 };

mkdirSync('.import', { recursive: true });
writeFileSync('.import/leaders.sql', sql.join('\n') + '\n');
writeFileSync('.import/access-policy.json', JSON.stringify(policy, null, 2) + '\n');
console.log(`${apply ? 'APPLY' : 'DRY RUN'}: ${leaders.size} leaders, ${problems.length} skipped rows, Access allow list = ${allow.length} emails (includes ${ALWAYS.join(', ')})`);
for (const p of problems) console.log('  skipped', p);
console.log('wrote .import/leaders.sql and .import/access-policy.json');
if (!apply) { console.log('No changes made. Re-run with --apply to load D1 and update the Access policy.'); process.exit(0); }
if (!leaders.size) { console.error('nothing to apply'); process.exit(1); }

execFileSync('npx', ['wrangler', 'd1', 'execute', 'troop-leaders', '--remote', '-y', '--file', '.import/leaders.sql'], { stdio: 'inherit' });
const token = process.env.CF_ACCESS_API_TOKEN;
if (!token) {
  console.log(`D1 done. Access policy NOT changed (no CF_ACCESS_API_TOKEN). Apply .import/access-policy.json with the Cloudflare connector:\n  PUT /accounts/${ACCOUNT}/access/apps/${APP}/policies/${POLICY}`);
  process.exit(0);
}
const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/access/apps/${APP}/policies/${POLICY}`, {
  method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(policy),
});
const out = await res.json().catch(() => ({}));
if (!res.ok || !out.success) { console.error('Access policy update FAILED:', res.status, JSON.stringify(out.errors || [])); process.exit(1); }
console.log(`Access policy updated: ${out.result.include.length} emails allowed.`);
