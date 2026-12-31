#!/usr/bin/env bash
# Isolated emulator only. Never run against a customer device.
set -euo pipefail
test "$#" = 4
mode="$1"; shift
case "$mode" in prepare|run) ;; *) exit 1;; esac
if [ "$mode" = run ]; then
  test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1 || { echo "Refusing non-emulator"; exit 1; }
fi
candidate=$(realpath "$1"); old=$(realpath "$2"); signed_fixture=$(realpath -m "$3")
test -s "$candidate"; test -s "$old"
expected=324a91539cc282d682124b59cdb78e2a58e0be1552946a8d5ec2c073772db28e
echo "3c25d340d8ada9ce219ffbb1cc24b7c3728eec48719fed5a909a6babaa659d9f  $old" | sha256sum -c -
tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
jar="$ANDROID_HOME/platforms/android-36/android.jar"
test -s "$jar"
for apk in "$candidate" "$old"; do
  "$tools/zipalign" -c -p 4 "$apk"
  info=$("$tools/apksigner" verify --verbose --print-certs "$apk")
  grep -qi "certificate SHA-256 digest: $expected" <<<"$info"
  grep -Fq "Verified using v2 scheme (APK Signature Scheme v2): true" <<<"$info"
  grep -Fq "Verified using v3 scheme (APK Signature Scheme v3): true" <<<"$info"
  "$tools/aapt" dump badging "$apk" | sed -n '1p' | grep -F "name='com.somniel.metabolic'"
done
old_code=$("$tools/aapt" dump badging "$old" | sed -n "1s/.*versionCode='\([^']*\)'.*/\1/p")
new_code=$("$tools/aapt" dump badging "$candidate" | sed -n "1s/.*versionCode='\([^']*\)'.*/\1/p")
test "$new_code" -gt "$old_code"

