package com.somniel.metabolic.oauthfixture;
import android.app.*;import android.content.*;import android.net.Uri;import android.os.Bundle;import android.view.*;import android.webkit.WebView;
import java.util.concurrent.*;import java.util.concurrent.atomic.AtomicReference;
public final class LiveAcceptance extends Instrumentation {
 static final String PKG="com.somniel.metabolic";private Bundle args;
 private void ok(boolean v,String m){if(!v)throw new AssertionError(m);}
 private WebView find(View v){if(v instanceof WebView)return (WebView)v;if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){WebView w=find(g.getChildAt(i));if(w!=null)return w;}}return null;}
 private String js(WebView w,String x)throws Exception{CompletableFuture<String> f=new CompletableFuture<>();runOnMainSync(()->w.evaluateJavascript(x,f::complete));return f.get(20,TimeUnit.SECONDS);}
 private void waitJS(WebView w,String x,String m)throws Exception{long d=System.currentTimeMillis()+75000;while(System.currentTimeMillis()<d){try{if("true".equals(js(w,x)))return;}catch(TimeoutException ignored){}Thread.sleep(500);}throw new AssertionError(m);}
 @Override public void onCreate(Bundle b){super.onCreate(b);args=b;start();}
 @Override public void onStart(){Bundle out=new Bundle();try{
  Activity a=startActivitySync(new Intent(Intent.ACTION_MAIN).setClassName(PKG,"com.somniel.sur.metabolic.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));AtomicReference<WebView> ref=new AtomicReference<>();runOnMainSync(()->ref.set(find(a.getWindow().getDecorView())));WebView w=ref.get();ok(w!=null,"native WebView absent");
  waitJS(w,"document.documentElement.dataset.appReady==='true'&&typeof SurOAuthMessage?.postMessage==='function'","actual native app not ready");
  ok("true".equals(js(w,"!localStorage.getItem('metabolic.somniel.v1')")),"expected synthetic guest only");
  js(w,"document.querySelector('.profile-shortcut').click()");
  waitJS(w,"!!document.querySelector('[data-provider-id=google]')&&!document.querySelector('[data-provider-id=google]').disabled&&!document.querySelector('[data-provider-id=telegram]').disabled","actual public central policy/settings do not enable Google and Telegram");
  AtomicReference<String> browser=new AtomicReference<>();ActivityMonitor monitor=new ActivityMonitor(){@Override public ActivityResult onStartActivity(Intent i){if(Intent.ACTION_VIEW.equals(i.getAction())&&i.getDataString()!=null&&i.getDataString().startsWith("https://marcusdhaynes.github.io/Somniel/somniel-login/account/#")){browser.set(i.getDataString());return new ActivityResult(Activity.RESULT_CANCELED,null);}return null;}};addMonitor(monitor);
  for(String provider:new String[]{"google","telegram"}){
   js(w,"document.querySelector('[data-provider-id="+provider+"]').click()");
   long end=System.currentTimeMillis()+30000;while(browser.get()==null&&System.currentTimeMillis()<end)Thread.sleep(150);
   String u=browser.getAndSet(null);ok(u!=null&&u.contains("provider="+("telegram".equals(provider)?"custom%3Atelegram":"google"))&&u.contains("&challenge="),"actual provider browser intent not reached");
   String nonce=Uri.parse(u).getEncodedFragment().split("&")[1].substring("nonce=".length());
   getTargetContext().startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("com.somniel.metabolic://oauth/callback?nonce="+nonce+"&error=oauth_failed")).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
   waitJS(w,"!localStorage.getItem('metabolic.native.oauth.v1')&&!localStorage.getItem('metabolic.somniel.v1')","synthetic cancellation did not return to guest");
   waitJS(w,"!!document.querySelector('[data-provider-id=google]')&&!document.querySelector('[data-provider-id=google]').disabled&&!document.querySelector('[data-provider-id=telegram]').disabled","actual public settings did not re-enable after cancellation");
  }
  removeMonitor(monitor);out.putString("stream","PASS LIVE public discovery actual WebView network and both exact fixed system-browser launch intents; intercepted before provider consent, no account or token\n");finish(Activity.RESULT_OK,out);
 }catch(Throwable e){out.putString("stream","FAIL LIVE "+e.getClass().getSimpleName()+": "+e.getMessage()+"\n");finish(Activity.RESULT_CANCELED,out);}}
}
