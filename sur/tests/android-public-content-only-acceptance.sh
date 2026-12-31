#!/usr/bin/env bash
# Exact unchanged public .200443 APK, disposable emulator only.
set -euo pipefail
test "$#" = 3
mode="$1";shift
case "$mode" in prepare|run) ;; *) exit 1;; esac
if [ "$mode" = run ]; then test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1; fi
candidate=$(realpath "$1"); signed_fixture=$(realpath -m "$2")
test -s "$candidate"
APK_SHA=8371138af50b426ebcd0c36b9fced9ecbd1cfc68612431ed81e92285c36e7626
echo "$APK_SHA  $candidate" | sha256sum -c -
test "$(stat -c %s "$candidate")" = 11579510
expected=324a91539cc282d682124b59cdb78e2a58e0be1552946a8d5ec2c073772db28e
tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
jar="$ANDROID_HOME/platforms/android-36/android.jar"
test -s "$jar"
"$tools/zipalign" -c -p 4 "$candidate"
info=$("$tools/apksigner" verify --verbose --print-certs "$candidate")
grep -qi "certificate SHA-256 digest: $expected" <<<"$info"
grep -Fq "Verified using v2 scheme (APK Signature Scheme v2): true" <<<"$info"
grep -Fq "Verified using v3 scheme (APK Signature Scheme v3): true" <<<"$info"
"$tools/aapt" dump badging "$candidate" | sed -n '1p' | grep -F "name='com.somniel.metabolic' versionCode='200443'"
fixture=$(mktemp -d);trap 'rm -rf "$fixture"' EXIT
if [ "$mode" = prepare ];then
mkdir -p "$fixture/classes" "$fixture/dex"
cat > "$fixture/AndroidManifest.xml" <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.somniel.metabolic.suracceptance">
  <uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35"/>
  <application android:label="SUR Acceptance Fixture" />
  <instrumentation android:name=".Acceptance" android:targetPackage="com.somniel.metabolic" android:functionalTest="true" />
</manifest>
XML
cat > "$fixture/Acceptance.java" <<'JAVA'
package com.somniel.metabolic.suracceptance;
import android.app.*;
import android.content.*;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import java.util.concurrent.*;

