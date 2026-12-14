import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
const file='media/workout-picker-approved-18101459.png',approved='18101459a70f11422db323cd63d8c3bb13ca57e791daa0000fd1cd09933e901b';
test('owner-approved workout picker PNG stays byte-for-byte identical',()=>{
 const bytes=readFileSync(new URL('../public/'+file,import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),approved);
 assert.equal(bytes.readUInt32BE(16),1353);assert.equal(bytes.readUInt32BE(20),1162);
 assert.ok(readFileSync(new URL('../public/planner.mjs',import.meta.url),'utf8').includes(file));
 assert.ok(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8').includes(file));
});
