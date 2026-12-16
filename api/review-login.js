// POST /api/review-login { email, code }  Sign-in for Google Play's app reviewers (Dec 16 2026).
// Reviewers cannot read the emailed sign-in code, so the one reviewer account (REVIEW_EMAIL below) signs in with a
// fixed code instead. The code lives only in the Vercel env var REVIEW_CODE (6 to 8 digits, set by Henry, never in
// the repo); without it this endpoint refuses. Only REVIEW_EMAIL can sign in here, so no member account is reachable.
// The account is made on first use with a Priority membership in status 'test' (no Stripe, no charges).
// The member app's log in screen (make.py sendCode/verifyCode) skips the emailed code for REVIEW_EMAIL and posts here.
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');
const { db, readJson, send, URL_, PUBLIC_KEY } = require('./_db');
const { limited, ipOf } = require('./_limit');
const REVIEW_EMAIL = 'playreview@claimclub.io';

function same(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (limited('review:' + ipOf(req), 10, 10 * 60 * 1000)) return send(res, 429, { error: 'Too many tries. Wait a few minutes.' });
  const want = String(process.env.REVIEW_CODE || '').trim();
  if (!/^[0-9]{6,8}$/.test(want)) return send(res, 503, { error: 'Review sign-in is not set up' });
  const b = await readJson(req).catch(() => ({}));
  const email = String((b && b.email) || '').trim().toLowerCase();
  const code = String((b && b.code) || '').replace(/[^0-9]/g, '');
  if (email !== REVIEW_EMAIL || !same(code, want)) return send(res, 401, { error: 'That code did not work.' });
  try {
    const sb = db();
    let { data, error } = await sb.auth.admin.generateLink({ type: 'magiclink', email });
    if (error || !data || !data.properties) {
      const c = await sb.auth.admin.createUser({ email, email_confirm: true });
      if (c.error && !/already/i.test(c.error.message || '')) throw new Error(c.error.message);
      ({ data, error } = await sb.auth.admin.generateLink({ type: 'magiclink', email }));
      if (error || !data || !data.properties) throw new Error((error && error.message) || 'no link');
    }
    const uid = data.user && data.user.id;
    if (uid) {
      const { data: cur } = await sb.from('memberships').select('user_id').eq('user_id', uid).maybeSingle();
      if (!cur) await sb.from('memberships').insert({ user_id: uid, kind: 'member', plan: 'pri', status: 'test', flow: 'g', trial_ends_at: null, renews_at: null });
    }
    const anon = createClient(URL_(), PUBLIC_KEY(), { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const v = await anon.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: 'magiclink' });
    const s = v.data && v.data.session;
    if (v.error || !s) throw new Error((v.error && v.error.message) || 'no session');
    return send(res, 200, { access_token: s.access_token, refresh_token: s.refresh_token });
  } catch (e) {
    console.error('[review-login]', e.message);
    return send(res, 500, { error: 'Could not sign in. Try again.' });
  }
};
