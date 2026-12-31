/* Card page: "What it sells for" (sales) and "For sale now" (the shop). Card page redesign, David Dec 22 2026.
   build_pages.py writes both sections into the page (last 5 sales, rough ranges by grade) so Google and visitors
   without scripts see them; this file fills in the rest:
     sales   card_page_sales() (db/155): signed out = newest 5 + the total count, members = every sale + estimates.
     shop    card_listings(): active eBay listings, free for everyone, refreshed by collect-sales.
   One pick drives everything: version (foil), edition, then grade or condition. Sales, chart and shop follow it.
   window.joninEd() still answers "which edition is picked" for the Want button.
   Sales rows also carry the matching copy for sale now (buyNow, David Dec 26 2026).
   PLACEHOLDERS for David: ROWS and TILES shown first, BUY_MAX, CHART_MIN, NEW_DAYS, DEAL (how far under the estimate counts as
   "below recent"), wording. */
(function(){
  var SUPA='https://cfzpayanhvvqtkuqfgof.supabase.co',KEY='sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe',TK='sb-cfzpayanhvvqtkuqfgof-auth-token';
  var EPNB='mkevt=1&mkcid=1&mkrid=711-53200-19255-0&campid=5339262225&toolid=10001&customid=';   // same tags as build_pages.py epn()
  var ROWS=8,TILES=8,SLABS=4 /* PLACEHOLDER */,CHART_MIN=3,NEW_DAYS=2,DEAL=0.95,GDEAL=0.75,BUY_MAX=3;
  var sec=document.getElementById('sales'),shop=document.getElementById('buy');if(!sec||!shop||!document.querySelector('.cp5'))return;
  var body=sec.querySelector('[data-slb]'),hint=sec.querySelector('[data-slh]'),shead=shop.querySelector('[data-shh]'),sbody=shop.querySelector('[data-shb]'),slab=shop.querySelector('.fslabc');
  var id=sec.getAttribute('data-card'),cslug=sec.getAttribute('data-slug'),name=sec.getAttribute('data-name')||'';
  function js(k,d){try{return JSON.parse(sec.getAttribute(k)||'')||d}catch(_){return d}}
  var PR=js('data-prints',[]),EDS=js('data-eds',[]),BANDS=js('data-sold',{}),multiP=PR.length>1,multiE=EDS.length>1,multi=multiP||multiE;
  var RAW={NM:'Raw NM',LP:'Raw LP',MP:'Raw MP',HP:'Raw HP',DMG:'Raw damaged','?':'Raw, no condition',raw:'Raw'},CO=['NM','LP','MP','HP','DMG','?'];
  var GO=['PSA','BGS','CGC','SGC','TAG'];
  var FOREIGN=/(french|fran[cç]ais|japanese|japan|german|deutsch|italian|spanish|espa[nñ]ol|korean|chinese)/i;
  var D=null,L=null,photos={},st={v:'all',ed:'all',g:'all',all:false,more:false,tab:'',sel:''};

  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function usd(n){n=+n;return '$'+n.toLocaleString('en-US',n%1?{minimumFractionDigits:2,maximumFractionDigits:2}:{})}
  function r0(n){n=+n;return n<20?usd(Math.round(n*100)/100):'$'+Math.round(n).toLocaleString('en-US')}
  function k0(n){n=+n;return n>=10000?'$'+(n/1000).toFixed(1).replace(/\.0$/,'')+'k':r0(n)}
  var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function day(d,y){var p=String(d).split('-');return MON[p[1]-1]+' '+(+p[2])+(y?', '+p[0]:'')}
  function ms(d){return Date.parse(d+'T12:00:00Z')}
  function isRaw(k){return !!RAW[k]}
  function nm(k){return RAW[k]||k}
  function plabel(p){for(var i=0;i<PR.length;i++)if(PR[i][0]===p)return PR[i][1];return p||'Foil not listed'}
  function ver(x){var a=[];if(multiP)a.push(x.p?plabel(x.p):'Foil not listed');if(multiE)a.push(x.e||'edition not listed');return a.join(' · ')}
  function pn(n,w,m){return n.toLocaleString('en-US')+' '+(n===1?w:m||w+'s')}
  // One-foil and one-edition cards: ignore what a listing or sale says about it, so nothing splits on a blank.
  function np(p){p=p==='?'?'':p||'';return multiP?p:''}
  function ne(e){e=e==='?'?'':e||'';return multiE?e:''}
  function gk(gr,g,cond){return !gr||gr==='Raw'?cond||'?':(gr+' '+(g||'')).trim()}
  function look(k){return /^(PSA|BGS|CGC|SGC|TAG) 10$/.test(k)?'gold':isRaw(k)?'raw':'slab'}
  function order(a,b){if(isRaw(a)!==isRaw(b))return isRaw(a)?1:-1;if(isRaw(a))return CO.indexOf(a)-CO.indexOf(b);
    var x=a.split(' '),y=b.split(' '),i=GO.indexOf(x[0]),j=GO.indexOf(y[0]);return (i<0?9:i)-(j<0?9:j)||(parseFloat(y[1])||0)-(parseFloat(x[1])||0)}
  function is(k,x){return k==='all'||x===k||(k==='raw'&&isRaw(x))}
  function okv(x,v,e){v=v||st.v;e=e||st.ed;return (v==='all'||x.p===v)&&(e==='all'||x.e===e)}
  function thumb(u,s){return /^https:\/\/i\.ebayimg\.com\//.test(u||'')?u.replace(/s-l\d+\./,'s-l'+s+'.'):u}
  // No photo of the copy (David, Dec 22 2026): show Jonin's own scan of that version, else the card's main scan, tagged
  // "Stock" so nobody takes it for the copy that sold. "No photo" only when the card has no scan at all.
  var SCAN=(function(){var i=document.querySelector('.cp5 .art img');return i?i.src:''})();
  function stock(p,s){var u=photos[p]||SCAN;return u?'<img src="'+esc(u)+'" alt="Stock image of the card" data-stk loading="lazy" decoding="async"><em>'+(s>225?'Stock image':'Stock')+'</em>':'<i>No photo</i>'}
  function pic(u,s,alt,p){return u?'<img src="'+esc(thumb(u,s))+'" alt="'+esc(alt||'')+'" data-p="'+esc(p||'')+'" data-s="'+s+'" loading="lazy" decoding="async">':stock(p,s)}
  // A photo that no longer loads (old eBay listings) turns into the stock image too.
  document.addEventListener('error',function(e){var t=e.target;if(t&&t.tagName==='IMG'&&t.closest&&t.closest('.cp5 .cp-ph')){var b=t.parentNode;if(t.hasAttribute('data-stk'))b.innerHTML='<i>No photo</i>';else b.innerHTML=stock(t.getAttribute('data-p'),+t.getAttribute('data-s'))}},true);

  var HOW={auction:'Auction',best_offer:'Best offer accepted',buy_it_now:'Buy It Now','private':'Private sale, reported to Jonin'};
  function how(s){return (HOW[s.type]||'Sale')+(s.type==='auction'&&s.bids?' · '+pn(+s.bids,'bid'):'')}
  function slink(s){return s.url?s.url+(s.url.indexOf('?')>-1?'&':'?')+EPNB+'jonin_card-'+(D.member?'club':'sold')+'_'+cslug:''}
  function guest(){return !D||!D.member}

  // ---- estimates (members) and rough ranges (everyone) ----
  function est(p,e,k){if(guest())return null;var hit=null;(isRaw(k)&&k!=='?'&&k!=='raw'?D.cond:D.est).forEach(function(r){
      if(r.p!==p||r.e!==e||r.k!==k)return;if(!hit||r.n>hit.n)hit=r});return hit}
  function uniq(rs){return rs.every(function(r){return r.p===rs[0].p&&r.e===rs[0].e})}
  // Slabs with 3+ sales in 90 days use the market-adjusted average (db/160); slabs with fewer, and raw versions with no NM sale, the middle of the last 3.
  function slab90(rs){return !isRaw(rs[0].k)&&rs.filter(function(s){return Date.now()-ms(s.d)<90*864e5}).length>2}
  // Raw prices come off the Near Mint price (db/161): does this exact version have an NM sale?
  function hasNM(r){return D.sales.some(function(s){return s.k==='NM'&&s.p===r.p&&s.e===r.e})}
  function basis(rs){var r=rs[0];if(isRaw(r.k)&&r.k!=='?'&&hasNM(r))return r.k==='NM'?'from recent sales':'based on the Near Mint price';
    return rs.length>2?(slab90(rs)?'recent sales, newest counts most':'middle of the last 3 sales'):'from 2 sales'}
  function est1(rs,k){if(rs.length<2||!uniq(rs))return 0;var r=est(rs[0].p,rs[0].e,k||rs[0].k);return r&&r.n>1?+r.v:0}
  function bandsFor(e){var ks=Object.keys(BANDS),out={};if(ks.length&&Array.isArray(BANDS[ks[0]]))return BANDS;
    ks.forEach(function(x){if(multiE&&e!=='all'&&x!==e)return;Object.keys(BANDS[x]).forEach(function(g){var b=BANDS[x][g],o=out[g];
      out[g]=o?[Math.min(o[0],b[0]),Math.max(o[1],b[1]),o[2]+b[2]]:b.slice()})});return out}
  function range(b){return b[0]===b[1]?'~'+k0(b[0]):k0(b[0])+'–'+k0(b[1])}

  // ---- sales section ----
  function pickRows(){return D.sales.filter(function(s){return okv(s)})}
  function gbtn(k,label,price,count,small){var on=st.g===k;return '<button type="button" class="cp-gr'+(small?' cp-sm':'')+'" data-g="'+esc(k)+'" aria-pressed="'+on+'"><span>'+esc(label)+'</span><b>'+esc(price)+'</b><small>'+esc(count)+'</small></button>'}
  function versions(){
    if(!multi)return '';var h='';
    if(multiP)h+='<div class="cp-vers" role="group" aria-label="Version" style="--n:'+(PR.length+1)+'">'+[['all','All versions']].concat(PR).map(function(q){
      var a=D.sales.filter(function(s){return okv(s,q[0])}).length,b=(L||[]).filter(function(x){return okv(x,q[0])}).length,im='';
      if(q[0]!=='all'){im=photos[q[0]]||'';if(!im){var l=(L||[]).filter(function(x){return x.p===q[0]&&x.img})[0];im=l?l.img:''}}
      var n=guest()&&D.total>D.sales.length?'':a?pn(a,'sale'):'No sales yet';
      return '<button type="button" class="cp-ver" data-v="'+esc(q[0])+'" aria-pressed="'+(st.v===q[0])+'">'+(q[0]!=='all'&&(im||SCAN)?'<span class="cp-ph">'+pic(im,225,'',q[0])+'</span>':'')+'<span class="cp-vt"><b>'+esc(q[1])+'</b>'+(n?'<small>'+n+'</small>':'')+(L?'<small>'+b+' for sale</small>':'')+'</span></button>'}).join('')+'</div>';
    if(multiE)h+='<div class="cp-seg" role="group" aria-label="Edition">'+['all'].concat(EDS).map(function(x){return '<button type="button" data-e="'+esc(x)+'" aria-pressed="'+(st.ed===x)+'">'+(x==='all'?'Any edition':esc(x))+'</button>'}).join('')+'</div>';
    return '<div class="vwrap">'+h+'</div>'}
  // The copy for sale now that matches a sale (David, Dec 26 2026): same version, edition and grade, cheapest Buy It Now,
  // else the auction ending first. A raw sale falls back to the cheapest raw copy, labeled with its own condition. Left
  // out: foreign copies and anything over BUY_MAX times that sale. No match = no link. Tag jonin_card-soldbuy_<card>.
  function match(s){if(!L)return null;
    var A=L.filter(function(x){return !x.foreign&&x.p===s.p&&x.e===s.e&&x.price<=BUY_MAX*s.price}),
      best=function(a){var b=a.filter(function(x){return !x.auc});return b[0]||a.slice().sort(function(m,n){return new Date(m.ends||9e15)-new Date(n.ends||9e15)})[0]||null};
    return best(A.filter(function(x){return x.k===s.k}))||(isRaw(s.k)?best(A.filter(function(x){return isRaw(x.k)})):null)}
  function buyNow(x,cls,pl){return '<a class="'+cls+'" href="https://www.ebay.com/itm/'+x.item+'?'+EPNB+'jonin_card-soldbuy_'+cslug+'" target="_blank" rel="sponsored noopener" title="'+esc(x.title)+'" data-jt="ebay-click" data-jt-kind="for-sale" data-jt-placement="'+pl+'" data-jt-card="'+esc(cslug)+'" data-jt-price="'+x.price+'" data-jt-grade="'+esc(isRaw(x.k)?'Raw':x.k)+'" data-jt-type="'+(x.auc?'auction':'bin')+'">'+
      '<span>'+esc(x.k==='?'?'Raw copy':nm(x.k))+(x.auc?' at auction':' for sale now')+'</span> <b>'+(x.auc?'Bid ':'')+usd(x.price)+' ↗</b></a>'}
  // One link per copy: the newest sale of each grade carries it, older rows don't repeat it.
  function rows(a){var seen={};return a.map(function(s){var x=match(s);if(x&&seen[x.item])x=null;if(x)seen[x.item]=1;return row(s)+(x?buyNow(x,'cp-now','sales'):'')}).join('')}
  function row(s){var u=slink(s),b=nm(s.k),v=ver(s);
    return '<'+(u?'a href="'+esc(u)+'" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="sold" data-jt-placement="sales" data-jt-card="'+esc(cslug)+'" data-jt-grade="'+esc(s.k)+'"':'div')+' class="cp-srow'+(st.sel===String(s.id)?' on':'')+'" data-sale="'+s.id+'">'+
      '<span class="cp-ph">'+pic(s.img,225,'',s.p)+'</span><span class="cp-sb"><em class="cp-bdg '+look(s.k)+'">'+esc(b)+'</em></span>'+
      '<span class="cp-sm"><b>'+day(s.d,1)+'</b><small>'+(v?esc(v)+' · ':'')+esc(how(s))+'</small></span>'+
      '<span class="cp-sp"><b>'+usd(s.price)+'</b><small>'+(u?'See on eBay':'Private')+'</small></span></'+(u?'a':'div')+'>'}
  var REPORT='/report-sale/?card='+encodeURIComponent(id);
  function hero(s){var u=slink(s),v=ver(s),x=match(s);
    return '<div class="cp-solo"><span class="cp-ph">'+pic(s.img,500,name+' '+nm(s.k)+', sold '+day(s.d,1),s.p)+'</span><div><p>Only recorded sale</p><b class="cp-sv">'+usd(s.price)+'</b><p class="cp-sk">'+esc(nm(s.k))+(v?' · '+esc(v):'')+'</p><p>'+day(s.d,1)+' · '+esc(how(s))+'</p><div class="cp-sa">'+
      (u?'<a class="cp-btn" href="'+esc(u)+'" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="sold" data-jt-placement="only-sale" data-jt-card="'+esc(cslug)+'">See the sale ↗</a>':'')+(x?buyNow(x,'cp-btn2 cp-nowb','only-sale'):'')+
      '<a class="cp-btn2" href="'+REPORT+'">Report another sale</a></div></div></div><p class="fine">One sale isn’t enough to set a value. Compare it with the copies for sale below.</p>'}
  function empty(t){return '<div class="cp-none"><b>'+t+'</b><p>Copies for sale are listed below. Sold one? <a href="'+REPORT+'">Report the sale</a></p></div>'}
  var SHOWN=[];   // the sales behind the dots, newest first
  function drawSales(){
    if(!D)return;
    var S=pickRows(),h=versions(),g=guest(),tot=g?D.total:S.length;
    hint.textContent=!D.total?'':g?(multi?'Pick a version, then a grade, to see copies for sale.':'Pick a grade to see copies for sale.'):D.total===1?'One sale so far.':multi?'Pick a version, then a grade or condition. The shop below follows.':'Pick a grade or condition to see its sales and copies for sale.';
    hint.hidden=!hint.textContent;SHOWN=[];
    if(!D.total){body.innerHTML=h+empty('No recorded sales yet');return}
    if(D.total===1&&S.length===1&&is(st.g,S[0].k)||!g&&S.length===1&&is(st.g,S[0].k)){body.innerHTML=h+hero(S[0]);return}
    if(!g&&!S.length||D.total===1){body.innerHTML=h+empty(S.length?'No recorded '+esc(nm(st.g))+' sales yet':'No recorded sales for this version yet');return}
    if(g){
      var B=bandsFor(st.ed),ks=Object.keys(B).sort(function(a,b){return order(a==='Raw'?'raw':a,b==='Raw'?'raw':b)}),pv=st.v!=='all';
      h+='<div class="cp-grs cp-rng">'+gbtn('all','All sales',st.ed==='all'&&!pv?D.total.toLocaleString('en-US'):'All',D.since&&st.ed==='all'&&!pv?'since '+since(D.since):'every grade')+ks.map(function(k){var q=k==='Raw'?'raw':k;
        // The free ranges mix foils, so once a foil is picked the buttons only count its copies for sale.
        var n=(L||[]).filter(function(x){return okv(x)&&is(q,x.k)}).length;
        return pv?gbtn(q,nm(q),n+' for sale','',1):gbtn(q,nm(q),range(B[k]),B[k][2]===1?'only 1 sale':B[k][2]+' sales',1)}).join('')+'</div>';
      h+='<div class="cp-box"><h3>Last '+(D.sales.length===1?'sale':D.sales.length+' sales')+'</h3>'+(S.length?rows(S):'<p class="cp-nf">None of the newest '+D.sales.length+' sales are this version.</p>')+
        '<div class="cp-join"><div><b>'+(D.total>D.sales.length?'See all '+D.total+' sales, free':'See exact values, free')+'</b><p>Plus the full price graph and exact values for every grade and condition.</p></div><a class="cp-btn" href="/#signup" data-jt="signup-click" data-jt-from="card-sales">Create free account</a></div></div>';
      body.innerHTML=h;return}
    var keys={};S.forEach(function(s){keys[s.k]=1});keys=Object.keys(keys).sort(order);
    h+='<div class="cp-grs">'+gbtn('all','All sales',S.length.toLocaleString('en-US'),'since '+since(S[S.length-1].d))+keys.map(function(k){var rs=S.filter(function(s){return s.k===k}),e=est1(rs,k);
      return gbtn(k,nm(k),k0(e||rs[0].price),rs.length===1?'only 1 sale':e?rs.length+' sales':'last of '+rs.length)}).join('')+'</div>';
    var R=S.filter(function(s){return is(st.g,s.k)});
    if(!R.length){body.innerHTML=h+empty('No recorded '+esc(nm(st.g))+' sales yet');return}
    SHOWN=R;
    var hi=R.reduce(function(a,b){return b.price>a.price?b:a}),lo=R.reduce(function(a,b){return b.price<a.price?b:a}),last=R[0];
    function tag(s){return (st.g==='all'?nm(s.k)+', ':'')+day(s.d,s.d.slice(0,4)!==String(new Date().getFullYear()))}
    var first,raws,e;
    if(st.g==='all'){raws=S.filter(function(s){return isRaw(s.k)});e=raws.length>1&&uniq(raws)?est(raws[0].p,raws[0].e,'?'):null;
      first=e&&e.n>1?['Raw estimate',r0(e.v),hasNM(raws[0])?'Near Mint price':'all conditions, '+pn(raws.length,'sale')]:['Sales',String(R.length),multi?'mixed versions, no single value':'pick a grade for its value']}
    else{e=est1(R,st.g);first=e?['Jonin estimate',r0(e),basis(R)]:R.length===1?['Only sale',r0(last.price),'not enough for an estimate']:['Sales',String(R.length),uniq(R)?'no estimate yet':'mixed versions, no single value']}
    h+='<div class="cp-box"><div class="cp-stats">'+[first,['Last sold',r0(last.price),tag(last)],['Highest',r0(hi.price),tag(hi)],['Lowest',r0(lo.price),tag(lo)]].map(function(x){return '<div><span>'+x[0]+'</span><b>'+x[1]+'</b><small>'+esc(x[2])+'</small></div>'}).join('')+'</div>';
    if(R.length>=CHART_MIN)h+='<div class="cp-chart" data-chart role="group" aria-label="Every sale by date and price"></div><p class="cp-key">'+(R.some(function(s){return !isRaw(s.k)})?'<span><i class="g"></i>Graded</span>':'')+(R.some(function(s){return isRaw(s.k)})?'<span><i class="r"></i>Raw</span>':'')+'<span>Tap a dot to jump to its sale</span></p>';
    h+=rows(st.all?R:R.slice(0,ROWS));
    if(R.length>ROWS)h+='<button type="button" class="cp-allb" data-all>'+(st.all?'Show fewer':'Show all '+R.length+' sales')+'</button>';
    body.innerHTML=h+'</div>';chart()}
  function since(d){return day(d,d.slice(0,4)!==String(new Date().getFullYear()))}

  // ---- chart: every sale as a dot, price on a log scale ----
  var PTS=[];
  function chart(){
    var el=body.querySelector('[data-chart]');PTS=[];if(!el)return;
    var W=el.clientWidth,H=el.clientHeight,R=SHOWN;if(!W)return;
    var pr=R.map(function(s){return +s.price}),lo=Math.min.apply(null,pr),hi=Math.max.apply(null,pr),a=Math.log(lo*.8),b=Math.log(hi*1.2);
    var y=function(v){return (1-(Math.log(v)-a)/(b-a))*H},t1=Date.now()+2*864e5,d0=ms(R[R.length-1].d),t0=d0-Math.max(2*864e5,(t1-d0)*.05),x=function(t){return (t-t0)/(t1-t0)*W};
    var h='',ly=[],mul=hi/lo>12?[1,3]:[1,1.5,2,3,5,7.5],k,i;
    for(k=0;k<7;k++)for(i=0;i<mul.length;i++){var v=mul[i]*Math.pow(10,k),yy=y(v);if(Math.log(v)<=a||Math.log(v)>=b||(ly.length&&ly[ly.length-1]-yy<24))continue;ly.push(yy);
      h+='<div class="cp-tk" style="top:'+yy.toFixed(1)+'px"><span>'+k0(v)+'</span></div>'}
    var m=[],q=new Date(t0);q=Date.UTC(q.getUTCFullYear(),q.getUTCMonth()+1,1,12);
    while(q<t1){m.push(q);var z=new Date(q);q=Date.UTC(z.getUTCFullYear(),z.getUTCMonth()+1,1,12)}
    var step=Math.max(1,Math.ceil(m.length/(W<480?4:7))),yr=m.length>11||(m.length&&new Date(m[0]).getUTCFullYear()!==new Date(t1).getUTCFullYear());
    if(m.length>=2)m.filter(function(_,i){return i%step===0}).forEach(function(t){var d=new Date(t),px=x(t);if(px>W-14)return;h+='<span class="cp-mo" style="left:'+px.toFixed(1)+'px">'+MON[d.getUTCMonth()]+(yr?' ’'+String(d.getUTCFullYear()).slice(2):'')+'</span>'});
    else{var f=x(d0),g=x(ms(R[0].d));h+='<span class="cp-mo" style="left:'+f.toFixed(1)+'px">'+day(R[R.length-1].d)+'</span>'+(g-f>70?'<span class="cp-mo r" style="left:'+g.toFixed(1)+'px">'+day(R[0].d)+'</span>':'')}
    // Overlapping dots step sideways so every sale can be tapped; the pop-up has the exact date.
    var placed=[];
    R.forEach(function(s,i){var px=x(ms(s.d)),py=y(s.price),n=px,j;
      for(j=1;j<60&&placed.some(function(o){return Math.hypot(o[0]-n,o[1]-py)<13});j++)n=Math.min(W-4,Math.max(4,px+(j%2?1:-1)*Math.ceil(j/2)*5));
      placed.push([n,py]);PTS.push({s:s,i:i,x:n,y:py});
      h+='<button type="button" class="cp-dot'+(isRaw(s.k)?'':' g')+(st.sel===String(s.id)?' on':'')+'" data-dot="'+i+'" style="left:'+n.toFixed(1)+'px;top:'+py.toFixed(1)+'px" aria-label="'+esc(nm(s.k)+' '+usd(s.price)+', '+day(s.d,1)+'. Jump to this sale')+'"><span></span></button>'});
    el.innerHTML=h}
  function tip(p){var el=body.querySelector('[data-chart]');if(!el)return;var o=el.querySelector('.cp-tip');if(o)o.remove();if(!p)return;
    var W=el.clientWidth,t=document.createElement('div'),low=p.y<105,s=p.s,v=ver(s);t.className='cp-tip'+(low?' low':'');
    t.style.left=Math.max(-54,Math.min(W-204,p.x-109))+'px';t.style.top=(p.y+(low?16:-16))+'px';
    t.innerHTML='<span class="cp-ph">'+pic(s.img,225,'',s.p)+'</span>'+'<span><small class="tb">'+esc(nm(s.k))+'</small><b>'+usd(s.price)+'</b><small>'+day(s.d,1)+'</small><small>'+esc(how(s))+'</small>'+(v?'<small>'+esc(v)+'</small>':'')+'</span>';
    el.appendChild(t)}
  function dotOf(e){var b=e.target.closest&&e.target.closest('[data-dot]');return b?PTS[+b.getAttribute('data-dot')]:null}
  body.addEventListener('mouseover',function(e){var p=dotOf(e);if(p)tip(p);else if(!e.target.closest('[data-chart]'))tip(null)});
  body.addEventListener('mouseleave',function(){tip(null)});
  body.addEventListener('focusin',function(e){var p=dotOf(e);if(p)tip(p)});
  body.addEventListener('focusout',function(e){if(dotOf(e))tip(null)});
  function jump(p){st.sel=String(p.s.id);if(p.i>=ROWS)st.all=true;drawSales();
    var r=body.querySelector('[data-sale="'+p.s.id+'"]');if(!r)return;if(r.tagName==='A')r.focus({preventScroll:true});
    r.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}

  // ---- the shop ----
  function left(d){try{return 'Ends '+new Date(d).toLocaleString('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).replace(/^(\w+), (\w+ \d+)(?:,| at) /,'$1 $2, ')+' ET'}catch(_){return ''}}
  // "Below recent": members, against Jonin's estimate for that exact version and grade (2+ sales). Signed out: at least
  // 25% under the middle of the free range (2+ sales), with no number; not on cards with several foils, whose free
  // ranges mix them. Auctions never (the bid isn't the final price).
  function cmp(x){
    if(x.auc)return [left(x.ends),''];
    if(guest()){var b=(multiP||multiE&&!x.e?{}:bandsFor(multiE?x.e:'all'))[isRaw(x.k)?'Raw':x.k];return b&&b[2]>1&&x.price<=GDEAL*(b[0]+b[1])/2?['Below recent sales','good']:['','']}
    var r=est(x.p,x.e,x.k);if(!r||r.n<2&&isRaw(x.k)&&x.k!=='?'){var a=est(x.p,x.e,'?');if(isRaw(x.k)&&a)r=a}
    if(!r)return ['No recorded sales yet',''];if(r.n<2)return ['Last sold '+r0(r.v),''];
    return x.price<DEAL*r.v?['Below recent ~'+r0(r.v),'good']:['Recent sales ~'+r0(r.v),'']}
  function tile(x){var c=cmp(x),v=ver(x),fresh=x.seen&&Date.now()-new Date(x.seen)<NEW_DAYS*864e5;
    return '<a class="cp-tile" href="https://www.ebay.com/itm/'+x.item+'?'+EPNB+'jonin_card-forsale_'+cslug+'" target="_blank" rel="sponsored noopener" title="'+esc(x.title)+'" data-jt="ebay-click" data-jt-kind="for-sale" data-jt-placement="shop" data-jt-card="'+esc(cslug)+'" data-jt-price="'+x.price+'" data-jt-grade="'+esc(isRaw(x.k)?'Raw':x.k)+'" data-jt-type="'+(x.auc?'auction':'bin')+'" data-jt-edition="'+esc(x.e)+'" data-jt-deal="'+(c[1]?'yes':'no')+'">'+
      '<span class="cp-ph">'+pic(x.img,500,'',x.p)+'</span><span class="cp-ti"><span class="cp-tg">'+esc(x.k==='?'?'Raw':nm(x.k))+(fresh?' <em>New</em>':'')+'</span>'+(v?'<span class="cp-tv">'+esc(v)+'</span>':'')+
      '<b>'+usd(x.price)+'</b><span class="cp-tm">'+(x.auc?'Current bid · '+pn(x.bids,'bid'):x.k==='?'?'Condition not listed':x.offer?'Buy now or offer':'Buy now')+(x.n>1?' · '+x.n+' available':'')+'</span>'+(c[0]?'<span class="cp-tc '+c[1]+'">'+esc(c[0])+'</span>':'')+
      '<span class="cp-cta">'+(x.auc?'Bid':'Buy')+' on eBay ↗</span></span></a>'}
  function searchUrl(k){var q=sec.getAttribute('data-q')||name;if(multiE&&st.ed!=='all')q+=st.ed==='1st Edition'?' 1st':' -1st';if(k&&k!=='all')q+=isRaw(k)?' -psa -bgs -cgc -sgc':' "'+k.toLowerCase()+'"';
    return 'https://www.ebay.com/sch/i.html?_nkw='+encodeURIComponent(q+(sec.getAttribute('data-nq')||''))+'&'+EPNB+'jonin_card-search_'+cslug}
  function alertA(cls,t,pl){return '<a class="'+cls+'" href="/alerts/?add='+encodeURIComponent(id)+'" data-qalert="'+esc(id)+'" data-jt="alerts-click" data-jt-placement="'+pl+'">'+t+'</a>'}
  function drawShop(){
    if(!L)return;
    var V=L.filter(function(x){return okv(x)}),A=V.filter(function(x){return is(st.g,x.k)}),n=A.length;
    var hid=multiE&&st.ed!=='all'?L.filter(function(x){return (st.v==='all'||x.p===st.v)&&!x.e}).length:0;
    var G={All:mix(A),Graded:A.filter(function(x){return !x.auc&&!isRaw(x.k)}),Raw:A.filter(function(x){return !x.auc&&isRaw(x.k)}),Auctions:A.filter(function(x){return x.auc}).sort(function(a,b){return new Date(a.ends||9e15)-new Date(b.ends||9e15)})};
    var names=Object.keys(G).filter(function(k){return G[k].length}),cur=names.indexOf(st.tab)>-1?st.tab:names[0],list=cur==='All'?G.All:group(G[cur]||[]);
    if(names.length<3)names=[];  // All plus one kind is the same list twice: no tabs
    var ks={};V.forEach(function(x){ks[x.k]=1});if(D&&!guest())pickRows().forEach(function(s){ks[s.k]=1});ks[st.g]=1;delete ks.all;
    if(guest()&&(V.some(function(x){return isRaw(x.k)})||ks.raw))ks.raw=1;
    ks=Object.keys(ks).sort(function(a,b){return a==='raw'?(isRaw(b)?-1:1):b==='raw'?(isRaw(a)?1:-1):order(a,b)});
    var label=st.g==='all'?'':nm(st.g)+' ';
    shead.innerHTML='<div><h2>For sale now</h2><p>'+(st.g==='all'?pn(n,'copy','copies')+' on eBay right now':n+' '+esc(label)+(n===1?'copy':'copies')+' on eBay')+(hid?' · '+hid+' more don’t say which edition':'')+'</p></div><div class="cp-shc2">'+
      (names.length>1?'<div class="cp-seg" role="group" aria-label="Type of listing">'+names.map(function(k){return '<button type="button" data-tab="'+k+'" aria-pressed="'+(k===cur)+'">'+k+' '+(k==='All'?n:G[k].length)+'</button>'}).join('')+'</div>':'')+
      (ks.length>1||st.g!=='all'?'<select data-gs aria-label="Grade or condition"><option value="all">All grades</option>'+ks.map(function(k){return '<option value="'+esc(k)+'"'+(k===st.g?' selected':'')+'>'+esc(k==='raw'?'Raw, any condition':nm(k))+'</option>'}).join('')+'</select>':'')+'</div>';
    var h='';
    if(!n)h='<div class="cp-snone"><b>No '+esc(label)+'copies for sale right now</b><p>Get an alert when one is listed.</p>'+alertA('cp-btn','Set an alert','listings-empty')+'</div>';
    else h='<div class="cp-tiles">'+(st.more?list:list.slice(0,TILES)).map(tile).join('')+'</div>'+(list.length>TILES?'<button type="button" class="cp-moreb" data-more>'+(st.more?'Show fewer':'Show all '+list.length)+'</button>':'');
    h+='<div class="cp-sfoot"><p>Live from eBay. Prices don’t include shipping. As an eBay Partner, Jonin may be compensated if you make a purchase.</p><p class="cp-slk"><a href="'+esc(searchUrl(st.g))+'" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="shop" data-jt-placement="shop-foot" data-jt-card="'+esc(cslug)+'">Search eBay for this card ↗</a>'+(n?alertA('','Alert me when a new one is listed','listings'):'')+'<a href="https://discord.gg/begadan33w" target="_blank" rel="noopener" data-jt="discord-click" data-jt-placement="card-listings">Free card alerts on Discord</a></p></div>';
    sbody.innerHTML=h;member()}
  // The Jonin member slab (featured-slabs.js) shows for All grades or its own grade.
  function member(){if(!slab)return;var any=false;[].forEach.call(slab.querySelectorAll('[data-sg]'),function(r){var ok=is(st.g,r.getAttribute('data-sg'));r.hidden=!ok;if(ok)any=true});slab.hidden=!any}
  document.addEventListener('jonin:fslab',member);
  // Same title, price, version and grade listed several times = one tile, "N available".
  function group(a){var by={},out=[];a.forEach(function(x){var k=[x.title.toLowerCase().replace(/\s+/g,' ').trim(),x.price,x.auc,x.p,x.e,x.k].join('|');if(by[k])by[k].n++;else{x.n=1;by[k]=x;out.push(x)}});return out}
  // The All tab (David, Dec 22 2026): the first screen is up to SLABS slabs, then raw; whichever has fewer, the other
  // fills its places. After that the rest of the slabs, then the rest of the raw. Within each kind Buy It Now
  // comes before auctions (a $0.01 bid isn't a price), then L's order (cheapest first, foreign copies last).
  function mix(a){var t=group(a.filter(function(x){return !x.auc}).concat(a.filter(function(x){return x.auc}))),s=t.filter(function(x){return !isRaw(x.k)}),r=t.filter(function(x){return isRaw(x.k)}),
      ns=Math.min(s.length,Math.max(SLABS,TILES-r.length)),nr=Math.max(0,TILES-ns);
    return s.slice(0,ns).concat(r.slice(0,nr),s.slice(ns),r.slice(nr))}
  // The button under the card image, and the phone bar once that button has scrolled away.
  var bar=null,jb=document.querySelector('[data-jump]');
  function jumpBtn(){if(!jb||!L)return;
    if(!L.length){jb.hidden=true;return}
    var bin=L.filter(function(x){return !x.auc}),ok=bin.filter(function(x){return !x.foreign}),low=(ok.length?ok:bin)[0];
    var t=low?'from '+r0(low.price):'bids from '+r0(Math.min.apply(null,L.map(function(x){return x.price})));
    jb.innerHTML='<b>'+L.length+' for sale</b><span>'+t+' ↓</span>';jb.hidden=false;
    if(!bar&&'IntersectionObserver' in window){bar=document.createElement('a');bar.className='jumpbar';bar.href='#buy';bar.setAttribute('data-jt','sticky-listings');bar.tabIndex=-1;document.body.appendChild(bar);
      var tk=0,upd=function(){tk=0;var on=!jb.hidden&&jb.getBoundingClientRect().bottom<0&&shop.getBoundingClientRect().top>innerHeight;bar.classList.toggle('on',on);bar.tabIndex=on?0:-1;bar.setAttribute('aria-hidden',!on)};
      addEventListener('scroll',function(){if(!tk)tk=requestAnimationFrame(upd)},{passive:true});upd()}
    if(bar)bar.innerHTML=jb.innerHTML}

  // ---- picks ----
  function keep(f){var a=document.activeElement,at=null;if(a&&(sec.contains(a)||shop.contains(a)))['data-g','data-v','data-e','data-tab','data-all','data-more','data-gs'].forEach(function(k){if(a.hasAttribute(k))at='['+k+(a.getAttribute(k)?'="'+a.getAttribute(k).replace(/"/g,'\\"')+'"':'')+']'});
    f();if(at){var n=document.querySelector('.cp5 '+at);if(n)n.focus({preventScroll:true})}}
  function set(o){for(var k in o)st[k]=o[k];keep(function(){drawSales();drawShop()})}
  function grade(g){set({g:g,all:false,more:false,tab:'',sel:''})}
  sec.addEventListener('click',function(e){var p=dotOf(e);if(p)return jump(p);var b=e.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-g'))grade(b.getAttribute('data-g'));
    else if(b.hasAttribute('data-v')){var v=b.getAttribute('data-v');set({v:v,g:'all',all:false,more:false,tab:'',sel:''});if(window.joninPrint)window.joninPrint(v==='all'?'':v)}
    else if(b.hasAttribute('data-e')){set({ed:b.getAttribute('data-e'),g:'all',all:false,more:false,tab:'',sel:''});document.dispatchEvent(new CustomEvent('jonin:ed',{detail:window.joninEd()}))}
    else if(b.hasAttribute('data-all')){var open=!st.all;set({all:open});if(!open)body.querySelector('.cp-box').scrollIntoView({block:'nearest'})}});
  shop.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-tab'))set({tab:b.getAttribute('data-tab'),more:false});else if(b.hasAttribute('data-more'))set({more:!st.more})});
  shop.addEventListener('change',function(e){if(e.target.hasAttribute('data-gs'))grade(e.target.value)});
  window.joninEd=function(){return !multiE?EDS[0]||'':st.ed!=='all'?st.ed:sec.getAttribute('data-ed0')||''};
  document.addEventListener('jonin:prints',function(e){photos=e.detail||{};if(D&&multiP)keep(drawSales)});
  if('ResizeObserver' in window){var lw=0;new ResizeObserver(function(){var w=body.clientWidth;if(w&&w!==lw){lw=w;chart()}}).observe(body)}

  // ---- data ----
  function tok(){var s=null;try{s=JSON.parse(localStorage.getItem(TK)||'null')}catch(_){}if(s&&s.currentSession)s=s.currentSession;return s&&s.access_token&&(!s.expires_at||s.expires_at*1000>Date.now()+5000)?s.access_token:''}
  function rpc(fn,t){return fetch(SUPA+'/rest/v1/rpc/'+fn,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+(t||KEY),'Content-Type':'application/json'},body:JSON.stringify({p_card_id:id})}).then(function(r){if(!r.ok)throw r.status;return r.json()})}
  var was=null,busy=false,fails=0;
  function loadSales(){var t=tok(),k=t?1:0;if(k===was||busy)return;busy=true;
    rpc('card_page_sales',t).then(function(d){busy=false;was=k;if(!d||!Array.isArray(d.sales))return;
      function e(r,k){r.p=np(r.printing);r.e=ne(r.edition);r.k=k;return r}
      d.sales.forEach(function(s){e(s,gk(s.grader,s.grade,s.cond));s.d=s.sold;s.price=+s.price});
      d.est=(d.est||[]).map(function(r){return e(r,gk(r.grader,r.grade))});d.cond=(d.cond||[]).map(function(r){return e(r,r.cond)});
      var sw=D&&D.member!==d.member;D=d;if(sw)st.g='all';keep(function(){drawSales();drawShop()})
    }).catch(function(){busy=false;if(++fails>2||!k)was=k})}   // the page's built-in sales stay up
  loadSales();setInterval(loadSales,4000);window.addEventListener('storage',function(e){if(e.key===TK)loadSales()});
  // A slow moment in the database (seen Dec 22 2026: ~20 seconds) shouldn't leave the shop empty: try again twice.
  function wait(ms){return new Promise(function(ok){setTimeout(ok,ms)})}
  function listings(n){return rpc('card_listings').catch(function(e){if(n<1)throw e;return wait(n>1?2500:9000).then(function(){return listings(n-1)})})}
  listings(2).catch(function(){return null}).then(function(rows){
    if(!rows){sbody.innerHTML='<div class="cp-snone"><b>Couldn’t load the listings</b><p>Refresh to try again, or search eBay.</p><a class="cp-btn" href="'+esc(searchUrl(''))+'" target="_blank" rel="sponsored noopener">Search eBay ↗</a></div>';return}
    L=rows.filter(function(x){return /^\d{9,13}$/.test(x.item_id||'')}).map(function(x){return {title:String(x.title||''),price:+x.price,auc:x.kind==='AUCTION',ends:x.ends_at,offer:x.best_offer,bids:+x.bids||0,p:np(x.printing),e:ne(x.edition),
      k:gk(x.grader,x.grade,x.condition),item:x.item_id,img:x.image_url,seen:x.first_seen_at,foreign:FOREIGN.test(x.title||'')}});
    // Cheapest first; foreign-language copies last.
    L.sort(function(a,b){return a.foreign-b.foreign||a.price-b.price});
    jumpBtn();keep(function(){drawSales();drawShop()})});
})();
