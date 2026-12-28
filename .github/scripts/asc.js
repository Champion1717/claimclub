// App Store Connect API helper for the iPhone app (Dec 28 2026). Run by .github/workflows/ios-asc.yml on Linux (free-ish,
// no Mac minutes). Reads ASC_KEY_P8, ASC_KEY_ID, ASC_ISSUER_ID from the environment and prints only status codes, ids
// and names, never the key or the token.
//   node asc.js check      read-only: is each secret set, does the key work, what Apple returns for the app's bundle ID
//   node asc.js register   creates bundle ID io.claimclub.app (name Claimclub, iOS) if missing and turns on Push Notifications
const crypto = require('crypto');
const BUNDLE = 'io.claimclub.app', TEAM = 'S7M2W76AGJ';
const API = 'https://api.appstoreconnect.apple.com';

function jwt() {
  const missing = ['ASC_KEY_P8', 'ASC_KEY_ID', 'ASC_ISSUER_ID'].filter((k) => !(process.env[k] || '').trim());
  if (missing.length) { console.log('MISSING SECRET(S): ' + missing.join(', ')); process.exit(2); }
  const id = process.env.ASC_KEY_ID.trim(), iss = process.env.ASC_ISSUER_ID.trim();
  console.log('Key ID looks ' + (/^[A-Z0-9]{10}$/.test(id) ? 'right (10 characters)' : 'WRONG: should be 10 letters/digits'));
  console.log('Issuer ID looks ' + (/^[0-9a-f-]{36}$/i.test(iss) ? 'right (a UUID)' : 'WRONG: should be a UUID like 57246542-96fe-1a63-e053-0824d011072a'));
  let key;
  try { key = crypto.createPrivateKey(process.env.ASC_KEY_P8.replace(/\\n/g, '\n').trim()); }
  catch (e) { console.log('ASC_KEY_P8 is not a readable .p8 key (paste the whole file, including the BEGIN and END lines)'); process.exit(2); }
  console.log('ASC_KEY_P8 reads as a ' + key.asymmetricKeyType + ' key');
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b({ alg: 'ES256', kid: id, typ: 'JWT' }) + '.' + b({ iss, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' });
  return head + '.' + crypto.sign('sha256', Buffer.from(head), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}

let TOKEN;
async function call(method, path, body) {
  const r = await fetch(API + path, { method, headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) {}
  const errs = (j.errors || []).map((e) => `${e.code}: ${e.title}${e.detail ? ' (' + e.detail + ')' : ''}`);
  return { status: r.status, data: j.data, errs };
}
function show(label, r) { console.log(`${label}: HTTP ${r.status}${r.errs.length ? ' ' + r.errs.join(' | ') : ''}`); }

(async () => {
  const mode = process.argv[2] || 'check';
  TOKEN = jwt();
  const apps = await call('GET', '/v1/apps?limit=200&fields[apps]=name,bundleId');
  show('Read apps', apps);
  if (apps.status === 401) { console.log('Apple refused the key: Key ID, Issuer ID and the .p8 file must belong to the same key.'); process.exit(3); }
  if (apps.data) console.log('Apps in this account: ' + (apps.data.map((a) => `${a.attributes.name} [${a.attributes.bundleId}]`).join(', ') || 'none'));
  const certs = await call('GET', '/v1/certificates?limit=1&fields[certificates]=certificateType');
  show('Read signing certificates (needs Admin role)', certs);
  let bid = await call('GET', `/v1/bundleIds?filter[identifier]=${BUNDLE}&fields[bundleIds]=identifier,name,platform,seedId`);
  show('Find bundle ID ' + BUNDLE, bid);
  let found = (bid.data || []).find((x) => x.attributes.identifier === BUNDLE);
  if (found) console.log(`Found: ${found.attributes.name} ${found.attributes.identifier} platform ${found.attributes.platform} team ${found.attributes.seedId}`);
  else console.log('Bundle ID ' + BUNDLE + ' is not registered yet');
  if (mode !== 'register') return;
  if (!found) {
    const c = await call('POST', '/v1/bundleIds', { data: { type: 'bundleIds', attributes: { identifier: BUNDLE, name: 'Claimclub', platform: 'IOS' } } });
    show('Register bundle ID', c);
    if (c.status !== 201) process.exit(4);
    found = c.data;
    console.log(`Registered: ${found.attributes.name} ${found.attributes.identifier} platform ${found.attributes.platform} team ${found.attributes.seedId}`);
  }
  if (found.attributes.seedId && found.attributes.seedId !== TEAM) console.log('WARNING: bundle ID belongs to team ' + found.attributes.seedId + ', expected ' + TEAM);
  const caps = await call('GET', `/v1/bundleIds/${found.id}/bundleIdCapabilities`);
  show('Read capabilities', caps);
  const have = (caps.data || []).map((x) => x.attributes.capabilityType);
  console.log('Capabilities now: ' + (have.join(', ') || 'none'));
  if (!have.includes('PUSH_NOTIFICATIONS')) {
    const p = await call('POST', '/v1/bundleIdCapabilities', { data: { type: 'bundleIdCapabilities', attributes: { capabilityType: 'PUSH_NOTIFICATIONS' }, relationships: { bundleId: { data: { type: 'bundleIds', id: found.id } } } } });
    show('Turn on Push Notifications', p);
  }
})().catch((e) => { console.log('Error: ' + e.message); process.exit(1); });
