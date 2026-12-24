package com.somniel.metabolic.oauthfixture;
import android.app.*;import android.content.*;import android.net.*;import android.os.Bundle;import org.json.JSONObject;
import java.io.*;import java.lang.reflect.*;import java.nio.file.*;import java.security.*;import java.util.*;
public final class FactoryReuseAcceptance extends Instrumentation {
 private void req(boolean v,String s){if(!v)throw new AssertionError(s);}
 private JSONObject spec(String path,String digest,long size)throws Exception{return new JSONObject().put("path",path).put("sha256",digest).put("sizeBytes",size);}
 private String hash(File f)throws Exception{byte[] h=MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(f.toPath()));StringBuilder b=new StringBuilder();for(byte x:h)b.append(String.format(Locale.ROOT,"%02x",x));return b.toString();}
 @Override public void onCreate(Bundle a){super.onCreate(a);start();}
 @Override public void onStart(){Bundle out=new Bundle();try{
  Context context=getTargetContext();
  Class<?> c=Class.forName("com.somniel.sur.metabolic.SurUpdater",true,context.getClassLoader());
  Constructor<?> ctor=c.getConstructor(Context.class);Object updater=ctor.newInstance(context);
  Method foreground=c.getMethod("foreground",boolean.class),copy=c.getDeclaredMethod("copyVerifiedFactoryObject",JSONObject.class,File.class,long.class),gate=c.getDeclaredMethod("dataGate",long.class);
  copy.setAccessible(true);gate.setAccessible(true);Field generation=c.getDeclaredField("generation");generation.setAccessible(true);
  foreground.invoke(updater,true);long ticket=generation.getLong(updater);
  File dir=Files.createTempDirectory(context.getCacheDir().toPath(),"factory-reuse-negative-").toFile(),obj=new File(dir,"object");
  String digest="ce9859de013c2ee9713dbe3158275208b57be1b4ff31957eca87195b991c0ab1";long size=4357304L;
  req(Boolean.TRUE.equals(copy.invoke(updater,spec("anatomy-surface.glb",digest,size),obj,ticket)),"exact approved immutable factory object not reused");
  req(obj.length()==size&&hash(obj).equals(digest),"actual accepted bytes differ");
  for(JSONObject bad:new JSONObject[]{spec("anatomy-surface.glb","0".repeat(64),size),spec("anatomy-surface.glb",digest,size-1),spec("anatomy-surface.glb",digest,size+1),spec("../anatomy-surface.glb",digest,size),spec("/anatomy-surface.glb",digest,size),spec("media/../anatomy-surface.glb",digest,size),spec("missing-anatomy.glb",digest,size),spec("anatomy-surface.glb",digest,26L*1024*1024)}){
   req(Boolean.FALSE.equals(copy.invoke(updater,bad,obj,ticket)),"unsafe or mismatched object accepted "+bad);
   req(obj.length()==size&&hash(obj).equals(digest),"verified object overwritten by mismatch");
   req(dir.list().length==1,"temporary file leaked");
  }
  foreground.invoke(updater,false);
  try{copy.invoke(updater,spec("anatomy-surface.glb",digest,size),obj,ticket);throw new AssertionError("cancelled copy accepted");}
  catch(InvocationTargetException e){req(e.getCause() instanceof IOException&&"background-cancelled".equals(e.getCause().getMessage()),"wrong cancellation error");}
  req(hash(obj).equals(digest)&&dir.list().length==1,"cancelled copy mutated verified object");
  // Test-only isolated wrapper of unavailable native service; actual production
  // updater and real public data path remain unchanged and separately tested.
  Object absent=ctor.newInstance(new ContextWrapper(context){@Override public Object getSystemService(String n){return Context.CONNECTIVITY_SERVICE.equals(n)?null:super.getSystemService(n);}});
  req("offline".equals(gate.invoke(absent,2L*1024*1024+1)),"missing network service not fail-closed");
  Object denied=ctor.newInstance(new ContextWrapper(context){@Override public Object getSystemService(String n){if(Context.CONNECTIVITY_SERVICE.equals(n))throw new SecurityException("fixture unavailable");return super.getSystemService(n);}});
  req("network-state-unavailable".equals(gate.invoke(denied,2L*1024*1024+1)),"unavailable network permission not fail-closed");
  ConnectivityManager cm=(ConnectivityManager)context.getSystemService(Context.CONNECTIVITY_SERVICE);
  req(cm!=null&&cm.getActiveNetwork()!=null,"disposable metered network unavailable");
  req(cm.isActiveNetworkMetered(),"actual disposable test network is not metered");
  req("deferred-metered".equals(gate.invoke(updater,2L*1024*1024+1)),"actual metered cap bypassed");
  req(gate.invoke(updater,2L*1024*1024)==null,"exact metered boundary incorrectly denied");
  req(obj.delete()&&dir.delete(),"disposable test cleanup");
  out.putString("stream","PASS actual factory verified exact GLB reuse, wrong hashes and sizes, unsafe paths, missing asset, bounded object, no overwrite/partial residue, cancellation, network unavailable and actual metered 2MiB policy\n");finish(Activity.RESULT_OK,out);
 }catch(Throwable t){out.putString("stream",android.util.Log.getStackTraceString(t));finish(Activity.RESULT_CANCELED,out);}}
}
