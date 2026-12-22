import { accessEmail } from '../lib/access.js';

// Every request (page and API) needs a valid Cloudflare Access login. Fails closed.
export async function onRequest(context) {
  let email = null;
  try { email = await accessEmail(context.request, context.env); } catch { email = null; }
  if (!email) return new Response('Sign-in required.', { status: 403, headers: { 'cache-control': 'no-store' } });
  context.data.email = email.toLowerCase();
  const res = await context.next();
  const r = new Response(res.body, res);
  r.headers.set('x-frame-options', 'DENY');
  r.headers.set('referrer-policy', 'no-referrer');
  return r;
}
