import * as pdfjs from './vendor/pdfjs/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc='./vendor/pdfjs/pdf.worker.min.mjs';
const $=s=>document.querySelector(s),LS={g:k=>{try{return localStorage.getItem(k)}catch(e){return null}},s:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};
const P=new URLSearchParams(location.search),F=P.get('f')||'';
const vw=$('#vw'),box=$('#pages'),msg=$('#msg');
if(!/^pdf\/[\w\-./%]+\.pdf$/i.test(F)||F.indexOf('..')>=0){msg.textContent='Archivo no válido.';throw new Error('bad file')}
/* título legible */
const TOP=fetch('data/topics.json').then(r=>r.json()).catch(()=>[]);
function niceTitle(f){const b=f.split('/').pop().replace(/\.pdf$/i,''),kind=f.split('/')[1];let m=/Bloque(\d+)_Tema([\d.]+)/i.exec(b);
 const tag=kind==='pc'?'resumen PC':kind==='movil'?'resumen móvil':'completo';
 if(m)return Promise.resolve('Bloque '+m[1]+' · Tema '+m[2]+' ('+tag+')');
 return TOP.then(t=>{const x=t.find(y=>y.key===b.replace(/c$/,''));return x?'Bloque '+x.b+' · Tema '+x.t+' · '+x.title+' ('+tag+')':b}).catch(()=>b)}
niceTitle(F).then(t=>{$('#ttl').textContent=t;$('#ttl').title=t;document.title=t+' · Visor PDF'});
const MAP=fetch('data/pdfmap.json').then(r=>r.json()).catch(()=>({}));
const KIND=F.split('/')[1],BASE=F.split('/').pop();let CUR=-1,TL=[],PM={};
Promise.all([TOP,MAP]).then(([t,m])=>{TL=t;PM=m;CUR=t.findIndex(x=>m[x.key]&&m[x.key][KIND]===BASE);if(CUR<0)return;const x=t[CUR],a=$('#tm');a.href='t/'+x.key+'.html';a.hidden=false;if(doc)tnav()});
$('#dl').href=F;$('#dl').setAttribute('download',F.split('/').pop());
$('#bk').onclick=()=>{if(history.length>1&&document.referrer&&new URL(document.referrer).origin===location.origin)history.back();else location.href='index.html'};
/* estado */
let fitMode=LS.g('pdf_fit')==='p'?'p':'w',doc=null,N=0,rel=+LS.g('pdf_zoom')||1,fit=1,sizes=[],rendered={},tasks={},pageNo=1,pend=null;
const KEY='pdf_pos:'+F;
let pt=LS.g('pdf_pt');if(pt===null)pt=document.documentElement.dataset.theme==='light'?'':'dark';
function setPT(v){pt=v;document.body.dataset.pt=v;LS.s('pdf_pt',v);$('#th').textContent=v==='dark'?'🌙':v==='sepia'?'📜':'☀️'}
setPT(pt);$('#th').onclick=()=>setPT(pt===''?'dark':pt==='dark'?'sepia':'');
const sc=()=>fit*rel;
function tbh(){document.body.style.setProperty('--tbh',($('#tb').offsetHeight+($('#sr').hidden?0:$('#sr').offsetHeight))+'px')}
/* maquetación */
function computeFit(){const w=Math.max(200,vw.clientWidth-(document.body.classList.contains('sd-on')&&innerWidth>=900?0:0)-20),pw=(sizes[0]||[595,842])[0];const ph=(sizes[0]||[595,842])[1];fit=Math.min(w,1100)/pw;if(fitMode==='p')fit=Math.min(fit,(vw.clientHeight-28)/ph);$('#fm').textContent=fitMode==='p'?'⤢':'↔';$('#fm').title=fitMode==='p'?'Ajustado a la página entera (F)':'Ajustado al ancho (F)'}
function layout(){computeFit();[...box.children].forEach((d,i)=>{const s=sizes[i]||sizes[0]||[595,842];d.style.width=Math.round(s[0]*sc())+'px';d.style.height=Math.round(s[1]*sc())+'px'});$('#zf').textContent=Math.round(rel*100)+' %'}
function top(i){return box.children[i].offsetTop-vw.offsetTop}
function curPage(){const y=vw.scrollTop+vw.clientHeight*.3,k=box.children;let lo=0,hi=N-1;while(lo<hi){const m=(lo+hi+1)>>1;if(k[m].offsetTop-vw.offsetTop<=y)lo=m;else hi=m-1}return lo+1}
function goPage(p,off){p=Math.max(1,Math.min(N,p));vw.scrollTop=top(p-1)-8+(off||0);onScroll(true)}
/* render */
async function render(i){if(rendered[i])return;rendered[i]=1;const w=box.children[i],s=sc();
 try{const page=await doc.getPage(i+1);if(!rendered[i])return;const v=page.getViewport({scale:s});if(!sizes[i]||Math.abs(sizes[i][0]-page.view[2]+page.view[0])>1){const b=page.getViewport({scale:1});sizes[i]=[b.width,b.height]}
  w.style.width=Math.round(v.width)+'px';w.style.height=Math.round(v.height)+'px';
  const dpr=Math.min(devicePixelRatio||1,2),k=Math.min(dpr,Math.sqrt(16e6/(v.width*v.height))),cv=document.createElement('canvas');cv.width=Math.floor(v.width*k);cv.height=Math.floor(v.height*k);
  const t=page.render({canvas:cv,canvasContext:cv.getContext('2d'),viewport:page.getViewport({scale:s*k})});tasks[i]=t;await t.promise;if(!rendered[i])return;
  w.querySelectorAll('canvas,.tl,.hlay').forEach(x=>x.remove());w.appendChild(cv);drawAnn(i);
  const tl=document.createElement('div');tl.className='tl';tl.style.setProperty('--total-scale-factor',s);tl.style.setProperty('--scale-factor',s);w.appendChild(tl);
  await new pdfjs.TextLayer({textContentSource:page.streamTextContent(),container:tl,viewport:v}).render();if(rendered[i])hl(i);
 }catch(e){if(e&&e.name==='RenderingCancelledException')return;rendered[i]=0;console.warn(e)}}
