// Push notifications (Dec 17 2026). Web push to devices saved in push_subscriptions (Android app, via Chrome).
// Nothing calls sendToUser for real members yet: Henry picks which alerts go out first. Until then PUSH_ENABLED is
// unset and only the admin test in api/push.js can send (to the admin's own devices).
// VAPID keys: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY if set in Vercel, otherwise derived from SUPABASE_JWT_SECRET, so no new
// secret has to be stored. If that secret ever changes, devices have to turn alerts on again.
const crypto = require('crypto');
const webpush = require('web-push');

let keys = null;
function vapid() {
  if (keys) return keys;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) keys = { pub: process.env.VAPID_PUBLIC_KEY, priv: process.env.VAPID_PRIVATE_KEY };
  else {
    const seed = process.env.SUPABASE_JWT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    if (!seed) throw new Error('No VAPID keys and no SUPABASE_JWT_SECRET to derive them from');
    const priv = Buffer.from(crypto.hkdfSync('sha256', seed, 'claimclub', 'claimclub-vapid-v1', 32));
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(priv);
    keys = { pub: ecdh.getPublicKey().toString('base64url'), priv: priv.toString('base64url') };
  }
  webpush.setVapidDetails('mailto:support@mail.claimclub.io', keys.pub, keys.priv);
  return keys;
}
const publicKey = () => vapid().pub;

// msg: { title, body, url (path on claimclub.io), tag }. Returns how many devices got it. Removes devices that are gone.
async function sendToUser(sb, userId, msg, opts) {
  if (process.env.PUSH_ENABLED !== '1' && !(opts && opts.test)) { console.log('[push] off, not sent', userId, msg.tag || ''); return 0; }
  vapid();
  const { data: subs } = await sb.from('push_subscriptions').select('*').eq('user_id', userId);
  let n = 0;
  for (const s of subs || []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title: msg.title, body: msg.body, url: msg.url || '/dashboard', tag: msg.tag || '' }), { TTL: 86400 });
      n++;
      await sb.from('push_subscriptions').update({ last_sent_at: new Date().toISOString() }).eq('id', s.id);
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await sb.from('push_subscriptions').delete().eq('id', s.id);
      else console.error('[push] send failed', s.id, e.statusCode || '', e.message);
    }
  }
  return n;
}

module.exports = { publicKey, sendToUser };
