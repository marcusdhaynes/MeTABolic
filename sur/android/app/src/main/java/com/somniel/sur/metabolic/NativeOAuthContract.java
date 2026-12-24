package com.somniel.sur.metabolic;

import java.net.URI;
import java.util.HashMap;
import java.util.Map;

final class NativeOAuthContract {
  static final long TTL=600000L;
  static final String START="https://marcusdhaynes.github.io/Somniel/somniel-login/account/#metabolic_native_oauth=1";
  static boolean nonce(String v){return v!=null&&v.matches("[A-Za-z0-9_-]{32}");}
  static boolean challenge(String v){return v!=null&&v.matches("[A-Za-z0-9_-]{43}");}
  static boolean provider(String v){return v!=null&&(v.matches("[a-z][a-z0-9_-]{1,48}")||v.matches("custom:[a-z0-9-]{2,43}"));}
  static boolean fresh(long started,long now){return started>0&&now>=started&&now-started<=TTL;}
  static String start(String provider,String nonce,String challenge){
    if(!provider(provider)||!nonce(nonce)||!challenge(challenge))throw new IllegalArgumentException("Invalid sign-in request");
    return START+"&nonce="+nonce+"&provider="+provider.replace(":","%3A")+"&challenge="+challenge;
  }
  static final class Result{
    final String nonce,code,error;
    Result(String n,String c,String e){nonce=n;code=c;error=e;}
  }
  static Result parse(String value,String expected,long started,long now){
    if(value==null||value.length()>2600||!nonce(expected)||!fresh(started,now))return null;
    try{
      URI u=URI.create(value);
      if(!"com.somniel.metabolic".equals(u.getScheme())||!"oauth".equals(u.getRawAuthority())||
          !"/callback".equals(u.getRawPath())||u.getRawFragment()!=null||u.getRawQuery()==null)return null;
      Map<String,String> params=new HashMap<>();
      for(String field:u.getRawQuery().split("&",-1)){
        String[] pair=field.split("=",-1);
        if(pair.length!=2||!pair[0].matches("nonce|code|error")||params.put(pair[0],pair[1])!=null)return null;
      }
      if(params.size()!=2||!expected.equals(params.get("nonce")))return null;
      String c=params.get("code"),e=params.get("error");
      if(c!=null&&!c.matches("[A-Za-z0-9._~-]{1,2048}"))return null;
      if(e!=null&&!"oauth_failed".equals(e))return null;
      if((c==null)==(e==null))return null;
      return new Result(expected,c,e);
    }catch(IllegalArgumentException e){return null;}
  }
}