public final class Acceptance extends Instrumentation {
 final String ORIGIN="https://localhost";
 final String SENTINEL="SUR Acceptance Apple";
 private Bundle args;
 @Override public void onCreate(Bundle b){super.onCreate(b);args=b;start();}
 private void require(boolean v,String msg){if(!v)throw new AssertionError(msg);}
 private WebView find(View v){if(v instanceof WebView)return (WebView)v;if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){WebView w=find(g.getChildAt(i));if(w!=null)return w;}}return null;}
 private String runJS(WebView w,String src)throws Exception{CompletableFuture<String> f=new CompletableFuture<>();runOnMainSync(()->w.evaluateJavascript(src,f::complete));return f.get(15,TimeUnit.SECONDS);}
 private String readJS(WebView w,String src,String phase)throws Exception{
   long deadline=android.os.SystemClock.elapsedRealtime()+75000;
   int attempt=0;
   while(android.os.SystemClock.elapsedRealtime()<deadline){
     try{return runJS(w,src);}catch(TimeoutException timeout){progress(phase+" callback timeout attempt "+(++attempt));Thread.sleep(500);}
   }
   throw new AssertionError(phase+" no callback within bounded retry");
 }
 private void startJS(WebView w,String src,String phase)throws Exception{
   try{runJS(w,src);}catch(TimeoutException timeout){progress(phase+" callback delayed; checking the asynchronous result");}
 }
 private void checkJS(WebView w,String src,String msg)throws Exception{String r=readJS(w,src,msg); require("true".equals(r),msg+" returned "+r);}
 private void waitJS(WebView w,String src,String msg)throws Exception{
   long deadline=android.os.SystemClock.elapsedRealtime()+90000;
   while(android.os.SystemClock.elapsedRealtime()<deadline){
     try{if("true".equals(runJS(w,src)))return;}catch(TimeoutException ignored){}
     Thread.sleep(1000);
   }
   throw new AssertionError(msg);
 }
 private void diaryVisible(WebView web,String mode)throws Exception{
   // The app intentionally nests the diary entry under the TDEE breakdown on
   // the dashboard. Do not invent a selector for a nonexistent home button.
   checkJS(web,"(()=>{let b=document.querySelector('[data-meal-diary]');if(b&&b.getClientRects().length)return true;let t=document.querySelector('[data-tdee-open]');if(!t||!t.getClientRects().length)return false;t.click();return true;})()",mode+" open TDEE breakdown");
   waitJS(web,"(()=>{let b=document.querySelector('[data-meal-diary]');return !!(b&&b.getClientRects().length);})()",mode+" visible Open food diary");
   checkJS(web,"(()=>{document.querySelector('[data-meal-diary]').click();return true;})()",mode+" click diary");
   waitJS(web,"(()=>{let d=document.querySelector('.meal-diary-dialog[open]'),e=d?.querySelector('[data-edit-food=sur-ci-diary]'),row=e?.closest('.food-result');return !!(row&&row.getClientRects().length&&row.innerText.toLowerCase().includes('sur acceptance apple'));})()",mode+" actual retained diary row not visible");
 }
 private void retained(WebView web,String mode)throws Exception{
   startJS(web,"window.__surRetained=null;(async()=>{let result={controller:navigator.serviceWorker?.controller?.scriptURL||null,cache:false,cacheKeys:[],cacheBody:null,idb:false,cacheNames:[],shellName:null,shellDigest:null,errors:[]};try{result.cacheNames=await caches.keys();if(result.cacheNames.includes('sur-acceptance-retained')){let c=await caches.open('sur-acceptance-retained');result.cacheKeys=(await c.keys()).map(k=>k.url);let r=await c.match(location.origin+'/__sur-fixture-data__');result.cacheBody=r?await r.text():null;result.cache=result.cacheBody==='keep-cache'}let shell=result.cacheNames.find(n=>n.startsWith('metabolic-aurora-shell-v10:'));if(shell&&result.cacheNames.includes(shell)){let c=await caches.open(shell),r=await c.match(location.origin+'/index.html');if(r){let bytes=await r.arrayBuffer();result.shellName=shell;result.shellDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')}}}catch(e){result.errors.push('cache:'+String(e))}try{result.idb=await new Promise((ok,bad)=>{let q=indexedDB.open('sur-acceptance-db',1);q.onupgradeneeded=()=>{q.transaction.abort();bad(Error('database recreated'))};q.onerror=()=>bad(q.error);q.onsuccess=()=>{let db=q.result;let get=db.transaction('proof','readonly').objectStore('proof').get('marker');get.onsuccess=()=>{db.close();ok(get.result==='keep-idb')};get.onerror=()=>bad(get.error)}})}catch(e){result.errors.push('idb:'+String(e))}window.__surRetained=result})().catch(e=>window.__surRetained={errors:[String(e)]});true",mode+" retained cache/database");
   waitJS(web,"window.__surRetained!==null",mode+" retained marker readback timed out");
   progress(mode+" retained diagnostic "+readJS(web,"JSON.stringify(window.__surRetained)",mode+" marker diagnostic"));
   checkJS(web,"window.__surRetained.idb===true",mode+" synthetic IndexedDB marker lost");
   if(mode.equals("seed")||mode.startsWith("sur-")||"true".equals(args.getString("nativePredecessor",""))){
     checkJS(web,"window.__surRetained.cache===true",mode+" initial synthetic CacheStorage marker missing");
   }else if(mode.equals("old-reopened")){
     // Old .360 has been shown to lose its synthetic response before migration.
     // Persist the actual legacy shell's index digest, durable after an old
     // process restart, and only require the synthetic entry if it survived.
     checkJS(web,"!!window.__surRetained.shellName&&/^[a-f0-9]{64}$/.test(window.__surRetained.shellDigest)","original installed shell cache baseline missing");
     String sha=new org.json.JSONArray("["+readJS(web,"window.__surRetained.shellDigest",mode+" shell digest")+"]").getString(0);
     require(sha.matches("[a-f0-9]{64}"),"invalid shell digest");
     String cached=readJS(web,"window.__surRetained.cache",mode+" synthetic cache flag");
     require("true".equals(cached)||"false".equals(cached),"invalid synthetic flag");
     progress("LEGACY_CACHE_DIGEST="+sha+" LEGACY_CACHE_MARKER="+cached);
   }else{
     String expectedDigest=args.getString("legacyDigest","");String expectedMarker=args.getString("legacyMarker","");
     require(expectedDigest.matches("[a-f0-9]{64}")&&("true".equals(expectedMarker)||"false".equals(expectedMarker)),"missing verified old cache baseline");
     checkJS(web,"window.__surRetained.shellDigest==="+org.json.JSONObject.quote(expectedDigest),"durable original cached shell digest changed during upgrade");
     if("true".equals(expectedMarker))checkJS(web,"window.__surRetained.cache===true","durable synthetic cache marker lost during upgrade");
   }
 }
 private void progress(String phase){Bundle b=new Bundle();b.putString("stream","\nSUR TEST "+phase+"\n");sendStatus(1,b);}
 private static final String BASE="metabolic-8958004233172233-1000402",BASE_SOURCE="1d7a31f7dc9d2e6dbcffde1f73e4da419c5249b4";
 private String shaFile(java.io.File file)throws Exception{
  java.security.MessageDigest d=java.security.MessageDigest.getInstance("SHA-256");try(java.io.InputStream in=new java.io.FileInputStream(file)){byte[] b=new byte[65536];for(int n;(n=in.read(b))!=-1;)d.update(b,0,n);}
  StringBuilder hex=new StringBuilder();for(byte v:d.digest())hex.append(String.format(java.util.Locale.ROOT,"%02x",v&255));return hex.toString();
 }
 private void exactPage(WebView web,String id,String source)throws Exception{
  waitJS(web,"location.origin==='https://localhost'&&document.documentElement.dataset.appReady==='true'&&document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(id)+"&&document.querySelector('meta[name=metabolic-build]')?.content==="+org.json.JSONObject.quote(source),"exact authenticated current app page not rendered "+id);
  checkJS(web,"!document.getElementById('somniel-update-ribbon')&&!document.getElementById('somniel-updates')","legacy APK update prompt appeared");
  checkJS(web,"!!(window.Capacitor&&window.Capacitor.isNativePlatform()&&window.Capacitor.Plugins.Health&&window.SurHealthMessage)","native health bridge lost");
 }
 private void dataRetained(WebView web,String mode)throws Exception{
  checkJS(web,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1'));return d.foods.some(x=>x.id==='sur-ci-diary'&&x.name==='SUR Acceptance Apple'&&x.nutrients.kcal===52)&&d.showTdeeBubble===true&&d.measurementSystem==='imperial'&&d.theme==='forest';})()","retained diary/preferences lost");
  retained(web,"sur-"+mode);diaryVisible(web,mode);
 }
 private void openPanel(WebView web)throws Exception{
  checkJS(web,"(()=>{for(let d of document.querySelectorAll('dialog[open]'))d.close();let b=document.querySelector('[aria-label=\"Open profile and preferences\"]');if(!b)return false;b.click();return true})()","actual Somniel Login profile cannot open");
  waitJS(web,"(()=>{let g=document.getElementById('oauth-google'),t=document.getElementById('oauth-telegram');return !!(g&&t&&g.getClientRects().length&&t.getClientRects().length&&g.dataset.provider==='google'&&t.dataset.provider==='custom:telegram');})()","visible exact Somniel Login Google/Telegram controls unavailable");
 }
 private void oldPanel(Activity a,WebView web)throws Exception{
  openPanel(web);
  // WebView evaluateJavascript's eval-origin does not resolve dynamic module
  // imports consistently. Read the exact served release asset instead and
  // verify its content hash, together with the actual visible old DOM below.
  startJS(web,"window.__panelLegacy=null;fetch(new URL('somniel-panel-release-cef68e7ce80d8295.mjs',location.href),{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);let b=await r.arrayBuffer(),sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');window.__panelLegacy={sha,old:new TextDecoder().decode(b).includes(\"export const VERSION='1.4.0'\")} }).catch(e=>window.__panelLegacy={error:String(e)});true","actual old signed module byte read");
  waitJS(web,"window.__panelLegacy!==null","actual legacy served module byte read did not complete");
  progress("baseline exact legacy served module "+readJS(web,"JSON.stringify(window.__panelLegacy)","legacy module diagnostics"));
  checkJS(web,"window.__panelLegacy.sha==='ba5f0a2e273fd6ab90dbd5e56f6723391d4988f7ee777ab99cd9e92750ed9938'&&window.__panelLegacy.old===true","exact installed served legacy login module version/digest mismatch");
  checkJS(web,"(()=>{let e=document.getElementById('accountEmail'),p=document.getElementById('accountPassword');return !!(e&&p&&e.getClientRects().length&&p.getClientRects().length)})()","expected actual legacy email/password visible");
  capture(a,"before-public-factory-1.4.0");
  progress("baseline actual signed .443 factory visibly has legacy bundled Somniel Login 1.4.0 and exact old provider controls");
 }
 private void authPanel(Activity a,WebView web,boolean online)throws Exception{
  openPanel(web);
  waitJS(web,"(()=>{let g=document.getElementById('oauth-google'),t=document.getElementById('oauth-telegram');return !!(g&&t&&g.getClientRects().length&&t.getClientRects().length&&g.dataset.provider==='google'&&t.dataset.provider==='custom:telegram'"+(online?"&&!g.disabled&&!t.disabled":"")+");})()","Google/Telegram exact visible provider controls unavailable after native update");
  checkJS(web,"(()=>{let root=document.querySelector('.somniel-mount[data-somniel-panel-version=\"1.10.1\"]'),e=document.getElementById('accountEmail'),p=document.getElementById('accountPassword'),f=document.getElementById('authForm'),tabs=root?.querySelector('.auth-tabs'),divider=root?.querySelector('.social-divider'),keep=document.getElementById('keepSignedIn'),connect=document.getElementById('connectShellagram'),note=document.getElementById('nativeShellagramAvailability');return !!(root&&!e?.getClientRects().length&&!p?.getClientRects().length&&!f?.getClientRects().length&&!tabs?.getClientRects().length&&!divider?.getClientRects().length&&keep&&keep.getClientRects().length&&Array.from(root.querySelectorAll('label')).some(l=>l.innerText.trim().toLowerCase().includes('stay logged in'))&&connect&&connect.getClientRects().length&&connect.disabled&&!connect.checked&&note&&note.getClientRects().length)})()","exact mounted canonical v1.10.1 login must show current Stay Logged In, hidden legacy email/form/tabs/divider, and explicit unavailable native Shellagram enrollment");
  if(online)capture(a,"after-current-signed-content-1.10.1");
  progress("actual Somniel Login Google/Telegram visible provider controls verified"+(online?" enabled on live route":" present offline; authorization naturally needs network"));
  startJS(web,"window.__legacyGuard=false;fetch('https://api.github.com/repos/marcusdhaynes/MeTABolic/releases?per_page=30').then(r=>r.json()).then(v=>window.__legacyGuard=Array.isArray(v)&&v.length===0&&!document.getElementById('somniel-update-ribbon')&&!document.getElementById('somniel-updates')).catch(()=>window.__legacyGuard=false)","legacy APK guard");
  waitJS(web,"window.__legacyGuard===true","legacy APK update gate not suppressed");
 }
 private void capture(Activity a,String name)throws Exception{
   boolean focused=false;for(int n=0;n<30;n++){java.util.concurrent.atomic.AtomicBoolean focus=new java.util.concurrent.atomic.AtomicBoolean();runOnMainSync(()->focus.set(a.hasWindowFocus()));android.view.accessibility.AccessibilityNodeInfo root=getUiAutomation().getRootInActiveWindow();if(focus.get()&&root!=null&&root.getPackageName()!=null&&getTargetContext().getPackageName().contentEquals(root.getPackageName())){focused=true;break;}
     if(root!=null&&root.getPackageName()!=null&&"android".contentEquals(root.getPackageName())){boolean exact=false;for(android.view.accessibility.AccessibilityNodeInfo d:root.findAccessibilityNodeInfosByText("Pixel Launcher isn't responding"))if(d.getText()!=null&&"Pixel Launcher isn't responding".contentEquals(d.getText()))exact=true;if(exact)for(android.view.accessibility.AccessibilityNodeInfo d:root.findAccessibilityNodeInfosByText("Close app"))if(d.getText()!=null&&"Close app".contentEquals(d.getText())){for(android.view.accessibility.AccessibilityNodeInfo target=d;target!=null;target=target.getParent())if(target.isClickable()&&target.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK)){progress("Dismissed only exact unrelated Pixel Launcher ANR on disposable emulator");break;}break;}}
     Thread.sleep(350);}
   require(focused,"refusing screenshot without exact native guest app window focus");Thread.sleep(350);android.graphics.Bitmap b=getUiAutomation().takeScreenshot();require(b!=null,"actual native screenshot unavailable");java.io.File dir=getTargetContext().getExternalFilesDir(null);require(dir!=null,"guest screenshot directory absent");try(java.io.FileOutputStream out=new java.io.FileOutputStream(new java.io.File(dir,name+".png"))){require(b.compress(android.graphics.Bitmap.CompressFormat.PNG,100,out),"native screenshot failed");}finally{b.recycle();}progress("captured synthetic guest exact native window "+name);
 }
 private void liveProviderIntents(Activity a,WebView web)throws Exception{
   // Observe actual external launch intents; do not block/replace them or
   // inject login credentials. Cancel via app's real nonce-bound error route.
   java.util.concurrent.atomic.AtomicReference<String> browser=new java.util.concurrent.atomic.AtomicReference<>();
   ActivityMonitor monitor=new ActivityMonitor(){@Override public ActivityResult onStartActivity(Intent i){
     if(Intent.ACTION_VIEW.equals(i.getAction())&&i.getDataString()!=null&&i.getDataString().startsWith("https://marcusdhaynes.github.io/Somniel/somniel-login/account/#"))browser.set(i.getDataString());return null;
   }};addMonitor(monitor);
   try{for(String provider:new String[]{"google","telegram"}){
     waitJS(web,"!!document.querySelector('[data-provider-id="+provider+"]')&&!document.querySelector('[data-provider-id="+provider+"]').disabled","live provider unavailable before click");
     checkJS(web,"(()=>{document.querySelector('[data-provider-id="+provider+"]').click();return true})()","actual click provider "+provider);
     long end=System.currentTimeMillis()+30000;while(browser.get()==null&&System.currentTimeMillis()<end)Thread.sleep(150);
     String url=browser.getAndSet(null);require(url!=null&&url.contains("provider="+("telegram".equals(provider)?"custom%3Atelegram":"google"))&&url.matches(".*&challenge=[A-Za-z0-9_-]{43}$"),"actual official provider browser intent missing "+provider);
     String nonce=android.net.Uri.parse(url).getEncodedFragment().split("&")[1].substring("nonce=".length());require(nonce.matches("[A-Za-z0-9_-]{32}"),"native nonce invalid");
     // Actual external window focus proves that the intent was not merely
     // constructed or intercepted. We never inspect or log browser content.
     boolean external=false;String browserPackage="";
     for(int n=0;n<40;n++){android.view.accessibility.AccessibilityNodeInfo node=getUiAutomation().getRootInActiveWindow();if(node!=null&&node.getPackageName()!=null){String pkg=node.getPackageName().toString();if(pkg.equals("com.android.chrome")||pkg.equals("org.chromium.chrome")||pkg.equals("com.android.browser")||pkg.equals("org.mozilla.firefox")){external=true;browserPackage=pkg;break;}}Thread.sleep(500);}
     require(external,"actual external browser window did not open "+provider);
     progress("actual "+provider+" official nonce+PKCE ACTION_VIEW opened system browser "+browserPackage+"; no credentials or consent supplied");
     getTargetContext().startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse("com.somniel.metabolic://oauth/callback?nonce="+nonce+"&error=oauth_failed")).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
     waitJS(web,"!localStorage.getItem('metabolic.native.oauth.v1')&&!localStorage.getItem('metabolic.somniel.v1')","synthetic cancellation failed to return guest");
     waitJS(web,"!!document.querySelector('[data-provider-id=google]')&&!document.querySelector('[data-provider-id=google]').disabled&&!document.querySelector('[data-provider-id=telegram]').disabled","public providers did not re-enable after cancellation");
   }}finally{removeMonitor(monitor);}
 }
 private String routeDiagnostic(android.net.ConnectivityManager cm,android.os.BatteryManager battery){
   return "active="+(cm!=null&&cm.getActiveNetwork()!=null)+" metered="+(cm!=null&&cm.isActiveNetworkMetered())+" charging="+(battery==null?"unknown":String.valueOf(battery.isCharging()));
 }
 private boolean readyRoute(android.net.ConnectivityManager cm,android.os.BatteryManager battery){return cm!=null&&cm.getActiveNetwork()!=null&&battery!=null&&!battery.isCharging();}
 private void awaitPublicReady(Context c,String phase)throws Exception{
   android.net.ConnectivityManager cm=(android.net.ConnectivityManager)c.getSystemService(Context.CONNECTIVITY_SERVICE);android.os.BatteryManager battery=(android.os.BatteryManager)c.getSystemService(Context.BATTERY_SERVICE);
   long deadline=android.os.SystemClock.elapsedRealtime()+90000;boolean ready=false;
   do{
    if(readyRoute(cm,battery)){
     android.net.Network selected=cm.getActiveNetwork();java.net.HttpURLConnection check=(java.net.HttpURLConnection)new java.net.URL("https://marcusdhaynes.github.io/MeTABolic/index.html").openConnection();
     check.setRequestMethod("HEAD");check.setConnectTimeout(8000);check.setReadTimeout(8000);check.setUseCaches(false);
     try{if(check.getResponseCode()==200&&readyRoute(cm,battery)&&selected!=null&&selected.equals(cm.getActiveNetwork())){ready=true;break;}}catch(java.io.IOException e){progress(phase+" network readiness "+e.getClass().getSimpleName());}finally{check.disconnect();}
    }
    progress(phase+" route transition check "+routeDiagnostic(cm,battery));Thread.sleep(2000);
   }while(android.os.SystemClock.elapsedRealtime()<deadline);
   require(ready,"actual unplugged public HTTPS readiness exhausted; no update attempted: "+routeDiagnostic(cm,battery));
   progress(phase+" actual OS public network unplugged route ready (HEAD on public web only, no manifest/object fetched): "+routeDiagnostic(cm,battery));
 }
 @Override public void onStart(){Bundle result=new Bundle();Activity a=null;try{
  String mode=args.getString("mode","");Context c=getTargetContext();android.content.SharedPreferences p=c.getSharedPreferences("sur-v2",0),checkpoint=c.getSharedPreferences("sur-acceptance",0);
  if(mode.equals("network-ready")){
   awaitPublicReady(c,mode);
   result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);return;
  }
  String target=args.getString("targetId",""),targetSha=args.getString("targetManifestSha",""),targetSource=args.getString("targetSource",""),index=args.getString("targetIndexSha","");
  require(target.matches("metabolic-[a-f0-9]{16}-100[0-9]{4}")&&!target.equals(BASE)&&targetSha.matches("[a-f0-9]{64}")&&targetSource.matches("[a-f0-9]{40}")&&index.matches("[a-f0-9]{64}"),"exact later signed target pins required");
  require(mode.equals("sur-seed")||mode.equals("actual-stage")||mode.equals("actual-boot")||mode.equals("actual-offline"),"unsupported actual proof mode");
  if(mode.equals("actual-stage")){
   require(BASE.equals(p.getString("current",""))&&!p.contains("provisional")&&checkpoint.getString("installedId","").equals(p.getString("installId","")),"prior exact factory/install identity not retained");
   require(!new java.io.File(c.getFilesDir(),"sur-v2/objects/"+index).exists()&&!new java.io.File(c.getFilesDir(),"sur-v2/slots/"+target).exists(),"target content must not be preseeded");
   // Separate instrumentation/process teardown can briefly invalidate the
   // emulator default route. Wait again in this same process before native
   // Activity launch, without invoking the updater or touching its state.
   awaitPublicReady(c,"immediately-before-native-update-launch");
  }
  if(mode.equals("actual-boot"))require(target.equals(p.getString("provisional",""))||target.equals(p.getString("current","")),"exact pending target lost before normal reopen");
  long rxBefore=android.net.TrafficStats.getUidRxBytes(android.os.Process.myUid());
  Intent i=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());require(i!=null,"no native launch Activity");i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
  progress(mode+" starting exact Activity pid "+android.os.Process.myPid());a=startActivitySync(i);progress(mode+" Activity started pending="+p.getString("provisional","")+" attempt="+p.getInt("provisionalAttempts",0));final Activity activity=a;waitForIdleSync();
  WebView[] holder={null};for(int n=0;n<30&&holder[0]==null;n++){runOnMainSync(()->holder[0]=find(activity.getWindow().getDecorView()));Thread.sleep(500);}WebView web=holder[0];require(web!=null,"actual native WebView missing");
  if(mode.equals("sur-seed")){
    exactPage(web,BASE,BASE_SOURCE);
    require(c.getSharedPreferences("sur",0).edit().putString("legacy-fixture","keep-legacy-pref").commit(),"legacy synthetic pref seed failed");
    java.io.File legacyRoot=new java.io.File(c.getFilesDir(),"sur");legacyRoot.mkdirs();java.nio.file.Files.write(new java.io.File(legacyRoot,"legacy-fixture.txt").toPath(),"keep-legacy-file".getBytes(java.nio.charset.StandardCharsets.UTF_8));
    checkJS(web,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1')||'{}');let x=new Date();let day=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');d.showTdeeBubble=true;d.measurementSystem='imperial';d.theme='forest';d.foods=[{id:'sur-ci-diary',date:day,name:'SUR Acceptance Apple',source:'CI fixture',grams:100,basisUnit:'g',serving:{label:'Custom Portion',amount:100,unit:'g',kind:'reference'},servings:1,meal:'Breakfast',nutrients:{kcal:52,protein:0.3,carbs:14,fat:0.2,fiber:2.4}}];localStorage.setItem('metabolic-v1',JSON.stringify(d));return JSON.parse(localStorage.getItem('metabolic-v1')).foods[0].id==='sur-ci-diary'&&JSON.parse(localStorage.getItem('metabolic-v1')).showTdeeBubble===true;})()","legacy seed");
    // Seed independent synthetic cache and database records in the exact old
    // application's real origin, so a broad clear would fail the upgrade test.
    startJS(web,"window.__surSeed=null;(async()=>{let c=await caches.open('sur-acceptance-retained');await c.put(location.origin+'/__sur-fixture-data__',new Response('keep-cache'));await new Promise((ok,bad)=>{let r=indexedDB.open('sur-acceptance-db',1);r.onupgradeneeded=()=>r.result.createObjectStore('proof');r.onerror=()=>bad(r.error);r.onsuccess=()=>{let db=r.result;let tx=db.transaction('proof','readwrite');tx.objectStore('proof').put('keep-idb','marker');tx.oncomplete=()=>{db.close();ok()};tx.onerror=()=>bad(tx.error)}});window.__surSeed=true})().catch(()=>window.__surSeed=false);true","seed cache/database");
    waitJS(web,"window.__surSeed===true","legacy cache and database seed");
    Thread.sleep(1000);
    runOnMainSync(()->web.reload());
    waitJS(web,"window.__surSeed===undefined&&document.documentElement.dataset.appReady==='true'","legacy re-open after seed");
    diaryVisible(web,mode);
    retained(web,mode);
    Thread.sleep(2000);
    exactPage(web,BASE,BASE_SOURCE);oldPanel(activity,web);
    require(BASE.equals(p.getString("current",""))&&p.getInt("buildNumber",0)==1000402&&!p.contains("provisional"),"wrong initial exact public factory");
    require(checkpoint.edit().putString("installedId",p.getString("installId","")).commit(),"synthetic test identity marker failed");
  }else if(mode.equals("actual-stage")){
    exactPage(web,BASE,BASE_SOURCE);dataRetained(web,mode);
    // This only waits for the app's normal focus/startup updater. No native
    // check/transfer calls, throttling resets, seeded objects, or UI update tap.
    for(int n=0;n<240&&!target.equals(p.getString("provisional",""));n++)Thread.sleep(1000);
    require(target.equals(p.getString("provisional",""))&&!p.getBoolean("provisionalBooted",false),"actual ordinary foreground updater never staged exact target");
    require(BASE.equals(p.getString("current","")),"staged content activated before restart");
    java.io.File slot=new java.io.File(c.getFilesDir(),"sur-v2/slots/"+target),signedFile=new java.io.File(slot,".sur-manifest.json");
    require(signedFile.isFile()&&targetSha.equals(shaFile(signedFile))&&new java.io.File(slot,".complete").isFile(),"actual staged manifest identity or completion marker");
    org.json.JSONObject m=new org.json.JSONObject(new String(java.nio.file.Files.readAllBytes(signedFile.toPath()),java.nio.charset.StandardCharsets.UTF_8));
    Class<?> u=Class.forName("com.somniel.sur.metabolic.SurUpdater");java.lang.reflect.Method pin=u.getDeclaredMethod("verify",org.json.JSONObject.class),valid=u.getDeclaredMethod("valid",org.json.JSONObject.class);pin.setAccessible(true);valid.setAccessible(true);
    require(Boolean.TRUE.equals(pin.invoke(null,m))&&Boolean.TRUE.equals(valid.invoke(null,m))&&target.equals(m.getString("releaseId")),"actual staged production manifest signature/schema");
    org.json.JSONArray files=m.getJSONArray("files");for(int k=0;k<files.length();k++){org.json.JSONObject f=files.getJSONObject(k);java.io.File item=new java.io.File(slot,f.getString("path"));require(item.getCanonicalPath().startsWith(slot.getCanonicalPath()+java.io.File.separator)&&item.isFile()&&item.length()==f.getLong("sizeBytes")&&f.getString("sha256").equals(shaFile(item)),"actual staged signed file incorrect "+f.getString("path"));}
    require(new java.io.File(c.getFilesDir(),"sur-v2/objects/"+index).isFile(),"genuinely missing target index was not downloaded");
    exactPage(web,BASE,BASE_SOURCE);
    android.net.ConnectivityManager cm=(android.net.ConnectivityManager)c.getSystemService(Context.CONNECTIVITY_SERVICE);android.os.BatteryManager battery=(android.os.BatteryManager)c.getSystemService(Context.BATTERY_SERVICE);
    require(readyRoute(cm,battery),"actual completed transfer did not retain available unplugged route: "+routeDiagnostic(cm,battery));progress("actual completed signed transfer "+routeDiagnostic(cm,battery));
    long rxAfter=android.net.TrafficStats.getUidRxBytes(android.os.Process.myUid());require(rxBefore>=0&&rxAfter>rxBefore,"actual updater/network byte evidence unavailable");
    progress("actual app staged exact newer signed content without manual action; app UID Rx "+(rxAfter-rxBefore)+" B (includes ordinary app traffic) and still rendered original factory before normal close");
  }else{
    exactPage(web,target,targetSource);for(int n=0;n<40&&(!target.equals(p.getString("current",""))||p.contains("provisional"));n++)Thread.sleep(500);
    require(target.equals(p.getString("current",""))&&!p.contains("provisional")&&checkpoint.getString("installedId","").equals(p.getString("installId","")),"exact health commit or install identity lost");
    dataRetained(web,mode);authPanel(activity,web,mode.equals("actual-boot"));if(mode.equals("actual-boot"))liveProviderIntents(activity,web);progress("actual unchanged public APK committed exact later signed content; retained diary, caches, IDB, preferences and original native bridge");
  }
  runOnMainSync(activity::finish);waitForIdleSync();
  result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);
 }catch(Throwable t){java.io.StringWriter sw=new java.io.StringWriter();t.printStackTrace(new java.io.PrintWriter(sw));result.putString("stream","\nFAIL SUR ACCEPTANCE: "+sw+"\n");finish(Activity.RESULT_CANCELED,result);}}
}
JAVA
javac -source 8 -target 8 -classpath "$jar" -d "$fixture/classes" "$fixture/Acceptance.java"
(cd "$fixture/classes" && jar cf "$fixture/classes.jar" .)
"$tools/d8" --min-api 26 --lib "$jar" --output "$fixture/dex" "$fixture/classes.jar"
"$tools/aapt2" link -o "$fixture/fixture.apk" --manifest "$fixture/AndroidManifest.xml" -I "$jar"
(cd "$fixture/dex" && zip -q "$fixture/fixture.apk" classes.dex)
"$tools/zipalign" -f -p 4 "$fixture/fixture.apk" "$fixture/aligned.apk"
export SUR_KEY_PASSWORD="${SUR_KEY_PASSWORD:-$SUR_STORE_PASSWORD}"
# Same permanent certificate permits instrumentation of the release package; fixture never leaves CI.
"$tools/apksigner" sign --ks "$SUR_KEYSTORE" --ks-key-alias "$SUR_KEY_ALIAS" --ks-pass env:SUR_STORE_PASSWORD --key-pass "env:SUR_KEY_PASSWORD" --v2-signing-enabled true --v3-signing-enabled true --out "$fixture/signed.apk" "$fixture/aligned.apk"
"$tools/apksigner" verify --print-certs "$fixture/signed.apk" | grep -qi "$expected"
cp "$fixture/signed.apk" "$signed_fixture"
exit 0
fi
test -s "$signed_fixture"
"$tools/apksigner" verify --print-certs "$signed_fixture" | grep -qi "$expected"
: "${TARGET_ID:?}" "${TARGET_MANIFEST_SHA:?}" "${TARGET_SOURCE:?}" "${TARGET_INDEX_SHA:?}"
pkg=com.somniel.metabolic; runner=com.somniel.metabolic.suracceptance/.Acceptance
assert_offline(){
 local route
 for _ in $(seq 1 30);do route=$(adb shell dumpsys connectivity | tr -d '\r'|grep -m1 'Active default network:'||true);if grep -Eq 'Active default network:[[:space:]]*none[[:space:]]*$'<<<"$route";then echo "Verified offline OS route $route";return;fi;sleep 2;done
 echo "Offline isolation failed $route";return 1
}
probe(){
 adb shell am instrument -w -e mode "$1" -e targetId "$TARGET_ID" -e targetManifestSha "$TARGET_MANIFEST_SHA" -e targetSource "$TARGET_SOURCE" -e targetIndexSha "$TARGET_INDEX_SHA" "$runner" | tee "$fixture/$1.log"
 if ! grep -Fq "PASS SUR ACCEPTANCE $1" "$fixture/$1.log"||grep -Fq "FAIL SUR ACCEPTANCE" "$fixture/$1.log";then
  adb logcat -b crash -d|tail -180||true;adb shell dumpsys activity exit-info "$pkg"|tee "$fixture/$1.exit-info"|tail -100||true
  adb logcat -d -t 2000|grep -E 'AndroidRuntime|chromium|WebView|ActivityManager|MeTABolicSUR|FATAL EXCEPTION|lowmemory|lmkd'|tail -180||true
  return 1
 fi
}
check_package(){
 local actual install
 actual="$(adb shell pm path "$pkg"|tr -d '\r'|sed -n 's/^package://p')"
 [[ "$actual" == /data/app/*/base.apk && "$actual" != *$'\n'* ]]
 adb shell sha256sum "$actual" | tr -d '\r'|grep -F "$APK_SHA"
 install="$(adb shell dumpsys package "$pkg"|sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')"
 test -n "$install" && test "$install" = "$FIRST_INSTALL"
 adb shell dumpsys package "$pkg"|grep -F 'versionCode=200443'
}
force_close(){ adb shell am force-stop "$pkg";for _ in $(seq 1 12);do [ -z "$(adb shell pidof "$pkg"||true)" ]&&break;sleep 1;done;sleep 2; }
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
assert_offline
adb uninstall com.somniel.metabolic.suracceptance >/dev/null 2>&1||true
adb uninstall "$pkg" >/dev/null 2>&1||true
# Exactly one install of the existing public app, no later APK install/update.
adb install "$candidate"
adb install "$signed_fixture"
FIRST_INSTALL="$(adb shell dumpsys package "$pkg"|sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')";check_package
probe sur-seed;force_close;check_package
mkdir -p "$RUNNER_TEMP/public-native-guest-proof"
adb pull "/sdcard/Android/data/$pkg/files/before-public-factory-1.4.0.png" "$RUNNER_TEMP/public-native-guest-proof/before-public-factory-1.4.0.png"
trap 'adb pull "/sdcard/Android/data/$pkg/files/after-current-signed-content-1.10.1.png" "$RUNNER_TEMP/public-native-guest-proof/after-current-signed-content-1.10.1.png" >/dev/null 2>&1 || true; rm -rf "$fixture"' EXIT
# Exact .443 already passed independent large metered/unplugged transfer
# qualification. This urgent public current visual acceptance uses ordinary
# available real network (Wi-Fi preferred only for this emulator), and logs
# actual OS metering/battery state before/after, without policy override.
adb shell cmd connectivity airplane-mode disable
adb shell svc data disable
adb shell svc wifi enable
adb shell dumpsys battery unplug
adb shell dumpsys battery set status 3
adb shell dumpsys battery set level 75
adb shell dumpsys battery|grep -E 'AC powered|USB powered|status:'
wifi_id=''
if ! probe network-ready;then
 # Only the pre-Activity external readiness failure may choose another real
 # emulator route. Never invoke/reset updater or inject signed content.
 grep -Fq 'readiness exhausted; no update attempted' "$fixture/network-ready.log"
 adb shell svc wifi disable
 adb shell svc data enable
 probe network-ready
fi
force_close
probe actual-stage;force_close;check_package
if ! probe actual-boot;then
 # Known emulator dependency crash only: the real native pending state is
 # preserved and the normal bounded retry remains the only recovery.
 python3 - "$fixture/actual-boot.log" "$fixture/actual-boot.exit-info" <<'PY'
import sys,re
log=open(sys.argv[1]).read();exits=open(sys.argv[2]).read();pid=re.search(r'actual-boot starting exact Activity pid (\d+)',log)
assert pid and 'FAIL SUR ACCEPTANCE' not in log
records=re.split(r'ApplicationExitInfo #\d+:',exits)
matched=[x for x in records if re.search(r'\bpid='+pid.group(1)+r'\b',x)]
assert len(matched)==1 and 'reason=12 (DEPENDENCY DIED)' in matched[0] and 'com.google.android.gms/.fonts.provider.FontsProvider' in matched[0]
print('Only exact Android external Google FontsProvider dependency death verified; normal retry without native state change')
PY
 force_close;sleep 10;probe actual-boot
fi
force_close;check_package
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
assert_offline
probe actual-offline;force_close;assert_offline;check_package
mkdir -p "$RUNNER_TEMP/public-native-guest-proof"
for name in before-public-factory-1.4.0 after-current-signed-content-1.10.1;do
 adb pull "/sdcard/Android/data/$pkg/files/$name.png" "$RUNNER_TEMP/public-native-guest-proof/$name.png"
 test -s "$RUNNER_TEMP/public-native-guest-proof/$name.png"
done
adb shell dumpsys battery reset
echo "PASS actual unchanged public APK200443 normal signed content-only update, exact APK/checksum/install time retained with actual new source, diary/cache/IndexedDB/preferences/provider controls and no APK prompt"
