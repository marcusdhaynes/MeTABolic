import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../public/',import.meta.url),upstream='https://raw.githubusercontent.com/slfresh/fitmitwith-anatomy-atlas/4120ee68b6604b8f2f69105d6de6166fad4734c4/';
async function download(path){let last;for(let i=0;i<3;i++){try{const r=await fetch(upstream+path,{signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('HTTP '+r.status+' '+path);return Buffer.from(await r.arrayBuffer())}catch(e){last=e}}throw last}
function verify(b){if(b.length<100000||b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)throw Error('Invalid GLB');const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));if((j.meshes?.length||0)<100)throw Error('Expected detailed named anatomy');return j}
// Exact published SHA-256 and mesh counts from the pinned atlas metadata.
const expected={male:{bytes:2545068,meshes:221,sha256:'d80bebc4045069b660ca8e7afe599d76d15ccc7d96410b3727c600ef01d24e54'},female:{bytes:2590800,meshes:223,sha256:'cf5350b62fdb42702b9227a4e8ec4fc1a7bffffef2601cc1c7cc57a72b3bfc99'}};
for(const sex of ['male','female']){const b=await download('models/full-body-'+sex+'-mobile.glb');const j=verify(b),e=expected[sex];if(b.length!==e.bytes||j.meshes.length!==e.meshes||createHash('sha256').update(b).digest('hex')!==e.sha256)throw Error('Pinned anatomy asset integrity mismatch: '+sex);await writeFile(new URL('anatomy-'+sex+'.glb',root),b);console.log(sex+' anatomy: '+j.meshes.length+' meshes, '+b.length+' bytes')}
const credits=await download('ATTRIBUTION.txt'),license=await download('LICENSE'),upstreamLicense=await download('upstream/Z-Anatomy-LICENSE.txt');await writeFile(new URL('anatomy-licenses.txt',root),Buffer.concat([credits,Buffer.from('\nMeTABolic adaptation: blue X-ray shading and paired mesh midpoint. CC BY-SA 4.0. https://creativecommons.org/licenses/by-sa/4.0/\n'),license,Buffer.from('\n\nUpstream license:\n'),upstreamLicense]));
await build({entryPoints:['scripts/anatomy-engine.mjs'],bundle:true,format:'esm',outfile:'public/anatomy-engine.mjs',minify:true,legalComments:'inline',target:'es2022'});