function unrender(i){if(!rendered[i])return;rendered[i]=0;if(tasks[i]){try{tasks[i].cancel()}catch(e){}}box.children[i].querySelectorAll('canvas,.tl,.hlay').forEach(x=>x.remove())}
function visible(){const t=vw.scrollTop,h=vw.clientHeight,k=box.children;let first=curPage()-1;for(let i=Math.max(0,first-2);i<N;i++){const a=k[i].offsetTop-vw.offsetTop;if(a>t+h+1400)break;if(a+k[i].offsetHeight>=t-1400)render(i)}
 for(const i in rendered){if(!rendered[i])continue;const a=k[i].offsetTop-vw.offsetTop;if(a>t+h+5000||a+k[i].offsetHeight<t-5000)unrender(+i)}}
let raf=0,saveT=0;
function onScroll(now){if(raf&&!now)return;raf=requestAnimationFrame(()=>{raf=0;if(!doc)return;const mx=vw.scrollHeight-vw.clientHeight;$('#prog i').style.width=(mx>0?Math.min(100,100*vw.scrollTop/mx):0)+'%';const p=curPage();if(p!==pageNo){pageNo=p;$('#pn').value=p;thCur()}visible();
 const ind=$('#pgind');ind.textContent=p+' / '+N;ind.hidden=false;clearTimeout(ind._t);ind._t=setTimeout(()=>ind.hidden=true,900);
 clearTimeout(saveT);saveT=setTimeout(()=>{const a=top(p-1);LS.s(KEY,JSON.stringify({p:p,o:Math.max(0,(vw.scrollTop-a)/Math.max(1,box.children[p-1].offsetHeight))}))},500)})}
vw.addEventListener('scroll',()=>onScroll(),{passive:true});
function relayout(r,keep){const p=curPage(),f=(vw.scrollTop-top(p-1))/Math.max(1,box.children[p-1].offsetHeight);rel=Math.max(.5,Math.min(4,r));LS.s('pdf_zoom',rel);for(const i in rendered)unrender(+i);layout();vw.scrollTop=top(p-1)+f*box.children[p-1].offsetHeight;visible();onScroll(true)}
$('#fm').onclick=toggleFit;function toggleFit(){fitMode=fitMode==='w'?'p':'w';LS.s('pdf_fit',fitMode);relayout(1)}
$('#zi').onclick=()=>relayout(rel*1.2);$('#zo').onclick=()=>relayout(rel/1.2);$('#zf').onclick=()=>relayout(1);
$('#pv').onclick=()=>goPage(curPage()-1);$('#nx').onclick=()=>goPage(curPage()+1);
$('#pn').onchange=()=>goPage(+$('#pn').value||1);
/* zoom con rueda + pellizco */
vw.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();relayout(rel*(e.deltaY<0?1.1:1/1.1))},{passive:false});
let pin=null;vw.addEventListener('touchstart',e=>{if(e.touches.length===2){const a=e.touches[0],b=e.touches[1];pin={d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),r:rel,k:1}}},{passive:true});
vw.addEventListener('touchmove',e=>{if(!pin||e.touches.length!==2)return;e.preventDefault();const a=e.touches[0],b=e.touches[1];pin.k=Math.max(.5/pin.r,Math.min(4/pin.r,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)/pin.d));box.style.transformOrigin='50% 0';box.style.transform='scale('+pin.k+')'},{passive:false});
vw.addEventListener('touchend',e=>{if(pin&&e.touches.length<2){const k=pin.k,r=pin.r;pin=null;box.style.transform='';box.style.transformOrigin='';if(Math.abs(k-1)>.03)relayout(r*k)}});
/* teclado */
addEventListener('keydown',e=>{const inp=/INPUT|TEXTAREA/.test((e.target||{}).tagName);
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();openSearch();return}
 if(e.key==='Escape'){if(!$('#help').hidden)$('#help').hidden=true;else if(pp)closePop();else if(!$('#sr').hidden)closeSearch();else if(!$('#sd').hidden)toggleSide(false);return}
 if(inp)return;if(e.key==='+'||e.key==='=')relayout(rel*1.2);else if(e.key==='-')relayout(rel/1.2);else if(e.key==='0')relayout(1);
 else if(e.key==='ArrowRight'&&!e.shiftKey){goPage(curPage()+1);e.preventDefault()}else if(e.key==='ArrowLeft'){goPage(curPage()-1);e.preventDefault()}
 else if(e.key==='s'||e.key==='S')toggleSide();else if(e.key==='f'||e.key==='F')toggleFit();else if(e.key==='b'||e.key==='B')$('#bm').click();else if(e.key==='r'||e.key==='R')$('#tts').click();else if(e.key==='t'||e.key==='T')$('#th').click();else if(e.key==='?')$('#help').hidden=false;else if(e.key==='g'||e.key==='G'){e.preventDefault();$('#pn').select()}});
