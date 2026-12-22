import { json, body } from '../../lib/util.js';

// POST {action:'add', role_id} adds another open slot of that role.
// POST {action:'remove', slot_id} removes an empty extra slot (never below the role's minimum,
// never one that still has a leader recorded in Connect). No Connect change, so no webhook.
export async function onRequestPost({ request, env, data }) {
  let b; try { b = await body(request); } catch { return json({ error: 'bad request' }, 400); }
  const me = await env.DB.prepare('SELECT id FROM leaders WHERE email=? AND active=1').bind(data.email).first();
  if (!me) return json({ error: "You're not on the leader list." }, 403);
  if (b.action === 'add') {
    const r = await env.DB.prepare(`SELECT r.id, r.meeting_id, r.slot_type, m.kind FROM roles r JOIN meetings m ON m.id=r.meeting_id WHERE r.id=?`).bind(Number(b.role_id)).first();
    if (!r) return json({ error: 'no such role' }, 404);
    if (r.kind === 'no_meeting') return json({ error: 'no meeting that night' }, 409);
    const n = await env.DB.prepare('SELECT count(*) AS n FROM slots WHERE role_id=?').bind(r.id).first('n');
    if (n >= 10) return json({ error: 'too many slots' }, 409);
    await env.DB.prepare('INSERT INTO slots(meeting_id, role_id, role) VALUES(?,?,?)').bind(r.meeting_id, r.id, r.slot_type).run();
    return json({ ok: true });
  }
  if (b.action === 'remove') {
    const res = await env.DB.prepare(`DELETE FROM slots WHERE id=? AND leader_id IS NULL AND historical=0 AND synced_leader_id IS NULL
        AND (SELECT count(*) FROM slots x WHERE x.role_id=slots.role_id) > COALESCE((SELECT slots_needed FROM roles WHERE id=slots.role_id), 0)`)
      .bind(Number(b.slot_id)).run();
    if (!res.meta.changes) return json({ error: 'only empty extra slots can be removed' }, 409);
    return json({ ok: true });
  }
  return json({ error: 'bad action' }, 400);
}