fixture=$(mktemp -d); trap 'rm -rf "$fixture"' EXIT
if [ "$mode" = prepare ]; then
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
 @Override public void onStart(){Bundle result=new Bundle();Activity a=null;try{
  String mode=args.getString("mode",""); Context c=getTargetContext();
  if(mode.equals("seed-older-committed")){
    byte[] raw;try(java.io.InputStream in=getContext().getAssets().open("prior/manifest.json")){raw=in.readAllBytes();}
    org.json.JSONObject m=new org.json.JSONObject(new String(raw,java.nio.charset.StandardCharsets.UTF_8));
    String id=m.getString("releaseId");require(id.equals("metabolic-2595e1d50cd4b9b9-1000379"),"wrong historical release");
    Class<?> u=Class.forName("com.somniel.sur.metabolic.SurUpdater");
    java.lang.reflect.Method pin=u.getDeclaredMethod("verify",org.json.JSONObject.class),valid=u.getDeclaredMethod("valid",org.json.JSONObject.class);
    pin.setAccessible(true);valid.setAccessible(true);require(Boolean.TRUE.equals(pin.invoke(null,m))&&Boolean.TRUE.equals(valid.invoke(null,m)),"previous native refused signed historical manifest");
    java.io.File slot=new java.io.File(c.getFilesDir(),"sur-v2/slots/"+id);require(slot.mkdirs(),"expected empty disposable historical slot");
    org.json.JSONArray files=m.getJSONArray("files");
    for(int j=0;j<files.length();j++){
      org.json.JSONObject f=files.getJSONObject(j);java.io.File dst=new java.io.File(slot,f.getString("path"));
      require(dst.getCanonicalPath().startsWith(slot.getCanonicalPath()+java.io.File.separator),"historical path escape");dst.getParentFile().mkdirs();
      byte[] bytes;try(java.io.InputStream in=getContext().getAssets().open("prior/objects/"+f.getString("sha256"))){bytes=in.readAllBytes();}
      require(bytes.length==f.getLong("sizeBytes"),"historical object size");
      StringBuilder hash=new StringBuilder();for(byte v:java.security.MessageDigest.getInstance("SHA-256").digest(bytes))hash.append(String.format(java.util.Locale.ROOT,"%02x",v&255));
      require(hash.toString().equals(f.getString("sha256")),"historical object SHA");
      java.nio.file.Files.write(dst.toPath(),bytes);
    }
    java.nio.file.Files.write(new java.io.File(slot,".sur-manifest.json").toPath(),raw);java.nio.file.Files.write(new java.io.File(slot,".complete").toPath(),new byte[0]);
    require(c.getSharedPreferences("sur-v2",0).edit().putString("provisional",id).putInt("pendingBuild",m.getInt("buildNumber")).remove("provisionalBooted").commit(),"historical pending fixture");
    result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);return;
  }
  if(mode.equals("boot-older-committed")){
    String expected="metabolic-2595e1d50cd4b9b9-1000379";
    Intent intent=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());require(intent!=null,"no previous app launch");intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    Activity previous=startActivitySync(intent);WebView[] holder={null};
    for(int i=0;i<30&&holder[0]==null;i++){runOnMainSync(()->holder[0]=find(previous.getWindow().getDecorView()));Thread.sleep(500);}
    require(holder[0]!=null,"previous app WebView missing");waitJS(holder[0],"document.documentElement.dataset.appReady==='true'&&document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(expected),"old installed app didn't render historical signed slot");
    android.content.SharedPreferences p=c.getSharedPreferences("sur-v2",0);
    for(int i=0;i<40&&(!expected.equals(p.getString("current",""))||p.contains("provisional"));i++)Thread.sleep(500);
    require(expected.equals(p.getString("current",""))&&!p.contains("provisional"),"old installed app didn't health commit historical signed slot");
    retained(holder[0],"sur-old");diaryVisible(holder[0],"sur-old");
    result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);return;
  }
  if(mode.equals("policy-offline")){
    Class<?> u=Class.forName("com.somniel.sur.metabolic.SurUpdater");
    Object o=u.getConstructor(Context.class).newInstance(c);
    android.content.SharedPreferences p=c.getSharedPreferences("sur-v2",0);
    p.edit().remove("lastCheck").remove("backoffUntil").commit();
    java.lang.reflect.Method fg=u.getDeclaredMethod("foreground",boolean.class),check=u.getDeclaredMethod("check",long.class);
    java.lang.reflect.Field epoch=u.getDeclaredField("generation");epoch.setAccessible(true);
    fg.invoke(o,true);long t=epoch.getLong(o);
    require("offline".equals(check.invoke(o,t)),"offline outcome not tested");
    require(!p.contains("lastCheck"),"offline attempt must not consume next online check");
    Object reopened=u.getConstructor(Context.class).newInstance(c);fg.invoke(reopened,true);
    require("offline".equals(check.invoke(reopened,epoch.getLong(reopened))),"reopened offline attempt improperly throttled");
    require(p.edit().putLong("lastCheck",System.currentTimeMillis()).commit(),"simulate persisted actual online attempt");
    require("throttled".equals(check.invoke(reopened,epoch.getLong(reopened))),"persisted online attempt throttle not enforced");
    java.lang.reflect.Method checkAsync=u.getMethod("checkAsync");java.lang.reflect.Field queued=u.getDeclaredField("retryTask");queued.setAccessible(true);
    checkAsync.invoke(reopened);
    for(int n=0;n<20&&queued.get(reopened)==null;n++)Thread.sleep(100);
    require(queued.get(reopened)!=null,"rapid reopen never rescheduled its throttled check");
    fg.invoke(reopened,false);
    require(queued.get(reopened)==null,"retry leaked after foreground closed");
    p.edit().remove("lastCheck").commit();
    fg.invoke(o,false);try{check.invoke(o,t);throw new AssertionError("closed attempt accepted");}catch(java.lang.reflect.InvocationTargetException expected){require(expected.getCause() instanceof java.io.IOException,"unexpected closed phase exception");}
    fg.invoke(o,true);long transferEpoch=epoch.getLong(o);
    java.lang.reflect.Method transfer=u.getDeclaredMethod("readTransfer",java.io.InputStream.class,int.class,long.class,long.class);transfer.setAccessible(true);
    java.io.InputStream cancelled=new java.io.InputStream(){public int read(){return -1;}public int read(byte[] b){try{fg.invoke(o,false);}catch(Exception e){throw new RuntimeException(e);}b[0]=1;return 1;}};
    try{transfer.invoke(o,cancelled,1024,transferEpoch,0L);throw new AssertionError("background transfer completed");}catch(java.lang.reflect.InvocationTargetException expected){require(expected.getCause() instanceof java.io.IOException,"unexpected transfer cancellation exception");}
    // Actual production verifier is pinned to the disposable public key compiled
    // into this held test APK; no test-only bypass or real content private key.
    java.lang.reflect.Method pinned=u.getDeclaredMethod("verify",org.json.JSONObject.class),valid=u.getDeclaredMethod("valid",org.json.JSONObject.class);pinned.setAccessible(true);valid.setAccessible(true);
    java.lang.reflect.Field feed=u.getDeclaredField("MANIFEST_URL"),kid=u.getDeclaredField("KEY_ID");feed.setAccessible(true);kid.setAccessible(true);
    require("https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json".equals(feed.get(null))&&"metabolic-sur-2026-1".equals(kid.get(null)),"wrong v2 feed/key identity");
    progress("actual production feed identity and compiled verification path available");
    java.lang.reflect.Method canon=u.getDeclaredMethod("canonical",Object.class),verify=u.getDeclaredMethod("verifyWithKey",org.json.JSONObject.class,String.class,String.class);canon.setAccessible(true);verify.setAccessible(true);
    java.security.KeyPairGenerator gen=java.security.KeyPairGenerator.getInstance("EC");gen.initialize(new java.security.spec.ECGenParameterSpec("secp256r1"));java.security.KeyPair kp=gen.generateKeyPair();
    org.json.JSONObject m=new org.json.JSONObject();m.put("appId","metabolic");m.put("buildNumber",1);
    java.security.Signature signer=java.security.Signature.getInstance("SHA256withECDSA");signer.initSign(kp.getPrivate());signer.update(((String)canon.invoke(null,m)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    org.json.JSONObject sig=new org.json.JSONObject();sig.put("algorithm","ecdsa-p256-sha256");sig.put("keyId","disposable");sig.put("value",android.util.Base64.encodeToString(signer.sign(),android.util.Base64.NO_WRAP));m.put("signature",sig);
    String pub=android.util.Base64.encodeToString(kp.getPublic().getEncoded(),android.util.Base64.NO_WRAP);
    require(Boolean.TRUE.equals(verify.invoke(null,m,"disposable",pub)),"native signed fixture rejected");m.put("buildNumber",2);
    require(Boolean.FALSE.equals(verify.invoke(null,m,"disposable",pub)),"native signed fixture tamper accepted");
    result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);return;
  }
  if(mode.equals("metered")||mode.equals("unmetered")||mode.equals("unmetered-unplugged")||mode.equals("unmetered-charging")){
    boolean metered=mode.equals("metered");
    require(c.checkSelfPermission("android.permission.ACCESS_NETWORK_STATE")==android.content.pm.PackageManager.PERMISSION_GRANTED,"normal network-state permission absent");
    android.net.ConnectivityManager cm=(android.net.ConnectivityManager)c.getSystemService(Context.CONNECTIVITY_SERVICE);
    Class<?> updaterClass=Class.forName("com.somniel.sur.metabolic.SurUpdater");
    Object updater=updaterClass.getConstructor(Context.class).newInstance(c);
    java.lang.reflect.Method gate=updaterClass.getDeclaredMethod("dataGate",long.class);gate.setAccessible(true);
    boolean matched=false;
    for(int n=0;n<30;n++){
      if(cm!=null&&cm.getActiveNetwork()!=null&&cm.isActiveNetworkMetered()==metered){
        Object actual=gate.invoke(updater,2L*1024*1024+1);
        Object small=gate.invoke(updater,1024L);
        if(actual==null&&small==null){matched=true;break;}
      }
      Thread.sleep(1000);
    }
    require(matched,"OS metered classifier or actual transfer gate mismatch: "+mode);
    if(mode.equals("unmetered-unplugged")||mode.equals("unmetered-charging")){
      android.os.BatteryManager battery=(android.os.BatteryManager)c.getSystemService(Context.BATTERY_SERVICE);
      boolean want=mode.equals("unmetered-charging"),actual=false;boolean settled=false;
      for(int n=0;n<20;n++){actual=battery!=null&&battery.isCharging();if(actual==want){settled=true;break;}Thread.sleep(1000);}
      progress("battery OS isCharging="+actual+" expected="+want);
      require(settled,"actual OS battery charging fixture not established");
    }
    Object large=gate.invoke(updater,25L*1024*1024+1);
    require(large==null,"ordinary updated content must not require Wi-Fi or charging: "+large);
    android.content.SharedPreferences p=c.getSharedPreferences("sur-v2",0);
    // No eligibility limit even for large synthetic signed payload sizes;
    // actual transfer uses bounded ranges and verified size/hash.
    require(gate.invoke(updater,512L*1024*1024)==null,"content size gate unexpectedly retained");
    require(p.edit().putBoolean("wifiOnly",true).commit(),"fixture policy setup");
    require((metered?"deferred-wifi-preference".equals(gate.invoke(updater,1L)):gate.invoke(updater,1L)==null),"Wi-Fi-only preference ignored");
    require(p.edit().remove("wifiOnly").commit(),"fixture policy cleanup");
    result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);return;
  }
  if(mode.equals("production-partial")){
    // Use the actual production pin and actual content-addressed object. Cancel
    // a real native range download so only its untrusted prefix remains.
    byte[] signed=null;java.io.IOException last=null;
    // Emulator Wi-Fi reclassification can become visible before DNS routing
    // is ready. Wait for the actual public HTTPS route with no host override.
    long readyDeadline=android.os.SystemClock.elapsedRealtime()+90000;
    do{
      java.net.HttpURLConnection manifest=(java.net.HttpURLConnection)new java.net.URL("https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json").openConnection();
      manifest.setConnectTimeout(10000);manifest.setReadTimeout(15000);manifest.setUseCaches(false);
      try(java.io.InputStream in=manifest.getInputStream()){signed=in.readAllBytes();break;}
      catch(java.io.IOException unavailable){
        last=unavailable;
        android.net.ConnectivityManager cm=(android.net.ConnectivityManager)c.getSystemService(Context.CONNECTIVITY_SERVICE);
        android.net.Network network=cm==null?null:cm.getActiveNetwork();
        android.net.NetworkCapabilities caps=network==null?null:cm.getNetworkCapabilities(network);
        android.net.LinkProperties link=network==null?null:cm.getLinkProperties(network);
        progress("HTTPS readiness retry: "+unavailable.getClass().getSimpleName()+" active="+(network!=null)+" validated="+(caps!=null&&caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED))+" dnsServers="+(link==null?0:link.getDnsServers().size()));
        Thread.sleep(2000);
      }
      finally{manifest.disconnect();}
    }while(android.os.SystemClock.elapsedRealtime()<readyDeadline);
    if(signed==null)throw new java.io.IOException("Public manifest HTTPS readiness exhausted",last);
    android.net.ConnectivityManager actualNetwork=(android.net.ConnectivityManager)c.getSystemService(Context.CONNECTIVITY_SERVICE);
    android.os.BatteryManager actualBattery=(android.os.BatteryManager)c.getSystemService(Context.BATTERY_SERVICE);
    require(actualNetwork!=null&&actualNetwork.getActiveNetwork()!=null&&actualNetwork.isActiveNetworkMetered(),"actual signed transfer not on metered OS route");
    require(actualBattery!=null&&!actualBattery.isCharging(),"actual signed transfer not unplugged");
    org.json.JSONObject m=new org.json.JSONObject(new String(signed,java.nio.charset.StandardCharsets.UTF_8));
    require(args.getString("productionReleaseId","").equals(m.getString("releaseId")),"public release changed during acceptance");
    Class<?> u=Class.forName("com.somniel.sur.metabolic.SurUpdater");
    java.lang.reflect.Method pin=u.getDeclaredMethod("verify",org.json.JSONObject.class),valid=u.getDeclaredMethod("valid",org.json.JSONObject.class);
    pin.setAccessible(true);valid.setAccessible(true);require(Boolean.TRUE.equals(pin.invoke(null,m))&&Boolean.TRUE.equals(valid.invoke(null,m)),"partial target not signed");
    org.json.JSONObject catalog=null;org.json.JSONArray files=m.getJSONArray("files");
    for(int i=0;i<files.length();i++)if(files.getJSONObject(i).getString("path").equals("catalog.json"))catalog=files.getJSONObject(i);
    require(catalog!=null&&catalog.getLong("sizeBytes")>8L*1024*1024,"expected real large catalog fixture");
    final org.json.JSONObject chosen=catalog;
    Object updater=u.getConstructor(Context.class).newInstance(c);
    java.lang.reflect.Method foreground=u.getMethod("foreground",boolean.class),fetch=u.getDeclaredMethod("fetchObject",String.class,org.json.JSONObject.class,long.class);
    fetch.setAccessible(true);java.lang.reflect.Field generation=u.getDeclaredField("generation");generation.setAccessible(true);
    foreground.invoke(updater,true);long ticket=generation.getLong(updater);
    java.io.File objects=new java.io.File(c.getFilesDir(),"sur-v2/objects"),partial=new java.io.File(objects,chosen.getString("sha256")+".partial"),complete=new java.io.File(objects,chosen.getString("sha256"));
    require(!complete.exists(),"catalog fixture must need network");
    long expectedNetwork=0;java.util.HashSet<String> seen=new java.util.HashSet<>();
    java.lang.reflect.Method reuse=u.getDeclaredMethod("copyVerifiedFactoryObject",org.json.JSONObject.class,java.io.File.class,long.class);
    reuse.setAccessible(true);
    for(int i=0;i<files.length();i++){
      org.json.JSONObject f=files.getJSONObject(i);String sha=f.getString("sha256");if(!seen.add(sha))continue;
      java.io.File dst=new java.io.File(objects,sha);
      if(dst.isFile()||Boolean.TRUE.equals(reuse.invoke(updater,f,dst,ticket)))continue;
      expectedNetwork+=f.getLong("sizeBytes");
    }
    require(!complete.exists(),"target catalog reused from factory; expected genuine update");
    CompletableFuture<Object> worker=CompletableFuture.supplyAsync(()->{try{return fetch.invoke(updater,m.optString("blobBaseUrl"),chosen,ticket);}catch(Exception cancelled){return "cancelled";}});
    long start=android.os.SystemClock.elapsedRealtime();
    while(partial.length()<5L*1024*1024&&!worker.isDone()&&android.os.SystemClock.elapsedRealtime()-start<90000)Thread.sleep(5);
    foreground.invoke(updater,false);worker.get(40,TimeUnit.SECONDS);
    long saved=partial.length();require(saved>=4L*1024*1024&&saved<chosen.getLong("sizeBytes")&&!complete.exists(),"real download cancellation did not preserve a partial range: "+saved);
    require(c.getSharedPreferences("sur-acceptance",0).edit().putLong("partialBytes",saved).putLong("expectedRemaining",expectedNetwork-saved).putString("partialDigest",chosen.getString("sha256")).commit(),"fixture checkpoint");
    progress("real signed object partial bytes retained on stop: "+saved);
    result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);return;
  }
  if(mode.equals("production-interrupt-boot")){
    String id=args.getString("productionReleaseId","");
    android.content.SharedPreferences p=c.getSharedPreferences("sur-v2",0);
    require(id.equals(p.getString("provisional",""))&&!p.getBoolean("provisionalBooted",false),"expected fresh staged slot before quick close");
    Intent intent=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());require(intent!=null,"no launch intent");
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    Activity quick=startActivitySync(intent);
    require(id.equals(p.getString("provisional",""))&&p.getInt("provisionalAttempts",0)==1,"first pending boot did not start");
    runOnMainSync(quick::finish);waitForIdleSync();
    require(id.equals(p.getString("provisional",""))&&p.getInt("provisionalAttempts",0)==1,"quick close incorrectly quarantined pending signed slot");
    progress("real staged boot began and was closed before first health acknowledgement; pending intact");
    result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);return;
  }
  if(mode.equals("production-stage")||mode.equals("production-boot")||mode.equals("production-offline")){
    String id=args.getString("productionReleaseId",""),expectedHash=args.getString("productionManifestHash","");
    require(id.matches("[A-Za-z0-9._-]+")&&expectedHash.matches("[0-9a-f]{64}"),"missing exact public manifest identity");
    android.content.SharedPreferences p=c.getSharedPreferences("sur-v2",0);
    long beforeRx=android.net.TrafficStats.getUidRxBytes(android.os.Process.myUid());
    if(mode.equals("production-stage")){
      android.content.SharedPreferences checkpoint=c.getSharedPreferences("sur-acceptance",0);
      long saved=checkpoint.getLong("partialBytes",0);
      java.io.File part=new java.io.File(c.getFilesDir(),"sur-v2/objects/"+checkpoint.getString("partialDigest","")+".partial");
      require(saved>0&&part.length()==saved,"force-stop/relaunch lost interrupted real download");
      require(!p.contains("provisional"),"unexpected pending release");
      require(p.edit().remove("lastCheck").remove("backoffUntil").remove("etag").commit(),"disposable emulator throttle setup");
    }
    Intent i=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());require(i!=null,"no launch activity");i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    progress(mode+" starting exact activity on pid "+android.os.Process.myPid());a=startActivitySync(i);progress(mode+" native Activity started; pending="+p.getString("provisional","")+" attempt="+p.getInt("provisionalAttempts",0));final Activity currentActivity=a;waitForIdleSync();
    WebView[] h={null};for(int n=0;n<30&&h[0]==null;n++){runOnMainSync(()->h[0]=find(currentActivity.getWindow().getDecorView()));Thread.sleep(500);}
    WebView browser=h[0];require(browser!=null,"no production WebView");
    if(mode.equals("production-boot")){
      int expectedAttempt=Integer.parseInt(args.getString("expectedBootAttempt","2"));
      require((expectedAttempt==2||expectedAttempt==3)&&id.equals(p.getString("provisional",""))&&p.getInt("provisionalAttempts",0)==expectedAttempt,"exact interrupted pending boot did not retry");
      Class<?> updaterClass=Class.forName("com.somniel.sur.metabolic.SurUpdater");
      Object updater=updaterClass.getConstructor(Context.class).newInstance(c);
      require(Boolean.FALSE.equals(updaterClass.getMethod("healthOk",String.class,int.class).invoke(updater,id,1)),"stale first boot attempt accepted");
    }
    waitJS(browser,"location.origin==='https://localhost'&&document.documentElement.dataset.appReady==='true'","production app-ready");
    if(mode.equals("production-stage")){
      for(int n=0;n<120&&!id.equals(p.getString("provisional",""));n++)Thread.sleep(1000);
      require(id.equals(p.getString("provisional","")),"real foreground HTTPS check did not stage exact public release");
      java.io.File m=new java.io.File(new java.io.File(new java.io.File(c.getFilesDir(),"sur-v2"),"slots"),id+"/.sur-manifest.json");
      byte[] bytes=java.nio.file.Files.readAllBytes(m.toPath());
      StringBuilder digest=new StringBuilder();for(byte v:java.security.MessageDigest.getInstance("SHA-256").digest(bytes))digest.append(String.format(java.util.Locale.ROOT,"%02x",v&255));
      require(expectedHash.equals(digest.toString()),"actual downloaded manifest bytes differ");
      Class<?> u=Class.forName("com.somniel.sur.metabolic.SurUpdater");
      java.lang.reflect.Method pin=u.getDeclaredMethod("verify",org.json.JSONObject.class),valid=u.getDeclaredMethod("valid",org.json.JSONObject.class);pin.setAccessible(true);valid.setAccessible(true);
      org.json.JSONObject good=new org.json.JSONObject(new String(bytes,java.nio.charset.StandardCharsets.UTF_8));
      require(Boolean.TRUE.equals(pin.invoke(null,good))&&Boolean.TRUE.equals(valid.invoke(null,good)),"actual production signature or schema refused");
      org.json.JSONObject tamper=new org.json.JSONObject(good.toString());tamper.put("buildNumber",good.getInt("buildNumber")+1);require(Boolean.FALSE.equals(pin.invoke(null,tamper)),"actual production signature accepted tamper");
      org.json.JSONObject wrong=new org.json.JSONObject(good.toString());wrong.getJSONObject("signature").put("keyId","somniel-sur-2026-1");require(Boolean.FALSE.equals(pin.invoke(null,wrong)),"legacy key ID accepted");
      android.content.SharedPreferences checkpoint=c.getSharedPreferences("sur-acceptance",0);
      String completed=checkpoint.getString("partialDigest","");
      require(!new java.io.File(c.getFilesDir(),"sur-v2/objects/"+completed+".partial").exists()&&new java.io.File(c.getFilesDir(),"sur-v2/objects/"+completed).isFile(),"interrupted object not atomically promoted after restart");
      long afterRx=android.net.TrafficStats.getUidRxBytes(android.os.Process.myUid()), actual=afterRx-beforeRx;
      long expected=checkpoint.getLong("expectedRemaining",-1);
      long saved=checkpoint.getLong("partialBytes",0),resumed=p.getLong("lastResumedBytes",0);
      require(saved>0&&resumed>=saved,"native server did not acknowledge persisted range offset; saved="+saved+" acknowledged="+resumed);
      require(beforeRx>=0&&afterRx>=beforeRx&&expected>=0,"actual app UID bytes unavailable");
      progress("native verified exact Content-Range resumed "+resumed+" bytes (persisted "+saved+"); actual total app UID RX "+actual+" versus remaining signed object bytes "+expected+" (includes ordinary WebView/network activity); real HTTPS bytes staged, compiled signature and tamper rejection verified");
    }else{
      waitJS(browser,"document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(id),"public content release not rendered");
      for(int n=0;n<20&&(!id.equals(p.getString("current",""))||p.contains("provisional"));n++)Thread.sleep(500);
      require(id.equals(p.getString("current",""))&&!p.contains("provisional"),"public release not health-committed");
      checkJS(browser,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1'));return d.foods.some(x=>x.id==='sur-ci-diary'&&x.name==='SUR Acceptance Apple'&&x.nutrients.kcal===52)&&d.showTdeeBubble===true&&d.measurementSystem==='imperial'&&d.theme==='forest';})()","retained diary/preferences lost");
      retained(browser,"upgrade"); diaryVisible(browser,mode);
      checkJS(browser,"!!(window.Capacitor&&window.Capacitor.isNativePlatform()&&window.Capacitor.Plugins.Health&&window.SurHealthMessage)","native health bridge lost");
      progress("health-committed actual content and original retained diary/setup");
    }
    result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);return;
  }
  require(mode.equals("fresh")||mode.equals("seed")||mode.equals("old-reopened")||mode.equals("upgrade")||mode.equals("sur-seed")||mode.equals("sur-upgrade"),"mode");
  progress(mode+" launching target");Intent i=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());require(i!=null,"no launch activity");i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);a=startActivitySync(i);final Activity activity=a;waitForIdleSync();
  WebView[] holder={null};for(int n=0;n<30&&holder[0]==null;n++){runOnMainSync(()->holder[0]=find(activity.getWindow().getDecorView()));Thread.sleep(500);}
  WebView web=holder[0];require(web!=null,"no WebView");
  progress(mode+" waiting for app-ready");
  waitJS(web,"location.origin==='https://localhost'&&document.documentElement.dataset.appReady==='true'","trusted bundled app did not become ready");
  progress(mode+" app-ready");
  String expectedFactory=args.getString("expectedFactory","");
  if(mode.equals("sur-upgrade")&&!expectedFactory.isEmpty()){
    checkJS(web,"document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(expectedFactory),"new exact current signed factory must render on first reopen");
    require(expectedFactory.equals(c.getSharedPreferences("sur-v2",0).getString("current","")),"new current factory was not immediately selected");
    startJS(web,"window.__legacyGuard=false;fetch('https://api.github.com/repos/marcusdhaynes/MeTABolic/releases?per_page=30').then(r=>r.json()).then(v=>window.__legacyGuard=Array.isArray(v)&&v.length===0&&!document.getElementById('somniel-update-ribbon')&&!document.getElementById('somniel-updates')).catch(()=>window.__legacyGuard=false)","legacy APK guard");
    waitJS(web,"window.__legacyGuard===true","new current factory offered a legacy APK update");
    progress("same-signer installed current signed factory rendered immediately; legacy APK update suppressed");
  }
  progress(mode+" bridge diagnostic "+readJS(web,"JSON.stringify({origin:location.origin,path:location.pathname,marker:document.documentElement.dataset.surReleaseId||null,native:window.Capacitor?.isNativePlatform?.()===true,health:!!window.Capacitor?.Plugins?.Health,transport:!!window.SurHealthMessage,controller:navigator.serviceWorker?.controller?.scriptURL||null})",mode+" bridge diagnostic"));
  if(mode.equals("seed")||mode.equals("sur-seed")){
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
  }else if(mode.equals("old-reopened")){
    waitJS(web,"navigator.serviceWorker?.controller?.scriptURL===location.origin+'/sw.js'","original root worker not yet controlling old baseline");
    retained(web,mode);diaryVisible(web,mode);
  }else{
    progress(mode+" checking health bridge");
    checkJS(web,"location.pathname.startsWith('/__somniel_sur_native__/')&&Boolean(document.documentElement.dataset.surReleaseId)","native release path and marker missing");
    checkJS(web,"!!(window.Capacitor&&window.Capacitor.isNativePlatform()&&window.Capacitor.Plugins.Health&&window.SurHealthMessage)","health bridge unavailable or not scoped");
    // Native WebView navigator.onLine does not necessarily reflect routing.
    // Prove no external connectivity from the app process itself.
    try(java.net.Socket outside=new java.net.Socket()){
      outside.connect(new java.net.InetSocketAddress("1.1.1.1",443),2500);
      throw new AssertionError("external network unexpectedly reachable");
    }catch(java.io.IOException expected){progress(mode+" external TCP unreachable");}
    progress(mode+" WebView navigator.onLine="+readJS(web,"navigator.onLine",mode+" navigator status"));
    startJS(web,"window.__surProbe=null;Promise.all([Capacitor.Plugins.Health.isAvailable(),Capacitor.Plugins.Health.checkAuthorization({read:['steps']})]).then(a=>window.__surProbe=typeof a[0].available==='boolean'&&Array.isArray(a[1].granted)&&Array.isArray(a[1].denied)&&a[1].granted.length===0).catch(()=>window.__surProbe=false);true","health promise");
    waitJS(web,"window.__surProbe===true","foreground no-consent Health Connect handling");
    require(c.checkSelfPermission("android.permission.ACCESS_NETWORK_STATE")==android.content.pm.PackageManager.PERMISSION_GRANTED,"normal network-state permission absent");
    if(mode.equals("fresh")){
      // Synthetic invalid staged slot: must fall back as an entire release,
      // not infer success from the old already-ready page. No signed slot is fabricated.
      android.content.SharedPreferences prefs=c.getSharedPreferences("sur-v2",0);
      String legacy=prefs.getString("current",null);
      require(legacy!=null,"missing factory identity");
      String broken="sur-acceptance-missing-slot";
      require(prefs.edit().putString("provisional",broken).putInt("pendingBuild",999999).putBoolean("provisionalBooted",true).commit(),"fixture preference write");
      Class<?> updaterClass=Class.forName("com.somniel.sur.metabolic.SurUpdater");
      Object updater=updaterClass.getConstructor(Context.class).newInstance(c);
      java.lang.reflect.Method gate=updaterClass.getDeclaredMethod("dataGate",long.class);gate.setAccessible(true);
      require("offline".equals(gate.invoke(updater,1024L)),"disconnected updater should not attempt network");
      Object stale=updaterClass.getMethod("healthOk",String.class).invoke(updater,legacy);
      require(Boolean.FALSE.equals(stale)&&broken.equals(prefs.getString("provisional",null)),"old page credited pending release");
      Object selected=updaterClass.getMethod("beginBoot").invoke(updater);
      java.lang.reflect.Field id=selected.getClass().getDeclaredField("id");id.setAccessible(true);
      java.lang.reflect.Field slot=selected.getClass().getDeclaredField("slot");slot.setAccessible(true);
      require(legacy.equals(id.get(selected))&&slot.get(selected)==null,"failed to pin intact factory release");
      require(!prefs.contains("provisional")&&prefs.getStringSet("quarantine",java.util.Collections.emptySet()).contains(broken),"broken staged release not quarantined");
    }
    if(mode.equals("upgrade")||mode.equals("sur-upgrade")){
      require("keep-legacy-pref".equals(c.getSharedPreferences("sur",0).getString("legacy-fixture","")),"legacy SUR preferences modified");
      require("keep-legacy-file".equals(new String(java.nio.file.Files.readAllBytes(new java.io.File(c.getFilesDir(),"sur/legacy-fixture.txt").toPath()),java.nio.charset.StandardCharsets.UTF_8)),"legacy SUR files modified");
      require(new java.io.File(c.getFilesDir(),"sur-v2").isDirectory(),"v2 separate private channel missing");
      checkJS(web,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1'));return d.foods.some(x=>x.id==='sur-ci-diary'&&x.name==='SUR Acceptance Apple'&&x.nutrients.kcal===52);})()","legacy diary lost");
      checkJS(web,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1'));return d.showTdeeBubble===true&&d.measurementSystem==='imperial'&&d.theme==='forest';})()","legacy user display preferences lost");
      retained(web,mode);
      diaryVisible(web,mode);
    }
    progress(mode+" testing untrusted origin");
    // Synthetic external origin: no remote request, no access to the native object.
    runOnMainSync(()->web.loadDataWithBaseURL("https://untrusted.invalid/","<html><body>origin guard fixture</body></html>","text/html","UTF-8",null));
    waitJS(web,"location.origin==='https://untrusted.invalid'&&document.body.innerText.includes('origin guard fixture')","synthetic guard page");
    checkJS(web,"typeof window.SurHealthMessage==='undefined'&&typeof window.SurHealthNative==='undefined'","untrusted origin received native bridge");
  }
  result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);
 }catch(Throwable t){java.io.StringWriter sw=new java.io.StringWriter();t.printStackTrace(new java.io.PrintWriter(sw));result.putString("stream","\nFAIL SUR ACCEPTANCE: "+sw+"\n");finish(Activity.RESULT_CANCELED,result);}}
}
JAVA
javac -source 8 -target 8 -classpath "$jar" -d "$fixture/classes" "$fixture/Acceptance.java"
(cd "$fixture/classes" && jar cf "$fixture/classes.jar" .)
"$tools/d8" --min-api 26 --lib "$jar" --output "$fixture/dex" "$fixture/classes.jar"
extra_assets=()
if [ -n "${SUR_OLDER_COMMITTED_FIXTURE:-}" ]; then
  test -f "$SUR_OLDER_COMMITTED_FIXTURE/prior/manifest.json"
  extra_assets=(-A "$SUR_OLDER_COMMITTED_FIXTURE")
