package com.anshinfotech.appshelf;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * App Shelf native helper.
 *  - getInstalledApps(): launchable apps on the phone (needs the <queries> block in the manifest).
 *  - getSharedText():    text shared into the app before the web view was ready (cold start).
 *  - "shareReceived":    event fired when a link is shared while the app is already running.
 */
@CapacitorPlugin(name = "AppShelfNative")
public class AppShelfNativePlugin extends Plugin {

    private String pendingShare = null;

    @Override
    public void load() {
        captureShare(getActivity().getIntent(), false);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        captureShare(intent, true);
    }

    private void captureShare(Intent intent, boolean live) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        String type = intent.getType();
        if (type == null || !type.startsWith("text/")) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null || text.isEmpty()) return;
        // Mark the intent as handled so it is not imported twice if Android re-delivers it.
        intent.setAction(Intent.ACTION_MAIN);
        if (live) {
            JSObject data = new JSObject();
            data.put("text", text);
            notifyListeners("shareReceived", data, true);
        } else {
            pendingShare = text;
        }
    }

    @PluginMethod
    public void getSharedText(PluginCall call) {
        JSObject res = new JSObject();
        res.put("text", pendingShare == null ? "" : pendingShare);
        pendingShare = null;
        call.resolve(res);
    }

    @PluginMethod
    public void getInstalledApps(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            Intent main = new Intent(Intent.ACTION_MAIN, null);
            main.addCategory(Intent.CATEGORY_LAUNCHER);
            List<ResolveInfo> found = pm.queryIntentActivities(main, 0);
            String self = getContext().getPackageName();
            Set<String> seen = new HashSet<>();
            JSArray out = new JSArray();
            for (ResolveInfo ri : found) {
                String pkg = ri.activityInfo.packageName;
                if (pkg.equals(self) || !seen.add(pkg)) continue;
                ApplicationInfo ai = ri.activityInfo.applicationInfo;
                boolean system = (ai.flags & ApplicationInfo.FLAG_SYSTEM) != 0
                        && (ai.flags & ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) == 0;
                JSObject o = new JSObject();
                o.put("pkg", pkg);
                o.put("name", String.valueOf(ri.loadLabel(pm)));
                o.put("system", system);
                out.put(o);
            }
            JSObject res = new JSObject();
            res.put("apps", out);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Could not read installed apps", e);
        }
    }
}
