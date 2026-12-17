import assert from 'node:assert/strict';import {chromium} from 'playwright';import {spawn} from 'node:child_process';import {mkdir} from 'node:fs/promises';import {createHash} from 'node:crypto';
const base='http://127.0.0.1:18906',server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'18906'},stdio:'inherit'});let b;
try{for(let i=0;i<80;i++){try{if((await fetch(base)).ok)break}catch{}if(i===79)throw Error('Server unavailable');await new Promise(r=>setTimeout(r,150))}
b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});const renderErrors=[];p.on('pageerror',e=>renderErrors.push(e.stack||e.message));p.on('console',m=>{if(m.type()==='error'&&/shader|webglprogram|validate_status/i.test(m.text()))renderErrors.push(m.text())});await p.goto(base+'/#today');const map=p.locator('#fitness-map');await p.waitForFunction(()=>['ready','unavailable'].includes(document.querySelector('#fitness-map')?.dataset.meshStatus),{},{timeout:90000});assert.equal(await map.getAttribute('data-mesh-status'),'ready',await map.getAttribute('data-mesh-error')||'Detailed anatomy must load');const canvas=map.locator('canvas');assert.equal(await canvas.getAttribute('data-model'),'androgynous');assert.equal(await canvas.getAttribute('data-figures'),'1');assert.equal(await canvas.getAttribute('data-active-profile'),'original');assert.equal(await canvas.getAttribute('data-primary-profile'),'original');assert.equal(await canvas.getAttribute('data-secondary-profile'),'female');assert.equal(await canvas.getAttribute('data-outline-quality'),'supersampled-coverage');assert.ok(Number(await canvas.getAttribute('data-outline-scale'))>1);assert.ok(Number(await canvas.getAttribute('data-muscle-keys'))>=20);assert.equal(await canvas.getAttribute('data-outline'),'muscle-part-id');assert.ok(Number(await canvas.getAttribute('data-outline-regions'))>=20);assert.equal(await map.locator('canvas').count(),1);assert.equal(await p.locator('.fit-rotation-controls').count(),0);assert.equal(await p.locator('.fit-split').count(),1);assert.equal(await p.locator('[data-fit=model-toggle]').count(),0);await p.locator('[data-fit=layout-toggle]').click();assert.equal(await p.locator('.fit-split').count(),0);await canvas.scrollIntoViewIfNeeded();const r=await canvas.boundingBox(),before=await canvas.getAttribute('data-rotation');await p.mouse.move(r.x+r.width*.25,r.y+r.height*.35);await p.mouse.down();await p.mouse.move(r.x+r.width*.25+45,r.y+r.height*.35,{steps:8});await p.mouse.up();await p.waitForFunction(v=>document.querySelector('.anatomy-mesh-canvas')?.dataset.rotation!==v,before);const toggle=p.locator('[data-fit=layout-toggle]'),angle=await canvas.getAttribute('data-rotation');assert.ok(Math.abs(Number(angle)+31)<=2,'Rightward drag must now rotate in the negative direction: '+angle);await canvas.evaluate(el=>window.__originalCanvas=el);
 // Pick a real muscle with the raycaster and verify shared selection survives both switches.
 await canvas.scrollIntoViewIfNeeded();const bounds=await canvas.boundingBox();
 for(const [x,y] of [[.54,.23],[.54,.29],[.53,.38],[.55,.45],[.55,.60],[.45,.64],[.46,.76]]){if(JSON.parse(await canvas.getAttribute('data-selected-muscles')).length)break;await p.mouse.click(bounds.x+bounds.width*x,bounds.y+bounds.height*y)}
 const selections=await canvas.getAttribute('data-selected-muscles');assert.ok(JSON.parse(selections).length,'A real muscle must be selected');
 const count=await p.locator('#fit-count').textContent();await toggle.click();assert.equal(await p.locator('.fit-split').count(),1);assert.equal(await canvas.getAttribute('data-active-profile'),'original');assert.equal(await canvas.getAttribute('data-selected-muscles'),selections);assert.equal(await canvas.getAttribute('data-rotation'),angle);assert.equal(await p.locator('#fit-count').textContent(),count);assert.ok(await canvas.evaluate(el=>el===window.__originalCanvas),'No canvas rebuild');
 await toggle.click();assert.equal(await p.locator('.fit-split').count(),0);assert.equal(await canvas.getAttribute('data-active-profile'),'original');assert.equal(await canvas.getAttribute('data-selected-muscles'),selections);assert.equal(await canvas.getAttribute('data-rotation'),angle);await mkdir('artifacts/aurora/anatomy',{recursive:true});// Preserve the original approved render comparison by compositing the now
 // transparent canvas against the exact historical backdrop for this check only.
 const themedShot=await map.screenshot({path:'artifacts/aurora/anatomy/rotated.png'});
 assert.ok((await map.evaluate(el=>getComputedStyle(el).backgroundImage)).includes('gradient'),'Theme backdrop must be visible');
 const originalBackground=await map.evaluate(el=>{const before=el.getAttribute('style');el.style.setProperty('background','#071327','important');return before});
 const approvedShot=await map.screenshot();
 await map.evaluate((el,before)=>{if(before===null)el.removeAttribute('style');else el.setAttribute('style',before)},originalBackground);
 assert.notEqual(createHash('sha256').update(themedShot).digest('hex'),createHash('sha256').update(approvedShot).digest('hex'),'The real canvas must reveal the themed background');
 // Sample a corner of the actual composite, not merely the container CSS.
 const probe=await b.newPage();const corners=await probe.evaluate(async shots=>{
  const colors=[];for(const data of shots){const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const p=ctx.getImageData(Math.floor(c.width*.08),Math.floor(c.height*.12),1,1).data;colors.push([...p])}return colors
 },[themedShot.toString('base64'),approvedShot.toString('base64')]);await probe.close();
 assert.ok(corners[0][0]>35&&corners[0][1]>60&&corners[0][2]>95,'Default backdrop must be visibly lighter: '+JSON.stringify(corners));
 assert.ok(corners[1].slice(0,3).every((v,i)=>Math.abs(v-[7,19,39][i])<=3),'Locked comparison backdrop must match the original');
 const oldTheme=await p.evaluate(()=>{const old=document.documentElement.dataset.theme;document.documentElement.dataset.theme='light';return old});
 const lightShot=await map.screenshot();assert.notEqual(createHash('sha256').update(themedShot).digest('hex'),createHash('sha256').update(lightShot).digest('hex'),'Theme changes must update the rendered backdrop');
 await p.evaluate(theme=>{if(theme===undefined)delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=theme},oldTheme);
 // Owner approved this exact 364 × 522 render, archived in release run 49172891530.
 // The PNG digest is identical in both preceding releases. A bounded color-grid
 // comparison permits minor GPU antialias differences, not model/style changes.
 const approvedHash='5c424c27ba4706a5d98ec84fcc8b237fe1f21a55ea4e3d9efffbb582869ebd33';
 const actualHash=createHash('sha256').update(approvedShot).digest('hex');
 if(actualHash!==approvedHash){
  const expected=Buffer.from([
'DRkvBxMnBxMnBxMnBxMnBxMnBxMnLD9aHi5HBxMnBxMnBxMnBxMnBxMnDBkuKTlS',
'BxMnBxMnBxMnBxMnBxMnBxMnEyE3XnyiaImzBxMnBxMnBxMnBxMnBxMnCBQpCxgu',
'BxMnBxMnBxMnBxMnBxMnBxMnCBUpRl9+XnyjCBQoBxMnBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnBxMnChcsR2iRMklnBxMnBxMnBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnK0ZrSYmnUbSuWqSvOniMEB83BxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnR2ybO6ePM8yVOciYO8abIDZTBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnTXWmR5WZMaOFTaSjPKSUIThYBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnCBQpSW2YPWeKQm+dVX2wTnqpLUZnBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnFypES2+dJD1ePmOWUnenSnCeS3GfBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnGSxHRWmVIDdXRm6kUnmqNlV+U32uBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnFSU8QWCCP2CMQ2aTSm+dOFZ8S2uPCxgtBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnFyhAPlp9TnKeYYGpWnebS2qPK0BdMktrBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnITNNVnSaQWONWoKzZou1P2GOHzJNVnOYDBktBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnDBkuJDdQOl2KUXqtTXWmQGSVCRYqJzpUCRUpBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnBxMnMlB6R2yaRW2hOlyJBxMnBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnBxMnME1zOVmDQ2ueLUhsBxMnBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnBxMnRmOHQFt9V3ynGyxFBxMnBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnCBUpU3ytNUxpY4u3ECA3BxMnBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnChcrSHCiKUJgUnimECA3BxMnBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnBxMnQmWOFCQ6S26XChcsBxMnBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnBxMnOFNxDBouPVd2BxMnBxMnBxMnBxMnBxMnBxMnBxMn',
'BxMnBxMnBxMnBxMnBxMnBxMnPlVzNUtpU26RHi9IBxMnBxMnBxMnBxMnBxMnBxMn',
'Dxw1ChctChctChctChctChctFiU9Kz9bFiU7JDZRDhwyChcsChcsChcsChcsDRsz'
].join(''),'base64');
  const comparator=await b.newPage();
  const result=await comparator.evaluate(async encoded=>{
   const img=new Image();img.src='data:image/png;base64,'+encoded;await img.decode();
   const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
   const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
   const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data,rgb=[];
   // Match box sampling of the archived reference rather than a browser-
   // dependent resampling kernel. Use rounded bin boundaries.
   for(let y=0;y<23;y++)for(let x=0;x<16;x++){
    const x0=Math.round(x*canvas.width/16),x1=Math.round((x+1)*canvas.width/16),y0=Math.round(y*canvas.height/23),y1=Math.round((y+1)*canvas.height/23);
    let r=0,g=0,b=0;for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){const k=4*(j*canvas.width+i);r+=rgba[k];g+=rgba[k+1];b+=rgba[k+2]}
    const n=(x1-x0)*(y1-y0);rgb.push(Math.round(r/n),Math.round(g/n),Math.round(b/n));
   }
   return {width:img.naturalWidth,height:img.naturalHeight,rgb};
  },approvedShot.toString('base64'));await comparator.close();
  assert.equal(result.width,364,'Approved anatomy viewport width');assert.equal(result.height,522,'Approved anatomy viewport height');
  assert.equal(result.rgb.length,expected.length);
  let sum=0,subject=0,subjectCount=0,large=0;
  for(let i=0;i<expected.length;i++){const delta=Math.abs(result.rgb[i]-expected[i]);sum+=delta;if(delta>25)large++;if(expected[i]>65){subject+=delta;subjectCount++}}
  assert.ok(sum/expected.length<=4&&subject/subjectCount<=9&&large/expected.length<=.035,'Approved anatomy appearance deviated: '+JSON.stringify({mean:sum/expected.length,subject:subject/subjectCount,large:large/expected.length,actualHash}));
 }
 console.log('PASS locked owner-approved anatomy appearance (original silhouette, colors, outlines, camera and highlights)');await p.locator('[data-fit=layout-toggle]').click();assert.ok(await p.locator('.fit-split').count());assert.ok(await p.locator('.fit-split .fit-horizontal-pill').evaluateAll(es=>es.length===2&&es.every(e=>{const r=[...e.querySelectorAll('button')].map(b=>b.getBoundingClientRect());return r.every((b,i)=>!i||b.top>=r[i-1].bottom-1)})));assert.deepEqual(await p.locator('.fit-top-actions > button').evaluateAll(es=>es.map(e=>e.dataset.fit)),['clear','info']);await p.locator('.fit-top-actions [data-fit=clear]').click();await p.waitForFunction(()=>document.querySelector('.anatomy-mesh-canvas')?.dataset.rotation==='0');await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('metabolic-v1')||'{}'),date=new Date();const day=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');const exercise={id:'anatomy-face-fixture',name:'Fixture Row',equipment:'cable',category:'strength',level:'beginner',primaryMuscles:['middle back'],secondaryMuscles:['biceps']};d.exercisePool=[...(d.exercisePool||[]),exercise];d.boardSlots=[...(d.boardSlots||[]),{id:'anatomy-face-slot',kind:'workout',date:day,label:'Anatomy Face',plannedExercises:[{name:exercise.name,exerciseId:exercise.id,exercise,minutes:5,intensity:'moderate',sets:1,reps:10}]}];localStorage.setItem('metabolic-v1',JSON.stringify(d))});await p.reload();const face=p.locator('.workout-face-anatomy[data-face-state=ready] img[data-anatomy-profile=original]');await face.waitFor({timeout:60000});assert.ok(await face.evaluate(async im=>{await im.decode();return im.naturalWidth>0&&im.naturalHeight>0&&im.src.startsWith('data:image/png')}),'Face card must use the approved mesh render');assert.deepEqual(renderErrors,[],'No rendering or runtime errors');console.log('PASS single figure, instant compact/expanded switching, shared selections, antialiased outlines, drag rotation and unified reset');
}finally{await b?.close();server.kill()}
