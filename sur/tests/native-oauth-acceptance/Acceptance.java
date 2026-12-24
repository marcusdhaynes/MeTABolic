package com.somniel.metabolic.oauthfixture;
import android.app.*;import android.content.*;import android.net.Uri;import android.os.Bundle;import android.view.*;import android.webkit.WebView;
import java.util.concurrent.*;import java.io.*;import android.graphics.Bitmap;import java.util.concurrent.atomic.AtomicReference;

public final class Acceptance extends Instrumentation {
 static final String PKG="com.somniel.metabolic";private Activity active;private String phase="launch";
 private void require(boolean yes,String msg){if(!yes)throw new AssertionError(msg);}
 private WebView find(View v){if(v instanceof WebView)return (WebView)v;if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){WebView w=find(g.getChildAt(i));if(w!=null)return w;}}return null;}
 private String js(WebView w,String code)throws Exception{CompletableFuture<String> f=new CompletableFuture<>();runOnMainSync(()->w.evaluateJavascript(code,f::complete));return f.get(20,TimeUnit.SECONDS);}
 private void startJS(WebView w,String code)throws Exception{try{js(w,code);}catch(TimeoutException delayed){mark("delayed UI callback, waiting for observed state without replay");}}
 private String readJS(WebView w,String code)throws Exception{long end=System.currentTimeMillis()+90000;while(System.currentTimeMillis()<end){try{return js(w,code);}catch(TimeoutException ignored){Thread.sleep(500);}}throw new AssertionError("WebView query timed out");}
 private void waitJS(WebView w,String code,String description)throws Exception{long deadline=System.currentTimeMillis()+75000;while(System.currentTimeMillis()<deadline){try{if("true".equals(readJS(w,code)))return;}catch(TimeoutException ignored){}Thread.sleep(500);}throw new AssertionError(description);}
 private void callback(String q){Intent i=new Intent(Intent.ACTION_VIEW,Uri.parse("com.somniel.metabolic://oauth/callback?"+q)).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);getTargetContext().startActivity(i);}
 private void open(WebView w)throws Exception{candidateFocus(active);startJS(w,"document.querySelector('.profile-shortcut').click()");waitJS(w,"!!document.querySelector('dialog[open] [data-provider-id=google]')","actual account modal absent");}
 private void mark(String s){phase=s;Bundle status=new Bundle();status.putString("stream","PHASE "+s+"\n");sendStatus(1,status);}
 private boolean dismissPixelLauncherAnr() {
   android.view.accessibility.AccessibilityNodeInfo root=getUiAutomation().getRootInActiveWindow();
   if(root==null)return false;
   // Only the isolated AVD's exact system dialog for Pixel Launcher; never
   // dismiss a MeTABolic, permission, security, or unrelated process message.
   if(!"android".contentEquals(root.getPackageName()))return false;
   boolean exact=false;
   for(android.view.accessibility.AccessibilityNodeInfo n:root.findAccessibilityNodeInfosByText("Pixel Launcher isn't responding"))
     if("Pixel Launcher isn't responding".contentEquals(n.getText()))exact=true;
   if(!exact)return false;
   for(android.view.accessibility.AccessibilityNodeInfo n:root.findAccessibilityNodeInfosByText("Close app")){
     if(!"Close app".contentEquals(n.getText()))continue;
     for(android.view.accessibility.AccessibilityNodeInfo target=n;target!=null;target=target.getParent())
       if(target.isClickable()&&target.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK)){
         mark("Dismissed only unrelated Pixel Launcher ANR system dialog on disposable emulator");return true;}
   }
   throw new AssertionError("Exact unrelated Pixel Launcher ANR detected but Close app control unavailable");
 }
 private void candidateFocus(Activity a)throws Exception{
   for(int attempt=0;attempt<30;attempt++){
     if(dismissPixelLauncherAnr()){Thread.sleep(500);continue;}
     java.util.concurrent.atomic.AtomicBoolean focus=new java.util.concurrent.atomic.AtomicBoolean(false);
     runOnMainSync(()->focus.set(a.hasWindowFocus()));
     android.view.accessibility.AccessibilityNodeInfo root=getUiAutomation().getRootInActiveWindow();
     if(focus.get()&&root!=null&&root.getPackageName()!=null&&getTargetContext().getPackageName().contentEquals(root.getPackageName()))return;
     Thread.sleep(350);
   }
   throw new AssertionError("MeTABolic does not own active focused system window; refusing obscured screenshot");
 }
 private void capture(String name)throws Exception{candidateFocus(active);Thread.sleep(350);Bitmap b=getUiAutomation().takeScreenshot();if(b==null)throw new AssertionError("actual native screenshot unavailable");File dir=getTargetContext().getExternalFilesDir(null);try(FileOutputStream out=new FileOutputStream(new File(dir,name+".png"))){if(!b.compress(Bitmap.CompressFormat.PNG,100,out))throw new AssertionError("screenshot failed");}finally{b.recycle();}}
 private void close(WebView w)throws Exception{startJS(w,"document.querySelector('dialog[open] [data-account-close]').click()");waitJS(w,"!document.querySelector('.account-shell')","account modal did not remove its old dialog");}
 private String expectedRelease;private boolean factoryOnly;
 @Override public void onCreate(Bundle args){super.onCreate(args);expectedRelease=args.getString("expectedRelease");factoryOnly="true".equals(args.getString("factoryOnly"));start();}
 @Override public void onStart(){Bundle out=new Bundle();try{
  Intent launch=new Intent(Intent.ACTION_MAIN).setClassName(PKG,"com.somniel.sur.metabolic.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
  Activity a=startActivitySync(launch);active=a;AtomicReference<WebView> web=new AtomicReference<>();runOnMainSync(()->web.set(find(a.getWindow().getDecorView())));WebView w=web.get();require(w!=null,"actual native WebView absent");
  waitJS(w,"document.documentElement.dataset.appReady==='true'&&typeof SurOAuthMessage?.postMessage==='function'&&typeof window.metabolicConnect==='function'","native entry/bridge not ready");
  require(expectedRelease!=null&&expectedRelease.matches("[A-Za-z0-9._-]+"),"missing pinned genuine release");
  waitJS(w,"document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(expectedRelease),"OAuth banner proof not running exact new authenticated slot");
  // Mock public discovery and token endpoints, with actual egress disabled outside this app. No real user, provider, account or database call.
  startJS(w,"window.__guestBefore=localStorage.getItem('metabolic-v1');window.__policy={schemaVersion:1,disabled:[],enabledCustom:['custom:telegram']};window.__pkceCalls=0;window.__connected=0;window.__oldFetch=window.fetch;window.fetch=async(u,o={})=>{let p=String(u);if(p.includes('/provider-availability.json?'))return new Response(JSON.stringify(window.__policy),{status:200});if(p.endsWith('/auth/v1/settings'))return new Response(JSON.stringify({external:{google:true,github:true}}),{status:200});if(p.includes('grant_type=pkce')){window.__pkceCalls++;let b=JSON.parse(o.body);if(b.auth_code!=='synthetic-google-code'||b.code_verifier!==window.__proof)throw Error('bad synthetic proof');return new Response(JSON.stringify({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600}),{status:200})}if(p.endsWith('/auth/v1/user'))return new Response(JSON.stringify({id:'synthetic-fixture-only',email:'fixture@example.invalid',identities:[]}),{status:200});return window.__oldFetch(u,o)};window.metabolicConnect=async(i,u)=>{if(u.id!=='synthetic-fixture-only')throw Error('not synthetic');window.__connected++};true");
  waitJS(w,"typeof window.__oldFetch==='function'&&window.__pkceCalls===0","synthetic fetch adapter not installed");
  AtomicReference<String> browser=new AtomicReference<>();
  ActivityMonitor monitor=new ActivityMonitor(){@Override public ActivityResult onStartActivity(Intent i){if(Intent.ACTION_VIEW.equals(i.getAction())&&i.getDataString()!=null&&i.getDataString().startsWith("https://marcusdhaynes.github.io/Somniel/somniel-login/account/#")){browser.set(i.getDataString());return new ActivityResult(Activity.RESULT_CANCELED,null);}return null;}};
  addMonitor(monitor);
  mark("first native home and provider modal");capture("native-home");open(w);waitJS(w,"!document.querySelector('[data-provider-id=google]').disabled&&!document.querySelector('[data-provider-id=telegram]').disabled&&document.querySelector('#keepSignedIn').checked===false","Google/Telegram not active or remember default incorrect through actual modal");startJS(w,"document.querySelector('dialog[open] #socialLogin').scrollIntoView({block:'center'})");capture("native-enabled");
  mark("Telegram system-browser intent");startJS(w,"document.querySelector('[data-provider-id=telegram]').click()");
  long end=System.currentTimeMillis()+15000;while(browser.get()==null&&System.currentTimeMillis()<end)Thread.sleep(100);
  String telegram=browser.getAndSet(null);require(telegram!=null&&telegram.contains("provider=custom%3Atelegram")&&telegram.contains("&challenge="),"Telegram system browser intent not intercepted");
  String nonce=Uri.parse(telegram).getEncodedFragment().split("&")[1].substring("nonce=".length());require(nonce.matches("[A-Za-z0-9_-]{32}"),"native nonce malformed");
  mark("external wrong nonce rejection");callback("nonce="+"X".repeat(32)+"&code=foreign");
  Thread.sleep(500);require("true".equals(readJS(w,"window.__pkceCalls===0&&!!localStorage.getItem('metabolic.native.oauth.v1')")),"foreign nonce not rejected");
  mark("Telegram synthetic cancellation return");callback("nonce="+nonce+"&error=oauth_failed");
  waitJS(w,"!localStorage.getItem('metabolic.native.oauth.v1')&&window.__pkceCalls===0","Telegram synthetic cancellation not consumed");
  waitJS(w,"!!document.getElementById('auth-recovery')&&!document.getElementById('auth-recovery').hidden","recovery banner not visible after actual native cancellation");mark("auth-recovery banner visible after cancellation");capture("native-cancelled");
  mark("close old modal and re-open with disabled provider policy");close(w);startJS(w,"window.__policy={schemaVersion:1,disabled:['google','custom:telegram'],enabledCustom:['custom:telegram']}");
  open(w);waitJS(w,"document.querySelector('[data-provider-id=google]').disabled&&document.querySelector('[data-provider-id=telegram]').disabled","dynamic disabled provider policy not applied");startJS(w,"document.querySelector('dialog[open] #socialLogin').scrollIntoView({block:'center'})");capture("native-disabled");
  mark("reopen with re-enabled providers");close(w);startJS(w,"window.__policy={schemaVersion:1,disabled:[],enabledCustom:['custom:telegram']}");
  open(w);waitJS(w,"!document.querySelector('[data-provider-id=google]').disabled","dynamic Google re-enable absent");
  mark("Google checked remember native browser intent");startJS(w,"document.querySelector('#keepSignedIn').click();document.querySelector('[data-provider-id=google]').click()");
  end=System.currentTimeMillis()+15000;while(browser.get()==null&&System.currentTimeMillis()<end)Thread.sleep(100);
  String google=browser.getAndSet(null);require(google!=null&&google.contains("provider=google")&&google.contains("&challenge="),"Google system browser intent not intercepted");
  String n=Uri.parse(google).getEncodedFragment().split("&")[1].substring("nonce=".length());
  require("true".equals(readJS(w,"window.__proof=JSON.parse(localStorage.getItem('metabolic.native.oauth.v1')).verifier;window.__proof.length===43")),"native verifier absent");
  mark("synthetic Google PKCE exchange");callback("nonce="+n+"&code=synthetic-google-code");
  waitJS(w,"window.__pkceCalls===1&&window.__connected===1&&localStorage.getItem('metabolic.somniel.v1')==='fixture-refresh'&&!localStorage.getItem('metabolic.native.oauth.v1')&&!location.search.includes('code')","synthetic code exchange/session persistence failed");
  if(factoryOnly){mark("factory recovery banner visible after successful callback="+readJS(w,"!document.getElementById('auth-recovery').hidden"));}else{
   waitJS(w,"!!document.getElementById('auth-recovery')&&document.getElementById('auth-recovery').hidden","recovery banner remained visible after successful actual native callback");mark("auth-recovery banner hidden after successful callback");}
  capture("native-success");
  callback("nonce="+n+"&code=synthetic-google-code");Thread.sleep(800);require("true".equals(readJS(w,"window.__pkceCalls===1&&window.__connected===1")),"duplicate callback replayed");
  require("true".equals(readJS(w,"window.__guestBefore===localStorage.getItem('metabolic-v1')&&!!window.SurHealthMessage&&!!window.SurChromeMessage")),"existing guest store/bridge unavailable");
  removeMonitor(monitor);
  out.putString("stream","PASS actual native account modal, live-policy toggles, both exact system-browser intents, external callback nonce/cancel/replay, synthetic PKCE exchange and retained session; no real auth/account calls\n");
  finish(Activity.RESULT_OK,out);
 }catch(Throwable e){try{if(active!=null)capture("native-failure");}catch(Throwable ignored){}out.putString("stream","FAIL phase="+phase+" "+e.getClass().getSimpleName()+": "+e.getMessage()+"\n");finish(Activity.RESULT_CANCELED,out);}}
}
