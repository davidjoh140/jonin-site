/* Card pages are rebuilt every ~15 minutes; this swaps in a newer scan as soon as it's in Supabase
   (site_card_images = one best public image per card), so a new scan shows within a minute or two.
   Printing switch (David, Dec 4 2026): build_pages.py puts one button per printing under the image (.psw); the
   first is the printing the main scan shows. Other buttons swap in the best public scan of that printing (scans,
   public read), e.g. the foil photos cut from listings in the Hub. A printing with no photo yet says so.
   PLACEHOLDERS for David: button and caption wording, the "no photo yet" panel. */
(function(){
  var SUPA='https://cfzpayanhvvqtkuqfgof.supabase.co',KEY='sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var box=document.querySelector('.cardpage .art[data-card]');if(!box)return;
  var id=box.getAttribute('data-card'),alt=box.getAttribute('data-alt')||'';
  var tail=function(u){var i=(u||'').indexOf('/scans/');return i<0?u:u.slice(i+7)};
  var sw=document.querySelector('.psw'),cap=document.querySelector('.pswcap');
  var base=sw?sw.getAttribute('data-base'):'',cur=base,main=box.firstElementChild,photos={},imgs={};
  function el(t,c,x){var n=document.createElement(t);if(c)n.className=c;if(x)n.textContent=x;return n}
  function show(pr){
    cur=pr;var node,txt='';
    if(pr===base)node=main;
    else if(photos[pr]){var p=photos[pr];
      node=imgs[pr]||(imgs[pr]=(function(){var i=new Image();i.width=750;i.height=1050;i.alt=alt+' ('+pr+')';i.src=p.url;return i})());
      txt=pr+(/PSA/.test(p.source)?' · photo from a PSA slab':/eBay|listing/i.test(p.source)?' · photo from an eBay listing':'')}
    else{node=el('div','noimg pnone');node.appendChild(el('b','',pr));node.appendChild(el('span','','No photo of this printing yet'));
      txt='We\'re still collecting photos of every foil.'}
    if(box.firstElementChild!==node){box.textContent='';if(node)box.appendChild(node)}
    if(cap)cap.textContent=txt;
    if(sw)[].forEach.call(sw.querySelectorAll('[data-pr]'),function(b){b.setAttribute('aria-pressed',b.getAttribute('data-pr')===pr)});
  }
  fetch(SUPA+'/rest/v1/site_card_images?select=url&card_id=eq.'+encodeURIComponent(id),{headers:{apikey:KEY}})
    .then(function(r){return r.ok?r.json():[]}).then(function(rows){
      var url=rows&&rows[0]&&rows[0].url;if(!url||!/^https:\/\//.test(url))return;
      var now=main&&main.tagName==='IMG'?main:null;
      if(now&&tail(now.getAttribute('src'))===tail(url))return;   // already the newest scan
      var img=new Image();img.width=750;img.height=1050;img.alt=alt;
      img.onload=function(){main=img;if(cur===base){box.textContent='';box.appendChild(img)}};img.src=url;
    }).catch(function(){});
  if(!sw)return;
  sw.addEventListener('click',function(e){var b=e.target.closest('[data-pr]');if(b)show(b.getAttribute('data-pr'))});
  var Q={clean:3,slab:2,placeholder:1};
  fetch(SUPA+'/rest/v1/scans?select=id,printing,image_url,quality,source&public=is.true&card_id=eq.'+encodeURIComponent(id),{headers:{apikey:KEY}})
    .then(function(r){return r.ok?r.json():[]}).then(function(rows){
      (rows||[]).forEach(function(r){
        var u=r.image_url||'';if(u.indexOf('storage:scans/')===0)u=SUPA+'/storage/v1/object/public/scans/'+u.slice(14);
        if(!r.printing||!/^https:\/\//.test(u))return;
        var o=photos[r.printing],q=Q[r.quality]||0;
        if(!o||q>o.q||(q===o.q&&r.id>o.id))photos[r.printing]={url:u,q:q,id:r.id,source:r.source||''}});
      [].forEach.call(sw.querySelectorAll('[data-pr]'),function(b){var pr=b.getAttribute('data-pr');
        if(pr!==base&&!photos[pr]){b.classList.add('nop');b.title='No photo yet'}});
      if(cur!==base)show(cur);   // clicked before the photos arrived
    }).catch(function(){});
})();

/* Jonin's own visitor counter (site_events, see home.js track()): one anonymous "card" event per card page view.
   The homepage popup used to send this; it went away when cards moved to their own pages (64c239a, Nov 26),
   so the admin Traffic "Card views" tile read 0 from Nov 28. Same shape as before: kind, card_id (set:number), visitor. */
(function(){
  var box=document.querySelector('.cardpage .art[data-card]');if(!box)return;
  var VID='';try{VID=localStorage.getItem('jv')||'';if(!VID){VID=Math.random().toString(36).slice(2,12);localStorage.setItem('jv',VID)}}catch(_){}
  try{fetch('https://cfzpayanhvvqtkuqfgof.supabase.co/rest/v1/site_events',{method:'POST',keepalive:true,
    headers:{apikey:'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe','Content-Type':'application/json',Prefer:'return=minimal'},
    body:JSON.stringify({kind:'card',card_id:(box.getAttribute('data-card')||'').slice(0,24),visitor:VID})}).catch(function(){})}catch(_){}
})();

/* "For sale now" (redesign 2026-11-30, plan v2 card page shopping, mockup approved by David): active eBay listings for
   this card, free for everyone, top right on the card page. Grade ladder (one tile per Raw / grader + grade, cheapest
   price + count, tap to filter), filters, sort, grade badges, condition, NEW tag, "N available" for repeat listings.
   Data: card_listings() RPC (db/059 adds condition + first_seen_at; without them the condition filter hides itself),
   filled by the collect-sales workflow every ~15 minutes.
   PLACEHOLDERS for David: SHOW (rows before "Show all"), NEW_DAYS, filters always shown, edition/foil filters only
   when listings show more than one, grader colours, the empty-state and affiliate note wording. */
(function(){
  var SUPA='https://cfzpayanhvvqtkuqfgof.supabase.co',KEY='sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  // customid = jonin_<spot>_<card slug> (plan v2 step 2, 2026-11-30; same format as pipeline/build_pages.py epn()).
  var EPNB='mkevt=1&mkcid=1&mkrid=711-53200-19255-0&campid=5339262225&toolid=10001&customid=';
  var SHOW=8,NEW_DAYS=2,COMPACT=4;   // COMPACT (Dec 1 redesign): rows shown before "Browse all listings". PLACEHOLDER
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
  // Dec 1 redesign: "Available to buy" opens compact (COMPACT rows for the picked edition, no filters); "Browse all
  // listings" opens the full panel (grade ladder, filters, sort) that was here before, so nothing is lost.
  // Join the Discord link under the listings (step 5 of the Discord growth list, David Dec 2 2026). PLACEHOLDER wording.
  var DCL='<a class="shdc" href="https://discord.gg/begadan33w" target="_blank" rel="noopener" data-jt="discord-click" data-jt-placement="card-listings">'+(document.querySelector('.cp4')?'':'💬 ')+'Free big-card alerts on Discord</a>';
  // Card page cleanup (.cp4, David Dec 6 2026): the page has one #ad line, above Recent sales, so none here; the
  // "Search eBay for this card" button moves from the hero to the foot of this section; "Above recent sold range"
  // says how far above.
  var CP4=!!document.querySelector('.cp4'),ADN=CP4?'':'<p class="adn" style="margin:4px 0 12px;font-size:12px;color:var(--mute)">#ad · As an eBay Partner, Jonin may be compensated if you make a purchase.</p>',SB=CP4?document.querySelector('.hcta .shopbtn'):null;
  function sbAt(where){if(!SB)return;var h=document.querySelector('.cp4 .hcta');(where||h).appendChild(SB);if(h)h.hidden=!!where}
  var sec=document.createElement('section');sec.className='fs sh cpsec';sec.id='buy';sec.innerHTML='<h2'+(CP4?' data-hk="買"':'')+'>Available to buy</h2><div class="shlist" aria-busy="true" aria-label="Loading listings"><span class="shr sk"></span><span class="shr sk"></span><span class="shr sk"></span></div>';
  var slot=document.querySelector('[data-fsslot]');
  if(slot)slot.appendChild(sec);else{var px=info.querySelector('section.px');if(px)info.insertBefore(sec,px);else info.appendChild(sec)}
  fetch(SUPA+'/rest/v1/rpc/card_listings',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({p_card_id:id})})
    .then(function(r){return r.ok?r.json():[]}).catch(function(){return []}).then(function(rows){
      rows=(rows||[]).filter(function(x){return /^\d{9,13}$/.test(x.item_id||'')});
      // Week 1 trust stops (David, Dec 1): buy order and evidence. cost = price + shipping when eBay told us shipping
      // (total), else the price alone (the row then says shipping isn't shown). "Credible" = a confident card match,
      // condition stated or graded, and not a foreign-language copy. KIND = what the headline value describes (raw or
      // graded), so a raw buyer meets raw copies before PSA 10 asks. PLACEHOLDERS: 0.8 confidence, 3 BIN + 2 auction rows.
      var KIND=(slot&&slot.getAttribute('data-kind'))||'raw',FOREIGN=/(french|fran[cç]ais|japanese|japan|german|deutsch|italian|spanish|espa[nñ]ol|korean|chinese)/i;
      function cost(x){return x.total!=null&&x.total!==''?+x.total:+x.price}
      function credible(x){return (x.confidence==null||+x.confidence>=0.8)&&(x.g!=='Raw'||!!x.condition)&&!FOREIGN.test(x.title||'')}
      function kindRank(x){return (x.g==='Raw')===(KIND==='raw')?0:1}
      function best(a,b){return kindRank(a)-kindRank(b)||(credible(b)?1:0)-(credible(a)?1:0)||cost(a)-cost(b)}
      function ending(a,b){return (a.ends_at?new Date(a.ends_at):9e15)-(b.ends_at?new Date(b.ends_at):9e15)||cost(a)-cost(b)}
      function cnt(a){return a.reduce(function(t,x){return t+(x.n||1)},0)}
      function plural(n,w){return n+' '+w+(n===1?'':'s')}
      rows.forEach(function(x){x.g=gl(x)});
      // Hero line (Dec 1, reworked Week 1): one unit (listings) and the cheapest credible copy of the headline kind, as a
      // total when shipping is known. Links down to Available to buy, above the generic eBay search.
      (function(){var hl=document.querySelector('[data-hlive]');if(!hl)return;
        function upd(ed){var r=rows.filter(function(x){return !ed||!x.edition||x.edition===ed||x.edition==='?'});
          if(!r.length){hl.hidden=true;return}
          var bin=r.filter(function(x){return x.kind!=='AUCTION'}),auc=r.filter(function(x){return x.kind==='AUCTION'});
          var mine=bin.filter(function(x){return kindRank(x)===0}),pool=(mine.filter(credible).length?mine.filter(credible):mine).sort(best);
          var lead;
          if(pool.length){var x=pool[0];lead='cheapest '+(KIND==='raw'?'raw':'graded')+' <b>'+money(cost(x))+'</b>'+(x.total!=null&&x.total!==''?' total':' + shipping')}
          else if(bin.length)lead='no '+(KIND==='raw'?'raw':'graded')+' Buy It Now copies';
          else lead='auctions only, bids from <b>'+money(Math.min.apply(null,auc.map(function(x){return +x.price})))+'</b>';
          hl.innerHTML='<i aria-hidden="true"></i><span><b>'+r.length+'</b> listing'+(r.length===1?'':'s')+' now'+(ed?' ('+esc(ed)+')':'')+' · '+lead+'</span><span class="hlgo">See listings ↓</span>';hl.hidden=false}
        var multi=!!document.querySelector('.cp3 .vtabs');upd(multi&&window.joninEd?window.joninEd():'');
        document.addEventListener('jonin:ed',function(e){upd(multi?e.detail:'')})})();
      // Quick alert popup (public/quick-alert.js), also when copies are listed (David, Dec 1). href = fallback to /alerts/.
      function alertLink(pl){return '<a class="shalert" href="/alerts/?add='+encodeURIComponent(id)+'" data-qalert="'+esc(id)+'" data-jt="alerts-click" data-jt-placement="'+pl+'">'+(CP4?'':'🔔 ')+'Alert me when a new one is listed</a>'}
      var q='https://www.ebay.com/sch/i.html?_nkw='+encodeURIComponent(('naruto ccg '+name+' '+id.split(':')[1]).trim())+'&'+EPNS;
      if(!rows.length){sec.classList.add('empty');sec.innerHTML='<h2'+(CP4?' data-hk="買"':'')+'>Available to buy</h2>'+ADN+'<p class="none">No copies listed right now. '+(SB?'':'<a href="'+esc(q)+'" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-placement="listings-empty" data-jt-card="'+cslug+'">Search eBay</a> · ')+'<a href="/alerts/?add='+encodeURIComponent(id)+'" data-qalert="'+esc(id)+'" data-jt="alerts-click" data-jt-placement="listings-empty">'+(CP4?'':'🔔 ')+'Alert me when one is listed</a></p>'+(SB?'<div class="shfoot"></div>':'');sbAt(sec.querySelector('.shfoot'));return}
      var hasCond=rows.some(function(x){return 'condition' in x}),newCut=Date.now()-NEW_DAYS*864e5;
      // Repeat listings (David, 2026-11-29): same title, price, type, edition, printing and grade = one row, "N available".
      var grp={},all=[];
      rows.forEach(function(x){x.g=gl(x);var k=[String(x.title||'').toLowerCase().replace(/\s+/g,' ').trim(),x.price,x.kind,x.edition,x.printing,x.g].join('|');
        if(grp[k])grp[k].n++;else{grp[k]=x;x.n=1;all.push(x)}});
      var distinct=function(f){var o={};rows.forEach(function(x){var v=x[f];if(v&&v!=='?')o[v]=1});return Object.keys(o)};
      var eds=distinct('edition'),prs=distinct('printing'),multi=eds.length>1||prs.length>1;   // one-version cards: no version label on every row
      var st={kind:'',bucket:'',type:'',ending:false,cond:'',ed:'',pr:'',min:'',max:'',sort:'best',all:false,full:false,seg:'all'};
      // Edition tabs in the sidebar (card page redesign part 2) pick the edition shown here.
      var tab=document.querySelector('.vtabs [aria-selected="true"]');if(tab&&eds.indexOf(tab.getAttribute('data-ed'))>-1)st.ed=tab.getAttribute('data-ed');
      document.addEventListener('jonin:ed',function(e){st.ed=eds.indexOf(e.detail)>-1?e.detail:'';sold=bandsFor(e.detail);st.all=false;draw()});
      // Grade ladder: one tile per Raw / grader + grade, cheapest price and count.
      // Tile "from" = cheapest Buy It Now copy (Muse audit 2026-11-30: a $1.25 opening bid read as "PSA 9 from $1.25").
      // A grade with only auctions shows its lowest current bid, labelled "bid".
      var bk={};rows.forEach(function(x){var b=bk[x.g]||(bk[x.g]={label:x.g,gr:x.grader||'Raw',n:0,min:null,bid:null,cls:gcls(x)});b.n++;
        if(x.kind==='AUCTION')b.bid=b.bid==null?+x.price:Math.min(b.bid,+x.price);else b.min=b.min==null?+x.price:Math.min(b.min,+x.price)});
      // Rough sold band per grade (David, 2026-11-30): free; exact prices and every sale stay Jonin Club.
      // Since Dec 1 the bands are split by edition ({edition: {grade: [lo, hi, n]}}); never pooled across editions.
      var sold0={};try{sold0=JSON.parse((slot&&slot.getAttribute('data-sold'))||'{}')}catch(_){}
      var nested=Object.keys(sold0).some(function(k){return !Array.isArray(sold0[k])}),edk=Object.keys(sold0);
      function bandsFor(ed){if(!nested)return sold0;if(edk.length===1)return sold0[edk[0]]||{};return ed&&ed!=='?'?sold0[ed]||{}:{}}
      var sold=bandsFor(st.ed);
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
        if(st.ed&&x.edition&&x.edition!=='?'&&x.edition!==st.ed)return false;if(st.pr&&x.printing!==st.pr)return false;
        if(st.min!==''&&+x.price<+st.min)return false;if(st.max!==''&&+x.price>+st.max)return false;return true}
      var SORT={best:best,cheap:function(a,b){return cost(a)-cost(b)},high:function(a,b){return b.price-a.price},
        newest:function(a,b){return (b.first_seen_at||'')<(a.first_seen_at||'')?-1:(b.first_seen_at||'')>(a.first_seen_at||'')?1:a.price-b.price},
        ending:function(a,b){return (a.kind==='AUCTION'&&a.ends_at?new Date(a.ends_at):9e15)-(b.kind==='AUCTION'&&b.ends_at?new Date(b.ends_at):9e15)||a.price-b.price}};
      // "Below typical" (David 2026-11-30, free): a Buy It Now copy at least 25% under the typical sold price for its grade.
      // Typical = middle of the free rough sold band for that grade. PLACEHOLDERS: needs 2+ sales in the band, versions
      // pooled (the band is), auctions never tagged (the bid isn't the final price).
      var DEAL_OFF=0.25,DEAL_MIN_SALES=2;
      function below(x){var r=bandsFor(x.edition)[x.g];if(x.kind==='AUCTION'||!r||(r[2]||0)<DEAL_MIN_SALES)return false;return +x.price<=(1-DEAL_OFF)*(r[0]+r[1])/2}
      // "Above recent sold range" (Week 1 trust stops, Dec 1, free): a Buy It Now total above the high end of the rough sold
      // band for its grade and edition. One sale: "Above the only recorded sale". Auctions are never flagged (the bid
      // isn't the final price).
      function above(x){var r=bandsFor(x.edition)[x.g];if(x.kind==='AUCTION'||!r)return '';if(cost(x)<=r[1])return '';
        if(CP4){var pct=Math.round((cost(x)/r[1]-1)*100);return pct+'% above '+((r[2]||0)>=2?'recent sold range':'the only recorded sale')}
        return (r[2]||0)>=2?'Above recent sold range':'Above the only recorded sale'}
      function kfmt(n){n=+n;return n>=1e6?(n/1e6).toFixed(1).replace(/\.0$/,'')+'M':n>=1e3?(n/1e3).toFixed(1).replace(/\.0$/,'')+'k':String(n)}
      function seller(x){if(x.seller_pct==null&&x.seller_score==null)return '';
        return 'Seller '+(x.seller_pct!=null?(+x.seller_pct).toFixed(1).replace(/\.0$/,'')+'%':'')+(x.seller_score!=null?' ('+kfmt(x.seller_score)+')':'')}
      function ship(x){if(x.shipping==null||x.shipping==='')return '<small class="shship" title="eBay did not show shipping to a US address. Check the listing.">+ shipping (not shown)</small>';
        return +x.shipping===0?'<small class="shship">Free shipping</small>':'<small class="shship">'+money(x.price)+' + '+money(x.shipping)+' ship</small>'}
      function row(x){
        var slab=x.g!=='Raw',c=gcls(x),ab=above(x);
        var img=x.image_url?'<img src="'+esc(x.image_url.replace(/s-l\d+\./,'s-l225.'))+'" alt="" loading="lazy" width="72" height="72">':'<i></i>';
        var tags='<span class="shg '+(slab?c:'g-raw')+'">'+esc(x.g)+'</span>'+
          (slab||!hasCond?'':'<span class="shc'+(x.condition?'':' nc')+'"'+(x.condition?'':' title="The seller did not say what condition this copy is in. Check the photos before buying."')+'>'+(x.condition?esc(COND[x.condition]||x.condition):'⚠ Condition not listed')+'</span>')+
          (multi&&ver(x)?'<span class="shv">'+esc(ver(x))+'</span>':'')+(x.n>1?'<span class="shv">'+x.n+' available</span>':'')+
          (x.first_seen_at&&new Date(x.first_seen_at)>newCut?'<span class="shnew">NEW</span>':'')+
          (below(x)?'<span class="shdeal">Below typical</span>':'')+(ab?'<span class="shabove">'+ab+'</span>':'');
        var auc=x.kind==='AUCTION';
        var type=(auc?'Auction · '+(x.ends_at?left(x.ends_at)+' · ':'')+x.bids+' bid'+(x.bids===1?'':'s'):'Buy It Now'+(x.best_offer?' · Accepts offers':''))+(seller(x)?' · '+seller(x):'');
        var known=x.total!=null&&x.total!=='';
        return '<a class="shr" href="https://www.ebay.com/itm/'+x.item_id+'?'+EPN+'" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="for-sale" data-jt-placement="'+(st.full?'listings-all':'listings')+'" data-jt-edition="'+esc(x.edition||'')+'"'+jtd(x)+(below(x)?' data-jt-deal="yes"':' data-jt-deal="no"')+(ab?' data-jt-above="yes"':'')+'>'+
          '<span class="shi">'+img+(slab?'<span class="shb '+c+'">'+esc(x.g)+'</span>':'')+'</span>'+
          '<span class="shm"><span class="sht">'+tags+'</span><span class="shtt">'+esc(x.title)+'</span><span class="shk'+(soon(x)?' soon':'')+'">'+esc(type)+'</span></span>'+
          '<span class="shp"><small>'+(auc?'Current bid':known?'Total':'Price')+'</small><b>'+money(auc?x.price:cost(x))+'</b>'+(auc?(known?'<small class="shship">+ '+(+x.shipping===0?'free shipping':money(x.shipping)+' ship')+'</small>':''):ship(x))+'<span class="shbuy">View listing ↗</span></span></a>'}
      function chip(k,v,lab,on){return '<button type="button" class="shch'+(on?' on':'')+'" data-k="'+k+'" data-v="'+esc(v)+'">'+esc(lab)+'</button>'}
      function draw(){
        var list=all.filter(pass).sort(SORT[st.sort]);
        var filtered=st.kind||st.bucket||st.type||st.ending||st.cond||st.ed||st.pr||st.min!==''||st.max!=='';
        // Muse audit 2026-11-30: one count. Repeat listings are grouped, so say "18 copies in 14 listings" when they differ.
        // Week 1 trust stops (Dec 1): one unit everywhere, listings (a repeat listing still says "N available").
        var nEd=st.ed?rows.filter(function(x){return !x.edition||x.edition==='?'||x.edition===st.ed}).length:rows.length;
        var h='<h2'+(CP4?' data-hk="買"':'')+'>Available to buy <span class="fsn">'+plural(nEd,'listing')+(st.ed?' ('+esc(st.ed)+')':'')+' · live from eBay</span></h2>'+''+ADN+'';
        if(!st.full){
          // Compact view: Buy It Now / Auction / All switch with counts, auctions visible without expanding, the headline
          // kind (raw or graded) first, cheapest credible total cost first, raw and graded copies under their own labels.
          var cb=list.filter(function(x){return x.kind!=='AUCTION'}).sort(best),ca=list.filter(function(x){return x.kind==='AUCTION'}).sort(ending);
          h+='<div class="shseg" role="group" aria-label="Sale type">'+[['all','All',cnt(list)],['bin','Buy It Now',cnt(cb)],['auc','Auction',cnt(ca)]].map(function(o){var on=st.seg===o[0];
            return '<button type="button" class="shsg'+(on?' on':'')+'" data-seg="'+o[0]+'" aria-pressed="'+on+'"'+(o[2]?'':' disabled')+'>'+o[1]+' <span>'+o[2]+'</span></button>'}).join('')+'</div>';
          var other=KIND==='raw'?'Graded copies':'Raw copies',mine=KIND==='raw'?'Raw copies':'Graded copies';
          function binPart(n){var a=cb.filter(function(x){return kindRank(x)===0}),b=cb.filter(function(x){return kindRank(x)===1}),out='';
            var na=Math.min(a.length,b.length?n-1:n),nb=Math.min(b.length,n-na);   // headline kind first, 1 row kept for the other
            if(!a.length&&cb.length)out+='<p class="none shno">No '+(KIND==='raw'?'raw':'graded')+' Buy It Now copies right now.</p>';
            if(na)out+=(b.length?'<p class="shgrp">'+mine+' <span>'+cnt(a)+'</span></p>':'')+a.slice(0,na).map(row).join('');
            if(nb)out+='<p class="shgrp">'+other+' <span>'+cnt(b)+'</span></p>'+b.slice(0,nb).map(row).join('');
            return out}
          var body='';
          if(st.seg==='bin')body=binPart(COMPACT);
          else if(st.seg==='auc')body=ca.slice(0,COMPACT).map(row).join('');
          else{if(cb.length)body+=(ca.length?'<p class="shgrp shgb">Buy It Now <span>'+cnt(cb)+'</span></p>':'')+binPart(ca.length?3:COMPACT);
            if(ca.length)body+='<p class="shgrp shgb">Auctions · ending soonest <span>'+cnt(ca)+'</span></p>'+ca.slice(0,cb.length?2:COMPACT).map(row).join('')}
          h+='<div class="shlist">'+(body||'<p class="none">No '+esc(st.ed)+' copies listed right now. <a href="'+esc(q)+'" target="_blank" rel="sponsored noopener">Search eBay</a></p>')+'</div>';
          h+='<div class="shfoot">'+(all.length>1?'<button class="shmore shall" type="button">Browse all '+plural(cnt(all),'listing')+'</button>':'')+
            DCL+'</div>';
          sec.innerHTML=h;sbAt(sec.querySelector('.shfoot'));return}
        if(ladder.length>1)h+='<div class="shl" role="group" aria-label="Filter by grade">'+ladder.map(function(b){var on=st.bucket===b.label;
          return '<button type="button" class="sht1'+(on?' on':'')+(/g-gold/.test(b.cls)?' gold':'')+'" data-k="bucket" data-v="'+esc(b.label)+'" aria-pressed="'+on+'"><span class="'+b.cls+'">'+esc(b.label)+'</span><b>'+(b.min!=null?'from '+money(b.min):'bid '+money(b.bid))+'</b><small>'+b.n+' listed</small>'+(sold[b.label]?'<small class="shsold" title="Rough sold range from '+sold[b.label][2]+' sale'+(sold[b.label][2]===1?'':'s')+'">Sold '+band(sold[b.label])+'</small>':'')+'</button>'}).join('')+'</div>';
        h+='<div class="shf">'+chip('kind','','All '+rows.length,!st.kind&&!st.bucket)+chip('kind','raw','Raw '+nRaw,st.kind==='raw')+chip('kind','graded','Graded '+(rows.length-nRaw),st.kind==='graded')+
          '<span class="shsep"></span>'+chip('type','bin','Buy It Now',st.type==='bin')+chip('type','auc','Auction',st.type==='auc')+chip('type','offer','Accepts offers',st.type==='offer')+chip('ending','1','Ending in 24h',st.ending)+'</div>';
        h+='<div class="shf">'+
          (hasCond&&nRaw?'<label>Condition <select data-k="cond"><option value="">Any</option>'+opts(CORDER,st.cond,function(v){return COND[v]})+'<option value="none"'+(st.cond==='none'?' selected':'')+'>Not listed</option></select></label>':'')+
          (eds.length>1?'<label>Edition <select data-k="ed"><option value="">Any</option>'+opts(eds,st.ed)+'</select></label>':'')+
          (prs.length>1?'<label>Foil <select data-k="pr"><option value="">Any</option>'+opts(prs,st.pr)+'</select></label>':'')+
          '<label>Price <input type="number" inputmode="decimal" min="0" placeholder="Min" data-k="min" value="'+esc(st.min)+'"> – <input type="number" inputmode="decimal" min="0" placeholder="Max" data-k="max" value="'+esc(st.max)+'"></label></div>';
        h+='<div class="shbar"><span><b>'+plural(cnt(list),'listing')+'</b>'+(filtered?' match · <button type="button" class="shclr">Clear filters</button>':'')+'</span>'+
          '<label>Sort <select data-k="sort">'+opts(['best','cheap','ending','newest','high'],st.sort,function(v){return {best:'Best match',cheap:'Lowest total cost',newest:'Newest',ending:'Ending soonest',high:'Highest price'}[v]})+'</select></label></div>';
        // Buy It Now and auctions in separate groups (Muse audit 2026-11-30), each in the chosen sort; "Ending soonest" puts auctions first.
        var bins=list.filter(function(x){return x.kind!=='AUCTION'}),aucs=list.filter(function(x){return x.kind==='AUCTION'});
        var grps=st.sort==='ending'?[['Auctions · current bids',aucs],['Buy It Now',bins]]:[['Buy It Now',bins],['Auctions · current bids',aucs]];
        var room=st.all?1e9:SHOW,body='';
        grps.forEach(function(g){if(!g[1].length||room<=0)return;var part=g[1].slice(0,room);room-=part.length;
          body+=(bins.length&&aucs.length?'<p class="shgrp">'+g[0]+' <span>'+g[1].length+'</span></p>':'')+part.map(row).join('')});
        h+='<div class="shlist">'+(list.length?body:'<p class="none">No listings match. <button type="button" class="shclr">Clear filters</button></p>')+'</div>';
        if(!st.all&&list.length>SHOW)h+='<button class="shmore" type="button">Show all '+list.length+' listings</button>';
        h+='<p class="none">Not finding it? '+alertLink('listings-all')+' · '+DCL+' · <a href="'+esc(q)+'" target="_blank" rel="sponsored noopener">Search eBay →</a></p>';
        var foc=document.activeElement&&sec.contains(document.activeElement)?document.activeElement.getAttribute('data-k'):null;
        sec.innerHTML=h;sbAt(null);
        if(foc==='min'||foc==='max'){var el=sec.querySelector('input[data-k="'+foc+'"]');if(el){el.focus();var v=el.value;el.value='';el.value=v}}
      }
      sec.addEventListener('click',function(e){
        var b=e.target.closest('button');if(!b||!sec.contains(b))return;
        if(b.classList.contains('shall')){st.full=true;if(st.seg==='bin')st.type='bin';else if(st.seg==='auc')st.type='auc';return draw()}
        if(b.hasAttribute('data-seg')){st.seg=b.getAttribute('data-seg');return draw()}
        if(b.classList.contains('shmore')){st.all=true;return draw()}
        if(b.classList.contains('shclr')){st.kind=st.bucket=st.type=st.cond=st.ed=st.pr='';st.ending=false;st.min=st.max='';st.all=false;return draw()}
        var k=b.getAttribute('data-k'),v=b.getAttribute('data-v');if(!k)return;st.all=false;
        if(k==='kind'){st.kind=v;st.bucket=''}else if(k==='bucket'){st.bucket=st.bucket===v?'':v;st.kind=''}
        else if(k==='type'){st.type=st.type===v?'':v}else if(k==='ending'){st.ending=!st.ending}
        draw()});
      sec.addEventListener('change',function(e){var k=e.target.getAttribute('data-k');if(!k)return;st[k]=e.target.value;if(k!=='sort')st.all=false;draw()});
      var tm;sec.addEventListener('input',function(e){var k=e.target.getAttribute('data-k');if(k!=='min'&&k!=='max')return;st[k]=e.target.value;st.all=false;clearTimeout(tm);tm=setTimeout(draw,350)});
      draw();
    });
})();
/* Edition picker (Dec 1 redesign): cards printed in 1st Edition and Unlimited get two tabs in the first screen. A tab
   swaps the headline value, the Shop on eBay link and label, the Prices by grade table, filters Available to buy (via the
   jonin:ed event) and the recent sales rows. Nothing is pooled across editions. */
