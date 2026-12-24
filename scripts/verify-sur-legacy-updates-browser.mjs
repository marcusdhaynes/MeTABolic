// Actual Chromium reproduction of the exact old web module and fixed bytes.
// No real API, account, native APK installation or signer. Native boot marker
// and local route match MainActivity; synthetic document contains Settings.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
const prior=execFileSync('git',['show','ec715eeb8db0674f5cb595d43c15011ed2f97e4d:public/updates.mjs'],{encoding:'utf8'});
const fixed=readFileSync('public/updates.mjs','utf8');
const release={tag_name:'v0.1.360',body:'Legacy full',draft:false,prerelease:false,assets:[{name:'MeTABolic-Android.apk',browser_download_url:'https://github.com/marcusdhaynes/MeTABolic/releases/download/v0.1.360/MeTABolic-Android.apk'}]};
const browser=await chromium.launch({headless:true});
async function exercise({source,id,legacy=false,web=false,old=false,stale=false}){
 const context=await browser.newContext({ignoreHTTPSErrors:true});const page=await context.newPage();
 let checks=0,unexpected=0;
 const base=web?'https://fixture.invalid/':legacy?'https://localhost/':'https://localhost/__somniel_sur_native__/'+id+'/';
 const entry=base+'index.html',script=base+'updates.mjs';
 await page.route('**/*',r=>{
  const u=r.request().url();
  if(u===entry)return r.fulfill({contentType:'text/html',body:`<!doctype html><html ${!legacy&&!web?'data-sur-release-id="'+id+'"':''}><head><script>window.Capacitor={isNativePlatform:()=>${!web},Plugins:{HealthConnect:{sentinel:'preserve'}}};</script><script type="module" src="updates.mjs"></script></head><body><header id="app-logo">MeTABolic</header><main id="main">Your account and personal plan${stale?'<section id="somniel-updates">stale</section>':''}</main>${stale?'<div id="somniel-update-ribbon">Update available · v0.1.360</div>':''}</body></html>`});
  if(u===script)return r.fulfill({contentType:'text/javascript',body:source});
  if(u==='https://api.github.com/repos/marcusdhaynes/MeTABolic/releases?per_page=30'){checks++;return r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify([release])})}
  if(new URL(u).origin===new URL(base).origin&&new URL(u).pathname==='/favicon.ico')return r.fulfill({status:404,body:''});
  unexpected++;return r.abort();
 });
 try{
  await page.goto(entry);await page.waitForLoadState('load');
  if(old||legacy){
   await page.locator('#somniel-update-ribbon').waitFor({state:'visible'});
   assert.equal((await page.locator('#somniel-update-ribbon').textContent()).trim(),'Update available · v0.1.360×');
   const style=await page.locator('#somniel-update-ribbon').evaluate(n=>({position:getComputedStyle(n).position,top:getComputedStyle(n).top}));
   assert.deepEqual(style,{position:'fixed',top:'0px'});
   assert.equal(checks,1);assert.equal(await page.locator('#somniel-updates').count(),1);
   console.log(old?'REPRODUCED exact old fixed top v0.1.360 banner':'PASS old native channel retained');
  }else{
   const result=await page.evaluate(async()=>{const m=await import('./updates.mjs');return {manual:await m.checkForUpdate(),health:window.Capacitor.Plugins.HealthConnect.sentinel,sur:m.isSurContainerContext()}});
   assert.equal(result.manual,null);assert.equal(result.health,'preserve');assert.equal(result.sur,!web);assert.equal(checks,0);
   assert.equal(await page.locator('#somniel-update-ribbon').count(),0);assert.equal(await page.locator('#somniel-updates').count(),0);
   assert.equal(await page.locator('#app-logo').isVisible(),true);
   console.log('PASS actual Chromium zero obsolete request/ribbon/settings in',web?'ordinary web':id);
  }
  assert.equal(unexpected,0,'fixture attempted unexpected network');
 }finally{await context.close()}
}
try{
 await exercise({source:prior,id:'metabolic-0123456789abcdef-1000123',old:true});
 await exercise({source:fixed,id:'metabolic-0123456789abcdef-1000123',stale:true});
 await exercise({source:fixed,id:'metabolic-factory-200418'});
 await exercise({source:fixed,id:'metabolic-aaaaaaaaaaaaaaaa-1000100'});
 await exercise({source:fixed,legacy:true});
 await exercise({source:fixed,web:true});
}finally{await browser.close()}
