// Google Play alternative billing (US) for purchases made inside the Android app (Dec 17 2026).
// Website purchases never touch this file: only Stripe sessions that carry an app token (metadata gp_token*) are reported.
// The app gets a one-use "external transaction token" from Play Billing Library (android/ in this repo) right before
// checkout and passes it to /api/checkout. Every sale and renewal of those purchases must be reported to Google within
// 24 hours (Play Developer API, externaltransactions), and refunds too. Google then invoices the service fee monthly.
// Needs GOOGLE_PLAY_SA in Vercel: the JSON key of a Google Cloud service account that Play Console has invited with
// "Manage orders and subscriptions" for io.claimclub.app. Without it nothing is reported and every attempt is logged
// as [gplay] NOT REPORTED so it can be sent later by hand.
const crypto = require('crypto');

const PKG = 'io.claimclub.app';
const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' + PKG + '/externalTransactions';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const TOKEN_KEYS = ['gp_token', 'gp_token2', 'gp_token3', 'gp_token4']; // Stripe metadata values are capped at 500 characters

// Tokens come from the app, so only a plain token alphabet is accepted.
function cleanToken(t) { return typeof t === 'string' && /^[A-Za-z0-9._\-+/=:]{16,1900}$/.test(t) ? t : ''; }
function tokenMeta(t) { const m = {}; for (let i = 0; i < TOKEN_KEYS.length; i++) { const part = t.slice(i * 490, (i + 1) * 490); if (part) m[TOKEN_KEYS[i]] = part; } return m; }
function tokenFrom(md) { return md ? TOKEN_KEYS.map((k) => md[k] || '').join('') : ''; }

let cached = null;
async function accessToken() {
  if (cached && cached.exp > Date.now() + 60000) return cached.token;
  let sa;
  try { sa = JSON.parse(process.env.GOOGLE_PLAY_SA || ''); } catch (e) { throw new Error('GOOGLE_PLAY_SA is not set or is not JSON'); }
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: sa.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + unsigned + '.' + sig });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error('Google token: ' + (j.error_description || j.error || r.status));
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return cached.token;
}

async function call(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + (await accessToken()), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.ok) return { ok: true };
  const t = await r.text();
  // 409 = this externalTransactionId was already reported (a webhook retry). That is fine.
  if (r.status === 409 || /ALREADY_EXISTS/.test(t)) return { ok: true, dup: true };
  throw new Error('Google ' + r.status + ': ' + t.slice(0, 300));
}

const micros = (cents) => String(Math.round(Number(cents || 0)) * 10000);
const usd = (cents) => ({ priceMicros: micros(cents), currency: 'USD' });

// kind: 'initial' (first payment of a subscription, needs token), 'renewal' (needs initialId), 'once' (one-time purchase, needs token).
// id: our own transaction id, made from Stripe ids so a retried webhook reports the same id. preTax / tax in cents. time in seconds.
async function report({ kind, id, token, initialId, preTax, tax, time }) {
  const body = {
    originalPreTaxAmount: usd(preTax),
    originalTaxAmount: usd(tax || 0),
    transactionTime: new Date((time || Date.now() / 1000) * 1000).toISOString(),
    userTaxAddress: { regionCode: 'US' },
  };
  if (kind === 'once') body.oneTimeTransaction = { externalTransactionToken: token };
  else if (kind === 'initial') body.recurringTransaction = { externalTransactionToken: token, externalSubscription: { subscriptionType: 'RECURRING' } };
  else body.recurringTransaction = { initialExternalTransactionId: initialId, externalSubscription: { subscriptionType: 'RECURRING' } };
  try {
    const r = await call(API + '?externalTransactionId=' + encodeURIComponent(id), body);
    console.log('[gplay] reported', kind, id, preTax, r.dup ? '(already there)' : '');
    return true;
  } catch (e) {
    console.error('[gplay] NOT REPORTED', kind, id, 'cents', preTax, e.message);
    return false;
  }
}

// Full or partial refund of one reported transaction (amount in cents, pre-tax).
async function refund({ id, cents, full }) {
  const body = full ? { refundTime: new Date().toISOString(), fullRefund: {} } : { refundTime: new Date().toISOString(), partialRefund: { refundPreTaxAmount: usd(cents), refundId: id + '-r' + Date.now() } };
  try { await call(API.replace(/externalTransactions$/, 'externalTransactions/') + encodeURIComponent(id) + ':refund', body); console.log('[gplay] refund reported', id, cents); return true; }
  catch (e) { console.error('[gplay] REFUND NOT REPORTED', id, 'cents', cents, e.message); return false; }
}

const txId = (stripeId) => 'cc-' + String(stripeId).replace(/[^A-Za-z0-9_-]/g, '');

module.exports = { cleanToken, tokenMeta, tokenFrom, report, refund, txId, TOKEN_KEYS, PKG };