(function(){
  var tabs=document.querySelector('.cp3 .vtabs');
  var shop=document.querySelector('.shopbtn'),eds=shop?(shop.getAttribute('data-eds')||'').split('|'):[];
  function apply(ed){
    if(tabs)[].forEach.call(tabs.querySelectorAll('[data-ed]'),function(b){var on=b.getAttribute('data-ed')===ed;b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1});
    [].forEach.call(document.querySelectorAll('.hval[data-ved],.gtab[data-ved]'),function(x){x.hidden=x.getAttribute('data-ved')!==ed});
    var i=eds.indexOf(ed);
    if(shop&&i>-1&&shop.getAttribute('data-href-'+i)){shop.href=shop.getAttribute('data-href-'+i);shop.firstChild.nodeValue=shop.getAttribute('data-label-'+i);shop.setAttribute('data-jt-edition',ed)}
    var n=0;[].forEach.call(document.querySelectorAll('.pxfree .pvsr'),function(r){var t=(r.querySelector('.pvty')||r).textContent;var ok=t.indexOf(ed)>-1||!/1st Edition|Unlimited/.test(t);r.hidden=!ok;if(ok)n++});
    var box=document.querySelector('.pxfree .pvsl');if(box){var m=box.querySelector('.vednone');if(!n&&!m){m=document.createElement('p');m.className='none vednone';box.appendChild(m)}if(m){m.hidden=!!n;m.textContent='No recent '+ed+' sales.'}}
    document.dispatchEvent(new CustomEvent('jonin:ed',{detail:ed}));
  }
  window.joninEd=function(){var t=tabs&&tabs.querySelector('[aria-selected="true"]');return t?t.getAttribute('data-ed'):''};
  if(!tabs)return;
  tabs.addEventListener('click',function(e){var b=e.target.closest('[data-ed]');if(b)apply(b.getAttribute('data-ed'))});
  tabs.addEventListener('keydown',function(e){if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;var bs=[].slice.call(tabs.querySelectorAll('[data-ed]')),i=bs.indexOf(document.activeElement);if(i<0)return;var j=(i+(e.key==='ArrowRight'?1:bs.length-1))%bs.length;bs[j].focus();apply(bs[j].getAttribute('data-ed'))});
  // Recent sales can be swapped in by acct.js after sign-in: filter them again when that happens.
  var sal=document.getElementById('sales');if(sal&&'MutationObserver' in window)new MutationObserver(function(){var c=window.joninEd();if(c&&!sal._busy){sal._busy=1;apply(c);sal._busy=0}}).observe(sal,{childList:true,subtree:false});
  var cur=tabs.querySelector('[aria-selected="true"]');if(cur)setTimeout(function(){apply(cur.getAttribute('data-ed'))},0);
})();
/* Phone sticky shop bar (Dec 1 redesign): the headline value + Shop on eBay, only on phones, only while neither the
   main Shop button nor the listings are on screen. Same link as the main button (follows the edition picker), tagged
   jonin_card-stickybar. PLACEHOLDER breakpoint 760px. */
