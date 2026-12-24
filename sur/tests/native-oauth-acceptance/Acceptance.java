package com.somniel.metabolic.oauthfixture;
import android.app.*;import android.content.*;import android.net.Uri;import android.os.Bundle;import android.view.*;import android.webkit.WebView;
import java.util.concurrent.*;import java.io.*;import android.graphics.Bitmap;import java.util.concurrent.atomic.AtomicReference;

public final class Acceptance extends Instrumentation {
 static final String PKG="com.somniel.metabolic";
 private void require(boolean yes,String msg){if(!yes)throw new AssertionError(msg);}
 private WebView find(View v){if(v instanceof WebView)return (WebView)v;if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){WebView w=find(g.getChildAt(i));if(w!=null)return w;}}return null;}
 private String js(WebView w,String code)throws Exception{CompletableFuture<String> f=new CompletableFuture<>();runOnMainSync(()->w.evaluateJavascript(code,f::complete));return f.get(20,TimeUnit.SECONDS);}
 private void waitJS(WebView w,String code,String description)throws Exception{long deadline=System.currentTimeMillis()+75000;while(System.currentTimeMillis()<deadline){try{if("true".equals(js(w,code)))return;}catch(TimeoutException ignored){}Thread.sleep(500);}throw new AssertionError(description);}
 private void callback(String q){Intent i=new Intent(Intent.ACTION_VIEW,Uri.parse("com.somniel.metabolic://oauth/callback?"+q)).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);getTargetContext().startActivity(i);}
 private void open(WebView w)throws Exception{js(w,"document.querySelector('.profile-shortcut').click()");waitJS(w,"!!document.querySelector('dialog[open] [data-provider-id=google]')","actual account modal absent");}
 private void capture(String name)throws Exception{Bitmap b=getUiAutomation().takeScreenshot();if(b==null)throw new AssertionError("actual native screenshot unavailable");File dir=getTargetContext().getExternalFilesDir(null);try(FileOutputStream out=new FileOutputStream(new File(dir,name+".png"))){if(!b.compress(Bitmap.CompressFormat.PNG,100,out))throw new AssertionError("screenshot failed");}finally{b.recycle();}}
 private void close(WebView w)throws Exception{js(w,"document.querySelector('dialog[open] [data-account-close]').click()");waitJS(w,"!document.querySelector('dialog[open]')","account modal did not close");}
 @Override public void onCreate(Bundle args){super.onCreate(args);start();}
 @Override public void onStart(){Bundle out=new Bundle();try{
  Intent launch=new Intent(Intent.ACTION_MAIN).setClassName(PKG,"com.somniel.sur.metabolic.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
  Activity a=startActivitySync(launch);AtomicReference<WebView> web=new AtomicReference<>();runOnMainSync(()->web.set(find(a.getWindow().getDecorView())));WebView w=web.get();require(w!=null,"actual native WebView absent");
  waitJS(w,"document.documentElement.dataset.appReady==='true'&&typeof SurOAuthMessage?.postMessage==='function'&&typeof window.metabolicConnect==='function'","native entry/bridge not ready");
  // Mock public discovery and token endpoints, with actual egress disabled outside this app. No real user, provider, account or database call.
  js(w,"window.__guestBefore=localStorage.getItem('metabolic-v1');window.__policy={schemaVersion:1,disabled:[],enabledCustom:['custom:telegram']};window.__pkceCalls=0;window.__connected=0;window.__oldFetch=window.fetch;window.fetch=async(u,o={})=>{let p=String(u);if(p.includes('/provider-availability.json?'))return new Response(JSON.stringify(window.__policy),{status:200});if(p.endsWith('/auth/v1/settings'))return new Response(JSON.stringify({external:{google:true,github:true}}),{status:200});if(p.includes('grant_type=pkce')){window.__pkceCalls++;let b=JSON.parse(o.body);if(b.auth_code!=='synthetic-google-code'||b.code_verifier!==window.__proof)throw Error('bad synthetic proof');return new Response(JSON.stringify({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600}),{status:200})}if(p.endsWith('/auth/v1/user'))return new Response(JSON.stringify({id:'synthetic-fixture-only',email:'fixture@example.invalid',identities:[]}),{status:200});return window.__oldFetch(u,o)};window.metabolicConnect=async(i,u)=>{if(u.id!=='synthetic-fixture-only')throw Error('not synthetic');window.__connected++};true");
  AtomicReference<String> browser=new AtomicReference<>();
  ActivityMonitor monitor=new ActivityMonitor(){@Override public ActivityResult onStartActivity(Intent i){if(Intent.ACTION_VIEW.equals(i.getAction())&&i.getDataString()!=null&&i.getDataString().startsWith("https://marcusdhaynes.github.io/Somniel/somniel-login/account/#")){browser.set(i.getDataString());return new ActivityResult(Activity.RESULT_CANCELED,null);}return null;}};
  addMonitor(monitor);
  capture("native-home");open(w);waitJS(w,"!document.querySelector('[data-provider-id=google]').disabled&&!document.querySelector('[data-provider-id=telegram]').disabled&&document.querySelector('#keepSignedIn').checked===false","Google/Telegram not active or remember default incorrect through actual modal");capture("native-enabled");
  js(w,"document.querySelector('[data-provider-id=telegram]').click()");
  long end=System.currentTimeMillis()+15000;while(browser.get()==null&&System.currentTimeMillis()<end)Thread.sleep(100);
  String telegram=browser.getAndSet(null);require(telegram!=null&&telegram.contains("provider=custom%3Atelegram")&&telegram.contains("&challenge="),"Telegram system browser intent not intercepted");
  String nonce=Uri.parse(telegram).getEncodedFragment().split("&")[1].substring("nonce=".length());require(nonce.matches("[A-Za-z0-9_-]{32}"),"native nonce malformed");
  callback("nonce="+"X".repeat(32)+"&code=foreign");
  Thread.sleep(500);require("true".equals(js(w,"window.__pkceCalls===0&&!!localStorage.getItem('metabolic.native.oauth.v1')")),"foreign nonce not rejected");
  callback("nonce="+nonce+"&error=oauth_failed");
  waitJS(w,"!localStorage.getItem('metabolic.native.oauth.v1')&&window.__pkceCalls===0","Telegram synthetic cancellation not consumed");
  close(w);js(w,"window.__policy={schemaVersion:1,disabled:['google','custom:telegram'],enabledCustom:['custom:telegram']}");
  open(w);waitJS(w,"document.querySelector('[data-provider-id=google]').disabled&&document.querySelector('[data-provider-id=telegram]').disabled","dynamic disabled provider policy not applied");capture("native-disabled");
  close(w);js(w,"window.__policy={schemaVersion:1,disabled:[],enabledCustom:['custom:telegram']}");
  open(w);waitJS(w,"!document.querySelector('[data-provider-id=google]').disabled","dynamic Google re-enable absent");
  js(w,"document.querySelector('#keepSignedIn').click();document.querySelector('[data-provider-id=google]').click()");
  end=System.currentTimeMillis()+15000;while(browser.get()==null&&System.currentTimeMillis()<end)Thread.sleep(100);
  String google=browser.getAndSet(null);require(google!=null&&google.contains("provider=google")&&google.contains("&challenge="),"Google system browser intent not intercepted");
  String n=Uri.parse(google).getEncodedFragment().split("&")[1].substring("nonce=".length());
  require("true".equals(js(w,"window.__proof=JSON.parse(localStorage.getItem('metabolic.native.oauth.v1')).verifier;window.__proof.length===43")),"native verifier absent");
  callback("nonce="+n+"&code=synthetic-google-code");
  waitJS(w,"window.__pkceCalls===1&&window.__connected===1&&localStorage.getItem('metabolic.somniel.v1')==='fixture-refresh'&&!localStorage.getItem('metabolic.native.oauth.v1')&&!location.search.includes('code')","synthetic code exchange/session persistence failed");
  callback("nonce="+n+"&code=synthetic-google-code");Thread.sleep(800);require("true".equals(js(w,"window.__pkceCalls===1&&window.__connected===1")),"duplicate callback replayed");
  require("true".equals(js(w,"window.__guestBefore===localStorage.getItem('metabolic-v1')&&!!window.SurHealthMessage&&!!window.SurChromeMessage")),"existing guest store/bridge unavailable");
  removeMonitor(monitor);
  out.putString("stream","PASS actual native account modal, live-policy toggles, both exact system-browser intents, external callback nonce/cancel/replay, synthetic PKCE exchange and retained session; no real auth/account calls\n");
  finish(Activity.RESULT_OK,out);
 }catch(Throwable e){out.putString("stream","FAIL "+e.getClass().getSimpleName()+": "+e.getMessage()+"\n");finish(Activity.RESULT_CANCELED,out);}}
}
