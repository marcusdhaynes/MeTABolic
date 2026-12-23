// Disposable-only shared Node -> Rust/Swift signed vectors. No private key persisted.
import crypto from 'node:crypto';import fs from 'node:fs';import {buildManifest,sign} from '../shared/sur.mjs';
const keyId='metabolic-sur-2026-1',base='https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/';
const key=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}),other=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const publicKey=key.publicKey.export({format:'der',type:'spki'}).toString('base64');
const d=buildManifest({appId:'metabolic',files:[{path:'index.html',data:Buffer.from('<p>fixture</p>')},{path:'media/icon.png',data:Buffer.from('fixture')}],version:'1.0.0',buildNumber:1000001,createdAt:'2026-12-23T00:00:00Z',blobBaseUrl:base,health:{timeoutMs:8000,requiredChecks:['booted','first-render']}}).manifest;
const S=m=>sign(m,key.privateKey,keyId),good=S(d);
const ios=buildManifest({appId:'metabolic',files:[{path:'content/catalog.json',kind:'content',data:Buffer.from('{"fixture":true}')}],version:'1.0.0',buildNumber:1000001,createdAt:'2026-12-23T00:00:00Z',blobBaseUrl:'https://marcusdhaynes.github.io/MeTABolic/sur-v2/ios-content/objects/',entrypoint:'content/catalog.json',health:{timeoutMs:8000,requiredChecks:['booted','first-render']}}).manifest;
const vectors={publicKey,good,tamper:{...good,buildNumber:1000002},wrongKey:sign(d,other.privateKey,keyId),legacyKeyId:sign(d,key.privateKey,'somniel-sur-2026-1'),wrongPath:S({...d,blobBaseUrl:base.replace('sur-v2','sur')}),wrongApp:S({...d,appId:'pheme'}),
 badPath:S({...d,files:[d.files[0],{...d.files[1],path:'media/NUL.txt'}]}),collision:S({...d,files:[d.files[0],{...d.files[1],path:'INDEX.HTML'}]}),oversize:S({...d,files:[{...d.files[0],sizeBytes:25*1024*1024+1},d.files[1]],totalSizeBytes:25*1024*1024+1+d.files[1].sizeBytes}),wrongRollout:S({...d,rollout:{percent:0}}),wrongHealth:S({...d,health:{timeoutMs:1,requiredChecks:['booted']}}),
 iosGood:S(ios),iosCodeKind:S({...ios,files:[{...ios.files[0],kind:'interface'}]}),iosJS:S({...ios,entrypoint:'content/catalog.js',files:[{...ios.files[0],path:'content/catalog.js'}]}),iosWrongPath:S({...ios,blobBaseUrl:base}),iosWrongKey:sign(ios,other.privateKey,keyId),iosTamper:{...S(ios),buildNumber:1000002}};
fs.writeFileSync(process.argv[2],JSON.stringify(vectors));
console.log('Disposable P256 vectors generated; no private key persisted');
