import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const loader=new GLTFLoader();let pending;
const file=name=>new URL(name,import.meta.url).href;
function load(){return pending??=Promise.all([loader.loadAsync(file('anatomy-surface.glb')),fetch(file('anatomy-vocabulary.json')).then(r=>{if(!r.ok)throw Error('Muscle vocabulary unavailable');return r.json()})]).catch(e=>{pending=null;throw e})}
const groups={neck:'neck',shoulders:'shoulders',chest:'chest',lower_back:'lower back',abs:'abdominals',arms_front:'biceps',arms_back:'triceps',forearms:'forearms',hands:'forearms',glutes:'glutes',hip_flexors:'abductors',quads:'quadriceps',adductors:'adductors',hamstrings:'hamstrings',calves:'calves',shins:'calves'};
function lookup(v){const byMuscle=new Map(v.muscles.map(m=>[m.id,m]));return Array.from({length:1+2*v.parts.length},(_,id)=>{if(!id)return null;const part=v.parts[(id-1)>>1],m=byMuscle.get(part.muscle);if(!m)return null;let group=groups[m.group];if(m.group==='upper_back')group=/trapez/i.test(m.id)?'traps':/latiss/i.test(m.id)?'lats':'middle back';if(m.group==='glutes'&&/medius|minimus|tensor/i.test(m.id))group='abductors';return group?{muscle:group,side:(id-1)%2?'right':'left'}:null})}
function floats(a){const v=new Float32Array(a.count*3);for(let i=0;i<a.count;i++){v[i*3]=a.getX(i);v[i*3+1]=a.getY(i);v[i*3+2]=a.getZ(i)}return new T.BufferAttribute(v,3)}
export async function createAnatomyView(host,{model,rotation,onSelect,onHover}){
 const [gltf,v]=await load();if(!host.isConnected)return null;gltf.scene.updateMatrixWorld(true);
 let source;gltf.scene.traverse(o=>{if(o.isMesh&&Object.keys(o.geometry.attributes).some(k=>k.toLowerCase()==='_part_id'))source=o});if(!source)throw Error('No muscle-ID surface mesh');
 const geo=source.geometry.clone(),part=Object.entries(geo.attributes).find(([k])=>k.toLowerCase()==='_part_id')[1],tendon=Object.entries(geo.attributes).find(([k])=>k.toLowerCase()==='_tendon')?.[1];
 geo.setAttribute('position',floats(geo.attributes.position));if(geo.attributes.normal)geo.setAttribute('normal',floats(geo.attributes.normal));
 geo.applyMatrix4(source.matrixWorld);geo.computeBoundingBox();const box=geo.boundingBox,size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());if(!(size.y>0))throw Error('Invalid body bounds');
 geo.translate(-center.x,-center.y,-center.z);geo.scale(1/size.y,1/size.y,1/size.y);
 // The published body is a single shared surface. Optional profiles are illustrative proportional variants.
 const pos=geo.attributes.position;for(let i=0;i<pos.count;i++){const y=pos.getY(i),shoulder=Math.max(0,1-Math.abs(y-.28)/.21),hip=Math.max(0,1-Math.abs(y+.02)/.19),shape=model==='male'?.035*shoulder-.02*hip:0;pos.setX(i,pos.getX(i)*(1+shape))}pos.needsUpdate=true;geo.computeVertexNormals();geo.computeBoundingBox();geo.computeBoundingSphere();
 const map=lookup(v),ids=Array.from({length:pos.count},(_,i)=>Math.round(part.getX(i)*(part.normalized?255:1))),keys=ids.map(id=>map[id]?map[id].muscle+'|'+map[id].side:'');if(new Set(keys.filter(Boolean)).size<20)throw Error('Incomplete muscle ID mapping');
 const colors=new T.BufferAttribute(new Float32Array(pos.count*3),3);geo.setAttribute('color',colors);
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.61,metalness:.12,side:T.FrontSide});
 const mesh=new T.Mesh(geo,material),scene=new T.Scene();
 const femaleGeo=geo.clone(),femalePos=femaleGeo.attributes.position;
 // A separate illustrative female variant; the primary position buffer is untouched.
 // Smooth regional proportions keep the same muscle segmentation and topology.
 const bell=(y,center,radius)=>Math.max(0,1-((y-center)/radius)**2)**2;
 for(let i=0;i<femalePos.count;i++){
  const x=femalePos.getX(i),y=femalePos.getY(i),z=femalePos.getZ(i),a=Math.abs(x);
  const shoulder=bell(y,.30,.17),waist=bell(y,.135,.095),hip=bell(y,-.015,.14),thigh=bell(y,-.17,.15),calf=bell(y,-.36,.13);
  const torso=Math.max(0,1-a/.17),arm=Math.max(0,Math.min(1,(a-.075)/.08))*bell(y,.15,.24);
  // Female shoulder girdle, waist, pelvis and upper legs; retain anatomical landmarks.
  const primaryCorrection=model==='male' ? 1+.035*Math.max(0,1-Math.abs(y-.28)/.21)-.02*Math.max(0,1-Math.abs(y+.02)/.19) : 1;
  const nx=x/primaryCorrection*(1-.085*shoulder-.105*waist*torso+.105*hip+.045*thigh-.025*calf-.025*arm);
  const nz=z*(1-.035*shoulder-.065*waist*torso+.055*hip+.025*thigh);
  femalePos.setXYZ(i,nx,y,nz);
 }
 femalePos.needsUpdate=true;femaleGeo.computeVertexNormals();femaleGeo.computeBoundingBox();femaleGeo.computeBoundingSphere();
 // Both figures highlight the corresponding part consistently, without copying color updates twice.
 femaleGeo.setAttribute('color',colors);
 const femaleMesh=new T.Mesh(femaleGeo,material);
 scene.add(mesh,femaleMesh,new T.HemisphereLight(0xd5eaff,0x18263e,2.1));
 for(const [x,y,z,power] of [[-2,3,4,2.5],[3,1,1,1.4],[0,2,-4,2]]){const light=new T.DirectionalLight(0xc3dfff,power);light.position.set(x,y,z);scene.add(light)}
 const renderer=new T.WebGLRenderer({alpha:false,antialias:true,powerPreference:'high-performance'});renderer.setClearColor(0x071327,1);renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));renderer.outputColorSpace=T.SRGBColorSpace;
 const canvas=renderer.domElement;canvas.className='anatomy-mesh-canvas';canvas.setAttribute('aria-label','Two interactive muscle models. Drag horizontally to rotate both.');canvas.dataset.model=model;canvas.dataset.figures='2';canvas.dataset.primaryProfile=model==='male'?'male':'original';canvas.dataset.secondaryProfile='female';canvas.dataset.muscleKeys=String(new Set(keys.filter(Boolean)).size);
 // Draw clean muscle outlines from source part IDs, not wireframe triangles.
 const regionIds=new T.BufferAttribute(Float32Array.from(ids,id=>id+1),1);geo.setAttribute('outlinePart',regionIds);femaleGeo.setAttribute('outlinePart',regionIds);
 const idTarget=new T.WebGLRenderTarget(1,1,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:true,stencilBuffer:false});idTarget.texture.colorSpace=T.NoColorSpace;
 const idMaterial=new T.ShaderMaterial({glslVersion:T.GLSL3,side:T.FrontSide,toneMapped:false,vertexShader:'in float outlinePart; flat out float partId; void main(){partId=outlinePart;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'flat in float partId; out vec4 idColor; void main(){idColor=vec4(mod(partId,256.)/255.,floor(partId/256.)/255.,0.,1.);}'});
 const lineMaterial=new T.ShaderMaterial({depthTest:false,depthWrite:false,transparent:true,toneMapped:false,uniforms:{regions:{value:idTarget.texture},samplePixel:{value:new T.Vector2(1,1)},strokeRadius:{value:new T.Vector2(1,1)},ink:{value:new T.Color('#a4d9f5')}},vertexShader:'varying vec2 uvPoint;void main(){uvPoint=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:
 'uniform sampler2D regions;uniform vec2 samplePixel;uniform vec2 strokeRadius;uniform vec3 ink;varying vec2 uvPoint;'+
 'float region(vec2 p){vec2 v=texture2D(regions,p).rg;return floor(v.r*255.+.5)+256.*floor(v.g*255.+.5);}'+
 'float coverage(vec2 p){float a=region(p);if(a<.5)return 0.;float h=step(.5,abs(a-region(p+vec2(strokeRadius.x,0.))));h=max(h,step(.5,abs(a-region(p-vec2(strokeRadius.x,0.)))));float v=step(.5,abs(a-region(p+vec2(0.,strokeRadius.y))));v=max(v,step(.5,abs(a-region(p-vec2(0.,strokeRadius.y)))));return max(h,v);}'+
 'void main(){float c=0.;for(int i=0;i<2;i++){for(int j=0;j<2;j++){vec2 offset=(vec2(float(i),float(j))-.5)*samplePixel*.5;c+=coverage(uvPoint+offset);}}c*=.25;if(c<.001)discard;gl_FragColor=vec4(ink,c*.70);\n#include <colorspace_fragment>\n}'});

 const lineGeo=new T.PlaneGeometry(2,2),lineScene=new T.Scene(),lineQuad=new T.Mesh(lineGeo,lineMaterial);lineQuad.frustumCulled=false;lineScene.add(lineQuad);const lineCamera=new T.Camera(),bufferSize=new T.Vector2();canvas.dataset.outline='muscle-part-id';canvas.dataset.outlineQuality='supersampled-coverage';canvas.dataset.outlineRegions=String(new Set(ids.filter(id=>id>0)).size);
 function horizontalHull(p){
  const points=Array.from({length:p.count},(_,i)=>[p.getX(i),p.getZ(i)]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  function chain(list){const h=[];for(const p of list){while(h.length>=2&&cross(h.at(-2),h.at(-1),p)<=0)h.pop();h.push(p)}return h}
  return chain(points).slice(0,-1).concat(chain(points.reverse()).slice(0,-1));
 }
 const hulls=[horizontalHull(pos),horizontalHull(femalePos)],gap=.018;
 const maxWidth=h=>{let m=0;for(const a of h)for(const b of h)m=Math.max(m,Math.hypot(a[0]-b[0],a[1]-b[1]));return m};
 const pairWidth=maxWidth(hulls[0])+maxWidth(hulls[1])+gap+.045;
 const projection=(h,x,z)=>{let min=Infinity,max=-Infinity;for(const p of h){const v=p[0]*x+p[1]*z;min=Math.min(min,v);max=Math.max(max,v)}return {min,max}};
 function positionPair(angle){
  const x=Math.cos(angle),z=-Math.sin(angle),a=projection(hulls[0],x,z),b=projection(hulls[1],x,z);
  const width=a.max-a.min+b.max-b.min+gap,left=-width/2-a.min,right=width/2-b.max;
  mesh.position.set(x*left,0,z*left);femaleMesh.position.set(x*right,0,z*right);
  canvas.dataset.modelGap=String(right+b.min-left-a.max);
 }
 const cam=new T.OrthographicCamera(),ray=new T.Raycaster();let angle=rotation*Math.PI/180,frame=0,disposed=false,w=0,h=0,selection={},preview=new Set(),mode='target';
 const base=new T.Color('#557ba7'),neutral=new T.Color('#8196ae'),tendonColor=new T.Color('#b1c7df'),c=new T.Color(),palette={target:'#30cf83',light:'#f5c953',avoid:'#e95772'};
 function draw(){frame=0;if(disposed||!host.isConnected)return;const width=host.clientWidth,height=host.clientHeight;if(!width||!height)return;if(width!==w||height!==h){w=width;h=height;renderer.setSize(w,h,false);renderer.getDrawingBufferSize(bufferSize);const scale=Math.min(2,renderer.capabilities.maxTextureSize/Math.max(bufferSize.x,bufferSize.y));idTarget.setSize(Math.max(1,Math.floor(bufferSize.x*scale)),Math.max(1,Math.floor(bufferSize.y*scale)));lineMaterial.uniforms.samplePixel.value.set(1/bufferSize.x,1/bufferSize.y);lineMaterial.uniforms.strokeRadius.value.set(.45/w,.45/h);canvas.dataset.outlineScale=String(scale)}const aspect=w/h,span=Math.max(1.055,pairWidth/aspect);cam.left=-span*aspect/2;cam.right=span*aspect/2;cam.top=span/2;cam.bottom=-span/2;cam.near=.01;cam.far=10;cam.position.set(Math.sin(angle)*3,0,Math.cos(angle)*3);cam.lookAt(0,0,0);cam.updateProjectionMatrix();cam.updateMatrixWorld(true);positionPair(angle);renderer.setRenderTarget(idTarget);renderer.setClearColor(0x000000,0);scene.overrideMaterial=idMaterial;renderer.render(scene,cam);scene.overrideMaterial=null;renderer.setRenderTarget(null);renderer.setClearColor(0x071327,1);renderer.render(scene,cam);renderer.autoClear=false;renderer.render(lineScene,lineCamera);renderer.autoClear=true;canvas.dataset.rotation=String(Math.round(angle*180/Math.PI)%360)}
 function schedule(){if(!frame&&!disposed)frame=requestAnimationFrame(draw)}
 function appearance(){for(let i=0;i<pos.count;i++){const k=keys[i],state=selection[k]||(preview.has(k)?mode:'');c.copy(k?base:neutral);if(tendon)c.lerp(tendonColor,Math.min(1,Math.max(0,tendon.getX(i)*(tendon.normalized?1:1/255)))*.65);if(state)c.set(palette[state]||'#557ba7');colors.setXYZ(i,c.r,c.g,c.b)}colors.needsUpdate=true;schedule()}
 function pick(e){const r=canvas.getBoundingClientRect();ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),cam);const hit=ray.intersectObjects([mesh,femaleMesh],false)[0];if(!hit?.face)return null;const f=hit.face,local=hit.object.worldToLocal(hit.point.clone()),points=hit.object.geometry.attributes.position;const vertices=[f.a,f.b,f.c].sort((a,b)=>new T.Vector3().fromBufferAttribute(points,a).distanceToSquared(local)-new T.Vector3().fromBufferAttribute(points,b).distanceToSquared(local));return map[ids[vertices[0]]]||null}
 let drag=null,lastHover='';canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:angle,moved:false};canvas.setPointerCapture(e.pointerId)});
 canvas.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.abs(dx)<5)return;if(!drag.moved&&Math.abs(dy)>Math.abs(dx)*1.6){drag=null;return}drag.moved=true;angle=drag.start+dx*.012;schedule()}else if(e.pointerType==='mouse'){const hit=pick(e),key=hit?hit.muscle+'|'+hit.side:'';if(key!==lastHover){lastHover=key;onHover(hit)}}});
 canvas.addEventListener('pointerup',e=>{if(drag?.id===e.pointerId){const hit=!drag.moved&&pick(e);drag=null;if(hit)onSelect(hit)}});canvas.addEventListener('pointercancel',()=>{drag=null});canvas.addEventListener('pointerleave',()=>{lastHover='';onHover(null)});
 host.append(canvas);const observer=new ResizeObserver(schedule);observer.observe(host);appearance();draw();
 return {canvas,setSelection(s,p=[],m='target'){selection=s;preview=new Set(p);mode=m;appearance()},getRotation:()=>angle*180/Math.PI,setRotation(degrees){angle=degrees*Math.PI/180;schedule()},dispose(){disposed=true;observer.disconnect();cancelAnimationFrame(frame);geo.dispose();femaleGeo.dispose();material.dispose();idTarget.dispose();idMaterial.dispose();lineGeo.dispose();lineMaterial.dispose();renderer.dispose();canvas.remove()}}
}
