'use strict';
const W=320,H=240,N=W*H,RATE=22050,MAX=500;
const FPS=[1,2,4,6,8,12,15,24];
const PAPERS=[['白','#fdfdf9'],['空','#cfe6f2'],['砂','#f3dfae'],['夜','#1b2440']];
const INKS=[null,['墨','#22242c'],['赤','#dd4433'],['青','#2b69cf'],['緑','#2f9458'],['黄','#f2b51d'],['白','#ffffff']];
const SIZES=[1,2,3,5,8,12],NIBS=['丸ペン','平筆','霧吹き'];
const PATS=[()=>true,(x,y)=>(x+y)%2==0,(x,y)=>x%4==0&&y%4==0||x%4==2&&y%4==2,(x,y)=>y%4<2,(x,y)=>(x+y)%6<2];
const SE=[['音1','#dd4433'],['音2','#2b69cf'],['音3','#2f9458'],['音4','#f2b51d']];
const $=id=>document.getElementById(id);
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const pack=(r,g,b)=>(255<<24|b<<16|g<<8|r)>>>0;
const ink32=INKS.map(c=>c?pack(...rgb(c[1])):0),paper32=PAPERS.map(c=>pack(...rgb(c[1])));

/* 1ピクセル1バイト: 下4bit=前レイヤー 上4bit=後ろレイヤー */
const newFrame=(data,paper=0,se=0)=>({data:data||new Uint8Array(N),paper,se,rle:null});
let work=null,cur=0,playing=false;
const ui={tool:'pen',ink:1,size:2,nib:0,whole:false,pat:0,layer:0,onion:1};
const frame=()=>work.frames[cur];

/* ---------- 保存 ---------- */
const dbp=new Promise((ok,ng)=>{const r=indexedDB.open('paradori',1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('works',{keyPath:'id'});r.result.createObjectStore('index',{keyPath:'id'})};
  r.onsuccess=()=>ok(r.result);r.onerror=()=>ng(r.error)});
async function tx(stores,mode,fn){const db=await dbp;return new Promise((ok,ng)=>{const t=db.transaction(stores,mode);const r=fn(t);
  t.oncomplete=()=>ok(r&&r.result);t.onerror=t.onabort=()=>ng(t.error)})}
function rle(d){const o=[];for(let i=0;i<d.length;){const v=d[i];let n=1;while(n<255&&d[i+n]===v)n++;o.push(n,v);i+=n}return new Uint8Array(o)}
function unrle(r){const d=new Uint8Array(N);let p=0;for(let i=0;i<r.length;i+=2){d.fill(r[i+1],p,p+r[i]);p+=r[i]}return d}
let saveT=0,dirty=false;
function touch(f){if(f)f.rle=null;dirty=true;clearTimeout(saveT);saveT=setTimeout(save,900)}
async function save(){
  clearTimeout(saveT);if(!work||!dirty)return;dirty=false;
  const w=work,c=document.createElement('canvas');c.width=W;c.height=H;paint(c,w.frames[0]);
  const rec={id:w.id,title:w.title,speed:w.speed,loop:w.loop,bgm:w.bgm,se:w.se,frames:w.frames.map(f=>({rle:f.rle||(f.rle=rle(f.data)),paper:f.paper,se:f.se}))};
  const meta={id:w.id,title:w.title,count:w.frames.length,at:Date.now(),thumb:c.toDataURL()};
  try{await tx(['works','index'],'readwrite',t=>{t.objectStore('works').put(rec);t.objectStore('index').put(meta)})}
  catch(e){dirty=true;alert('保存できませんでした。端末の空き容量を確かめてください。')}
}
addEventListener('visibilitychange',()=>{if(document.hidden){if(!exporting)stop();save()}});

/* ---------- 描画 ---------- */
const buf=new ImageData(W,H),b32=new Uint32Array(buf.data.buffer);
function compose(f,ghosts=[]){
  const d=f.data,p=paper32[f.paper];
  for(let i=0;i<N;i++){const v=d[i];b32[i]=v?ink32[v&15||v>>4]:p}
  if(ghosts.length){const pr=[p&255,p>>8&255,p>>16&255];
    ghosts.forEach((g,k)=>{const a=.34-.09*k,lut=ink32.map(c=>pack(...[0,8,16].map((s,j)=>Math.round((c>>s&255)*a+pr[j]*(1-a)))));
      for(let i=0;i<N;i++)if(!d[i]&&g.data[i]&&b32[i]===p){const v=g.data[i];b32[i]=lut[v&15||v>>4]}})}
}
function paint(c,f,g){compose(f,g);c.getContext('2d').putImageData(buf,0,0)}
const paper=$('paper');let raf=0;
function draw(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(!work)return;paint(paper,frame(),playing?[]:work.frames.slice(Math.max(0,cur-ui.onion),cur).reverse());if(!playing)outline()})}
const small=document.createElement('canvas');small.width=W;small.height=H;
function thumb(f){paint(small,f);const x=f.el.firstChild.getContext('2d');x.drawImage(small,0,0,128,96)}

/* ---------- 電線のページ ---------- */
function pageEl(f){if(f.el)return f.el;const b=f.el=document.createElement('button');b.className='pg';
  const c=document.createElement('canvas');c.width=128;c.height=96;b.append(c);b.onclick=()=>{if(!playing)go(work.frames.indexOf(f))};thumb(f);marks(f);return b}