(function(){
  var shop=document.querySelector('.shopbtn');if(!shop||!('IntersectionObserver' in window))return;
  var bar=document.createElement('div');bar.className='shbarfix';bar.setAttribute('aria-hidden','true');
  bar.innerHTML='<span class="sbn"><small></small><b></b></span><a class="sbb" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="shop" data-jt-placement="sticky" tabindex="-1"></a>';
  document.body.appendChild(bar);
  var a=bar.querySelector('.sbb');
  function fill(){var v=document.querySelector('.hval:not([hidden])');
    bar.querySelector('small').textContent=v&&v.querySelector('.vlab')?v.querySelector('.vlab').textContent:'';
    var num=v&&v.querySelector('.vnum:not(.vnone)');bar.querySelector('b').textContent=num?num.textContent:(document.querySelector('.hero h1')||{}).textContent||'';
    // Week 1 trust stops (Dec 1): the bar leads to the specific listings, not a generic eBay search.
    if(document.getElementById('buy')){a.href='#buy';a.removeAttribute('target');a.removeAttribute('rel');a.setAttribute('data-jt','sticky-listings');a.textContent='See listings ↓'}
    else{a.href=shop.href.replace(/customid=jonin_card-shop_/,'customid=jonin_card-stickybar_');a.textContent='Search eBay ↗'}
    a.setAttribute('data-jt-edition',shop.getAttribute('data-jt-edition')||'')}
  fill();document.addEventListener('jonin:ed',function(){setTimeout(fill,0)});
  var seen={},mq=window.matchMedia('(max-width:760px)');
  function vis(el){if(!el)return false;var r=el.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight}
  var top=document.querySelector('.cp4 .hvals')||shop;   // .cp4: the shop button lives under the listings
  function upd(){var on=mq.matches&&top.getBoundingClientRect().bottom<0&&!vis(document.getElementById('buy'));bar.classList.toggle('on',on);bar.setAttribute('aria-hidden',on?'false':'true');a.tabIndex=on?0:-1;document.body.classList.toggle('sbon',on)}
  var io=new IntersectionObserver(function(es){es.forEach(function(en){var k=en.target===shop?'shop':'buy';seen[k]=en.isIntersecting});upd()});
  io.observe(shop);
  (function watchBuy(n){var b=document.getElementById('buy');if(b)io.observe(b);else if(n<40)setTimeout(function(){watchBuy(n+1)},250)})(0);
  var tick=0;window.addEventListener('scroll',function(){if(tick)return;tick=requestAnimationFrame(function(){tick=0;upd()})},{passive:true});
  if(mq.addEventListener)mq.addEventListener('change',upd);
})();
/* ♡ Want under the scan (Dec 1 redesign; moved from the old phone bar): adds this card to the want list in one tap, for
   the edition picked, through the collection editor (card-coll.js joninWant), with Undo. (The "also alert me" offer in the
   toast went when the 🔔 Alert button joined it, Dec 1.) */
