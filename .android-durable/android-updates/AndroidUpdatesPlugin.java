package com.somniel.metabolic.android;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AndroidUpdates")
public class AndroidUpdatesPlugin extends Plugin {
    @PluginMethod public void status(PluginCall call) {
        boolean ready = Build.VERSION.SDK_INT >= 31 && AndroidUpdatePolicy.configured();
        JSObject state = new JSObject();
        state.put("available", ready);
        state.put("authorized", ready && getContext().getPackageManager().canRequestPackageInstalls());
        state.put("blocked", ready && AndroidUpdater.requiresManualInstall(getContext()));
        call.resolve(state);
    }

    @PluginMethod public void openInstallSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT < 31 || !AndroidUpdatePolicy.configured()) { call.reject("No APK update channel."); return; }
        getActivity().runOnUiThread(() -> {
            Uri pkg = Uri.parse("package:" + getContext().getPackageName());
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, pkg));
                call.resolve();
            } catch (ActivityNotFoundException denied) {
                call.reject("Android did not provide install-source settings.");
            }
        });
    }
}
