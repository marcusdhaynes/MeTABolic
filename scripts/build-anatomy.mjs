import {build} from 'esbuild';
import {writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../public/',import.meta.url),upstream='https://raw.githubusercontent.com/heatsy-app/heatsy-body-model/6cf6a0ae7c63bcffca1137ddcec14a31b7254a6d/';
async function download(path,sha,bytes){let last;for(let i=0;i<3;i++){try{const r=await fetch(upstream+path,{signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('HTTP '+r.status+' '+path);const b=Buffer.from(await r.arrayBuffer());if((bytes&&b.length!==bytes)||(sha&&createHash('sha256').update(b).digest('hex')!==sha))throw Error('Integrity mismatch '+path);return b}catch(e){last=e}}throw last}
const b=await download('model/body_superficial.app5m.glb','ce9859de013c2ee9713dbe3158275208b57be1b4ff31957eca87195b991c0ab1',4357304);
if(b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)throw Error('Invalid GLB');
const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));if(!j.meshes?.some(m=>m.primitives.some(p=>p.attributes._PART_ID!==undefined)))throw Error('Missing muscle IDs');
await writeFile(new URL('anatomy-surface.glb',root),b);
const vocab=await download('data/muscles.json','da930e89dd70ac65b2a960df3bf20321898a5171716400a14dc620e6dedc9883',51635);
await writeFile(new URL('anatomy-vocabulary.json',root),vocab);
const notice=await download('NOTICE.md'),license=await download('LICENSE','28a9529c7d0bb4dc51f4bf5c116a3d16ef247a052f7591466768ddf563fd1cf5',20138);
await writeFile(new URL('anatomy-licenses.txt',root),Buffer.concat([notice,Buffer.from('\nMeTABolic adaptation: opaque blue muscle shading, muscle selection mapping, optional illustrative body proportions. Derived model CC BY-SA 4.0. https://creativecommons.org/licenses/by-sa/4.0/\n'),license]));
// Verify the previously approved renderer with only the authorized background
// changes reversed. Geometry, camera, lighting, outlines and picking remain locked.
const options={entryPoints:['scripts/anatomy-engine.mjs'],bundle:true,format:'esm',outfile:'public/anatomy-engine.mjs',minify:true,legalComments:'inline',target:'es2022'};
const source=await readFile(new URL('anatomy-engine.mjs',import.meta.url),'utf8');
if((source.match(/setClearColor\(0x071327,0\)/g)||[]).length!==2||!source.includes('WebGLRenderer({alpha:true,antialias:true'))throw Error('Expected transparent background configuration');
const original=source.replace('WebGLRenderer({alpha:true,antialias:true','WebGLRenderer({alpha:false,antialias:true').replaceAll('setClearColor(0x071327,0)','setClearColor(0x071327,1)');
const {dirname}=await import('node:path');
const verified=await build({...options,write:false,plugins:[{name:'verify-locked-anatomy',setup(b){b.onLoad({filter:/[\\/]scripts[\\/]anatomy-engine\.mjs$/},args=>({contents:original,loader:'js',resolveDir:dirname(args.path)}))}}]});
const rendererHash=createHash('sha256').update(verified.outputFiles[0].contents).digest('hex');
if(rendererHash!=='fbde1ecff01b15a3eb198fed16ded5e17930a08dd4429b1091b338e386229715')throw Error('Approved anatomy renderer changed outside the authorized background: '+rendererHash);
await build(options);
console.log('Verified locked anatomy renderer with transparent background as the only authorized change');
