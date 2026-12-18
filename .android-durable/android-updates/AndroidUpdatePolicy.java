package com.somniel.metabolic.android;

import java.net.URL;
import java.util.Locale;

final class AndroidUpdatePolicy {
    static final String PACKAGE = UpdateDistribution.PACKAGE;
    static final String CERT = UpdateDistribution.CERT;
    static final String BASE = "https://github.com/marcusdhaynes/MeTABolic/releases/download/";
    static final String FIXTURE_BASE = "http://10.0.2.2:8877/";
    static final String APK_NAME = "MeTABolic-Android.apk";
    static final String MANIFEST = UpdateDistribution.FIXTURE
            ? FIXTURE_BASE + "android-latest/metabolic-update.json"
            : BASE + "android-latest/metabolic-update.json";
    static final long MAX = 100L * 1024 * 1024;

    private AndroidUpdatePolicy() {}

    static boolean configured() { return CERT.matches("[a-f0-9]{64}"); }

    static boolean allowedUrl(URL u) {
        String host = u.getHost().toLowerCase(Locale.ROOT);
        if (u.getUserInfo() != null || u.getRef() != null) return false;
        if (UpdateDistribution.FIXTURE) {
            return "http".equals(u.getProtocol()) && host.equals("10.0.2.2") && u.getPort() == 8877
                    && u.getQuery() == null && (u.toString().equals(MANIFEST)
                    || u.getPath().matches("/android-[0-9]+/MeTABolic-Android\\.apk"));
        }
        if (!"https".equals(u.getProtocol()) || (u.getPort() != -1 && u.getPort() != 443)) return false;
        if (host.equals("github.com")) {
            return u.getQuery() == null && (u.toString().equals(MANIFEST)
                    || u.getPath().matches("/marcusdhaynes/MeTABolic/releases/download/android-[0-9]+/MeTABolic-Android\\.apk"));
        }
        return host.equals("release-assets.githubusercontent.com") || host.equals("objects.githubusercontent.com");
    }

    static boolean valid(String pkg, long code, String tag, long size, String digest) {
        return PACKAGE.equals(pkg) && code > 0 && code <= 2_100_000_000
                && ("android-" + code).equals(tag) && size > 0 && size < MAX
                && digest.matches("[0-9a-f]{64}");
    }

    static String apkUrl(long code) {
        return (UpdateDistribution.FIXTURE ? FIXTURE_BASE : BASE) + "android-" + code + "/" + APK_NAME;
    }
}
