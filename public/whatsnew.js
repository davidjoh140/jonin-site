/* What's new popup (David, Dec 6 2026). When there's an entry on /updates/ that a returning visitor hasn't seen, a
   small card in the bottom-right corner lists the newest ones with "See what's new" and "Got it". Closing it (or
   visiting /updates/) marks everything up to the newest entry as seen, on this browser (localStorage jw_seen).
   Entries come from /updates.json, built from pipeline/updates.json by build_pages.py.
   PLACEHOLDERS to revisit with David: brand-new visitors never get the popup (they haven't missed anything), shows
   after 2.5 s, lists up to 3 entries, checks /updates.json at most every 30 minutes per tab once nothing is new. */
(function(){
  if(window.top!==window)return;
  var path=location.pathname;
  if(/^\/(admin|welcome|join)(\/|$)/.test(path))return;
  var SEEN='jw_seen',CHK='jw_chk';
  function ls(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,String(v))}catch(e){return null}}
  function ss(k,v){try{if(v===undefined)return sessionStorage.getItem(k);sessionStorage.setItem(k,String(v))}catch(e){return null}}
  var onPage=/^\/updates\/?$/.test(path);
  var seen=+ls(SEEN)||0;
  if(!onPage&&seen&&Date.now()-(+ss(CHK)||0)<30*6e4)return;
  // Someone who has been here before: signed in, or first seen on this browser more than a day ago (theme.js).
  function returning(){
    try{if(localStorage.getItem('sb-cfzpayanhvvqtkuqfgof-auth-token'))return true}catch(e){}
    try{var f=JSON.parse(localStorage.getItem('jt_first')||'null');return !!(f&&f.t&&Date.now()-f.t>864e5)}catch(e){return false}
  }
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function day(d){var m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(d||'');if(!m)return '';
    return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m[2]-1]+' '+(+m[3])}
  fetch('/updates.json').then(function(r){return r.ok?r.json():null}).then(function(d){
    var list=(d&&d.updates)||[];if(!list.length)return;
    var top=list[0].n;
    if(onPage||seen>=top){ls(SEEN,Math.max(seen,top));ss(CHK,Date.now());return}
    if(!seen&&!returning()){ls(SEEN,top);return}
    var fresh=list.filter(function(u){return u.n>seen});
    var tries=0;
    function wait(){
      // Don't land on top of another window (card panel, sign-in, feedback): try again in a bit.
      if(document.querySelector('.ov:not([hidden]),.jfb-ov:not([hidden]),[role="dialog"]:not([hidden])')&&++tries<20){setTimeout(wait,3000);return}
      show(fresh,top);
    }
    setTimeout(wait,2500);
  }).catch(function(){});

  function show(fresh,top){
    var st=document.createElement('style');
    st.textContent='.jwn{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(max(18px,env(safe-area-inset-bottom)) + 62px);z-index:950;width:340px;max-width:calc(100vw - 32px);background:var(--panel,#241E2D);border:1px solid var(--hov,#4A3E57);border-radius:14px;padding:14px 16px 14px;color:var(--ink,#FFF4E6);font:400 14px/1.45 Inter,system-ui,sans-serif;box-shadow:0 18px 40px -14px rgba(0,0,0,.8);transform:translateY(12px);opacity:0;transition:transform .25s,opacity .25s}'
      +'.jwn.on{transform:none;opacity:1}.jwn h2{margin:0 26px 8px 0;font:800 18px/1.2 "Baloo 2",Inter,sans-serif}.jwn h2 b{color:var(--acc,#F57C00)}'
      +'.jwn ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}.jwn li{display:flex;gap:8px;align-items:baseline}.jwn li i{font-style:normal;color:var(--mute,#B8AEA6);font-size:12px;white-space:nowrap;min-width:42px}'
      +'.jwn .more{margin:6px 0 0;color:var(--mute,#B8AEA6);font-size:13px}.jwn .b{display:flex;gap:8px;margin-top:12px}'
      +'.jwn .b a,.jwn .b button{flex:1;text-align:center;border-radius:999px;padding:8px 12px;font:600 14px Inter,system-ui,sans-serif;cursor:pointer;text-decoration:none;border:1px solid var(--acc,#F57C00)}'
      +'.jwn .b a{background:var(--acc,#F57C00);color:var(--bg,#1B1622)}.jwn .b button{background:none;color:var(--ink,#FFF4E6);border-color:var(--hov,#4A3E57)}'
      +'.jwn .x{position:absolute;top:8px;right:8px;width:30px;height:30px;border:0;background:none;color:var(--mute,#B8AEA6);font-size:20px;line-height:1;cursor:pointer;border-radius:8px}.jwn .x:hover{color:var(--ink,#FFF4E6)}'
      +'@media (prefers-reduced-motion:reduce){.jwn{transition:none}}';
    document.head.appendChild(st);
    var shown=fresh.slice(0,3),more=fresh.length-shown.length;
    var box=document.createElement('aside');
    box.className='jwn';box.setAttribute('aria-label',"What's new on Jonin");
    box.innerHTML='<button class="x" type="button" aria-label="Close">×</button><h2><b>New</b> on Jonin</h2><ul>'
      +shown.map(function(u){return '<li><i>'+esc(day(u.date))+'</i><span>'+esc(u.title)+'</span></li>'}).join('')+'</ul>'
      +(more>0?'<p class="more">+ '+more+' more update'+(more>1?'s':'')+'</p>':'')
      +'<div class="b"><a href="/updates/" data-jt="whatsnew-open">See what’s new</a><button type="button" data-ok>Got it</button></div>';
    function done(){ls(SEEN,top);box.classList.remove('on');setTimeout(function(){box.remove()},300);document.removeEventListener('keydown',key)}
    function key(ev){if(ev.key==='Escape')done()}
    box.querySelector('.x').onclick=done;box.querySelector('[data-ok]').onclick=done;
    box.querySelector('a').addEventListener('click',function(){ls(SEEN,top)});
    document.addEventListener('keydown',key);
    document.body.appendChild(box);
    requestAnimationFrame(function(){requestAnimationFrame(function(){box.classList.add('on')})});
    if(window.jtrack)jtrack('whatsnew-shown',{updates:fresh.length});
  }
})();
