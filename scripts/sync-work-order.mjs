#!/usr/bin/env node
// Connect sync work order (remote D1). HARD RULE: never click Connect notify icons or message families.
//   node scripts/sync-work-order.mjs                 # list unsynced rows (table + .import/sync-work-order.json)
//   node scripts/sync-work-order.mjs --mark 12,15    # after the browser confirms Connect shows the change, mark those slots synced
//   add --local to use local D1 instead of remote (extra args such as --persist-to DIR go to wrangler)
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const args = process.argv.slice(2);
const where = args.includes('--local') ? '--local' : '--remote';
const mi = args.indexOf('--mark');
const extra = args.filter((a, i) => a !== '--local' && i !== mi && i !== mi + 1); // e.g. --persist-to DIR
const d1 = sql => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'troop-leaders', where, '--json', ...extra, '--command', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].results;

const PENDING = `s.role<>'activity' AND s.historical=0 AND s.updated_at IS NOT NULL AND (s.synced_at IS NULL OR s.synced_at < s.updated_at)`;

if (mi >= 0) {
  const ids = (args[mi + 1] || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
  if (!ids.length) { console.error('usage: --mark <slot_id,slot_id,…>'); process.exit(1); }
  const before = d1(`SELECT s.id FROM slots s WHERE s.id IN (${ids.join(',')}) AND ${PENDING}`).map(r => r.id);
  const skipped = ids.filter(id => !before.includes(id));
  const now = new Date().toISOString();
  d1(`UPDATE slots SET synced_at='${now}', synced_leader_id=leader_id WHERE id IN (${ids.join(',')}) AND role<>'activity' AND historical=0 AND updated_at IS NOT NULL AND (synced_at IS NULL OR synced_at < updated_at)`);
  const left = d1(`SELECT s.id FROM slots s WHERE s.id IN (${ids.join(',')}) AND ${PENDING}`);
  console.log(`marked synced at ${now}: ${before.join(', ') || '(none)'}${skipped.length ? ` — not pending, left alone: ${skipped.join(', ')}` : ''}${left.length ? ` — still pending: ${left.map(r => r.id).join(', ')}` : ''}`);
  process.exit(left.length ? 1 : 0);
}

const rows = d1(`SELECT s.id AS slot_id, m.date, m.connect_event_url, r.slot_type AS role, r.program_group AS level,
    trim(COALESCE(r.branch,'') || CASE WHEN r.step_number IS NOT NULL AND r.step_number NOT IN ('','TBD') THEN ' · Step ' || r.step_number ELSE '' END
      || CASE WHEN r.step_name IS NOT NULL AND r.step_name NOT IN ('','TBD') THEN ' · ' || r.step_name ELSE '' END) AS branch_step,
    CASE WHEN s.leader_id IS NOT NULL THEN 'claim' ELSE 'unclaim' END AS action,
    l.name AS leader, pl.name AS remove_from_connect, s.updated_at
  FROM slots s JOIN meetings m ON m.id=s.meeting_id JOIN roles r ON r.id=s.role_id
  LEFT JOIN leaders l ON l.id=s.leader_id LEFT JOIN leaders pl ON pl.id=s.synced_leader_id AND (s.leader_id IS NULL OR s.leader_id<>s.synced_leader_id)
  WHERE ${PENDING} ORDER BY m.date, r.id, s.id`);
mkdirSync('.import', { recursive: true });
writeFileSync('.import/sync-work-order.json', JSON.stringify(rows, null, 2) + '\n');
console.log('HARD RULE: never click Connect notify icons or message families. Update only the event Activity Plan.');
if (!rows.length) { console.log('Nothing to sync.'); process.exit(0); }
for (const r of rows) {
  console.log(`\n#${r.slot_id}  ${r.date}  ${r.action.toUpperCase()}  ${r.role} — ${r.level || ''}`);
  console.log(`   Branch & Step: ${r.branch_step || 'TBD'}`);
  console.log(`   Leader: ${r.leader || '(none)'}${r.remove_from_connect ? `   Remove from Connect: ${r.remove_from_connect}` : ''}`);
  console.log(`   Connect: ${r.connect_event_url || '(no event URL on file)'}`);
}
console.log(`\n${rows.length} row(s). After the browser confirms each one: node scripts/sync-work-order.mjs --mark ${rows.map(r => r.slot_id).join(',')}`);
