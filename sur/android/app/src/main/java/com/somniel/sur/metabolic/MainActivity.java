package com.somniel.sur.metabolic;
// Thin SUR container derived from CI-green Pheme; ADDED file chooser + media
// permission grant (Pheme had neither). blob: downloads NOT bridged - see README gate.
import android.app.Activity; import android.content.Intent; import android.content.res.Configuration;
import android.net.Uri; import android.os.*; import android.webkit.*;
import java.io.*; import java.util.*;
import androidx.webkit.WebViewCompat; import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
public class MainActivity extends Activity {
  private WebView web; private SurUpdater sur; private final Handler h=new Handler(Looper.getMainLooper());
  private ValueCallback<Uri[]> picker; private HealthBridge health; private String shim;
  // Capacitor's previous default web origin was https://localhost. Keep that origin
  // and WebView profile to preserve existing diary data and offline preferences.
  private static final String ORIGIN="https://localhost";
  private SurUpdater.Boot boot; private boolean bootingProvisional,healthScheduled;
  private PermissionRequest cameraRequest;
  private static boolean trusted(Uri uri){
    return uri!=null&&"https".equals(uri.getScheme())&&"localhost".equals(uri.getHost())&&
      uri.getUserInfo()==null&&(uri.getPort()==-1||uri.getPort()==443);
  }
  @Override protected void onCreate(Bundle b){ super.onCreate(b);
    sur=new SurUpdater(this); boot=sur.beginBoot(); bootingProvisional=boot.provisional;
    // Ask for camera only on a trusted web view request, not at every launch.
    web=new WebView(this); setContentView(web);
    health=new HealthBridge(this,web);
    // A global addJavascriptInterface can be called by untrusted frames.
    // AndroidX enforces the source origin; also reject subframe messages.
    if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
      WebViewCompat.addWebMessageListener(web,"SurHealthMessage",Collections.singleton(ORIGIN),
        (view,message,sourceOrigin,isMainFrame,replyProxy)->{
          if(!isMainFrame||!trusted(sourceOrigin)||view.getUrl()==null||!trusted(Uri.parse(view.getUrl())))return;
          try{
            String raw=message.getData();
            if(raw==null||raw.length()>65536)return;
            JSONObject request=new JSONObject(raw);
            health.call(request.getString("id"),request.getString("method"),request.getString("args"));
          }catch(Exception ignored){}
        });
    }
    try{ shim=new String(getAssets().open("sur-health-shim.js").readAllBytes(),java.nio.charset.StandardCharsets.UTF_8); }
    catch(Exception e){ shim=""; }
    shim="if(window.SurHealthMessage&&window.top===window.self){window.SurHealthNative={call:function(id,method,args){window.SurHealthMessage.postMessage(JSON.stringify({id:id,method:method,args:args}));}};}\n"+shim;
    WebSettings s=web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setMediaPlaybackRequiresUserGesture(false);
    web.setWebChromeClient(new WebChromeClient(){
      @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p){
        if(v.getUrl()==null||!trusted(Uri.parse(v.getUrl())))return false;
        if(picker!=null)picker.onReceiveValue(null); picker=cb;
        try{ startActivityForResult(p.createIntent(),42); return true; }
        catch(Exception e){ picker=null; return false; } }
      @Override public void onPermissionRequest(final PermissionRequest r){
        runOnUiThread(()->{
          // This app declares CAMERA only. Never grant media audio, MIDI,
          // protected media, or unknown resources along with camera.
          if(!trusted(r.getOrigin())||!Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)){r.deny();return;}
          if(checkSelfPermission("android.permission.CAMERA")==android.content.pm.PackageManager.PERMISSION_GRANTED){
            r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});return;
          }
          if(cameraRequest!=null){r.deny();return;}
          cameraRequest=r; requestPermissions(new String[]{"android.permission.CAMERA"},7);
        }); }
      @Override public void onPermissionRequestCanceled(PermissionRequest r){if(cameraRequest==r)cameraRequest=null;} });
    web.setWebViewClient(new WebViewClient(){
      @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request){
        Uri uri=request.getUrl();
        if(trusted(uri))return false;
        // Keep the native bridge out of untrusted pages; user-requested web
        // links open outside the app, never inside its privileged WebView.
        if(request.isForMainFrame()&&request.hasGesture()&&"https".equals(uri.getScheme())){
          try{ startActivity(new Intent(Intent.ACTION_VIEW,uri)); }catch(Exception ignored){}
        }
        return true;
      }
      @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
        if(!trusted(r.getUrl())) return null; // APIs = real network
        String path=r.getUrl().getPath(); if(path==null||path.equals("/")) path="/index.html";
        if(path.endsWith("/sw.js")) return resp("text/javascript",new ByteArrayInputStream(new byte[0]));
        File slot=boot.slot; // One immutable source for the entire WebView lifetime.
        try{ InputStream in=null;
          if(slot!=null){ File f=new File(slot,path.substring(1));
            if(f.getCanonicalPath().startsWith(slot.getCanonicalPath()+File.separator)&&f.isFile())
              in=new FileInputStream(f); }
          if(slot==null)in=getAssets().open("www"+path);
          else if(in==null)throw new FileNotFoundException("Missing verified release asset");
          if(path.endsWith("/index.html")){
            String html=new String(in.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8);
            String marker="document.documentElement.dataset.surReleaseId="+JSONObject.quote(boot.id)+";";
            String tag="<script>"+marker+(shim==null?"":shim)+"</script>";
            int i=html.indexOf("</head>");
            html=(i>=0)?html.substring(0,i)+tag+html.substring(i):tag+html;
            return resp("text/html",new ByteArrayInputStream(html.getBytes(java.nio.charset.StandardCharsets.UTF_8))); }
          return resp(mime(path),in);
        }catch(Exception e){ return new WebResourceResponse("text/plain",null,404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0])); } }
     });
    boolean tv=(getResources().getConfiguration().uiMode&Configuration.UI_MODE_TYPE_MASK)==Configuration.UI_MODE_TYPE_TELEVISION;
    web.loadUrl(ORIGIN+"/index.html"+(tv?"?sur-tv=1":""));
    if(bootingProvisional)scheduleHealth();
    sur.checkAsync(); }
  @Override protected void onActivityResult(int q,int c,Intent d){ super.onActivityResult(q,c,d);
    if(q==42&&picker!=null){ picker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(c,d)); picker=null; }
    if(q==HealthBridge.REQUEST_CODE&&health!=null) health.onPermissionResult(c,d); }
  @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] results){
    super.onRequestPermissionsResult(requestCode,permissions,results);
    if(requestCode==7&&cameraRequest!=null){PermissionRequest req=cameraRequest;cameraRequest=null;
      if(results.length==1&&results[0]==android.content.pm.PackageManager.PERMISSION_GRANTED&&trusted(req.getOrigin())&&web.getUrl()!=null&&trusted(Uri.parse(web.getUrl())))
        req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
      else req.deny();
    }
  }
  void scheduleHealth(){
    if(healthScheduled)return;
    healthScheduled=true;
    final String expected=boot.id;
    h.postDelayed(()->web.evaluateJavascript(
      "(location.origin==='https://localhost'&&document.documentElement.dataset.appReady==='true'&&document.documentElement.dataset.surReleaseId==="+JSONObject.quote(expected)+")",ok->{
        if(!bootingProvisional)return;
        bootingProvisional=false;
        if("true".equals(ok)&&sur.healthOk(expected))return;
        sur.rollback(expected);
        // Destroy the provisional WebView; never change its resource source mid-page.
        recreate();
      }),Math.max(500,Math.min(sur.healthTimeoutMs(),8000)));
  }
  @Override protected void onResume(){ super.onResume(); if(sur!=null) sur.checkAsync(); }
  @Override protected void onDestroy(){ h.removeCallbacksAndMessages(null); super.onDestroy(); }
  static WebResourceResponse resp(String m,InputStream in){
    // Disallow
    // embedded frames and active objects on the trusted app origin.
    Map<String,String> headers=new HashMap<>();
    if("text/html".equals(m))headers.put("Content-Security-Policy","frame-src 'none'; object-src 'none'; frame-ancestors 'none'");
    return new WebResourceResponse(m,"utf-8",200,"OK",headers,in);
  }
  static String mime(String p){ String x=p.toLowerCase();
    if(x.endsWith(".html"))return"text/html"; if(x.endsWith(".js")||x.endsWith(".mjs"))return"text/javascript";
    if(x.endsWith(".css"))return"text/css"; if(x.endsWith(".json")||x.endsWith(".webmanifest"))return"application/json";
    if(x.endsWith(".wasm"))return"application/wasm"; if(x.endsWith(".svg"))return"image/svg+xml";
    if(x.endsWith(".png"))return"image/png"; if(x.endsWith(".jpg")||x.endsWith(".jpeg"))return"image/jpeg";
    if(x.endsWith(".webp"))return"image/webp"; if(x.endsWith(".ico"))return"image/x-icon";
    if(x.endsWith(".woff2"))return"font/woff2"; if(x.endsWith(".txt"))return"text/plain";
    return"application/octet-stream"; }
}