/* lateral */
function toggleSide(on){const sd=$('#sd');on=on===undefined?sd.hidden:on;sd.hidden=!on;document.body.classList.toggle('sd-on',on);tbh();if(on&&innerWidth<900){}setTimeout(()=>{const p=curPage();relayoutKeep(p)},0);if(on)buildThumbs()}
function relayoutKeep(p){const f=(vw.scrollTop-top(p-1))/Math.max(1,box.children[p-1].offsetHeight);computeFit();layout();for(const i in rendered)unrender(+i);vw.scrollTop=top(p-1)+f*box.children[p-1].offsetHeight;visible()}
$('#sb').onclick=()=>toggleSide();
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tabs button').forEach(x=>x.classList.toggle('on',x===b));$('#ol').hidden=b.dataset.t!=='ol';$('#thl').hidden=b.dataset.t!=='th';$('#mk').hidden=b.dataset.t!=='mk';if(b.dataset.t==='th')buildThumbs();if(b.dataset.t==='mk')buildMarks()});
async function buildOutline(){const el=$('#ol');let o=null;try{o=await doc.getOutline()}catch(e){}
 if(!o||!o.length){el.innerHTML='<p class="none">Este PDF no tiene índice. Usa la pestaña «Páginas».</p>';return}
 const add=(items,l)=>items.forEach(it=>{const a=document.createElement('a');a.className='l'+Math.min(l,2);a.textContent=it.title;a.onclick=async()=>{try{let d=it.dest;if(typeof d==='string')d=await doc.getDestination(d);const idx=await doc.getPageIndex(d[0]);goPage(idx+1);if(innerWidth<900)toggleSide(false)}catch(e){}};el.appendChild(a);if(it.items&&l<2)add(it.items,l+1)});add(o,0)}
let thDone=false;
function buildThumbs(){if(thDone||!doc||$('#thl').hidden&&!$('#ol').hidden&&false)return;thDone=true;const el=$('#thl'),io=new IntersectionObserver(es=>es.forEach(async e=>{if(!e.isIntersecting)return;io.unobserve(e.target);const i=+e.target.dataset.i,pg=await doc.getPage(i+1),v0=pg.getViewport({scale:1}),s=130/v0.width,cv=document.createElement('canvas'),v=pg.getViewport({scale:s*(devicePixelRatio>1?2:1)});cv.width=v.width;cv.height=v.height;cv.style.width='130px';await pg.render({canvas:cv,canvasContext:cv.getContext('2d'),viewport:v}).promise;e.target.prepend(cv)}),{root:el,rootMargin:'400px'});
 for(let i=0;i<N;i++){const d=document.createElement('a');d.className='th';d.dataset.i=i;d.style.minHeight=Math.round(130*(sizes[0]?sizes[0][1]/sizes[0][0]:1.41))+'px';d.append(String(i+1));d.onclick=()=>{goPage(i+1);if(innerWidth<900)toggleSide(false)};el.appendChild(d);io.observe(d)};thCur()}
