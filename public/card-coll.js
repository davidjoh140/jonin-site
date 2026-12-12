/* Card page "Your collection" panel + quick navigation (2026-11-26).
   Clicking a card anywhere on the site now opens its card page (the homepage popup is gone), so the collection editor
   lives here. It is the homepage's own editor, embedded (/?embed=coll&card=ID): haves/wants, conditions, slabs with PSA
   cert lookup, lists, scrolls and the sign-up/sell prompts all work exactly as before, from one copy of the code.
   It loads right away for anyone with a collection or an account; first-time visitors (most Google traffic) see a light
   "Add to your collection" button and only load it when they tap. Also: ‹ › arrow keys flip cards, and the feedback
   widget knows which card you're on. */
(function(){
  var box=document.getElementById('coll');
  var id=box&&box.getAttribute('data-card'),name=box&&box.getAttribute('data-name');
  if(id)window.joninFbCard=function(){return {id:id,name:name}};
  function has(k){try{var v=JSON.parse(localStorage.getItem(k)||'null');return !!v}catch(_){return false}}
  function guest(){try{var g=JSON.parse(localStorage.getItem('jonin_guest_v1')||'null');return !!(g&&((g.items&&g.items.length)||(g.slabs&&g.slabs.length)))}catch(_){return false}}
  function load(){if(!box||box.querySelector('iframe'))return;
    var f=document.createElement('iframe');f.title='Your collection';f.setAttribute('scrolling','no');
    f.src='/?embed=coll&card='+encodeURIComponent(id);
    box.classList.add('on');box.innerHTML='<p class="mt cload">Loading your collection…</p>';box.appendChild(f);
    f.addEventListener('load',function(){var l=box.querySelector('.cload');if(l)l.remove()});
  }
  // One-tap want (card page redesign part 2, David 2026-11-30): the phone bar's ♡ toggles this card's want in the embedded
  // editor (same code and storage as the panel), for the version picked in the edition tabs, else the first version.
  // cb(on, undo): on = wanted after the tap, or null if the editor didn't load. undo() taps it back.
  window.joninWant=function(ed,cb){if(!box)return cb&&cb(null);load();var f=box.querySelector('iframe'),n=0;
    (function go(){var d=null;try{d=f.contentDocument}catch(_){}var bs=d?[].slice.call(d.querySelectorAll('#mycoll [data-want]')):[];
      if(!bs.length){if(++n<80)return setTimeout(go,250);return cb&&cb(null)}
      var b=bs.filter(function(x){var r=x.parentNode;return ed&&r&&r.textContent.indexOf(ed)>-1})[0]||bs[0],j=b.getAttribute('data-want');
      var tap=function(after){var x=d.querySelector('#mycoll [data-want="'+j+'"]');if(x)x.click();setTimeout(function(){var y=d.querySelector('#mycoll [data-want="'+j+'"]');after&&after(!!y&&y.getAttribute('aria-pressed')==='true')},350)};
      tap(function(on){cb&&cb(on,function(){tap()})})})()};
  if(box){
    // Starts when the box is near the screen (audit fix 2026-11-27): on phones it sits below the card image, so the page
    // shows first and the collection box loads as you scroll toward it.
    if(has('sb-cfzpayanhvvqtkuqfgof-auth-token')||guest()){
      if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){if(es.some(function(x){return x.isIntersecting})){io.disconnect();load()}},{rootMargin:'400px 0px'});io.observe(box)}
      else load()}
    // Dec 1 redesign: the "+ Add to collection" button sits under the scan, outside the box.
    document.addEventListener('click',function(e){if(e.target.closest('[data-collgo]')){load();box.scrollIntoView({behavior:'smooth',block:'nearest'})}});
  }
  // Collectors who own this card (David, 2026-12-12): shared profiles only, from card_owners() (db/118). Loads when
  // scrolled near; stays empty when no shared collector owns it (PLACEHOLDER). Slab grades show only if the member shows slabs.
  if(box&&id){
    var sec=document.createElement('section');sec.className='cown';box.parentNode.insertBefore(sec,box.nextSibling);
    var THF=['naruto','sasuke','itachi','kakashi','gaara','hinata','sakura','rock-lee'];
    var es=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
    var av=function(o){var sl=o.fav,a=o.avatar;return !sl?'':a==='portrait'&&THF.indexOf(sl)>-1?'/theme-faces/'+sl+'.webp':a==='action'?'/char-art/'+sl+'.webp':'/chars/'+sl+'.webp'};
    var GEM='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h11l4 5.2L12 20.8 2.5 8.7z M2.5 8.7h19 M9 3.5 7.6 8.7 12 20.8l4.4-12.1L15 3.5"/></svg>';
    var st=document.createElement('style');st.textContent='.cown{margin:16px 0;min-height:1px}.cown:empty{margin:0}.cown h2{font:800 20px "Baloo 2",sans-serif;margin:0 0 8px}'+
      '.cown ul{list-style:none;margin:0 0 6px;padding:0;display:flex;flex-wrap:wrap;gap:8px}'+
      '.cown li a{display:inline-flex;align-items:center;gap:8px;padding:5px 12px 5px 5px;border:1px solid var(--line);border-radius:999px;background:var(--panel);color:inherit;text-decoration:none;font-size:14px}'+
      '.cown li a:hover{border-color:var(--acc)}.cown .oa{width:30px;height:30px;border-radius:50%;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;background:rgba(255,255,255,.08);font-weight:800}'+
      '.cown .oa img{display:block;width:30px!important;height:30px!important;max-width:none!important;object-fit:cover;transform:none!important;filter:none!important}.cown .oa.founding{box-shadow:0 0 0 2px #F2C14E}.cown .oa.premium{box-shadow:0 0 0 2px #E2553B}'+
      '.cown small{opacity:.7;font-size:12px}.cown .ptitle{margin-left:0}.cown p{font-size:14px;opacity:.8;margin:4px 0 0}';
    document.head.appendChild(st);
    var go=function(){fetch('https://cfzpayanhvvqtkuqfgof.supabase.co/rest/v1/rpc/card_owners',{method:'POST',headers:{apikey:'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe','Content-Type':'application/json'},body:JSON.stringify({p_card:id,p_limit:24})})
      .then(function(r){return r.ok?r.json():null}).then(function(d){if(!d||!d.total)return;
        var li=(d.owners||[]).map(function(o){var src=av(o),pic=src?'<img src="'+es(src)+'" alt="" width="30" height="30" loading="lazy">':es((o.handle||'?').charAt(0).toUpperCase());
          return '<li><a href="/u/'+encodeURIComponent(o.slug)+'/"><span class="oa '+es(o.badge||'')+'">'+pic+'</span><span>'+es(o.handle||'Collector')+(o.slabs?' <small>· '+es(o.slabs)+'</small>':'')+'</span>'+(o.title?'<span class="ptitle sm">'+GEM+' '+es(o.title)+'</span>':'')+'</a></li>'}).join('');
        var more=d.total-(d.owners||[]).length;
        sec.innerHTML='<h2>Collectors who own this card</h2><ul>'+li+'</ul><p>'+(more>0?'+'+more+' more. ':'')+'<a href="/collectors/">Browse all collectors</a></p>';sec.classList.add('on')})
      .catch(function(){})};
    if('IntersectionObserver' in window){var io2=new IntersectionObserver(function(x){if(x.some(function(y){return y.isIntersecting})){io2.disconnect();go()}},{rootMargin:'600px 0px'});io2.observe(sec)}else go();
  }
  // ← → flip to the previous / next card (not while typing).
  document.addEventListener('keydown',function(e){
    if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
    var t=e.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;
    var k=e.key==='ArrowLeft'?'prev':e.key==='ArrowRight'?'next':'';if(!k)return;
    var a=document.querySelector('.cnav a[data-key="'+k+'"]');if(a){e.preventDefault();location.href=a.href}
  });
})();
