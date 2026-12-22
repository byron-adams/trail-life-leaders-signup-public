import { json } from '../../lib/util.js';
import { withCurriculumDocs } from '../../lib/curriculum-docs.js';

export async function onRequestGet({ env, data }) {
  const today = new Date(Date.now() - 8 * 3600_000).toISOString().slice(0, 10);
  const [leaders, meetings, roles, slots, events] = await env.DB.batch([
    env.DB.prepare('SELECT id, name, email FROM leaders WHERE active=1'),
    env.DB.prepare('SELECT * FROM meetings ORDER BY date'),
    env.DB.prepare('SELECT * FROM roles ORDER BY meeting_id, CASE slot_type WHEN \'lesson\' THEN 1 WHEN \'activity\' THEN 2 WHEN \'games\' THEN 3 ELSE 4 END, id'),
    env.DB.prepare(`SELECT s.id, s.meeting_id, s.role_id, s.leader_id, l.name AS leader_name, s.historical, s.historical_name,
        s.synced_leader_id,
        CASE WHEN s.historical=0 AND s.updated_at IS NOT NULL AND (s.synced_at IS NULL OR s.synced_at < s.updated_at) THEN 1 ELSE 0 END AS pending
      FROM slots s LEFT JOIN leaders l ON l.id = s.leader_id ORDER BY s.role_id, s.historical DESC, s.id`),
    env.DB.prepare('SELECT * FROM events ORDER BY date, title'),
  ]);
  const me = leaders.results.find(l => (l.email || '').toLowerCase() === data.email);
  return json({
    today,
    me: me ? { id: me.id, name: me.name } : null,
    meetings: meetings.results, roles: roles.results.map(withCurriculumDocs), slots: slots.results,
    events: events.results,
  });
}
