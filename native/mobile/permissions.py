import pathlib,sys,xml.etree.ElementTree as ET,plistlib,re
if sys.argv[1]=='android':
 variables=pathlib.Path('android/variables.gradle')
 source=variables.read_text()
 source,count=re.subn(r'(minSdkVersion\s*=\s*)\d+',r'\g<1>26',source)
 assert count, 'Android minimum SDK setting missing'
 variables.write_text(source)
 p=pathlib.Path('android/app/src/main/AndroidManifest.xml');ET.register_namespace('android','http://schemas.android.com/apk/res/android');tree=ET.parse(p);root=tree.getroot();key='{http://schemas.android.com/apk/res/android}name'
 if not any(x.get(key)=='android.permission.CAMERA' for x in root.findall('uses-permission')):ET.SubElement(root,'uses-permission',{key:'android.permission.CAMERA'})
 for permission in ['android.permission.INTERNET','android.permission.REQUEST_INSTALL_PACKAGES','android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION']:
  if not any(x.get(key)==permission for x in root.findall('uses-permission')):ET.SubElement(root,'uses-permission',{key:permission})
 for permission in ['READ_STEPS','READ_SLEEP','READ_RESTING_HEART_RATE','READ_WEIGHT','READ_ACTIVE_CALORIES_BURNED','READ_EXERCISE','READ_HEART_RATE_VARIABILITY','READ_BODY_FAT','READ_OXYGEN_SATURATION']:
  name='android.permission.health.'+permission
  if not any(x.get(key)==name for x in root.findall('uses-permission')):ET.SubElement(root,'uses-permission',{key:name})
 app=root.find('application')
 ET.SubElement(app,'receiver',{key:'.MetabolicInstallReceiver','{http://schemas.android.com/apk/res/android}exported':'false'})
 tree.write(p,encoding='utf-8',xml_declaration=True)
 # Native WebView scroll indicators are independent of CSS scrollbars.
 activity=next(pathlib.Path('android/app/src/main/java').rglob('MainActivity.java'))
 source=activity.read_text()
 if 'setVerticalScrollBarEnabled(false)' not in source:
  old='public class MainActivity extends BridgeActivity {}'
  assert old in source, 'Unexpected Android activity template'
  source=source.replace(old,'''public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle state) {
        super.onCreate(state);
        MetabolicUpdater.check(this);
        android.os.Handler updates = new android.os.Handler(android.os.Looper.getMainLooper());
        updates.postDelayed(new Runnable(){public void run(){if(isDestroyed())return;MetabolicUpdater.check(MainActivity.this);updates.postDelayed(this,30000);}},30000);
        android.webkit.WebView webView = getBridge().getWebView();
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setScrollBarStyle(android.view.View.SCROLLBARS_INSIDE_OVERLAY);
        // Edge-to-edge: inset the content root below the status bar / cutout
        // and above the navigation bar; CSS safe-area only covered the bottom.
        android.view.View root = findViewById(android.R.id.content);
        if (root != null) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                    android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
            root.requestApplyInsets();
        }
    }
}''')
  activity.write_text(source)
 activity.with_name('MetabolicUpdater.java').write_text("package com.somniel.metabolic;\nimport android.app.PendingIntent;\nimport android.content.*;\nimport android.content.pm.*;\nimport android.os.Build;\nimport org.json.JSONObject;\nimport java.io.*;\nimport java.net.*;\nimport java.security.MessageDigest;\nimport java.util.Arrays;\nimport java.util.Locale;\nimport java.util.concurrent.Executors;\nimport java.util.concurrent.atomic.AtomicBoolean;\nfinal class MetabolicUpdater {\n static final String BASE=\"https://github.com/marcusdhaynes/MeTABolic/releases/\";\n static final long MAX=100L*1024*1024;\n static final AtomicBoolean busy=new AtomicBoolean();\n static final java.util.concurrent.ExecutorService executor=Executors.newSingleThreadExecutor();\n static void check(Context context){Context c=context.getApplicationContext();if(!busy.compareAndSet(false,true))return;executor.execute(()->{try{\n if(Build.VERSION.SDK_INT<31||!c.getPackageManager().canRequestPackageInstalls())return;\n JSONObject m=new JSONObject(new String(readSmall(BASE+\"latest/download/metabolic-update.json\"),java.nio.charset.StandardCharsets.UTF_8));\n int v=m.getInt(\"versionCode\");String tag=m.getString(\"tag\"),hash=m.getString(\"sha256\");long size=m.getLong(\"size\");\n if(!c.getPackageName().equals(m.getString(\"packageName\"))||!tag.equals(\"v0.1.\"+v)||!hash.matches(\"[0-9a-f]{64}\")||size<=0||size>MAX||v<=c.getPackageManager().getPackageInfo(c.getPackageName(),0).getLongVersionCode())return;\n android.content.SharedPreferences prefs=c.getSharedPreferences(\"native_update\",0);\n if(prefs.getInt(\"attempt\",0)==v&&System.currentTimeMillis()-prefs.getLong(\"time\",0)<3600000)return;\n PackageInstaller pi=c.getPackageManager().getPackageInstaller();if(!pi.getMySessions().isEmpty())return;\n File apk=new File(c.getCacheDir(),\"metabolic-update-\"+v+\".apk\");\n if(!apk.exists()||apk.length()!=size||!hash.equals(digest(apk)))download(BASE+\"download/\"+tag+\"/MeTABolic-Android.apk\",apk,size,hash);\n verify(c,apk,v);\n PackageInstaller.SessionParams p=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);p.setAppPackageName(c.getPackageName());p.setSize(size);p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);\n if(Build.VERSION.SDK_INT>=33)p.setPackageSource(PackageInstaller.PACKAGE_SOURCE_DOWNLOADED_FILE);\n int id=pi.createSession(p);boolean submitted=false;\n try(PackageInstaller.Session session=pi.openSession(id)){try(InputStream in=new FileInputStream(apk);OutputStream out=session.openWrite(\"base.apk\",0,size)){byte[] b=new byte[65536];int n;while((n=in.read(b))!=-1)out.write(b,0,n);session.fsync(out);}\n Intent result=new Intent(c,MetabolicInstallReceiver.class);PendingIntent pending=PendingIntent.getBroadcast(c,id,result,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_MUTABLE);\n prefs.edit().putInt(\"attempt\",v).putLong(\"time\",System.currentTimeMillis()).commit();session.commit(pending.getIntentSender());submitted=true;\n }finally{if(!submitted)pi.abandonSession(id);}\n }catch(Exception e){android.util.Log.w(\"MetabolicUpdater\",\"Update check failed\",e);}finally{busy.set(false);}});}\n static HttpURLConnection connection(String text)throws Exception{\n  URL u=new URL(text);\n  for(int i=0;i<6;i++){\n   String host=u.getHost();if(!\"https\".equals(u.getProtocol())||u.getUserInfo()!=null||!(host.equals(\"github.com\")||host.equals(\"release-assets.githubusercontent.com\")||host.equals(\"objects.githubusercontent.com\")))throw new IOException(\"Untrusted release URL\");\n   HttpURLConnection h=(HttpURLConnection)u.openConnection();h.setInstanceFollowRedirects(false);h.setConnectTimeout(10000);h.setReadTimeout(20000);h.setRequestProperty(\"Accept\",\"application/octet-stream\");h.setRequestProperty(\"User-Agent\",\"MeTABolic-Android-Updater\");h.setRequestProperty(\"Cache-Control\",\"no-cache\");\n   int code=h.getResponseCode();if(code>=300&&code<400){String loc=h.getHeaderField(\"Location\");h.disconnect();if(loc==null)throw new IOException(\"No redirect\");u=new URL(u,loc);continue;}\n   if(code==404){h.disconnect();throw new FileNotFoundException();}if(code!=200){h.disconnect();throw new IOException(\"Release HTTP \"+code);}return h;\n  }throw new IOException(\"Too many redirects\");\n }\n static byte[] readSmall(String url)throws Exception{HttpURLConnection h=connection(url);try(InputStream in=h.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1){if(out.size()+n>16384)throw new IOException(\"Manifest too large\");out.write(b,0,n);}return out.toByteArray();}finally{h.disconnect();}}\n static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte x:b)s.append(String.format(Locale.ROOT,\"%02x\",x&255));return s.toString();}\n static String digest(File f)throws Exception{MessageDigest d=MessageDigest.getInstance(\"SHA-256\");try(InputStream in=new FileInputStream(f)){byte[] b=new byte[65536];int n;while((n=in.read(b))!=-1)d.update(b,0,n);}return hex(d.digest());}\n static void download(String url,File target,long size,String hash)throws Exception{File tmp=new File(target.getPath()+\".partial\");HttpURLConnection h=connection(url);try(InputStream in=h.getInputStream();FileOutputStream out=new FileOutputStream(tmp)){byte[] b=new byte[65536];long total=0;int n;while((n=in.read(b))!=-1){total+=n;if(total>size||total>MAX)throw new IOException(\"APK exceeds declared size\");out.write(b,0,n);}out.getFD().sync();if(total!=size)throw new IOException(\"Incomplete APK\");}finally{h.disconnect();}if(!hash.equals(digest(tmp))||!tmp.renameTo(target)){tmp.delete();throw new IOException(\"APK integrity failure\");}File[] old=target.getParentFile().listFiles();if(old!=null)for(File f:old)if(!f.equals(target)&&f.getName().matches(\"metabolic-update-[0-9]+\\\\.apk(?:\\\\.partial)?\"))f.delete();}\n static void verify(Context c,File f,int version)throws Exception{\n  PackageManager pm=c.getPackageManager();PackageInfo candidate=pm.getPackageArchiveInfo(f.getAbsolutePath(),PackageManager.GET_SIGNING_CERTIFICATES),installed=pm.getPackageInfo(c.getPackageName(),PackageManager.GET_SIGNING_CERTIFICATES);\n  if(candidate==null||!c.getPackageName().equals(candidate.packageName)||candidate.getLongVersionCode()!=version||version<=installed.getLongVersionCode()||candidate.signingInfo==null||installed.signingInfo==null||candidate.applicationInfo.targetSdkVersion<35)throw new IOException(\"Invalid APK identity or version\");\n  Signature[] a=candidate.signingInfo.getApkContentsSigners(),b=installed.signingInfo.getApkContentsSigners();if(a.length!=1||b.length!=1||!Arrays.equals(a[0].toByteArray(),b[0].toByteArray()))throw new IOException(\"APK signer mismatch\");\n }\n\n}\n")
 activity.with_name('MetabolicInstallReceiver.java').write_text("package com.somniel.metabolic;\npublic class MetabolicInstallReceiver extends android.content.BroadcastReceiver {\n @Override public void onReceive(android.content.Context c,android.content.Intent i){\n int status=i.getIntExtra(android.content.pm.PackageInstaller.EXTRA_STATUS,-999);\n android.util.Log.i(\"MetabolicUpdater\",\"Installer status \"+status);\n if(status==android.content.pm.PackageInstaller.STATUS_PENDING_USER_ACTION){int id=i.getIntExtra(android.content.pm.PackageInstaller.EXTRA_SESSION_ID,-1);if(id>=0)try{c.getPackageManager().getPackageInstaller().abandonSession(id);}catch(Exception ignored){}}\n }\n}")
 # R8 + resource shrinking: classes.dex was 2.5 MB compressed unminified.
 gradle=pathlib.Path('android/app/build.gradle')
 if gradle.exists():
  g=gradle.read_text()
  if 'minifyEnabled false' in g:
   gradle.write_text(g.replace('minifyEnabled false','minifyEnabled true\n            shrinkResources true',1))