function marks(f){f.el.querySelectorAll('i').forEach(e=>e.remove());SE.forEach((s,k)=>{if(f.se>>k&1){const i=document.createElement('i');i.style.cssText=`background:${s[1]};left:${6+k*14}px`;f.el.append(i)}})}
function strip(){$('pages').replaceChildren(...work.frames.map((f,i)=>{const e=pageEl(f);e.setAttribute('aria-label',`${i+1}ページ`);return e}));go(cur)}
let lit=null;
function go(i){cur=Math.max(0,Math.min(work.frames.length-1,i));if(sel&&sel.f!==frame())drop();const e=frame().el;
  if(lit)lit.removeAttribute('aria-current');lit=e;e.setAttribute('aria-current','true');
  const x=12+cur*72;$('walker').style.transform=`translateX(${x+4}px)`;
  const w=$('wire');w.scrollTo({left:x+32-w.clientWidth/2,behavior:playing?'auto':'smooth'});
  $('count').value=`${cur+1}/${work.frames.length}`;$('prev').disabled=!playing&&cur===0;
  draw()}

/* ---------- 元に戻す ---------- */
let past=[],future=[];
function hist(undo,redo){past.push({undo,redo});if(past.length>60)past.shift();future=[];btns()}
function btns(){$('undo').disabled=$('undo2').disabled=!past.length;$('redo').disabled=!future.length}
function step(a,b,k){if(playing||stroke)return;const h=a.pop();if(!h)return;h[k]();b.push(h);btns()}
const undo=()=>step(past,future,'undo'),redo=()=>step(future,past,'redo');
function setData(f,d){drop();f.data=d.slice();touch(f);thumb(f);go(work.frames.indexOf(f))}
function edited(f,before){if(before.every((v,i)=>v===f.data[i]))return;const after=f.data.slice();
  hist(()=>setData(f,before),()=>setData(f,after));touch(f);thumb(f)}
function pagesTo(list,i){const was=work.frames,wi=cur;const set=(l,j)=>{work.frames=l;cur=j;touch();strip()};
  hist(()=>set(was,wi),()=>set(list,i));set(list,i)}
function insert(f){if(work.frames.length>=MAX)return;const l=work.frames.slice();l.splice(cur+1,0,f);pagesTo(l,cur+1)}

/* ---------- 拡大と広い画面 ---------- */
const stage=$('stage'),view={z:1,x:0,y:0},fingers=new Map();let pinch=null;
function look(z,x,y){const fit=(t,len,off,size)=>len*z<=size?(size-len*z)/2-off:Math.max(size-off-len*z,Math.min(-off,t));
  view.z=z=Math.max(1,Math.min(8,z));
  if(z===1)view.x=view.y=0;else{view.x=fit(x,paper.offsetWidth,paper.offsetLeft,stage.clientWidth);view.y=fit(y,paper.offsetHeight,paper.offsetTop,stage.clientHeight)}
  paper.style.transform=z===1?'':`translate(${view.x}px,${view.y}px) scale(${z})`;$('zoom').hidden=z===1;$('zoom').textContent=`${z.toFixed(1)}倍`}
const spot=(x,y)=>{const r=stage.getBoundingClientRect();return[x-r.left-paper.offsetLeft,y-r.top-paper.offsetTop]};
function grip(){const[a,b]=[...fingers.values()];return{m:spot((a.x+b.x)/2,(a.y+b.y)/2),d:Math.max(20,Math.hypot(a.x-b.x,a.y-b.y))}}
const zoomAt=(v,z,from,to)=>{z=Math.max(1,Math.min(8,z));look(z,to[0]-(from[0]-v.x)*z/v.z,to[1]-(from[1]-v.y)*z/v.z)};
stage.addEventListener('pointerdown',e=>{
  if($('editor').classList.contains('open')){kit(false);e.stopPropagation();return}
  if(e.pointerType!=='touch'||e.target!==paper&&e.target!==stage)return;if(e.isPrimary)fingers.clear();
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(fingers.size>1)e.stopPropagation();
  if(fingers.size===2){if(stroke){stroke.f.data.set(stroke.before);if(stroke.at)[sel.x,sel.y]=stroke.at;box=null;stroke=null;draw()}pinch={v:{...view},...grip()}}},true);
stage.addEventListener('pointermove',e=>{if(!fingers.has(e.pointerId))return;fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&fingers.size===2){const g=grip();zoomAt(pinch.v,pinch.v.z*g.d/pinch.d,pinch.m,g.m)}},true);
for(const t of['pointerup','pointercancel'])stage.addEventListener(t,e=>{if(fingers.delete(e.pointerId))pinch=null},true);
stage.addEventListener('wheel',e=>{e.preventDefault();if(e.ctrlKey||e.metaKey){const p=spot(e.clientX,e.clientY);zoomAt(view,view.z*Math.exp(-e.deltaY*.01),p,p)}else if(view.z>1)look(view.z,view.x-e.deltaX,view.y-e.deltaY)},{passive:false});
new ResizeObserver(()=>look(1,0,0)).observe(stage);
function kit(on){$('editor').classList.toggle('open',on);$('kit').setAttribute('aria-expanded',on)}
function wide(on){$('editor').classList.toggle('wide',on);kit(false);if(work)go(cur)}

