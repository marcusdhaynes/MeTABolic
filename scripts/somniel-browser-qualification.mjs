import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {VERSION as EXPECTED_PANEL_VERSION} from '../public/somniel-panel.mjs';
// Test supported exact live entry routes and the installed WebView entry using
// real MeTABolic UI + PKCE code, an isolated provider fixture and no credentials.
export async function verifySomnielBrowser(browser,base,ok=console.log){
 for(const [origin,path,provider,native,wide=false] of [
  ['https://metabolic.somniel.com','/','google',false],
  ['https://metabolic.somniel.com','/','custom:telegram',false],
  ['https://www.somniel.com','/metabolic/','google',false],
  ['https://www.somniel.com','/metabolic/','custom:telegram',false],
  ['https://localhost','/__somniel_sur_native__/fixture/index.html','google',true],
  ['https://localhost','/__somniel_sur_native__/fixture/index.html','custom:telegram',true],
  ['https://localhost','/__somniel_sur_native__/fixture/index.html','google',true,true],
  ['https://localhost','/__somniel_sur_native__/fixture/index.html','custom:telegram',true,true]
 ]){
  const context=await browser.newContext({viewport:wide?{width:1200,height:800}:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
  try{
   const page=await context.newPage(),entry=origin+path;let initiated=null;const errors=[],paths=[],panelOutbound=[];let observingPanel=false;
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
   const prefix=path.endsWith('index.html')?path.slice(0,-10):path;
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(req.isNavigationRequest())paths.push(u.origin+u.pathname);
    if(u.origin===origin&&u.pathname.startsWith(prefix)){
     const relative=u.pathname.slice(prefix.length);const response=await fetch(base+'/'+(relative==='index.html'?'':relative));
     const body=Buffer.from(await response.arrayBuffer());
     return route.fulfill({status:response.status,contentType:response.headers.get('content-type')||'application/octet-stream',body});
    }
    if(u.origin==='https://tbrqqjrzknhdnwcpkqro.supabase.co'&&u.pathname==='/auth/v1/authorize'){
     initiated={provider:u.searchParams.get('provider'),challenge:u.searchParams.get('code_challenge')};
     assert.equal(u.searchParams.get('code_challenge_method'),'s256');
     const callback=new URL(u.searchParams.get('redirect_to'));assert.equal(callback.origin,origin);assert.equal(callback.pathname,path);assert.match(callback.searchParams.get('metabolic_oauth'),/^[A-Za-z0-9_-]{32}$/);
     callback.searchParams.set('code','fixture-code');
     // A new document navigation guarantees the callback itself is routed
     // through this fixture; Playwright interception need not run again for
     // an HTTP redirect chain.
     const literal=JSON.stringify(callback.href).replaceAll('<','\\u003c');
     return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><meta charset=utf-8><title>Isolated identity fixture</title><script>location.replace('+literal+')</script>'});
    }
    if(native&&observingPanel)panelOutbound.push(u.origin+u.pathname);
    return route.abort(); // No actual provider account, network or external service.
   });
   await page.addInitScript(({native})=>{
    const realFetch=window.fetch.bind(window),project='https://tbrqqjrzknhdnwcpkqro.supabase.co';
    const trace={exchange:0,refresh:0,verifier:null,bridge:[]};window.__authEntryTrace=trace;
    if(native){
     // Native tests simulate only the host bridge at the same trusted URL;
     // browser UI and PKCE helper are the genuine installed-source modules.
     window.SurOAuthMessage={postMessage(message){
      const req=JSON.parse(message);trace.bridge.push(req);
      if(req.action==='start')setTimeout(()=>this.onmessage?.({data:JSON.stringify({kind:'callback',nonce:req.nonce,code:'fixture-code'})}),10)
     }};
    }
    window.fetch=async(input,init={})=>{
     const u=new URL(typeof input==='string'?input:input.url,location.href);
     if(u.pathname.endsWith('/provider-availability.json'))return new Response(JSON.stringify({schemaVersion:1,disabled:[],enabledCustom:['custom:telegram']}),{status:200});
     if(u.origin!==project)return realFetch(input,init);
     const body=init.body&&JSON.parse(init.body);let data;
     if(u.pathname==='/auth/v1/settings')data={external:{google:true}};
     else if(u.pathname==='/auth/v1/token'&&u.searchParams.get('grant_type')==='pkce'){
      if(body?.auth_code!=='fixture-code'||!/^[A-Za-z0-9_-]{43}$/.test(body.code_verifier))return new Response('{}',{status:400});
      trace.exchange++;trace.verifier=body.code_verifier;data={access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600};
     }else if(u.pathname==='/auth/v1/token'&&u.searchParams.get('grant_type')==='refresh_token'){trace.refresh++;data={access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600}}
     else if(u.pathname==='/auth/v1/user')data={id:'fixture-user',is_anonymous:false,email:'fixture@example.invalid'};
     else if(u.pathname==='/rest/v1/rpc/metabolic_read')data={revision:0,journal:null};
     else if(u.pathname==='/rest/v1/rpc/metabolic_write')data={saved:true,revision:1};
     else return new Response('{}',{status:400});
     return new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
    };
   },{native});
   await page.goto(entry);await page.locator('html[data-app-ready=true]').waitFor({state:'attached'});
   observingPanel=true;
   await page.getByRole('button',{name:'Open profile and preferences'}).click();
   const selector=provider==='google'?'#oauth-google':'#oauth-telegram';
   await page.waitForFunction(s=>document.querySelector(s)&&!document.querySelector(s).disabled,selector);
   // The signed fallback must be the contemporary canonical visual panel,
   // not merely old working provider icons. Native owner approval is not
   // implemented by the external-browser identity bridge.
   const panel=page.locator('.somniel-mount[data-somniel-panel-version="'+EXPECTED_PANEL_VERSION+'"]');
   await panel.waitFor({state:'visible'});
   for(const id of ['#authForm','.auth-tabs','.social-divider'])assert.equal(await panel.locator(id).isVisible(),false,id+' legacy login UI is visible');
   assert.equal(await panel.locator('#keepSignedIn').isVisible(),true);
   assert.match(await panel.locator('label:has(#keepSignedIn)').innerText(),/Stay Logged In/);
   assert.equal(await panel.locator('#oauth-google').isEnabled(),true);
   assert.equal(await panel.locator('#oauth-telegram').isEnabled(),true);
   const {createHash:hashGlyph}=await import('node:crypto');
   for(const [id,label,expected] of [['google','Google','7896fc38c9b93e659290ee9adbda82d0e688fb6fd65fbc0df4f75ed046f6e164'],['telegram','Telegram','45a97add60b47b386027937de5dbb5e12c3aa5ca83ea5696a4cd15c605dec99a']]){
    const b=panel.locator('#oauth-'+id);assert.equal(await b.getAttribute('aria-label'),'Continue with '+label);
    const glyph=await b.evaluate(el=>[...el.querySelectorAll('svg path,svg circle')].map(child=>[child.tagName.toLowerCase(),...['fill','d','cx','cy','r'].map(a=>child.getAttribute(a))]));
    assert.equal(hashGlyph('sha256').update(JSON.stringify(glyph)).digest('hex'),expected,'provider icon identity '+id);
   }

   assert.equal(await panel.locator('#connectShellagram').isEnabled(),false);
   assert.equal(await panel.locator('#connectShellagram').isChecked(),false);
   assert.equal(await panel.locator('#nativeShellagramAvailability').isVisible(),true);
   assert.equal(await panel.locator('#nativeShellagramAvailability').innerText(),'Available through Somniel Login on the website.');
   if(native){
    for(const control of ['#oauth-google','#oauth-telegram']){
     const target=panel.locator(control);await target.scrollIntoViewIfNeeded();
     assert.ok(await target.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);const style=getComputedStyle(el);return r.width>0&&r.height>0&&style.visibility==='visible'&&Number(style.opacity)>0.5&&!!hit&&el.contains(hit)}),'native provider visibly hit-testable '+control);
    }
   }

   if(native){
    const remember=panel.locator('#keepSignedIn');await remember.check();
    assert.equal(await page.evaluate(()=>localStorage.getItem('metabolic.somniel.keepSignedIn.v1')),'1');
    if(process.env.SOMNIEL_PANEL_SCREENSHOT)await page.screenshot({path:process.env.SOMNIEL_PANEL_SCREENSHOT+'-'+provider.replace(':','-')+'.png'});
   }
   // Current native panel is signed local presentation only. Unexpected
   // browser requests are denied and fail the test, not silently ignored.
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   if(native)assert.deepEqual(panelOutbound,[],'native panel attempted unexpected external resource');
   observingPanel=false;
   await page.locator(selector).click();
   try{await page.waitForFunction(()=>window.metabolicVerifiedId==='fixture-user',{},{timeout:20000})}
   catch(e){console.error('Synthetic entry failure',JSON.stringify({origin,path,provider,native,initiated:!!initiated,paths,errors,view:await page.evaluate(()=>({location:location.origin+location.pathname,queryKeys:[...new URLSearchParams(location.search).keys()],sync:document.documentElement.dataset.syncStatus,accountStatus:document.querySelector('.account-status')?.textContent,recovery:document.querySelector('#auth-recovery p')?.textContent,providerStatus:document.querySelector('.somniel-mount [role=status]')?.textContent,bridge:window.__authEntryTrace?.bridge?.length,exchange:window.__authEntryTrace?.exchange,refresh:window.__authEntryTrace?.refresh,pending:!!localStorage.getItem('metabolic.oauth.verifier.v2')}))}));throw e}
   const trace=await page.evaluate(()=>window.__authEntryTrace);
   assert.equal(trace.exchange,1);assert.equal(trace.refresh,0);
   const {createHash}=await import('node:crypto');const challenge=createHash('sha256').update(trace.verifier).digest('base64url');
   if(native){const start=trace.bridge.find(r=>r.action==='start');assert.equal(start.provider,provider);assert.equal(start.challenge,challenge);assert.equal(Object.hasOwn(start,'verifier'),false)}
   else{assert.equal(initiated.provider,provider);assert.equal(initiated.challenge,challenge);assert.equal(new URL(page.url()).search,'')}
   assert.equal(await page.evaluate(()=>localStorage.getItem('metabolic.somniel.v1')),'fixture-refresh');
   ok('Chromium '+(native?'synthetic native bridge '+(wide?'wide':'mobile'):origin+path)+' '+provider+' verified identity and single PKCE exchange');
  }finally{await context.close()}
 }
}


if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 const port=18891,base='http://127.0.0.1:'+port;
 const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port)},stdio:'inherit'});
 let browser;
 try{
  for(let i=0;i<80;i++){try{const r=await fetch(base);if(r.ok)break}catch{}if(i===79)throw Error('server not started');await new Promise(r=>setTimeout(r,150))}
  browser=await chromium.launch();await verifySomnielBrowser(browser,base,name=>console.log('PASS '+name));
 }finally{await browser?.close();server.kill()}
}
