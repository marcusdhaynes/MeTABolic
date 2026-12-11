package com.somniel.metabolic.android;

import android.os.Build;
import android.widget.Toast;
import com.getcapacitor.BridgeActivity;

/** An open diary always wins over an APK restart, including after pressing Home. */
public class MainActivity extends BridgeActivity {
    private boolean protectedDiary;

    @Override protected void load() {
        if (Build.VERSION.SDK_INT >= 31 && AndroidUpdatePolicy.configured()) {
            if (UpdateDistribution.FIXTURE) android.webkit.WebView.setWebContentsDebuggingEnabled(true);
            protectedDiary = AndroidUpdateGuard.enterBrowser(this);
            if (!protectedDiary) {
                Toast.makeText(this, "MeTABolic is finishing an update. Open it again shortly.", Toast.LENGTH_SHORT).show();
                finish();
                return;
            }
            AndroidUpdateJob.schedule(this, false);
        }
        registerPlugin(AndroidUpdatesPlugin.class);
        super.load();
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setVerticalScrollBarEnabled(false);
            getBridge().getWebView().setHorizontalScrollBarEnabled(false);
        }
    }

    @Override public void onDestroy() {
        // The diary WebView closes before its updater lease is released.
        super.onDestroy();
        if (protectedDiary && AndroidUpdateGuard.exitBrowser()) AndroidUpdateJob.schedule(this, true);
        protectedDiary = false;
    }
}
