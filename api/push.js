// /api/push (Dec 17 2026). GET -> { publicKey }. POST (signed in, Bearer token):
//   { action: 'subscribe', sub: PushSubscription JSON, platform } saves this device for the member,
//   { action: 'subscribe', platform: 'ios', apns: device token } saves an iPhone (iPhone app, Dec 28 2026),
//   { action: 'unsubscribe', endpoint } removes it,
//   { action: 'test' } (admins only) sends a test alert to the admin's own devices.
const { db, userFrom, readJson, send } = require('./_db');
const { publicKey, sendToUser } = require('./_push');

async function isAdmin(user) {
  const list = String(process.env.ADMIN_EMAILS || '').toLowerCase().split(/[,\s]+/).filter(Boolean);
  if (user.email && list.includes(user.email.toLowerCase())) return true;
  const { data } = await db().from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  return !!data;
}

module.exports = async (req, res) => {
  try {
    if (req.method === 'GET') { res.setHeader('Cache-Control', 'public, max-age=3600'); return send(res, 200, { publicKey: publicKey() }); }
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
    const user = await userFrom(req);
    if (!user) return send(res, 401, { error: 'Sign in first' });
    const b = await readJson(req), sb = db();
    if (b.action === 'subscribe' && b.platform === 'ios') {
      // iPhone app: the APNs device token (hex) from the app, kept as endpoint 'apns:<token>' (no web push keys).
      if (typeof b.apns !== 'string' || !/^[0-9a-f]{64,200}$/i.test(b.apns)) return send(res, 400, { error: 'Bad device token' });
      const { error } = await sb.from('push_subscriptions').upsert({ user_id: user.id, endpoint: 'apns:' + b.apns.toLowerCase(), p256dh: '', auth: '', platform: 'ios' }, { onConflict: 'endpoint' });
      if (error) return send(res, 500, { error: 'Could not save' });
      return send(res, 200, { ok: true });
    }
    if (b.action === 'subscribe') {
      const s = b.sub || {}, k = s.keys || {};
      if (typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || s.endpoint.length > 1000 || typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || k.p256dh.length > 200 || k.auth.length > 100)
        return send(res, 400, { error: 'Bad subscription' });
      const platform = ['android', 'ios', 'web'].includes(b.platform) ? b.platform : 'web';
      const { error } = await sb.from('push_subscriptions').upsert({ user_id: user.id, endpoint: s.endpoint, p256dh: k.p256dh, auth: k.auth, platform }, { onConflict: 'endpoint' });
      if (error) return send(res, 500, { error: 'Could not save' });
      return send(res, 200, { ok: true });
    }
    if (b.action === 'unsubscribe') {
      if (typeof b.endpoint === 'string') await sb.from('push_subscriptions').delete().eq('user_id', user.id).eq('endpoint', b.endpoint);
      return send(res, 200, { ok: true });
    }
    if (b.action === 'test') {
      if (!(await isAdmin(user))) return send(res, 403, { error: 'Admins only' });
      const n = await sendToUser(sb, user.id, { title: 'Claimclub test alert', body: 'Alerts are working on this device.', url: '/dashboard', tag: 'test' }, { test: true });
      return send(res, 200, { sent: n });
    }
    return send(res, 400, { error: 'Unknown action' });
  } catch (e) { console.error('[push]', e.message); return send(res, 500, { error: 'Push error' }); }
};
