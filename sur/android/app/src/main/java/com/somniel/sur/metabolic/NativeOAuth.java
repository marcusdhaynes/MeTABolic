package com.somniel.sur.metabolic;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import androidx.webkit.JavaScriptReplyProxy;
import org.json.JSONObject;

/** App-scoped system-browser OAuth broker: only nonce/time survive process death.
 * The verifier stays in trusted WebView storage. The returned authorization code
 * is transient and can be redeemed once by that same WebView. */
final class NativeOAuth {
  private final Activity activity;
  private final SharedPreferences pending;
  private NativeOAuthContract.Result result;
  private JavaScriptReplyProxy waiter;
  private String waiterNonce;
  NativeOAuth(Activity a){activity=a;pending=a.getSharedPreferences("metabolic-native-oauth-v1",0);}
  private boolean current(String n){return NativeOAuthContract.nonce(n)&&n.equals(pending.getString("nonce",""))&&NativeOAuthContract.fresh(pending.getLong("started",0),System.currentTimeMillis());}
  private boolean clear(){boolean removed=pending.edit().clear().commit();result=null;waiter=null;waiterNonce=null;return removed;}
  private void reply(JavaScriptReplyProxy to,String kind,String n,String code,String err){
    if(to==null)return;
    try{
      JSONObject out=new JSONObject().put("kind",kind).put("nonce",n);
      if(code!=null)out.put("code",code);
      if(err!=null)out.put("error",err);
      to.postMessage(out.toString());
    }catch(Exception ignored){}
  }
  void message(String raw,JavaScriptReplyProxy to){
    if(raw==null||raw.length()>512)return;
    try{
      JSONObject p=new JSONObject(raw);
      if(!(p.opt("action") instanceof String)||!(p.opt("nonce") instanceof String))return;
      String action=p.getString("action"),n=p.getString("nonce");
      if(!NativeOAuthContract.nonce(n))return;
      if("start".equals(action)&&p.length()==4){
        if(!(p.opt("provider") instanceof String)||!(p.opt("challenge") instanceof String))return;
        String provider=p.getString("provider"),challenge=p.getString("challenge");
        if(!NativeOAuthContract.provider(provider)||!NativeOAuthContract.challenge(challenge))return;
        // Replacing a transaction invalidates every previous return and waiter.
        clear();
        if(!pending.edit().putString("nonce",n).putLong("started",System.currentTimeMillis()).commit()){reply(to,"failure",n,null,"oauth_failed");return;}
        waiter=to;waiterNonce=n;
        try{
          activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(NativeOAuthContract.start(provider,n,challenge))).addCategory(Intent.CATEGORY_BROWSABLE));
          reply(to,"started",n,null,null);
        }catch(Exception e){clear();reply(to,"failure",n,null,"oauth_failed");}
      }else if("take".equals(action)&&p.length()==2){
        if(!current(n)){reply(to,"expired",n,null,"oauth_failed");return;}
        waiter=to;waiterNonce=n;deliver();
      }
    }catch(Exception ignored){}
  }
  void accept(Intent intent){
    if(intent==null||!Intent.ACTION_VIEW.equals(intent.getAction())||intent.getData()==null)return;
    String raw=intent.getDataString();
    // Remove callback data immediately; never write codes to preferences, files,
    // logs, app URL, or Android Activity intent after processing.
    intent.setData(null);
    if(result!=null)return;
    result=NativeOAuthContract.parse(raw,pending.getString("nonce",""),pending.getLong("started",0),System.currentTimeMillis());
    if(result!=null)deliver();
  }
  private void deliver(){
    if(result==null||waiter==null||!result.nonce.equals(waiterNonce)||!current(result.nonce))return;
    NativeOAuthContract.Result r=result;
    JavaScriptReplyProxy to=waiter;
    // Consume before notifying the WebView: duplicate external intents cannot
    // re-enter the transaction while its code is being redeemed.
    if(clear())reply(to,"callback",r.nonce,r.code,r.error);else reply(to,"failure",r.nonce,null,"oauth_failed");
  }
}