/* ---------- ペン ---------- */
let stroke=null;
const put=(d,i,v)=>{d[i]=ui.layer?d[i]&15|v<<4:d[i]&240|v};
const get=v=>ui.layer?v>>4:v&15;
function stamp(d,cx,cy,v){const nib=v?ui.nib:0,s=nib===2?SIZES[ui.size]*2+4:SIZES[ui.size],r=s/2,o=Math.floor(r);
  for(let y=cy-o;y<cy-o+s;y++)for(let x=cx-o;x<cx-o+s;x++){if(x<0||y<0||x>=W||y>=H)continue;
    const dx=x-cx+o+.5-r,dy=y-cy+o+.5-r;if(s>1&&dx*dx+dy*dy>r*r+.3)continue;
    if(nib===1&&Math.abs(x-cx+y-cy)>1||nib===2&&Math.random()>.05)continue;
    if(!v||PATS[ui.pat](x,y))put(d,y*W+x,v)}}
function line(d,a,b,v){const n=Math.max(Math.abs(b.x-a.x),Math.abs(b.y-a.y),1);
  const dab=!v&&ui.whole?wipe:stamp;for(let i=0;i<=n;i++)dab(d,Math.round(a.x+(b.x-a.x)*i/n),Math.round(a.y+(b.y-a.y)*i/n),v)}
function wipe(d,cx,cy){const r=Math.max(2,SIZES[ui.size]>>1);
  for(let y=Math.max(0,cy-r);y<=Math.min(H-1,cy+r);y++)for(let x=Math.max(0,cx-r);x<=Math.min(W-1,cx+r);x++){
    const t=get(d[y*W+x]);if(!t)continue;const q=[y*W+x];put(d,q[0],0);
    while(q.length){const i=q.pop(),a=i%W,b=i/W|0;for(let v=Math.max(0,b-1);v<=Math.min(H-1,b+1);v++)for(let u=Math.max(0,a-1);u<=Math.min(W-1,a+1);u++){const j=v*W+u;if(get(d[j])===t){put(d,j,0);q.push(j)}}}}}
function flood(d,p){const s=p.y*W+p.x,t=get(d[s]),seen=new Uint8Array(N),q=[s];seen[s]=1;
  while(q.length){const i=q.pop(),x=i%W,y=i/W|0;if(PATS[ui.pat](x,y))put(d,i,ui.ink);
    for(const[j,ok]of[[i-1,x>0],[i+1,x<W-1],[i-W,y>0],[i+W,y<H-1]])if(ok&&!seen[j]&&get(d[j])===t){seen[j]=1;q.push(j)}}}
function shift(src,d,dx,dy){for(let y=0;y<H;y++)for(let x=0;x<W;x++){const a=x-dx,b=y-dy;put(d,y*W+x,a>=0&&b>=0&&a<W&&b<H?get(src[b*W+a]):0)}}
function pos(e){const r=paper.getBoundingClientRect(),b=3*view.z;return{x:Math.floor((e.clientX-r.left-b)/(r.width-2*b)*W),y:Math.floor((e.clientY-r.top-b)/(r.height-2*b)*H)}}
paper.addEventListener('pointerdown',e=>{if(playing){stop();return}if(stroke||e.button)return;e.preventDefault();
  const f=frame(),p=pos(e);p.x=Math.max(0,Math.min(W-1,p.x));p.y=Math.max(0,Math.min(H-1,p.y));
  paper.setPointerCapture(e.pointerId);stroke={id:e.pointerId,f,before:f.data.slice(),start:p,last:p};
  if(ui.tool==='select'){if(inside(p))stroke.at=[sel.x,sel.y];else{sel=null;dragSel(p);selbar()}draw();return}
  if(ui.tool==='pen'||ui.tool==='eraser'){line(f.data,p,p,ui.tool==='pen'?ui.ink:0);draw()}});
paper.addEventListener('pointermove',e=>{if(!stroke||e.pointerId!==stroke.id||ui.tool==='fill')return;
  const ev=e.getCoalescedEvents?e.getCoalescedEvents():[];
  if(ui.tool==='select')dragSel(pos(e));
  else if(ui.tool==='move'){const p=pos(e);shift(stroke.before,stroke.f.data,p.x-stroke.start.x,p.y-stroke.start.y)}
  else for(const q of ev.length?ev:[e]){const p=pos(q);line(stroke.f.data,stroke.last,p,ui.tool==='pen'?ui.ink:0);stroke.last=p}
  draw()});
function lift(e){if(!stroke||e.pointerId!==stroke.id)return;const s=stroke;stroke=null;if(ui.tool==='fill'&&e.type==='pointerup')flood(s.f.data,s.start);if(box){const b=box;box=null;if(b.w>3&&b.h>3){pick(b.x,b.y,b.w,b.h);return}}edited(s.f,s.before);draw()}
paper.addEventListener('pointerup',lift);paper.addEventListener('pointercancel',lift);

/* ---------- 範囲 ---------- */
let sel=null,box=null,clip=null;
function drop(){sel=box=null;selbar()}
function outline(){const r=box||sel;if(ui.tool!=='select'||!r)return;const x=paper.getContext('2d');x.lineWidth=1;
  for(const[c,o]of[['#fff',0],['#1c2b45',4]]){x.strokeStyle=c;x.setLineDash([4,4]);x.lineDashOffset=o;x.strokeRect(r.x+.5,r.y+.5,r.w-1,r.h-1)}}
function lay(){const s=sel,d=s.f.data;d.set(s.base);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){const X=s.x+x,Y=s.y+y;if(X<0||Y<0||X>=W||Y>=H)continue;
  const v=s.px[(y*s.ph/s.h|0)*s.pw+(x*s.pw/s.w|0)];if(v)put(d,Y*W+X,v)}}
