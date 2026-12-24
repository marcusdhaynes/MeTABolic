package com.somniel.metabolic.oauthfixture;
import java.net.*;import java.io.*;import java.security.MessageDigest;import java.util.function.Consumer;
final class NetworkReadiness {
 static void verify(String expected,Consumer<String> mark)throws Exception{
  if(expected==null||!expected.matches("[a-f0-9]{64}"))throw new AssertionError("missing approved public manifest SHA");
  long end=System.currentTimeMillis()+60000;String last="";
  while(System.currentTimeMillis()<end){
   HttpURLConnection c=null;
   try{
    c=(HttpURLConnection)new URL("https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json").openConnection();
    c.setConnectTimeout(10000);c.setReadTimeout(10000);c.setUseCaches(false);c.setInstanceFollowRedirects(false);
    int status=c.getResponseCode();if(status!=200)throw new IOException("HTTP "+status);
    ByteArrayOutputStream bytes=new ByteArrayOutputStream();
    try(InputStream in=c.getInputStream()){byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){if(bytes.size()+n>262144)throw new IOException("manifest too large");bytes.write(b,0,n);}}
    StringBuilder h=new StringBuilder();for(byte v:MessageDigest.getInstance("SHA-256").digest(bytes.toByteArray()))h.append(String.format(java.util.Locale.ROOT,"%02x",v&255));
    if(!expected.contentEquals(h))throw new IOException("actual public manifest SHA differs");
    mark.accept("actual target-context HTTPS manifest readiness 200 exact SHA");return;
   }catch(Exception e){String why=e.getClass().getSimpleName()+": "+e.getMessage();if(!why.equals(last)){mark.accept("target-context HTTPS readiness waiting "+why);last=why;}Thread.sleep(1000);}
   finally{if(c!=null)c.disconnect();}
  }
  throw new AssertionError("actual target-context public HTTPS readiness failed: "+last);
 }
}
