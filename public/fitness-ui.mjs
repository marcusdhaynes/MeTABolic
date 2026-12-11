import {CORE_FAMILIES,facetOptions,filterMovement,filterPictogram} from './fitness-facets.mjs';
import {MUSCLES,filterExercises,equipmentNotes,lowDemand,movementTags,EQUIPMENT_TOGGLES,equipmentToggleKey,equipmentName,exerciseMatrix,documentedDifferences,legacyFamilyName,familyName} from './fitness-search.mjs';
import {anatomyMap,anatomySelectionKeys,applyAnatomySelection,projectAnatomySelection,muscleGroup} from './fitness-anatomy.mjs';
import {loadExerciseCatalog} from './catalog.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title=s=>String(s??'Not recorded').replace(/\b\w/g,c=>c.toUpperCase());
const imageBase='https://raw.githubusercontent.com/yuhonas/free-exercise-db/1932bd844ae839ec2d9bcdc95be43f49636ee0d4/exercises/';
const img=e=>{const p=e?.images?.[0];return typeof p==='string'&&/^[\w .()'&+,-]+\/\d+\.jpg$/i.test(p)?'<img loading="lazy" decoding="async" alt="'+esc(e.name)+'" src="'+imageBase+p.split('/').map(encodeURIComponent).join('/')+'">':'<span class="fitness-photo-empty">No source image</span>'};
export function createFitness({useExercise}){
 let mode='target',scope='pairs',sideSelected={},selected={},opts={sort:'name',dir:'asc',q:'',match:'any'},view='table',items=[],loaded=false,pending=null,limit=24,open=new Set(),openDeviations=new Set(),openVariants=new Set(),activeFamily='',tag='',savedOnly=false,mapZoom=false;let saved=[];try{saved=JSON.parse((localStorage.getItem('metabolic-fitness-saved-exercises')??localStorage.getItem('metabolic-fitness-saved'))||'[]');if(!Array.isArray(saved))saved=[]}catch{}
 let movementFilters={};
 const facetFields=[['equipment','Equipment'],['position','Position'],['angle','Angle'],['direction','Direction'],['placement','Placement'],['grip','Grip'],['stance','Stance'],['category','Training Type']].map(([key,label])=>({key,label}));
 const fieldKeys=facetFields.map(f=>f.key).concat('gripWidth');
 const familyGroup=name=>CORE_FAMILIES.find(f=>f.name===name)?.group||'Needs review';
 const root=()=>document.getElementById('fitness-discovery');
 const controls=[],extras=[];
 const values=k=>['primary','secondary','support'].includes(k)?[['','Any'],...MUSCLES.map(m=>[m,title(m)])]:k==='demand'?[['','Any'],['low','Low-demand candidates']]:k==='match'?[['any','Any target'],['all','All targets']]:[['','Any'],...[...new Set(items.map(x=>x[k]).filter(Boolean))].sort().map(v=>[v,title(v)])];
 const options=k=>values(k).map(([v,t])=>'<option value="'+esc(v)+'" '+((opts[k]||'')===v?'selected':'')+'>'+esc(t)+'</option>').join('');
 function selectionHTML(){return MUSCLES.filter(m=>selected[m]).map(m=>'<button type="button" data-fit="remove" data-value="'+m+'" class="fit-chip '+selected[m]+'">'+title(m)+' ×</button>').join('')||'<small>Choose a region on either figure.</small>'}
 const equipmentIcons={"barbell":"iVBORw0KGgoAAAANSUhEUgAAADAAAAAPBAMAAABQAFHMAAAAGFBMVEUBAQErLC5NTlImJymfoKZqamoXGBk7PEBnDV+LAAAACHRSTlMB9/2m/QJb/WE0JrMAAAC+SURBVHjaddCxCoJQFMbxv7dbSyBZ0Fg2tSa+QI8gRHvRG/RCPYBLvUEQtIXVC6QGDUJEEA2h1mDeEOls5/sNh+8ANWNAYSrGBGBkzdtFmPZbEwSnBqXRNggrXAPOL6zCK+60ZZAOgeVYgQtIvy6zc7arYLajBkiAuFu3Faz0tQLhm4aCe9y75JCa71uWpiGa7pODDB7Rr4WnPXMgiZzqN18umG4B2T1ne6FgbB6F1ykXR4ZXwWFfhqQJ/777AZs9L+wNqx/CAAAAAElFTkSuQmCC","dumbbell":"iVBORw0KGgoAAAANSUhEUgAAADAAAAAVBAMAAADyTXAxAAAAGFBMVEUGCAglJyk8PUKpqrBQUVUeICEhIyTDxMosLvinAAAACHRSTlMD+v38/WKY/Zhl2MkAAAFWSURBVHjaPdA/bxNREATw37t7OTih2GcoQpeIPpLBAkpcRqJAKRAgmtR0fKPwDVxRpQgFJZJFmtCAKVK4CH4nFMsJ/kNxB1usdmc0q9nJOZyWZXlwrqmtblmW23M5U5gsWmJzG+uD80zYPJzV/aLFHeXd3r10Kne4s8qq+uqf4mcV1O/O5rlpvL62vn49BkVRsjjdWmRFflaR+dgI3kLY7x+FcHdvxrru7x6j6KzqPXrrH/Hoa0iVmA8+vMRyfvOJTZWKOHqgAssTeGI4gT8xt2quP0oIIIz3+plWIEJjTSDjtFlOYL+Zl8SlwS/Q+Q7dMMEgiYFUQRw2rrBhHFOVsFx9ed7+0UMKMS/S5GktLC4/w+rVecnv7e7joLcbamYvjpus7vSoU2eWGe5U0OBuILyPct9m98dptn3Vxv7m7Jby4nIR6MEmtUSo4NkoY0jb/gcQR/4CqEpyXqBWANkAAAAASUVORK5CYII=","kettlebell":"iVBORw0KGgoAAAANSUhEUgAAACQAAAAwBAMAAACLacUmAAAAGFBMVEU7PUAnKCsHCAmSkZZeXmIhIyQ+QEQhIyUDC6GJAAAACHRSTlP8+QT9+pn9X4QvXH0AAAHdSURBVHjaXZMxb1MxFIW/a7+8PilqaiPKwMLDI0tCxcaSMiAW1CA2xJBIiJ3fw5Kf0PwCsjBVoFSqxFQpUacu2EkFJGkSM+S9JO1dLB+dc+1zjy0OKs/6FHU8AAVsEb61QBwxHIUSql3so2AHYbJooK2eZWzr4DxLWEQQA0AMaE1CYxLksuAchbhAnHfULpr5ELVa9B215+K8k0tbsOqTULMJQFo2H0zy9VW5ZbcUQGUXyfX4jczCXrFtyfTXSOU5cVEyhkiCuDjJa3awhryTq6oiEcL3uvfe37zXLG8Rh3erYSHUT2p2kAD758QX5OqrWZqfFnGcdLl59bgL6YceWBScoj/mAPNunRRw7otplp7SzqFziko37cMcgHll0UDb5fTtYOPmx+x3qmhUujsO23PEeb9rOq12lKZ9ZzQMeWruIp0HqsW9qvDuHksO9TXTu1CqCCAApoiXZL0A42gkhjIODBBFyoQ27Q+IYROaCQBjBBBUM4VQqg20E5WXOguMAaWv/xT3mmXwTxitVFKcQwQvMaWtzTQraXtTO11lI7WdTRQ8pChOSyUeMC9RCI+2w+gwQFuyv9t3P5IMBYIt+qUWszb0kB6f20CVY0AccFLG9vqstN37VHy9M4D/lxuSlKrwA0AAAAAASUVORK5CYII=","cable":"iVBORw0KGgoAAAANSUhEUgAAADAAAAAoBAMAAABKqWRCAAAAGFBMVEUCAgImJymYl5xbW14YGRscHR49PkE+QEK7FacnAAAACHRSTlMB8/z9Vp/9/h8R0K0AAAGOSURBVHjadZKxThtBFEXPPI+BIrA7diLRRDIWZQoiGgokx8FKWpDyAcmf5Q/CByDhniQYKSWsDRUomFnHha047KQYr+VZeV8zo3fn3nfn6YIyryjUiXmJwsBRGvTVd7BK115ngwJDPj/1NbP9CxUHffdnDBpAmQD4WWMOZEkAxAAC4NKdWstaa60df4lcOgc24f2o3/Wvn09ru3AFFVm/TNXDRsNOvVWzkU3d8OBeQBrNLBq98wwdjwZNaXylIuvHN2vxYNLzQDadiJvKZFugNwPbyS117BELV8BjcV8CVFlRAszKgEL9LZNaCxiL/Z6hghl3+Qebpa7yF/6oJm6+xMR9XJ5xaNv+8slWA7u/OqmX6HYO3bLUmx/6t6d2K61l4Dwf/S1vCfBcshK11Q7TY1QMAgPpBomb0ci81DBMKM56KV0Pg+jzp+GfLcx1aT9GIDNhQnlr9kCDFBmXqWMl49bEqxk2KmEYcwyq3fNGFu3qC4CKqkcA9YsF8OEaINJAgoyXN5JAM5dqnRal/gOZbHxrfBgaBAAAAABJRU5ErkJggg==","bands":"iVBORw0KGgoAAAANSUhEUgAAADAAAAAZBAMAAACFj7BKAAAAGFBMVEUpKixRUlgDAwOVlJkYGRoYGRo8PUI+QEQ70Q3YAAAACHRSTlP2/QP9ZZ39/r9enk4AAAE5SURBVHjabY+xTgJBFEXPW3aoSNgx0U6Cg/ZGP0BC7NkQP0A+gS/xF2ysNGYbK4zxByAkxoq4Quw2MbsSY6HCWIwIi9xq5tzcd98TA1AYoo5iwJQiWgMAMQBx+ybBqXORmD9jNg5YyDYGgOfeNg0dVelHFgH47p+pNHVGGDniDJ3yfjwfpd/mhlfZieztLxatvOoIxPDyBbJotxm0Boih8lDtW4DT4uc5ENSmj9uIIT4EYpu5SYEBniZVMcQSYJbuiLGZwQcpp/RYlgRuq9p0nOOT/d4GPuZ5VDU5g1lwcC17w3njXP3NBDxCrTUr0lorQQMUm4BYgEsAmkLnjHaUC6iErUTAr0s3x5vZ9z0i5ewkY7kmRbpS9hFdulopL2qs8G8nF/Pq4Tqu/IJ/Z9U/bl/rmN01EdUwP2jdWkSeTzixAAAAAElFTkSuQmCC","plate":"iVBORw0KGgoAAAANSUhEUgAAAC8AAAAwBAMAAABziT7RAAAAGFBMVEUkJik9PkMDBAWTkphJSU8+QEUeICIfISLJUzqxAAAACHRSTlP6/AP9/f1gn4D/J0cAAALfSURBVHjaVZS/axxHFMc/Mzu3KuIjM/iUBCTiYwNOERk27JVSPLIcCEbFmShVUgjXLoSb/Btq3blIlUpVKgdtMJhATvEJnwMRRnKwIYRIvnF8FidpdifF7srJVO99H+/XfN97IqF+n9+Fma/zWitFbVA3NgGI5/9vUHuACQ5m5iqDanCxAlBsn7yofCIDsPqzulb8+tv+eC55+eaVBoJIgPKZsgNX+dqBu5U3OfaFfeRYc/gck92P56GUQMnKY6eig/H4dY/XO/bU1jkO1FF0/OkHALz/5xeD411NkFCyBOim0bywJSB51ldDAnXLwwhG9IEkoWOMsaqnQfVYNsboOOlKSq4Axg8c+IFQQHoKkbn65CXwPJ6axUtu2vmrhMPjmwci2VdtgCgFoBgC0aH8UCmWhhXiHa3VHKCwD5GirlJ5B2cPak0gT0TVwaLrZD17WAXcPUFalQOobXWJMKFyibBSBwCCu4ppB1vUsbSshQXl2g9SPQlpDcjNWvDi4dwPP1XuqdCbkvYKKz2Gkb+Nvw2jKEsfL4Jg9swhrv+SHf0D5cX2k4VtaL3jJDgIj5pPr0QPEk+WWkeOBUuO+zJLAVmVjUXdg+/A4lCAIgJc4UT47PLp81cc4fARyA3HEILww8n3EzcQVcFuQzqwKC5ShI8OCiIUaHAyR+cEtvpo0PTzALkhl/hUgC3e8OPuTq4KLIJPQMZQwCQMlvGIpW3lKCBGekZBE5iMvjKzayMX4F019CA3FFGWpdw0s8YYsixDcQfZ3fJWAAJ8Q+siW11Zxhiv0TWRaC60dFxNotIqo2WMMWaWqEeHO0lXQtenfofViq5+8ZQFtkAkqD3lEc20j+kcyi6lBL/ul1lr+NBigXVAJKD2Wv3750wxPl81v36W/wfnm/N1/mN83C4baqfSAaGaq4/529W4i7tVm9XJaP0OQjN+ezKqy0D53hFMp2+PTGhG9Ozyt8DMrfmmhn8B2NcaqGl5PpUAAAAASUVORK5CYII=","medicine-ball":"iVBORw0KGgoAAAANSUhEUgAAAC8AAAAwBAMAAABziT7RAAAAGFBMVEVQT1WOjZQEBAQnJygmJyclJiY9PUF8fIJHDnWcAAAACHRSTlP8/QP5n2D8/Q/LUv0AAAHXSURBVHjarZTBbhMxFEWPn0ekESLxlE1h06FZo5qMxNewiOC7kPgTWCM5Gj4gydANbErcVEgFyWMWnqSeKEu8su+xn/2er62u6Nt8A6pc9aNO+o5+tQHir3PbCyqt0BNwQA2XSwE6XQJgcA/j8Xj8e32xe2gNxATe+GWaEEbfL56OgCgA0i7N/gyTprMAAjANBx0m3OyB4htZW8WqB6YwOVDNPSB0wlcGzXSAcHMdzBAUGBCqVvsheId06FLOeLE5y/S4gz9RiKHhepHpMxxVK21FaPRnn+kBfCWVbwjo+dYDxO2M0NBoCg3gampw1EBogI6iS0RbqCEVnwDC31RW5yxo5/qtbGH3l8nHPBcvR8llwJ7SG4RPp5cI/D+wOCUv0C9//Dw1P4o5Hclk4MmHtxlQs+fJCnUSQpNGt6ICgK6B17bvoBWFAtAWp8wattrWDlBIwKIty9IAlBNHDTYgVGDDo6lLRw0V6koZWOaH3lnYdoIc6UwaIggrc2zRZ5g2WfSoXJp1hUDkyxBUUUCg9TJY8h4P6BKjR+u73NPxoX+cwecP4R7f7m8wMvePWUypDld7x3zbx7HS5l+GTFPBa+Q2fTIJdCLTFOl8Nfh9hG5XAury4OR/apGkSPyPvsUAAAAASUVORK5CYII=","ez-bar":"iVBORw0KGgoAAAANSUhEUgAAADAAAAAPBAMAAABQAFHMAAAAGFBMVEUFBQUrKyxTUlaSkpYbGxsSEhE+PkJVVVXVjloeAAAACHRSTlME9fv9nWL9A/Z43G4AAADnSURBVHjadZC9TsJQAIW/e3uvUOPPpZGBhFQfwIQymphYE3Zl8iF4GR6BlQkmXExkcBcXB8MAiRv+FElIai3XCdM28awnJ985B9AVQ06icg0OXDWn65xxmb6sUbQnwuYT/KTVhVT3JqQoUQ/VvmDMTb8UKx9s46SLBqKZs4s5e15+pJia67qvIwgnblwqKwCx1yL9mgdsbAseDYACekZ/wubtDu2LLUYBkCzBBzrzpz++x3Fz6E0zlbxD/X6AbAD2NNt1FX0zW8kHwLnNGkmwA+cyuYjGxIXl9mgoGQShKAxXzgL+e/cXfPk/ly0HU2IAAAAASUVORK5CYII=","trap-bar":"iVBORw0KGgoAAAANSUhEUgAAADAAAAATBAMAAAAkFJMsAAAAGFBMVEUAAAAwMTKZmJxdXWALDAwVFxc+PkF/f3/xwtpyAAAACHRSTlMC7v38U6D4BFldbY0AAADsSURBVHjaVZAxT8MwEIWfGyPEgJKLurE0grFSIqQsDNBujK3C/0TqH2hQ/kDZkBgCEmIBGhdQ5aE0DHeJay/v6T7f+fwU5JBoI6pFVQda4wOSgtrAO0eXQzbT8xmbAct1u2OTmTc2AQ9svoMtAODkuMleXMcfuam0cqMKih14pRwA9LwElqPnoAfr6JMArR8IiNSk6oGODAGtvikBMypdx87sDaCDJ2vt7eNFo3irxF69/35Zux0AwH26do/XPx9u3Srcd/VsMz6MpEgiCTPOvUgWdMdmQmdyQ1riUNINax+opPuf8YE+FZOWrP/JHUAiuvkjAQAAAABJRU5ErkJggg==","landmine":"iVBORw0KGgoAAAANSUhEUgAAAC4AAAAwBAMAAACcS1XvAAAAGFBMVEUAAAEkJihQUVUbHB6eoKMfISM7PEBnZ2et/XeHAAAACHRSTlMA+v2Z/Fz+Bsi5b10AAAEvSURBVHjajdM9TsMwHAXw55ikC6V2I4QYoEwMSKD2BM3AwBAp4SZIHIgzcAQGZlYWpIyBKsIhCm2lNGZpIfnbSPb49PPzh2yAjMFsCtzRFFzKEPchGMlnGdMTpkac5OvDWrxXeevRoiYtUzE/Njwr6lx9JLQfUs4ftVZGT6SeteAw8kw3adlOaf/gW5RFLRbUrydMN2nZUu8vV6Isao/6+GAE3WBDcv/p7EtFSoD0JNXLefYW3KwIH1+HAG5D4pNqGOTA69LKAfTPG483JzBHh/e8A+96F97xTvzPu/Ff78h33pVvvTMHB8Av+TDITS1NDg+IYWln8PfBWGH6FtDGq4aHFtKyRQ9AZMkZ+KlifGH8Y36Vg+HiiOyf7co/+/nedtX5g+3eLOv+0+NF9nk/HYNfJi3MNCQAAAAASUVORK5CYII="};
 let disabledEquipment=new Set();try{const stored=JSON.parse(localStorage.getItem('metabolic-fitness-equipment')||'[]');if(Array.isArray(stored))disabledEquipment=new Set(stored.filter(k=>EQUIPMENT_TOGGLES.some(([id])=>id===k)))}catch{}
 const persistEquipment=()=>{try{localStorage.setItem('metabolic-fitness-equipment',JSON.stringify([...disabledEquipment]))}catch{}};

 // New icons share the original monochrome equipment pictogram treatment.
 const specialIcons={
 bodyweight:'<svg viewBox="0 0 64 32" aria-hidden="true"><g stroke="#27292c" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="52" cy="10" r="5" fill="#a4a5ab"/><path d="M47 13 40 12 24 15 12 19 5 23 4 26 13 26 26 21 42 19 48 17Z" fill="#55575d"/><path d="M44 16 48 22 54 26 59 26" fill="none" stroke-width="6"/><path d="M44 16 48 22 54 26 59 26" stroke="#a3a5ac" stroke-width="3"/><path d="M5 28H60" stroke="#989ba1" stroke-width="2"/></g></svg>',
 others:'<svg viewBox="0 0 64 32" aria-hidden="true"><g stroke="#27292c" stroke-width="3" stroke-linejoin="round"><path d="M10 7Q8 7 7 12L4 22Q4 27 10 28H54Q60 27 60 22L57 12Q56 7 52 7Z" fill="#505258"/><path d="M12 8 10 26M52 8l2 18" stroke="#a1a3aa" stroke-width="5"/><path d="M22 8V5Q22 3 25 3h14q3 0 3 2v3" fill="none" stroke="#27292c" stroke-width="6"/><path d="M22 8V5Q22 3 25 3h14q3 0 3 2v3" fill="none" stroke="#a1a3aa" stroke-width="2.8"/><path d="M17 19h30" stroke="#777980" stroke-width="1.5"/><path d="M27 12h10" stroke="#b0b1b5" stroke-width="2" stroke-linecap="round"/></g></svg>'
 };
 function iconButton(id,label){return '<button type="button" data-fit="equipment-toggle" data-value="'+id+'" aria-label="'+esc(label)+'" aria-pressed="'+!disabledEquipment.has(id)+'" title="'+esc(label)+' · toggle visibility">'+(specialIcons[id]||'<img src="data:image/png;base64,'+equipmentIcons[id]+'" alt="" draggable="false">')+'<span class="sr-only">'+esc(label)+'</span></button>'}
 function refreshEquipment(){root()?.querySelectorAll('[data-fit=equipment-toggle]').forEach(b=>b.setAttribute('aria-pressed',String(!disabledEquipment.has(b.dataset.value))))}
 const symbols={fitness:'<path d="M3 9v6m3-9v12m12-12v12m3-9v6M6 12h12"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',layers:'<path d="m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5m-18 5 9 5 9-5"/>',target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="m12 12 8-8"/>',light:'<path d="M4 20 17 7M8 16C5 6 19 4 21 3c-1 9-5 16-13 13Z"/>',avoid:'<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',book:'<path d="M6 3h12v18l-6-4-6 4Z"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',table:'<path d="M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6m10-6v6M3 10h18"/>',chart:'<path d="M3 20V4m0 16h18M5 14l5-5 4 3 6-8"/>',plus:'<path d="M12 5v14M5 12h14"/>',star:'<path d="m12 3 3 6 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z"/>',reset:'<path d="M4 12a8 8 0 1 0 3-6M4 4v7h7"/>',expand:'<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>',sliders:'<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',body:'<circle cx="12" cy="4" r="2"/><path d="m8 21 2-9-4 2-2-6m12 13-2-9 4 2 2-6M8 9h8M12 7v8"/>'};
 const glyph=k=>'<svg class="fit-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(symbols[k]||symbols.fitness)+'</svg>';
 const filterHTML=([k,t])=>'<label><span>'+glyph(k==='equipment'?'fitness':k==='primary'?'target':k==='secondary'?'layers':'sliders')+esc(t)+'</span><select data-fit-filter="'+k+'" aria-label="'+esc(t)+'">'+options(k)+'</select></label>';
 const sortOptions=[['relevance','Relevance'],['name','Exercise family'],['equipment','Equipment'],['category','Category'],['level','Difficulty'],['variants','Variants'],['primary','Primary muscles'],['secondary','Secondary muscles'],['support','Support muscles']];
 function panel(){return '<section id="fitness-discovery" class="fitness-discovery aurora-glass"><div class="fit-topbar"><div class="fit-title"><span class="fit-title-symbol">'+glyph('fitness')+'</span><div><h2>Fitness</h2><small>Search · Target · Plan · Optimize</small></div></div><form id="exercise" class="fit-searchform">'+glyph('search')+'<input name="q" aria-label="Search exercises" maxlength="150" placeholder="Search exercises, muscles, equipment, or goals…" value="'+esc(opts.q)+'"><button type="submit" aria-label="Search">'+glyph('search')+'</button></form><button type="button" data-fit="library" class="fit-top-icon" aria-label="Saved exercises">'+glyph('book')+'</button><button type="button" data-fit="advanced" class="fit-top-icon" aria-label="Advanced filters">'+glyph('sliders')+'</button></div><div class="fit-nav-tabs"><button type="button" data-fit="search-tab" aria-pressed="'+!savedOnly+'">'+glyph('search')+' Exercise Search</button><button type="button" data-fit="library" aria-pressed="'+savedOnly+'">'+glyph('book')+' My Library</button><button type="button" data-fit="workouts">'+glyph('grid')+' Programs</button><button type="button" data-go="schedule">'+glyph('calendar')+' Plans</button><button type="button" data-go="progress">'+glyph('chart')+' Analytics</button></div><div class="fit-query-panel"><div class="fit-map-panel"><div class="fit-map-rail fit-anatomy-rail"><div class="fit-scope-pill" role="group" aria-label="Muscle selection scope">'+['groups','pairs','singles'].map(k=>'<button type="button" data-fit="scope" data-value="'+k+'" aria-label="'+title(k)+'" aria-pressed="'+(scope===k)+'">'+title(k)+'</button>').join('')+'</div><div class="fit-target-stack" role="group" aria-label="Muscle targeting mode">'+['target','light','avoid'].map(k=>'<span class="fit-target-slot"><button type="button" class="fit-target-orb '+k+'" data-fit="mode" data-value="'+k+'" aria-label="'+title(k)+'" aria-pressed="'+(mode===k)+'">'+glyph(k)+'<span class="fit-target-label" aria-hidden="true">'+title(k)+'</span></button></span>').join('')+'</div></div><div id="fitness-map" class="'+(mapZoom?'zoomed':'')+'">'+anatomyMap(sideSelected)+'</div><div class="fit-map-tools"><button type="button" data-fit="zoom" aria-label="Enlarge muscle map" aria-pressed="'+mapZoom+'">'+glyph('expand')+'</button><button type="button" data-fit="clear" aria-label="Reset muscle map and filters">'+glyph('reset')+'</button></div><div class="fit-anatomy-caption" aria-live="off"><span id="fit-anatomy-preview">Choose a muscle</span><small id="fit-anatomy-note">Pairs · Target</small></div><div class="fit-integrated-results"><span id="fit-count" class="sr-only">Local exercise library</span><div id="exerciseResults" aria-live="polite"></div><small class="sr-only">Free Exercise DB. Muscle selections use documented groups, not left or right involvement.</small></div></div></div></section>'}

 const roles=['primary','secondary','support'];
 const devKey=(g,d)=>JSON.stringify([g.name,d.name]);
 const roleLabel={primary:'Primary',secondary:'Secondary',support:'Support'};
 const roleText=(x,role)=>x.roles[role]===null?'Not recorded':x.roles[role].join(', ')||'None listed';
 const roleCount=(x,role)=>x.roles[role]?.length??'—';
 // The catalog is immutable for the current session. Accordion and detail interactions
 // reuse its filtered index; only changes to search criteria invalidate the index.
 let matrixCache=null, matrixKey='', baseKey='', baseRows=[], renderedOut=null, renderedHeader='', rowCache=new Map(), renderEpoch=0, mapObserver=null;
 let toolbarKey='';
 function currentMatrix(){
  const baseOpts={...opts,muscles:selected,disabledEquipment:[...disabledEquipment],savedIds:savedOnly?saved:null};
  const nextBaseKey=JSON.stringify([loaded,baseOpts]);
  if(baseKey!==nextBaseKey){baseKey=nextBaseKey;baseRows=loaded?filterExercises(items,baseOpts):[]}
  const key=JSON.stringify([baseKey,movementFilters]);
  if(matrixCache===null||matrixKey!==key){matrixKey=key;matrixCache=loaded?exerciseMatrix(filterMovement(baseRows,movementFilters),baseOpts):[];renderEpoch++}
  return matrixCache
 }
 const equipmentArt=id=>specialIcons[id]||'<img src="data:image/png;base64,'+equipmentIcons[id]+'" alt="" draggable="false">';
 const equipmentTypeArt=value=>{
  const key=({'Barbell':'barbell','Dumbbells':'dumbbell','Kettlebells':'kettlebell','Cable':'cable','Resistance Bands':'bands','Weight Plate':'plate','Medicine Ball':'medicine-ball','EZ Curl Bar':'ez-bar','Trap / Hex Bar':'trap-bar','Landmine':'landmine','Bodyweight':'bodyweight'})[value];
  return key?equipmentArt(key):filterPictogram('equipment',value);
 };
 const art=(key,value)=>key==='equipment'?equipmentTypeArt(value):filterPictogram(key,value);
 let menuKey='',menuAnchor=null;
 function toolbarHTML(){
  return '<div class="fit-global-toolbar fit-header-toolbar"><button type="button" class="fit-filter-arrow" data-fit="filter-scroll" data-value="-1" aria-label="Scroll filters left">‹</button><div class="fit-global-filter-scroll" role="region" aria-label="All exercise filters" tabindex="0"><div class="fit-global-filter-line">'+facetFields.map(({key,label})=>'<button type="button" class="fit-facet-trigger" data-fit="facet-menu" data-value="'+key+'" aria-label="'+esc(label)+' filter" aria-haspopup="dialog" aria-expanded="false"><span class="fit-trigger-art"></span><span class="fit-trigger-label">'+esc(label)+'</span><span class="fit-trigger-chevron" aria-hidden="true">⌄</span></button>').join('')+'</div></div><button type="button" class="fit-filter-arrow" data-fit="filter-scroll" data-value="1" aria-label="Scroll filters right">›</button><button type="button" class="fit-global-reset" data-fit="movement-reset" aria-label="Reset exercise filters" title="Reset exercise filters">'+glyph('reset')+'</button></div>';
 }
 function menuOptions(k){
  const current=movementFilters[k]||'',options=facetOptions(baseRows,movementFilters,k);
  if(current&&!options.some(o=>o.value===current))options.push({value:current,count:0});
  return [{value:'',count:null},...options];
 }
 function renderMenu(){
  const r=root(),menu=r?.querySelector('.fit-facet-popover');if(!menu||!menuKey)return;
  const label=facetFields.find(f=>f.key===menuKey)?.label||menuKey;
  const section=(k,name)=>'<div class="fit-menu-section"><div class="fit-menu-caption">'+esc(title(name))+'</div><div class="fit-menu-grid" tabindex="0" aria-label="'+esc(title(name))+' options">'+menuOptions(k).map(({value,count})=>'<button type="button" class="fit-menu-option" data-fit="facet-value" data-value="'+esc(JSON.stringify([k,value]))+'" aria-pressed="'+((movementFilters[k]||'')===value)+'"><span class="fit-menu-art">'+art(k,value)+'</span><span class="fit-menu-label">'+esc(value?title(value):'All')+'</span>'+(count===null?'':'<small>'+count+'</small>')+'<span class="fit-menu-check" aria-hidden="true">'+((movementFilters[k]||'')===value?'✓':'')+'</span></button>').join('')+'</div></div>';
  const equipment='<div class="fit-menu-section"><div class="fit-menu-caption">Available Equipment · Tap to Include or Exclude</div><div class="fit-menu-grid" tabindex="0" aria-label="Available Equipment Options"><button type="button" class="fit-menu-option" data-fit="equipment-all" aria-pressed="'+!disabledEquipment.size+'"><span class="fit-menu-art">'+filterPictogram('equipment','')+'</span><span class="fit-menu-label">All Equipment</span><span class="fit-menu-check">'+(!disabledEquipment.size?'✓':'')+'</span></button>'+EQUIPMENT_TOGGLES.map(([id,label])=>'<button type="button" class="fit-menu-option fit-equipment-option" data-fit="equipment-toggle" data-value="'+id+'" aria-label="'+esc(label)+'" aria-pressed="'+!disabledEquipment.has(id)+'"><span class="fit-menu-art">'+equipmentArt(id)+'</span><span class="fit-menu-label">'+esc(title(label))+'</span><span class="fit-menu-check" aria-hidden="true">'+(!disabledEquipment.has(id)?'✓':'')+'</span></button>').join('')+'</div></div>';
  const before=menu.querySelector('.fit-menu-body')?.scrollTop||0,scrolls=[...menu.querySelectorAll('.fit-menu-grid')].map(g=>g.scrollLeft),active=document.activeElement?.closest?.('.fit-menu-option'),focus=active&&menu.contains(active)?[active.dataset.fit,active.dataset.value]:null;
  menu.setAttribute('aria-label',label+' filter');menu.innerHTML='<div class="fit-menu-heading"><strong>'+esc(label)+'</strong><button type="button" data-fit="facet-close" aria-label="Close filter">×</button></div><div class="fit-menu-body">'+(menuKey==='equipment'?equipment+section('equipment','Specific equipment'):menuKey==='grip'?section('grip','Hand orientation')+section('gripWidth','Hand spacing'):section(menuKey,label))+'</div>';
  menu.querySelector('.fit-menu-body').scrollTop=before;menu.querySelectorAll('.fit-menu-grid').forEach((g,i)=>g.scrollLeft=scrolls[i]||0);
  if(focus){[...menu.querySelectorAll('.fit-menu-option')].find(x=>x.dataset.fit===focus[0]&&x.dataset.value===focus[1])?.focus({preventScroll:true})}
 }
 function positionMenu(){
  if(!menuAnchor?.isConnected)return;
  const menu=root()?.querySelector('.fit-facet-popover');if(!menu)return;
  const rect=menuAnchor.getBoundingClientRect(),columns=Math.max(2,...[...menu.querySelectorAll('.fit-menu-grid')].map(g=>Math.ceil(g.children.length/2))),w=Math.min(660,columns*112+12,window.innerWidth-16),h=Math.min(500,Math.max(100,window.innerHeight-16));
  menu.style.width=w+'px';menu.style.maxHeight=h+'px';
  menu.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-w-8))+'px';
  const measured=Math.min(h,menu.scrollHeight),below=window.innerHeight-rect.bottom-8;
  menu.style.top=Math.max(8,below>=measured||below>=rect.top?Math.min(rect.bottom+3,window.innerHeight-measured-8):rect.top-measured-3)+'px';
 }
 function closeMenu(restore=false){
  const menu=root()?.querySelector('.fit-facet-popover'),anchor=menuAnchor;
  menuKey='';menuAnchor=null;anchor?.setAttribute('aria-expanded','false');
  if(menu){if(typeof menu.hidePopover==='function'&&menu.matches(':popover-open'))menu.hidePopover();menu.hidden=true}
  if(restore)anchor?.focus({preventScroll:true});
 }
 function openMenu(button){
  if(menuKey===button.dataset.value){closeMenu(true);return}
  closeMenu();menuAnchor=button;menuKey=button.dataset.value;
  const menu=root()?.querySelector('.fit-facet-popover');if(!menu)return;
  button.setAttribute('aria-expanded','true');menu.hidden=false;renderMenu();
  if(typeof menu.showPopover==='function')menu.showPopover();
  positionMenu();menu.querySelector('.fit-menu-option[aria-pressed=true],.fit-menu-option')?.focus({preventScroll:true})
 }
 function refreshGlobalToolbar(out){
  const key=JSON.stringify([baseKey,movementFilters,[...disabledEquipment]]);
  if(toolbarKey===key)return;
  toolbarKey=key;
  for(const button of out.querySelectorAll('[data-fit=facet-menu]')){
   const k=button.dataset.value,v=movementFilters[k]||'',width=k==='grip'?movementFilters.gripWidth||'':'';
   const defaultLabel=facetFields.find(f=>f.key===k).label;
   const active=Boolean(v||width||(k==='equipment'&&disabledEquipment.size));
   const caption=[v,width].filter(Boolean).map(title).join(' · ')||(k==='equipment'&&disabledEquipment.size?(12-disabledEquipment.size)+' Enabled':defaultLabel);
   button.querySelector('.fit-trigger-label').textContent=caption;
   const defaultArt={equipment:'Barbell',position:'Standing',angle:'Incline',direction:'Lateral',placement:'Front',grip:'Neutral',stance:'Wide',category:'Strength'};button.querySelector('.fit-trigger-art').innerHTML=art(width&&!v?'gripWidth':k,v||width||defaultArt[k]);
   button.classList.toggle('is-active',active);button.title=defaultLabel+': '+(active?caption:'All');
  }
  const reset=out.querySelector('.fit-global-reset');if(reset)reset.disabled=!Object.keys(movementFilters).length&&!disabledEquipment.size;
  if(menuKey){renderMenu();positionMenu()}
 }
 function observeAnatomy(){
  const el=root()?.querySelector('#fitness-map');mapObserver?.disconnect();
  if(!el||!('IntersectionObserver' in window))return;
  mapObserver=new IntersectionObserver(entries=>{for(const entry of entries)entry.target.classList.toggle('fit-map-offscreen',!entry.isIntersecting)},{rootMargin:'40px'});
  mapObserver.observe(el)
 }
 function result(){
  const r=root(),out=r?.querySelector('#exerciseResults');if(!out)return;
  const priorScroll=out.querySelector('.fit-table-scroll'),oldScroll=priorScroll?.scrollLeft||0,oldTop=priorScroll?.scrollTop||0;
  const previous=document.activeElement?.closest?.('[data-fit]'),focus=previous&&out.contains(previous)?[previous.dataset.fit,previous.dataset.value]:null;
  const sourceGroups=currentMatrix();
  const categoryOrder=[...new Set(CORE_FAMILIES.map(f=>f.group))];const rank=name=>{const i=categoryOrder.indexOf(familyGroup(name));return i<0?categoryOrder.length:i};
  const groups=[...sourceGroups].sort((a,b)=>rank(a.name)-rank(b.name)||a.name.localeCompare(b.name));
  const firstOfGroup=new Set(groups.filter((g,i)=>!i||familyGroup(g.name)!==familyGroup(groups[i-1].name)).map(g=>g.name));
  r.querySelector('#fit-count').textContent=loaded?groups.length+' core exercises · '+groups.reduce((n,g)=>n+g.variants.length,0)+' matching variants / '+items.length+' catalog exercises':'Local exercise library';
  const headers='<tr><th colspan="2" class="fit-equipment-head" scope="colgroup">'+toolbarHTML()+'</th><th scope="col" class="fit-star-head"><button type="button" class="fit-exercise-star" data-fit="library" aria-label="Show saved exercises only" aria-pressed="'+savedOnly+'">'+(savedOnly?'★':'☆')+'</button></th></tr>';
  const familyHTML=g=>{
   const expanded=open.has(g.name);
   const category=firstOfGroup.has(g.name)?'<tr class="fit-movement-group"><th colspan="3" scope="colgroup">'+esc(familyGroup(g.name))+'</th></tr>':'';
   const core=category+'<tr class="fit-matrix-core fit-core-row'+(expanded?' is-open':'')+'" data-core="'+esc(g.name)+'"><th scope="row"><button type="button" class="fit-core-open" data-fit="expand" data-value="'+esc(g.name)+'" aria-expanded="'+expanded+'"><span class="fit-core-chevron" aria-hidden="true">'+(expanded?'⌄':'›')+'</span><span>'+esc(g.name)+'</span></button></th><td class="fit-core-count"><span aria-label="'+g.variants.length+' variants">'+g.variants.length+'</span></td><td></td></tr>';
   if(!expanded)return core;
   const matching=[...g.variants].sort((a,b)=>a.name.localeCompare(b.name));
   return core+matching.map(x=>{
    const opened=openVariants.has(x.id),showRoles=opened,notes=equipmentNotes(x);
    const roleSummary=showRoles?'<div class="fit-leaf-roles">'+roles.map(role=>'<div class="fit-leaf-role '+role+'"><span>'+roleLabel[role]+'</span><b>'+roleCount(x,role)+'</b><small>'+esc(roleText(x,role))+'</small></div>').join('')+'</div>':'';
    const detail=opened?'<div class="fit-matrix-detail fit-leaf-instructions"><div class="fit-matrix-detail-content">'+img(x)+'<div><p>'+esc([title(x.level),title(x.category),title(x.force),title(x.mechanic)].join(' · '))+'</p>'+(notes?'<p><b>Advantages:</b> '+esc(notes[0])+'</p><p><b>Limitations:</b> '+esc(notes[1])+'</p>':'')+'<ol>'+(x.instructions||[]).map(t=>'<li>'+esc(t)+'</li>').join('')+'</ol></div></div></div>':'';
    return '<tr class="fit-matrix-leaf fit-filter-result" data-variant="'+esc(x.id)+'"><td colspan="2"><div class="fit-leaf-top"><button type="button" class="fit-leaf-name" data-fit="variant" data-value="'+esc(x.id)+'" aria-expanded="'+opened+'"><strong>'+esc(x.name)+'</strong></button><button type="button" class="fit-leaf-add" data-fit="use" data-value="'+esc(x.id)+'" aria-label="Log '+esc(x.name)+'">+</button></div>'+roleSummary+detail+'</td><td class="fit-star-cell"><button type="button" class="fit-exercise-star" data-fit="save" data-value="'+esc(x.id)+'" aria-label="Save '+esc(x.name)+'" aria-pressed="'+saved.includes(String(x.id))+'">'+(saved.includes(String(x.id))?'★':'☆')+'</button></td></tr>';

   }).join('');
  };
  // Keep the native scrollport, table header, and unaffected row groups alive.
  // This preserves momentum, focus and both scroll offsets when an accordion changes.
  if(renderedOut!==out||!out.querySelector('.fit-matrix')){
   renderedOut=out;renderedHeader='';toolbarKey='';rowCache.clear();
   closeMenu();out.innerHTML='<div class="fit-facet-popover" popover="manual" role="dialog" hidden></div><div class="fit-table-scroll fit-core-scroll" tabindex="0" role="region" aria-label="Core exercise catalogue"><table class="fit-table fit-matrix fit-core-table"><colgroup><col><col class="fit-count-col"><col class="fit-save-col"></colgroup><thead></thead></table></div>';
  }
  const port=out.querySelector('.fit-table-scroll'),table=port.querySelector('table');
  const bindImages=el=>el.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>{const label=document.createElement('span');label.className='fitness-photo-empty';label.textContent='Image unavailable';img.replaceWith(label)},{once:true}));
  if(!renderedHeader){table.tHead.innerHTML=headers;renderedHeader=headers;bindImages(table.tHead)}refreshEquipment();refreshGlobalToolbar(out);const headerStar=table.tHead.querySelector('.fit-exercise-star');headerStar.setAttribute('aria-pressed',String(savedOnly));headerStar.textContent=savedOnly?'★':'☆';
  const wanted=new Set(groups.map(g=>g.name));
  for(const [name,entry] of rowCache){if(!wanted.has(name)){entry.node.remove();rowCache.delete(name)}}
  table.querySelector('tbody[data-empty]')?.remove();
  let cursor=table.tHead.nextElementSibling;
  for(const g of groups){
   // Cheap signature: only an open branch or filter revision can change its rows.
   const expanded=open.has(g.name);
   const signature=JSON.stringify([renderEpoch,expanded,firstOfGroup.has(g.name),expanded?g.variants.filter(x=>saved.includes(String(x.id))).map(x=>x.id):[],expanded?g.variants.filter(x=>openVariants.has(x.id)).map(x=>x.id):[]]);
   let entry=rowCache.get(g.name);
   if(!entry){entry={node:document.createElement('tbody'),signature:''};rowCache.set(g.name,entry)}
   if(entry.signature!==signature){entry.node.innerHTML=familyHTML(g);entry.signature=signature;bindImages(entry.node)}
   if(entry.node!==cursor)table.insertBefore(entry.node,cursor);
   cursor=entry.node.nextElementSibling
  }
  if(!groups.length){const empty=document.createElement('tbody');empty.dataset.empty='';empty.innerHTML='<tr><td colspan="3" class="fit-no-results">'+(loaded?'No exercise matches these constraints. Adjust your filters.':'Exercise catalog is unavailable. <button type="button" data-fit="retry">Retry</button>')+'</td></tr>';table.append(empty)}
  if(port!==priorScroll){port.scrollLeft=oldScroll;port.scrollTop=oldTop}
  if(focus&&!out.contains(document.activeElement)){const buttons=out.querySelectorAll('[data-fit]');for(const button of buttons){if(button.dataset.fit===focus[0]&&button.dataset.value===focus[1]){button.focus({preventScroll:true});break}}}

 }
 async function mount(){if(!root())return;observeAnatomy();if(loaded){if(opts.q){const matches=currentMatrix();if(matches.length===1)open.add(matches[0].name)}result();return}if(!pending)pending=loadExerciseCatalog().then(d=>{items=d.items;const known=new Set(items.map(e=>String(e.id)));let legacy=false;try{legacy=localStorage.getItem('metabolic-fitness-saved-exercises')===null}catch{}saved=[...new Set(saved.flatMap(id=>legacy?items.filter(e=>familyName(e)===id||legacyFamilyName(e)===id).map(e=>String(e.id)):known.has(String(id))?[String(id)]:[]))];try{localStorage.setItem('metabolic-fitness-saved-exercises',JSON.stringify(saved))}catch{}loaded=true;matrixCache=null}).catch(()=>{}).finally(()=>{pending=null});await pending;const r=root();if(!r)return;for(const [k] of [...controls,...extras]){const el=r.querySelector('[data-fit-filter="'+k+'"]');if(el)el.innerHTML=options(k)}if(opts.q){const matches=currentMatrix();if(matches.length===1)open.add(matches[0].name)}result()}
 function refreshTags(){root()?.querySelectorAll('[data-fit=tag]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.value==='Saved'?savedOnly:!savedOnly&&(tag||'All')===x.dataset.value)));root()?.querySelectorAll('[data-fit=library]').forEach(x=>x.setAttribute('aria-pressed',String(savedOnly)));root()?.querySelector('[data-fit=search-tab]')?.setAttribute('aria-pressed',String(!savedOnly))}
 function updateAnatomyCaption(label=''){
  const r=root();if(!r)return;const hint=r.querySelector('#fit-anatomy-preview'),note=r.querySelector('#fit-anatomy-note');
  if(hint)hint.textContent=label|| (Object.keys(sideSelected).length?Object.keys(sideSelected).length+' sides selected':'Choose a muscle');
  if(note)note.textContent=title(scope)+' · '+title(mode);
 }
 function refreshMap(){
  const r=root();if(!r)return;selected=projectAnatomySelection(sideSelected);
  r.querySelectorAll('[data-muscle-id]').forEach(el=>{const k=el.dataset.muscleId;el.classList.remove('target','light','avoid');if(sideSelected[k])el.classList.add(sideSelected[k]);const keys=anatomySelectionKeys(el.dataset.muscle,el.dataset.muscleSide,scope);el.setAttribute('aria-pressed',String(keys.length>0&&keys.every(id=>sideSelected[id]===mode)))});
  updateAnatomyCaption();limit=24;result()
 }
 const keysFor=el=>el?anatomySelectionKeys(el.dataset.muscle,el.dataset.muscleSide,scope):[];
 let hoveredMuscle=null;
 function previewMuscle(el){
  hoveredMuscle=el;
  const r=root();if(!r)return;const keys=new Set(keysFor(el));
  r.querySelectorAll('[data-muscle-id]').forEach(p=>{p.classList.toggle('anatomy-preview',keys.has(p.dataset.muscleId));p.classList.toggle('preview-target',keys.has(p.dataset.muscleId)&&mode==='target');p.classList.toggle('preview-light',keys.has(p.dataset.muscleId)&&mode==='light');p.classList.toggle('preview-avoid',keys.has(p.dataset.muscleId)&&mode==='avoid')});
  updateAnatomyCaption(el?(scope==='groups'?muscleGroup(el.dataset.muscle):scope==='pairs'?title(el.dataset.muscle):title(el.dataset.muscleSide)+' '+title(el.dataset.muscle)):'')
 }
 function setMuscle(el){const keys=keysFor(el);if(!keys.length)return;sideSelected=applyAnatomySelection(sideSelected,keys,mode);refreshMap();previewMuscle(el)}
 function query(q){open.clear();opts.q=q.trim();const field=root()?.querySelector('#exercise [name=q]');if(field)field.value=opts.q;limit=24;mount()}
 document.addEventListener('click',e=>{const r=root();if(menuKey&&!e.target.closest?.('.fit-facet-popover,[data-fit=facet-menu]'))closeMenu();if(!r||!r.contains(e.target))return;const m=e.target.closest('[data-muscle]');if(m){if(Date.now()>suppressPaintClick)setMuscle(m);return}const b=e.target.closest('[data-fit]');if(!b)return;const {fit:k,value:v}=b.dataset;switch(k){case'facet-menu':openMenu(b);break;case'facet-close':closeMenu(true);break;case'facet-value':{const [key,value]=JSON.parse(v);if(!fieldKeys.includes(key))break;if(value)movementFilters[key]=value;else delete movementFilters[key];if(menuKey!=='grip')closeMenu(true);result();break}case'equipment-all':disabledEquipment.clear();delete movementFilters.equipment;persistEquipment();result();break;case'equipment-toggle':if(!EQUIPMENT_TOGGLES.some(([id])=>id===v))break;disabledEquipment.has(v)?disabledEquipment.delete(v):disabledEquipment.add(v);persistEquipment();refreshEquipment();limit=24;result();break;case'library':savedOnly=!savedOnly;tag='';refreshTags();result();break;case'search-tab':savedOnly=false;tag='';refreshTags();result();break;case'save':if(!items.some(x=>String(x.id)===v))break;saved=saved.includes(v)?saved.filter(x=>x!==v):[...saved,v];try{localStorage.setItem('metabolic-fitness-saved-exercises',JSON.stringify(saved))}catch{}result();break;case'workouts':document.querySelector('.planner-page .workout-board')?.scrollIntoView({block:'start',behavior:'smooth'});break;case'advanced':{const rail=r.querySelector('.fit-global-filter-scroll');rail?.scrollIntoView({block:'nearest'});rail?.focus({preventScroll:true});break}case'zoom':mapZoom=!mapZoom;r.querySelector('#fitness-map').classList.toggle('zoomed',mapZoom);b.setAttribute('aria-pressed',String(mapZoom));break;case'scope':if(['groups','pairs','singles'].includes(v)){scope=v;r.querySelectorAll('[data-fit=scope]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.value===scope)));refreshMap();previewMuscle(hoveredMuscle)}break;case'mode':if(suppressModeClick===b&&e.detail!==0){suppressModeClick=null;break}if(['target','light','avoid'].includes(v)){mode=v;r.querySelectorAll('[data-fit=mode]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.value===mode)));refreshMap();previewMuscle(hoveredMuscle)}break;case'clear':closeMenu();sideSelected={};selected={};previewMuscle(null);tag='';savedOnly=false;open.clear();movementFilters={};openDeviations.clear();openVariants.clear();disabledEquipment.clear();persistEquipment();refreshEquipment();refreshTags();opts={sort:'name',dir:'asc',q:'',match:'any'};r.querySelector('#exercise [name=q]').value='';r.querySelectorAll('[data-fit-filter]').forEach(x=>x.value=opts[x.dataset.fitFilter]||'');refreshMap();break;case'movement-reset':closeMenu();movementFilters={};for(const [k] of [...controls,...extras])delete opts[k];opts.match='any';disabledEquipment.clear();persistEquipment();result();break;case'filter-scroll':r.querySelector('.fit-global-filter-scroll')?.scrollBy({left:Number(v)*240,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});break;case'expand':{const was=open.has(v);open.clear();if(!was)open.add(v);result();break}case'deviation':openDeviations.has(v)?openDeviations.delete(v):openDeviations.add(v);result();break;case'variant':{const id=items.find(x=>String(x.id)===v)?.id;if(id!=null){openVariants.has(id)?openVariants.delete(id):openVariants.add(id);result()}break}case'retry':mount();break;case'use':{const x=items.find(e=>String(e.id)===v);if(x)useExercise(x);break}}});
 let paint=null,suppressPaintClick=0,heldMode=null,suppressModeClick=null;
 document.addEventListener('pointerover',e=>{const m=e.target.closest?.('[data-muscle-id]');if(m&&root()?.contains(m)&&e.pointerType!=='touch')previewMuscle(m)});
 document.addEventListener('pointerout',e=>{const m=e.target.closest?.('[data-muscle-id]');if(m&&root()?.contains(m)&&!e.relatedTarget?.closest?.('[data-muscle-id]'))previewMuscle(null)});
 document.addEventListener('focusin',e=>{const m=e.target.closest?.('[data-muscle-id]');if(m&&root()?.contains(m))previewMuscle(m)});
 document.addEventListener('focusout',e=>{if(e.target.closest?.('[data-muscle-id]'))previewMuscle(null)});
 document.addEventListener('pointerdown',e=>{
  const b=e.target.closest?.('[data-fit=mode]');if(b&&root()?.contains(b)&&e.button===0){suppressModeClick=null;heldMode={button:b,id:e.pointerId,at:performance.now()};b.classList.remove('hold-released');b.classList.add('is-held');return}
  const m=e.target.closest?.('[data-muscle-id]');if(!m||!root()?.contains(m)||e.button!==0)return;
  paint={id:e.pointerId,x:e.clientX,y:e.clientY,start:m,seen:new Set(),moved:false};previewMuscle(m)
 });
 document.addEventListener('pointermove',e=>{
  if(!paint||paint.id!==e.pointerId)return;if(!paint.moved&&Math.hypot(e.clientX-paint.x,e.clientY-paint.y)<7)return;
  paint.moved=true;const m=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-muscle-id]');const keys=[...new Set([...keysFor(paint.start),...keysFor(m)])].filter(k=>!paint.seen.has(k));if(keys.length){keys.forEach(k=>paint.seen.add(k));sideSelected=applyAnatomySelection(sideSelected,keys,mode,{paint:true});refreshMap()}previewMuscle(m)
 },{passive:true});
 const stopPaint=e=>{
  if(heldMode?.id===e.pointerId){const {button,at}=heldMode;button.classList.remove('is-held');if(e.type==='pointercancel'||performance.now()-at>=350){suppressModeClick=button;button.classList.add('hold-released')}heldMode=null}
  if(paint?.id===e.pointerId){if(paint.moved||e.type==='pointercancel')suppressPaintClick=Date.now()+400;paint=null;if(e.pointerType==='touch')previewMuscle(null)}
 };
 document.addEventListener('pointerup',stopPaint);document.addEventListener('pointercancel',stopPaint);
 document.addEventListener('pointerout',e=>{const b=e.target.closest?.('[data-fit=mode]');if(b&&!b.contains(e.relatedTarget))b.classList.remove('hold-released')});
 document.addEventListener('contextmenu',e=>{if(e.target.closest?.('[data-fit=mode]')&&root()?.contains(e.target))e.preventDefault()});
 document.addEventListener('keydown',e=>{const m=e.target.closest?.('[data-muscle-id]');if(m&&root()?.contains(m)&&['Enter',' '].includes(e.key)){e.preventDefault();setMuscle(m)}});
 document.addEventListener('keydown',e=>{if(!menuKey)return;if(e.key==='Escape'){e.preventDefault();closeMenu(true);return}if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(e.key)||!e.target.closest?.('.fit-facet-popover'))return;const grid=e.target.closest('.fit-menu-grid');if(!grid)return;e.preventDefault();const buttons=[...grid.querySelectorAll('.fit-menu-option')],i=buttons.indexOf(document.activeElement),delta={ArrowDown:1,ArrowUp:-1,ArrowLeft:-2,ArrowRight:2}[e.key]||0;buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,i+delta))]?.focus()});
 window.addEventListener('resize',()=>{if(menuKey)positionMenu()});
 document.addEventListener('scroll',e=>{if(menuKey&&!e.target.closest?.('.fit-facet-popover'))positionMenu()},{capture:true,passive:true});
 return {panel,mount,query}
}
