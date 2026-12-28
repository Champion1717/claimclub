// Dec 15 2026: account and welcome email at payment time.
// Before this, a buyer's account only existed once they typed the sign-in code after paying. About 1 in 4 buyers
// (mostly inside the Facebook or Instagram app browser) left to read the email and never came back, so they had no
// account, no membership row, no trial reminder and nothing filed. Now the Stripe webhook makes the account itself
// (email already confirmed) and sends a welcome email with a sign-in button.
// The button points at /api/signin, which checks a signed token and only then asks Supabase for a fresh one-time
// sign-in link, so the email keeps working for 30 days (Supabase's own links expire in about an hour and are used up
// by link scanners in some inboxes).
const crypto = require('crypto');
const { sendNotice } = require('./_email');
const { OFFERS, trialEndFor } = require('./_offers');

const SITE = 'https://claimclub.io';
const LINK_DAYS = 30;
const key = () => crypto.createHmac('sha256', String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '')).update('cc-signin-v1').digest();
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
const sign = (email, exp) => crypto.createHmac('sha256', key()).update(email.toLowerCase() + '|' + exp).digest('base64url');

// Link for the welcome email: /api/signin?e=<email>&x=<expiry>&s=<signature>
function signinUrl(email, now) {
  const exp = Math.floor((now || Date.now()) / 1000) + LINK_DAYS * 86400;
  return SITE + '/api/signin?e=' + b64(email.toLowerCase()) + '&x=' + exp + '&s=' + sign(email, exp);
}
// Returns the email when the token is good and not expired, otherwise null.
function checkSignin(e, x, s, now) {
  let email = '';
  try { email = Buffer.from(String(e || ''), 'base64url').toString('utf8'); } catch (err) { return null; }
  const exp = Number(x);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !Number.isFinite(exp)) return null;
  if (exp * 1000 < (now || Date.now())) return null;
  const want = Buffer.from(sign(email, exp)), got = Buffer.from(String(s || ''));
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  return email.toLowerCase();
}

// Finds or makes the account for this email. Returns { id } or null. The on_auth_user_created trigger makes the
// profile and attaches earlier purchases with the same email.
async function ensureAccount(sb, email) {
  const find = async () => { const { data } = await sb.from('profiles').select('id').ilike('email', email).maybeSingle(); return data || null; };
  const have = await find();
  if (have) return { id: have.id, created: false };
  const { data, error } = await sb.auth.admin.createUser({ email, email_confirm: true });
  if (data && data.user) return { id: data.user.id, created: true };
  // Someone else made it in the meantime (the sign-in code on the page, or a webhook retry).
  const again = await find();
  if (again) return { id: again.id, created: false };
  console.error('[welcome] could not create account', error && error.message);
  return null;
}

const money = (c) => '$' + (c % 100 ? (c / 100).toFixed(2) : String(c / 100));
const dayOf = (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Los_Angeles' });

// Words for what they bought. o = offer, paid = cents charged today.
function welcomeCopy(flow, plan, paid, startedAt) {
  const o = OFFERS[flow] && OFFERS[flow].plan === plan ? OFFERS[flow] : null;
  const per = o ? (o.interval === 'year' ? 'a year' : o.interval === 'month' ? 'a month' : 'a week') : '';
  let what;
  if (o && o.trialDays > 0) {
    const end = trialEndFor(plan, startedAt, flow);
    what = 'You started your ' + o.trialDays + '-day Claimclub trial' + (paid ? ' for ' + money(paid) : '') + '. On ' + dayOf(end) + ', your membership continues at ' + money(o.amount) + ' ' + per + ' unless you cancel before then in your dashboard (Settings, then Manage membership).' + (o.interval === 'year' && ['l', 'o'].includes(flow) ? ' Your first yearly payment comes with a 30-day money-back guarantee: email us within 30 days of it for a full refund.' : '');
  } else if (o && o.trialDays === 0) {
    what = 'You paid ' + money(o.amount) + ' for a full year of Claimclub. If you are not happy with it, you can get a full refund within 30 days.';
  } else {
    what = 'Your Claimclub membership is active.';
  }
  return {
    subject: 'Welcome to Claimclub',
    head: 'You\'re in. Your account is ready.',
    body: what + '<br><br>Tap the button below to open your account. It signs you in, so you don\'t need a code. From there you can see the settlements you qualify for and the details for each claim.',
    cta: 'Open my account',
  };
}

// Sends the welcome email once per buyer per day (Stripe can send the same webhook more than once).
async function sendWelcome(sb, { email, userId, flow, plan, paid, startedAt }) {
  try {
    const since = new Date(Date.now() - 864e5).toISOString();
    const { data: prev } = await sb.from('email_log').select('id').ilike('to_email', email).eq('kind', 'welcome').is('error', null).gte('created_at', since).limit(1);
    if (prev && prev.length) return { skipped: 'already sent' };
  } catch (e) {}
  const c = welcomeCopy(flow, plan, paid, startedAt);
  c.ctaUrl = signinUrl(email);
  return sendNotice({ to: email, userId, kind: 'welcome', c });
}

module.exports = { ensureAccount, sendWelcome, welcomeCopy, signinUrl, checkSignin };
