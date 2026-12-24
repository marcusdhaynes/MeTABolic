package com.somniel.metabolic.oauthfixture;
import android.app.*;import android.content.*;import android.os.Bundle;import android.view.*;import android.webkit.WebView;
import java.util.concurrent.*;import java.util.concurrent.atomic.AtomicReference;import java.io.*;import android.graphics.Bitmap;
public final class MigrationAcceptance extends Instrumentation {
 private Bundle args;private String phase="preflight";static final String PKG="com.somniel.metabolic";
 private void ok(boolean v,String m){if(!v)throw new AssertionError(m);}
 private WebView find(View v){if(v instanceof WebView)return (WebView)v;if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){WebView w=find(g.getChildAt(i));if(w!=null)return w;}}return null;}
 private String js(WebView w,String x)throws Exception{CompletableFuture<String> f=new CompletableFuture<>();runOnMainSync(()->w.evaluateJavascript(x,f::complete));return f.get(20,TimeUnit.SECONDS);}
 private void startJS(WebView w,String x)throws Exception{try{js(w,x);}catch(TimeoutException delayed){mark("WebView callback delayed; checking actual marker without replaying action");}}
 private void waitJS(WebView w,String x,String m)throws Exception{long d=System.currentTimeMillis()+90000;while(System.currentTimeMillis()<d){try{if("true".equals(js(w,x)))return;}catch(TimeoutException ignored){}Thread.sleep(500);}throw new AssertionError(m);}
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
 private boolean emptySlots(){String[] xs=new File(getTargetContext().getFilesDir(),"sur-v2/slots").list();return xs!=null&&xs.length==0;}
 private void mesh(Activity a,WebView w,String name)throws Exception{
  mark("actual original 3D anatomy navigation "+name);startJS(w,"location.hash='today';document.getElementById('fitness-workouts')?.scrollIntoView({block:'nearest'})");
  waitJS(w,"(()=>{let m=document.getElementById('fitness-map'),c=m?.querySelector('canvas.anatomy-mesh-canvas');if(!m||!c||m.dataset.meshStatus!=='ready'||c.dataset.activeProfile!=='original'||c.dataset.outline!=='muscle-part-id'||c.dataset.figures!=='1'||m.querySelector('.fitness-anatomy,.approved-anatomy-retry'))return false;let r=c.getBoundingClientRect();return r.width>30&&r.height>30&&c.width>30&&c.height>30})()","actual original 3D anatomy did not initialize");
  startJS(w,"document.querySelector('canvas.anatomy-mesh-canvas')?.scrollIntoView({block:'center'})");
  waitJS(w,"(()=>{let c=document.querySelector('canvas.anatomy-mesh-canvas'),r=c?.getBoundingClientRect(),g=c&&(c.getContext('webgl2')||c.getContext('webgl'));return !!g&&!g.isContextLost()&&r.top<innerHeight&&r.bottom>0})()","actual visible original mesh WebGL context unavailable");
  startJS(w,"(()=>{let b=document.querySelector('[data-fit=layout-toggle]');if(b?.getAttribute('aria-pressed')==='true')b.click();return true})()");
  waitJS(w,"(()=>{let panel=document.querySelector('#fitness-discovery'),r=panel?.getBoundingClientRect(),c=document.querySelector('canvas.anatomy-mesh-canvas'),q=c?.getBoundingClientRect();return panel?.getAttribute('aria-label')==='Expanded fitness search'&&r?.height>innerHeight*.6&&q?.height>innerHeight*.35&&q.top<innerHeight&&q.bottom>0&&document.querySelector('#fit-count')?.textContent.includes('880 catalog exercises')})()","expanded original model or actual exercise catalogue not ready");
  candidateFocus(a);Thread.sleep(4000);mark("PASS MESH actual original figure/outline/WebGL "+js(w,"(()=>{let c=document.querySelector('canvas.anatomy-mesh-canvas'),g=c.getContext('webgl2')||c.getContext('webgl');return {width:c.width,height:c.height,renderer:g.getParameter(g.RENDERER),profile:c.dataset.activeProfile,outline:c.dataset.outline,figures:c.dataset.figures}})()"));
  Bitmap b=getUiAutomation().takeScreenshot();ok(b!=null,"actual native mesh screenshot unavailable");try(FileOutputStream o=new FileOutputStream(new File(getTargetContext().getExternalFilesDir(null),name+".png"))){ok(b.compress(Bitmap.CompressFormat.PNG,100,o),"mesh screenshot failed");}finally{b.recycle();}
  // Preserve the composed current native window, as well as the system screenshot.
  CompletableFuture<Bitmap> visual=new CompletableFuture<>();
  runOnMainSync(()->{try{Bitmap result=Bitmap.createBitmap(a.getWindow().getDecorView().getWidth(),a.getWindow().getDecorView().getHeight(),Bitmap.Config.ARGB_8888);android.view.PixelCopy.request(a.getWindow(),result,status->{if(status==android.view.PixelCopy.SUCCESS)visual.complete(result);else{result.recycle();visual.completeExceptionally(new IllegalStateException("PixelCopy status "+status));}},new android.os.Handler(android.os.Looper.getMainLooper()));}catch(Exception e){visual.completeExceptionally(e);}});
  Bitmap frame=visual.get(20,TimeUnit.SECONDS);try(FileOutputStream o=new FileOutputStream(new File(getTargetContext().getExternalFilesDir(null),name+"-composed.png"))){ok(frame.compress(Bitmap.CompressFormat.PNG,100,o),"native composed screenshot failed");}finally{frame.recycle();}
  startJS(w,"(()=>{let b=document.querySelector('[data-fit=layout-toggle]');if(b?.getAttribute('aria-pressed')==='false')b.click();return true})()");
 }
 @Override public void onCreate(Bundle b){super.onCreate(b);args=b;start();}
 @Override public void onStart(){Bundle out=new Bundle();try{
  String mode=args.getString("mode"),release=args.getString("expectedRelease");boolean offline="seed-offline".equals(mode)||"factory-retained".equals(mode)||"offline-committed".equals(mode),small="true".equals(args.getString("meteredDelta")),checkMesh="true".equals(args.getString("checkMesh")),seed="seed".equals(mode)||"seed-offline".equals(mode);ok(release!=null&&release.matches("[A-Za-z0-9._-]+"),"missing exact signed release");
  mark("preflight disposable network and exact launcher ANR");
  android.net.ConnectivityManager cm=(android.net.ConnectivityManager)getTargetContext().getSystemService(Context.CONNECTIVITY_SERVICE);
  android.os.BatteryManager bm=(android.os.BatteryManager)getTargetContext().getSystemService(Context.BATTERY_SERVICE);
  ok(cm!=null&&bm!=null,"actual network/battery services absent");
  long readyEnd=System.currentTimeMillis()+90000;boolean active=false,metered=true,charging=false;String priorState="";
  do{
   active=cm.getActiveNetwork()!=null;metered=cm.isActiveNetworkMetered();charging=bm.isCharging();
   String state="active="+active+" metered="+metered+" charging="+charging;
   if(!state.equals(priorState)){mark("actual app-context update eligibility "+state);priorState=state;}
   if(offline?!active:small?active&&metered&&!charging:active&&!metered&&charging)break;
   Thread.sleep(1000);
  }while(System.currentTimeMillis()<readyEnd);
  ok(offline?!active:small?active&&metered&&!charging:active&&!metered&&charging,"real updater fixture required network/power state missing: "+priorState);
  for(int i=0;i<5;i++){if(!dismissPixelLauncherAnr())break;Thread.sleep(500);}
  if("seed".equals(mode))NetworkReadiness.verify(args.getString("expectedManifestSha"),this::mark);
  long rxBefore=android.net.TrafficStats.getUidRxBytes(android.os.Process.myUid());
  mark("actual old/new app launch");Activity a=startActivitySync(new Intent(Intent.ACTION_MAIN).setClassName(PKG,"com.somniel.sur.metabolic.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
  AtomicReference<WebView> ref=new AtomicReference<>();runOnMainSync(()->ref.set(find(a.getWindow().getDecorView())));WebView w=ref.get();ok(w!=null,"WebView not found");waitJS(w,"document.documentElement.dataset.appReady==='true'","actual app not ready");candidateFocus(a);
  android.content.SharedPreferences p=getTargetContext().getSharedPreferences("sur-v2",0);
  if(seed){
   String factory=args.getString("expectedFactory");ok(factory!=null&&factory.matches("[A-Za-z0-9._-]+"),"missing expected exact factory");
   waitJS(w,"document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(factory),"new install did not start exact official factory");mark("actual exact factory entry "+factory);
   startJS(w,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1')||'{}');let x=new Date();x.setDate(x.getDate()-1);let day=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');d.showTdeeBubble=true;d.measurementSystem='imperial';d.theme='forest';d.foods=[{id:'sur-oauth-ci-diary',date:day,name:'SUR OAuth Acceptance Apple',source:'CI fixture',grams:100,basisUnit:'g',serving:{label:'Custom Portion',amount:100,unit:'g',kind:'reference'},servings:1,meal:'Breakfast',nutrients:{kcal:52,protein:0.3,carbs:14,fat:0.2,fiber:2.4}}];localStorage.setItem('metabolic-v1',JSON.stringify(d));return true})()");
   waitJS(w,"(()=>{let d=JSON.parse(localStorage.getItem(\'metabolic-v1\')||\'{}\');return d.foods?.some(x=>x.id===\'sur-oauth-ci-diary\')&&d.showTdeeBubble===true&&d.measurementSystem===\'imperial\'&&d.theme===\'forest\'})()","synthetic guest seed marker absent");
   // The app's guest in-memory journal otherwise holds the initial defaults; restore via the real guest-only entry point.
   waitJS(w,"!window.metabolicVerifiedId&&typeof window.metabolicDisconnect==='function'","fixture not in guest state");
   startJS(w,"window.__journalRestored=false;window.metabolicDisconnect().then(()=>window.__journalRestored=true)");
   waitJS(w,"window.__journalRestored===true","actual guest journal restore did not complete");
   waitJS(w,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1')||'{}');return d.foods?.some(x=>x.id==='sur-oauth-ci-diary'&&x.name==='SUR OAuth Acceptance Apple'&&x.nutrients.kcal===52)&&d.showTdeeBubble===true&&d.measurementSystem==='imperial'&&d.theme==='forest'})()","synthetic guest seed exact readback failed");
   startJS(w,"window.__seeded=false;(async()=>{let c=await caches.open('sur-oauth-ci-cache');await c.put(location.origin+'/__sur-oauth-fixture-data__',new Response('keep-cache'));await new Promise((ok,bad)=>{let r=indexedDB.open('sur-oauth-ci-db',1);r.onupgradeneeded=()=>r.result.createObjectStore('proof');r.onerror=()=>bad(r.error);r.onsuccess=()=>{let db=r.result;let tx=db.transaction('proof','readwrite');tx.objectStore('proof').put('keep-idb','marker');tx.oncomplete=()=>{db.close();ok()};tx.onerror=()=>bad(tx.error)}});window.__seeded=true})()");
   waitJS(w,"window.__seeded===true","synthetic CacheStorage/IndexedDB seed failed");
   if(!offline){mark("wait actual authenticated updater staging while foreground");long end=System.currentTimeMillis()+180000,nextFocus=0;while(System.currentTimeMillis()<end&&!release.equals(p.getString("provisional",""))&&!release.equals(p.getString("current",""))){if(System.currentTimeMillis()>=nextFocus){candidateFocus(a);nextFocus=System.currentTimeMillis()+5000;}Thread.sleep(500);}
   ok(release.equals(p.getString("provisional",""))||release.equals(p.getString("current","")),"actual updater did not stage exact genuine public signed release; current="+p.getString("current","")+" provisional="+p.getString("provisional","")+" failures="+p.getInt("failures",0)+" lastCheck="+p.getLong("lastCheck",0)+" backoffUntil="+p.getLong("backoffUntil",0)+" active="+(cm.getActiveNetwork()!=null)+" metered="+cm.isActiveNetworkMetered()+" charging="+bm.isCharging());
   if(small){long rx=android.net.TrafficStats.getUidRxBytes(android.os.Process.myUid());mark("actual app UID RX during factory startup/local reuse and genuine signed staging bytes="+(rxBefore<0||rx<0?"unavailable":Long.toString(rx-rxBefore)));if(rxBefore>=0&&rx>=rxBefore)ok(rx-rxBefore<2L*1024*1024,"unexpected large wire receive despite small signed delta");ok(cm.getActiveNetwork()!=null&&cm.isActiveNetworkMetered()&&!bm.isCharging(),"actual metered/unplugged gate changed during staging");}
   }else{ok(factory.equals(p.getString("current",""))&&!p.contains("provisional")&&emptySlots(),"offline factory seed unexpectedly has an authenticated slot");mark("offline factory seed no prior signed slot");}
   Thread.sleep(3000);
   waitJS(w,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1')||'{}');return d.foods?.some(x=>x.id==='sur-oauth-ci-diary'&&x.name==='SUR OAuth Acceptance Apple'&&x.nutrients.kcal===52)&&d.showTdeeBubble===true&&d.measurementSystem==='imperial'&&d.theme==='forest'})()","synthetic guest seed overwritten before process restart");
   mark("synthetic guest journal exact readback after seed");if(checkMesh)mesh(a,w,"mesh-factory-"+mode);
  }else{
   if("factory-retained".equals(mode)){String factory=args.getString("expectedFactory");ok(factory!=null&&factory.matches("[A-Za-z0-9._-]+"),"missing factory route");waitJS(w,"document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(factory),"actual candidate factory release not ready");ok(factory.equals(p.getString("current",""))&&!p.contains("provisional")&&emptySlots(),"offline candidate factory unexpectedly has prior slot");mark("actual offline factory retained route "+factory);}else{
   waitJS(w,"document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(release),"actual signed release not ready");
   long end=System.currentTimeMillis()+40000;while(System.currentTimeMillis()<end&&(!release.equals(p.getString("current",""))||p.contains("provisional")))Thread.sleep(500);
   ok(release.equals(p.getString("current",""))&&!p.contains("provisional"),"real signed slot health not committed");}
   mark("actual reopened journal marker "+js(w,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1')||'{}');return {food:!!d.foods?.some(x=>x.id==='sur-oauth-ci-diary'),tdee:d.showTdeeBubble===true,units:d.measurementSystem==='imperial',theme:d.theme==='forest'}})()"));
   waitJS(w,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1')||'{}');return d.foods?.some(x=>x.id==='sur-oauth-ci-diary'&&x.name==='SUR OAuth Acceptance Apple'&&x.nutrients.kcal===52)&&d.showTdeeBubble===true&&d.measurementSystem==='imperial'&&d.theme==='forest'})()","synthetic diary/preferences lost");
   if(checkMesh)mesh(a,w,"mesh-retained-"+mode);
   startJS(w,"window.__retained=false;(async()=>{let c=await caches.open('sur-oauth-ci-cache');let r=await c.match(location.origin+'/__sur-oauth-fixture-data__');let b=r&&await r.text()==='keep-cache';let i=await new Promise((ok,bad)=>{let q=indexedDB.open('sur-oauth-ci-db',1);q.onupgradeneeded=()=>{q.transaction.abort();bad(Error('recreated'))};q.onerror=()=>bad(q.error);q.onsuccess=()=>{let db=q.result;let g=db.transaction('proof','readonly').objectStore('proof').get('marker');g.onsuccess=()=>{db.close();ok(g.result==='keep-idb')};g.onerror=()=>bad(g.error)}});window.__retained=b&&i})()");
   waitJS(w,"window.__retained===true","synthetic IndexedDB/CacheStorage lost");
   startJS(w,"window.__legacyGuard=false;fetch('https://api.github.com/repos/marcusdhaynes/MeTABolic/releases?per_page=30').then(r=>r.json()).then(r=>window.__legacyGuard=Array.isArray(r)&&r.length===0&&!document.getElementById('somniel-update-ribbon'))");
   waitJS(w,"window.__legacyGuard===true","old native update list/banner guard regressed");
   if("upgrade".equals(mode)||"factory-retained".equals(mode)||"offline-committed".equals(mode)){waitJS(w,"typeof SurOAuthMessage?.postMessage==='function'&&!!window.SurHealthMessage&&!!window.SurChromeMessage","OAuth/health/status bridge missing");ok(a.getActionBar()==null,"native title bar reappeared");}
  }
  out.putString("stream","PASS MIGRATION "+mode+" "+("seed-offline".equals(mode)||"factory-retained".equals(mode)?"offline factory":"genuine signed release "+release)+" and synthetic guest local state\n");finish(Activity.RESULT_OK,out);
 }catch(Throwable e){out.putString("stream","FAIL MIGRATION phase="+phase+" "+e.getClass().getSimpleName()+": "+e.getMessage()+"\n");finish(Activity.RESULT_CANCELED,out);}}
}
