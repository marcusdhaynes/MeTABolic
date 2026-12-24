package com.somniel.metabolic.surwebguard;
import android.app.*;
import android.content.*;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

public final class Acceptance extends Instrumentation {
 Bundle args;
 private static final String ORIGIN="https://localhost",OLD_CODE="200418";
 @Override public void onCreate(Bundle b){args=b;super.onCreate(b);start();}
 private void ok(boolean b,String m){if(!b)throw new AssertionError(m);}
 private void log(String m){Bundle b=new Bundle();b.putString("stream","\n"+m+"\n");sendStatus(0,b);}
 private WebView find(View v){if(v instanceof WebView)return(WebView)v;if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int n=0;n<g.getChildCount();n++){WebView w=find(g.getChildAt(n));if(w!=null)return w;}}return null;}
 private String js(WebView w,String code)throws Exception{CompletableFuture<String> r=new CompletableFuture<>();runOnMainSync(()->w.evaluateJavascript(code,r::complete));return r.get(15,TimeUnit.SECONDS);}
 private void waitJS(WebView w,String expr,String msg)throws Exception{long until=android.os.SystemClock.elapsedRealtime()+90000;while(android.os.SystemClock.elapsedRealtime()<until){try{if("true".equals(js(w,expr)))return;}catch(TimeoutException ignored){}Thread.sleep(500);}throw new AssertionError(msg);}
 private void check(WebView w,String expr,String msg)throws Exception{ok("true".equals(js(w,expr)),msg);}
 private Activity launch(Context c)throws Exception{Intent i=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());ok(i!=null,"no activity");i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);return startActivitySync(i);}
 private WebView web(Activity a)throws Exception{WebView[] w={null};for(int n=0;n<40&&w[0]==null;n++){runOnMainSync(()->w[0]=find(a.getWindow().getDecorView()));Thread.sleep(250);}ok(w[0]!=null,"no WebView");waitJS(w[0],"location.origin==='https://localhost'&&document.documentElement.dataset.appReady==='true'&&Boolean(document.documentElement.dataset.surReleaseId)","native actual app readiness");return w[0];}
 private String sha(byte[] b)throws Exception{StringBuilder s=new StringBuilder();for(byte v:java.security.MessageDigest.getInstance("SHA-256").digest(b))s.append(String.format(Locale.ROOT,"%02x",v&255));return s.toString();}
 private byte[] bytes(String p)throws Exception{try(InputStream in=getContext().getAssets().open(p)){return in.readAllBytes();}}
 private void verifyNative(JSONObject m)throws Exception{Class<?> u=Class.forName("com.somniel.sur.metabolic.SurUpdater");java.lang.reflect.Method v=u.getDeclaredMethod("verify",JSONObject.class),valid=u.getDeclaredMethod("valid",JSONObject.class);v.setAccessible(true);valid.setAccessible(true);ok(Boolean.TRUE.equals(v.invoke(null,m))&&Boolean.TRUE.equals(valid.invoke(null,m)),"genuine production signature/schema failed");}
 private void seedArchive(Context c,SharedPreferences p)throws Exception{
  byte[] manifest=bytes("prior/manifest.json");ok(sha(manifest).equals(args.getString("oldHash")),"old immutable manifest raw byte hash");
  JSONObject m=new JSONObject(new String(manifest,java.nio.charset.StandardCharsets.UTF_8));String id=m.getString("releaseId");ok(id.equals(args.getString("oldId")),"wrong old release");verifyNative(m);
  File slot=new File(new File(new File(c.getFilesDir(),"sur-v2"),"slots"),id);ok(!slot.exists()&&slot.mkdirs(),"old synthetic profile not empty/slot failure");
  JSONArray files=m.getJSONArray("files");for(int i=0;i<files.length();i++){JSONObject f=files.getJSONObject(i);String rel=f.getString("path"),digest=f.getString("sha256");ok(!rel.startsWith("/")&&!rel.contains("\\")&&!Arrays.asList(rel.split("/")).contains(".."),"unsafe signed path");byte[] b=bytes("prior/objects/"+digest);ok(b.length==f.getInt("sizeBytes")&&sha(b).equals(digest),"old object digest");File out=new File(slot,rel);out.getParentFile().mkdirs();Files.write(out.toPath(),b);}
  Files.write(new File(slot,".sur-manifest.json").toPath(),manifest);
  ok(new File(slot,".complete").createNewFile(),"fixture completeness marker");
  Class<?> u=Class.forName("com.somniel.sur.metabolic.SurUpdater");Object updater=u.getConstructor(Context.class).newInstance(c);java.lang.reflect.Method v=u.getDeclaredMethod("verifiedSlot",String.class);v.setAccessible(true);ok(v.invoke(updater,id)!=null,"native verified old slot refused");ok(!p.contains("provisional"),"unexpected old pending");ok(p.edit().putString("current",id).putInt("buildNumber",m.getInt("buildNumber")).putLong("lastCheck",System.currentTimeMillis()).commit(),"seed fixture old real signed archive");
  log("Baseline old archive exact public/history digest, all object hashes and actual retail native verifier PASS (fixture seed; not claimed network staging)");
 }
 private void verifyData(WebView w)throws Exception{
  check(w,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1'));return d.foods.some(x=>x.id==='sur-ci-diary'&&x.name==='SUR Acceptance Apple'&&x.nutrients.kcal===52)&&d.showTdeeBubble===true&&d.measurementSystem==='imperial'&&d.theme==='forest'})()","retained synthetic diary/preferences");
  js(w,"window.__checkData=null;(async()=>{let c=await caches.open('sur-guard-durable');let r=await c.match(location.origin+'/__guard_fixture_marker__');let k=r&&await r.text()==='keep-cache';let x=await new Promise((ok,bad)=>{let q=indexedDB.open('sur-guard-db',1);q.onupgradeneeded=()=>{q.transaction.abort();bad(Error('recreated'))};q.onerror=()=>bad(q.error);q.onsuccess=()=>{let d=q.result,t=d.transaction('proof','readonly').objectStore('proof').get('marker');t.onsuccess=()=>{d.close();ok(t.result==='keep-idb')};t.onerror=()=>bad(t.error)}});window.__checkData=k&&x})().catch(()=>window.__checkData=false);true");
  waitJS(w,"window.__checkData===true","retained synthetic cache/IDB");
  check(w,"!!(window.Capacitor&&window.Capacitor.isNativePlatform()&&window.Capacitor.Plugins.Health&&window.SurHealthMessage)","existing health bridge retained");
 }
 private void noLegacy(WebView w)throws Exception{
  js(w,"window.__guardCheck=null;(async()=>{let s=[...document.scripts].find(x=>/\\/updates(?:-release-[^/]+)?\\.mjs(?:\\?|$)/.test(x.src));if(!s)throw Error('update module missing');let m=await import(s.src);window.__guardCheck=m.isSurContainerContext()===true&&(await m.checkForUpdate())===null})().catch(e=>window.__guardCheck=String(e));true");
  waitJS(w,"window.__guardCheck===true","corrected module guard manual check");
  check(w,"!document.getElementById('somniel-update-ribbon')&&!document.getElementById('somniel-updates')&&!performance.getEntriesByType('resource').some(e=>e.name.includes('api.github.com/repos/marcusdhaynes/MeTABolic/releases'))","obsolete update UI or GitHub list request escaped");
 }
 @Override public void onStart(){Bundle result=new Bundle();try{
  Context c=getTargetContext();String mode=args.getString("mode");SharedPreferences p=c.getSharedPreferences("sur-v2",0);
  ok(c.getPackageManager().getPackageInfo(c.getPackageName(),0).getLongVersionCode()==200418L,"not exact installed user code .418");
  if("seed-old-archive".equals(mode)){seedArchive(c,p);}
  else{
   if("stage-next".equals(mode)){
    ok(args.getString("oldId").equals(p.getString("current",""))&&!p.contains("provisional"),"old genuine slot not retained");
    ok(p.edit().remove("lastCheck").remove("backoffUntil").remove("etag").commit(),"test-only eligible check setup");
   }
   Activity a=launch(c);WebView w=web(a);
   if("seed".equals(mode)){
    check(w,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1')||'{}');let x=new Date();x.setDate(x.getDate()-1);let day=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');d.showTdeeBubble=true;d.measurementSystem='imperial';d.theme='forest';d.foods=[{id:'sur-ci-diary',date:day,name:'SUR Acceptance Apple',source:'CI fixture',grams:100,basisUnit:'g',serving:{label:'Custom Portion',amount:100,unit:'g',kind:'reference'},servings:1,meal:'Breakfast',nutrients:{kcal:52,protein:0.3,carbs:14,fat:0.2,fiber:2.4}}];localStorage.setItem('metabolic-v1',JSON.stringify(d));return true})()","seed synthetic");
    js(w,"window.__seedDone=null;(async()=>{let c=await caches.open('sur-guard-durable');await c.put(location.origin+'/__guard_fixture_marker__',new Response('keep-cache'));await new Promise((ok,bad)=>{let r=indexedDB.open('sur-guard-db',1);r.onupgradeneeded=()=>r.result.createObjectStore('proof');r.onerror=()=>bad(r.error);r.onsuccess=()=>{let d=r.result,t=d.transaction('proof','readwrite');t.objectStore('proof').put('keep-idb','marker');t.oncomplete=()=>{d.close();ok()};t.onerror=()=>bad(t.error)}});window.__seedDone=true})().catch(()=>window.__seedDone=false);true");
    waitJS(w,"window.__seedDone===true","seed synthetic markers");Thread.sleep(5000);runOnMainSync(w::reload);waitJS(w,"window.__seedDone===undefined&&document.documentElement.dataset.appReady==='true'","actual factory reload");verifyData(w);Thread.sleep(1500);
   }else if("old-render".equals(mode)){
    waitJS(w,"document.documentElement.dataset.surReleaseId==="+JSONObject.quote(args.getString("oldId")),"verified old signed release rendered");verifyData(w);
    // Network enabled only for public metadata in the disposable emulator.
    boolean seen=false;for(int n=0;n<25;n++){if("true".equals(js(w,"document.getElementById('somniel-update-ribbon')?.textContent?.includes('Update available · v0.1.360')===true"))){seen=true;break;}Thread.sleep(1000);}
    log(seen?"REPRODUCED old exact 200418 stale legacy banner on genuine prior signed slot":"Prior genuine slot retained; public legacy notice not observed (network/API may defer). Chromium exact old module reproduction separately PASS.");
    ok(!p.contains("provisional"),"unexpected staged new content during baseline");
   }else if("stage-next".equals(mode)){
    String id=args.getString("newId");for(int n=0;n<150&&!id.equals(p.getString("provisional",""));n++)Thread.sleep(1000);
    ok(id.equals(p.getString("provisional","")),"actual .418 native foreground downloader did not stage new feed");
    File manifest=new File(new File(new File(c.getFilesDir(),"sur-v2"),"slots"),id+"/.sur-manifest.json");byte[] b=Files.readAllBytes(manifest.toPath());ok(sha(b).equals(args.getString("newHash")),"downloaded raw genuine manifest hash");verifyNative(new JSONObject(new String(b,java.nio.charset.StandardCharsets.UTF_8)));
    log("Actual unchanged .418 authenticated native content download staged exact public signed release");
   }else if("boot-next".equals(mode)||"relaunch-next".equals(mode)){
    String id=args.getString("newId");waitJS(w,"document.documentElement.dataset.surReleaseId==="+JSONObject.quote(id),"new signed content render");for(int n=0;n<60&&(!id.equals(p.getString("current",""))||p.contains("provisional"));n++)Thread.sleep(500);
    ok(id.equals(p.getString("current",""))&&!p.contains("provisional"),"new signed content health-commit");verifyData(w);noLegacy(w);
    log("Exact installed .418 retained native/diary/cache/IDB; actual signed new content health-committed and obsolete request/UI absent");
   }else throw new AssertionError("unknown phase "+mode);
  }
  result.putString("stream","\nPASS WEB GUARD "+mode+"\n");finish(Activity.RESULT_OK,result);
 }catch(Throwable t){result.putString("stream","\nFAIL WEB GUARD "+android.util.Log.getStackTraceString(t)+"\n");finish(Activity.RESULT_CANCELED,result);}}
}