fi
"$tools/aapt2" link -o "$fixture/fixture.apk" --manifest "$fixture/AndroidManifest.xml" -I "$jar" "${extra_assets[@]}"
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
pkg=com.somniel.metabolic
runner=com.somniel.metabolic.suracceptance/.Acceptance
assert_offline(){
  local route
  for i in $(seq 1 30); do
    route=$(adb shell dumpsys connectivity | tr -d '\r' | grep -m1 'Active default network:' || true)
    if grep -Eq 'Active default network:[[:space:]]*none[[:space:]]*$' <<<"$route"; then
      echo "Verified OS route: $route"
      return 0
    fi
    sleep 2
  done
  echo "Offline isolation failed: $route"
  return 1
}
probe(){
  case "$1" in metered|unmetered|unmetered-unplugged|unmetered-charging|production-partial|production-stage) ;; *) assert_offline;; esac
  if [ "$1" = upgrade ]; then
    adb shell am instrument -w -e mode "$1" -e legacyDigest "$legacy_digest" -e legacyMarker "$legacy_marker" "$runner" | tee "$fixture/$1.log"
  elif [ "$1" = sur-upgrade ] && [ "${SUR_FACTORY_CURRENT_ONLY:-0}" = 1 ]; then
    adb shell am instrument -w -e mode "$1" -e expectedFactory "$PRODUCTION_RELEASE_ID" "$runner" | tee "$fixture/$1.log"
  elif [ "$1" = policy-offline ]; then
    adb shell am instrument -w -e mode "$1" "$runner" | tee "$fixture/$1.log"
  elif [[ "$1" == production-* ]]; then
    adb shell am instrument -w -e mode "$1" -e productionReleaseId "$PRODUCTION_RELEASE_ID" -e productionManifestHash "$PRODUCTION_MANIFEST_SHA256" -e legacyDigest "$legacy_digest" -e legacyMarker "$legacy_marker" -e nativePredecessor "${native_predecessor:-false}" -e expectedBootAttempt "${expected_boot_attempt:-2}" "$runner" | tee "$fixture/$1.log"
  else
    adb shell am instrument -w -e mode "$1" "$runner" | tee "$fixture/$1.log"
  fi
  if ! grep -Fq "PASS SUR ACCEPTANCE $1" "$fixture/$1.log" || grep -Fq "FAIL SUR ACCEPTANCE" "$fixture/$1.log"; then
    adb logcat -b crash -d | tail -180 || true
    adb shell dumpsys activity exit-info "$pkg" | tee "$fixture/$1.exit-info" | tail -120 || true
    adb logcat -d -t 2500 | grep -E 'AndroidRuntime|chromium|WebView|ActivityManager|SUR ACCEPTANCE|Metabolic|MeTABolicSUR|FATAL EXCEPTION|lowmemory|lmkd' | tail -240 || true
    return 1
  fi
  case "$1" in metered|unmetered|unmetered-unplugged|unmetered-charging|production-partial|production-stage) ;; *) assert_offline;; esac
}
# Clean test profile; no account or personal health data.
adb shell svc wifi disable
adb shell svc data disable
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
test "$(adb shell settings get global airplane_mode_on | tr -d '\r')" = 1
assert_offline
adb uninstall com.somniel.metabolic.suracceptance >/dev/null 2>&1 || true
adb uninstall "$pkg" >/dev/null 2>&1 || true
adb install "$candidate"
adb install "$signed_fixture"
if [ "${SUR_POLICY_ONLY:-0}" != 1 ]; then
probe fresh
adb uninstall "$pkg"
adb install "$old"
probe seed
adb shell am force-stop "$pkg"
probe old-reopened
legacy_digest=$(sed -nE 's/.*LEGACY_CACHE_DIGEST=([a-f0-9]{64}) LEGACY_CACHE_MARKER=(true|false).*/\1/p' "$fixture/old-reopened.log" | tr -d '\r' | sort -u)
legacy_marker=$(sed -nE 's/.*LEGACY_CACHE_DIGEST=([a-f0-9]{64}) LEGACY_CACHE_MARKER=(true|false).*/\2/p' "$fixture/old-reopened.log" | tr -d '\r' | sort -u)
[[ "$legacy_digest" =~ ^[a-f0-9]{64}$ ]] && [[ "$legacy_marker" =~ ^(true|false)$ ]]
before=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
test -n "$before"
adb shell am force-stop "$pkg"
adb install -r "$candidate"
after=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
test "$before" = "$after"
probe upgrade
probe policy-offline
adb shell dumpsys package "$pkg" | grep -F "versionCode=$new_code"
if [ -n "${SUR_PREVIOUS_APK:-}" ]; then
  previous=$(realpath "$SUR_PREVIOUS_APK")
  echo "713f47417c134d05a778b7140615386fede4a357fde28717c9da0229479c726e  $previous" | sha256sum -c -
  "$tools/apksigner" verify --verbose --print-certs "$previous" | grep -qi "certificate SHA-256 digest: $expected"
  "$tools/aapt" dump badging "$previous" | sed -n '1p' | grep -F "versionCode='200435'"
  test "$new_code" -gt 200435
  adb uninstall "$pkg"
  adb install "$previous"
  probe sur-seed
  before=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
  adb shell am force-stop "$pkg"
  adb install -r "$candidate"
  after=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
  test -n "$before" && test "$before" = "$after"
  probe sur-upgrade
  probe policy-offline
  # Production staging and offline retention below now use the actual
  # previous native SUR install, not the older Capacitor-only baseline.
  native_predecessor=true
  if [ "${SUR_FACTORY_CURRENT_ONLY:-0}" = 1 ]; then
    adb shell am force-stop "$pkg"
    probe sur-upgrade
    # Also exercise a genuine previously health-committed older signed slot
    # in the exact released predecessor, then install the one current shell.
    adb uninstall "$pkg"
    adb install "$previous"
    probe sur-seed
    probe seed-older-committed
    adb shell am force-stop "$pkg"
    probe boot-older-committed
    before=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
    adb shell am force-stop "$pkg"
    adb install -r "$candidate"
    after=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
    test -n "$before" && test "$before" = "$after"
    probe sur-upgrade
    adb shell am force-stop "$pkg"
    probe sur-upgrade
    echo "PASS exact current signed factory first startup on same-signer 200435 upgrade, including prior healthy committed slot, original user data and no legacy APK prompt; offline restart retained"
    exit 0
  fi