function thCur(){document.querySelectorAll('#thl .th').forEach(d=>d.classList.toggle('cur',+d.dataset.i===pageNo-1))}
/* búsqueda */
const nrm=s=>{let o='';for(const c of String(s).toLowerCase()){const d=c.normalize('NFD').replace(/[̀-ͯ]/g,'');o+=d.length===1?d:c}return o};
let texts=null,hits=[],hi=-1,Q='';
async function loadTexts(){if(texts)return texts;texts=[];for(let i=0;i<N;i++){const pg=await doc.getPage(i+1),c=await pg.getTextContent();texts.push(c.items.filter(x=>x.str).map(x=>x.str));if(i%10===0)$('#qc').textContent='Indexando… '+Math.round(i/N*100)+' %'}return texts}
function openSearch(){$('#sr').hidden=false;tbh();const q=$('#q');q.focus();q.select();const s=String(getSelection()||'').trim();if(s&&s.length<80){q.value=s;search()}}
function closeSearch(){$('#sr').hidden=true;Q='';hits=[];hi=-1;$('#qc').textContent='';tbh();document.querySelectorAll('.tl mark').forEach(m=>m.replaceWith(m.textContent));}
$('#fi').onclick=()=>$('#sr').hidden?openSearch():closeSearch();$('#qx').onclick=closeSearch;
let st=0;$('#q').oninput=()=>{clearTimeout(st);st=setTimeout(search,250)};
$('#q').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();step(e.shiftKey?-1:1)}};$('#qn').onclick=()=>step(1);$('#qp').onclick=()=>step(-1);
async function search(){Q=nrm($('#q').value.trim());hits=[];hi=-1;rendered&&Object.keys(rendered).forEach(i=>{if(rendered[i])hl(+i)});if(Q.length<2){$('#qc').textContent='';return}
 const T=await loadTexts();if(nrm($('#q').value.trim())!==Q)return;
 T.forEach((items,p)=>{let n=0;items.forEach(s=>{const t=nrm(s);let k=t.indexOf(Q);while(k>=0){hits.push({p:p,n:n++});k=t.indexOf(Q,k+Q.length)}})});
 if(!hits.length){$('#qc').textContent='Sin resultados';return}
 const cp=curPage()-1;hi=hits.findIndex(h=>h.p>=cp);if(hi<0)hi=0;show()}
function step(d){if(!hits.length)return;hi=(hi+d+hits.length)%hits.length;show()}
function show(){const h=hits[hi];$('#qc').textContent=(hi+1)+' / '+hits.length;goPage(h.p+1);const go=()=>{const m=box.children[h.p].querySelectorAll('mark')[h.n];if(m){document.querySelectorAll('mark.cur').forEach(x=>x.classList.remove('cur'));m.classList.add('cur');const r=m.getBoundingClientRect(),v=vw.getBoundingClientRect();if(r.top<v.top+60||r.bottom>v.bottom-60)vw.scrollTop+=r.top-v.top-v.height/2;return true}return false};
 let n=0;const t=setInterval(()=>{if(go()||++n>25)clearInterval(t)},120)}
function hl(i){const tl=box.children[i].querySelector('.tl');if(!tl)return;tl.querySelectorAll('mark').forEach(m=>m.replaceWith(m.textContent));tl.normalize();if(!Q)return;
 tl.querySelectorAll('span').forEach(sp=>{if(sp.children.length)return;const tx=sp.textContent,t=nrm(tx);if(t.length!==tx.length||t.indexOf(Q)<0)return;let out='',last=0,k=t.indexOf(Q);const e=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));while(k>=0){out+=e(tx.slice(last,k))+'<mark>'+e(tx.slice(k,k+Q.length))+'</mark>';last=k+Q.length;k=t.indexOf(Q,last)}sp.innerHTML=out+e(tx.slice(last))})}

$('#hp').onclick=()=>$('#help').hidden=false;$('#help').onclick=e=>{if(e.target.id==='help')$('#help').hidden=true};
if(!document.documentElement.requestFullscreen)$('#fs').hidden=true;$('#fs').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(()=>{})};
/* lectura en voz alta: voz de Gemini (vía el Worker, con caché en el dispositivo) y, si no está disponible, la voz del navegador */
const VOZ=[['Kore','Kore · firme'],['Puck','Puck · alegre'],['Charon','Charon · informativa'],['Aoede','Aoede · ligera'],['Fenrir','Fenrir · intensa'],['Leda','Leda · juvenil'],['Orus','Orus · seria'],['Zephyr','Zephyr · brillante'],['Sulafat','Sulafat · cálida'],['Achird','Achird · cercana']];
const T={max:3000,use:LS.g('pdf_ai')==='1',left:null,on:false,gen:0,paused:false,audio:null,ai:null,fb:'',voice:LS.g('pdf_voice')||'Kore',rate:+LS.g('pdf_rate')||1};
const APIU=(window.AUTH&&AUTH.cfg&&AUTH.cfg.apiUrl||'').replace(/\/$/,'');
async function aiOk(){if(T.ai!==null)return T.ai;try{const tk=await AUTH.accessToken(),r=await fetch(APIU+'/api/tts',{headers:{Authorization:'Bearer '+tk}});const j=r.ok?await r.json():{};T.ai=!!j.on;T.left=j.left}catch(e){T.ai=false}return T.ai}
async function sha(t){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t));return [...new Uint8Array(b)].slice(0,12).map(x=>x.toString(16).padStart(2,'0')).join('')}
async function aiAudio(text,voice){try{const cache=await caches.open('tts-v1'),req=new Request(location.origin+'/__tts/'+voice+'/'+await sha(text)),hit=await cache.match(req);if(hit)return{b:await hit.blob()};
  const tk=await AUTH.accessToken(),r=await fetch(APIU+'/api/tts',{method:'POST',headers:{Authorization:'Bearer '+tk,'Content-Type':'application/json'},body:JSON.stringify({text:text,voice:voice})});
  if(!r.ok){let m='';try{m=(await r.json()).error}catch(e){}return{e:m||('Error '+r.status),st:r.status}}T.left=r.headers.get('X-TTS-Left')!==null?+r.headers.get('X-TTS-Left'):T.left;const b=await r.blob();try{await cache.put(req,new Response(b,{headers:{'Content-Type':'audio/wav'}}))}catch(e){}return{b:b}}catch(e){return{e:'Sin conexión con el servidor de voz'}}}
