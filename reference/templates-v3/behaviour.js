// Scroll animations, active link and the More button. K is only the preview bar height: use 0.
(function(){
var d=document,H=d.documentElement,$=function(s,r){return [].slice.call((r||d).querySelectorAll(s))};H.classList.add('js');
var calm=matchMedia('(prefers-reduced-motion:reduce)'),K=52,cur=document.documentElement.dataset.t||'A',pair={A:'1',B:'2',C:'3'};
var site='bakery',box=d.getElementById('box');

function more(){var n=box.querySelector('nav'),w=n.querySelector('.mo-w'),l=w.querySelector('.mo-l'),b=w.querySelector('.mo-b');$('a',l).forEach(function(a){n.insertBefore(a,w)});w.hidden=true;l.hidden=true;b.setAttribute('aria-expanded','false');
 var side=cur==='B'&&!small;if(side)return;
 var bad=function(){var lo=box.querySelector('.logo').getBoundingClientRect(),v=$('a',n).filter(function(a){return a.parentNode===n}),e=(w.hidden?v[v.length-1]:w).getBoundingClientRect(),f=v[0].getBoundingClientRect();return e.right>H.clientWidth-(cur==='A'?14:cur==='C'?(small?19:H.clientWidth*.04-1):4)||f.left<4||(cur==='C'&&!small&&(LONG(SITES[site])?f.left<lo.right+24:f.left<H.clientWidth*.04+230))||(cur==='A'&&f.left<lo.right)||(!(cur==='C'&&small)&&n.scrollWidth>n.clientWidth+1)};
 var g=0;while(bad()&&g++<20){w.hidden=false;var v=$('a',n).filter(function(a){return a.parentNode===n});if(v.length<2)break;l.insertBefore(v[v.length-1],l.firstChild)}}
function wire(){var day=String(new Date().getDay());$('tr[data-d]').forEach(function(r){if(r.dataset.d.indexOf(day)>-1)r.className='now'});
 var b=box.querySelector('.mo-b'),l=box.querySelector('.mo-l');b.onclick=function(){l.hidden=!l.hidden;b.setAttribute('aria-expanded',String(!l.hidden))};
 box.querySelector('nav').onkeydown=function(e){if(e.key==='Escape'&&!l.hidden){l.hidden=true;b.setAttribute('aria-expanded','false');b.focus()}};links()}

function col(c){H.dataset.c=c;$('[data-c]',d.querySelector('.cs')).forEach(function(b){b.setAttribute('aria-pressed',b.dataset.c===c)})}
function fnt(f){H.dataset.f=f;$('.fs button').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.f===f)})}
function tpl(t,keep){cur=t;box.innerHTML=render(t,SITES[site]);oldP=-1;wire();$('[data-t]').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.t===t)});if(!keep){col(pair[t]);fnt(pair[t])}scrollTo(0,0);$('.cur').forEach(function(c){c.classList.remove('on')});size();requestAnimationFrame(function(){requestAnimationFrame(tick)});if(d.fonts)d.fonts.ready.then(function(){size();tick()})}
var full=64,sc=1,small=false,min=64;
function size(){small=innerWidth<=640;K=small?136:52;
 $('#A .pn').forEach(function(p){p.style.top=Math.min(K,innerHeight-p.offsetHeight)+'px'});
 if(!box.firstChild)return;more();if(cur==='C'&&LONG(SITES[site])){min=full=small?88:64;sc=1;d.querySelector('.sp').style.height=min+'px'}else if(cur==='C'){var l=d.querySelector('.mh .logo'),s=l.firstChild;l.style.transform='none';var w=s.getBoundingClientRect().width,pad=small?20:innerWidth*.04;sc=(H.clientWidth-pad*2)/w;min=small?88:64;full=calm.matches?min:(small?22*sc+84:64+22*sc+34);d.querySelector('.sp').style.height=full+'px'}}
function mark(nav,a){var m=nav.querySelector('.mk');if(!m||!a)return;m.style.width=a.offsetWidth+'px';m.style.height=a.offsetHeight+'px';m.style.transform='translate('+a.offsetLeft+'px,'+a.offsetTop+'px)'}
var oldP=-1;
function tick(){var T=d.getElementById(cur);if(!T)return;var nav=T.querySelector('nav'),links=$('a',nav),best=links[0],line=K+innerHeight*.42;
 links.forEach(function(a){var s=a.hash.length>1&&d.getElementById(a.hash.slice(1));if(s&&s.getBoundingClientRect().top<=line)best=a});
 if(scrollY+innerHeight>=H.scrollHeight-4)best=links.filter(function(a){return a.hash.length>1}).pop();
 links.forEach(function(a){a===best?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current')});nav.querySelector('.mo-w').classList.toggle('on',best.parentNode!==nav);mark(nav,best.parentNode===nav?best:nav.querySelector('.mo-w'));
 if(cur==='B')$('#B .cur').forEach(function(c){if(c.getBoundingClientRect().top<innerHeight*.86)c.classList.add('on')});
 if(cur==='C'){var h=Math.max(min,full-scrollY),q=full===min?1:(full-h)/(full-min),k=sc+(1-sc)*q,y0=small?18:66,y1=small?14:21;
  d.querySelector('.mh').style.height=h+'px';if(!LONG(SITES[site]))d.querySelector('.mh .logo').style.transform='translateY('+(y0+(y1-y0)*q)+'px) scale('+k+')';
  var ar=$('.ls article'),b=0,m=1e9;ar.length&&ar.forEach(function(x,i){var r=x.getBoundingClientRect(),v=Math.abs(r.top+r.height/2-(innerHeight+K+64)/2);if(v<m){m=v;b=i}});
  if(b!==oldP||!d.querySelector('.pic .on')){var im=$('.pic img');im.forEach(function(x,i){x.classList.remove('was');if(i===oldP)x.classList.add('was');x.classList.toggle('on',i===b)});ar.forEach(function(x,i){x.classList.toggle('on',i===b)});oldP=b}}}
var on=false;function rq(){if(!on){on=true;requestAnimationFrame(function(){on=false;tick()})}}
addEventListener('scroll',rq,{passive:true});addEventListener('resize',function(){size();rq()});
$('[data-t]').forEach(function(b){b.onclick=function(){tpl(b.dataset.t)}});$('.fs button').forEach(function(b){b.onclick=function(){fnt(b.dataset.f);size();tick();setTimeout(function(){size();tick()},80)}});$('.cs button').forEach(function(b){b.onclick=function(){col(b.dataset.c)}});
function links(){$('.tpl a[href^="#"]').forEach(function(a){a.onclick=function(e){e.preventDefault();var lm=box.querySelector('.mo-l');if(!lm.hidden)box.querySelector('.mo-b').click();var s=d.getElementById(a.hash.slice(1)),y;if(!s)return;
 if(cur==='A'){y=0;var p=$('#A .pn');for(var i=0;i<p.length&&p[i]!==s;i++)y+=p[i].offsetHeight}
 else{y=s.getBoundingClientRect().top+scrollY-K-(cur==='C'?min:(small?s.closest('.tpl').querySelector('.sb').offsetHeight:0));if(a.hash==='#s0')y=0}
 scrollTo({top:y,behavior:calm.matches?'auto':'smooth'})}})}
d.getElementById('st').onchange=function(){site=this.value;tpl(cur,true)};
(d.fonts?Promise.all(['Archivo','Bricolage','RSerif','Instrument'].map(function(f){return d.fonts.load('700 20px '+f)})):Promise.resolve()).then(function(){tpl('A')});addEventListener('load',function(){size();tick()});
})();
