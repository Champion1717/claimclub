/*
 * Google Play alternative billing (US) for Claimclub, Dec 17 2026.
 *
 * claimclub.io (gp.js) opens this activity with claimclub://billing?r=<path> right before a purchase made inside the app.
 * It shows Google's alternative billing notice, gets a one-use external transaction token from Google Play, and reopens
 * the app at https://www.claimclub.io<path>?gpt=<token>. The site sends the token with the Stripe checkout and the server
 * reports the sale to Google within 24 hours (api/_gplay.js). If Google Play says alternative billing is not available,
 * or the person closes the notice, the page is reopened with ?gperr=unavailable or ?gperr=canceled and nothing is sold.
 * Purchases on the website in a browser never come here.
 */
package io.claimclub.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import com.android.billingclient.api.AlternativeBillingOnlyReportingDetails;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;

public class BillingActivity extends Activity {
    private static final String SITE = "https://www.claimclub.io";
    private BillingClient client;
    private String back = "/check";
    private boolean finished = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Uri data = getIntent() != null ? getIntent().getData() : null;
        String r = data != null ? data.getQueryParameter("r") : null;
        // Only a path on claimclub.io is accepted, so the token can never be sent to another site.
        if (r != null && r.startsWith("/") && !r.startsWith("//") && !r.contains("\\") && r.length() < 2000) back = r;

        client = BillingClient.newBuilder(this)
                .enableAlternativeBillingOnly()
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .build();
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) { fail("unavailable"); return; }
                client.isAlternativeBillingOnlyAvailableAsync(availability -> {
                    if (availability.getResponseCode() != BillingClient.BillingResponseCode.OK) { fail("unavailable"); return; }
                    runOnUiThread(() -> client.showAlternativeBillingOnlyInformationDialog(BillingActivity.this, dialog -> {
                        int code = dialog.getResponseCode();
                        if (code == BillingClient.BillingResponseCode.USER_CANCELED) { fail("canceled"); return; }
                        if (code != BillingClient.BillingResponseCode.OK) { fail("unavailable"); return; }
                        client.createAlternativeBillingOnlyReportingDetailsAsync((tokenResult, details) -> {
                            if (tokenResult.getResponseCode() != BillingClient.BillingResponseCode.OK || details == null) { fail("unavailable"); return; }
                            AlternativeBillingOnlyReportingDetails d = details;
                            open("gpt", d.getExternalTransactionToken());
                        });
                    }));
                });
            }

            @Override
            public void onBillingServiceDisconnected() {
                fail("unavailable");
            }
        });
    }

    private void fail(String why) { open("gperr", why); }

    private void open(String key, String value) {
        runOnUiThread(() -> {
            if (finished) return;
            finished = true;
            Uri page = Uri.parse(SITE + back).buildUpon().appendQueryParameter(key, value).build();
            Intent i = new Intent(BillingActivity.this, LauncherActivity.class);
            i.setAction(Intent.ACTION_VIEW);
            i.setData(page);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(i);
            try { client.endConnection(); } catch (Exception ignored) { }
            finish();
        });
    }
}