else:
 p=pathlib.Path('ios/App/App/Info.plist');d=plistlib.loads(p.read_bytes());d['NSCameraUsageDescription']='Scan food barcodes when you choose to use the camera.';p.write_bytes(plistlib.dumps(d))
 # The storyboard's view controller is compiled in AppDelegate.swift, already in the target.
 root=pathlib.Path('ios/App/App')
 storyboard=root/'Base.lproj/Main.storyboard'
 source=storyboard.read_text()
 old='customClass="CAPBridgeViewController" customModule="Capacitor"'
 new='customClass="MetabolicBridgeViewController" customModule="App" customModuleProvider="target"'
 if new not in source:
  assert old in source, 'Unexpected iOS bridge storyboard'
  storyboard.write_text(source.replace(old,new))
 delegate=root/'AppDelegate.swift'
 source=delegate.read_text()
 if 'class MetabolicBridgeViewController' not in source:
  delegate.write_text(source+'''
import Capacitor
import WebKit

@objc(MetabolicBridgeViewController)
class MetabolicBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.scrollView.showsVerticalScrollIndicator = false
        webView?.scrollView.showsHorizontalScrollIndicator = false
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        webView?.scrollView.showsVerticalScrollIndicator = false
        webView?.scrollView.showsHorizontalScrollIndicator = false
    }
}
''')

if sys.argv[1]=='ios':
 p=pathlib.Path('ios/App/App/Info.plist');d=plistlib.loads(p.read_bytes())
 d['NSHealthShareUsageDescription']='Import activity, workouts, sleep, heart measurements, oxygen saturation and body measurements with your permission.'
 d['NSHealthUpdateUsageDescription']='MeTABolic requests read access only.'
 p.write_bytes(plistlib.dumps(d))
 ent=pathlib.Path('ios/App/App/App.entitlements')
 values=plistlib.loads(ent.read_bytes()) if ent.exists() else {}
 values['com.apple.developer.healthkit']=True
 ent.write_bytes(plistlib.dumps(values))
 project=pathlib.Path('ios/App/App.xcodeproj/project.pbxproj')
 source=project.read_text()
 if 'CODE_SIGN_ENTITLEMENTS = App/App.entitlements;' not in source:
  source=source.replace('INFOPLIST_FILE = App/Info.plist;', 'CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n\t\t\t\tINFOPLIST_FILE = App/Info.plist;')
  project.write_text(source)
