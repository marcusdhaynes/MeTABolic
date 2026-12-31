package com.somniel.sur.metabolic;
// SUR schema-2 updater (fresh, 2026-12-21). Five reconciled edits applied:
// stable.json URL; files[]+blobBaseUrl; NO manual Accept-Encoding (HttpURLConnection
// auto-gzip only when header left alone); persisted buildNumber+installId;
// health timeout from manifest. Plus persisted backoff + bundled releaseId stamp.
// Signature-before-trust, ECDSA P-256 DER, delta objects, provisional boot,
// rollback+quarantine. No service/timer/wakelock: launch/resume only. UNCOMPILED here.
import android.content.*;
import android.net.*;
import android.util.Base64;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;

public final class SurUpdater {
  static final String MANIFEST_URL = "https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json"; // parent: live-confirm
  static final String KEY_ID = "metabolic-sur-2026-1";
  static final String PUBLIC_KEY_B64 = BuildConfig.SUR_CONTENT_PUBLIC_KEY_B64;
  static final long THROTTLE = 6L*3600_000, CHECK_INTERVAL=60_000L;
  static final long CHUNK_MAX=4L<<20, DISK_RESERVE=16L<<20, MAX_SAFE_JSON=9007199254740991L;
  private final android.os.Handler retryHandler=new android.os.Handler(android.os.Looper.getMainLooper());
  private volatile Runnable retryTask;
  private final Context ctx; private final SharedPreferences p; private final File root;
  private static final AtomicBoolean CHECKING=new AtomicBoolean();
  private static final Object STATE=new Object();
  private final Object networkLock=new Object();
  private volatile boolean foreground=false;
  private volatile long generation=0;
  private HttpURLConnection activeConnection;
  // Local content-transfer diagnostic only; no telemetry or user data.
  private long acceptedResumedBytes=0;
  private void closeConnection(){synchronized(networkLock){if(activeConnection!=null){activeConnection.disconnect();activeConnection=null;}}}
  public void foreground(boolean visible){synchronized(networkLock){
    if(foreground==visible)return;
    foreground=visible;generation++;
    if(retryTask!=null){retryHandler.removeCallbacks(retryTask);retryTask=null;}
    if(!visible)closeConnection();
  }}
  private void scheduleCheck(long delay,long ticket){synchronized(networkLock){
    if(!foreground||generation!=ticket)return;
    if(retryTask!=null)retryHandler.removeCallbacks(retryTask);
    retryTask=()->{
      synchronized(networkLock){retryTask=null;if(!foreground||generation!=ticket)return;}
      checkAsync();
    };
    retryHandler.postDelayed(retryTask,Math.max(1000L,delay));
  }}
  private void requireForeground(long ticket) throws IOException {if(!foreground||ticket!=generation)throw new IOException("background-cancelled");}
  private HttpURLConnection connect(String url,long ticket) throws IOException {
    synchronized(networkLock){requireForeground(ticket);closeConnection();HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();activeConnection=c;return c;}
  }
  private static final String MANIFEST_FILE=".sur-manifest.json";
  public SurUpdater(Context c){ ctx=c; p=c.getSharedPreferences("sur-v2",0);
    root=new File(c.getFilesDir(),"sur-v2"); new File(root,"objects").mkdirs(); new File(root,"slots").mkdirs();
    if(!p.contains("installId")) p.edit().putString("installId",UUID.randomUUID().toString())
      .putString("current",BuildConfig.BUNDLED_RELEASE_ID).putInt("buildNumber",BuildConfig.BUNDLED_BUILD).apply(); }

