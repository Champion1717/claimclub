// Push notifications (Dec 17 2026). Web push to devices saved in push_subscriptions (Android app, via Chrome).
// Nothing calls sendToUser for real members yet: Henry picks which alerts go out first. Until then PUSH_ENABLED is
// unset and only the admin test in api/push.js can send (to the admin's own devices).
// VAPID keys: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY if set in Vercel, otherwise derived from SUPABASE_JWT_SECRET, so no new
// secret has to be stored. If that secret ever changes, devices have to turn alerts on again.
// iPhone app (Dec 28 2026): devices saved with platform 'ios' have endpoint 'apns:<device token>' and get the alert from
// Apple's push service (APNs) instead. Needs APNS_KEY_P8 (text of the .p8 key from Apple, Keys page, with Apple Push
// Notifications service), APNS_KEY_ID and APPLE_TEAM_ID in Vercel; APNS_TOPIC defaults to the app's bundle ID io.claimclub.app.
const crypto = require('crypto');
const http2 = require('http2');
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

let apnsJwt = '', apnsJwtAt = 0;
function apnsAuth() {
  const key = process.env.APNS_KEY_P8, kid = process.env.APNS_KEY_ID, team = process.env.APPLE_TEAM_ID;
  if (!key || !kid || !team) throw new Error('APNs not configured (APNS_KEY_P8, APNS_KEY_ID, APPLE_TEAM_ID)');
  if (apnsJwt && Date.now() - apnsJwtAt < 40 * 60e3) return apnsJwt; // Apple wants a new token at most every 20-60 minutes
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b({ alg: 'ES256', kid }) + '.' + b({ iss: team, iat: Math.floor(Date.now() / 1000) });
  const sig = crypto.sign('sha256', Buffer.from(head), { key: key.replace(/\\n/g, '\n'), dsaEncoding: 'ieee-p1363' });
  apnsJwt = head + '.' + sig.toString('base64url'); apnsJwtAt = Date.now();
  return apnsJwt;
}
function apnsPost(host, device, payload) {
  return new Promise((resolve) => {
    let client;
    try { client = http2.connect('https://' + host); } catch (e) { return resolve({ status: 0, reason: e.message }); }
    client.on('error', (e) => resolve({ status: 0, reason: e.message }));
    const req = client.request({ ':method': 'POST', ':path': '/3/device/' + device, authorization: 'bearer ' + apnsAuth(),
      'apns-topic': process.env.APNS_TOPIC || 'io.claimclub.app', 'apns-push-type': 'alert', 'apns-priority': '10', 'apns-expiration': String(Math.floor(Date.now() / 1000) + 86400),
      'content-type': 'application/json' });
    let status = 0, body = '';
    req.on('response', (h) => { status = h[':status']; });
    req.on('data', (c) => { body += c; });
    req.on('end', () => { client.close(); let reason = ''; try { reason = JSON.parse(body || '{}').reason || ''; } catch (e) {} resolve({ status, reason }); });
    req.on('error', (e) => { client.close(); resolve({ status: 0, reason: e.message }); });
    req.end(JSON.stringify(payload));
  });
}
// Builds made for the App Store use Apple's production service; a build installed from Xcode uses the sandbox one.
async function apnsSend(device, msg) {
  const payload = { aps: { alert: { title: msg.title, body: msg.body }, sound: 'default', 'thread-id': msg.tag || 'claimclub' }, url: msg.url || '/dashboard', tag: msg.tag || '' };
  let r = await apnsPost('api.push.apple.com', device, payload);
  if (r.status === 400 && r.reason === 'BadDeviceToken') r = await apnsPost('api.sandbox.push.apple.com', device, payload);
  return r;
}

// msg: { title, body, url (path on claimclub.io), tag }. Returns how many devices got it. Removes devices that are gone.
async function sendToUser(sb, userId, msg, opts) {
  if (process.env.PUSH_ENABLED !== '1' && !(opts && opts.test)) { console.log('[push] off, not sent', userId, msg.tag || ''); return 0; }
  vapid();
  const { data: subs } = await sb.from('push_subscriptions').select('*').eq('user_id', userId);
  let n = 0;
  for (const s of subs || []) {
    if (/^apns:/.test(s.endpoint)) {
      try {
        const r = await apnsSend(s.endpoint.slice(5), msg);
        if (r.status === 200) { n++; await sb.from('push_subscriptions').update({ last_sent_at: new Date().toISOString() }).eq('id', s.id); }
        else if (r.status === 410 || (r.status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(r.reason))) await sb.from('push_subscriptions').delete().eq('id', s.id);
        else console.error('[push] apns failed', s.id, r.status, r.reason);
      } catch (e) { console.error('[push] apns error', s.id, e.message); }
      continue;
    }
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

module.exports = { publicKey, sendToUser, _apnsAuth: apnsAuth };
