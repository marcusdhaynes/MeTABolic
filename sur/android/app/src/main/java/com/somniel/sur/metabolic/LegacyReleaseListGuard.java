package com.somniel.sur.metabolic;

import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** SUR owns authenticated content updates. Only the old WebView GitHub APK
 * list is made inert, including immutable factory/previous signed bundles.
 * Never interacts with SurUpdater, signed assets, native health bridges or
 * unrelated web requests. No private key, version spoofing, DOM hiding or
 * JavaScript override. The existing legacy module consumes an empty list.
 */
final class LegacyReleaseListGuard {
 private LegacyReleaseListGuard(){}
 static boolean matches(Uri uri,String method){
  return uri!=null&&("GET".equals(method)||"OPTIONS".equals(method))&&
    "https".equals(uri.getScheme())&&"api.github.com".equals(uri.getHost())&&
    uri.getUserInfo()==null&&(uri.getPort()==-1||uri.getPort()==443)&&
    "/repos/marcusdhaynes/MeTABolic/releases".equals(uri.getEncodedPath());
 }
 static WebResourceResponse response(String method){
  Map<String,String> headers=new HashMap<>();
  headers.put("Cache-Control","no-store");
  headers.put("Access-Control-Allow-Origin","https://localhost");
  headers.put("Vary","Origin");
  headers.put("Access-Control-Allow-Methods","GET, OPTIONS");
  headers.put("Access-Control-Allow-Headers","Accept");
  boolean preflight="OPTIONS".equals(method);
  return new WebResourceResponse("application/json","utf-8",preflight?204:200,
    preflight?"No Content":"OK",headers,
    new ByteArrayInputStream(preflight?new byte[0]:"[]".getBytes(StandardCharsets.UTF_8)));
 }
}