  /** One immutable source selection for the lifetime of a WebView. */
  static final class Boot {
    final String id; final File slot; final boolean provisional; final int attempt;
    Boot(String id,File slot,boolean provisional){this(id,slot,provisional,0);}
    Boot(String id,File slot,boolean provisional,int attempt){this.id=id;this.slot=slot;this.provisional=provisional;this.attempt=attempt;}
  }
  private File slotFor(String id){
    if(id==null||!id.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,127}")||id.contains(".."))return null;
    File s=new File(new File(root,"slots"),id);
    return new File(s,".complete").isFile()?s:null;
  }
  private File verifiedSlot(String id){
    File s=slotFor(id);if(s==null)return null;
    try{
      JSONObject m=new JSONObject(new String(Files.readAllBytes(new File(s,MANIFEST_FILE).toPath()),StandardCharsets.UTF_8));
      if(!id.equals(m.getString("releaseId"))||!verify(m)||!valid(m))return null;
      JSONArray list=m.getJSONArray("files");
      for(int i=0;i<list.length();i++){
        JSONObject f=list.getJSONObject(i);
        File item=new File(s,f.getString("path"));
        if(!item.getCanonicalPath().startsWith(s.getCanonicalPath()+File.separator)||!item.isFile()||
          item.length()!=f.getLong("sizeBytes")||!sha256File(item).equals(f.getString("sha256")))return null;
      }
      return s;
    }catch(Exception invalid){return null;}
  }
  public Boot beginBoot(){synchronized(STATE){
    // A newly installed, permanently signed shell can carry a newer exact
    // authenticated factory. Prefer that factory immediately over an older
    // committed/pending slot, preserving the previous healthy slot and
    // user origin/storage. Never downgrade a newer installed content floor.
    int currentFloor=p.getInt("buildNumber",BuildConfig.BUNDLED_BUILD);
    int pendingFloor=p.contains("provisional")?p.getInt("pendingBuild",0):0;
    if(BuildConfig.BUNDLED_BUILD>currentFloor&&BuildConfig.BUNDLED_BUILD>=pendingFloor){
      String old=p.getString("current",null);
      SharedPreferences.Editor edit=p.edit().putString("current",BuildConfig.BUNDLED_RELEASE_ID).putInt("buildNumber",BuildConfig.BUNDLED_BUILD)
        .remove("provisional").remove("provisionalBooted").remove("provisionalAttempts").remove("pendingBuild")
        .remove("etag").remove("lastCheck").remove("backoffUntil").remove("failures");
      if(old!=null&&verifiedSlot(old)!=null)edit.putString("previous",old).putInt("previousBuild",currentFloor);
      if(edit.commit())return new Boot(BuildConfig.BUNDLED_RELEASE_ID,null,false);
    }
    String pending=p.getString("provisional",null);
    if(pending!=null){
      File slot=verifiedSlot(pending);
      // A clean/abrupt app exit before native health acknowledgement is not
      // a confirmed bad release. Retry only the exact verified pending slot;
      // three interrupted attempts is the hard bounded fallback/quarantine.
      int priorAttempt=p.getInt("provisionalAttempts",p.getBoolean("provisionalBooted",false)?1:0);
      if(slot!=null&&priorAttempt>=0&&priorAttempt<3&&p.edit().putBoolean("provisionalBooted",true).putInt("provisionalAttempts",priorAttempt+1).commit())
        {android.util.Log.i("MeTABolicSUR","Verified pending boot "+pending+" attempt "+(priorAttempt+1));return new Boot(pending,slot,true,priorAttempt+1);}
      android.util.Log.w("MeTABolicSUR","Pending boot rejected: verified="+(slot!=null)+" interrupted attempts="+priorAttempt);
      rollback(pending);
    }
    String current=p.getString("current",BuildConfig.BUNDLED_RELEASE_ID);
    if(BuildConfig.BUNDLED_RELEASE_ID.equals(current))return new Boot(current,null,false);
    File slot=verifiedSlot(current);
    if(slot!=null)return new Boot(current,slot,false);
    // Whole-release fallback only. Never mix a missing slot file with factory files.
    String previous=p.getString("previous",BuildConfig.BUNDLED_RELEASE_ID);
    File prior=verifiedSlot(previous);
    if(prior!=null){p.edit().putString("current",previous).putInt("buildNumber",p.getInt("previousBuild",BuildConfig.BUNDLED_BUILD)).remove("etag").remove("lastCheck").remove("backoffUntil").commit();return new Boot(previous,prior,false);}
    p.edit().putString("current",BuildConfig.BUNDLED_RELEASE_ID).putInt("buildNumber",BuildConfig.BUNDLED_BUILD).remove("etag").remove("lastCheck").remove("backoffUntil").commit();
    return new Boot(BuildConfig.BUNDLED_RELEASE_ID,null,false);
  }}
  public boolean hasStagedRelease(){synchronized(STATE){return p.contains("provisional")&&!p.getBoolean("provisionalBooted",false);}}
  public long healthTimeoutMs(){ return p.getLong("healthTimeoutMs",8000); }
  // Keep the old unbound native method fail-closed for negative regression
  // fixtures. Only an exact boot-attempt acknowledgement may commit.
  public boolean healthOk(String bootId){return false;}
  public boolean healthOk(String bootId,int attempt){synchronized(STATE){
    if(!bootId.equals(p.getString("provisional",null))||!p.getBoolean("provisionalBooted",false)||attempt<=0||p.getInt("provisionalAttempts",0)!=attempt)return false;
    boolean committed=p.edit().putString("previous",p.getString("current",BuildConfig.BUNDLED_RELEASE_ID))
      .putInt("previousBuild",p.getInt("buildNumber",BuildConfig.BUNDLED_BUILD))
      .putString("current",bootId).putInt("buildNumber",p.getInt("pendingBuild",0))
      .remove("provisional").remove("provisionalBooted").remove("provisionalAttempts").remove("pendingBuild").commit();
    android.util.Log.i("MeTABolicSUR","Bound health commit "+bootId+" attempt "+attempt+" result="+committed);
    return committed;
  }}
  public void rollback(String bootId,int attempt){synchronized(STATE){
    if(attempt>0&&p.getInt("provisionalAttempts",0)==attempt)rollback(bootId);
  }}
  private void rollback(String bootId){synchronized(STATE){
    String bad=p.getString("provisional",null);if(!bootId.equals(bad))return;
    android.util.Log.w("MeTABolicSUR","Pending slot rollback/quarantine "+bootId+" attempt "+p.getInt("provisionalAttempts",0));
    Set<String> q=new HashSet<>(p.getStringSet("quarantine",Collections.emptySet()));q.add(bad);
    p.edit().putStringSet("quarantine",q).remove("provisional").remove("provisionalBooted").remove("provisionalAttempts").remove("pendingBuild").remove("etag").commit();
  }}
  public void checkAsync(){
    if(!foreground)return;
    final long ticket=generation;
    if(!CHECKING.compareAndSet(false,true)){
      // Resume can race the old worker's cancellation/finally block.
      scheduleCheck(1000L,ticket);return;
    }
    new Thread(()->{
      String result="";
      try{if(!p.contains("provisional"))result=check(ticket);}
      catch(Exception e){if(foreground&&ticket==generation){fail();result="retry-failure";}}
      finally{closeConnection();CHECKING.set(false);}
      if(!foreground||ticket!=generation)return;
      long now=System.currentTimeMillis();
      if("throttled".equals(result)){
        // Closing/reopening within the anti-crash-loop interval must still
        // resume automatically shortly afterward; no periodic success poll.
        scheduleCheck(p.getLong("lastCheck",now)+CHECK_INTERVAL-now,ticket);
      }else if("backoff".equals(result)||"retry-failure".equals(result)
          ||"http".equals(result)||"untrusted".equals(result)||result.startsWith("blob-")||"corrupt".equals(result)){
        long retry=p.getLong("backoffUntil",now+60000L);scheduleCheck(retry-now,ticket);
      }
    },"sur").start();
  }
  void fail(){ int n=p.getInt("failures",0)+1;
    p.edit().putInt("failures",n).putLong("backoffUntil",
      System.currentTimeMillis()+Math.min(THROTTLE,60_000L<<(Math.min(n-1,10)))).apply(); }