fi
else
probe policy-offline
fi
# Metered and unmetered policy on disposable emulator Wi-Fi only; no app UI
# launch or network request during these checks, no account/personal data.
adb shell am force-stop "$pkg"
adb shell cmd connectivity airplane-mode disable
adb shell svc data disable
adb shell svc wifi enable
wifi_id=""
for i in $(seq 1 30); do
  status=$(adb shell cmd wifi status | tr -d '\r')
  # Pick the connected SSID from the active Wi-Fi status, not a guessed saved
  # network. The emulator may have multiple remembered profiles.
  ssid=$(sed -nE 's/.*Wifi is connected to "?([^",]+)"?.*/\1/p; s/.*SSID: "?([^",]+)"?, BSSID:.*/\1/p' <<<"$status" | sed -E 's/^[[:space:]]+|[[:space:]]+$//g' | sort -u)
  if [ -n "$ssid" ] && [[ "$ssid" != *$'\n'* ]]; then
    saved=$(adb shell cmd netpolicy list wifi-networks | tr -d '\r')
    wifi_id=$(awk -F ';' -v ssid="$ssid" '$1==ssid&&($2=="none"||$2=="true"||$2=="false"){print $1}' <<<"$saved" | sort -u)
    if [ -n "$wifi_id" ]; then
      echo "Connected emulator Wi-Fi profile: $wifi_id"
      break
    fi
  fi
  sleep 2
