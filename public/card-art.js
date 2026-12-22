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
  // card-shop.js (Dec 22 2026): picking a version in the sales section shows that version here; with no photo of it
  // yet the main scan stays up and the caption says so. It also uses these photos on its version buttons.
  window.joninPrint=function(pr){if(!pr||pr===base||photos[pr])return show(pr||base);show(base);if(cap)cap.textContent='No photo of the '+pr.toLowerCase()+' yet'};
  function tell(){var o={};if(main&&main.tagName==='IMG')o[base]=main.src;for(var k in photos)o[k]=photos[k].url;document.dispatchEvent(new CustomEvent('jonin:prints',{detail:o}))}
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
      tell();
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
/* Card page cleanup (.cp4, David Dec 6 2026): the left column (scan, buttons, Card details, card text) stays in view.
   When it's taller than the screen it scrolls with the page until its end shows, then holds there. */
(function(){
  var side=document.querySelector('.cp4 .side');if(!side)return;
  function fit(){var top=84,room=innerHeight-side.offsetHeight-16;side.style.top=Math.min(top,room)+'px'}
  fit();addEventListener('resize',fit);if('ResizeObserver' in window)new ResizeObserver(fit).observe(side);
})();
