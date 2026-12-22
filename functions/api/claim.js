import { json, body, nowIso, notifySync } from '../../lib/util.js';

// POST {slot_id} -> the signed-in leader claims an open slot. POST {slot_id, unclaim:true} -> gives back their own slot.
// The leader is always the one matched from the verified Access email; any leader_id from the client is ignored.
export async function onRequestPost(context) {
  const { env } = context;
  let b; try { b = await body(context.request); } catch { return json({ error: 'bad request' }, 400); }
  const me = await env.DB.prepare('SELECT id FROM leaders WHERE email=? AND active=1').bind(context.data.email).first();
  if (!me) return json({ error: "You're not on the leader list." }, 403);
  const slotId = Number(b.slot_id), unclaim = b.unclaim === true;
  const slot = await env.DB.prepare(`SELECT s.*, m.kind FROM slots s JOIN meetings m ON m.id=s.meeting_id WHERE s.id=?`).bind(slotId).first();
  if (!slot) return json({ error: 'no such slot' }, 404);
  if (slot.historical) return json({ error: 'historical record is read-only' }, 409);
  if (slot.kind === 'no_meeting') return json({ error: 'no meeting that night' }, 409);
  const t = nowIso();
  let res;
  if (!unclaim) {
    res = await env.DB.prepare(`UPDATE slots SET leader_id=?, claimed_at=?, updated_at=?, sync_action='claim' WHERE id=? AND leader_id IS NULL AND historical=0`)
      .bind(me.id, t, t, slotId).run();
    if (!res.meta.changes) return json({ error: 'slot was just taken' }, 409);
  } else {
    res = await env.DB.prepare(`UPDATE slots SET leader_id=NULL, claimed_at=NULL, updated_at=?, sync_action='unclaim' WHERE id=? AND leader_id=? AND historical=0`)
      .bind(t, slotId, me.id).run();
    if (!res.meta.changes) return json({ error: 'You can only give back your own slot.' }, 409);
  }
  notifySync(context, [slot.meeting_id]);
  return json({ ok: true });
}
