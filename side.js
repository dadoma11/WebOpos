/* Panel lateral con el trozo del temario donde está la respuesta (Examínate, modo práctica y repaso). */
(function(){
var cache={},panel=null,curQ=null,VTQ=[];
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function norm(s){return String(s||'').toLowerCase().replace(/\s+/g,' ').trim()}
function words(s){var o={};norm(s).split(/[^a-záéíóúñü0-9]+/).forEach(function(w){if(w.length>3)o[w]=1});return Object.keys(o)}
function load(k){if(cache[k])return cache[k];return cache[k]=fetch('t/'+k+'.html').then(function(r){if(!r.ok)throw 0;return r.text()}).then(function(t){return new DOMParser().parseFromString(t,'text/html')})}
function tops(main){return Array.prototype.filter.call(main.children,function(n){return !/^(SCRIPT|STYLE)$/.test(n.tagName)&&!n.classList.contains('crumb')&&n.tagName!=='H1'&&!n.classList.contains('bar')&&!n.classList.contains('pn')&&!n.classList.contains('mynote')})}
/* Busca el bloque que mejor encaja: primero por trozos literales del temario (q.d) y si no por palabras clave */
function locate(main,q){var cands=Array.prototype.slice.call(main.querySelectorAll('p,li,tr,.box')).filter(function(n){return !n.closest('.mynote,.bar')});
 var d=norm(q.d),chunks=[];if(d.length>25){for(var i=0;i<Math.min(d.length-20,260);i+=20)chunks.push(d.substr(i,28))}
 var best=null,bs=0;
 if(chunks.length){cands.forEach(function(n){var t=norm(n.textContent),sc=0;chunks.forEach(function(c){if(t.indexOf(c)>=0)sc++});if(sc>bs||(sc===bs&&sc>0&&best&&t.length<norm(best.textContent).length)){bs=sc;best=n}})}
 if(bs>=1)return best;
 var w=words(q.q+' '+(q.o?q.o[q.c]:'')+' '+(q.d||'')+' '+(q.dh||''));bs=0;best=null;
 cands.forEach(function(n){var t=' '+norm(n.textContent)+' ',sc=0;w.forEach(function(x){if(t.indexOf(x)>=0)sc++});if(n.classList.contains('box'))sc*=.9;if(sc>bs){bs=sc;best=n}});
 return bs>=2?best:null}
function build(dom,q){var main=dom.querySelector('main.doc');if(!main)return null;var hit=locate(main,q),all=tops(main),ti=-1;
 var h1=(main.querySelector('h1')||{}).textContent||'',cr=(main.querySelector('.crumb')||{}).textContent||'';
 if(hit){var t=hit;while(t&&t.parentNode!==main)t=t.parentNode;ti=all.indexOf(t)}
 var from=0,to=Math.min(all.length-1,14),h2='',h3='';
 if(ti>=0){var hs=ti;for(var i=ti;i>=0;i--){if(/^H[23]$/.test(all[i].tagName)){hs=i;break}if(i===0)hs=0}
  for(i=ti;i>=0;i--){if(all[i].tagName==='H2'){h2=all[i].textContent;break}}for(i=ti;i>=0;i--){if(all[i].tagName==='H3'){h3=all[i].textContent;break}if(all[i].tagName==='H2')break}
  var lvl=all[hs]&&all[hs].tagName==='H2'?2:3,end=all.length-1;for(i=ti+1;i<all.length;i++){var tg=all[i].tagName;if(tg==='H2'||(lvl===3&&tg==='H3')){end=i-1;break}}
  from=Math.max(hs,ti-8);to=Math.min(end,Math.max(ti+10,hs+14));if(to<ti)to=ti}
 var box=document.createElement('div');
 for(var j=from;j<=to;j++){var c=all[j].cloneNode(true);box.appendChild(c)}
 Array.prototype.forEach.call(box.querySelectorAll('[id],[data-nid]'),function(n){n.removeAttribute('id');n.removeAttribute('data-nid')});
 Array.prototype.forEach.call(box.querySelectorAll('.mynote,.nb,button,script'),function(n){n.remove()});
 var mark=null;if(hit&&ti>=0){var idx=Array.prototype.indexOf.call(all[ti].querySelectorAll('*'),hit);var cl=box.children[ti-from];if(cl){mark=(hit===all[ti])?cl:cl.querySelectorAll('*')[idx]||cl;var m2=mark.closest('li,tr,.box,p')||mark;m2.classList.add('vt-hit');mark=m2}}
 return {html:box.innerHTML,hit:!!mark,crumb:cr,title:h1,h2:h2,h3:h3}}
function ensure(){if(panel)return panel;panel=document.createElement('aside');panel.id='vtp';panel.setAttribute('aria-label','Temario');document.body.appendChild(panel);
 document.addEventListener('keydown',function(e){if(e.key==='Escape'&&panel&&panel.classList.contains('on'))close()});return panel}
function close(){if(!panel)return;panel.classList.remove('on');document.body.classList.remove('vt-on');curQ=null}
function open(q){ensure();curQ=q;panel.className='on';document.body.classList.add('vt-on');
 panel.innerHTML='<div class="vth"><b>📖 Temario</b><button class="vtx" aria-label="Cerrar">✕</button></div><div class="vtb"><p class="sub">Buscando en el temario…</p></div>';
 panel.querySelector('.vtx').onclick=close;
 load(q.k).then(function(dom){if(curQ!==q)return;var r=build(dom,q),link='t/'+q.k+'.html?buscar='+encodeURIComponent(q.q+' '+q.o[q.c]);
  if(!r){panel.querySelector('.vtb').innerHTML='<p class="sub">No he podido localizar el pasaje exacto. <a href="'+link+'" target="_blank" rel="noopener">Abrir el tema completo ↗</a></p>';return}
  panel.querySelector('.vth').innerHTML='<b>📖 '+esc(r.crumb||'Temario')+'</b><span class="vts"><a href="'+link+'" target="_blank" rel="noopener" title="Abrir el tema completo">Tema completo ↗</a><button class="vtx" aria-label="Cerrar">✕</button></span>';
  panel.querySelector('.vtx').onclick=close;
  panel.querySelector('.vtb').innerHTML='<div class="vtt">'+esc(r.title)+'</div>'+(r.h2?'<div class="vtp">'+esc(r.h2)+(r.h3?' › '+esc(r.h3):'')+'</div>':'')+(r.hit?'':'<p class="sub">No localicé el párrafo exacto; te muestro el inicio del tema.</p>')+'<div class="doc">'+r.html+'</div>';
  var h=panel.querySelector('.vt-hit');if(h)setTimeout(function(){h.scrollIntoView({block:'center',behavior:'smooth'})},60)
 }).catch(function(){if(curQ!==q)return;panel.querySelector('.vtb').innerHTML='<p class="sub">No se pudo cargar el temario (¿sin conexión?).</p>'})}
window.VT={open:open,close:close,
 /* botón para pintar en las tarjetas de feedback */
 btn:function(q,label,peek){VTQ.push(q);return '<button type="button" class="vt" data-vt="'+(VTQ.length-1)+'"'+(peek?' data-peek="1"':'')+'>'+(label||'📖 Consulta el temario')+'</button>'},
 sync:function(q){if(curQ&&curQ!==q)close()}};
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('button.vt[data-vt]');if(!b)return;e.preventDefault();var q=VTQ[+b.dataset.vt];if(q){if(b.dataset.peek&&window.VT.onPeek)window.VT.onPeek(q);open(q)}});
})();
