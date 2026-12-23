/* Character theme picker for jonin.cards. Load in <head> (no defer) so the theme applies before first paint.
   Theme picker removed (David, Dec 6 2026): everyone sees the Jonin colors, a saved theme is ignored, no picker in
   the header and no Theme row in the account menu (acct.js reads JONIN_THEMES, now not set). THEMES_ON brings it back. */
(function(){
  var T=[
    {id:'jonin',f:'/apple-touch-icon.png',  n:'Jonin',   d:'Night & Akatsuki red', bg:'#15120F',a:'#C9474B',c:'#E0603F'},
    {id:'naruto',f:'/theme-faces/naruto.webp', n:'Naruto',  d:'Orange & navy',        bg:'#17130F',a:'#FF7A00',c:'#263A6E'},
    {id:'sasuke',f:'/theme-faces/sasuke.webp', n:'Sasuke',  d:'Purple & Chidori blue',bg:'#12121F',a:'#6A3FD6',c:'#7FB2FF'},
    {id:'itachi',f:'/theme-faces/itachi.webp', n:'Itachi',  d:'Black & crimson moon', bg:'#0D0A0B',a:'#C3141E',c:'#E5484D'},
    {id:'kakashi',f:'/theme-faces/kakashi.webp',n:'Kakashi', d:'Silver & steel blue',  bg:'#12171B',a:'#3F6E86',c:'#B8D5E4'},
    {id:'gaara',f:'/theme-faces/gaara.webp',  n:'Gaara',   d:'Sand & brick',         bg:'#1A1410',a:'#A8322A',c:'#D9A65A'},
    {id:'hinata',f:'/theme-faces/hinata.webp', n:'Hinata',  d:'Lavender',             bg:'#15142A',a:'#7B67D1',c:'#C4B2F5'},
    {id:'sakura',f:'/theme-faces/sakura.webp', n:'Sakura',  d:'Cherry blossom pink',  bg:'#1A1216',a:'#D94B7F',c:'#F48FB1'},
    {id:'leaf',f:'/theme-faces/rock-lee.webp',   n:'Hidden Leaf',d:'Forest green',      bg:'#0F1712',a:'#2E8B4A',c:'#7FCB6B'}
  ];
  var K='jtheme',root=document.documentElement,THEMES_ON=false;
  function get(){if(!THEMES_ON)return 'jonin';try{return localStorage.getItem(K)||'jonin'}catch(_){return 'jonin'}}
  function find(id){for(var i=0;i<T.length;i++)if(T[i].id===id)return T[i];return T[0]}
  function apply(id){
    var t=find(id);
    if(t.id==='jonin')root.removeAttribute('data-theme');else root.setAttribute('data-theme',t.id);
    var m=document.querySelector('meta[name=theme-color]');if(m)m.setAttribute('content',t.bg);
    return t;
  }
  apply(get());
  if(THEMES_ON)window.JONIN_THEMES=T;
  window.joninSetTheme=function(id){var t=apply(id);try{localStorage.setItem(K,t.id)}catch(_){}var b=document.querySelector('.tp .tpb');if(b){b.querySelector('.tsw').setAttribute('style',st(t));b.querySelector('.tpn').textContent=t.n;document.querySelectorAll('.tp [data-t]').forEach(function(y){y.setAttribute('aria-checked',y.getAttribute('data-t')===t.id)})}return t.id};
  function st(t){return '--a:'+t.bg+';--b:'+t.a+';--c:'+t.c+";--f:url('"+t.f+"')"}
  function sw(t){return 'style="'+st(t)+'"'}
  function build(){
    if(!THEMES_ON)return;
    var hw=document.querySelector('header .hw');if(!hw||hw.querySelector('.tp')||hw.querySelector('#acct'))return; // pages with the profile button keep the theme in its menu
    var cur=find(get());
    var w=document.createElement('div');w.className='tp';
    w.innerHTML='<button type="button" class="tpb" aria-haspopup="menu" aria-expanded="false" aria-label="Theme: '+cur.n+'" title="Change theme"><span class="tsw" '+sw(cur)+'></span><span class="tpn">'+cur.n+'</span></button>'+
      '<div class="tpl" role="menu" hidden>'+T.map(function(t){return '<button type="button" role="menuitemradio" data-t="'+t.id+'" aria-checked="'+(t.id===cur.id)+'"><span class="tsw" '+sw(t)+'></span><span>'+t.n+'<small>'+t.d+'</small></span></button>'}).join('')+'</div>';
    var sell=hw.querySelector('.sell');if(sell)hw.insertBefore(w,sell);else hw.appendChild(w);
    var b=w.querySelector('.tpb'),l=w.querySelector('.tpl');
    function open(o){l.hidden=!o;b.setAttribute('aria-expanded',o);if(o){var s=l.querySelector('[aria-checked=true]')||l.querySelector('button');s.focus()}}
    b.addEventListener('click',function(){open(l.hidden)});
    l.addEventListener('click',function(ev){
      var x=ev.target.closest('[data-t]');if(!x)return;
      var t=apply(x.getAttribute('data-t'));try{localStorage.setItem(K,t.id)}catch(_){}
      l.querySelectorAll('[data-t]').forEach(function(y){y.setAttribute('aria-checked',y===x)});
      b.querySelector('.tsw').setAttribute('style',st(t));
      b.querySelector('.tpn').textContent=t.n;b.setAttribute('aria-label','Theme: '+t.n);
      open(false);b.focus();
    });
    l.addEventListener('keydown',function(ev){
      var bs=[].slice.call(l.querySelectorAll('button')),i=bs.indexOf(document.activeElement);
      if(ev.key==='Escape'){open(false);b.focus()}
      else if(ev.key==='ArrowDown'){ev.preventDefault();bs[(i+1)%bs.length].focus()}
      else if(ev.key==='ArrowUp'){ev.preventDefault();bs[(i-1+bs.length)%bs.length].focus()}
    });
    document.addEventListener('click',function(ev){if(!w.contains(ev.target)&&!l.hidden)open(false)});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',build);else build();
})();
/* Jonin's own visitor counter (site_events, read by the Jonin Hub Traffic tab): one anonymous "view" per page load,
   with the page's path. Before this (Dec 2) only the homepage app logged views, so the Hub saw 4 pages.
   The homepage ("/") still logs its own view from home.js (page = cards / mine / user), so it's skipped here.
   D04 privacy: path only, never anything after ? or #. Admin pages and embedded frames aren't counted. */
(function(){
  if(window.top!==window)return;
  var p=location.pathname.replace(/index\.html$/,'');
  if(p==='/'||/^\/admin(\/|$)/.test(p))return;
  var VID='';try{VID=localStorage.getItem('jv')||'';if(!VID){VID=Math.random().toString(36).slice(2,12);localStorage.setItem('jv',VID)}}catch(_){}
  var rf='';try{rf=document.referrer?new URL(document.referrer).hostname:''}catch(_){}
  try{fetch('https://cfzpayanhvvqtkuqfgof.supabase.co/rest/v1/site_events',{method:'POST',keepalive:true,
    headers:{apikey:'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe','Content-Type':'application/json',Prefer:'return=minimal'},
    body:JSON.stringify({kind:'view',page:p.slice(0,120),ref:rf.slice(0,80)||null,visitor:VID})}).catch(function(){})}catch(_){}
})();
/* Umami visitor analytics (cloud.umami.is, Jonin site). theme.js loads on every public page, so this covers the whole site. */
(function(){
  if(document.querySelector('script[data-website-id]'))return;
  if(window.top!==window)return;   // the card page's embedded collection panel isn't a page view
  var s=document.createElement('script');
  s.defer=true;s.src='https://cloud.umami.is/script.js';
  s.setAttribute('data-website-id','8f5abd87-d29c-4e49-8544-c1ca76ff15b0');
  s.setAttribute('data-domains','jonin.cards');
  // D04 privacy: never send anything after ? or # (sign-in codes, reset tokens, invite codes ride there)
  s.setAttribute('data-exclude-search','true');s.setAttribute('data-exclude-hash','true');
  document.head.appendChild(s);
})();
/* Visitor tracking for sign-ups (Umami custom events) and the "New to Jonin?" box.
   - Remembers the first page a visitor ever landed on (and where from: google, instagram...) for 30 days,
     plus this visit's landing page, and sends them with every event so Umami shows which pages bring members.
   - window.jtrack(name, props) sends an event; links with data-jt="name" send one on click (data-jt-* become props).
   - "signup" fires once per new account (account made in the last 30 minutes), whichever sign-up form was used. */
(function(){
  var AUTH='sb-cfzpayanhvvqtkuqfgof-auth-token';
  function ls(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}}
  function ss(k,v){try{if(v===undefined)return sessionStorage.getItem(k);sessionStorage.setItem(k,v)}catch(e){return null}}
  function src(){var r='';try{r=document.referrer?new URL(document.referrer).hostname:''}catch(e){}
    if(!r||/(^|\.)jonin\.cards$/.test(r))return r?'internal':'direct';
    var m=r.match(/google|bing|duckduckgo|yahoo|instagram|facebook|reddit|discord|youtube|tiktok|twitter|x\.com/);return m?m[0].replace('.com',''):r}
  var path=location.pathname;
  // Tagged links (growth week 1): utm_source / utm_medium / utm_campaign / utm_content from the address. Umami is told to
  // drop everything after "?" (privacy, D04), so they are read here: kept for this visit, as the last tagged visit
  // (30 days) and on the first-visit record, and sent with every event. The homepage saves them on new profiles.
  function utm(){var o={},q;try{q=new URLSearchParams(location.search)}catch(e){return null}
    ['source','medium','campaign','content'].forEach(function(k){var v=q.get('utm_'+k);if(v)o[k]=v.replace(/[^\w.\-]/g,'').slice(0,80)});return o.source?o:null}
  var tag=utm();
  if(tag){ss('jt_utm',JSON.stringify(tag));ls('jt_last',JSON.stringify({u:tag,p:path,t:Date.now()}))}
  if(!ss('jt_land')){ss('jt_land',path);ss('jt_src',tag?tag.source:src())}
  var first=null;try{first=JSON.parse(ls('jt_first')||'null')}catch(e){}
  if(!first||Date.now()-first.t>30*864e5){first={p:path,s:ss('jt_src')||src(),t:Date.now()};if(tag)first.u=tag;ls('jt_first',JSON.stringify(first))}
  var cur=null;try{cur=JSON.parse(ss('jt_utm')||'null')}catch(e){}
  function base(){var d={page:path,landing:ss('jt_land')||path,source:ss('jt_src')||'',first_landing:first.p,first_source:first.s};
    if(cur){d.utm_source=cur.source;if(cur.medium)d.utm_medium=cur.medium;if(cur.campaign)d.utm_campaign=cur.campaign}return d}
  var q=[];
  // eBay clicks also go into Jonin's own counter (site_events kind 'ebay', Dec 4): page = where the click happened,
  // term = the link's tag minus "jonin_" (spot_key). Jonin Hub → Traffic joins these with Google and EPN earnings.
  // ref = "itm:<eBay item number>" for listing links (Dec 16, David OK'd): phone clicks open the eBay app, which drops
  // our customid, so the Hub matches untagged EPN sales back to the card/spot by the item clicked + click time.
  function logEbay(p){var v='';
    try{v=localStorage.getItem('jv')||'';if(!v){v=Math.random().toString(36).slice(2,12);localStorage.setItem('jv',v)}}catch(_){}
    var t=(p.spot||'untagged')+(p.key?'_'+p.key:'');
    try{fetch('https://cfzpayanhvvqtkuqfgof.supabase.co/rest/v1/site_events',{method:'POST',keepalive:true,
      headers:{apikey:'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe','Content-Type':'application/json',Prefer:'return=minimal'},
      body:JSON.stringify({kind:'ebay',page:location.pathname.replace(/index\.html$/,'').slice(0,120),term:t.slice(0,80),ref:p.item?('itm:'+p.item).slice(0,80):null,visitor:v})}).catch(function(){})}catch(_){}}
  // Scanner opens and Raw/Graded switches (Dec 18, David OK'd) also go into site_events (kind = event name, term = mode),
  // so Jonin Hub → Growth → Scanner can see people who open the scanner and leave without scanning. Path only (D04).
  function logScan(name,p){var v='';
    try{v=localStorage.getItem('jv')||'';if(!v){v=Math.random().toString(36).slice(2,12);localStorage.setItem('jv',v)}}catch(_){}
    try{fetch('https://cfzpayanhvvqtkuqfgof.supabase.co/rest/v1/site_events',{method:'POST',keepalive:true,
      headers:{apikey:'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe','Content-Type':'application/json',Prefer:'return=minimal'},
      body:JSON.stringify({kind:name.slice(0,40),page:location.pathname.replace(/index\.html$/,'').slice(0,120),term:String(p.mode||'').slice(0,80)||null,visitor:v})}).catch(function(){})}catch(_){}}
  window.jtrack=function(name,props){var d=base();for(var k in props||{})d[k]=props[k];
    if(name==='ebay-click')logEbay(props||{});
    if(name==='card-scan-open'||name==='card-scan-mode')logScan(name,props||{});
    if(window.umami&&umami.track)umami.track(name,d);else q.push([name,d])};
  var tries=0,iv=setInterval(function(){if(window.umami&&umami.track){clearInterval(iv);q.forEach(function(x){umami.track(x[0],x[1])});q=[]}else if(++tries>40)clearInterval(iv)},500);
  // eBay clicks (Dec 1, David: "see what they click on"): every eBay link sends ebay-click. The link's EPN customid
  // (jonin_<spot>_<card or page>) gives spot + card; link = listing | sold | search. Listing links add price, grade,
  // type (auction/bin) and deal (yes/no) through data-jt-* attributes where the page knows them.
  function ebayInfo(h){var o={},m=/[?&]customid=([^&#]+)/.exec(h||'');
    o.link=/\/itm\//.test(h)?'listing':/LH_Sold=1|LH_Complete=1/.test(h)?'sold':'search';
    var it=/\/itm\/(?:[^\/?#]*\/)?(\d{9,15})/.exec(h||'');if(it)o.item=it[1];
    if(m){var p=decodeURIComponent(m[1]).split('_');if(p[1])o.spot=p[1];if(p.length>2)o.key=p.slice(2).join('_')}
    return o}
  document.addEventListener('click',function(ev){var l=ev.target.closest&&ev.target.closest('a[href]');
    if(l&&!l.hasAttribute('data-jt')){var h=l.getAttribute('href')||'';
      if(/(^|\/\/)(www\.)?ebay\.com\//.test(h)){jtrack('ebay-click',ebayInfo(h));return}
      var az=/\/\/www\.amazon\.com\/dp\/([A-Z0-9]{10})/.exec(h);if(az){jtrack('amazon-click',{item:az[1]});return}
      var n=/sell\.jonin\.cards/.test(h)?'sell-click':/^\/club\//.test(h)?'premium-click':/instagram\.com/.test(h)?'instagram-click':'';
      if(n)jtrack(n,{})}},true);
  document.addEventListener('click',function(ev){var a=ev.target.closest&&ev.target.closest('[data-jt]');if(!a)return;
    var name=a.getAttribute('data-jt'),p=name==='ebay-click'?ebayInfo(a.getAttribute('href')):{};
    for(var i=0;i<a.attributes.length;i++){var n=a.attributes[i].name;if(n.indexOf('data-jt-')===0)p[n.slice(8)]=a.attributes[i].value}
    jtrack(name,p)},true);
  function user(){try{var s=JSON.parse(ls(AUTH)||'null');return s&&s.user||null}catch(e){return null}}
  function checkSignup(){var u=user();if(!u||!u.created_at)return;var done=ls('jt_su')||'';
    if(done.indexOf(u.id)>=0)return;
    if(Date.now()-new Date(u.created_at).getTime()<30*60e3){ls('jt_su',done+','+u.id);
      jtrack('signup',{method:(u.app_metadata&&u.app_metadata.provider)||'email'})}else ls('jt_su',done+','+u.id)}
  checkSignup();setInterval(function(){checkSignup();newbie()},5000);
  function newbie(){var signed=!!user();document.querySelectorAll('[data-newbie]').forEach(function(el){el.hidden=signed})}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',newbie);else newbie();
  window.addEventListener('storage',function(ev){if(ev.key===AUTH){newbie();checkSignup()}});
  /* Reading time: counts seconds the tab is visible and the visitor has scrolled, tapped, moved the mouse or typed in the
     last 60s. Sends "read-30s" and "read-2m" once per page, so a long read on one page shows as engaged, not as a
     zero-second bounce. */
  var active=0,last=Date.now(),sent={};
  ['scroll','mousemove','keydown','touchstart','click','wheel'].forEach(function(t){window.addEventListener(t,function(){last=Date.now()},{passive:true})});
  setInterval(function(){if(document.hidden||Date.now()-last>60e3)return;active+=5;
    if(active>=30&&!sent.a){sent.a=1;jtrack('read-30s',{})}
    if(active>=120&&!sent.b){sent.b=1;jtrack('read-2m',{})}},5000);
})();

/* Phone/tablet menu (audit fixes, David Dec 1: "fade at the right edge"). When the links row is wider than the screen,
   it gets class "more", which fades its right edge so Sealed / News / Guides read as "swipe for more". The fade goes
   once the row is scrolled to the end, or when everything fits. */
(function(){
  function hook(){var nav=document.querySelector('header .hw>nav');if(!nav)return;
    var upd=function(){var more=nav.scrollWidth>nav.clientWidth+2&&nav.scrollLeft+nav.clientWidth<nav.scrollWidth-2;nav.classList.toggle('more',more)};
    nav.addEventListener('scroll',upd,{passive:true});window.addEventListener('resize',upd);upd()}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',hook);else hook();
})();

/* Header socials (David, Dec 2 2026: "when icons don't fit just move them to footer"). Instagram, Discord and Facebook
   sit in the top bar; if they would squeeze the menu (one-row screens) or push the account button off the first row
   (two-row screens), the header gets class "nosoc" and they hide. The footer always has all three. Phones hide them in CSS. */
(function(){
  function hook(){var hw=document.querySelector('header .hw'),nav=hw&&hw.querySelector(':scope>nav'),logo=hw&&hw.querySelector(':scope>.logo'),
      acct=hw&&hw.querySelector(':scope>.acct');if(!nav||!logo||!hw.querySelector(':scope>.igf'))return;var h=hw.parentNode;
    var fits=function(){var a=acct&&acct.getBoundingClientRect(),l=logo.getBoundingClientRect(),r=hw.getBoundingClientRect();
      var lc=nav.lastElementChild;while(lc&&!lc.getClientRects().length)lc=lc.previousElementSibling;if(window.innerWidth>=1200)return(!lc||lc.getBoundingClientRect().right<=nav.getBoundingClientRect().right+1)&&(!a||a.right<=r.right+1);
      return !a||!a.width||(Math.abs((a.top+a.bottom)/2-(l.top+l.bottom)/2)<16&&a.right<=r.right+1)};
    // Still too tight without the icons (long name, a new link): "tworow" drops the links to their own row (David, Dec 22 2026).
    var busy=0,upd=function(){if(busy)return;busy=1;h.classList.remove('nosoc','tworow');if(!fits()){h.classList.add('nosoc');if(window.innerWidth>=1200&&!fits())h.classList.add('tworow')}busy=0};
    window.addEventListener('resize',upd);if(window.ResizeObserver&&acct){var ro=new ResizeObserver(upd);ro.observe(acct);ro.observe(nav)}upd()}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',hook);else hook();
})();
