// One motion engine for browser, PWA, Electron and Capacitor WebViews.
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const pages=['today','food','move','progress','settings'];
const main=()=>document.querySelector('#main');
let current='', running=[], observer;
function play(el,frames,options){if(!el?.animate||reduced())return;const a=el.animate(frames,options);running.push(a);a.onfinish=a.oncancel=()=>{running=running.filter(x=>x!==a)};return a}
const ease='cubic-bezier(.22,1,.36,1)';
const keyOf=el=>el.getAttribute('data-motion-key')||el.id||el.className;
function measurements(){const m=new Map();for(const el of main()?.querySelectorAll('.horizon-balance,.horizon-message,.horizon-calendar,.horizon-section,.water-strip,.metric,.diary-card,.coverage-card')||[]){const k=keyOf(el);m.set(k,el.getBoundingClientRect())}return m}
export function motionBefore(nextPage=current){for(const a of [...running])a.cancel();return {page:current,rects:nextPage===current?measurements():new Map(),ring:main()?.querySelector('.ring')?.style.getPropertyValue('--ring'),water:main()?.querySelector('.water-strip b')?.textContent}}
export function motionAfter(prior,page){const root=main();if(!root)return;const changed=prior.page!==page;current=page;observer?.disconnect();
 if(!reduced()&&changed&&prior.page){const sign=pages.indexOf(page)>=pages.indexOf(prior.page)?1:-1;play(root,[{opacity:.96,transform:'translate3d('+sign*3+'px,0,0)'},{opacity:1,transform:'none'}],{duration:85,easing:ease});}
 if(!reduced()&&!changed){for(const el of root.querySelectorAll('.horizon-balance,.horizon-message,.horizon-calendar,.horizon-section,.water-strip,.metric,.diary-card,.coverage-card')){const old=prior.rects.get(keyOf(el));if(!old)continue;const r=el.getBoundingClientRect(),dx=old.x-r.x,dy=old.y-r.y;if(Math.abs(dx)+Math.abs(dy)>2)play(el,[{transform:'translate3d('+dx+'px,'+dy+'px,0)'},{transform:'none'}],{duration:95,easing:ease})}}
 const ring=root.querySelector('.ring');if(ring&&!reduced()){const end=ring.style.getPropertyValue('--ring');const start=changed?'0':prior.ring||'0';if(start!==end)play(ring,[{'--ring':start},{'--ring':end}],{duration:180,easing:ease})}
 const water=root.querySelector('.water-strip');if(water){const amount=parseFloat((water.querySelector('b')?.textContent||'0').replace(/[^0-9.]/g,''))||0;const wave=document.createElement('span');wave.className='motion-wave';wave.setAttribute('aria-hidden','true');wave.style.setProperty('--water-top',Math.max(20,88-Math.min(60,amount/2500*60))+'%');water.prepend(wave);if(!reduced()&&prior.water&&prior.water!==water.querySelector('b')?.textContent){for(let i=0;i<6;i++){const bubble=document.createElement('span');bubble.className='motion-bubble';bubble.style.cssText='left:'+(9+i*12)+'%;bottom:7px;width:'+(7+i%3*5)+'px;height:'+(7+i%3*5)+'px;animation-delay:'+i*45+'ms';water.append(bubble);bubble.addEventListener('animationend',()=>bubble.remove(),{once:true})}}}

}
let pressed;
document.addEventListener('pointerdown',e=>{const b=e.target.closest?.('button');if(!b||b.disabled||reduced())return;pressed=b;b.classList.add('motion-pressed')},{passive:true});
function release(){pressed?.classList.remove('motion-pressed');pressed=null}
document.addEventListener('pointerup',release,{passive:true});document.addEventListener('pointercancel',release,{passive:true});
document.addEventListener('click',e=>{const b=e.target.closest?.('button');if(!b||reduced()||b.disabled||!b.isConnected||b.closest('nav,.fitness-discovery,dialog'))return;const r=b.getBoundingClientRect();if(!r.width||!r.height)return;const size=Math.max(r.width,r.height)*2;const wave=document.createElement('span');wave.className='motion-ripple';wave.setAttribute('aria-hidden','true');wave.style.cssText='width:'+size+'px;height:'+size+'px;left:'+((e.detail?e.clientX-r.x:r.width/2)-size/2)+'px;top:'+((e.detail?e.clientY-r.y:r.height/2)-size/2)+'px';if(getComputedStyle(b).position==='static')b.style.position='relative';b.style.overflow='hidden';b.append(wave);wave.addEventListener('animationend',()=>wave.remove(),{once:true})},true);
