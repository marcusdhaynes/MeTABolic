import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {VERSION,EMAIL_LOGIN_ENABLED,PROVIDERS} from '../public/somniel-panel.mjs';
// Literal hashes independently obtained from exact public Somniel canonical
// Git blob efc3e31bf4e39e5d5c11d12140351890f352f742 at 39e38f24...
const literals={
 PROVIDERS:'cee2f144674206981426c400218dd9fe635d7850770db0655456daec2824663c',
 TEMPLATE:'48e29571905d668a028dcb9dfcdcbad457bdaa0d3d0a66071540e933fb38e79f',
 CSS:'0a7fcb58c2ffc4314c9f14d17fa86a67a804dec94b57f238143ecf815f861fae',
 ART:'2b442f760130a32d2b1c9f61c9354a1c3ce28484f75fef23349c436c9abdcc81',
 ADAPTIVE_CSS:'fb5d07da3ac31755367211f5199ce316b6695d04cd9f36e7a4df649a6ca695b6',
 ACCOUNT_CSS:'2daad2e3acad2117df66fceff3823997bc16e8056274e4e129159096a7a1a4d3'
};
test('native signed login uses exact current canonical visual source literals',()=>{
 const src=readFileSync(new URL('../public/somniel-panel.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 assert.equal(VERSION,'1.10.1');assert.equal(EMAIL_LOGIN_ENABLED,false);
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