  // The user chose silent signed content updates without an eligibility
  // size, metering or charging limit. Transfers still use bounded ranges,
  // cancellation, verified object hashes, storage checks and retry backoff.
  String dataGate(long ignoredDelta){
    try{
      ConnectivityManager cm=(ConnectivityManager)ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
      if(cm==null||cm.getActiveNetwork()==null)return "offline";
      if(cm.isActiveNetworkMetered()&&p.getBoolean("wifiOnly",false))return "deferred-wifi-preference";
      return null;
    }catch(SecurityException denied){return "network-state-unavailable";}
  }
  // Download one verified content-addressed file in bounded HTTP ranges. A
  // partial file is not a trusted object; its full signed size and SHA-256
  // must match before atomic promotion. All complete chunks survive relaunch.
  String fetchObject(String base,JSONObject f,long ticket) throws Exception{
    final long size=f.getLong("sizeBytes");final String digest=f.getString("sha256");
    File objects=new File(root,"objects"),obj=new File(objects,digest),part=new File(objects,digest+".partial");
    if(part.exists()&&part.length()>size)Files.delete(part.toPath());
    if(!part.exists())Files.createFile(part.toPath());
    final long initial=part.length();boolean recorded=false;
    while(part.length()<size){
      requireForeground(ticket);
      String gate=dataGate(0);if(gate!=null)return gate;
      long start=part.length();
      long count=Math.min(CHUNK_MAX,size-start);
      if(objects.getUsableSpace()<count+DISK_RESERVE)return "deferred-storage";
      long end=start+count-1;
      HttpURLConnection b=connect(base+digest,ticket);b.setConnectTimeout(10000);b.setReadTimeout(30000);
      b.setRequestProperty("Range","bytes="+start+"-"+end);
      b.setRequestProperty("Accept-Encoding","identity");
      int status=b.getResponseCode();
      boolean entire=start==0&&count==size&&status==200;
      if(!entire&&(status!=206||!("bytes "+start+"-"+end+"/"+size).equals(b.getHeaderField("Content-Range")))){
        closeConnection();return "blob-range";
      }
      // The exact Content-Range above proves the server started at the
      // persisted prefix, not at zero. Record once per verified object.
      if(!recorded&&initial>0&&start==initial){acceptedResumedBytes+=initial;recorded=true;}
      String encoding=b.getHeaderField("Content-Encoding");
      if(encoding!=null&&!"identity".equalsIgnoreCase(encoding)){closeConnection();return "blob-encoding";}
      try(InputStream in=b.getInputStream();RandomAccessFile out=new RandomAccessFile(part,"rw")){
        out.seek(start);byte[] buffer=new byte[32768];long remaining=count;
        while(remaining>0){
          requireForeground(ticket);String currentGate=dataGate(0);if(currentGate!=null)return currentGate;
          int n=in.read(buffer,0,(int)Math.min(buffer.length,remaining));if(n<=0)throw new EOFException("short object range");
          out.write(buffer,0,n);remaining-=n;
        }
        out.getFD().sync();
        if(in.read()!=-1){out.setLength(start);return "blob-range-overflow";}
      } finally{closeConnection();}
    }
    requireForeground(ticket);
    if(part.length()!=size||!sha256File(part).equals(digest)){
      Files.deleteIfExists(part.toPath());return "corrupt";
    }
    requireForeground(ticket);
    if(!recorded&&initial==size)acceptedResumedBytes+=initial;
    Files.move(part.toPath(),obj.toPath(),StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);
    return null;
  }
  public String check(long ticket) throws Exception {
    requireForeground(ticket);acceptedResumedBytes=0;
    long now=System.currentTimeMillis();
    if(p.contains("provisional"))return "pending-boot";
    if(now-p.getLong("lastCheck",0)<CHECK_INTERVAL) return "throttled";
    if(now<p.getLong("backoffUntil",0)) return "backoff";
    String networkGate=dataGate(0); if(networkGate!=null)return networkGate;
    // Persist each actual online attempt; offline isn't a failure. A one-minute conditional request floor prevents crash loops.
    if(!p.edit().putLong("lastCheck",now).commit())return "state-error";
    HttpURLConnection c=connect(MANIFEST_URL,ticket);
    c.setConnectTimeout(10000); c.setReadTimeout(15000); c.setUseCaches(false); c.setRequestProperty("Cache-Control","no-cache");
    String etag=p.getString("etag",null); if(etag!=null) c.setRequestProperty("If-None-Match",etag);
    // deliberately NO Accept-Encoding header
    if(c.getResponseCode()==304){ p.edit().putLong("lastCheck",now).putInt("failures",0).apply(); return "304"; }
    if(c.getResponseCode()!=200){ fail(); return "http"; }
    byte[] raw=readTransfer(c.getInputStream(),256*1024,ticket,0);
    String responseEtag=c.getHeaderField("ETag");closeConnection();
    JSONObject m=new JSONObject(new String(raw,StandardCharsets.UTF_8));
    if(!verify(m) || !valid(m)){ fail(); return "untrusted"; }
    String gate=gates(m,now); if(gate!=null){ p.edit().putLong("lastCheck",now).apply(); return "gated:"+gate; }
    String id=m.getString("releaseId");
    if(id.equals(p.getString("current",""))){ store(responseEtag,now); return "current"; }
    if(p.getStringSet("quarantine",Collections.emptySet()).contains(id)) return "quarantined";
    JSONArray files=m.getJSONArray("files"); long delta=0; List<JSONObject> missing=new ArrayList<>();
    Map<String,Long> seenObjects=new HashMap<>();
    for(int i=0;i<files.length();i++){ requireForeground(ticket); JSONObject f=files.getJSONObject(i);
      String digest=f.getString("sha256"); long size=f.getLong("sizeBytes");
      Long previousSize=seenObjects.putIfAbsent(digest,size);
      if(previousSize!=null){if(previousSize.longValue()!=size)return "untrusted";continue;}
      File obj=new File(new File(root,"objects"),digest);
      if(obj.isFile()&&obj.length()==size&&sha256File(obj).equals(digest))continue;
      // The target manifest was verified above. Reuse only exact matching
      // bytes from immutable APK assets, never trust a factory path or name.
      if(copyVerifiedFactoryObject(f,obj,ticket))continue;
      missing.add(f);
      File partial=new File(obj.getParentFile(),digest+".partial");
      delta+=size-(partial.isFile()&&partial.length()<=size?partial.length():0);
    }
    // Staging is atomic and needs a complete copy of the release in addition
    // to missing cache bytes. Only actual free disk, not a size/data/battery
    // eligibility policy, may defer an already verified signed update.
    File slots=new File(root,"slots"),slot=new File(slots,id);
    File[] abandoned=slots.listFiles((dir,name)->name.startsWith(".incoming-"));
    if(abandoned!=null)for(File old:abandoned){
      try(java.util.stream.Stream<Path> walk=Files.walk(old.toPath())){
        for(Path entry:(Iterable<Path>)walk.sorted(Comparator.reverseOrder())::iterator)Files.deleteIfExists(entry);
      }
    }
    long total=m.getLong("totalSizeBytes");
    if(root.getUsableSpace()<delta+total+DISK_RESERVE)return "deferred-storage";
    for(JSONObject f:missing){requireForeground(ticket);
      String transferResult=fetchObject(m.getString("blobBaseUrl"),f,ticket);
      if(transferResult!=null){if(transferResult.startsWith("blob-")||"corrupt".equals(transferResult))fail();return transferResult;}
    }
    requireForeground(ticket);
    if(slot.exists()){
      // A release ID is immutable; never overwrite assets of any loaded WebView.
      File existing=verifiedSlot(id);
      if(existing==null||!Arrays.equals(Files.readAllBytes(new File(existing,MANIFEST_FILE).toPath()),raw))return "release-id-collision";
    }else{
      File fresh=Files.createTempDirectory(slots.toPath(),".incoming-").toFile();
      for(int i=0;i<files.length();i++){ requireForeground(ticket);JSONObject f=files.getJSONObject(i);
        File dst=new File(fresh,f.getString("path"));
        if(!dst.getCanonicalPath().startsWith(fresh.getCanonicalPath()+File.separator)){ fail(); return "escape"; }
        dst.getParentFile().mkdirs();
        Files.copy(new File(new File(root,"objects"),f.getString("sha256")).toPath(),dst.toPath(),
          StandardCopyOption.REPLACE_EXISTING); }
      Files.write(new File(fresh,MANIFEST_FILE).toPath(),raw);
      Files.write(new File(fresh,".complete").toPath(),new byte[0]); // complete LAST
      Files.move(fresh.toPath(),slot.toPath(),StandardCopyOption.ATOMIC_MOVE);
    }
    if(verifiedSlot(id)==null){fail();return "stage-invalid";}
    synchronized(networkLock){requireForeground(ticket);
    synchronized(STATE){
      // Another Activity must never have a boot selection replaced behind its back.
      if(p.contains("provisional")||id.equals(p.getString("current","")))return "pending-boot";
      if(!p.edit().putString("provisional",id).putInt("pendingBuild",m.getInt("buildNumber"))
        .remove("provisionalBooted").remove("provisionalAttempts").putLong("healthTimeoutMs",m.getJSONObject("health").getLong("timeoutMs"))
        .putString("etag",responseEtag).putLong("lastCheck",now).putInt("failures",0).putLong("lastResumedBytes",acceptedResumedBytes).commit())return "stage-state-error";
    }}
    return "staged"; }
  boolean copyVerifiedFactoryObject(JSONObject f,File obj,long ticket) throws Exception {
    String path=f.getString("path"),digest=f.getString("sha256"); long size=f.getLong("sizeBytes");
    // Use a deliberately narrower alphabet for local asset lookup; all other
    // signed normalized paths still follow the ordinary network object path.
    if(!path.matches("[A-Za-z0-9_. -]+(/[A-Za-z0-9_. -]+)*")||size<0||size>MAX_SAFE_JSON||!digest.matches("[0-9a-f]{64}"))return false;
    for(String part:path.split("/"))if(part.startsWith(".")||part.endsWith("."))return false;
    requireForeground(ticket);
    InputStream source;
    try{source=ctx.getAssets().open("www/"+path);}catch(IOException absent){return false;}
    File tmp=null;
    try(InputStream in=source){
      tmp=File.createTempFile(".factory-", ".part",obj.getParentFile());
      MessageDigest md=MessageDigest.getInstance("SHA-256");long count=0;
      try(OutputStream out=new FileOutputStream(tmp)){byte[] buffer=new byte[32768];int n;
        while((n=in.read(buffer))!=-1){requireForeground(ticket);count+=n;if(count>size)return false;md.update(buffer,0,n);out.write(buffer,0,n);}
      }
      StringBuilder actual=new StringBuilder();for(byte b:md.digest())actual.append(String.format(Locale.ROOT,"%02x",b));
      if(count!=size||!digest.equals(actual.toString()))return false;
      requireForeground(ticket);
      Files.move(tmp.toPath(),obj.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
      return true;
    }finally{if(tmp!=null&&tmp.exists())Files.deleteIfExists(tmp.toPath());}
  }
  void store(String etag,long now){ p.edit().putString("etag",etag)
      .putLong("lastCheck",now).putInt("failures",0).apply(); }

  static boolean verify(JSONObject m){return verifyWithKey(m,KEY_ID,PUBLIC_KEY_B64);}
  // Package-private verifier accepts a public key only for isolated cryptographic
  // fixtures; the production path above always uses the pinned public key.
  static boolean verifyWithKey(JSONObject m,String keyId,String publicKeyB64){
    try{ JSONObject s=m.getJSONObject("signature");
      if(!"ecdsa-p256-sha256".equals(s.getString("algorithm"))||!keyId.equals(s.getString("keyId"))) return false;
      byte[] sig=Base64.decode(s.getString("value"),Base64.DEFAULT); if(!isDer(sig)) return false;
      JSONObject copy=new JSONObject(m.toString()); copy.remove("signature");
      PublicKey k=KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(
        Base64.decode(publicKeyB64,Base64.DEFAULT)));
      Signature v=Signature.getInstance("SHA256withECDSA"); v.initVerify(k);
      v.update(canonical(copy).getBytes(StandardCharsets.UTF_8)); return v.verify(sig);
    }catch(Exception e){ return false; } }
  static boolean isDer(byte[] b){ if(b.length<8||b.length>72||b[0]!=0x30||b[1]!=b.length-2) return false;
    int p=2; for(int n=0;n<2;n++){ if(p+2>b.length||b[p]!=2) return false; int l=b[p+1];
      if(l<=0||l>33||p+2+l>b.length||(b[p+2]&0x80)!=0) return false; p+=2+l; } return p==b.length; }
  static final Set<String> TOP=new HashSet<>(Arrays.asList("schemaVersion appId channel releaseId version buildNumber createdAt expiresAt minNativeVersion minSurVersion bridge entrypoint blobBaseUrl files totalSizeBytes rollout health signature".split(" ")));
  static boolean valid(JSONObject m){
    try{ for(Iterator<String> i=m.keys();i.hasNext();) if(!TOP.contains(i.next())) return false;
      if(m.getInt("schemaVersion")!=2||!"metabolic".equals(m.getString("appId"))) return false;
      String release=m.getString("releaseId");
      if(!release.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,127}")||release.contains(".."))return false;
      if(!"https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/".equals(m.getString("blobBaseUrl"))) return false;
      JSONArray f=m.getJSONArray("files"); if(f.length()<1||f.length()>4096) return false;
      Set<String> seen=new HashSet<>(); long total=0; boolean entry=false;
      for(int i=0;i<f.length();i++){ JSONObject x=f.getJSONObject(i); String path=x.getString("path");
        if(path.startsWith("/")||path.contains("\\")||path.contains("//")||path.equals(".complete")||path.equals(MANIFEST_FILE)) return false;
        for(String s:path.split("/")) if(s.isEmpty()||s.equals(".")||s.equals("..")) return false;
        if(!seen.add(path.toLowerCase())) return false;
        if(!x.getString("sha256").matches("[0-9a-f]{64}")) return false;
        long len=x.getLong("sizeBytes");if(len<0||len>MAX_SAFE_JSON||total>MAX_SAFE_JSON-len)return false;
        total+=len; if(path.equals(m.getString("entrypoint"))) entry=true; }
      return entry && "index.html".equals(m.getString("entrypoint")) && total==m.getLong("totalSizeBytes");
    }catch(Exception e){ return false; } }
  String gates(JSONObject m,long now) throws Exception {
    if(!"stable".equals(m.getString("channel"))) return "channel";
    if(m.getInt("buildNumber")<p.getInt("buildNumber",0)) return "downgrade";
    JSONObject br=m.getJSONObject("bridge"); if(1<br.getInt("min")||1>br.getInt("max")) return "bridge";
    if(!m.isNull("expiresAt")){ SimpleDateFormat f=new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'",Locale.US);
      f.setTimeZone(TimeZone.getTimeZone("UTC")); f.setLenient(false);
      if(f.parse(m.getString("expiresAt")).getTime()<=now) return "expired"; }
    byte[] h=MessageDigest.getInstance("SHA-256").digest(
      (p.getString("installId","")+":"+m.getString("releaseId")).getBytes(StandardCharsets.UTF_8));
    long bucket=((h[0]&0xffL)<<24)|((h[1]&0xffL)<<16)|((h[2]&0xffL)<<8)|(h[3]&0xffL);
    if(bucket%100>=m.getJSONObject("rollout").getInt("percent")) return "rollout";
    return null; }
  static String sha256File(File file) throws Exception{
    MessageDigest md=MessageDigest.getInstance("SHA-256");
    try(InputStream in=new FileInputStream(file)){byte[] buffer=new byte[65536];int n;while((n=in.read(buffer))!=-1)md.update(buffer,0,n);}
    StringBuilder hex=new StringBuilder();for(byte b:md.digest())hex.append(String.format(Locale.ROOT,"%02x",b));return hex.toString();
  }
  static String sha256(byte[] d) throws Exception { StringBuilder s=new StringBuilder();
    for(byte b:MessageDigest.getInstance("SHA-256").digest(d)) s.append(String.format("%02x",b)); return s.toString(); }
  byte[] readTransfer(InputStream in,int max,long ticket,long delta) throws Exception {
    try(InputStream input=in){ByteArrayOutputStream o=new ByteArrayOutputStream();byte[] b=new byte[8192];int n;
      int sinceGate=0;while(true){requireForeground(ticket);if(sinceGate>=256*1024){String gate=dataGate(delta);if(gate!=null)throw new IOException(gate);sinceGate=0;}if((n=input.read(b))<0)break;o.write(b,0,n);sinceGate+=n;if(o.size()>max)throw new IOException("too large");}return o.toByteArray();}
  }
  // Canonical JSON: sorted keys (UTF-16), safe ints only — must match shared/sur.mjs
  static String canonical(Object v) throws Exception {
    if(v==null||v==JSONObject.NULL) return "null";
    if(v instanceof Boolean) return v.toString();
    if(v instanceof Integer||v instanceof Long) return v.toString();
    if(v instanceof Number) throw new IllegalArgumentException("non-integer in signed manifest");
    if(v instanceof String){ String s=(String)v; StringBuilder o=new StringBuilder("\"");
      for(int i=0;i<s.length();i++){ char c=s.charAt(i);
        if(c=='"')o.append("\\\""); else if(c=='\\')o.append("\\\\");
        else if(c=='\b')o.append("\\b"); else if(c=='\f')o.append("\\f");
        else if(c=='\n')o.append("\\n"); else if(c=='\r')o.append("\\r");
        else if(c=='\t')o.append("\\t"); else if(c<0x20)o.append(String.format("\\u%04x",(int)c));
        else o.append(c); } return o.append('"').toString(); }
    if(v instanceof JSONArray){ JSONArray a=(JSONArray)v; List<String> x=new ArrayList<>();
      for(int i=0;i<a.length();i++) x.add(canonical(a.get(i))); return "["+String.join(",",x)+"]"; }
    JSONObject o=(JSONObject)v; List<String> ks=new ArrayList<>();
    for(Iterator<String> i=o.keys();i.hasNext();) ks.add(i.next()); Collections.sort(ks);
    List<String> x=new ArrayList<>(); for(String k:ks) x.add(canonical(k)+":"+canonical(o.get(k)));
    return "{"+String.join(",",x)+"}"; }
}