async function pageText(p){const pg=await doc.getPage(p),c=await pg.getTextContent();return c.items.map(x=>x.str).join(' ').replace(/\s+/g,' ').replace(/[.·…]{4,}/g,' ').trim()}
function chunkText(t,max){const parts=t.match(/[^.!?;:]+[.!?;:]?\s*/g)||[t],out=[];let cur='';parts.forEach(x=>{if((cur+x).length>max){if(cur)out.push(cur.trim());cur=x}else cur+=x});if(cur.trim())out.push(cur.trim());return out}
async function* pieces(p){for(;p<=N;p++){const t=await pageText(p);if(t.length<4)continue;for(const c of chunkText(t,T.max))yield{p:p,t:c}}}
function playBlob(b){return new Promise(res=>{const a=new Audio(URL.createObjectURL(b));T.audio=a;a.playbackRate=T.rate;a.onended=a.onerror=()=>{URL.revokeObjectURL(a.src);T.audio=null;res()};a.play().catch(()=>{T.audio=null;res()})})}
function playSys(t){return new Promise(res=>{const v=speechSynthesis.getVoices().find(x=>/^es/i.test(x.lang)),u=new SpeechSynthesisUtterance(t);u.lang=v?v.lang:'es-ES';if(v)u.voice=v;u.rate=T.rate;u.onend=u.onerror=()=>res();speechSynthesis.speak(u)})}
function ttsBar(){let b=$('#ttsbar');if(!b){b=document.createElement('div');b.id='ttsbar';b.innerHTML='<span id="tts-st"></span><button id="tt-pp" title="Pausar / seguir">⏸</button><button id="tt-sp" title="Velocidad"></button><button id="tt-ai" title="Voz IA de Gemini (cuota diaria limitada) o voz del navegador"></button><select id="tt-vo" title="Voz IA">'+VOZ.map(v=>'<option value="'+v[0]+'">'+v[1]+'</option>').join('')+'</select><button id="tt-x" title="Detener">⏹</button>';document.body.appendChild(b);
 $('#tt-vo').value=T.voice;$('#tt-ai').onclick=()=>{T.use=!T.use;LS.s('pdf_ai',T.use?'1':'0');stopTTS();$('#tts').click()};$('#tt-vo').onchange=e=>{T.voice=e.target.value;LS.s('pdf_voice',T.voice)};
 $('#tt-sp').onclick=()=>{const L=[1,1.25,1.5,1.75,.85];T.rate=L[(L.indexOf(T.rate)+1)%L.length];LS.s('pdf_rate',T.rate);$('#tt-sp').textContent=T.rate+'×';if(T.audio)T.audio.playbackRate=T.rate};
 $('#tt-pp').onclick=()=>{T.paused=!T.paused;$('#tt-pp').textContent=T.paused?'▶':'⏸';if(T.audio){T.paused?T.audio.pause():T.audio.play()}else{T.paused?speechSynthesis.pause():speechSynthesis.resume()}};
 $('#tt-x').onclick=stopTTS}$('#tt-sp').textContent=T.rate+'×';$('#tt-ai').textContent=T.use?'🤖 IA':'🔈 Navegador';b.hidden=false;return b}
function stopTTS(){T.on=false;T.gen++;T.paused=false;try{speechSynthesis.cancel()}catch(e){}if(T.audio){try{T.audio.pause()}catch(e){}T.audio=null}$('#tts').classList.remove('on');$('#tts').textContent='🔊';const b=$('#ttsbar');if(b)b.hidden=true}
function ttsStatus(t){const e=$('#tts-st');if(e)e.textContent=t}
async function runTTS(){const tok=++T.gen;T.on=true;let ai=T.use&&await aiOk(),shown=0;const it=pieces(curPage());let cur=await it.next(),pre=null;
 ttsStatus(ai?'🤖 Voz IA'+(T.left!==null?' · quedan ~'+T.left+' hoy':''):'🔈 Voz del navegador');$('#tt-vo').hidden=!ai;
 while(!cur.done&&T.gen===tok){const x=cur.value;if(x.p!==shown){shown=x.p;goPage(x.p)}
  const nx=await it.next();let r=null;if(ai){r=await (pre||aiAudio(x.t,T.voice));pre=null;if(!r.e&&T.left!==null)ttsStatus('🤖 Voz IA · quedan ~'+T.left+' hoy');if(r.e){ai=false;$('#tt-vo').hidden=true;ttsStatus('🔈 Voz del navegador · '+r.e)}else if(!nx.done&&T.gen===tok){pre=aiAudio(nx.value.t,T.voice)}}
  if(T.gen!==tok)break;if(ai&&r&&r.b)await playBlob(r.b);else await playSys(x.t);cur=nx}
 if(T.gen===tok)stopTTS()}
