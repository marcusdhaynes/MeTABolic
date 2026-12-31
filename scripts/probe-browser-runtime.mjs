// Probe the pinned Playwright runtime on the disposable CI runner before
// installing/upgrading system packages. Full qualification remains mandatory.
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
for(const [engine,name] of [[chromium,'Chromium'],[firefox,'Firefox'],[webkit,'WebKit']]){
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.setContent('<!doctype html><style>body{margin:0}#probe{width:120px;height:40px}</style><canvas id="c" width="2" height="2"></canvas><div id="probe">Runtime probe</div>');
  const actual=await page.evaluate(()=>{
   const el=document.getElementById('probe'),canvas=document.getElementById('c'),context=canvas.getContext('2d');
   context.fillStyle='#008000';context.fillRect(0,0,2,2);
   const p=context.getImageData(0,0,1,1).data;
   return {width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,pixel:Array.from(p)};
  });
  assert.deepEqual(actual,{width:120,height:40,pixel:[0,128,0,255]},name+' actual page/canvas runtime');
  console.log('PASS '+name+' installed runtime launches and renders');
 }finally{await browser.close()}
}