done
if [ -z "$wifi_id" ]; then
  echo "No unique connected Wi-Fi profile found"; printf '%s\n%s\n' "$status" "$saved"; exit 1
fi
# Do not interpolate arbitrary shell characters, even from an emulator profile.
[[ "$wifi_id" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "Unexpected emulator network identifier"; exit 1; }
set_metered(){
  local value="$1" expected="$2"
  # Some Android shell revisions report -1 even after applying this change.
  # Require the observed policy rather than trusting the command exit code.
  adb shell cmd netpolicy set metered-network "$wifi_id" "$value" || true
  adb shell cmd netpolicy list wifi-networks | tr -d '\r' | grep -Fx "$wifi_id;$expected"
}
set_metered true true
probe metered
set_metered false false
probe unmetered
adb shell dumpsys battery unplug
adb shell dumpsys battery set status 3
adb shell dumpsys battery | grep -E "AC powered|USB powered|status:"
probe unmetered-unplugged
adb shell dumpsys battery set ac 1
adb shell dumpsys battery set status 2
adb shell dumpsys battery | grep -E "AC powered|USB powered|status:"
probe unmetered-charging
# Exercise real production updater only in this disposable test profile.
: "${PRODUCTION_RELEASE_ID:?exact current public manifest ID required}" "${PRODUCTION_MANIFEST_SHA256:?exact current public manifest hash required}"
adb shell am force-stop "$pkg"
# The actual previously blocked path: metered network and unplugged.
set_metered true true
adb shell dumpsys battery unplug
adb shell dumpsys battery set status 3
adb shell dumpsys battery set level 75
# Repin exact signed stable immediately before real transfer; earlier
# unrelated fixture cycles may span an ordinary authorized publication.
curl --fail --silent --show-error --retry 3 https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json -o "$fixture/current-live.json"
PRODUCTION_RELEASE_ID="$(jq -r .releaseId "$fixture/current-live.json")"
PRODUCTION_MANIFEST_SHA256="$(sha256sum "$fixture/current-live.json"|cut -d' ' -f1)"
export PRODUCTION_RELEASE_ID PRODUCTION_MANIFEST_SHA256
if ! probe production-partial; then
  if grep -Fq "Public manifest HTTPS readiness exhausted" "$fixture/production-partial.log"; then
    # Test-only fallback to the emulator's ordinary cellular connection
    # when Wi-Fi is associated but has no working DNS. Verify metered and
    # unplugged in the actual app process; no DNS override, tunnel or proxy.
    adb shell svc wifi disable
    adb shell svc data enable
    probe production-partial
  else
    exit 1
  fi
fi
adb shell am force-stop "$pkg"
probe production-stage
adb shell am force-stop "$pkg"
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
assert_offline
probe production-interrupt-boot
adb shell am force-stop "$pkg"
# Instrumentation and isolated WebView processes must be allowed to finish
# the forced-close transition; no app data/state/cache is cleared.
for _ in $(seq 1 10); do [ -z "$(adb shell pidof "$pkg" || true)" ] && break; sleep 1; done
sleep 2
adb shell dumpsys activity exit-info "$pkg" | tail -45 || true
if ! probe production-boot; then
  # Recover once ONLY from the confirmed external Google font-provider process
  # death that Android's own exit record identifies for the exact app PID.
  # Native code remains untouched; never retry app exceptions, a health failure
  # or a missing pending slot, and never reset the native 3-attempt budget.
  python3 - "$fixture/production-boot.log" "$fixture/production-boot.exit-info" <<'PYTHON'
import re,sys
log=open(sys.argv[1]).read()
exits=open(sys.argv[2]).read()
pid=re.search(r'production-boot starting exact activity on pid (\d+)',log)
assert pid and 'attempt=2' in log and 'shortMsg=Process crashed.' in log
assert 'FAIL SUR ACCEPTANCE' not in log
records=re.split(r'ApplicationExitInfo #\d+:',exits)
matched=[r for r in records if re.search(r'\bpid='+pid.group(1)+r'\b',r)]
assert len(matched)==1 and 'reason=12 (DEPENDENCY DIED)' in matched[0] and 'com.google.android.gms/.fonts.provider.FontsProvider' in matched[0]
print('Verified exact native process was killed by Android because external GMS font provider died; one remaining normal retry, native state unchanged')
PYTHON
  adb shell am force-stop "$pkg"
  sleep 15
  expected_boot_attempt=3
  probe production-boot
fi
adb shell am force-stop "$pkg"
probe production-offline
adb shell dumpsys battery reset
set_metered undefined none
if [ "${SUR_POLICY_ONLY:-0}" = 1 ]; then echo "PASS exact signed APK policy-only qualification; migration covered separately"; else echo "PASS exact signed fresh install and conventional same-signer retained-data upgrade; real OS metered classification, actual public HTTPS content staged, committed, reopened offline, retained diary. No physical wearable samples."; fi