$('#tts').onclick=()=>{if(T.on){stopTTS();return}if(!('speechSynthesis' in window)&&!APIU){alert('Tu navegador no admite lectura en voz alta');return}T.on=true;$('#tts').classList.add('on');$('#tts').textContent='⏹';ttsBar();runTTS()};
addEventListener('pagehide',()=>{try{speechSynthesis.cancel()}catch(e){}});
function tlink(d){const x=TL[CUR+d];if(!x||!PM[x.key])return null;return {t:'Bloque '+x.b+' · Tema '+x.t+' · '+x.title,u:'visor.html?f=pdf/'+KIND+'/'+PM[x.key][KIND]+'&p='+(d<0?'last':'1')}}
function tnav(){vw.querySelectorAll('.tnav').forEach(x=>x.remove());if(CUR<0)return;
 [[-1,'⏮ Tema anterior',true],[1,'Tema siguiente ⏭',false]].forEach(([d,l,first])=>{const k=tlink(d);if(!k)return;const a=document.createElement('a');a.className='tnav '+(first?'tn-prev':'tn-next');a.href=k.u;a.innerHTML='<b>'+l+'</b><small></small>';a.querySelector('small').textContent=k.t;
  if(first)vw.insertBefore(a,box);else vw.appendChild(a)});tbh()}
/* ===== Subrayados, notas y marcadores (se guardan por usuario y se sincronizan con el resto de notas) ===== */
const COL={y:['#ffd400','Amarillo'],g:['#46c878','Verde'],b:['#4f9bff','Azul'],p:['#ff5aa5','Rosa']};
const AK=(window.AUTH&&AUTH.key?AUTH.key:n=>n)('notes_pdf_'+F.replace(/[^\w.-]/g,'_'));
let A={};try{A=JSON.parse(LS.g(AK)||'{}')||{}}catch(e){A={}}
let syncT=0;function persist(){LS.s(AK,JSON.stringify(A));buildMarks();clearTimeout(syncT);syncT=setTimeout(()=>{try{if(window.SYNC&&SYNC.connected&&SYNC.connected())SYNC.syncNow().catch(()=>{})}catch(e){}},2500)}
const live=()=>Object.keys(A).filter(k=>A[k]&&!A[k].d).map(k=>Object.assign({id:k},A[k]));
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
function drawAnn(i){const w=box.children[i];if(!w)return;w.querySelectorAll('.hlay,.bmk').forEach(x=>x.remove());const items=live().filter(a=>a.p===i);if(!items.length)return;
 const L=document.createElement('div');L.className='hlay';
 items.filter(a=>a.k==='h').forEach(a=>{a.r.forEach((r,j)=>{const d=document.createElement('i');d.className='hr';d.style.cssText='left:'+r[0]*100+'%;top:'+r[1]*100+'%;width:'+r[2]*100+'%;height:'+r[3]*100+'%;background:'+(COL[a.c]||COL.y)[0];d.dataset.id=a.id;L.appendChild(d)});
  if(a.n){const r=a.r[0],m=document.createElement('b');m.className='hn';m.textContent='📝';m.dataset.id=a.id;m.style.cssText='left:'+Math.min(.96,(r[0]+r[2]))*100+'%;top:'+r[1]*100+'%';L.appendChild(m)}});
 const cv=w.querySelector('canvas');w.insertBefore(L,cv?cv.nextSibling:w.firstChild);
 if(items.some(a=>a.k==='b')){const b=document.createElement('div');b.className='bmk';b.title=items.filter(a=>a.k==='b').map(a=>a.l).filter(Boolean).join(' · ')||'Marcador';w.appendChild(b)}}
function redrawAll(){for(const i in rendered)if(rendered[i])drawAnn(+i)}
/* barra al seleccionar texto */
const sel=document.createElement('div');sel.id='seltb';sel.hidden=true;sel.innerHTML=Object.keys(COL).map(k=>'<button data-c="'+k+'" title="Subrayar · '+COL[k][1]+'" style="--c:'+COL[k][0]+'"></button>').join('')+'<button data-c="n" title="Subrayar y añadir nota">📝</button><button data-c="cp" class="cp" title="Copiar texto">⎘</button>';document.body.appendChild(sel);
sel.addEventListener('mousedown',e=>e.preventDefault());sel.addEventListener('touchstart',e=>e.preventDefault(),{passive:false});
function pageOf(node){const el=node&&(node.nodeType===1?node:node.parentElement);return el&&el.closest?el.closest('.pgw'):null}
function grab(){const s=getSelection();if(!s||s.isCollapsed||!s.rangeCount)return null;const r=s.getRangeAt(0),w=pageOf(r.startContainer);if(!w||!w.querySelector('.tl'))return null;
 const wr=w.getBoundingClientRect(),rs=[...r.getClientRects()].filter(q=>q.width>1&&q.height>1&&q.left<wr.right&&q.right>wr.left&&q.top<wr.bottom&&q.bottom>wr.top);if(!rs.length)return null;
 const out=[];rs.sort((a,b)=>a.top-b.top||a.left-b.left).forEach(q=>{const x=Math.max(0,(q.left-wr.left)/wr.width),y=(q.top-wr.top)/wr.height,wd=Math.min(1-x,q.width/wr.width),h=q.height/wr.height,l=out[out.length-1];
  if(l&&Math.abs(l[1]-y)<.004&&x<=l[0]+l[2]+.004){const nx=Math.max(l[0]+l[2],x+wd);l[0]=Math.min(l[0],x);l[2]=nx-l[0];l[3]=Math.max(l[3],h)}else out.push([x,y,wd,h])});
 return{i:+w.dataset.i,r:out.map(a=>a.map(v=>Math.round(v*1e4)/1e4)),t:String(s).replace(/\s+/g,' ').trim().slice(0,400),rect:r.getBoundingClientRect()}}
