// Shows which block each template draws, and the adapt rules (LONG, all, Q).
// Reference only: rebuild this as React components.
var E=function(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;')},Q=function(s){var n=s.length;return n<=30?1:n<=55?.72:.52},
HD=function(t,s,i){return '<'+t+(i?' id="'+i+'"':'')+' style="--q:'+Q(s)+'">'+E(s)+'</'+t+'>'},
PIC=function(m,c){return '<img class="'+(c||'')+'" src="'+IM[m[0]]+'" alt="'+E(m[1])+'">'};
function nav(S){return '<nav aria-label="Main"><span class="mk" aria-hidden="true"></span>'+S.nav.map(function(n){return '<a href="#'+(n[1]==null?'':'s'+n[1])+'">'+E(n[0])+'</a>'}).join('')+'<div class="mo-w" hidden><button type="button" class="mo-b" aria-expanded="false">More</button><div class="mo-l" hidden></div></div></nav>'}
function form(f,b){return '<form onsubmit="return false">'+f.map(function(x,i){return '<label for="f'+i+'">'+E(x[0])+'</label>'+(x[1]==='area'?'<textarea id="f'+i+'" rows="4"></textarea>':'<input id="f'+i+'" type="'+x[1]+'">')}).join('')+'<button type="submit">'+E(b)+'</button></form>'}
function table(s){var w=s.head&&s.head.length>3;return (w?'<div class="tw" role="region" tabindex="0" aria-label="'+E(s.t)+'">':'')+'<table class="'+(w?'wd':'')+'"><thead'+(w?'':' class="sr"')+'><tr>'+s.head.map(function(h){return '<th scope="col">'+E(h)+'</th>'}).join('')+'</tr></thead><tbody>'+s.rows.map(function(r){return '<tr'+(r.d?' data-d="'+r.d+'"':'')+'>'+(r.c||r).map(function(c,i){return i?'<td>'+E(c)+'</td>':'<th scope="row">'+E(c)+'</th>'}).join('')+'</tr>'}).join('')+'</tbody></table>'+(w?'</div>':'')}
var P=function(a){return a.map(function(x){return '<p>'+E(x)+'</p>'}).join('')},cap=function(i,t){return '<'+(t||'h3')+'>'+E(i.t)+'</'+(t||'h3')+'><p>'+E(i.d)+'</p>'+(i.p?'<p class="pr">'+E(i.p)+'</p>':'')},
BT=function(s){return s.b?'<a class="bt" href="#s'+s.to+'">'+E(s.b)+'</a>':''},AD=function(S){return S.addr?'<address>'+S.addr.map(E).join('<br>')+'</address>':''},
FT=function(S,c){return '<footer class="ft '+c+'"><p class="fn">'+E(S.name)+'</p>'+AD(S)+'<p>'+S.legal.map(function(l,i){return i?'<a href="#">'+E(l)+'</a>':E(l)}).join(' ')+'</p></footer>'};
var LONG=function(S){return S.name.length>20};
function render(t,S){var sec=S.sec,ph=sec.filter(function(s){return s.k==='items'&&s.i.every(function(x){return x.m})}).length,lg=LONG(S)?' long':'',o='';
 sec.forEach(function(s,i){var id=' id="s'+i+'"',all=s.k==='items'&&s.i.every(function(x){return x.m});
 if(t==='A'){
  if(s.k==='hero')o+=s.m?'<section class="pn p1"'+id+'>'+HD('h1',s.t)+'<div class="lo"><div>'+P(s.p)+BT(s)+'</div>'+PIC(s.m,'i-hero')+'</div></section>':'<section class="pn p1 np"'+id+'>'+HD('h1',s.t)+'<div class="nx">'+P(s.p)+BT(s)+'</div></section>';
  if(s.k==='items')o+=all&&s.i.length>1&&s.i.length<5?'<section class="pn p2"'+id+' aria-label="'+E(s.t)+'"><figure class="big">'+PIC(s.i[0].m)+'<figcaption>'+cap(s.i[0],'h2')+'</figcaption></figure><div class="rows">'+s.i.slice(1).map(function(x){return '<article>'+PIC(x.m)+'<div>'+cap(x,'h2')+'</div></article>'}).join('')+'</div></section>':'<section class="pn pl"'+id+'>'+HD('h2',s.t)+'<div class="li">'+s.i.map(function(x){return '<article>'+cap(x)+'</article>'}).join('')+'</div></section>';
  if(s.k==='table')o+='<section class="pn '+(s.head.length>3?'pw':'p3')+'"'+id+'>'+HD('h2',s.t)+table(s)+(s.head.length>3?'':AD(S))+'</section>';
  if(s.k==='text')o+='<section class="pn pt"'+id+'>'+HD('h2',s.t)+'<div class="pg">'+P(s.p)+'</div></section>';
  if(s.k==='form')o+='<section class="pn p4'+(s.m?'':' nf')+'"'+id+'>'+(s.m?'<div class="fm">'+HD('h2',s.t)+form(s.f,s.b)+'</div>'+PIC(s.m):HD('h2',s.t)+form(s.f,s.b))+'</section>'}
 if(t==='B'){
  if(s.k==='hero')o+='<section'+id+(s.m?'':' class="nh"')+'>'+(s.m?'<div class="cur hero">'+PIC(s.m,'i-hero')+'</div>':'')+'<div class="tx">'+HD('h1',s.t)+'<div>'+P(s.p)+BT(s)+'</div></div></section>';
  if(s.k==='items')o+=all?'<section class="gr"'+id+' aria-label="'+E(s.t)+'">'+s.i.map(function(x,n){return '<article class="g'+n%4+'"><div class="cur">'+PIC(x.m)+'</div><div class="ln"><h2>'+E(x.t)+'</h2>'+(x.p?'<p class="pr">'+E(x.p)+'</p>':'')+'</div><p>'+E(x.d)+'</p></article>'}).join('')+'</section>':'<section class="bl"'+id+'>'+HD('h2',s.t)+'<div class="li">'+s.i.map(function(x){return '<article>'+cap(x)+'</article>'}).join('')+'</div></section>';
  if(s.k==='table')o+='<section class="hr'+(s.head.length>3?' full':'')+'"'+id+'>'+HD('h2',s.t)+table(s)+'</section>';
  if(s.k==='text')o+='<section class="bt2"'+id+'>'+HD('h2',s.t)+'<div class="pg">'+P(s.p)+'</div></section>';
  if(s.k==='form')o+='<section class="or"'+id+'>'+HD('h2',s.t)+form(s.f,s.b)+'</section>'}
 if(t==='C'){
  if(s.k==='hero')o+=(s.m?PIC(s.m,'i-hero wide'):'')+'<section class="in'+(s.m?'':' ni')+'"'+(id)+'>'+HD('h1',s.t)+'<div>'+P(s.p)+BT(s)+'</div></section>';
  if(s.k==='items')o+='<section class="sw'+(all?'':' solo')+'"'+id+'>'+(all?'<div class="pic" aria-hidden="true">'+s.i.map(function(x){return '<img src="'+IM[x.m[0]]+'" alt="">'}).join('')+'</div>':HD('h2',s.t))+'<div class="ls">'+s.i.map(function(x){return '<article>'+(all?PIC(x.m,'mo'):'')+cap(x,all?'h2':'h3')+'</article>'}).join('')+'</div></section>';
  if(s.k==='table')o+='<section class="hr'+(s.head.length>3?' full':'')+'"'+id+'>'+HD('h2',s.t)+table(s)+'</section>';
  if(s.k==='text')o+='<section class="ct"'+id+'>'+HD('h2',s.t)+'<div class="pg">'+P(s.p)+'</div></section>';
  if(s.k==='form')o+='<section class="or"'+id+'><div>'+HD('h2',s.t)+AD(S)+'</div>'+form(s.f,s.b)+'</section>'}});
 var L='<a class="logo" href="#s0">'+(t==='C'?'<span>'+E(S.name)+'</span>':E(S.name))+'</a>';
 return '<div class="tpl'+lg+(S.nav.length>7?' many':'')+'" id="'+t+'">'+(t==='A'?'<header class="fb">'+L+nav(S)+'</header><main>'+o+'</main>'+FT(S,'')+'</div>':t==='B'?'<header class="sb">'+L+nav(S)+AD(S)+'</header><div class="bm"><main>'+o+'</main>'+FT(S,'')+'</div></div>':'<header class="mh">'+L+nav(S)+'</header><div class="sp"></div><main>'+o+'</main>'+FT(S,'')+'</div>')}
