// Disposable test-only content key: private keys never written to disk or env.
// This branch never publishes the fixture APK or creates a real production key.
import crypto from 'node:crypto';import fs from 'node:fs';import {buildManifest,sign} from '../shared/sur.mjs';
const keyId='metabolic-sur-2026-1',base='https://marcusdhaynes.github.io/MeTABolic/sur-v2/objects/';
const key=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const other=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const publicKey=key.publicKey.export({format:'der',type:'spki'}).toString('base64');
const {manifest}=buildManifest({appId:'metabolic',files:[{path:'index.html',data:Buffer.from('<p>disposable fixture</p>')}],version:'1.0.0',buildNumber:1000001,createdAt:'2026-12-23T00:00:00Z',blobBaseUrl:base,health:{timeoutMs:8000,requiredChecks:['booted','first-render']}});
const good=sign(manifest,key.privateKey,keyId),tamper={...good,buildNumber:1000002};
const tests={good,tamper,wrongKey:sign(manifest,other.privateKey,keyId),legacyKeyId:sign(manifest,key.privateKey,'somniel-sur-2026-1'),wrongPath:sign({...manifest,blobBaseUrl:'https://marcusdhaynes.github.io/MeTABolic/sur/objects/'},key.privateKey,keyId),wrongApp:sign({...manifest,appId:'pheme'},key.privateKey,keyId)};
const env=process.env.GITHUB_ENV;if(!env)throw Error('isolated fixture CI only');
fs.appendFileSync(env,'SUR_CONTENT_PUBLIC_KEY_B64='+publicKey+'\nSUR_CONTENT_FIXTURE_JSON_B64='+Buffer.from(JSON.stringify(tests)).toString('base64')+'\n');
console.log('Generated disposable public pin and signed positive/negative fixture manifests; private keys discarded');
