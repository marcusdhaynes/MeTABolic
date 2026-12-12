import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
const root=new URL('../public/',import.meta.url),upstream='https://raw.githubusercontent.com/slfresh/fitmitwith-anatomy-atlas/main/';
async function download(path){let last;for(let i=0;i<3;i++){try{const r=await fetch(upstream+path,{signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('HTTP '+r.status+' '+path);return Buffer.from(await r.arrayBuffer())}catch(e){last=e}}throw last}
function verify(b){if(b.length<100000||b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)throw Error('Invalid GLB');const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));if((j.meshes?.length||0)<100)throw Error('Expected detailed named anatomy');return j}
for(const sex of ['male','female']){const b=await download('models/full-body-'+sex+'-mobile.glb');const j=verify(b);await writeFile(new URL('anatomy-'+sex+'.glb',root),b);console.log(sex+' anatomy: '+j.meshes.length+' meshes, '+b.length+' bytes')}
const credits=await download('ATTRIBUTION.txt'),license=await download('LICENSE');await writeFile(new URL('anatomy-licenses.txt',root),Buffer.concat([credits,Buffer.from('\nMeTABolic adaptation: blue X-ray shading and paired mesh midpoint. CC BY-SA 4.0. https://creativecommons.org/licenses/by-sa/4.0/\n'),license]));
await build({entryPoints:['scripts/anatomy-engine.mjs'],bundle:true,format:'esm',outfile:'public/anatomy-engine.mjs',minify:true,legalComments:'inline',target:'es2022'});
