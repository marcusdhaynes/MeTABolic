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
prior=$(realpath "${SUR_PRIOR_APK:?exact public SUR 200418 APK required}")
test -s "$prior"
echo "2aec67e33b03c4cfea7a32698650ffc9457155f8f5c7d612d6bb32997d373b9a  $prior" | sha256sum -c -
expected=324a91539cc282d682124b59cdb78e2a58e0be1552946a8d5ec2c073772db28e
echo "3c25d340d8ada9ce219ffbb1cc24b7c3728eec48719fed5a909a6babaa659d9f  $old" | sha256sum -c -
tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
jar="$ANDROID_HOME/platforms/android-36/android.jar"
test -s "$jar"
for apk in "$candidate" "$old" "$prior"; do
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
test "$new_code" -gt 200418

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
import android.os.Bundle; import android.os.Build;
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
   // Test the actual original entry on its recorded date, not today's journal.
   // A process restart after midnight correctly defaults to the new day.
   checkJS(web,"(()=>{let row=JSON.parse(localStorage.getItem('metabolic-v1')).foods.find(x=>x.id==='sur-ci-diary');if(!row||!/^\\d{4}-\\d{2}-\\d{2}$/.test(row.date))return false;window.__surDiaryDate=row.date;return true})()",mode+" retained original diary date");
   checkJS(web,"(()=>{let day=window.__surDiaryDate;let get=()=>Array.from(document.querySelectorAll('.planner-calendar [data-board=date]')).find(x=>x.dataset.value===day);if(get())return true;let selected=document.querySelector('.planner-calendar [data-board=date][aria-pressed=true]');if(!selected)return false;let earlier=day.slice(0,7)<selected.dataset.value.slice(0,7);let nav=Array.from(document.querySelectorAll('.planner-calendar [data-board=month]')).find(x=>x.dataset.value===(earlier?'-1':'1'));if(!nav)return false;nav.click();return true})()",mode+" navigate calendar to retained entry month");
   waitJS(web,"Array.from(document.querySelectorAll('.planner-calendar [data-board=date]')).some(x=>x.dataset.value===window.__surDiaryDate)",mode+" retained calendar date available");
   checkJS(web,"(()=>{let day=Array.from(document.querySelectorAll('.planner-calendar [data-board=date]')).find(x=>x.dataset.value===window.__surDiaryDate);if(!day)return false;if(day.getAttribute('aria-pressed')!=='true')day.click();return true})()",mode+" select original date through calendar UI");
   waitJS(web,"Array.from(document.querySelectorAll('.planner-calendar [data-board=date][aria-pressed=true]')).some(x=>x.dataset.value===window.__surDiaryDate)",mode+" retained historical date selected");
   // The app intentionally nests the diary entry under the TDEE breakdown on
   // the dashboard. Do not invent a selector for a nonexistent home button.
   checkJS(web,"(()=>{let b=document.querySelector('[data-meal-diary]');if(b&&b.getClientRects().length)return true;let t=document.querySelector('[data-tdee-open]');if(!t||!t.getClientRects().length)return false;t.click();return true;})()",mode+" open TDEE breakdown");
   waitJS(web,"(()=>{let b=document.querySelector('[data-meal-diary]');return !!(b&&b.getClientRects().length);})()",mode+" visible Open food diary");
   checkJS(web,"(()=>{document.querySelector('[data-meal-diary]').click();return true;})()",mode+" click diary");
   waitJS(web,"(()=>{let d=document.querySelector('.meal-diary-dialog[open]'),e=d?.querySelector('[data-edit-food=sur-ci-diary]'),row=e?.closest('.food-result');return !!(row&&d.querySelector('h2')?.textContent.includes(window.__surDiaryDate)&&row.getClientRects().length&&row.innerText.toLowerCase().includes('sur acceptance apple'));})()",mode+" actual retained diary row not visible");
 }
 private void retained(WebView web,String mode)throws Exception{
   startJS(web,"window.__surRetained=null;(async()=>{let result={controller:navigator.serviceWorker?.controller?.scriptURL||null,cache:false,cacheKeys:[],cacheBody:null,idb:false,cacheNames:[],shellName:null,shellDigest:null,errors:[]};try{result.cacheNames=await caches.keys();if(result.cacheNames.includes('sur-acceptance-retained')){let c=await caches.open('sur-acceptance-retained');result.cacheKeys=(await c.keys()).map(k=>k.url);let r=await c.match(location.origin+'/__sur-fixture-data__');result.cacheBody=r?await r.text():null;result.cache=result.cacheBody==='keep-cache'}let shell=result.cacheNames.find(n=>n.startsWith('metabolic-aurora-shell-v10:'));if(shell&&result.cacheNames.includes(shell)){let c=await caches.open(shell),r=await c.match(location.origin+'/index.html');if(r){let bytes=await r.arrayBuffer();result.shellName=shell;result.shellDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')}}}catch(e){result.errors.push('cache:'+String(e))}try{result.idb=await new Promise((ok,bad)=>{let q=indexedDB.open('sur-acceptance-db',1);q.onupgradeneeded=()=>{q.transaction.abort();bad(Error('database recreated'))};q.onerror=()=>bad(q.error);q.onsuccess=()=>{let db=q.result;let get=db.transaction('proof','readonly').objectStore('proof').get('marker');get.onsuccess=()=>{db.close();ok(get.result==='keep-idb')};get.onerror=()=>bad(get.error)}})}catch(e){result.errors.push('idb:'+String(e))}window.__surRetained=result})().catch(e=>window.__surRetained={errors:[String(e)]});true",mode+" retained cache/database");
   waitJS(web,"window.__surRetained!==null",mode+" retained marker readback timed out");
   progress(mode+" retained diagnostic "+readJS(web,"JSON.stringify(window.__surRetained)",mode+" marker diagnostic"));
   checkJS(web,"window.__surRetained.idb===true",mode+" synthetic IndexedDB marker lost");
   if(mode.equals("seed")){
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

 private void legacyListGuard(WebView w)throws Exception{
   Class<?> g=Class.forName("com.somniel.sur.metabolic.LegacyReleaseListGuard");
   java.lang.reflect.Method match=g.getDeclaredMethod("matches",android.net.Uri.class,String.class);match.setAccessible(true);
   String list="https://api.github.com/repos/marcusdhaynes/MeTABolic/releases";
   require(Boolean.TRUE.equals(match.invoke(null,android.net.Uri.parse(list+"?per_page=30"),"GET")),"old list not matched");
   require(Boolean.TRUE.equals(match.invoke(null,android.net.Uri.parse(list),"OPTIONS")),"old list preflight not matched");
   for(String url:new String[]{"http://api.github.com/repos/marcusdhaynes/MeTABolic/releases","https://api.github.com.evil.invalid/repos/marcusdhaynes/MeTABolic/releases","https://api.github.com:8443/repos/marcusdhaynes/MeTABolic/releases","https://a@api.github.com/repos/marcusdhaynes/MeTABolic/releases","https://api.github.com/repos/marcusdhaynes/Iris/releases",list+"/tags/v0.1.360","https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json","https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/example","https://api.github.com/repos/marcusdhaynes/MeTABolic"})
     require(Boolean.FALSE.equals(match.invoke(null,android.net.Uri.parse(url),"GET")),"unrelated API intercepted: "+url);
   require(Boolean.FALSE.equals(match.invoke(null,android.net.Uri.parse(list),"POST")),"unrelated method intercepted");
   startJS(w,"window.__legacyListProof=null;(async()=>{let r=await fetch('https://api.github.com/repos/marcusdhaynes/MeTABolic/releases?per_page=30',{headers:{Accept:'application/vnd.github+json'}});let a=await r.json();let s=[...document.scripts].find(x=>/\\/updates(?:-release-[^/]+)?\\.mjs(?:\\?|$)/.test(x.src));if(!s)throw Error('legacy module missing');let m=await import(s.src);let next=await m.checkForUpdate();window.__legacyListProof={ok:r.ok,empty:Array.isArray(a)&&a.length===0,noUpdate:next===null,ribbon:!!document.getElementById('somniel-update-ribbon')};})().catch(e=>window.__legacyListProof={error:String(e)});true","actual WebView release list guard");
   waitJS(w,"window.__legacyListProof!==null","local response proof timeout");
   progress("legacy release list guard diagnostic "+readJS(w,"JSON.stringify(window.__legacyListProof)","guard result"));
   checkJS(w,"window.__legacyListProof.ok===true&&window.__legacyListProof.empty===true&&window.__legacyListProof.noUpdate===true&&!window.__legacyListProof.ribbon","old update list must be locally empty and no banner");
   progress("PASS narrow actual WebView guard; unrelated URLs/methods and native SUR feed excluded");
 }
 private byte[] oldAsset(String name)throws Exception{try(java.io.InputStream in=getContext().getAssets().open(name)){return in.readAllBytes();}}
 private String digest(byte[] b)throws Exception{StringBuilder s=new StringBuilder();for(byte v:java.security.MessageDigest.getInstance("SHA-256").digest(b))s.append(String.format(java.util.Locale.ROOT,"%02x",v&255));return s.toString();}
 private String seedOldPrevious(Context c)throws Exception{
   byte[] raw=oldAsset("prior/manifest.json");require(digest(raw).equals(args.getString("oldArchiveHash","")),"old archive raw mismatch");
   org.json.JSONObject m=new org.json.JSONObject(new String(raw,java.nio.charset.StandardCharsets.UTF_8));
   String id=m.getString("releaseId");require("metabolic-f331f0b6ffcb6f08-1000352".equals(id),"unexpected prior archive");
   Class<?> u=Class.forName("com.somniel.sur.metabolic.SurUpdater");
   java.lang.reflect.Method v=u.getDeclaredMethod("verify",org.json.JSONObject.class),valid=u.getDeclaredMethod("valid",org.json.JSONObject.class),slotCheck=u.getDeclaredMethod("verifiedSlot",String.class);v.setAccessible(true);valid.setAccessible(true);slotCheck.setAccessible(true);
   require(Boolean.TRUE.equals(v.invoke(null,m))&&Boolean.TRUE.equals(valid.invoke(null,m)),"genuine old archive not accepted");
   Object updater=u.getConstructor(Context.class).newInstance(c);
   java.io.File slot=new java.io.File(new java.io.File(new java.io.File(c.getFilesDir(),"sur-v2"),"slots"),id);
   if(slotCheck.invoke(updater,id)==null){
     require(!slot.exists()&&slot.mkdirs(),"unexpected invalid preexisting old slot");
     org.json.JSONArray files=m.getJSONArray("files");
     for(int i=0;i<files.length();i++){org.json.JSONObject f=files.getJSONObject(i);String rel=f.getString("path"),hash=f.getString("sha256");require(!rel.startsWith("/")&&!rel.contains("\\")&&!java.util.Arrays.asList(rel.split("/")).contains(".."),"unsafe old path");byte[] b=oldAsset("prior/objects/"+hash);require(b.length==f.getInt("sizeBytes")&&digest(b).equals(hash),"old signed object mismatch");java.io.File out=new java.io.File(slot,rel);out.getParentFile().mkdirs();java.nio.file.Files.write(out.toPath(),b);}
     java.nio.file.Files.write(new java.io.File(slot,".sur-manifest.json").toPath(),raw);
   }
   require(slotCheck.invoke(updater,id)!=null,"actual native verifier refused genuine previous archive");
   android.content.SharedPreferences p=c.getSharedPreferences("sur-v2",0);
   require(p.edit().putString("previous",id).putInt("previousBuild",m.getInt("buildNumber")).putString("current","fixture-missing-current-slot").remove("provisional").remove("provisionalBooted").remove("pendingBuild").commit(),"fixture previous fallback setup");
   return id;
 }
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
         progress("Dismissed only unrelated Pixel Launcher ANR system dialog on disposable emulator");return true;}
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
 private void statusThemes(Activity a,WebView w)throws Exception{
   candidateFocus(a);
   java.lang.reflect.Field field=a.getClass().getDeclaredField("statusSurface");field.setAccessible(true);
   Object status=field.get(a);require(status!=null,"missing status surface");
   java.lang.reflect.Field palette=status.getClass().getDeclaredField("colors"),has=status.getClass().getDeclaredField("hasPalette"),
       dark=status.getClass().getDeclaredField("darkIcons"),scrim=status.getClass().getDeclaredField("scrimAlpha");
   for(java.lang.reflect.Field f:new java.lang.reflect.Field[]{palette,has,dark,scrim})f.setAccessible(true);
   String oldTheme=new org.json.JSONArray("["+readJS(w,"document.documentElement.dataset.theme","initial theme")+"]").getString(0);
   int[] previous=((int[])palette.get(status)).clone(); String currentTheme=oldTheme;
   for(String theme:new String[]{"light","forest","calm",oldTheme}){
     // Persist only the exact existing theme setting in disposable emulator
     // state, using the app's own profile field. A normal app re-render must
     // not revert the chosen theme while visual qualification is running.
     checkJS(w,"(()=>{let b=document.querySelector('button.profile-shortcut');if(!b)return false;b.click();return true})()","open actual account preferences");
     waitJS(w,"!!document.querySelector('dialog.account-shell[open] [data-account-tab=settings]')","account settings control");
     checkJS(w,"(()=>{document.querySelector('dialog.account-shell[open] [data-account-tab=settings]').click();return true})()","select actual settings tab");
     String selector="dialog.account-shell[open] .theme-grid button[data-theme="+theme+"]";
     waitJS(w,"!!document.querySelector("+org.json.JSONObject.quote(selector)+")","actual theme selector "+theme);
     checkJS(w,"(()=>{document.querySelector("+org.json.JSONObject.quote(selector)+").click();return true})()","select theme without reload "+theme);
     waitJS(w,"document.documentElement.dataset.theme==="+org.json.JSONObject.quote(theme)+"&&JSON.parse(localStorage.getItem('metabolic-v1')).theme==="+org.json.JSONObject.quote(theme),"selected theme and durable actual app setting "+theme);
     checkJS(w,"(()=>{let b=document.querySelector('dialog.account-shell[open] [data-account-close]');if(b)b.click();return true})()","close settings");
     waitJS(w,"!document.querySelector('dialog.account-shell[open]')&&document.documentElement.dataset.theme==="+org.json.JSONObject.quote(theme),"dashboard with selected theme "+theme);
     if(theme.equals(oldTheme)&&theme.equals(currentTheme)){
       runOnMainSync(()->w.reload());
       waitJS(w,"document.documentElement.dataset.appReady==='true'&&document.documentElement.dataset.theme==="+org.json.JSONObject.quote(theme),"cold launch restored theme "+theme);
     }
     int[] next=null;boolean found=false;
     for(int n=0;n<24;n++){
       Thread.sleep(350);
       java.util.concurrent.atomic.AtomicReference<int[]> ref=new java.util.concurrent.atomic.AtomicReference<>();
       runOnMainSync(()->{try{if(has.getBoolean(status))ref.set(((int[])palette.get(status)).clone());}catch(Exception ignored){}});
       next=ref.get(); if(next==null)continue;
       if(theme.equals(currentTheme)||!java.util.Arrays.equals(previous,next)){found=true;break;}
     }
     require(found,"actual app CSS palette did not refresh on theme "+theme);
     final int[] colors=next;
     java.util.concurrent.atomic.AtomicReference<String> fail=new java.util.concurrent.atomic.AtomicReference<>();
     final int[] geo=new int[3];
     runOnMainSync(()->{try{
       Window win=a.getWindow();View decor=win.getDecorView();
       require(win.getStatusBarColor()==android.graphics.Color.TRANSPARENT,"status bar window not transparent");
       require(!win.isStatusBarContrastEnforced(),"system opaque contrast scrim");
       int appearance=win.getInsetsController().getSystemBarsAppearance();
       boolean darkIcons=(appearance&WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS)!=0;
       require(darkIcons==dark.getBoolean(status),"actual system indicator contrast flag differs");
       if(theme.equals("light"))require(darkIcons,"light app theme needs dark indicators");
       if(theme.equals("forest"))require(!darkIcons,"dark forest theme needs light indicators");
       WindowInsets in=decor.getRootWindowInsets();
       android.graphics.Insets safe=in.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
       int[] out=new int[2],inner=new int[2];decor.getLocationOnScreen(out);w.getLocationOnScreen(inner);
       require(inner[1]-out[1]==safe.top&&safe.top>0,"actual safe top controls overlap");
       geo[0]=inner[0];geo[1]=inner[1];geo[2]=w.getWidth();
       progress("status theme="+theme+" darkIndicators="+darkIcons+" paletteCenter="+Integer.toHexString(colors[32])+" protectionAlpha="+scrim.getInt(status)+" inset="+safe.top);
     }catch(Throwable t){fail.set(t.toString());}});
     require(fail.get()==null,"native indicator check "+fail.get());
     android.graphics.Bitmap shot=null;int close=0,continuity=0,count=0;double error=0;
     for(int attempt=0;attempt<12;attempt++){
     candidateFocus(a);waitForIdleSync();Thread.sleep(350);
     if(shot!=null)shot.recycle();shot=getUiAutomation().takeScreenshot();require(shot!=null,"real system screenshot unavailable");
     if(dismissPixelLauncherAnr()){Thread.sleep(500);continue;}
     // Sample below the clock/battery glyph line, at the exact transition.
     // Native palette and adjacent app background must meet without black gap.
     close=0;continuity=0;count=0;error=0;
     for(int i=6;i<58;i+=2){
       int x=geo[0]+(int)((i+.5)*geo[2]/64.0), y=geo[1];
       if(x<0||x>=shot.getWidth()||y<5||y+2>=shot.getHeight())continue;
       int top=shot.getPixel(x,y-2),app=shot.getPixel(x,y+1),c=colors[i];
       int e=Math.abs(android.graphics.Color.red(top)-android.graphics.Color.red(c))+Math.abs(android.graphics.Color.green(top)-android.graphics.Color.green(c))+Math.abs(android.graphics.Color.blue(top)-android.graphics.Color.blue(c));
       int seam=Math.abs(android.graphics.Color.red(top)-android.graphics.Color.red(app))+Math.abs(android.graphics.Color.green(top)-android.graphics.Color.green(app))+Math.abs(android.graphics.Color.blue(top)-android.graphics.Color.blue(app));
       if(e<=60)close++;if(seam<=100)continuity++;error+=e;count++;
     }
     progress("screenshot theme="+theme+" attempt="+attempt+" matched="+close+"/"+count+" seam="+continuity+"/"+count+" meanRGB="+(error/Math.max(1,count)));
     if(count>=20&&close>=count*.65&&continuity>=count*.65)break;
     }
     java.io.File folder=getTargetContext().getExternalFilesDir(null);require(folder!=null,"fixture screenshot directory missing");
     try(java.io.FileOutputStream out=new java.io.FileOutputStream(new java.io.File(folder,"status-"+theme+".png"))){require(shot.compress(android.graphics.Bitmap.CompressFormat.PNG,100,out),"screenshot write failed");}
     shot.recycle();
     require(count>=20&&close>=count*.65&&continuity>=count*.65,"actual transparent screenshot failed palette or adjacent app seam after bounded compositor settle");
     previous=colors;currentTheme=theme;
   }
   // The synthetic fixture profile theme is restored through the app reload.
   final int[] before=((int[])palette.get(status)).clone();
   checkJS(w,"(()=>{SurChromeMessage.postMessage('[1]');return true})()","malformed palette sent");
   Thread.sleep(750);require(java.util.Arrays.equals(before,(int[])palette.get(status)),"malformed message changed palette");
 }
 private void progress(String phase){Bundle b=new Bundle();b.putString("stream","\nSUR TEST "+phase+"\n");sendStatus(1,b);}
 @Override public void onStart(){Bundle result=new Bundle();Activity a=null;try{
  String mode=args.getString("mode",""); Context c=getTargetContext();
  if(mode.equals("policy-offline")){
    Class<?> u=Class.forName("com.somniel.sur.metabolic.SurUpdater");
    Object o=u.getConstructor(Context.class).newInstance(c);
    android.content.SharedPreferences p=c.getSharedPreferences("sur-v2",0);
    p.edit().remove("lastCheck").remove("backoffUntil").commit();
    java.lang.reflect.Method fg=u.getDeclaredMethod("foreground",boolean.class),check=u.getDeclaredMethod("check",long.class);
    java.lang.reflect.Field epoch=u.getDeclaredField("generation");epoch.setAccessible(true);
    fg.invoke(o,true);long t=epoch.getLong(o);
    require("offline".equals(check.invoke(o,t)),"offline outcome not tested");
    require(p.getLong("lastCheck",0)>0,"last attempt not persisted");
    Object reopened=u.getConstructor(Context.class).newInstance(c);fg.invoke(reopened,true);
    require("throttled".equals(check.invoke(reopened,epoch.getLong(reopened))),"persisted throttle not enforced");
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
        if((metered?"deferred-metered".equals(actual):actual==null)&&small==null){matched=true;break;}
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
    if(metered)require("deferred-metered".equals(large),"large metered allowed");
    if(mode.equals("unmetered-unplugged"))require("deferred-charging".equals(large),"large unplugged allowed: "+large);
    if(mode.equals("unmetered-charging"))require(large==null,"charging unmetered large refused: "+large);
    result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);return;
  }

  if(mode.equals("legacy-fallback")){
    String id=seedOldPrevious(c);
    Intent i=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());require(i!=null,"no launch activity");i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    a=startActivitySync(i);final Activity fallback=a;waitForIdleSync();WebView[] ref={null};for(int n=0;n<40&&ref[0]==null;n++){runOnMainSync(()->ref[0]=find(fallback.getWindow().getDecorView()));Thread.sleep(250);}
    WebView w=ref[0];require(w!=null,"no fallback WebView");
    waitJS(w,"document.documentElement.dataset.appReady==='true'&&document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(id),"genuine previous signed fallback not rendered");
    require(id.equals(c.getSharedPreferences("sur-v2",0).getString("current","")),"actual previous fallback not selected");
    checkJS(w,"!!(window.Capacitor&&window.Capacitor.isNativePlatform()&&window.Capacitor.Plugins.Health&&window.SurHealthMessage)","fallback health bridge");
    retained(w,"upgrade");diaryVisible(w,mode);legacyListGuard(w);
    result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);return;
  }
  if(mode.equals("chrome")){
    Intent intent=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());require(intent!=null,"no launcher activity");intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    a=startActivitySync(intent);final Activity chromeActivity=a;waitForIdleSync();
    WebView[] webRef={null};for(int n=0;n<40&&webRef[0]==null;n++){runOnMainSync(()->webRef[0]=find(chromeActivity.getWindow().getDecorView()));Thread.sleep(250);}
    WebView w=webRef[0];require(w!=null,"missing native WebView");
    waitJS(w,"document.documentElement.dataset.appReady==='true'&&location.origin==='https://localhost'","titleless WebView did not become ready");
    Thread.sleep(750);
    java.util.concurrent.atomic.AtomicReference<String> failure=new java.util.concurrent.atomic.AtomicReference<>();
    java.util.concurrent.atomic.AtomicReference<String> measured=new java.util.concurrent.atomic.AtomicReference<>();
    runOnMainSync(()->{
      try{
        android.view.View decor=chromeActivity.getWindow().getDecorView();
        require(chromeActivity.getActionBar()==null,"Native ActionBar still visible");
        android.view.View title=decor.findViewById(android.R.id.title);
        require(title==null||!title.isShown(),"Native title view still visible");
        require(w.isShown()&&w.getWidth()>0&&w.getHeight()>0,"WebView not laid out");
        if(Build.VERSION.SDK_INT>=30){
          android.view.WindowInsets ins=decor.getRootWindowInsets();require(ins!=null,"No real system bar insets");
          android.graphics.Insets safe=ins.getInsets(android.view.WindowInsets.Type.systemBars()|android.view.WindowInsets.Type.displayCutout());
          require(ins.isVisible(android.view.WindowInsets.Type.statusBars()),"System status bar unexpectedly hidden");
          int[] outer=new int[2],inner=new int[2];decor.getLocationOnScreen(outer);w.getLocationOnScreen(inner);
          int top=inner[1]-outer[1],bottom=outer[1]+decor.getHeight()-inner[1]-w.getHeight();
          int left=inner[0]-outer[0],right=outer[0]+decor.getWidth()-inner[0]-w.getWidth();
          measured.set("native chrome geometry top="+top+"/"+safe.top+" bottom="+bottom+"/"+safe.bottom+" left="+left+"/"+safe.left+" right="+right+"/"+safe.right);
          require(Math.abs(top-safe.top)<=2&&Math.abs(bottom-safe.bottom)<=2&&Math.abs(left-safe.left)<=2&&Math.abs(right-safe.right)<=2,"WebView either overlaps real system bars or reserves redundant header space");
        } else measured.set("native no-title verified on pre-30");
      }catch(Throwable t){failure.set(t.toString());}
    });
    progress(measured.get()==null?"no measured geometry":measured.get());
    require(failure.get()==null,"titleless layout "+failure.get());
    legacyListGuard(w);if(Build.VERSION.SDK_INT>=30)statusThemes(chromeActivity,w);
    result.putString("stream","\nPASS SUR ACCEPTANCE chrome\n");finish(Activity.RESULT_OK,result);return;
  }
  if(mode.equals("production-stage")||mode.equals("production-boot")||mode.equals("production-offline")){
    String id=args.getString("productionReleaseId",""),expectedHash=args.getString("productionManifestHash","");
    require(id.matches("[A-Za-z0-9._-]+")&&expectedHash.matches("[0-9a-f]{64}"),"missing exact public manifest identity");
    android.content.SharedPreferences p=c.getSharedPreferences("sur-v2",0);
    if(mode.equals("production-stage")){
      require(!p.contains("provisional"),"unexpected pending release");
      String previous=args.getString("previousProductionReleaseId","none");
      if(!previous.equals("none"))require(previous.equals(p.getString("current","")),"first genuine signed release not retained before second update");
      require(p.edit().remove("lastCheck").remove("backoffUntil").remove("etag").commit(),"disposable emulator throttle setup");
    }
    Intent i=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());require(i!=null,"no launch activity");i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    a=startActivitySync(i);final Activity currentActivity=a;waitForIdleSync();
    WebView[] h={null};for(int n=0;n<30&&h[0]==null;n++){runOnMainSync(()->h[0]=find(currentActivity.getWindow().getDecorView()));Thread.sleep(500);}
    WebView browser=h[0];require(browser!=null,"no production WebView");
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
      progress("real HTTPS bytes staged and compiled production signature verified; tamper and legacy ID rejected");
    }else{
      waitJS(browser,"document.documentElement.dataset.surReleaseId==="+org.json.JSONObject.quote(id),"public content release not rendered");
      for(int n=0;n<90&&(!id.equals(p.getString("current",""))||p.contains("provisional"));n++)Thread.sleep(500);
      progress("Content health state current="+p.getString("current","")+" provisional="+p.getString("provisional","none")+" booted="+p.getBoolean("provisionalBooted",false));
      require(id.equals(p.getString("current",""))&&!p.contains("provisional"),"public release not health-committed");
      checkJS(browser,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1'));return d.foods.some(x=>x.id==='sur-ci-diary'&&x.name==='SUR Acceptance Apple'&&x.nutrients.kcal===52)&&d.showTdeeBubble===true&&d.measurementSystem==='imperial'&&d.theme==='forest';})()","retained diary/preferences lost");
      retained(browser,"upgrade"); diaryVisible(browser,mode);
      checkJS(browser,"!!(window.Capacitor&&window.Capacitor.isNativePlatform()&&window.Capacitor.Plugins.Health&&window.SurHealthMessage)","native health bridge lost");
      if(c.getPackageManager().getPackageInfo(c.getPackageName(),0).getLongVersionCode()>200418)legacyListGuard(browser);
      progress("health-committed actual content and original retained diary/setup");
    }
    result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);return;
  }
  require(mode.equals("fresh")||mode.equals("seed")||mode.equals("old-reopened")||mode.equals("upgrade"),"mode");
  progress(mode+" launching target");Intent i=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());require(i!=null,"no launch activity");i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);a=startActivitySync(i);final Activity activity=a;waitForIdleSync();
  WebView[] holder={null};for(int n=0;n<30&&holder[0]==null;n++){runOnMainSync(()->holder[0]=find(activity.getWindow().getDecorView()));Thread.sleep(500);}
  WebView web=holder[0];require(web!=null,"no WebView");
  progress(mode+" waiting for app-ready");
  waitJS(web,"location.origin==='https://localhost'&&document.documentElement.dataset.appReady==='true'","trusted bundled app did not become ready");
  progress(mode+" app-ready");
  progress(mode+" bridge diagnostic "+readJS(web,"JSON.stringify({origin:location.origin,path:location.pathname,marker:document.documentElement.dataset.surReleaseId||null,native:window.Capacitor?.isNativePlatform?.()===true,health:!!window.Capacitor?.Plugins?.Health,transport:!!window.SurHealthMessage,controller:navigator.serviceWorker?.controller?.scriptURL||null})",mode+" bridge diagnostic"));
  if(mode.equals("seed")){
    require(c.getSharedPreferences("sur",0).edit().putString("legacy-fixture","keep-legacy-pref").commit(),"legacy synthetic pref seed failed");
    java.io.File legacyRoot=new java.io.File(c.getFilesDir(),"sur");legacyRoot.mkdirs();java.nio.file.Files.write(new java.io.File(legacyRoot,"legacy-fixture.txt").toPath(),"keep-legacy-file".getBytes(java.nio.charset.StandardCharsets.UTF_8));
    checkJS(web,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1')||'{}');let x=new Date();x.setDate(x.getDate()-1);let day=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');d.showTdeeBubble=true;d.measurementSystem='imperial';d.theme='forest';d.foods=[{id:'sur-ci-diary',date:day,name:'SUR Acceptance Apple',source:'CI fixture',grams:100,basisUnit:'g',serving:{label:'Custom Portion',amount:100,unit:'g',kind:'reference'},servings:1,meal:'Breakfast',nutrients:{kcal:52,protein:0.3,carbs:14,fat:0.2,fiber:2.4}}];localStorage.setItem('metabolic-v1',JSON.stringify(d));return JSON.parse(localStorage.getItem('metabolic-v1')).foods[0].id==='sur-ci-diary'&&JSON.parse(localStorage.getItem('metabolic-v1')).showTdeeBubble===true;})()","legacy seed");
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
      legacyListGuard(web);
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
    if(mode.equals("upgrade")){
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
    checkJS(web,"typeof window.SurHealthMessage==='undefined'&&typeof window.SurHealthNative==='undefined'&&typeof window.SurChromeMessage==='undefined'","untrusted origin received native bridge");
  }
  result.putString("stream","\nPASS SUR ACCEPTANCE "+mode+"\n");finish(Activity.RESULT_OK,result);
 }catch(Throwable t){java.io.StringWriter sw=new java.io.StringWriter();t.printStackTrace(new java.io.PrintWriter(sw));result.putString("stream","\nFAIL SUR ACCEPTANCE: "+sw+"\n");finish(Activity.RESULT_CANCELED,result);}}
}
JAVA
javac -source 8 -target 8 -classpath "$jar" -d "$fixture/classes" "$fixture/Acceptance.java"
(cd "$fixture/classes" && jar cf "$fixture/classes.jar" .)
"$tools/d8" --min-api 26 --lib "$jar" --output "$fixture/dex" "$fixture/classes.jar"
"$tools/aapt2" link -o "$fixture/fixture.apk" --manifest "$fixture/AndroidManifest.xml" -I "$jar" -A "$RUNNER_TEMP/native-legacy-archive/assets"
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
  case "$1" in metered|unmetered|unmetered-unplugged|unmetered-charging|production-stage|production-boot) ;; *) assert_offline;; esac
  if [ "$1" = legacy-fallback ]; then
    adb shell am instrument -w -e mode "$1" -e legacyDigest "$legacy_digest" -e legacyMarker "$legacy_marker" -e oldArchiveHash "$(sha256sum "$RUNNER_TEMP/native-legacy-archive/assets/prior/manifest.json" | cut -d' ' -f1)" "$runner" | tee "$fixture/$1.log"
  elif [ "$1" = upgrade ]; then
    adb shell am instrument -w -e mode "$1" -e legacyDigest "$legacy_digest" -e legacyMarker "$legacy_marker" "$runner" | tee "$fixture/$1.log"
  elif [ "$1" = policy-offline ]; then
    adb shell am instrument -w -e mode "$1" "$runner" | tee "$fixture/$1.log"
  elif [[ "$1" == production-* ]]; then
    adb shell am instrument -w -e mode "$1" -e productionReleaseId "$PRODUCTION_RELEASE_ID" -e productionManifestHash "$PRODUCTION_MANIFEST_SHA256" -e previousProductionReleaseId "${PREVIOUS_PRODUCTION_RELEASE_ID:-none}" -e legacyDigest "$legacy_digest" -e legacyMarker "$legacy_marker" "$runner" | tee "$fixture/$1.log"
  else
    adb shell am instrument -w -e mode "$1" "$runner" | tee "$fixture/$1.log"
  fi
  if ! grep -Fq "PASS SUR ACCEPTANCE $1" "$fixture/$1.log" || grep -Fq "FAIL SUR ACCEPTANCE" "$fixture/$1.log"; then
    if [ "$1" = chrome ]; then
      proof="${RUNNER_TEMP:?}/status-bar-proof/api-$(adb shell getprop ro.build.version.sdk | tr -d '\r')"
      mkdir -p "$proof"
      for theme in light forest calm; do adb pull "/sdcard/Android/data/$pkg/files/status-$theme.png" "$proof/$theme.png" || true; done
    fi
    adb logcat -d -t 400 | grep -E 'AndroidRuntime|chromium|WebView|SUR ACCEPTANCE|Metabolic|FATAL EXCEPTION' | tail -100 || true
    return 1
  fi
  if [ "$1" = chrome ]; then
    proof="${RUNNER_TEMP:?}/status-bar-proof/api-$(adb shell getprop ro.build.version.sdk | tr -d '\r')"
    mkdir -p "$proof"
    for theme in light forest calm; do
      adb pull "/sdcard/Android/data/$pkg/files/status-$theme.png" "$proof/$theme.png"
      test -s "$proof/$theme.png"
    done
  fi
  case "$1" in metered|unmetered|unmetered-unplugged|unmetered-charging|production-stage|production-boot) ;; *) assert_offline;; esac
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
probe chrome
adb shell am force-stop "$pkg"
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
adb install -r "$prior"
after=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
test "$before" = "$after"
probe upgrade
probe policy-offline
adb shell dumpsys package "$pkg" | grep -F "versionCode=200418"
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
probe production-stage
adb shell am force-stop "$pkg"
api=$(adb shell getprop ro.build.version.sdk | tr -d '\r')
if [ "$api" -ge 35 ]; then
  # The old 200418 shell's one-shot provisional boot sometimes misses its
  # signed readiness deadline on slower API36 emulation. Test the actual
  # user migration when a real signed update is staged, without weakening
  # that gate: install the titleless replacement over 200418 while update is pending.
  before_shell=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
  test -n "$before_shell"
  adb install -r "$candidate"
  after_shell=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
  test "$before_shell" = "$after_shell"
  adb shell dumpsys package "$pkg" | grep -F "versionCode=$new_code"
  probe production-boot
  adb shell am force-stop "$pkg"
  adb shell cmd connectivity airplane-mode enable
  adb shell svc wifi disable
  adb shell svc data disable
  assert_offline
  probe production-offline
  adb shell am force-stop "$pkg"
  probe chrome
  adb shell am force-stop "$pkg"
  probe legacy-fallback
  test "$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')" = "$before"
  echo "PASS TITLELESS SIGNED SHELL IN-PLACE FROM PUBLIC 200418 WITH AUTHENTIC STAGED CONTENT, ORIGINAL DATA AND REAL OFFLINE CONTENT RETAINED"
  adb shell dumpsys battery reset
  exit 0
fi
probe production-boot
adb shell am force-stop "$pkg"
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
assert_offline
probe production-offline
# Existing public 200418 has now health-committed the actual signed live
# content in a real upgrade profile. Install the titleless shell in place,
# without replacing any app data or downloading another content release.
before_shell=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
test -n "$before_shell"
adb shell am force-stop "$pkg"
adb install -r "$candidate"
after_shell=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
test "$before_shell" = "$after_shell"
adb shell dumpsys package "$pkg" | grep -F "versionCode=$new_code"
probe chrome
adb shell am force-stop "$pkg"
probe production-offline
adb shell am force-stop "$pkg"
probe legacy-fallback
test "$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')" = "$before"
echo "PASS TITLELESS SIGNED SHELL IN-PLACE FROM PUBLIC 200418, ORIGINAL DATA AND REAL OFFLINE CONTENT RETAINED"
adb shell dumpsys battery reset
