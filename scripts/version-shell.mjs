import {readdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
export async function versionShell(dir,sha){
 if(!/^[a-f0-9]{12,64}$/i.test(sha))throw Error('Invalid release SHA');
 const entries=await readdir(dir);
 const anatomy=['anatomy-engine.mjs','anatomy-surface.glb','anatomy-vocabulary.json','anatomy-licenses.txt'];
 const present=anatomy.filter(n=>entries.includes(n));
 if(present.length&&present.length!==anatomy.length)throw Error('Incomplete original anatomy bundle: '+present.join(', '));
 const names=entries.filter(x=>/\.(mjs|css)$/.test(x)&&!/-release-[a-f0-9]{16}\./.test(x)).sort();
 const hash=createHash('sha256');
 const originals=new Map();
 for(const n of [...names,'index.html','sw.js']){const s=await readFile(join(dir,n),'utf8');originals.set(n,s);hash.update(n+'\0'+s+'\0')}
 // Asset URLs identify actual shell inputs, not an unrelated source commit.
 // Keep the previous source-specific worker cache identity exactly intact:
 // its index embeds the source SHA and must not overwrite an active cache.
 const cacheVersion=hash.copy().update(sha).digest('hex').slice(0,16);
 const version=hash.digest('hex').slice(0,16),map=new Map(names.map(n=>[n,n.replace(/(\.[^.]+)$/,'-release-'+version+'$1')]));
 function rewrite(source){
  // Only quoted asset references, not arbitrary text, are versioned.
  return source.replace(/(["'])(\.\/)?([A-Za-z0-9_-]+\.(?:mjs|css))\1/g,(all,q,prefix,name)=>map.has(name)?q+(prefix||'')+map.get(name)+q:all);
 }
 for(const n of names)await writeFile(join(dir,map.get(n)),rewrite(originals.get(n)));
 // Every reference is rewritten to the -release- copy above; keeping the
 // originals too doubled every script/style in the APK. Remove them.
 for(const n of names)await rm(join(dir,n));
 const index=rewrite(originals.get('index.html')).replaceAll('METABOLIC_RELEASE_SHA',sha);
 const rawWorker=originals.get('sw.js');
 const marker='/* PACKAGED_ANATOMY */ []';
 if(!rawWorker.includes(marker))throw Error('Missing anatomy cache manifest marker');
 const sw=rewrite(rawWorker.replace(marker,JSON.stringify(present.map(n=>'./'+(map.get(n)||n))))).replaceAll('METABOLIC_BUILD_ID',cacheVersion).replaceAll('METABOLIC_RELEASE_SHA',sha);
 if(present.length&&(!sw.includes(map.get('anatomy-engine.mjs'))||!sw.includes('anatomy-surface.glb')))throw Error('Anatomy was not included in release shell');
 if(!index.includes(map.get('app.mjs'))||!index.includes(map.get('style.css'))||!sw.includes(map.get('app.mjs'))||!sw.includes(map.get('style.css')))throw Error('Incomplete release shell versioning');
 if(!index.includes('class="aurora-home"')||index.includes('class="brand-light"'))throw Error('Legacy UI is not a valid release');
 await writeFile(join(dir,'index.html'),index);await writeFile(join(dir,'sw.js'),sw);
 return {version,cacheVersion,assets:Object.fromEntries(map)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(await versionShell(process.argv[2]||'public',process.env.GITHUB_SHA||process.argv[3]||''));
