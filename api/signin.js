// GET /api/signin?e=&x=&s=  The "Open my account" button in the welcome email (api/_welcome.js).
// Checks the signed token, makes a fresh one-time sign-in token for that account, trades it for a session right
// here and sends the browser to /dashboard with the session in the address hash. That is the same hash Supabase's
// own email links use, and the dashboard's Supabase client picks it up by itself, so this does not depend on the
// redirect list in Supabase's auth settings. If the trade fails it falls back to Supabase's own link, and a bad or
// expired token goes to /login (sign in with a code as before).
const { createClient } = require('@supabase/supabase-js');
const { db, URL_, PUBLIC_KEY } = require('./_db');
const { checkSignin } = require('./_welcome');
const DASH = 'https://claimclub.io/dashboard';

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const go = (url) => { res.statusCode = 302; res.setHeader('Location', url); res.end(); };
  const q = new URL(req.url, 'http://x').searchParams;
  const email = checkSignin(q.get('e'), q.get('x'), q.get('s'));
  if (!email) return go('/login');
  let link = null;
  try {
    const { data, error } = await db().auth.admin.generateLink({ type: 'magiclink', email, options: { redirectTo: DASH } });
    const p = data && data.properties;
    if (error || !p) throw new Error((error && error.message) || 'no link');
    link = p.action_link || null;
    const anon = createClient(URL_(), PUBLIC_KEY(), { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const v = await anon.auth.verifyOtp({ token_hash: p.hashed_token, type: 'magiclink' });
    const s = v.data && v.data.session;
    if (v.error || !s) throw new Error((v.error && v.error.message) || 'no session');
    const h = new URLSearchParams({ access_token: s.access_token, refresh_token: s.refresh_token, expires_in: String(s.expires_in), expires_at: String(s.expires_at), token_type: s.token_type || 'bearer', type: 'magiclink' });
    return go(DASH + '#' + h.toString());
  } catch (e) {
    console.error('[signin] session failed', e.message);
    return go(link || '/login');
  }
};