let selT=0;document.addEventListener('selectionchange',()=>{clearTimeout(selT);selT=setTimeout(()=>{const g=grab();if(!g||!g.t){sel.hidden=true;return}sel.hidden=false;const h=sel.offsetHeight,tp=g.rect.top-h-8;sel.style.top=Math.max(8,tp>60?tp:g.rect.bottom+(matchMedia('(pointer:coarse)').matches?44:10))+'px';sel.style.left=Math.max(8,Math.min(innerWidth-sel.offsetWidth-8,g.rect.left+g.rect.width/2-sel.offsetWidth/2))+'px'},220)});
sel.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const g=grab();if(!g)return;if(b.dataset.c==='cp'){navigator.clipboard&&navigator.clipboard.writeText(String(getSelection())).catch(()=>{});b.textContent='✔';setTimeout(()=>{b.textContent='⎘';sel.hidden=true},700);return}const id=newId(),c=b.dataset.c==='n'?'y':b.dataset.c;A[id]={k:'h',p:g.i,c:c,r:g.r,t:g.t,n:'',u:Date.now()};persist();getSelection().removeAllRanges();sel.hidden=true;drawAnn(g.i);if(b.dataset.c==='n')setTimeout(()=>pop(id),30)});
/* popover para editar un subrayado */
let pp=null;function closePop(){if(pp){pp.remove();pp=null}}
function pop(id){closePop();const a=A[id];if(!a||a.d)return;const w=box.children[a.p],wr=w.getBoundingClientRect(),r=a.r[0],d=document.createElement('div');d.id='annpop';
 d.innerHTML='<div class="ac">'+Object.keys(COL).map(k=>'<button data-c="'+k+'" class="'+(a.c===k?'on':'')+'" style="--c:'+COL[k][0]+'" title="'+COL[k][1]+'"></button>').join('')+'<button class="del" title="Borrar subrayado">🗑</button><button class="cl" title="Cerrar">✕</button></div><p class="qt">'+String(a.t||'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+'</p><textarea rows="3" placeholder="Escribe una nota…"></textarea><div class="ab"><button class="ok">Guardar nota</button></div>';
 document.body.appendChild(d);pp=d;const ta=d.querySelector('textarea');ta.value=a.n||'';
 const top=Math.min(innerHeight-d.offsetHeight-8,Math.max(56,wr.top+(r[1]+r[3])*wr.height+8)),left=Math.max(8,Math.min(innerWidth-d.offsetWidth-8,wr.left+r[0]*wr.width));d.style.top=top+'px';d.style.left=left+'px';
 d.querySelectorAll('.ac [data-c]').forEach(b=>b.onclick=()=>{a.c=b.dataset.c;a.u=Date.now();persist();drawAnn(a.p);d.querySelectorAll('.ac [data-c]').forEach(x=>x.classList.toggle('on',x===b))});
 d.querySelector('.ok').onclick=()=>{a.n=ta.value.trim();a.u=Date.now();persist();drawAnn(a.p);closePop()};
 d.querySelector('.del').onclick=()=>{if(!confirm('¿Borrar este subrayado y su nota?'))return;A[id]={d:1,u:Date.now(),p:a.p};persist();drawAnn(a.p);closePop()};d.querySelector('.cl').onclick=()=>{if(ta.value.trim()!==(a.n||'')){a.n=ta.value.trim();a.u=Date.now();persist();drawAnn(a.p)}closePop()};ta.focus()}
vw.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('#annpop'))return;const s=getSelection();if(s&&!s.isCollapsed)return;const n=e.target.closest('.hn');if(n){pop(n.dataset.id);return}
 const w=pageOf(e.target);if(!w){closePop();return}const wr=w.getBoundingClientRect(),x=(e.clientX-wr.left)/wr.width,y=(e.clientY-wr.top)/wr.height,i=+w.dataset.i;
 const f=live().find(a=>a.k==='h'&&a.p===i&&a.r.some(r=>x>=r[0]&&x<=r[0]+r[2]&&y>=r[1]&&y<=r[1]+r[3]));if(f)pop(f.id);else closePop()});
