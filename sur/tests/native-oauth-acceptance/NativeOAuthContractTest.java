package com.somniel.sur.metabolic;
public final class NativeOAuthContractTest {
 static void ok(boolean x){if(!x)throw new AssertionError();}
 public static void main(String[] args){
  String n="A".repeat(32),c="B".repeat(43);long now=1000000;
  String u="com.somniel.metabolic://oauth/callback?nonce="+n;
  ok(NativeOAuthContract.start("custom:future-provider",n,c).equals(NativeOAuthContract.START+"&nonce="+n+"&provider=custom%3Afuture-provider&challenge="+c));
  ok(NativeOAuthContract.start("google",n,c).endsWith("&provider=google&challenge="+c));
  ok(NativeOAuthContract.parse(u+"&code=synthetic-code",n,now,now).code.equals("synthetic-code"));
  ok(NativeOAuthContract.parse(u+"&error=oauth_failed",n,now,now).error.equals("oauth_failed"));
  for(String bad:new String[]{u+"&code=a&code=b",u+"&code=a&error=oauth_failed",u+"&code=a#x",u+"&code=%22",u+"&error=other",u+"&code=a&evil=b",u.replace("://oauth/","://evil/")+"&code=a",u.replace("/callback","/callback/")+"&code=a",u.replace("com.somniel.metabolic","evil")+"&code=a",u.replace("oauth/callback","evil@oauth/callback")+"&code=a",u.replace("oauth/callback","oauth:1/callback")+"&code=a",u.replace("/callback","/%63allback")+"&code=a"})ok(NativeOAuthContract.parse(bad,n,now,now)==null);
  ok(NativeOAuthContract.parse(u+"&code=a","B".repeat(32),now,now)==null);
  ok(NativeOAuthContract.parse(u+"&code=a",n,now-600001,now)==null);
  ok(NativeOAuthContract.parse(u+"&code=a",n,now+1,now)==null);
  ok(!NativeOAuthContract.provider("https://evil")&&!NativeOAuthContract.provider("custom:a&x")&&!NativeOAuthContract.provider("custom:GOOGLE"));
  System.out.println("PASS native generic provider, fixed browser URL, exact callback/nonce/TTL and malformed rejection");
 }
}
