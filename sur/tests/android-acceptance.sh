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
 private void checkJS(WebView w,String src,String msg)throws Exception{String r=runJS(w,src); require("true".equals(r),msg+" returned "+r);}
 private void waitJS(WebView w,String src,String msg)throws Exception{
   long deadline=android.os.SystemClock.elapsedRealtime()+90000;
   while(android.os.SystemClock.elapsedRealtime()<deadline){
     try{if("true".equals(runJS(w,src)))return;}catch(TimeoutException ignored){}
     Thread.sleep(1000);
   }
   throw new AssertionError(msg);
 }
 private void progress(String phase){Bundle b=new Bundle();b.putString("stream","\nSUR TEST "+phase+"\n");sendStatus(1,b);}
 @Override public void onStart(){Bundle result=new Bundle();Activity a=null;try{
  String mode=args.getString("mode",""); require(mode.equals("fresh")||mode.equals("seed")||mode.equals("upgrade"),"mode");
  progress(mode+" launching target");Context c=getTargetContext(); Intent i=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());require(i!=null,"no launch activity");i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);a=startActivitySync(i);final Activity activity=a;waitForIdleSync();
  WebView[] holder={null};for(int n=0;n<30&&holder[0]==null;n++){runOnMainSync(()->holder[0]=find(activity.getWindow().getDecorView()));Thread.sleep(500);}
  WebView web=holder[0];require(web!=null,"no WebView");
  progress(mode+" waiting for app-ready");
  waitJS(web,"location.origin==='https://localhost'&&document.documentElement.dataset.appReady==='true'","trusted bundled app did not become ready");
  progress(mode+" app-ready");
  if(mode.equals("seed")){
    checkJS(web,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1')||'{}');let x=new Date();let day=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');d.foods=[{id:'sur-ci-diary',date:day,name:'SUR Acceptance Apple',source:'CI fixture',grams:100,basisUnit:'g',serving:{label:'Custom Portion',amount:100,unit:'g',kind:'reference'},servings:1,meal:'Breakfast',nutrients:{kcal:52,protein:0.3,carbs:14,fat:0.2,fiber:2.4}}];localStorage.setItem('metabolic-v1',JSON.stringify(d));return JSON.parse(localStorage.getItem('metabolic-v1')).foods[0].id==='sur-ci-diary';})()","legacy seed");
    Thread.sleep(3000);
  }else{
    progress(mode+" checking health bridge");
    checkJS(web,"!!(window.Capacitor&&window.Capacitor.isNativePlatform()&&window.Capacitor.Plugins.Health&&window.SurHealthMessage)","health bridge unavailable or not scoped");
    // Native WebView navigator.onLine does not necessarily reflect routing.
    // Prove no external connectivity from the app process itself.
    try(java.net.Socket outside=new java.net.Socket()){
      outside.connect(new java.net.InetSocketAddress("1.1.1.1",443),2500);
      throw new AssertionError("external network unexpectedly reachable");
    }catch(java.io.IOException expected){progress(mode+" external TCP unreachable");}
    progress(mode+" WebView navigator.onLine="+runJS(web,"navigator.onLine"));
    runJS(web,"window.__surProbe=null;Promise.all([Capacitor.Plugins.Health.isAvailable(),Capacitor.Plugins.Health.checkAuthorization({read:['steps']})]).then(a=>window.__surProbe=typeof a[0].available==='boolean'&&Array.isArray(a[1].granted)&&Array.isArray(a[1].denied)&&a[1].granted.length===0).catch(()=>window.__surProbe=false);true");
    waitJS(web,"window.__surProbe===true","foreground no-consent Health Connect handling");
    if(mode.equals("fresh")){
      // Synthetic invalid staged slot: must fall back as an entire release,
      // not infer success from the old already-ready page. No signed slot is fabricated.
      android.content.SharedPreferences prefs=c.getSharedPreferences("sur",0);
      String legacy=prefs.getString("current",null);
      require(legacy!=null,"missing factory identity");
      String broken="sur-acceptance-missing-slot";
      require(prefs.edit().putString("provisional",broken).putInt("pendingBuild",999999).putBoolean("provisionalBooted",true).commit(),"fixture preference write");
      Class<?> updaterClass=Class.forName("com.somniel.sur.metabolic.SurUpdater");
      Object updater=updaterClass.getConstructor(Context.class).newInstance(c);
      Object stale=updaterClass.getMethod("healthOk",String.class).invoke(updater,legacy);
      require(Boolean.FALSE.equals(stale)&&broken.equals(prefs.getString("provisional",null)),"old page credited pending release");
      Object selected=updaterClass.getMethod("beginBoot").invoke(updater);
      java.lang.reflect.Field id=selected.getClass().getDeclaredField("id");id.setAccessible(true);
      java.lang.reflect.Field slot=selected.getClass().getDeclaredField("slot");slot.setAccessible(true);
      require(legacy.equals(id.get(selected))&&slot.get(selected)==null,"failed to pin intact factory release");
      require(!prefs.contains("provisional")&&prefs.getStringSet("quarantine",java.util.Collections.emptySet()).contains(broken),"broken staged release not quarantined");
    }
    if(mode.equals("upgrade")){
      checkJS(web,"(()=>{let d=JSON.parse(localStorage.getItem('metabolic-v1'));return d.foods.some(x=>x.id==='sur-ci-diary'&&x.name==='SUR Acceptance Apple'&&x.nutrients.kcal===52);})()","legacy diary lost");
      checkJS(web,"(()=>{let b=document.querySelector('[data-meal-diary]');if(!b)return false;b.click();return !!document.querySelector('.meal-diary-content')?.innerText.includes('SUR Acceptance Apple');})()","legacy diary not visible");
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
  assert_offline
  adb shell am instrument -w -e mode "$1" "$runner" | tee "$fixture/$1.log"
  if ! grep -Fq "PASS SUR ACCEPTANCE $1" "$fixture/$1.log" || grep -Fq "FAIL SUR ACCEPTANCE" "$fixture/$1.log"; then
    adb logcat -d -t 400 | grep -E 'AndroidRuntime|chromium|WebView|SUR ACCEPTANCE|Metabolic|FATAL EXCEPTION' | tail -100 || true
    return 1
  fi
  assert_offline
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
probe fresh
adb uninstall "$pkg"
adb install "$old"
probe seed
before=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
test -n "$before"
adb shell am force-stop "$pkg"
adb install -r "$candidate"
after=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
test "$before" = "$after"
probe upgrade
adb shell dumpsys package "$pkg" | grep -F "versionCode=$new_code"
echo "PASS exact signed fresh install and conventional same-signer retained-data upgrade (not silent updater proof; no real wearable samples)."