/* marcador de página */
function bmHere(){return live().find(a=>a.k==='b'&&a.p===curPage()-1)}
$('#bm').onclick=()=>{const b=bmHere();if(b){const l=prompt('Marcador de la página '+curPage()+' (vacío = quitar):',b.l||'');if(l===null)return;if(l.trim()===''){A[b.id]={d:1,u:Date.now(),p:b.p}}else{A[b.id].l=l.trim();A[b.id].u=Date.now()}}
 else{const l=prompt('Marcador en la página '+curPage()+' (nombre opcional):','');if(l===null)return;A[newId()]={k:'b',p:curPage()-1,l:l.trim(),u:Date.now()}}persist();drawAnn(curPage()-1)};
/* pestaña Marcas */
let flt='';
function buildMarks(){const el=$('#mk');if(!el)return;const items=live().filter(a=>!flt||a.k==='b'&&flt==='m'||a.k==='h'&&a.c===flt).sort((a,b)=>a.p-b.p||((a.r||[[0,0]])[0][1]-(b.r||[[0,0]])[0][1]));
 const nb=live().length;$('#mkc').textContent=nb?nb:'';
 el.innerHTML='<div class="flt">'+['',...Object.keys(COL),'m'].map(k=>'<button data-f="'+k+'" class="'+(flt===k?'on':'')+'"'+(COL[k]?' style="--c:'+COL[k][0]+'" title="'+COL[k][1]+'"':'')+'>'+(k===''?'Todo':k==='m'?'🔖':'')+'</button>').join('')+'<button class="cp" title="Copiar todo como texto">📋</button></div>'+(items.length?'':'<p class="none">Selecciona texto del PDF para subrayarlo con colores y añadir notas. Usa 🔖 para marcar páginas.</p>')+
  items.map(a=>'<div class="mi" data-id="'+a.id+'"><span class="sw" style="background:'+(a.k==='b'?'var(--ac)':COL[a.c][0])+'"></span><div class="mb"><b>Pág. '+(a.p+1)+'</b>'+(a.k==='b'?' 🔖 '+esc(a.l||'Marcador'):'<br>'+esc((a.t||'').slice(0,160))+(a.n?'<div class="mn">📝 '+esc(a.n)+'</div>':''))+'</div><button class="x" title="Borrar">🗑</button></div>').join('');
 el.querySelectorAll('.flt [data-f]').forEach(b=>b.onclick=()=>{flt=b.dataset.f;buildMarks()});
 el.querySelector('.cp').onclick=()=>{const t=live().sort((a,b)=>a.p-b.p).map(a=>'Pág. '+(a.p+1)+(a.k==='b'?' · Marcador: '+(a.l||''):': «'+a.t+'»'+(a.n?'\n   Nota: '+a.n:''))).join('\n');navigator.clipboard&&navigator.clipboard.writeText(t).then(()=>{el.querySelector('.cp').textContent='✔'})};
 el.querySelectorAll('.mi').forEach(m=>{const a=A[m.dataset.id];m.querySelector('.mb').onclick=()=>{goPage(a.p+1,a.r?a.r[0][1]*box.children[a.p].offsetHeight-40:0);if(innerWidth<900)toggleSide(false);if(a.k==='h')setTimeout(()=>pop(m.dataset.id),400)};
  m.querySelector('.x').onclick=()=>{if(!confirm('¿Borrar?'))return;A[m.dataset.id]={d:1,u:Date.now(),p:a.p};persist();drawAnn(a.p)}})}
function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
/* arranque */
try{doc=await pdfjs.getDocument({url:F}).promise;N=doc.numPages;const p1=await doc.getPage(1),b=p1.getViewport({scale:1});sizes[0]=[b.width,b.height];
 msg.remove();$('#pt').textContent='/ '+N;$('#pn').max=N;
 for(let i=0;i<N;i++){const d=document.createElement('div');d.className='pgw';d.dataset.i=i;box.appendChild(d)}
 tbh();layout();tnav();
 let pos=null;try{pos=JSON.parse(LS.g(KEY))}catch(e){}const want=P.get('p')==='last'?N:+P.get('p')||0;
 if(want)goPage(want);else if(pos&&pos.p>1){goPage(pos.p,pos.o*box.children[pos.p-1].offsetHeight)}
 visible();onScroll(true);buildOutline();buildMarks();window.addEventListener('storage',e=>{if(e.key===AK){try{A=JSON.parse(e.newValue||'{}')||{}}catch(x){}redrawAll();buildMarks()}});
 let rt=0;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(()=>{tbh();relayoutKeep(curPage())},200)});
 /* tamaños reales de las páginas (por si hay mezcla de formatos) */
 (async()=>{for(let i=1;i<N&&i<400;i++){const pg=await doc.getPage(i+1),v=pg.getViewport({scale:1});if(Math.abs(v.width-sizes[0][0])>1||Math.abs(v.height-sizes[0][1])>1){sizes[i]=[v.width,v.height];const d=box.children[i];d.style.width=Math.round(v.width*sc())+'px';d.style.height=Math.round(v.height*sc())+'px'}}})();
}catch(e){console.error(e);msg.innerHTML='No se pudo abrir el PDF. <a href="'+F+'">Abrir el archivo directamente</a>'}