(function(){
  var wb=document.querySelector('[data-wantgo]');if(!wb)return;
  var id=(document.getElementById('coll')||{}).getAttribute?document.getElementById('coll').getAttribute('data-card'):'';
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  wb.addEventListener('click',function(){if(!window.joninWant)return;wb.disabled=true;
    window.joninWant(window.joninEd?window.joninEd():'',function(on,undo){wb.disabled=false;if(on==null){var c=document.getElementById('coll');if(c)c.scrollIntoView({behavior:'smooth',block:'center'});return}
      wb.textContent=document.querySelector('.cp4')?(on?'Wanted':'Want'):on?'♥ Wanted':'♡ Want';wb.setAttribute('aria-pressed',on?'true':'false');toast(on?'Added to your want list':'Removed from your want list',undo,on)})});
  function toast(msg,undo,on){var o=document.querySelector('.wtoast');if(o)o.remove();var t=document.createElement('p');t.className='vtoast wtoast';t.setAttribute('role','status');
    t.innerHTML=esc(msg)+' · <button type="button">Undo</button>';
    t.querySelector('button').onclick=function(){t.remove();undo&&undo();wb.textContent=document.querySelector('.cp4')?(on?'Want':'Wanted'):on?'♡ Want':'♥ Wanted'};document.body.appendChild(t);setTimeout(function(){t.remove()},6000)}
})();
/* 🔔 Alert under the scan (David, Dec 1): opens the quick alert popup (quick-alert.js, via data-qalert). Shows
   "🔔 Alerting" once the member's alerts load and one is on for this card. */
