package com.somniel.metabolic.oauthfixture;
import android.app.*;import android.content.*;import android.os.Bundle;import android.view.*;import android.webkit.WebView;
import java.util.concurrent.*;import java.util.concurrent.atomic.AtomicReference;
public final class MigrationAcceptance extends Instrumentation {
 private Bundle args;static final String PKG="com.somniel.metabolic";
 private void ok(boolean v,String m){if(!v)throw new AssertionError(m);}
 private WebView find(View v){if(v instanceof WebView)return (WebView)v;if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){WebView w=find(g.getChildAt(i));if(w!=null)return w;}}return null;}
 private String js(WebView w,String x)throws Exception{CompletableFuture<String> f=new CompletableFuture<>();runOnMainSync(()->w.evaluateJavascript(x,f::complete));return f.get(20,TimeUnit.SECONDS);}
 private void waitJS(WebView w,String x,String m)throws Exception{long d=System.currentTimeMillis()+90000;while(System.currentTimeMillis()<d){try{if("true".equals(js(w,x)))return;}catch(TimeoutException ignored){}Thread.sleep(500);}throw new AssertionError(m);}
 @Override public void onCreate(Bundle b){super.onCreate(b);args=b;start();}
 @Override public void onStart(){Bundle out=new Bundle();try{
  String mode=args.getString("mode"),release=args.getString("expectedRelease");ok(release!=null&&release.matches("[A-Za-z0-9._-]+"),"missing exact signed release");
  Activity a=startActivitySync(new Intent(Intent.ACTION_MAIN).setClassName(PKG,"com.somniel.sur.metabolic.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
  AtomicReference<WebView> ref=new AtomicReference<>();runOnMainSync(()->ref.set(find(a.getWindow().getDecorView())));WebView w=ref.get();ok(w!=null,"WebView not found");waitJS(w,"document.documentElement.dataset.appReady==='true'","actual app not ready");
  android.content.SharedPreferences p=getTargetContext().getSharedPreferences("sur-v2",0);
  if("seed".equals(mode)){
   ok("true".equals(js(w,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1')||'{}');let x=new Date();x.setDate(x.getDate()-1);let day=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');d.showTdeeBubble=true;d.measurementSystem='imperial';d.theme='forest';d.foods=[{id:'sur-oauth-ci-diary',date:day,name:'SUR OAuth Acceptance Apple',source:'CI fixture',grams:100,basisUnit:'g',serving:{label:'Custom Portion',amount:100,unit:'g',kind:'reference'},servings:1,meal:'Breakfast',nutrients:{kcal:52,protein:0.3,carbs:14,fat:0.2,fiber:2.4}}];localStorage.setItem('metabolic-v1',JSON.stringify(d));return true})()")),"guest seed");
   js(w,"window.__seeded=false;(async()=>{let c=await caches.open('sur-oauth-ci-cache');await c.put(location.origin+'/__sur-oauth-fixture-data__',new Response('keep-cache'));await new Promise((ok,bad)=>{let r=indexedDB.open('sur-oauth-ci-db',1);r.onupgradeneeded=()=>r.result.createObjectStore('proof');r.onerror=()=>bad(r.error);r.onsuccess=()=>{let db=r.result;let tx=db.transaction('proof','readwrite');tx.objectStore('proof').put('keep-idb','marker');tx.oncomplete=()=>{db.close();ok()};tx.onerror=()=>bad(tx.error)}});window.__seeded=true})()");
   waitJS(w,"window.__seeded===true","synthetic CacheStorage/IndexedDB seed failed");
   long end=System.currentTimeMillis()+120000;while(System.currentTimeMillis()<end&&!release.equals(p.getString("provisional",""))&&!release.equals(p.getString("current","")))Thread.sleep(500);
   ok(release.equals(p.getString("provisional",""))||release.equals(p.getString("current","")),"actual updater did not stage exact genuine public signed release");
  }else{
   waitJS(w,"document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(release),"actual signed release not ready");
   long end=System.currentTimeMillis()+40000;while(System.currentTimeMillis()<end&&(!release.equals(p.getString("current",""))||p.contains("provisional")))Thread.sleep(500);
   ok(release.equals(p.getString("current",""))&&!p.contains("provisional"),"real signed slot health not committed");
   ok("true".equals(js(w,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1'));return d.foods.some(x=>x.id==='sur-oauth-ci-diary'&&x.name==='SUR OAuth Acceptance Apple'&&x.nutrients.kcal===52)&&d.showTdeeBubble===true&&d.measurementSystem==='imperial'&&d.theme==='forest'})()")),"synthetic diary/preferences lost");
   js(w,"window.__retained=false;(async()=>{let c=await caches.open('sur-oauth-ci-cache');let r=await c.match(location.origin+'/__sur-oauth-fixture-data__');let b=r&&await r.text()==='keep-cache';let i=await new Promise((ok,bad)=>{let q=indexedDB.open('sur-oauth-ci-db',1);q.onupgradeneeded=()=>{q.transaction.abort();bad(Error('recreated'))};q.onerror=()=>bad(q.error);q.onsuccess=()=>{let db=q.result;let g=db.transaction('proof','readonly').objectStore('proof').get('marker');g.onsuccess=()=>{db.close();ok(g.result==='keep-idb')};g.onerror=()=>bad(g.error)}});window.__retained=b&&i})()");
   waitJS(w,"window.__retained===true","synthetic IndexedDB/CacheStorage lost");
   js(w,"window.__legacyGuard=false;fetch('https://api.github.com/repos/marcusdhaynes/MeTABolic/releases?per_page=30').then(r=>r.json()).then(r=>window.__legacyGuard=Array.isArray(r)&&r.length===0&&!document.getElementById('somniel-update-ribbon'))");
   waitJS(w,"window.__legacyGuard===true","old native update list/banner guard regressed");
   if("upgrade".equals(mode)){waitJS(w,"typeof SurOAuthMessage?.postMessage==='function'&&!!window.SurHealthMessage&&!!window.SurChromeMessage","OAuth/health/status bridge missing");ok(a.getActionBar()==null,"native title bar reappeared");}
  }
  out.putString("stream","PASS MIGRATION "+mode+" genuine signed release "+release+" and synthetic guest local state\n");finish(Activity.RESULT_OK,out);
 }catch(Throwable e){out.putString("stream","FAIL MIGRATION "+e.getClass().getSimpleName()+": "+e.getMessage()+"\n");finish(Activity.RESULT_CANCELED,out);}}
}