function pick(x,y,w,h){const f=frame(),px=new Uint8Array(w*h),base=f.data.slice();
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const k=(y+j)*W+x+i;px[j*w+i]=get(base[k]);put(base,k,0)}
  sel={f,base,px,pw:w,ph:h,x,y,w,h};selbar();draw()}
function change(fn){const f=frame(),b=f.data.slice();fn(f);edited(f,b);selbar();draw()}
const act={
  全体:()=>pick(0,0,W,H),
  貼り付け:()=>change(f=>{sel={...clip,f,base:f.data.slice()};lay()}),
  コピー:()=>{const{px,pw,ph,x,y,w,h}=sel;clip={px,pw,ph,x,y,w,h};drop();draw()},
  切り取り:()=>change(f=>{const{px,pw,ph,x,y,w,h}=sel;clip={px,pw,ph,x,y,w,h};f.data.set(sel.base);sel=null}),
  '－':()=>size(1/1.15),'＋':()=>size(1.15)};
function size(k){const s=sel,w=Math.round(s.w*k),h=Math.round(s.h*k);if(w<4||h<4||w>W*3||h>H*3)return;change(()=>{s.x+=Math.round((s.w-w)/2);s.y+=Math.round((s.h-h)/2);s.w=w;s.h=h;lay()})}
function selbar(){const b=$('selbar');b.hidden=ui.tool!=='select'||playing;if(b.hidden)return;
  b.replaceChildren(...(sel?['コピー','切り取り','－','＋']:['全体','貼り付け']).map(n=>{const e=document.createElement('button');e.className='btn';e.textContent=n;if(n==='－')e.setAttribute('aria-label','小さく');if(n==='＋')e.setAttribute('aria-label','大きく');e.disabled=n==='貼り付け'&&!clip;e.onclick=act[n];return e}))}
const inside=p=>sel&&p.x>=sel.x&&p.y>=sel.y&&p.x<sel.x+sel.w&&p.y<sel.y+sel.h;
function dragSel(p){const s=stroke;if(s.at){sel.x=s.at[0]+p.x-s.start.x;sel.y=s.at[1]+p.y-s.start.y;lay()}
  else{const cx=Math.max(0,Math.min(W-1,p.x)),cy=Math.max(0,Math.min(H-1,p.y));box={x:Math.min(cx,s.start.x),y:Math.min(cy,s.start.y),w:Math.abs(cx-s.start.x)+1,h:Math.abs(cy-s.start.y)+1}}}

/* ---------- 写真 ---------- */
let photo=null,phMode=0;
const BAYER=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
$('photo').onclick=()=>$('photoFile').click();
$('photoFile').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;
  try{const im=await createImageBitmap(file),c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d'),k=Math.max(W/im.width,H/im.height);
    x.fillStyle='#fff';x.fillRect(0,0,W,H);x.drawImage(im,(W-im.width*k)/2,(H-im.height*k)/2,im.width*k,im.height*k);const d=x.getImageData(0,0,W,H).data;
    photo=new Float32Array(N);for(let i=0;i<N;i++)photo[i]=d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11}
  catch(_){alert('この写真は開けませんでした。');return}
  $('phLight').value=0;$('dPage').close();$('dPhoto').showModal();preview()};
