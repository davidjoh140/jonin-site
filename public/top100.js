/* Graded / Raw tabs (David, Dec 6 2026): show one list at a time. Without JS both lists show and the tabs are anchors.
   #raw (or #graded) in the address opens that tab. */
(function(){
  var tabs=document.querySelectorAll('.t1tab[data-tab]');if(tabs.length<2)return;
  function show(id,push){
    var ok=false;for(var i=0;i<tabs.length;i++)if(tabs[i].getAttribute('data-tab')===id)ok=true;
    if(!ok)id=tabs[0].getAttribute('data-tab');
    for(var j=0;j<tabs.length;j++){var t=tabs[j],on=t.getAttribute('data-tab')===id,sec=document.getElementById(t.getAttribute('data-tab'));
      t.setAttribute('aria-selected',on?'true':'false');if(sec)sec.hidden=!on}
    if(push&&history.replaceState)history.replaceState(null,'','#'+id);
  }
  for(var k=0;k<tabs.length;k++)tabs[k].addEventListener('click',function(ev){ev.preventDefault();show(this.getAttribute('data-tab'),true)});
  // Keep the tab bar just under the site header, whose height changes with screen width.
  var bar=document.querySelector('.t1tabs'),hd=document.querySelector('body>header');
  function pin(){if(bar&&hd)bar.style.top=Math.round(hd.getBoundingClientRect().height)+'px'}
  pin();window.addEventListener('resize',pin);
  show((location.hash||'').slice(1),false);
  window.addEventListener('hashchange',function(){show((location.hash||'').slice(1),false)});
})();
/* /top-100/ (David, Dec 2 2026): each row shows the cheapest copy of that card for sale right now, from the same
   strip_listings() RPC the listing strips use. Graded list rows only show graded copies, raw list rows only raw copies.
   Rows with nothing listed stay as they are. Affiliate tag: jonin_top100-<graded|raw>_<card>. */
(function(){
  var SUPA='https://cfzpayanhvvqtkuqfgof.supabase.co',KEY='sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  // Same EPN format as strips.js and pipeline/build_pages.py epn(); keep them in step.
  var EPNB='mkevt=1&mkcid=1&mkrid=711-53200-19255-0&campid=5339262225&toolid=10001&customid=';
  function tag(spot,key){return EPNB+('jonin_'+spot+'_'+key).toLowerCase().replace(/[^a-z0-9_-]+/g,'-').slice(0,100)}
  function cslug(id){return String(id).toLowerCase().replace(/:/,'-').replace(/[^a-z0-9_-]+/g,'-')}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function money(v){v=+v;return '$'+(v>=100?Math.round(v).toLocaleString('en-US'):v.toFixed(2).replace(/\.00$/,''))}
  function raw(x){return !x.grader||x.grader==='Raw'}
  function gl(x){return raw(x)?'Raw':(x.grader+' '+(x.grade||'')).trim()}
  var slots=document.querySelectorAll('.t1buy[data-card]');if(!slots.length)return;
  var ids={};for(var i=0;i<slots.length;i++)ids[slots[i].getAttribute('data-card')]=1;
  var st=document.createElement('style');st.textContent=
    '.t1buy:empty{display:none}.t1buy a{display:inline-flex;align-items:center;gap:6px;margin-top:4px;font:600 12px/1.2 Inter,sans-serif;color:var(--acc);text-decoration:none}'+
    '.t1buy a:hover{text-decoration:underline}.t1buy b{font-weight:800}';
  document.head.appendChild(st);
  // strip_listings returns at most 500 rows, newest first, so ask in small batches so each card's cheapest copy is in.
  var all=Object.keys(ids),calls=[];
  for(var j=0;j<all.length;j+=25)calls.push(fetch(SUPA+'/rest/v1/rpc/strip_listings',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},
    body:JSON.stringify({p_card_ids:all.slice(j,j+25),p_rare:false,p_min:0,p_limit:500})})
    .then(function(r){return r.ok?r.json():[]}).catch(function(){return []}));
  Promise.all(calls).then(function(parts){return [].concat.apply([],parts)}).then(function(rows){
      var cheap={};
      (rows||[]).forEach(function(x){
        if(!/^\d{9,13}$/.test(x.item_id||''))return;
        var k=x.card_id+'|'+(raw(x)?'r':'g'),c=cheap[k];
        if(!c||+x.price<+c.price)cheap[k]=x});
      for(var i=0;i<slots.length;i++){
        var el=slots[i],kind=el.getAttribute('data-kind'),x=cheap[el.getAttribute('data-card')+'|'+kind];
        if(!x)continue;
        var auc=x.kind==='AUCTION',spot='top100-'+(kind==='g'?'graded':'raw');
        el.innerHTML='<a href="https://www.ebay.com/itm/'+x.item_id+'?'+tag(spot,cslug(x.card_id))+'" target="_blank" rel="sponsored noopener"'+
          ' data-jt="ebay-click" data-jt-kind="'+spot+'" data-jt-card="'+esc(cslug(x.card_id))+'" data-jt-price="'+(+x.price||0)+'"'+
          ' data-jt-grade="'+esc(gl(x))+'" data-jt-type="'+(auc?'auction':'bin')+'" title="'+esc(x.title)+'">'+
          (auc?'Auction now':'For sale now')+': <b>'+money(x.price)+'</b> · '+esc(gl(x))+' on eBay ↗</a>';
      }
    });
})();
