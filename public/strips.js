/* Listings across the site (plan v2 "Listings across the site", rules decided by David 2026-11-30, confirmed 2026-12-01).
   Live eBay listings in a strip on the front page, list pages, character pages and set pages, so more of Jonin's traffic
   reaches a Buy button. One script for every strip: build_pages.py writes a <section class="lstrip"> with the card ids
   and rules, this fills it from the strip_listings() RPC (db/060).

   data-cards   card ids, comma separated, in list order (list pages keep that order)
   data-order   notable  = notable only, auctions ending within 24h first, then newest     (front page)
                rank     = one listing per card (its cheapest), in data-cards order       (list pages)
                mixed    = notable first, then newest                                     (character and set pages)
   data-rare    1 = also every Alt Art /20, Super Rare and Black & Gold listing (front page)
   data-foil    card ids whose prism/spiral/diamond/wavy foil copies count as notable (Naruto, Sasuke, Itachi, Kakashi)
   data-mv      card ids on a Most valuable list (always notable)
   data-min     price floor (front page $25)
   data-n       how many to show (front page 8, elsewhere 6)
   data-spot / data-key   affiliate click tag: jonin_<spot>_<key>; the See all link uses <spot>-seeall
   data-q       eBay search for the "See all N on eBay" link
   PLACEHOLDERS for David: PER_CARD (max listings of one card in a strip, decided for the front page, used everywhere),
   the strip heading wording, and hiding the strip when there's nothing to show. */
