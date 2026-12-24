'use strict';
const API='https://yrmaqtbqkitzxzpphzye.supabase.co/functions/v1/paradori';
const SAY={day:'今日の投稿は5つまでです。',full:'今は投稿を受け付けられません。',big:'作品が大きすぎます。BGMを短くするか、ページを減らしてください。',blank:'何も描かれていません。',key:'確認用の鍵が違います。',none:'この作品は見られなくなりました。'};
const store={get(k,d){try{return JSON.parse(localStorage.getItem('paradori-'+k))??d}catch(e){return d}},set(k,v){try{localStorage.setItem('paradori-'+k,JSON.stringify(v))}catch(e){}}};
async function call(a,{q={},body,key,raw}={}){
  const h={};if(key)h['x-key']=store.get('key','');const form=body instanceof FormData;if(body&&!form)h['Content-Type']='application/json';
  let r;try{r=await fetch(API+'?'+new URLSearchParams({a,...q}),{method:body?'POST':'GET',headers:h,body:body?form?body:JSON.stringify(body):undefined})}catch(e){throw Error('つながりません。電波を確かめてください。')}
  if(!r.ok){const j=await r.json().catch(()=>({}));throw Error(SAY[j.error]||'うまくいきませんでした。時間をおいて試してください。')}
  return raw?r.arrayBuffer():r.json()}

/* ---------- 並べる ---------- */
function postThumb(p){const c=document.createElement('canvas');c.width=160;c.height=120;const x=c.getContext('2d'),im=x.createImageData(160,120),o=new Uint32Array(im.data.buffer),s=atob(p.thumb);
  let q=0;for(let i=0;i<s.length;i+=2){const n=s.charCodeAt(i),v=s.charCodeAt(i+1);o.fill(v?ink32[v]:paper32[p.paper],q,q+n);q+=n}x.putImageData(im,0,0);return c}
function postCard(p,check){const li=document.createElement('li'),b=document.createElement('button'),t=document.createElement('span'),f=document.createElement('div');
  b.className='open';t.textContent=p.title;b.append(postThumb(p),t);b.onclick=()=>watchPost(p,check);f.className='foot';
  const n=document.createElement('span');n.textContent=p.pen;const m=document.createElement('span');m.textContent=check?(p.reports?`通報${p.reports}`:`${p.pages}ページ`):`羽根${p.feathers}`;f.append(n,m);p.mark=m;li.append(b,f);return li}
let from=0;
async function plaza(more){if(!more){from=0;$('posts').replaceChildren()}$('more').hidden=true;$('postsMsg').textContent='読み込み中';
  try{const r=await call('list',{q:{from}});from+=r.posts.length;$('posts').append(...r.posts.map(p=>postCard(p)));$('more').hidden=!r.more;$('postsMsg').textContent=from?'':'まだ作品がありません。'}catch(e){$('postsMsg').textContent=e.message}
  if(!more)sent()}
$('more').onclick=()=>plaza(true);
async function sent(){const l=store.get('sent',[]);$('sent').hidden=true;if(!l.length)return;let r;try{r=await call('mine',{body:{posts:l}})}catch(e){return}
  $('sent').hidden=!r.posts.length;
  $('sentList').replaceChildren(...r.posts.map(p=>{const li=document.createElement('li'),b=document.createElement('b'),s=document.createElement('span'),d=document.createElement('button');
    b.textContent=p.title;s.textContent=p.state==='ok'?`羽根${p.feathers}`:p.state==='wait'?'確認待ち':'載りませんでした';d.className='btn';d.textContent='消す';
    d.onclick=()=>{$('delName').textContent=`「${p.title}」を広場から消す`;$('delYes').onclick=async()=>{$('delYes').disabled=true;
      try{await call('remove',{body:{id:p.id,token:l.find(x=>x.id===p.id).token}});store.set('sent',store.get('sent',[]).filter(x=>x.id!==p.id));$('dDel').close();plaza()}catch(e){alert(e.message)}finally{$('delYes').disabled=false}};$('dDel').showModal()};
    li.append(b,s,d);return li}))}
async function check(){$('waits').replaceChildren();$('waitsMsg').textContent='読み込み中';
  try{const r=await call('queue',{key:true});$('waits').append(...r.posts.map(p=>postCard(p,true)));$('waitsMsg').textContent=r.posts.length?'':'確認待ちはありません。'}catch(e){$('waitsMsg').textContent=e.message}}
function sky(){const h=new Date().getHours();$('top').className=h<5||h>=19?'night':h<9?'dawn':h<16?'':'dusk'}
$('tNew').onclick=()=>$('new').click();$('tDesk').onclick=()=>tab('desk');$('tPlaza').onclick=()=>tab('plaza');$('tCheck').onclick=()=>tab('check');
function tab(t){sky();for(const k of['top','desk','plaza','check'])$(k).hidden=k!==t;press('tabs',b=>b.dataset.tab===t);if(t==='plaza')plaza();if(t==='check')check()}
$('tabs').querySelectorAll('button').forEach(b=>b.onclick=()=>tab(b.dataset.tab));

