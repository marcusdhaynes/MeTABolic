package com.somniel.sur.metabolic;
// Thin SUR container derived from CI-green Pheme; ADDED file chooser + media
// permission grant (Pheme had neither). blob: downloads NOT bridged - see README gate.
import android.app.Activity; import android.content.Intent; import android.content.res.Configuration;
import android.net.Uri; import android.os.*; import android.webkit.*;
import android.view.WindowInsets; import android.view.WindowManager; import android.widget.FrameLayout;
import java.io.*; import java.util.*;
import androidx.webkit.WebViewCompat; import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
public class MainActivity extends Activity {
  private WebView web; private StatusSurface statusSurface; private SurUpdater sur; private final Handler h=new Handler(Looper.getMainLooper());
  private ValueCallback<Uri[]> picker; private HealthBridge health; private String shim; private NativeOAuth oauth;
  // Capacitor's previous default web origin was https://localhost. Keep that origin
  // and WebView profile to preserve existing diary data and offline preferences.
  private static final String ORIGIN="https://localhost";
  private SurUpdater.Boot boot; private String routePrefix; private boolean bootingProvisional,healthScheduled,wasStopped,externalReturn,suspendedHealth;
  private static final String ROUTE_ROOT="/__somniel_sur_native__/";
  private static final String MIGRATION="__native_migration__.html";
  private boolean appEntry(Uri uri){return trusted(uri)&&(routePrefix+"index.html").equals(uri.getPath());}
  private PermissionRequest cameraRequest;
  private static boolean trusted(Uri uri){
    return uri!=null&&"https".equals(uri.getScheme())&&"localhost".equals(uri.getHost())&&
      uri.getUserInfo()==null&&(uri.getPort()==-1||uri.getPort()==443);
  }
  @Override protected void onCreate(Bundle b){ super.onCreate(b);
    oauth=new NativeOAuth(this);oauth.accept(getIntent());
    sur=new SurUpdater(this); boot=sur.beginBoot(); bootingProvisional=boot.provisional;
    android.util.Log.i("MeTABolicSUR","Selected release "+boot.id+" provisional="+boot.provisional+" attempt="+boot.attempt);
    // Same HTTPS origin preserves LocalStorage/IndexedDB and native profile.
    // A never-before-used path namespace isolates the native bundle from legacy
    // HTTP caches and the former root-scoped web worker's root assets.
    routePrefix=ROUTE_ROOT+boot.id+"/";
    // Ask for camera only on a trusted web view request, not at every launch.
    web=new WebView(this);
    // Android's action/title bar must not compete with the app's own header.
    // On Android 11+ explicitly lay out edge-to-edge and reserve actual system
    // bars, cutouts and keyboard insets. The WebView starts directly below the
    // status bar and stays above navigation/IME; no artificial header or gap.
    getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    if(Build.VERSION.SDK_INT>=30){
      getWindow().setDecorFitsSystemWindows(false);
      getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
      getWindow().clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS);
      getWindow().setStatusBarColor(android.graphics.Color.TRANSPARENT);
      getWindow().setStatusBarContrastEnforced(false);
      StatusSurface root=new StatusSurface(this);
      statusSurface=root;
      root.addView(web,new FrameLayout.LayoutParams(-1,-1));
      root.setOnApplyWindowInsetsListener((view,insets)->{
        android.graphics.Insets safe=insets.getInsets(WindowInsets.Type.systemBars()|
          WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
        view.setPadding(safe.left,safe.top,safe.right,safe.bottom);
        root.insetTop(safe.top);
        return WindowInsets.CONSUMED;
      });
      setContentView(root);
      root.requestApplyInsets();
    }else{
      // Pre-30 Android naturally fits the NoActionBar window to system bars.
      setContentView(web);
    }
    health=new HealthBridge(this,web);
    // A global addJavascriptInterface can be called by untrusted frames.
    // AndroidX enforces the source origin; also reject subframe messages.
    if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
      WebViewCompat.addWebMessageListener(web,"SurOAuthMessage",Collections.singleton(ORIGIN),
        (view,message,sourceOrigin,isMainFrame,replyProxy)->{
          if(!isMainFrame||!trusted(sourceOrigin)||view.getUrl()==null||!appEntry(Uri.parse(view.getUrl())))return;
          oauth.message(message.getData(),replyProxy);
        });
      WebViewCompat.addWebMessageListener(web,"SurHealthMessage",Collections.singleton(ORIGIN),
        (view,message,sourceOrigin,isMainFrame,replyProxy)->{
          if(!isMainFrame||!trusted(sourceOrigin)||view.getUrl()==null||!appEntry(Uri.parse(view.getUrl())))return;
          try{
            String raw=message.getData();
            if(raw==null||raw.length()>65536)return;
            JSONObject request=new JSONObject(raw);
            health.call(request.getString("id"),request.getString("method"),request.getString("args"));
          }catch(Exception ignored){}
        });
      if(statusSurface!=null)WebViewCompat.addWebMessageListener(web,"SurChromeMessage",Collections.singleton(ORIGIN),
        (view,message,sourceOrigin,isMainFrame,replyProxy)->{
          if(!isMainFrame||!trusted(sourceOrigin)||view.getUrl()==null||!appEntry(Uri.parse(view.getUrl())))return;
          statusSurface.submit(message.getData());
        });
    }
    try{ shim=new String(getAssets().open("sur-health-shim.js").readAllBytes(),java.nio.charset.StandardCharsets.UTF_8); }
    catch(Exception e){ shim=""; }
    shim="if(window.SurHealthMessage&&window.top===window.self){window.SurHealthNative={call:function(id,method,args){window.SurHealthMessage.postMessage(JSON.stringify({id:id,method:method,args:args}));}};}\n"+shim;
    WebSettings s=web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setMediaPlaybackRequiresUserGesture(false);
    // Bundle and verified slots are served locally; bypass HTTP cache without
    // clearing it, which also leaves every user data store intact.
    s.setCacheMode(WebSettings.LOAD_NO_CACHE);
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
        if(trusted(uri)){
          String path=uri.getPath();
          if(path!=null&&path.startsWith(routePrefix))return false;
          if(request.isForMainFrame()&&("/".equals(path)||"/index.html".equals(path))){
            Uri redirected=Uri.parse(ORIGIN+routePrefix+"index.html").buildUpon()
              .encodedQuery(uri.getEncodedQuery()).encodedFragment(uri.getEncodedFragment()).build();
            v.loadUrl(redirected.toString());
          }
          return true;
        }
        // Keep the native bridge out of untrusted pages; user-requested web
        // links open outside the app, never inside its privileged WebView.
        if(request.isForMainFrame()&&request.hasGesture()&&"https".equals(uri.getScheme())){
          try{ startActivity(new Intent(Intent.ACTION_VIEW,uri)); }catch(Exception ignored){}
        }
        return true;
      }
      @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
        if(LegacyReleaseListGuard.matches(r.getUrl(),r.getMethod())) return LegacyReleaseListGuard.response(r.getMethod());
        if(!trusted(r.getUrl())) return null; // other APIs = real network
        String route=r.getUrl().getPath();
        if("/sw.js".equals(route))return resp("text/javascript",new ByteArrayInputStream(new byte[0]));
        if(route==null||!route.startsWith(routePrefix))return missing();
        String path="/"+route.substring(routePrefix.length());if(path.equals("/"))path="/index.html";
        if(path.contains("\\")||Arrays.asList(path.split("/")).contains("..")||Arrays.asList(path.split("/")).contains("."))return missing();
        if(path.equals("/"+MIGRATION))return migrationPage(r.getUrl());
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
            String tag="<script>"+marker+(shim==null?"":shim)+(statusSurface==null?"":StatusSurface.SCRIPT)+"</script>";
            int i=html.indexOf("</head>");
            html=(i>=0)?html.substring(0,i)+tag+html.substring(i):tag+html;
            return resp("text/html",new ByteArrayInputStream(html.getBytes(java.nio.charset.StandardCharsets.UTF_8))); }
          return resp(mime(path),in);
        }catch(Exception e){ return missing(); } }
      @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){
        if(bootingProvisional&&appEntry(Uri.parse(url)))scheduleHealth();
      }
     });
    boolean tv=(getResources().getConfiguration().uiMode&Configuration.UI_MODE_TYPE_MASK)==Configuration.UI_MODE_TYPE_TELEVISION;
    web.loadUrl(ORIGIN+routePrefix+MIGRATION+(tv?"?sur-tv=1":""));
    // A migration that cannot reach the selected page must never mark an old
    // page healthy; rollback if the local entry was not even started.
    if(bootingProvisional)h.postDelayed(()->{
      if(bootingProvisional&&!suspendedHealth&&!healthScheduled){bootingProvisional=false;sur.rollback(boot.id,boot.attempt);recreate();}
    },12000);
    // onResume is the only update trigger; a new Activity never starts a background worker.
  }
  @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);externalReturn=true;if(oauth!=null)oauth.accept(intent);}
  @Override protected void onActivityResult(int q,int c,Intent d){ super.onActivityResult(q,c,d);externalReturn=true;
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
    final String expected=boot.id;final int attempt=boot.attempt;
    h.postDelayed(()->web.evaluateJavascript(
      "(location.origin==='https://localhost'&&document.documentElement.dataset.appReady==='true'&&document.documentElement.dataset.surReleaseId==="+JSONObject.quote(expected)+")",ok->{
        if(!bootingProvisional||suspendedHealth)return;
        bootingProvisional=false;
        if("true".equals(ok)&&sur.healthOk(expected,attempt))return;
        android.util.Log.w("MeTABolicSUR","Exact boot health failed: "+expected+" attempt "+attempt+" ready="+("true".equals(ok)));
        sur.rollback(expected,attempt);
        // Destroy the provisional WebView; never change its resource source mid-page.
        recreate();
      }),Math.max(500,Math.min(sur.healthTimeoutMs(),8000)));
  }
  @Override protected void onResume(){
    super.onResume();
    if(statusSurface!=null)statusSurface.foreground(true);
    boolean returned=wasStopped, external=externalReturn;
    wasStopped=false;externalReturn=false;
    if(sur!=null){
      // Android can retain the launch Activity after Home/Back. Activate a
      // staged release when the app is genuinely reopened, not just if the
      // entire OS process was killed. Never interrupt an external flow.
      boolean oauthPending=NativeOAuthContract.fresh(getSharedPreferences("metabolic-native-oauth-v1",0).getLong("started",0),System.currentTimeMillis());
      if(returned&&!external&&!oauthPending&&picker==null&&cameraRequest==null&&
         ((!bootingProvisional&&sur.hasStagedRelease())||(bootingProvisional&&suspendedHealth))){
        recreate();return;
      }
      if(bootingProvisional&&suspendedHealth){suspendedHealth=false;scheduleHealth();}
      sur.foreground(true);sur.checkAsync();
    }
  }
  @Override protected void onStop(){
    wasStopped=true;
    if(bootingProvisional){suspendedHealth=true;healthScheduled=false;h.removeCallbacksAndMessages(null);}
    super.onStop();
  }
  @Override protected void onPause(){if(statusSurface!=null)statusSurface.foreground(false);if(sur!=null)sur.foreground(false);super.onPause();}
  @Override protected void onDestroy(){ bootingProvisional=false; if(statusSurface!=null)statusSurface.foreground(false); if(sur!=null)sur.foreground(false);h.removeCallbacksAndMessages(null); super.onDestroy(); }
  private WebResourceResponse migrationPage(Uri source){
    String target=ORIGIN+routePrefix+"index.html"+("1".equals(source.getQueryParameter("sur-tv"))?"?sur-tv=1":"");
    // Retire only this app's old root SW if its worker script is /sw.js.
    // No WebStorage, CacheStorage, cookies, IndexedDB, or app data is erased.
    // The release-specific path remains safe even if unregister is unavailable.
    String body="<!doctype html><html><head><title>MeTABolic</title></head><body><p>Opening MeTABolic…</p><script>"+
      "(async()=>{const target="+JSONObject.quote(target)+";try{if(navigator.serviceWorker){await Promise.race([(async()=>{"+
      "for(const r of await navigator.serviceWorker.getRegistrations()){if(r.scope!==location.origin+'/')continue;"+
      "const workers=[r.active,r.waiting,r.installing].filter(Boolean);if(workers.some(w=>{const u=new URL(w.scriptURL);return u.origin===location.origin&&u.pathname==='/sw.js';}))await r.unregister();}"+
      "})(),new Promise(resolve=>setTimeout(resolve,2000))]);}}catch(e){}finally{location.replace(target);}})();"+
      "</script></body></html>";
    return resp("text/html",new ByteArrayInputStream(body.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  }
  static WebResourceResponse missing(){return new WebResourceResponse("text/plain",null,404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
  static WebResourceResponse resp(String m,InputStream in){
    // Disallow
    // embedded frames and active objects on the trusted app origin.
    Map<String,String> headers=new HashMap<>();
    headers.put("Cache-Control","no-store");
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