(function(){
  var SUPA='https://cfzpayanhvvqtkuqfgof.supabase.co',KEY='sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  // Same EPN format as pipeline/build_pages.py epn() and card-art.js; keep them in step.
  var EPNB='mkevt=1&mkcid=1&mkrid=711-53200-19255-0&campid=5339262225&toolid=10001&customid=';
  var FOILS={'Prism foil':1,'Spiral foil':1,'Diamond foil':1,'Wavy foil':1},PER_CARD=2;
  function tag(spot,key){return EPNB+('jonin_'+spot+(key?'_'+key:'')).toLowerCase().replace(/[^a-z0-9_-]+/g,'-').slice(0,100)}
  function cslug(id){return String(id).toLowerCase().replace(/:/,'-').replace(/[^a-z0-9_-]+/g,'-')}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function money(v){v=+v;return '$'+(v>=100?Math.round(v).toLocaleString('en-US'):v.toFixed(2).replace(/\.00$/,''))}
  function left(d){var ms=new Date(d)-Date.now();if(!(ms>0))return 'ending';var h=ms/36e5;return h<1?Math.max(1,Math.round(ms/6e4))+'m left':h<48?Math.round(h)+'h left':Math.round(h/24)+'d left'}
  function soon(x){return x.kind==='AUCTION'&&x.ends_at&&new Date(x.ends_at)-Date.now()<864e5}
  function gl(x){return x.grader==='Raw'||!x.grader?'Raw':(x.grader+' '+(x.grade||'')).trim()}
  function gcls(x){var g=String(x.grader||'Raw').toLowerCase().replace(/[^a-z]/g,'');return 'g-'+g+((g==='psa'||g==='bgs')&&parseFloat(x.grade)===10?' g-gold':'')}
  function set(s){var o={};String(s||'').split(',').forEach(function(x){x=x.trim();if(x)o[x]=1});return o}
  function css(){if(document.getElementById('lstrip-css'))return;var st=document.createElement('style');st.id='lstrip-css';st.textContent=
    '.lstrip{margin:26px 0}.lstrip h2{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 0 12px}.lstrip h2 span{font:500 13px Inter,sans-serif;color:var(--mute)}'+
    '.lstrip{min-width:0;max-width:100%}.lsg{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:12px}'+
    '.lstrip[data-n="8"] .lsg{grid-template-columns:repeat(4,minmax(0,1fr))}.lstrip[data-n="6"] .lsg{grid-template-columns:repeat(6,minmax(0,1fr))}'+
    '@media (max-width:1000px){.lstrip[data-n] .lsg{grid-template-columns:repeat(3,minmax(0,1fr))}}'+
    '.lsc{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:12px;background:var(--deep,var(--panel));color:var(--ink);text-decoration:none;overflow:hidden;transition:border-color .15s,transform .15s}'+
    '.lsc:hover{border-color:var(--acc);transform:translateY(-2px)}'+
    '.lsi{position:relative;display:block;aspect-ratio:1/1;overflow:hidden;background:var(--panel)}.lsi img{position:absolute;inset:0;width:100%!important;height:100%!important;max-width:none;object-fit:contain;display:block}'+
    '.lsb{position:absolute;left:6px;top:6px;font:800 11px/1.35 Inter,sans-serif;padding:2px 7px;border-radius:6px;white-space:nowrap;background:#2B2B2B;color:#fff;border:1px solid #fff3}'+
    '.lsb.g-raw{background:var(--bg);border:1px solid var(--edge,var(--line));color:var(--ink)}'+
    '.lsb.g-psa,.lsb.g-bgs,.lsb.g-cgc,.lsb.g-sgc,.lsb.g-tag{color:#fff;border:1px solid #fff3;text-shadow:0 1px 1px #0005}'+
    '.lsb.g-psa{background:linear-gradient(180deg,#E3343E,#A30F18)}.lsb.g-bgs{background:linear-gradient(180deg,#3F8BE0,#164A8A)}.lsb.g-cgc{background:linear-gradient(180deg,#34B386,#1B6A4D)}'+
    '.lsb.g-sgc{background:linear-gradient(180deg,#3C3C3C,#0E0E0E)}.lsb.g-tag{background:linear-gradient(180deg,#8B6BE0,#4B2F9C)}'+
    '.lsb.g-gold{background:linear-gradient(135deg,#FFF6C2 0%,#F5C542 30%,#C8921E 62%,#FFE07A 100%);color:#3A2500;border-color:#FFE58A;text-shadow:none}'+
    '.lsi .lsnew{position:absolute;right:6px;top:6px;font:700 10px/1 Inter,sans-serif;padding:4px 6px;border-radius:6px;background:var(--acc);color:#1A0F02}'+
    '.lsm{display:flex;flex-direction:column;gap:3px;padding:9px 10px 10px;flex:1}.lsn{font-weight:700;font-size:14px;line-height:1.25}'+
    '.lsv{font-size:12px;color:var(--mute);line-height:1.3}.lsk{font-size:12px;color:var(--mute)}.lsk.soon{color:var(--acc)}'+
    '.lsp{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:auto;padding-top:6px}.lsp b{font-size:17px}'+
    '.lsbid{font:600 11px Inter,sans-serif;color:var(--mute)}'+
    '.lsbuy{font:700 12px/1 Inter,sans-serif;padding:6px 9px;border-radius:8px;background:var(--acc);color:#1A0F02}.lsc:hover .lsbuy{background:var(--acc2,var(--acc))}'+
    '.lsall{margin:12px 0 0;font-size:14px}.lsall a{color:var(--acc);font-weight:600}.lsnote{font-size:12px;color:var(--mute);margin:6px 0 0}'+
    '@media (max-width:640px){.lstrip[data-n] .lsg{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;gap:10px;padding-bottom:6px;-webkit-overflow-scrolling:touch}.lsc{flex:0 0 44%;min-width:0;scroll-snap-align:start}}';
    document.head.appendChild(st)}
  function fill(el){
    var ids=String(el.getAttribute('data-cards')||'').split(',').filter(Boolean),order=el.getAttribute('data-order')||'mixed';
    var rare=el.getAttribute('data-rare')==='1',foil=set(el.getAttribute('data-foil')),mv=set(el.getAttribute('data-mv'));
    var min=+el.getAttribute('data-min')||0,n=+el.getAttribute('data-n')||6,spot=el.getAttribute('data-spot')||'strip',key=el.getAttribute('data-key')||'';
    var q=el.getAttribute('data-q')||'naruto ccg';
    if(!ids.length&&!rare){el.remove();return}
    fetch(SUPA+'/rest/v1/rpc/strip_listings',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},
      body:JSON.stringify({p_card_ids:ids,p_rare:rare,p_min:min,p_limit:order==='rank'?500:300})})
      .then(function(r){return r.ok?r.json():[]}).catch(function(){return []}).then(function(rows){
        rows=(rows||[]).filter(function(x){return /^\d{9,13}$/.test(x.item_id||'')});
        // Repeat listings (same rule as card pages, David 2026-11-29): same card, title, price, type and grade = one tile, "N available".
        var grp={},uniq=[];rows.forEach(function(x){var k=[x.card_id,String(x.title||'').toLowerCase().replace(/\s+/g,' ').trim(),x.price,x.kind,gl(x)].join('|');
          if(grp[k])grp[k].n++;else{grp[k]=x;x.n=1;uniq.push(x)}});rows=uniq;
        // Front page "notable" (David 2026-11-30): Alt Art /20, Black & Gold or Super Rare; any card on a Most valuable
        // list; or a Naruto/Sasuke/Itachi/Kakashi card in prism, spiral, diamond or wavy foil.
        function notable(x){return x.rarity==='Alt Art /20'||x.rarity==='Super Rare'||x.printing==='Black & Gold foil'||mv[x.card_id]||(foil[x.card_id]&&FOILS[x.printing])}
        var total=rows.length,pick=[];
        var newest=function(a,b){return (b.first_seen_at||'')<(a.first_seen_at||'')?-1:(b.first_seen_at||'')>(a.first_seen_at||'')?1:b.price-a.price};
        if(order==='rank'){
          var cheap={};rows.forEach(function(x){var c=cheap[x.card_id];if(!c||+x.price<+c.price)cheap[x.card_id]=x});
          ids.forEach(function(id){if(cheap[id])pick.push(cheap[id])});
        }else{
          var list=rows.slice();
          if(order==='notable'){list=list.filter(notable);total=list.length;
            list.sort(function(a,b){var sa=soon(a),sb=soon(b);if(sa!==sb)return sa?-1:1;if(sa)return new Date(a.ends_at)-new Date(b.ends_at);return newest(a,b)})}
          else list.sort(function(a,b){var na=!!notable(a),nb=!!notable(b);return na!==nb?(na?-1:1):newest(a,b)});
          var per={};list.forEach(function(x){per[x.card_id]=(per[x.card_id]||0)+1;if(per[x.card_id]<=PER_CARD)pick.push(x)});
        }
        pick=pick.slice(0,n);
        if(!pick.length){el.remove();return}
        css();
        var cut=Date.now()-2*864e5,h=el.querySelector('h2');
        var cards=pick.map(function(x){
          var slab=gl(x)!=='Raw',auc=x.kind==='AUCTION';
          var img=x.image_url?'<img src="'+esc(x.image_url.replace(/s-l\d+\./,'s-l300.'))+'" alt="" loading="lazy" width="300" height="300">':'';
          var ver=[x.edition&&x.edition!=='?'?x.edition:'',x.printing&&x.printing!=='?'&&x.printing!=='Normal'?x.printing:''].filter(Boolean).join(' · ');
          return '<a class="lsc" href="https://www.ebay.com/itm/'+x.item_id+'?'+tag(spot,key||cslug(x.card_id))+'" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="'+esc(spot)+'" data-jt-card="'+esc(cslug(x.card_id))+'" data-jt-price="'+(+x.price||0)+'" data-jt-grade="'+esc(gl(x))+'" data-jt-type="'+(auc?'auction':'bin')+'" title="'+esc(x.title)+'">'+
            '<span class="lsi">'+img+'<span class="lsb '+(slab?gcls(x):'g-raw')+'">'+esc(gl(x))+'</span>'+(x.first_seen_at&&new Date(x.first_seen_at)>cut?'<span class="lsnew">NEW</span>':'')+'</span>'+
            '<span class="lsm"><span class="lsn">'+esc(x.card_name)+'</span>'+(ver?'<span class="lsv">'+esc(ver)+'</span>':'')+
            '<span class="lsk'+(soon(x)?' soon':'')+'">'+(auc?'Auction'+(x.ends_at?' · '+left(x.ends_at):''):'Buy It Now'+(x.best_offer?' · Offers':''))+(x.n>1?' · '+x.n+' available':'')+'</span>'+
            '<span class="lsp"><b>'+(auc?'<small class="lsbid">Bid </small>':'')+money(x.price)+'</b><span class="lsbuy">'+(auc?'Bid':'Buy')+' ↗</span></span></span></a>'});
        var all='https://www.ebay.com/sch/i.html?_nkw='+encodeURIComponent(q)+'&'+tag(spot+'-seeall',key);
        el.innerHTML=(h?h.outerHTML:'<h2>For sale now</h2>')+'<p class="lsnote adn" style="margin:0 0 10px">#ad · As an eBay Partner, Jonin may be compensated if you make a purchase.</p>'+'<div class="lsg">'+cards.join('')+'</div>'+
          '<p class="lsall"><a href="'+esc(all)+'" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="'+esc(spot)+'-seeall">'+(order==='notable'?'More Naruto CCG on eBay':'See all '+(total>=(order==='rank'?500:300)?total+'+':total)+' on eBay')+' →</a></p>'+
          '<p class="lsnote">Live from eBay, updates every ~15 min.</p>';
        el.hidden=false;
      });
  }
  var els=document.querySelectorAll('section.lstrip[data-spot]');for(var i=0;i<els.length;i++)fill(els[i]);
})();