function photoData(){const d=frame().data.slice(),l=+$('phLight').value;for(let i=0;i<N;i++){const t=phMode?128:(BAYER[(i/W&3)*4+(i%W&3)]+.5)*16;put(d,i,photo[i]+l<t?ui.ink:0)}return d}
function preview(){paint($('phView'),newFrame(photoData(),frame().paper));document.querySelectorAll('[data-ph]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.ph===phMode))}
$('phLight').oninput=preview;document.querySelectorAll('[data-ph]').forEach(b=>b.onclick=()=>{phMode=+b.dataset.ph;preview()});
$('phOk').onclick=()=>{const d=photoData();drop();change(f=>f.data.set(d));$('dPhoto').close()};

/* ---------- 作品ファイル ---------- */
async function pack1(){const w=work,snd=[w.bgm,...w.se],fr=w.frames.map(f=>f.rle||(f.rle=rle(f.data)));
  const head=new TextEncoder().encode(JSON.stringify({title:w.title,speed:w.speed,loop:w.loop,sounds:snd.map(a=>a?a.length:0),frames:w.frames.map((f,i)=>[fr[i].length,f.paper,f.se])}));
  const top=new Uint8Array(12);top.set([80,82,68,82,73,49]);new DataView(top.buffer).setUint32(8,head.length,true);
  return new Blob([top,head,...snd.filter(a=>a).map(a=>Int16Array.from(a,v=>Math.max(-1,Math.min(1,v))*32767)),...fr],{type:'application/octet-stream'})}
function unpack(ab){const u=new Uint8Array(ab),bad=()=>{throw Error('file')};if(String.fromCharCode(...u.slice(0,6))!=='PRDRI1')bad();
  let p=12+new DataView(ab).getUint32(8,true);const h=JSON.parse(new TextDecoder().decode(u.slice(12,p)));
  const take=n=>{if(!Number.isInteger(n)||n<0||p+n>u.length)bad();const r=u.slice(p,p+n);p+=n;return r};
  if(!Array.isArray(h.frames)||!h.frames.length||h.frames.length>MAX||!Array.isArray(h.sounds)||h.sounds.length!==5||!(Number.isInteger(h.speed)&&h.speed>0&&h.speed<9))bad();
  const snd=h.sounds.map((n,i)=>{if(!n)return null;if(n>RATE*(i?3:60)+1)bad();return Float32Array.from(new Int16Array(take(n*2).buffer),v=>v/32767)});
  const frames=h.frames.map(([n,paper,se])=>{const r=take(n);let t=0;if(n%2||!PAPERS[paper])bad();for(let i=0;i<n;i+=2){t+=r[i];if((r[i+1]&15)>6||r[i+1]>>4>6)bad()}if(t!==N)bad();const f=newFrame(unrle(r),paper,se&15);f.rle=r;return f});
  return{id:newId(),title:String(h.title||'').slice(0,30),speed:h.speed,loop:!!h.loop,bgm:snd[0],se:snd.slice(1),frames}}
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
$('load').onclick=()=>$('loadFile').click();
$('loadFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;let w;try{w=unpack(await f.arrayBuffer())}catch(_){alert('ぱらどりの作品ファイルではないか、壊れています。');return}open(w);touch()};

/* ---------- 音 ---------- */
let ac=null;
const audio=()=>{ac=ac||new(window.AudioContext||window.webkitAudioContext)();if(ac.state!=='running')ac.resume();return ac};
function synth(sec,fn){const a=new Float32Array(RATE*sec|0);let ph=0;for(let i=0;i<a.length;i++){const t=i/RATE,[hz,v]=fn(t);ph+=hz/RATE*6.2832;a[i]=(hz?Math.sin(ph):Math.random()*2-1)*v}return a}
const BUILT=[
  synth(.26,t=>[2300+900*Math.sin(t*48),.4*Math.sin(Math.min(1,t/.26)*3.14)*(t%.13<.1?1:0)]),
  synth(.3,t=>[520+500*Math.exp(-t*40),.6*Math.exp(-t*14)]),
  synth(.5,t=>[58+120*Math.exp(-t*30),.9*Math.exp(-t*8)]),
  synth(.28,t=>[0,.35*Math.sin(Math.min(1,t/.28)*3.14)**2])];
let live=[];
function sound(a,out){const c=audio(),b=c.createBuffer(1,a.length,RATE);b.getChannelData(0).set(a);const s=c.createBufferSource();s.buffer=b;s.connect(out||c.destination);s.start();live.push(s);s.onended=()=>live=live.filter(x=>x!==s);return s}
const hush=()=>{live.forEach(s=>{try{s.stop()}catch(e){}});live=[]};
let rec=null;
async function record(k,limit){
  if(rec){rec.stop();return}
  $('micErr').textContent='';hush();const c=audio();let st;
  try{st=await navigator.mediaDevices.getUserMedia({audio:true})}catch(e){$('micErr').textContent='マイクを使えません。ブラウザの設定でマイクを許可してください。';return}
  if(!$('dSound').open){st.getTracks().forEach(t=>t.stop());return}
  const w=work,chunks=[],m=rec=new MediaRecorder(st),timer=setTimeout(()=>m.state!=='inactive'&&m.stop(),limit*1000);
  m.ondataavailable=e=>chunks.push(e.data);
  m.onstop=async()=>{clearTimeout(timer);st.getTracks().forEach(t=>t.stop());rec=null;
    try{const src=await c.decodeAudioData(await new Blob(chunks,{type:m.mimeType}).arrayBuffer());
      const len=Math.max(1,Math.min(limit,src.duration)*RATE|0),oc=new OfflineAudioContext(1,len,RATE),n=oc.createBufferSource();n.buffer=src;n.connect(oc.destination);n.start();
      const a=(await oc.startRendering()).getChannelData(0).slice();if(k<0)w.bgm=a;else w.se[k]=a;if(w===work)touch()}
    catch(e){$('micErr').textContent='録音を読み込めませんでした。'}
    if(work)sounds()};
  m.start();sounds(k)}
function sounds(recK){const box=$('sounds');box.replaceChildren();
  [-1,0,1,2,3].forEach(k=>{const d=document.createElement('div');d.className='snd';const own=k<0?work.bgm:work.se[k];
    const s=document.createElement('span');if(k>=0){const i=document.createElement('i');i.style.background=SE[k][1];s.append(i,SE[k][0])}else s.textContent='BGM';d.append(s);
    const b=(t,fn,o={})=>{const e=document.createElement('button');e.className='btn'+(o.c||'');e.textContent=t;e.disabled=!!o.off;if('on'in o)e.setAttribute('aria-pressed',o.on);e.onclick=fn;d.append(e)};
    const busy=recK!==undefined;
    b(recK===k?'止める':'録音',()=>record(k,k<0?60:3),{off:busy&&recK!==k,c:recK===k?' rec':''});
    b('聞く',()=>{hush();sound(own||BUILT[k])},{off:busy||k<0&&!own});
    if(k<0)b('消す',()=>{work.bgm=null;hush();touch();sounds()},{off:busy||!own});
    else b('鳴らす',()=>{const f=frame();f.se^=1<<k;marks(f);touch();sounds()},{off:busy,on:!!(frame().se>>k&1)});
    box.append(d)})}
$('dSound').addEventListener('close',()=>{hush();if(rec)rec.stop()});

/* ---------- 再生 ---------- */
let run=null;
function cue(f,out){SE.forEach((_,k)=>{if(f.se>>k&1)sound(work.se[k]||BUILT[k],out)})}
function start(o={}){
  if(stroke)return;audio();hush();playing=true;selbar();$('editor').classList.add('playing');playIcon();
  const fps=FPS[work.speed-1],n=work.frames.length,r=run={back:cur,t0:performance.now(),k:-1};
  const tick=()=>{if(run!==r)return;const k=Math.floor((performance.now()-r.t0)/1000*fps);
    if(k!==r.k){const lap=Math.floor(k/n);
      if(lap>0&&(o.once||!work.loop)){stop();o.done&&o.done();return}
      if(r.k<0||lap!==Math.floor(r.k/n)){hush();if(work.bgm)sound(work.bgm,o.out)}
      r.k=k;go(k%n);cue(frame(),o.out);o.frame&&o.frame(frame(),k/n)}
    r.h=o.once?setTimeout(tick,8):requestAnimationFrame(tick)};
  tick()}
function stop(){if(!run)return;const r=run;run=null;clearTimeout(r.h);cancelAnimationFrame(r.h);playing=false;selbar();hush();$('editor').classList.remove('playing');playIcon();go(r.back)}
function playIcon(){$('play').innerHTML=`<svg><use href="#i-${playing?'stop':'play'}"/></svg>`;$('play').setAttribute('aria-label',playing?'止める':'再生')}

/* ---------- GIF ---------- */
function lzw(px,out){const min=4,clear=16,end=17;let size=5,next=18,bits=0,nb=0,block=[],dict=new Map();
  const byte=b=>{block.push(b);if(block.length===255){out.push(255,...block);block=[]}};
  const emit=c=>{bits|=c<<nb;nb+=size;while(nb>=8){byte(bits&255);bits>>>=8;nb-=8}};
  out.push(min);emit(clear);let c=px[0];
  for(let i=1;i<px.length;i++){const key=c<<4|px[i],h=dict.get(key);if(h!==undefined){c=h;continue}
    emit(c);if(next<4096){if(next===1<<size)size++;dict.set(key,next++)}else{emit(clear);dict=new Map();next=18;size=5}c=px[i]}
  emit(c);if(next===1<<size&&size<12)size++;emit(end);if(nb)byte(bits&255);if(block.length)out.push(block.length,...block);out.push(0)}
async function gif(onProg,alive){
  const S=2,w=W*S,h=H*S,u=n=>[n&255,n>>8],parts=[],pal=[...PAPERS,...INKS.slice(1)].flatMap(c=>rgb(c[1]));while(pal.length<48)pal.push(0);
  parts.push(new Uint8Array([...'GIF89a'].map(c=>c.charCodeAt()).concat(u(w),u(h),[0xf3,0,0],pal)));
  if(work.loop)parts.push(new Uint8Array([0x21,0xff,11,...[...'NETSCAPE2.0'].map(c=>c.charCodeAt()),3,1,0,0,0]));
  const px=new Uint8Array(w*h),fps=FPS[work.speed-1],L=work.frames;
  for(let i=0;i<L.length;i++){const f=L[i],delay=Math.round((i+1)*100/fps)-Math.round(i*100/fps);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const v=f.data[(y>>1)*W+(x>>1)];px[y*w+x]=v?3+(v&15||v>>4):f.paper}
    const o=[0x21,0xf9,4,4,...u(delay),0,0,0x2c,0,0,0,0,...u(w),...u(h),0];lzw(px,o);parts.push(new Uint8Array(o));
    onProg((i+1)/L.length);await new Promise(r=>setTimeout(r));if(!alive())return null}
  parts.push(new Uint8Array([0x3b]));return new Blob(parts,{type:'image/gif'})}

/* ---------- 動画 ---------- */
function movie(onProg,alive){return new Promise((ok,ng)=>{
  const type=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm'].find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t));
  if(!type)return ng();
  const c=document.createElement('canvas');c.width=W*3;c.height=H*3;const x=c.getContext('2d');x.imageSmoothingEnabled=false;
  const show=f=>{paint(small,f);x.drawImage(small,0,0,c.width,c.height)};show(work.frames[0]);
  const a=audio(),out=a.createMediaStreamDestination(),hum=a.createConstantSource(),g=a.createGain();g.gain.value=0;hum.connect(g).connect(out);hum.start();
  const st=c.captureStream(30);out.stream.getAudioTracks().forEach(t=>st.addTrack(t));
  const m=new MediaRecorder(st,{mimeType:type,videoBitsPerSecond:5e6}),ch=[];m.ondataavailable=e=>ch.push(e.data);m.onerror=()=>{stop();ng()};
  m.onstop=()=>{hum.stop();st.getTracks().forEach(t=>t.stop());ok(alive()?new Blob(ch,{type:type.split(';')[0]}):null)};
  let now=work.frames[0];const keep=setInterval(()=>{if(!alive()){end();return}show(now)},33);
  const end=()=>{clearInterval(keep);stop();if(m.state!=='inactive')m.stop()};
  m.start();start({once:true,out,frame:(f,p)=>{now=f;show(f);onProg(p)},done:end})})}
let exporting=0,job=0,url='';
async function out(make){const j=exporting=++job;$('outPick').hidden=true;$('outBusy').hidden=false;$('outErr').textContent='';$('prog').value=0;
  let b=null,bad=false;try{b=await make(p=>$('prog').value=p,()=>job===j)}catch(e){bad=true}
  if(job!==j)return;exporting=0;$('outBusy').hidden=true;
  if(bad||!b){$('outPick').hidden=false;$('outErr').textContent='書き出せませんでした。';return}
  const ext=b.type.includes('octet')?'paradori':b.type.split('/')[1],name=(work.title||'無題').replace(/[\\/:*?"<>|]/g,'_')+'.'+ext;url=URL.createObjectURL(b);
  const v=document.createElement(ext==='gif'?'img':ext==='paradori'?'p':'video');if(ext==='paradori')v.textContent=name;else v.src=url;if(ext==='gif')v.alt='';else{v.controls=true;v.playsInline=true}
  $('outView').replaceChildren(v);$('save').href=url;$('save').download=name;
  const file=new File([b],name,{type:b.type}),can=navigator.canShare&&navigator.canShare({files:[file]});
  $('share').hidden=!can;$('share').onclick=()=>navigator.share({files:[file]}).catch(()=>{});$('outDone').hidden=false}
$('mkGif').onclick=()=>out(gif);$('mkMov').onclick=()=>out(movie);$('mkFile').onclick=()=>out(pack1);
$('openOut').onclick=()=>{$('outPick').hidden=false;$('outBusy').hidden=$('outDone').hidden=true;$('outErr').textContent='';$('dOut').showModal()};
$('dOut').addEventListener('close',()=>{job++;exporting=0;stop();$('outView').replaceChildren();if(url)URL.revokeObjectURL(url);url=''});

/* ---------- 操作 ---------- */
const press=(box,fn)=>[...$(box).querySelectorAll('button')].forEach(b=>b.setAttribute('aria-pressed',fn(b)));
function setTool(t){ui.tool=t;drop();sync();draw()}
function sync(){
  $('tools').querySelectorAll('[data-tool]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===ui.tool));
  press('inks',b=>+b.dataset.v===ui.ink);press('sizes',b=>+b.dataset.v===ui.size);press('nibs',b=>+b.dataset.v===ui.nib);press('eraseRow',b=>!!b.dataset.whole===ui.whole);$('penRow').hidden=ui.tool==='eraser';$('eraseRow').hidden=ui.tool!=='eraser';press('pats',b=>+b.dataset.v===ui.pat);press('layers',b=>+b.dataset.layer===ui.layer);
  $('kit').innerHTML=`<svg><use href="#i-${ui.tool}"/></svg>`;$('kit').style.boxShadow=`inset 0 -8px ${INKS[ui.ink][1]}`;
  $('onion').lastElementChild.textContent=ui.onion||'なし';if(!work)return;
  press('papers',b=>+b.dataset.v===frame().paper);$('speed').value=work.speed;$('speedN').textContent=work.speed;$('loop').setAttribute('aria-pressed',work.loop)}
function make(box,list,cls,fn,on){list.forEach((it,i)=>{if(!it)return;const b=document.createElement('button');b.className=cls;b.dataset.v=i;fn(b,it,i);b.onclick=()=>{on(i);sync()};$(box).append(b)})}
make('inks',INKS,'sw',(b,c)=>{b.style.background=c[1];b.setAttribute('aria-label',c[0])},i=>{ui.ink=i;if(ui.tool!=='fill')setTool('pen')});
make('papers',PAPERS,'sw',(b,c)=>{b.style.background=c[1];b.setAttribute('aria-label',c[0])},i=>{const f=frame(),o=f.paper;if(o===i)return;const s=v=>()=>{f.paper=v;touch();thumb(f);go(work.frames.indexOf(f))};hist(s(o),s(i));s(i)()});
make('sizes',SIZES,'btn mini',(b,s)=>{const d=document.createElement('span');d.className='dot';d.style.cssText=`width:${s*1.4+2}px;height:${s*1.4+2}px`;b.append(d);b.setAttribute('aria-label',`太さ${s}`)},i=>ui.size=i);
make('nibs',NIBS,'btn mini',(b,n,i)=>{const c=document.createElement('canvas');c.width=c.height=16;const x=c.getContext('2d');x.fillStyle='#1c2b45';for(let y=0;y<16;y++)for(let z=0;z<16;z++){const d=Math.hypot(z-7.5,y-7.5);if(i===0?d<5:i===1?Math.abs(z+y-15)<2&&d<7:d<8&&(z*7+y*11)%9<2)x.fillRect(z,y,1,1)}b.append(c);b.setAttribute('aria-label',n)},i=>ui.nib=i);
make('pats',PATS,'btn mini',(b,p,i)=>{const c=document.createElement('canvas');c.width=c.height=12;const x=c.getContext('2d');x.fillStyle='#1c2b45';for(let y=0;y<12;y++)for(let z=0;z<12;z++)if(p(z,y))x.fillRect(z,y,1,1);b.append(c);b.setAttribute('aria-label',`模様${i+1}`)},i=>ui.pat=i);
$('tools').querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{setTool(b.dataset.tool)});
$('eraseRow').querySelectorAll('button').forEach(b=>b.onclick=()=>{ui.whole=!!b.dataset.whole;sync()});
$('layers').querySelectorAll('button').forEach(b=>b.onclick=()=>{ui.layer=+b.dataset.layer;drop();sync();draw()});
$('onion').onclick=()=>{ui.onion=(ui.onion+1)%4;sync();draw()};
$('undo').onclick=$('undo2').onclick=undo;$('wide').onclick=()=>wide(true);$('narrow').onclick=()=>wide(false);$('zoom').onclick=()=>look(1,0,0);$('kit').onclick=()=>kit(!$('editor').classList.contains('open'));
$('redo').onclick=redo;
$('play').onclick=()=>playing?stop():start();
const prev=()=>{if(playing)stop();else go(cur-1)};
const next=()=>{if(playing)stop();else if(cur<work.frames.length-1)go(cur+1);else insert(newFrame(ui.carry?frame().data.slice():null,frame().paper))};
$('prev').onclick=prev;$('next').onclick=next;
$('speed').oninput=e=>{work.speed=+e.target.value;if(playing){run.t0=performance.now();const b=run.back;stop();start();run.back=b}touch();sync()};
$('loop').onclick=()=>{work.loop=!work.loop;touch();sync()};
$('title').oninput=e=>{work.title=e.target.value.trim();touch()};
$('openPage').onclick=()=>{const full=work.frames.length>=MAX;$('pAdd').disabled=$('pDup').disabled=full;$('pPaste').disabled=full||!pageClip;$('carry').setAttribute('aria-pressed',!!ui.carry);pageBtns();sync();$('dPage').showModal()};
let pageClip=null;
$('pCopy').onclick=()=>{const f=frame();pageClip=newFrame(f.data.slice(),f.paper,f.se);$('dPage').close()};
$('pPaste').onclick=()=>{insert(newFrame(pageClip.data.slice(),pageClip.paper,pageClip.se));$('dPage').close()};
$('carry').onclick=()=>{ui.carry=!ui.carry;$('carry').setAttribute('aria-pressed',ui.carry)};
function pageBtns(){$('pLeft').disabled=cur===0;$('pRight').disabled=cur===work.frames.length-1}
$('pAdd').onclick=()=>{insert(newFrame(null,frame().paper));$('dPage').close()};
$('pDup').onclick=()=>{const f=frame();insert(newFrame(f.data.slice(),f.paper,f.se));$('dPage').close()};
const swap=d=>{const l=work.frames.slice();[l[cur],l[cur+d]]=[l[cur+d],l[cur]];pagesTo(l,cur+d);pageBtns()};
$('pLeft').onclick=()=>swap(-1);$('pRight').onclick=()=>swap(1);
$('pClear').onclick=()=>{drop();const f=frame(),b=f.data.slice();for(let i=0;i<N;i++)put(f.data,i,0);edited(f,b);draw();$('dPage').close()};
$('pDel').onclick=()=>{const l=work.frames.filter((_,i)=>i!==cur);if(!l.length)l.push(newFrame(null,frame().paper));pagesTo(l,Math.min(cur,l.length-1));$('dPage').close()};
$('openSound').onclick=()=>{$('micErr').textContent='';sounds();$('dSound').showModal()};
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());
addEventListener('keydown',e=>{if($('editor').hidden||document.querySelector('dialog[open]')||e.target===$('title'))return;
  const k=e.key.toLowerCase();if((e.metaKey||e.ctrlKey)&&k==='z'){e.preventDefault();e.shiftKey?redo():undo();return}
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(k===' '){e.preventDefault();playing?stop():start()}
  else if(e.target===$('speed'))return;
  else if(k==='arrowleft')prev();else if(k==='arrowright')next();
  else if({p:1,e:1,f:1,m:1,s:1}[k])setTool({p:'pen',e:'eraser',f:'fill',m:'move',s:'select'}[k])});
$('play').addEventListener('keyup',e=>{if(e.key===' ')e.preventDefault()});

/* ---------- 一覧 ---------- */
function open(w){work=w;drop();cur=0;past=[];future=[];dirty=false;ui.layer=0;$('home').hidden=true;$('editor').hidden=false;$('title').value=w.title;btns();strip();sync()}
$('new').onclick=()=>open({id:newId(),title:'',speed:5,loop:true,bgm:null,se:[null,null,null,null],frames:[newFrame()]});
$('back').onclick=async()=>{stop();await save();if(dirty)return;work=null;$('editor').hidden=true;$('home').hidden=false;shelf()};
async function openId(id){const w=await tx('works','readonly',t=>t.objectStore('works').get(id));if(!w)return;w.frames=w.frames.map(f=>({data:unrle(f.rle),rle:f.rle,paper:f.paper,se:f.se}));open(w)}
async function shelf(){const l=await tx('index','readonly',t=>t.objectStore('index').getAll());l.sort((a,b)=>b.at-a.at);
  $('tLast').hidden=!l.length;if(l.length){$('tLast').firstChild.src=l[0].thumb;$('tLast').onclick=()=>openId(l[0].id)}
  $('shelf').replaceChildren(...l.map(m=>{const li=document.createElement('li'),b=document.createElement('button'),i=new Image(),s=document.createElement('span');
    b.className='open';i.src=m.thumb;i.alt='';s.textContent=m.title||'無題';b.append(i,s);
    b.onclick=()=>openId(m.id);
    const f=document.createElement('div'),d=document.createElement('button');f.className='foot';f.append(`${m.count}ページ`);d.className='del';d.textContent='消す';d.setAttribute('aria-label',`${m.title||'無題'}を消す`);
    d.onclick=()=>{$('delName').textContent=`「${m.title||'無題'}」を消す`;$('delYes').onclick=async()=>{await tx(['works','index'],'readwrite',t=>{t.objectStore('works').delete(m.id);t.objectStore('index').delete(m.id)});$('dDel').close();shelf()};$('dDel').showModal()};
    f.append(d);li.append(b,f);return li}))}
sync();shelf();
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
