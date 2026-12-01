/* Card pages are rebuilt every ~15 minutes; this swaps in a newer scan as soon as it's in Supabase
   (site_card_images = one best public image per card), so a new scan shows within a minute or two. */
(function(){
  var SUPA='https://cfzpayanhvvqtkuqfgof.supabase.co',KEY='sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var box=document.querySelector('.cardpage .art[data-card]');if(!box)return;
  var id=box.getAttribute('data-card'),alt=box.getAttribute('data-alt')||'';
  var tail=function(u){var i=(u||'').indexOf('/scans/');return i<0?u:u.slice(i+7)};
  fetch(SUPA+'/rest/v1/site_card_images?select=url&card_id=eq.'+encodeURIComponent(id),{headers:{apikey:KEY}})
    .then(function(r){return r.ok?r.json():[]}).then(function(rows){
      var url=rows&&rows[0]&&rows[0].url;if(!url||!/^https:\/\//.test(url))return;
      var cur=box.querySelector('img');
      if(cur&&tail(cur.getAttribute('src'))===tail(url))return;   // already the newest scan
      var img=new Image();img.width=750;img.height=1050;img.alt=alt;
      img.onload=function(){box.textContent='';box.appendChild(img)};img.src=url;
    }).catch(function(){});
})();

/* "For sale now" (redesign 2026-11-30, plan v2 card page shopping, mockup approved by David): active eBay listings for
   this card, free for everyone, top right on the card page. Grade ladder (one tile per Raw / grader + grade, cheapest
   price + count, tap to filter), filters, sort, grade badges, condition, NEW tag, "N available" for repeat listings.
   Data: card_listings() RPC (db/059 adds condition + first_seen_at; without them the condition filter hides itself),
   filled by the collect-sales workflow every ~15 minutes.
   PLACEHOLDERS for David: SHOW (rows before "Show all"), NEW_DAYS, filters always shown, edition/foil filters only
   when listings show more than one, grader colours, the empty-state and affiliate note wording.
   Whatnot sellers (David, 2026-12-01, db/066): opted-in sellers' Whatnot listings (card_whatnot_listings()) mix into
   the same list, tagged Whatnot + @seller, using this card's scan as the photo. WN_AFF = the Whatnot affiliate link
   prefix (impact.com, "...?u=") once David is approved; empty = plain whatnot.com links. */
(function(){
  var SUPA='https://cfzpayanhvvqtkuqfgof.supabase.co',KEY='sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  // customid = jonin_<spot>_<card slug> (plan v2 step 2, 2026-11-30; same format as pipeline/build_pages.py epn()).
  var EPNB='mkevt=1&mkcid=1&mkrid=711-53200-19255-0&campid=5339262225&toolid=10001&customid=';
  var SHOW=8,NEW_DAYS=2;
  var WN_AFF='';   // PLACEHOLDER: Whatnot affiliate prefix, e.g. 'https://whatnot.pxf.io/c/<id>/<ad>/<campaign>?u=' (David applied Dec 1)
  function wnHref(u){return WN_AFF?WN_AFF+encodeURIComponent(u):u}
  function href(x){return x.src==='wn'?wnHref(x.url):'https://www.ebay.com/itm/'+x.item_id+'?'+EPN}
  var COND={NM:'Near Mint',LP:'Lightly Played',MP:'Moderately Played',HP:'Heavily Played',DMG:'Damaged'},CORDER=['NM','LP','MP','HP','DMG'];
  var GORDER=['Raw','PSA','BGS','CGC','SGC','TAG'];
  var art=document.querySelector('.cardpage .art[data-card]'),info=document.querySelector('.market')||document.querySelector('.cardpage .info');if(!art||!info)return;
  var id=art.getAttribute('data-card'),name=(document.querySelector('.cardpage h1')||{}).firstChild;name=name&&name.textContent?name.textContent.trim():'';
  var cslug=String(id).toLowerCase().replace(/:/,'-').replace(/[^a-z0-9_-]+/g,'-');
  var EPN=EPNB+'jonin_card-forsale_'+cslug,EPNS=EPNB+'jonin_card-search_'+cslug;
  // Click details for Umami (Dec 1): card, price, grade (Raw / PSA 9...), type. Deal yes/no is added on for-sale rows.
  function jtd(x){return ' data-jt-card="'+cslug+'" data-jt-price="'+(+x.price||0)+'" data-jt-grade="'+esc(x.g||'')+'" data-jt-type="'+(x.kind==='AUCTION'?'auction':'bin')+'"'}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function kmoney(v){v=+v;return v>=1000?'$'+(v/1000).toFixed(v%1000?1:0).replace(/\.0$/,'')+'k':'$'+Math.round(v)}
  function money(v){v=+v;return '$'+(v>=100?Math.round(v).toLocaleString('en-US'):v.toFixed(2).replace(/\.00$/,''))}
  function left(d){var ms=new Date(d)-Date.now();if(!(ms>0))return 'ending';var h=ms/36e5;return h<1?Math.max(1,Math.round(ms/6e4))+'m left':h<48?Math.round(h)+'h left':Math.round(h/24)+'d left'}
  function gl(x){return x.grader==='Raw'||!x.grader?'Raw':(x.grader+' '+(x.grade||'')).trim()}
  function gcls(x){var g=String(x.grader||'Raw').toLowerCase().replace(/[^a-z]/g,'');return 'g-'+g+((g==='psa'||g==='bgs')&&parseFloat(x.grade)===10?' g-gold':'')}   // PSA 10 / BGS 10 get the gold tag (David, 2026-11-30)
  function soon(x){return x.kind==='AUCTION'&&x.ends_at&&new Date(x.ends_at)-Date.now()<864e5}
  function ver(x){return [x.edition,x.printing&&x.printing!=='?'?x.printing:''].filter(Boolean).join(' · ')}
  var sec=document.createElement('section');sec.className='fs sh';sec.innerHTML='<h3>For sale now</h3><p class="none">Loading listings…</p>';
  var slot=document.querySelector('[data-fsslot]');
  if(slot)slot.appendChild(sec);else{var px=info.querySelector('section.px');if(px)info.insertBefore(sec,px);else info.appendChild(sec)}
  function rpc(fn){return fetch(SUPA+'/rest/v1/rpc/'+fn,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({p_card_id:id})})
    .then(function(r){return r.ok?r.json():[]}).catch(function(){return []})}
  var scan=(art.querySelector('img')||{}).src||'';
  var wnList='/whatnot/?card='+encodeURIComponent(id);
  Promise.all([rpc('card_listings'),rpc('card_whatnot_listings')]).then(function(res){
      var rows=(res[0]||[]).filter(function(x){return /^\d{9,13}$/.test(x.item_id||'')});
      (res[1]||[]).forEach(function(w){if(!/^https:\/\/(www\.)?whatnot\.com\//.test(w.url||''))return;
        rows.push({src:'wn',url:w.url,seller:w.seller,title:'Whatnot listing by @'+w.seller,price:+w.price,kind:'FIXED_PRICE',best_offer:false,bids:0,
          printing:w.printing||'',edition:w.edition||'',grader:w.grader||'Raw',grade:w.grade||'',condition:w.condition||'',first_seen_at:w.first_seen_at,image_url:''})});
      var nWn=rows.filter(function(x){return x.src==='wn'}).length;
      var q='https://www.ebay.com/sch/i.html?_nkw='+encodeURIComponent(('naruto ccg '+name+' '+id.split(':')[1]).trim())+'&'+EPNS;
      if(!rows.length){sec.classList.add('empty');sec.innerHTML='<h3>For sale now</h3><p class="none">Nothing listed right now. <a href="'+esc(q)+'" target="_blank" rel="sponsored noopener">Search eBay →</a> · <a href="'+wnList+'" data-jt="whatnot-list-cta">Selling one on Whatnot? List it here</a></p>';return}
      var hasCond=rows.some(function(x){return 'condition' in x}),newCut=Date.now()-NEW_DAYS*864e5;
      // Repeat listings (David, 2026-11-29): same title, price, type, edition, printing and grade = one row, "N available".
      var grp={},all=[];
      rows.forEach(function(x){x.g=gl(x);var k=[String(x.title||'').toLowerCase().replace(/\s+/g,' ').trim(),x.price,x.kind,x.edition,x.printing,x.g].join('|');
        if(grp[k])grp[k].n++;else{grp[k]=x;x.n=1;all.push(x)}});
      var distinct=function(f){var o={};rows.forEach(function(x){var v=x[f];if(v&&v!=='?')o[v]=1});return Object.keys(o)};
      var eds=distinct('edition'),prs=distinct('printing'),multi=eds.length>1||prs.length>1;   // one-version cards: no version label on every row
      var st={kind:'',bucket:'',type:'',ending:false,cond:'',ed:'',pr:'',min:'',max:'',sort:'high',all:false};
      // Edition tabs in the sidebar (card page redesign part 2) pick the edition shown here.
      var tab=document.querySelector('.vtabs [aria-selected="true"]');if(tab&&eds.indexOf(tab.getAttribute('data-ed'))>-1)st.ed=tab.getAttribute('data-ed');
      document.addEventListener('jonin:ed',function(e){st.ed=eds.indexOf(e.detail)>-1?e.detail:'';st.all=false;draw()});
      // Grade ladder: one tile per Raw / grader + grade, cheapest price and count.
      // Tile "from" = cheapest Buy It Now copy (Muse audit 2026-11-30: a $1.25 opening bid read as "PSA 9 from $1.25").
      // A grade with only auctions shows its lowest current bid, labelled "bid".
      var bk={};rows.forEach(function(x){var b=bk[x.g]||(bk[x.g]={label:x.g,gr:x.grader||'Raw',n:0,min:null,bid:null,cls:gcls(x)});b.n++;
        if(x.kind==='AUCTION')b.bid=b.bid==null?+x.price:Math.min(b.bid,+x.price);else b.min=b.min==null?+x.price:Math.min(b.min,+x.price)});
      // Rough sold band per grade (David, 2026-11-30): free; exact prices and every sale stay Jonin Club.
      var sold={};try{sold=JSON.parse((slot&&slot.getAttribute('data-sold'))||'{}')}catch(_){}
      function band(r){return r[0]===r[1]?'~'+kmoney(r[0]):kmoney(r[0])+'–'+kmoney(r[1])}
      var ladder=Object.keys(bk).map(function(k){return bk[k]}).sort(function(a,b){var ga=GORDER.indexOf(a.gr),gb=GORDER.indexOf(b.gr);
        return (ga<0?99:ga)-(gb<0?99:gb)||(parseFloat(a.label.split(' ')[1])||0)-(parseFloat(b.label.split(' ')[1])||0)});
      var nRaw=rows.filter(function(x){return x.g==='Raw'}).length;
      function opts(list,cur,lab){return list.map(function(v){return '<option value="'+esc(v)+'"'+(v===cur?' selected':'')+'>'+esc(lab?lab(v):v)+'</option>'}).join('')}
      function pass(x){
        if(st.kind==='raw'&&x.g!=='Raw')return false;if(st.kind==='graded'&&x.g==='Raw')return false;
        if(st.bucket&&x.g!==st.bucket)return false;
        if(st.type==='bin'&&x.kind==='AUCTION')return false;if(st.type==='auc'&&x.kind!=='AUCTION')return false;if(st.type==='offer'&&!x.best_offer)return false;
        if(st.ending&&!soon(x))return false;
        if(st.cond==='none'&&(x.g!=='Raw'||x.condition))return false;if(st.cond&&st.cond!=='none'&&x.condition!==st.cond)return false;
        if(st.ed&&x.edition!==st.ed)return false;if(st.pr&&x.printing!==st.pr)return false;
        if(st.min!==''&&+x.price<+st.min)return false;if(st.max!==''&&+x.price>+st.max)return false;return true}
      var SORT={cheap:function(a,b){return a.price-b.price},high:function(a,b){return b.price-a.price},
        newest:function(a,b){return (b.first_seen_at||'')<(a.first_seen_at||'')?-1:(b.first_seen_at||'')>(a.first_seen_at||'')?1:a.price-b.price},
        ending:function(a,b){return (a.kind==='AUCTION'&&a.ends_at?new Date(a.ends_at):9e15)-(b.kind==='AUCTION'&&b.ends_at?new Date(b.ends_at):9e15)||a.price-b.price}};
      // "Below typical" (David 2026-11-30, free): a Buy It Now copy at least 25% under the typical sold price for its grade.
      // Typical = middle of the free rough sold band for that grade. PLACEHOLDERS: needs 2+ sales in the band, versions
      // pooled (the band is), auctions never tagged (the bid isn't the final price).
      var DEAL_OFF=0.25,DEAL_MIN_SALES=2;
      function below(x){var r=sold[x.g];if(x.kind==='AUCTION'||!r||(r[2]||0)<DEAL_MIN_SALES)return false;return +x.price<=(1-DEAL_OFF)*(r[0]+r[1])/2}
      function row(x){
        var slab=x.g!=='Raw',c=gcls(x);
        var img=x.src==='wn'&&scan?'<img src="'+esc(scan)+'" alt="" loading="lazy" width="72" height="72" style="object-fit:contain">':x.image_url?'<img src="'+esc(x.image_url.replace(/s-l\d+\./,'s-l225.'))+'" alt="" loading="lazy" width="72" height="72">':'<i></i>';
        var tags=(x.src==='wn'?'<span class="shv shwn" style="font:700 11px Inter,sans-serif;color:#141019;background:#FFD60A;border-radius:6px;padding:1px 6px">Whatnot</span>':'')+'<span class="shg '+(slab?c:'g-raw')+'">'+esc(x.g)+'</span>'+
          (slab||!hasCond?'':'<span class="shc'+(x.condition?'':' nc')+'"'+(x.condition?'':' title="The seller did not say what condition this copy is in. Check the photos before buying."')+'>'+(x.condition?esc(COND[x.condition]||x.condition):'⚠ Condition not listed')+'</span>')+
          (multi&&ver(x)?'<span class="shv">'+esc(ver(x))+'</span>':'')+(x.n>1?'<span class="shv">'+x.n+' available</span>':'')+
          (x.first_seen_at&&new Date(x.first_seen_at)>newCut?'<span class="shnew">NEW</span>':'')+
          (below(x)?'<span class="shdeal">Below typical</span>':'');
        var auc=x.kind==='AUCTION';
        var type=x.src==='wn'?'Whatnot · @'+x.seller:auc?'Auction · '+(x.ends_at?left(x.ends_at)+' · ':'')+x.bids+' bid'+(x.bids===1?'':'s'):'Buy It Now'+(x.best_offer?' · Accepts offers':'');
        return '<a class="shr" href="'+esc(href(x))+'" target="_blank" rel="'+(x.src==='wn'&&!WN_AFF?'noopener':'sponsored noopener')+'" data-jt="'+(x.src==='wn'?'whatnot-click':'ebay-click')+'" data-jt-kind="for-sale"'+jtd(x)+(below(x)?' data-jt-deal="yes"':' data-jt-deal="no"')+'>'+
          '<span class="shi">'+img+(slab?'<span class="shb '+c+'">'+esc(x.g)+'</span>':'')+'</span>'+
          '<span class="shm"><span class="sht">'+tags+'</span><span class="shtt">'+esc(x.title)+'</span><span class="shk'+(soon(x)?' soon':'')+'">'+esc(type)+'</span></span>'+
          '<span class="shp"><small>'+(auc?'Current bid':'Price')+'</small><b>'+money(x.price)+'</b><span class="shbuy">'+(auc?'Bid':x.src==='wn'?'View':'Buy')+' ↗</span></span></a>'}
      function chip(k,v,lab,on){return '<button type="button" class="shch'+(on?' on':'')+'" data-k="'+k+'" data-v="'+esc(v)+'">'+esc(lab)+'</button>'}
      function draw(){
        var list=all.filter(pass).sort(SORT[st.sort]);
        var filtered=st.kind||st.bucket||st.type||st.ending||st.cond||st.ed||st.pr||st.min!==''||st.max!=='';
        // Muse audit 2026-11-30: one count. Repeat listings are grouped, so say "18 copies in 14 listings" when they differ.
        var cnt=rows.length===all.length?all.length+' listing'+(all.length===1?'':'s'):rows.length+' copies in '+all.length+' listings';
        var h='<h3>For sale now <span class="shn">'+all.length+'</span><span class="fsn">'+cnt+' · live from eBay'+(nWn?' + '+nWn+' from Whatnot sellers':'')+' · updates every ~15 min</span></h3>';
        if(ladder.length>1)h+='<div class="shl" role="group" aria-label="Filter by grade">'+ladder.map(function(b){var on=st.bucket===b.label;
          return '<button type="button" class="sht1'+(on?' on':'')+(/g-gold/.test(b.cls)?' gold':'')+'" data-k="bucket" data-v="'+esc(b.label)+'" aria-pressed="'+on+'"><span class="'+b.cls+'">'+esc(b.label)+'</span><b>'+(b.min!=null?'from '+money(b.min):'bid '+money(b.bid))+'</b><small>'+b.n+' listed</small>'+(sold[b.label]?'<small class="shsold" title="Rough sold range from '+sold[b.label][2]+' sale'+(sold[b.label][2]===1?'':'s')+'">Sold '+band(sold[b.label])+'</small>':'')+'</button>'}).join('')+'</div>';
        h+='<div class="shf">'+chip('kind','','All '+rows.length,!st.kind&&!st.bucket)+chip('kind','raw','Raw '+nRaw,st.kind==='raw')+chip('kind','graded','Graded '+(rows.length-nRaw),st.kind==='graded')+
          '<span class="shsep"></span>'+chip('type','bin','Buy It Now',st.type==='bin')+chip('type','auc','Auction',st.type==='auc')+chip('type','offer','Accepts offers',st.type==='offer')+chip('ending','1','Ending in 24h',st.ending)+'</div>';
        h+='<div class="shf">'+
          (hasCond&&nRaw?'<label>Condition <select data-k="cond"><option value="">Any</option>'+opts(CORDER,st.cond,function(v){return COND[v]})+'<option value="none"'+(st.cond==='none'?' selected':'')+'>Not listed</option></select></label>':'')+
          (eds.length>1?'<label>Edition <select data-k="ed"><option value="">Any</option>'+opts(eds,st.ed)+'</select></label>':'')+
          (prs.length>1?'<label>Foil <select data-k="pr"><option value="">Any</option>'+opts(prs,st.pr)+'</select></label>':'')+
          '<label>Price <input type="number" inputmode="decimal" min="0" placeholder="Min" data-k="min" value="'+esc(st.min)+'"> – <input type="number" inputmode="decimal" min="0" placeholder="Max" data-k="max" value="'+esc(st.max)+'"></label></div>';
        h+='<div class="shbar"><span><b>'+list.length+' listing'+(list.length===1?'':'s')+'</b>'+(filtered?' match · <button type="button" class="shclr">Clear filters</button>':'')+'</span>'+
          '<label>Sort <select data-k="sort">'+opts(['high','cheap','newest','ending'],st.sort,function(v){return {cheap:'Cheapest first',newest:'Newest',ending:'Ending soonest',high:'Highest price'}[v]})+'</select></label></div>';
        // Buy It Now and auctions in separate groups (Muse audit 2026-11-30), each in the chosen sort; "Ending soonest" puts auctions first.
        var bins=list.filter(function(x){return x.kind!=='AUCTION'}),aucs=list.filter(function(x){return x.kind==='AUCTION'});
        var grps=st.sort==='ending'?[['Auctions · current bids',aucs],['Buy It Now',bins]]:[['Buy It Now',bins],['Auctions · current bids',aucs]];
        var room=st.all?1e9:SHOW,body='';
        grps.forEach(function(g){if(!g[1].length||room<=0)return;var part=g[1].slice(0,room);room-=part.length;
          body+=(bins.length&&aucs.length?'<p class="shgrp">'+g[0]+' <span>'+g[1].length+'</span></p>':'')+part.map(row).join('')});
        h+='<div class="shlist">'+(list.length?body:'<p class="none">No listings match. <button type="button" class="shclr">Clear filters</button></p>')+'</div>';
        if(!st.all&&list.length>SHOW)h+='<button class="shmore" type="button">Show all '+list.length+' listings</button>';
        h+='<p class="none">Not finding it? <a href="'+esc(q)+'" target="_blank" rel="sponsored noopener">Search eBay →</a> · Jonin may earn a commission.</p>'+
          '<p class="none">Selling this card on Whatnot? <a href="'+wnList+'" data-jt="whatnot-list-cta">List it here free →</a></p>';
        var foc=document.activeElement&&sec.contains(document.activeElement)?document.activeElement.getAttribute('data-k'):null;
        sec.innerHTML=h;
        if(foc==='min'||foc==='max'){var el=sec.querySelector('input[data-k="'+foc+'"]');if(el){el.focus();var v=el.value;el.value='';el.value=v}}
      }
      sec.addEventListener('click',function(e){
        var b=e.target.closest('button');if(!b||!sec.contains(b))return;
        if(b.classList.contains('shmore')){st.all=true;return draw()}
        if(b.classList.contains('shclr')){st.kind=st.bucket=st.type=st.cond=st.ed=st.pr='';st.ending=false;st.min=st.max='';st.all=false;return draw()}
        var k=b.getAttribute('data-k'),v=b.getAttribute('data-v');if(!k)return;st.all=false;
        if(k==='kind'){st.kind=v;st.bucket=''}else if(k==='bucket'){st.bucket=st.bucket===v?'':v;st.kind=''}
        else if(k==='type'){st.type=st.type===v?'':v}else if(k==='ending'){st.ending=!st.ending}
        draw()});
      sec.addEventListener('change',function(e){var k=e.target.getAttribute('data-k');if(!k)return;st[k]=e.target.value;if(k!=='sort')st.all=false;draw()});
      var tm;sec.addEventListener('input',function(e){var k=e.target.getAttribute('data-k');if(k!=='min'&&k!=='max')return;st[k]=e.target.value;st.all=false;clearTimeout(tm);tm=setTimeout(draw,350)});
      draw();
      // Sticky buy bar (Muse audit 2026-11-30): once For sale now scrolls away, a slim bar at the bottom keeps the buy path in reach.
      // PLACEHOLDERS for David: shows only after scrolling past the listings; "Buy" opens the cheapest Buy It Now copy;
      // raw/graded prices are cheapest Buy It Now of each; phones drop the "View listings" button to keep "Buy" thumb-sized.
      var binR=null,binG=null,best=null;
      rows.forEach(function(x){if(x.kind==='AUCTION'||x.src==='wn')return;var p=+x.price;
        if(x.g==='Raw'){if(binR==null||p<binR)binR=p}else if(binG==null||p<binG)binG=p;
        if(!best||p<+best.price)best=x});
      var bar=document.createElement('div');bar.className='shbarfix';bar.setAttribute('aria-hidden','true');
      bar.innerHTML='<span class="sbn"><b>'+esc(name)+'</b><small>'+[binR!=null?'Raw from '+money(binR):'',binG!=null?'Graded from '+money(binG):''].filter(Boolean).join(' · ')+
        (binR==null&&binG==null?all.length+' auction'+(all.length===1?'':'s')+' live':'')+'</small></span>'+
        '<button type="button" class="sbw" data-jt="bar-want">♡ Want</button><button type="button" class="sbv">View listings</button>'+
        (best?'<a class="sbb" href="https://www.ebay.com/itm/'+best.item_id+'?'+EPNB+'jonin_card-stickybar_'+cslug+'" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="sticky-bar"'+jtd(best)+'>Buy '+money(best.price)+' on eBay ↗</a>':'');
      document.body.appendChild(bar);
      bar.querySelector('.sbv').addEventListener('click',function(){sec.scrollIntoView({behavior:'smooth',block:'start'})});
      // ♡ Want (card page redesign part 2, David 2026-11-30): adds this card to the want list in one tap, for the edition
      // picked in the tabs (card-coll.js joninWant, same storage as the collection panel), with Undo.
      var wb=bar.querySelector('.sbw');
      wb.onclick=function(){if(!window.joninWant)return;wb.disabled=true;var t=document.querySelector('.vtabs [aria-selected="true"]');
        window.joninWant(t?t.getAttribute('data-ed'):'',function(on,undo){wb.disabled=false;if(on==null){var c=document.getElementById('coll');if(c)c.scrollIntoView({behavior:'smooth',block:'center'});return}
          wb.textContent=on?'♥ Wanted':'♡ Want';wtoast(on?'Added to your want list':'Removed from your want list',undo,on)})};
      function wtoast(msg,undo,on){var o=document.querySelector('.wtoast');if(o)o.remove();var t=document.createElement('p');t.className='vtoast wtoast';t.setAttribute('role','status');
        t.innerHTML=esc(msg)+' · <button type="button">Undo</button>'+(on?' · <a href="/club/?card='+encodeURIComponent(id)+'" data-jt="alerts-click">Get alerts when one\'s listed</a>':'');
        t.querySelector('button').onclick=function(){t.remove();undo&&undo();wb.textContent=on?'♡ Want':'♥ Wanted'};document.body.appendChild(t);setTimeout(function(){t.remove()},6000)}
      if('IntersectionObserver' in window)new IntersectionObserver(function(es){var en=es[0],on=!en.isIntersecting&&en.boundingClientRect.top<0;
        bar.classList.toggle('on',on);bar.setAttribute('aria-hidden',on?'false':'true');document.body.classList.toggle('sbon',on)}).observe(sec);
    });
})();
/* Edition tabs (card page redesign part 2, David 2026-11-30): cards printed in 1st Edition and Unlimited get two tabs
   under the scan. A tab filters For sale now (via the jonin:ed event) and the recent sales list, and swaps the value box's
   free typical value (which is for one version) for a Club note on the other edition. */
(function(){
  var tabs=document.querySelector('.vtabs');if(!tabs)return;
  function apply(ed){
    [].forEach.call(tabs.querySelectorAll('[data-ed]'),function(b){var on=b.getAttribute('data-ed')===ed;b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1});
    var other=document.querySelector('[data-ved="*other*"]'),mine=document.querySelector('[data-ved]:not([data-ved="*other*"])');
    if(other&&mine){mine.hidden=mine.getAttribute('data-ved')!==ed;other.hidden=!mine.hidden;var t=document.querySelector('.valbox .vbt');if(t)t.hidden=mine.hidden}
    var n=0;[].forEach.call(document.querySelectorAll('.pxfree .pvsr'),function(r){var t=(r.querySelector('.pvty')||r).textContent;var ok=t.indexOf(ed)>-1||!/1st Edition|Unlimited/.test(t);r.hidden=!ok;if(ok)n++});
    var box=document.querySelector('.pxfree .pvsl');if(box){var m=box.querySelector('.vednone');if(!n&&!m){m=document.createElement('p');m.className='none vednone';m.textContent='No recent '+ed+' sales.';box.appendChild(m)}else if(m){m.hidden=!!n;m.textContent='No recent '+ed+' sales.'}}
    document.dispatchEvent(new CustomEvent('jonin:ed',{detail:ed}));
  }
  tabs.addEventListener('click',function(e){var b=e.target.closest('[data-ed]');if(b)apply(b.getAttribute('data-ed'))});
  tabs.addEventListener('keydown',function(e){if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;var bs=[].slice.call(tabs.querySelectorAll('[data-ed]')),i=bs.indexOf(document.activeElement);if(i<0)return;var j=(i+(e.key==='ArrowRight'?1:bs.length-1))%bs.length;bs[j].focus();apply(bs[j].getAttribute('data-ed'))});
  var cur=tabs.querySelector('[aria-selected="true"]');if(cur)setTimeout(function(){apply(cur.getAttribute('data-ed'))},0);
})();