/* ---------- 見る ---------- */
let film=null,seen=null,turn=0;
function vIcon(){$('vPlay').innerHTML=`<svg><use href="#i-${film?'stop':'play'}"/></svg>`;$('vPlay').setAttribute('aria-label',film?'止める':'再生')}
function vStop(){if(film){cancelAnimationFrame(film.h);film=null;hush()}vIcon()}
function vStart(){if(!seen)return;vStop();audio();const w=seen,n=w.frames.length,fps=FPS[w.speed-1],r=film={t0:performance.now(),k:-1};vIcon();
  const tick=()=>{if(film!==r)return;const k=Math.floor((performance.now()-r.t0)/1000*fps);
    if(k!==r.k){const lap=Math.floor(k/n);if(lap>0&&!w.loop){vStop();return}
      if(r.k<0||lap!==Math.floor(r.k/n)){hush();if(w.bgm)sound(w.bgm)}
      r.k=k;const f=w.frames[k%n];paint($('vPaper'),f);SE.forEach((_,i)=>{if(f.se>>i&1)sound(w.se[i]||BUILT[i])})}
    r.h=requestAnimationFrame(tick)};tick()}
async function watchPost(p,judge){audio();const me=++turn;seen=null;$('vTitle').textContent=p.title;$('vPen').textContent=p.pen;$('vErr').textContent='';
  const c=$('vPaper').getContext('2d');c.imageSmoothingEnabled=false;c.drawImage(postThumb(p),0,0,320,240);
  $('vJudge').hidden=!judge;$('vFeather').hidden=$('vReport').hidden=!!judge;$('vPlay').disabled=true;vIcon();
  const got=()=>store.get('feathers',[]).includes(p.id),face=()=>{$('vFeather').textContent=`羽根を贈る ${p.feathers}`;$('vFeather').setAttribute('aria-pressed',got())};
  if(!judge){face();$('vReport').textContent='通報';$('vReport').disabled=false;
    $('vFeather').onclick=async()=>{if(got())return;try{p.feathers=(await call('feather',{body:{id:p.id}})).feathers;store.set('feathers',[...store.get('feathers',[]),p.id]);p.mark.textContent=`羽根${p.feathers}`;if(turn===me)face()}catch(e){$('vErr').textContent=e.message}};
    $('vReport').onclick=async()=>{$('vReport').disabled=true;try{await call('report',{body:{id:p.id}});if(turn===me)$('vReport').textContent='通報しました'}catch(e){$('vErr').textContent=e.message;$('vReport').disabled=false}}}
  else for(const[b,ok]of[['vYes',true],['vNo',false]]){$(b).disabled=true;$(b).onclick=async()=>{$('vYes').disabled=$('vNo').disabled=true;try{await call('decide',{key:true,body:{id:p.id,ok}});$('dView').close();check()}catch(e){$('vErr').textContent=e.message;$('vYes').disabled=$('vNo').disabled=false}}}
  $('dView').showModal();
  try{const w=unpack(await call('file',{q:{id:p.id},key:judge,raw:true}));if(turn!==me)return;seen=w;$('vPlay').disabled=false;if(judge)$('vYes').disabled=$('vNo').disabled=false;vStart()}
  catch(e){if(turn===me){$('vErr').textContent=e.message==='file'?'この作品は開けません。':e.message;if(judge)$('vNo').disabled=false}}}
$('vPlay').onclick=()=>film?vStop():vStart();
$('dView').addEventListener('close',()=>{turn++;vStop();seen=null});
document.addEventListener('visibilitychange',()=>{if(document.hidden)vStop()});

/* ---------- 投稿 ---------- */
$('toPlaza').onclick=()=>{$('dOut').close();$('postForm').hidden=false;$('postOk').hidden=true;$('postErr').textContent='';$('postTitle').value=work.title;$('postPen').value=store.get('pen','');$('dPost').showModal()};
$('postForm').onsubmit=async e=>{e.preventDefault();const go=$('postGo');if(go.disabled)return;$('postErr').textContent='';go.disabled=true;go.textContent='送っています';
  try{const keep=work.title;let b;try{work.title='';b=await pack1()}finally{if(work)work.title=keep}
    if(b.size>3*1024*1024)throw Error(SAY.big);
    const f=new FormData();f.append('title',$('postTitle').value);f.append('pen',$('postPen').value);f.append('file',b,'work');store.set('pen',$('postPen').value.trim());
    const r=await call('post',{body:f});store.set('sent',[{id:r.id,token:r.token},...store.get('sent',[])]);$('postForm').hidden=true;$('postOk').hidden=false}
  catch(x){$('postErr').textContent=x.message}finally{go.disabled=false;go.textContent='投稿する'}};

/* ---------- 確認用の鍵 ---------- */
function useKey(){const m=location.hash.match(/^#key=([0-9a-f]{48})$/);if(m){store.set('key',m[1]);history.replaceState(null,'',location.pathname)}
  $('tabs').querySelector('[data-tab=check]').hidden=$('tCheck').hidden=!store.get('key','');return!!m}
addEventListener('hashchange',()=>{if(useKey()&&!$('home').hidden)tab('check')});
tab(useKey()?'check':'top');vIcon();
