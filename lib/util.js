export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const nowIso = () => new Date().toISOString();

export async function body(request) {
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new Error('json required');
  return request.json();
}

// Wake the Connect sync. Only meeting ids are sent. The result (status only) is logged to D1.
export function notifySync(context, meetingIds) {
  const { env } = context;
  const ids = [...new Set(meetingIds.map(Number))];
  const task = (async () => {
    let status = null, error = null;
    try {
      if (!env.ROUTINE_WEBHOOK_URL || !env.ROUTINE_WEBHOOK_SECRET) throw new Error('webhook not configured');
      const res = await fetch(env.ROUTINE_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${env.ROUTINE_WEBHOOK_SECRET}` },
        body: JSON.stringify({ meeting_ids: ids }),
      });
      status = res.status;
    } catch (e) { error = String(e.message || e).slice(0, 200); }
    await env.DB.prepare('INSERT INTO webhook_log(at, meeting_ids, status, error) VALUES(?,?,?,?)')
      .bind(nowIso(), JSON.stringify(ids), status, error).run();
  })();
  context.waitUntil(task);
}
