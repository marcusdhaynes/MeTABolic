// Set the metabolic-preview meta content to disabled to remove the developer control.
// Uses the same app URL and origin: no copied markup, no synthetic mobile CSS.
const enabled=document.querySelector('meta[name=metabolic-preview]')?.content==='enabled';
const params=new URL(location.href).searchParams;
const embedded=params.has('mobile-preview');
const authReturn=['code','metabolic_oauth','error'].some(k=>params.has(k));
const native=!!window.Capacitor?.isNativePlatform?.();
if(enabled&&!embedded&&!native&&window===window.top){
 const mq=matchMedia('(min-width:861px)');
 const button=document.createElement('button');button.className='dev-preview-toggle';button.type='button';button.id='dev-preview-toggle';button.setAttribute('aria-pressed','false');button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/></svg><span>Mobile view</span>';
 document.body.append(button);
 let stage,frame;
 const key='metabolic.dev.mobile-view.v1';
 const read=(store)=>{try{return store().getItem(key)}catch{return null}};
 const write=on=>{for(const store of [()=>sessionStorage,()=>localStorage])try{store().setItem(key,on?'mobile':'desktop')}catch{}};
 const selected=()=>read(()=>sessionStorage)==='mobile'||(read(()=>sessionStorage)===null&&mq.matches&&read(()=>localStorage)==='mobile');
 const update=()=>{document.documentElement.dataset.previewControl=mq.matches||stage?'visible':'hidden'};

 function close(){if(!stage)return;write(false);for(const el of document.querySelectorAll('body>header,body>main'))el.inert=false;try{const hash=frame.contentWindow.location.hash;if(hash)location.hash=hash;else window.dispatchEvent(new HashChangeEvent('hashchange'));}catch{}stage.remove();stage=null;frame=null;delete document.documentElement.dataset.devPreview;button.setAttribute('aria-pressed','false');button.querySelector('span').textContent='Mobile view';window.location.reload()}
 function open(){if(stage)return;const url=new URL(location.href);if(['code','metabolic_oauth','error'].some(k=>url.searchParams.has(k)))return;write(true);url.searchParams.set('mobile-preview','1');stage=document.createElement('div');stage.className='dev-preview-stage';frame=document.createElement('iframe');frame.title='MeTABolic mobile viewport';frame.src=url.href;frame.allow='camera; microphone';stage.append(frame);document.body.append(stage);document.documentElement.dataset.devPreview='open';for(const el of document.querySelectorAll('body>header,body>main'))el.inert=true;button.setAttribute('aria-pressed','true');button.querySelector('span').textContent='Desktop view';update();}
 button.onclick=()=>stage?close():open();
 mq.addEventListener('change',update);update();
 if(authReturn){button.disabled=true;const unlock=()=>{button.disabled=false;if(selected())open()};window.addEventListener('metabolic:auth-settled',unlock,{once:true});setTimeout(()=>{button.disabled=false},20000)}
 else if(selected())open();

}
