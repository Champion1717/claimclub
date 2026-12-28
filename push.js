// Push notifications, Android app only (Dec 17 2026). On the member dashboard inside the app (tab marked by gp.js), a
// small card offers alerts. "Turn on" asks for permission, subscribes this device and saves it with POST /api/push.
// Browsers never see the card. Which alerts are sent is decided on the server (api/_push.js, off until Henry picks them).
(function () {
  try { if (sessionStorage.getItem('cc_app') !== '1') return; } catch (e) { return; }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
  if (!/^\/dashboard/.test(location.pathname)) return;
  var DONE = 'cc_push_asked';
  function authToken() {
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (/^sb-.*-auth-token$/.test(k)) { var v = JSON.parse(localStorage.getItem(k)); return v && (v.access_token || (v.currentSession && v.currentSession.access_token)); } } } catch (e) {}
    return '';
  }
  function b64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); s += '===='.slice(s.length % 4 || 4); var r = atob(s), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function save(sub) {
    return fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + authToken() }, body: JSON.stringify({ action: 'subscribe', sub: sub.toJSON(), platform: 'android' }) });
  }
  function subscribe() {
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') return null;
      return Promise.all([navigator.serviceWorker.ready, fetch('/api/push').then(function (r) { return r.json(); })]).then(function (r) {
        return r[0].pushManager.getSubscription().then(function (old) { return old || r[0].pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(r[1].publicKey) }); });
      }).then(function (sub) { return sub && save(sub).then(function () { return sub; }); });
    });
  }
  window.CCPush = { subscribe: subscribe };
  // Already on: keep the saved device fresh (keys can change). Never asked: show the card once, after sign-in.
  if (Notification.permission === 'granted') { navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (s) { if (s && authToken()) save(s); }).catch(function () {}); return; }
  if (Notification.permission === 'denied') return;
  try { if (localStorage.getItem(DONE)) return; } catch (e) { return; }
  function card() {
    if (!authToken() || document.getElementById('ccPush')) return;
    var d = document.createElement('div');
    d.id = 'ccPush';
    d.setAttribute('role', 'dialog');
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:84px;z-index:9999;background:#0F3D2E;color:#fff;border-radius:16px;padding:16px;box-shadow:0 8px 30px rgba(0,0,0,.25);font:15px/1.4 -apple-system,BlinkMacSystemFont,Inter,sans-serif';
    d.innerHTML = '<div style="font-weight:700;margin-bottom:4px">Get claim alerts</div><div style="opacity:.85;margin-bottom:12px">We tell you when a claim is filed, approved or paid out.</div>'
      + '<div style="display:flex;gap:8px"><button data-a="on" style="flex:1;border:0;border-radius:10px;padding:10px;background:#7EE2B8;color:#0F3D2E;font-weight:700">Turn on</button>'
      + '<button data-a="no" style="flex:1;border:0;border-radius:10px;padding:10px;background:rgba(255,255,255,.12);color:#fff">Not now</button></div>';
    d.addEventListener('click', function (e) {
      var a = e.target && e.target.getAttribute('data-a'); if (!a) return;
      try { localStorage.setItem(DONE, String(Date.now())); } catch (err) {}
      d.remove();
      if (a === 'on') subscribe().catch(function () {});
    });
    document.body.appendChild(d);
  }
  setTimeout(card, 4000);
})();
