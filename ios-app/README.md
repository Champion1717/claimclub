# Claimclub iPhone app (Capacitor), started Dec 28 2026

The app opens https://www.claimclub.io/?utm_source=ios full screen (capacitor.config.json `server.url`). It is not a copy
of the site: pages always come from claimclub.io, so website changes show up in the app without a new build.
`utm_source=ios` on purpose: `utm_source=app` makes gp.js treat the tab as the Android app (Google billing).

What the app adds on top of the website (all in `ios/App/App/`):
- `CapacitorView.swift`: `ClaimclubViewController` injects `ClaimclubScript` into every page of the app only. It shows the
  "Get claim alerts" card on /dashboard after sign-in, registers the iPhone with Apple's push service and saves the token
  with POST /api/push `{ action: 'subscribe', platform: 'ios', apns: <hex token> }`. Tapping an alert opens its `url`.
- `AppDelegate.swift`: passes the push device token to Capacitor's PushNotifications plugin.
- `App.entitlements`: push (aps-environment production). Info.plist: iPhone only, portrait, no export-compliance prompt.
- `www/offline.html`: shown when the site can't load (`server.errorPath`). Native splash with the logo.
- User agent ends with `ClaimclubiOS/1.0`, and sessionStorage `cc_ios` is '1' inside the app.

Server side (api/_push.js): rows with endpoint `apns:<token>` are sent through APNs (HTTP/2, token auth). Needs Vercel env
APNS_KEY_P8, APNS_KEY_ID, APPLE_TEAM_ID (and APNS_TOPIC if the bundle ID ever changes). Still off unless PUSH_ENABLED=1.

## Build (no Mac needed)
GitHub Actions workflow `.github/workflows/ios.yml` on a GitHub Mac (macos-26, latest stable Xcode), started on purpose
only: commit to branch ios-app with `[ios build]` (signed .ipa kept as an artifact) or `[ios upload]` (sent to App Store
Connect / TestFlight; the app record must exist), or Run workflow once the file is on main. Signing is automatic with the
App Store Connect team API key (Admin role, needed for cloud-managed distribution signing from xcodebuild), which also
registers the bundle ID io.claimclub.app with push. Repository secrets: ASC_KEY_P8, ASC_KEY_ID, ASC_ISSUER_ID (team S7M2W76AGJ is in the workflow). Key check and bundle ID: .github/workflows/ios-asc.yml (Linux).
Build number = the workflow run number. Version (MARKETING_VERSION) is 1.0 in the Xcode project.

Local regenerate (Linux is fine): `npm ci && npx -y node@24 node_modules/@capacitor/cli/bin/capacitor sync ios`
(Capacitor 9's CLI needs Node 24).

## Not done yet (needed before App Review)
- Apple In-App Purchase for memberships bought in the app (Apple guideline 3.1.1), with an optional link to website
  checkout (allowed on the US storefront). Until then the app shows the website's Stripe checkout.
- In-app account deletion (guideline 5.1.1(v)): the account menu's Delete account only explains how to email us.
- App Store listing: screenshots, description, privacy answers, review login (playreview@claimclub.io exists for Google).
- Dec 28: key check passed (apps read, certificates read, no apps yet). Bundle ID registered by .github/workflows/ios-asc.yml.
