import SwiftUI
import WebKit
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        ClaimclubViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

// The app opens www.claimclub.io (capacitor.config.json server.url). This adds the iPhone-only script below to every
// page the app shows. The website itself never loads it, so browsers and the Android app are unaffected.
class ClaimclubViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        let script = WKUserScript(source: ClaimclubScript.source, injectionTime: .atDocumentEnd, forMainFrameOnly: true)
        webView?.configuration.userContentController.addUserScript(script)
        webView?.allowsBackForwardNavigationGestures = true
    }
}

// Runs in every page of the app (see ClaimclubViewController). Today: the "Get claim alerts" card on the dashboard,
// saving this iPhone for alerts (POST /api/push, platform ios) and opening the right page when an alert is tapped.
enum ClaimclubScript {
    static let source = #"""
(function () {
  // Claimclub iPhone app (injected by the app only, never served by the website).
  if (window.__ccIOS) return; window.__ccIOS = 1;
  try { sessionStorage.setItem('cc_ios', '1'); } catch (e) {}
  var C = window.Capacitor, P = C && C.Plugins && C.Plugins.PushNotifications;
  if (!P) return;
  function authToken() {
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (/^sb-.*-auth-token$/.test(k)) { var v = JSON.parse(localStorage.getItem(k)); return v && (v.access_token || (v.currentSession && v.currentSession.access_token)); } } } catch (e) {}
    return '';
  }
  // Tapping an alert opens the page it points to (paths on claimclub.io only).
  P.addListener('pushNotificationActionPerformed', function (a) {
    var u = a && a.notification && a.notification.data && a.notification.data.url;
    if (typeof u === 'string' && /^\/[^\/]/.test(u)) location.href = u;
  });
  P.addListener('registration', function (t) {
    var tk = authToken(); if (!t || !t.value || !tk) return;
    fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk }, body: JSON.stringify({ action: 'subscribe', platform: 'ios', apns: t.value }) }).catch(function () {});
  });
  // The dashboard can be reached without a page load (sign-in), so check every few seconds until it is handled.
  var DONE = 'cc_push_asked', handled = false;
  function check() {
    if (handled || !/^\/dashboard/.test(location.pathname) || !authToken()) return;
    handled = true;
    P.checkPermissions().then(function (s) {
      if (s.receive === 'granted') { P.register(); return; }
      if (s.receive === 'denied') return;
      try { if (localStorage.getItem(DONE)) return; } catch (e) { return; }
      setTimeout(card, 4000);
    }).catch(function () {});
  }
  check(); var iv = setInterval(function () { check(); if (handled) clearInterval(iv); }, 3000);
  function card() {
    if (!authToken() || document.getElementById('ccPush')) return;
    var d = document.createElement('div');
    d.id = 'ccPush'; d.setAttribute('role', 'dialog');
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:9999;background:#0F3D2E;color:#fff;border-radius:16px;padding:16px;box-shadow:0 8px 30px rgba(0,0,0,.25);font:15px/1.4 -apple-system,BlinkMacSystemFont,Inter,sans-serif';
    d.innerHTML = '<div style="font-weight:700;margin-bottom:4px">Get claim alerts</div><div style="opacity:.85;margin-bottom:12px">We tell you when a claim is filed, approved or paid out.</div>'
      + '<div style="display:flex;gap:8px"><button data-a="on" style="flex:1;border:0;border-radius:10px;padding:10px;background:#7EE2B8;color:#0F3D2E;font-weight:700">Turn on</button>'
      + '<button data-a="no" style="flex:1;border:0;border-radius:10px;padding:10px;background:rgba(255,255,255,.12);color:#fff">Not now</button></div>';
    d.addEventListener('click', function (e) {
      var a = e.target && e.target.getAttribute('data-a'); if (!a) return;
      try { localStorage.setItem(DONE, String(Date.now())); } catch (err) {}
      d.remove();
      if (a === 'on') P.requestPermissions().then(function (s) { if (s.receive === 'granted') P.register(); }).catch(function () {});
    });
    document.body.appendChild(d);
  }
})();
"""#
}