(function(){
  var b=document.querySelector('[data-alertgo]');if(!b)return;var id=b.getAttribute('data-qalert');
  document.addEventListener('jonin:alerts',function(e){var n=(e.detail&&e.detail.ids||{})[id]||0;
    b.textContent=document.querySelector('.cp4')?(n?'Alerting':'Alert'):n?'🔔 Alerting':'🔔 Alert';b.setAttribute('aria-pressed',n?'true':'false');b.title=n?'You have '+n+' alert'+(n===1?'':'s')+' on this card':''});
})();
/* Alerts pitch under Shop on eBay (David, Dec 5 2026). Proof line: how many listings of this card Jonin saw in the last
   30 days (card_alert_proof, db/093), shown only from PROOF_MIN up so a quiet card never looks dead. Once the member has
   an alert on this card, the button says so and the explainer steps aside. PLACEHOLDER wording and PROOF_MIN. */
(function(){
  var box=document.querySelector('.apitch');if(!box)return;
  var a=box.querySelector('.alertlink'),pl=box.querySelector('.apl'),pf=box.querySelector('[data-aproof]'),id=a&&a.getAttribute('data-qalert');if(!id)return;
  var PROOF_MIN=2;
  fetch('https://cfzpayanhvvqtkuqfgof.supabase.co/rest/v1/rpc/card_alert_proof',{method:'POST',
    headers:{apikey:'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe','Content-Type':'application/json'},body:JSON.stringify({p_card_id:id})})
    .then(function(r){return r.ok?r.json():null}).then(function(n){n=+n||0;if(n<PROOF_MIN||!pf)return;
      pf.innerHTML='Would have caught <b>'+n+' listings</b> in the last 30 days.';pf.hidden=false}).catch(function(){});
  document.addEventListener('jonin:alerts',function(e){var n=(e.detail&&e.detail.ids||{})[id]||0;
    a.innerHTML=n?'<span aria-hidden="true">🔔</span> Alert on · Edit':'<span aria-hidden="true">🔔</span> Get pinged when this lists';
    if(pl)pl.hidden=!!n;if(pf&&n)pf.hidden=true});
})();
/* Card page cleanup (.cp4, David Dec 6 2026): the left column (scan, buttons, Card details, card text) stays in view.
   When it's taller than the screen it scrolls with the page until its end shows, then holds there. */
(function(){
  var side=document.querySelector('.cp4 .side');if(!side)return;
  function fit(){var top=84,room=innerHeight-side.offsetHeight-16;side.style.top=Math.min(top,room)+'px'}
  fit();addEventListener('resize',fit);if('ResizeObserver' in window)new ResizeObserver(fit).observe(side);
})();
/* .cp4 Value panel tabs (David, Dec 6 2026): Recent sales / By grade / Price history. "all grades" links (#prices)
   open the By grade tab. */
(function(){
  var bar=document.querySelector('.cp4 .ptabs');if(!bar)return;
  var btns=[].slice.call(bar.querySelectorAll('[data-pt]')),panes=[].slice.call(document.querySelectorAll('.cp4 .ptab'));
  function pick(k){btns.forEach(function(b){b.setAttribute('aria-selected',b.getAttribute('data-pt')===k?'true':'false')});
    panes.forEach(function(p){p.hidden=p.getAttribute('data-pt')!==k})}
  bar.addEventListener('click',function(e){var b=e.target.closest('[data-pt]');if(b)pick(b.getAttribute('data-pt'))});
  document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href="#prices"]');if(!a)return;
    e.preventDefault();pick('grades');bar.scrollIntoView({behavior:'smooth',block:'start'})});
})();
