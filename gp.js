// Android app purchases (Dec 17 2026). Google Play rules: a purchase made inside the Android app goes through Google's
// alternative billing step (Google's notice, then a one-use token the app gets from Google Play). This file only acts
// inside the app (a session opened by the app io.claimclub.app); in every browser it does nothing, so website checkout
// stays as it is. In the app it adds the token to POST /api/checkout. Without a fresh token it hands off to the app
// (intent claimclub://billing), which shows Google's notice and reopens this page with ?gpt=<token>. The server reports
// the sale to Google (api/_gplay.js, api/webhook.js).
(function () {
  var PKG = 'io.claimclub.app', q = new URLSearchParams(location.search);
  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { return null; } }
  if (document.referrer.indexOf('android-app://' + PKG) === 0 || q.get('utm_source') === 'app' || q.get('gpt') || q.get('gperr')) ss('cc_app', '1');
  if (q.get('gpt') || q.get('gperr')) {
    // The app may reopen the page in a fresh tab, so the flow's answers were copied to localStorage before the hand-off.
    try { var c = JSON.parse(localStorage.getItem('cc_gp_carry') || 'null'); localStorage.removeItem('cc_gp_carry');
      if (c && Date.now() - c.at < 10 * 60e3) for (var k in c.s) if (sessionStorage.getItem(k) === null) sessionStorage.setItem(k, c.s[k]); } catch (e) {}
    if (q.get('gpt')) ss('cc_gpt', JSON.stringify({ t: q.get('gpt'), at: Date.now() }));
    if (q.get('gperr')) ss('cc_gperr', q.get('gperr'));
    q.delete('gpt'); q.delete('gperr');
    var qs = q.toString();
    history.replaceState(history.state, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
  }
  function inApp() { return ss('cc_app') === '1'; }
  function token() { try { var o = JSON.parse(ss('cc_gpt') || 'null'); if (o && Date.now() - o.at < 2 * 3600e3) return o.t; } catch (e) {} return ''; }
  function clear() { ss('cc_gpt', null); }
  function ask() {
    try { var all = {}; for (var i = 0; i < sessionStorage.length; i++) { var k = sessionStorage.key(i); if (k !== 'cc_gpt') all[k] = sessionStorage.getItem(k); } localStorage.setItem('cc_gp_carry', JSON.stringify({ at: Date.now(), s: all })); } catch (e) {}
    location.href = 'intent://billing?r=' + encodeURIComponent(location.pathname + location.search) + '#Intent;scheme=claimclub;package=' + PKG + ';end'; }
  window.CCGP = { inApp: inApp, token: token, ask: ask, clear: clear };
  if (!inApp()) return;
  var f = window.fetch, never = function () { return new Promise(function () {}); };
  var MSG = { canceled: 'Payment was canceled.', unavailable: 'Payments are not available in the app right now. Please try again later.' };
  window.fetch = function (u, o) {
    var url = typeof u === 'string' ? u : (u && u.url) || '';
    if (/^(https:\/\/www\.claimclub\.io)?\/api\/checkout(\?|$)/.test(url) && o && String(o.method).toUpperCase() === 'POST') {
      var err = ss('cc_gperr');
      if (err) { ss('cc_gperr', null); return Promise.resolve(new Response(JSON.stringify({ error: MSG[err] || MSG.unavailable }), { status: 503, headers: { 'Content-Type': 'application/json' } })); }
      var tk = token();
      if (!tk) { ask(); return never(); }
      try { var b = JSON.parse(o.body || '{}'); b.app = 1; b.gpt = tk; o = Object.assign({}, o, { body: JSON.stringify(b) }); } catch (e) {}
      return f.call(this, u, o).then(function (r) { if (r.status === 409) { clear(); ask(); return never(); } return r; });
    }
    if (/\/api\/session\?/.test(url)) return f.apply(this, arguments).then(function (r) { r.clone().json().then(function (j) { if (j && j.paid) clear(); }).catch(function () {}); return r; });
    return f.apply(this, arguments);
  };
})();
