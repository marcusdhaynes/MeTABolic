import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
test('studio images are available through the HTTP server and desktop protocol',{timeout:15000},async()=>{
 const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});
 try{
  const [line]=await once(child.stdout,'data');
  const match=String(line).match(/MeTABolic ready on (\d+)/);
  assert.ok(match,String(line));
  const desktop=readFileSync(new URL('../native/desktop/main.cjs',import.meta.url),'utf8');
  assert.ok(desktop.includes("'.jpg':'image/jpeg'"));
  for(const file of ['media/strength.jpg','media/bodyweight.jpg','media/cardio.jpg','media/lower-body.jpg','brand-dark.svg']){
   const r=await fetch('http://127.0.0.1:'+match[1]+'/'+file);
   assert.equal(r.status,200,file);
   assert.equal(r.headers.get('content-type'),file.endsWith('.jpg')?'image/jpeg':'image/svg+xml');
   const bytes=new Uint8Array(await r.arrayBuffer());assert.ok(bytes.length>100,file);
   if(file.endsWith('.jpg'))assert.deepEqual(Array.from(bytes.slice(0,3)),[255,216,255],file);
  }
  const missing=await fetch('http://127.0.0.1:'+match[1]+'/media/nonexistent.jpg');assert.equal(missing.status,404);await missing.text();
 }finally{if(child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited}}
});
