# Claimclub Android app (Trusted Web Activity), version 2 (1.1.0)

Generated Dec 17 2026 with Bubblewrap 1.28.1 from www.claimclub.io/manifest.webmanifest, same package (`io.claimclub.app`)
and start URL (`/?utm_source=app`) as version 1 (built with PWABuilder on Nov 20 2026).

What is new in version 2: Google Play alternative billing (US) for purchases made inside the app.
- `app/src/main/java/io/claimclub/app/BillingActivity.java`: opened by claimclub.io (`gp.js`) with
  `claimclub://billing?r=<path>` right before checkout. Shows Google's alternative billing notice, gets a one-use token
  from Google Play and reopens the site at `<path>?gpt=<token>`.
- `app/build.gradle`: adds `com.android.billingclient:billing:8.3.0`.
- `AndroidManifest.xml`: registers BillingActivity.
The website (any browser) is unchanged; only pages opened inside the app use this.

## Build and upload (needs Android Studio and the signing key)
1. Open this `android` folder in Android Studio (it downloads the Android SDK and Gradle).
2. Build > Generate Signed App Bundle > Android App Bundle, using `signing.keystore` from the PWABuilder zip
   (alias and passwords are in `signing-key-info.txt` in that zip). It must be the same key as version 1, or Google Play
   refuses the upload. Never put the keystore in this repo.
3. Play Console > Test and release > Production (or Internal testing first) > Create new release > upload the .aab.

## Test before release
Install it from Internal testing on an Android phone signed in with a license tester account (Play Console > Settings >
License testing). License tester purchases are not invoiced by Google. Start a purchase in the app: Google's notice should
appear, then the Stripe payment sheet. The sale should show in Vercel logs as `[gplay] reported`.
