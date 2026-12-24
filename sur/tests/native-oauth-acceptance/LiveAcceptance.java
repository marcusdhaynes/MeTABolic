package com.somniel.metabolic.oauthfixture;
import android.app.*;import android.content.*;import android.net.Uri;import android.os.Bundle;import android.view.*;import android.webkit.WebView;
import java.util.concurrent.*;import java.util.concurrent.atomic.AtomicReference;
public final class LiveAcceptance extends Instrumentation {
 static final String PKG="com.somniel.metabolic";private Bundle args;private Activity active;private String phase="launch";
 private void ok(boolean v,String m){if(!v)throw new AssertionError(m);}
 private WebView find(View v){if(v instanceof WebView)return (WebView)v;if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){WebView w=find(g.getChildAt(i));if(w!=null)return w;}}return null;}
 private String js(WebView w,String x)throws Exception{CompletableFuture<String> f=new CompletableFuture<>();runOnMainSync(()->w.evaluateJavascript(x,f::complete));return f.get(20,TimeUnit.SECONDS);}
 private void startJS(WebView w,String x)throws Exception{try{js(w,x);}catch(TimeoutException delayed){mark("delayed UI callback, waiting for observed state without replay");}}
 private String readJS(WebView w,String x)throws Exception{long end=System.currentTimeMillis()+90000;while(System.currentTimeMillis()<end){try{return js(w,x);}catch(TimeoutException ignored){Thread.sleep(500);}}throw new AssertionError("WebView query timed out");}
 private void waitJS(WebView w,String x,String m)throws Exception{long d=System.currentTimeMillis()+75000;while(System.currentTimeMillis()<d){try{if("true".equals(readJS(w,x)))return;}catch(TimeoutException ignored){}Thread.sleep(500);}throw new AssertionError(m);}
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
 @Override public void onCreate(Bundle b){super.onCreate(b);args=b;start();}
 @Override public void onStart(){Bundle out=new Bundle();try{
  String expected=args.getString("expectedManifestSha");if(expected!=null)NetworkReadiness.verify(expected,this::mark);
  mark("actual native live launch");Activity a=startActivitySync(new Intent(Intent.ACTION_MAIN).setClassName(PKG,"com.somniel.sur.metabolic.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));active=a;AtomicReference<WebView> ref=new AtomicReference<>();runOnMainSync(()->ref.set(find(a.getWindow().getDecorView())));WebView w=ref.get();ok(w!=null,"native WebView absent");
  mark("actual native entry ready");waitJS(w,"document.documentElement.dataset.appReady==='true'&&typeof SurOAuthMessage?.postMessage==='function'","actual native app not ready");
  String release=args.getString("expectedRelease");ok(release!=null&&release.matches("[A-Za-z0-9._-]+"),"missing expected release");
  waitJS(w,"document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(release),"actual provider discovery not on exact expected release");
  mark("actual authenticated app entry release="+readJS(w,"document.documentElement.dataset.surReleaseId"));
  ok("true".equals(js(w,"!localStorage.getItem('metabolic.somniel.v1')")),"expected synthetic guest only");
  mark("actual real public discovery in account modal");candidateFocus(a);startJS(w,"document.querySelector('.profile-shortcut').click()");
  waitJS(w,"!!document.querySelector('[data-provider-id=google]')&&!document.querySelector('[data-provider-id=google]').disabled&&!document.querySelector('[data-provider-id=telegram]').disabled","actual public central policy/settings do not enable Google and Telegram");
  mark("actual Google and Telegram public flags active");AtomicReference<String> browser=new AtomicReference<>();ActivityMonitor monitor=new ActivityMonitor(){@Override public ActivityResult onStartActivity(Intent i){if(Intent.ACTION_VIEW.equals(i.getAction())&&i.getDataString()!=null&&i.getDataString().startsWith("https://marcusdhaynes.github.io/Somniel/somniel-login/account/#")){browser.set(i.getDataString());return new ActivityResult(Activity.RESULT_CANCELED,null);}return null;}};addMonitor(monitor);
  for(String provider:new String[]{"google","telegram"}){
   mark("actual "+provider+" browser intent");candidateFocus(a);startJS(w,"document.querySelector('[data-provider-id="+provider+"]').click()");
   long end=System.currentTimeMillis()+30000;while(browser.get()==null&&System.currentTimeMillis()<end)Thread.sleep(150);
   String u=browser.getAndSet(null);ok(u!=null&&u.contains("provider="+("telegram".equals(provider)?"custom%3Atelegram":"google"))&&u.contains("&challenge="),"actual provider browser intent not reached");
   String nonce=Uri.parse(u).getEncodedFragment().split("&")[1].substring("nonce=".length());
   mark("synthetic cancel and return "+provider);getTargetContext().startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("com.somniel.metabolic://oauth/callback?nonce="+nonce+"&error=oauth_failed")).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
   waitJS(w,"!localStorage.getItem('metabolic.native.oauth.v1')&&!localStorage.getItem('metabolic.somniel.v1')","synthetic cancellation did not return to guest");
   waitJS(w,"!!document.querySelector('[data-provider-id=google]')&&!document.querySelector('[data-provider-id=google]').disabled&&!document.querySelector('[data-provider-id=telegram]').disabled","actual public settings did not re-enable after cancellation");
  }
  removeMonitor(monitor);out.putString("stream","PASS LIVE public discovery actual WebView network and both exact fixed system-browser launch intents; intercepted before provider consent, no account or token\n");finish(Activity.RESULT_OK,out);
 }catch(Throwable e){out.putString("stream","FAIL LIVE phase="+phase+" "+e.getClass().getSimpleName()+": "+e.getMessage()+"\n");finish(Activity.RESULT_CANCELED,out);}}
}
