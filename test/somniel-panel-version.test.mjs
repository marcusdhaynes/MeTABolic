import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {VERSION,EMAIL_LOGIN_ENABLED,PROVIDERS} from '../public/somniel-panel.mjs';
// Literal hashes independently obtained from exact public Somniel canonical
// Git blob efc3e31bf4e39e5d5c11d12140351890f352f742 at 39e38f24...
const lock=JSON.parse(readFileSync(new URL('../docs/somniel-panel.lock.json',import.meta.url),'utf8'));
const literals=lock.literalSha256;
test('native signed login uses exact current canonical visual source literals',()=>{
 const src=readFileSync(new URL('../public/somniel-panel.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 assert.equal(VERSION,lock.version);assert.equal(EMAIL_LOGIN_ENABLED,false);
 for(const [name,expect] of Object.entries(literals)){
  const expression=name==='ACCOUNT_CSS'?/^const ACCOUNT_CSS=`[\s\S]*?^`;/m:new RegExp('^(?:export )?const '+name+'=.*;$','m');
  const match=src.match(expression);assert.ok(match,name);
  assert.equal(createHash('sha256').update(match[0]).digest('hex'),expect,name);
 }
 assert.equal(PROVIDERS.find(p=>p.id==='google').auth,'google');
 assert.equal(PROVIDERS.find(p=>p.id==='telegram').auth,'custom:telegram');
 assert.match(src,/consent.checked=false;consent.disabled=true/);
 assert.doesNotMatch(src,/wireOneQr\(|exchangeAssertion\(|oneQrStartURL\(/);
});
