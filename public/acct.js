/* jonin.cards header profile button (every page).
   Signed in: avatar + status symbol (founding = gold ring around the picture, premium = headband worn on the picture, free = leaf) + username + rank (from scrolls),
   with a hover menu (rank/scrolls → leaderboard, Missions box with the daily battle, My collection, Scan a card, Discord, Invite, Theme, Sign out).
   Signed out: one "Sign up" button whose hover menu holds Sign in, the guest collection and Theme.
   The homepage renders it through JoninAcct.html(state); other pages mark <span id="acct" data-auto> and this file fills it in,
   reading the signed-in session the homepage's Supabase client saved in localStorage (no Supabase library needed here). */
(function(){
  var SUPA='https://cfzpayanhvvqtkuqfgof.supabase.co',KEY='sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var TK='sb-cfzpayanhvvqtkuqfgof-auth-token',GK='jonin_guest_v1',CK='jonin_acct_v1';
  var THEMEF=['naruto','sasuke','itachi','kakashi','gaara','hinata','sakura','rock-lee'];
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function ls(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch(_){return null}}
  // Founding spots left (Supabase founding_spots_left), cached 10 minutes so the header can switch its offer text.
  var FK='jonin_fleft';
  function fleft(){var f=ls(FK);if(!f||Date.now()-f.t>6e5){fetch(SUPA+'/rest/v1/rpc/founding_spots_left',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:'{}'})
    .then(function(r){return r.ok?r.json():null}).then(function(n){if(typeof n==='number'){try{localStorage.setItem(FK,JSON.stringify({n:n,t:Date.now()}))}catch(_){}}}).catch(function(){})}
    return f?f.n:null}
  function offerLine(){return 'Want alerts when a card you want is listed? <a href="/club/">See Jonin Club</a>.'} // founding-spot copy removed 2026-12-01
  function avSrc(sl,a){if(!sl)return '';if(a==='portrait'&&THEMEF.indexOf(sl)>-1)return '/theme-faces/'+sl+'.webp';if(a==='action')return '/char-art/'+sl+'.webp';return '/chars/'+sl+'.webp'}

  // Status symbols (PLACEHOLDER look, David to fine-tune)
  var ICON={
    founding:'<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="#8C5F14" stroke-width="3.6"/><circle cx="8" cy="8" r="6" fill="none" stroke="#F2C14E" stroke-width="2.2"/><path d="M4.6 4.4a4.8 4.8 0 0 1 3.4-1.3" fill="none" stroke="#FFF1C4" stroke-width=".9" stroke-linecap="round"/></svg>',
    premium:'<svg viewBox="0 2 40 18" aria-hidden="true"><defs><linearGradient id="jhbC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#53689A"/><stop offset=".55" stop-color="#3A4D7A"/><stop offset="1" stop-color="#2A3A5F"/></linearGradient><linearGradient id="jhbM" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F3F6F9"/><stop offset=".46" stop-color="#C9D1DA"/><stop offset=".54" stop-color="#A9B4C1"/><stop offset="1" stop-color="#C7CED7"/></linearGradient></defs><path d="M29.3 11.17C31.9 11.47 35.7 13.67 38.1 17.67L36.2 18.87C34.9 15.47 32.1 13.47 29.3 12.97Z" fill="#33456F" stroke="#141C30" stroke-width=".6" stroke-linejoin="round"/><path d="M29.1 12.27C31.1 13.47 32.9 15.87 33.7 19.67L31.7 20.07C31.6 17.07 30.5 15.07 28.7 13.67Z" fill="#2A3A5F" stroke="#141C30" stroke-width=".6" stroke-linejoin="round"/><path d="M1.19 9.14Q15 4.06 28.81 9.14A15 15 0 0 1 30 15Q15 9 0 15A15 15 0 0 1 1.19 9.14Z" fill="url(#jhbC)" stroke="#141C30" stroke-width=".6" stroke-linejoin="round"/><path d="M2.09 12.17Q15 7.73 27.91 12.17" fill="none" stroke="#1E2B4A" stroke-width=".45" stroke-linecap="round" opacity=".55"/><ellipse cx="29.3" cy="12.07" rx="1.35" ry="1.55" fill="url(#jhbC)" stroke="#141C30" stroke-width=".6"/><path d="M9.3 6.23Q9.3 4.73 10.8 4.54Q15 4.06 19.2 4.54Q20.7 4.73 20.7 6.23L20.7 12.03Q20.7 13.53 19.2 13.34Q15 12.86 10.8 13.34Q9.3 13.53 9.3 12.03Z" fill="url(#jhbM)" stroke="#4A5462" stroke-width=".6" stroke-linejoin="round"/><path d="M10.15 6.36Q10.15 5.46 11.05 5.36Q15 4.94 18.95 5.36Q19.85 5.46 19.85 6.36L19.85 11.66Q19.85 12.56 18.95 12.46Q15 12.04 11.05 12.46Q10.15 12.56 10.15 11.66Z" fill="none" stroke="#fff" stroke-width=".4" opacity=".55"/><circle cx="10.85" cy="6.28" r=".5" fill="#7D8896"/><circle cx="10.71" cy="6.13" r=".18" fill="#fff" opacity=".8"/><circle cx="10.85" cy="12.03" r=".5" fill="#7D8896"/><circle cx="10.71" cy="11.88" r=".18" fill="#fff" opacity=".8"/><circle cx="19.15" cy="6.28" r=".5" fill="#7D8896"/><circle cx="19.01" cy="6.13" r=".18" fill="#fff" opacity=".8"/><circle cx="19.15" cy="12.03" r=".5" fill="#7D8896"/><circle cx="19.01" cy="11.88" r=".18" fill="#fff" opacity=".8"/><path d="M15 6.2L15.53 8.17L17.5 8.7L15.53 9.23L15 11.2L14.47 9.23L12.5 8.7L14.47 8.17Z" transform="translate(0 .35)" fill="none" stroke="#fff" stroke-width=".55" stroke-linejoin="round" opacity=".7"/><path d="M15 6.2L15.53 8.17L17.5 8.7L15.53 9.23L15 11.2L14.47 9.23L12.5 8.7L14.47 8.17Z" fill="none" stroke="#525C6A" stroke-width=".6" stroke-linejoin="round"/></svg>',
    free:'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2C12.6 3 14.6 7 13 11.4 11.7 14.6 6.9 15.6 4.3 13 1.8 10.4 2.9 5.4 8 1.2z" fill="#6FB27A" stroke="#2F5E37" stroke-width="1" stroke-linejoin="round"/><path d="M5 12.4C7 9.6 8.6 7.2 9.8 4.2" fill="none" stroke="#2F5E37" stroke-width="1" stroke-linecap="round"/></svg>'
  };
  // Jonin Club members' avatars wear the headband (sits across the forehead, tails hang off the right)
  var WORN='<svg viewBox="0 0 40 30" aria-hidden="true"><defs><linearGradient id="jhbC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#53689A"/><stop offset=".55" stop-color="#3A4D7A"/><stop offset="1" stop-color="#2A3A5F"/></linearGradient><linearGradient id="jhbM" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F3F6F9"/><stop offset=".46" stop-color="#C9D1DA"/><stop offset=".54" stop-color="#A9B4C1"/><stop offset="1" stop-color="#C7CED7"/></linearGradient></defs><path d="M29.3 11.17C31.9 11.47 35.7 13.67 38.1 17.67L36.2 18.87C34.9 15.47 32.1 13.47 29.3 12.97Z" fill="#33456F" stroke="#141C30" stroke-width=".6" stroke-linejoin="round"/><path d="M29.1 12.27C31.1 13.47 32.9 15.87 33.7 19.67L31.7 20.07C31.6 17.07 30.5 15.07 28.7 13.67Z" fill="#2A3A5F" stroke="#141C30" stroke-width=".6" stroke-linejoin="round"/><path d="M1.19 9.14Q15 4.06 28.81 9.14A15 15 0 0 1 30 15Q15 9 0 15A15 15 0 0 1 1.19 9.14Z" fill="url(#jhbC)" stroke="#141C30" stroke-width=".6" stroke-linejoin="round"/><path d="M2.09 12.17Q15 7.73 27.91 12.17" fill="none" stroke="#1E2B4A" stroke-width=".45" stroke-linecap="round" opacity=".55"/><ellipse cx="29.3" cy="12.07" rx="1.35" ry="1.55" fill="url(#jhbC)" stroke="#141C30" stroke-width=".6"/><path d="M9.3 6.23Q9.3 4.73 10.8 4.54Q15 4.06 19.2 4.54Q20.7 4.73 20.7 6.23L20.7 12.03Q20.7 13.53 19.2 13.34Q15 12.86 10.8 13.34Q9.3 13.53 9.3 12.03Z" fill="url(#jhbM)" stroke="#4A5462" stroke-width=".6" stroke-linejoin="round"/><path d="M10.15 6.36Q10.15 5.46 11.05 5.36Q15 4.94 18.95 5.36Q19.85 5.46 19.85 6.36L19.85 11.66Q19.85 12.56 18.95 12.46Q15 12.04 11.05 12.46Q10.15 12.56 10.15 11.66Z" fill="none" stroke="#fff" stroke-width=".4" opacity=".55"/><circle cx="10.85" cy="6.28" r=".5" fill="#7D8896"/><circle cx="10.71" cy="6.13" r=".18" fill="#fff" opacity=".8"/><circle cx="10.85" cy="12.03" r=".5" fill="#7D8896"/><circle cx="10.71" cy="11.88" r=".18" fill="#fff" opacity=".8"/><circle cx="19.15" cy="6.28" r=".5" fill="#7D8896"/><circle cx="19.01" cy="6.13" r=".18" fill="#fff" opacity=".8"/><circle cx="19.15" cy="12.03" r=".5" fill="#7D8896"/><circle cx="19.01" cy="11.88" r=".18" fill="#fff" opacity=".8"/><path d="M15 6.2L15.53 8.17L17.5 8.7L15.53 9.23L15 11.2L14.47 9.23L12.5 8.7L14.47 8.17Z" transform="translate(0 .35)" fill="none" stroke="#fff" stroke-width=".55" stroke-linejoin="round" opacity=".7"/><path d="M15 6.2L15.53 8.17L17.5 8.7L15.53 9.23L15 11.2L14.47 9.23L12.5 8.7L14.47 8.17Z" fill="none" stroke="#525C6A" stroke-width=".6" stroke-linejoin="round"/></svg>';
  function band(st){return st==='premium'?'<i class="jhb">'+WORN+'</i>':''}
  // Menu item icons (bookcase, open scroll, closed scroll set by David; the rest are PLACEHOLDERS to fine-tune)
  var MI={
    bell:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0-6 6v3.6L4.2 16a.8.8 0 0 0 .7 1.2h14.2a.8.8 0 0 0 .7-1.2L18 12.6V9a6 6 0 0 0-6-6z" fill="#F2C14E" stroke="#8C5F14" stroke-width="1.2" stroke-linejoin="round"/><path d="M9.8 19a2.3 2.3 0 0 0 4.4 0" fill="none" stroke="#8C5F14" stroke-width="1.4" stroke-linecap="round"/></svg>',
    shelf:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="2" width="18" height="20" rx="1.6" fill="#8A5A2B" stroke="#4A2E14" stroke-width="1"/><rect x="5" y="4" width="14" height="16" fill="#3B2412"/><rect x="5.6" y="5" width="2" height="4" fill="#D9534F"/><rect x="7.9" y="5.6" width="1.8" height="3.4" fill="#F0A13A"/><rect x="10" y="4.8" width="2.2" height="4.2" fill="#4F86C6"/><rect x="13.4" y="5.4" width="1.8" height="3.6" fill="#6FB27A"/><rect x="5.6" y="10.8" width="2" height="3.8" fill="#F2C14E"/><rect x="7.9" y="11.2" width="2" height="3.4" fill="#9B6FC6"/><rect x="10.2" y="10.6" width="1.8" height="4" fill="#D9534F"/><path d="M13 14.6l2.6-3.6 1.4 1-2.6 3.6z" fill="#4F86C6"/><rect x="5.6" y="16.4" width="2.2" height="3.6" fill="#4F86C6"/><rect x="8.1" y="16" width="1.8" height="4" fill="#6FB27A"/><rect x="13" y="16.6" width="2" height="3.4" fill="#F0A13A"/><rect x="15.3" y="16.2" width="2" height="3.8" fill="#D9534F"/><rect x="5" y="9" width="14" height="1.4" fill="#8A5A2B"/><rect x="5" y="14.6" width="14" height="1.4" fill="#8A5A2B"/></svg>',
    scrollOpen:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="12" height="16" fill="#F3E2B8" stroke="#8C5F14" stroke-width="1"/><path d="M8.5 8.2h7M8.5 10.7h7M8.5 13.2h5.5M8.5 15.7h6.4" stroke="#B08A4A" stroke-width="1" stroke-linecap="round"/><rect x="4" y="2.3" width="16" height="3.2" rx="1.6" fill="#E3C17E" stroke="#8C5F14" stroke-width="1"/><rect x="4" y="18.5" width="16" height="3.2" rx="1.6" fill="#E3C17E" stroke="#8C5F14" stroke-width="1"/></svg>',
    scrollClosed:'<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(-28 12 12)"><path d="M12 16.4l-2 4.4M12 16.4l2.2 4.2" stroke="#B83A35" stroke-width="1.6" stroke-linecap="round"/><rect x="2.5" y="8" width="18" height="8" rx="4" fill="#F3E2B8" stroke="#8C5F14" stroke-width="1"/><ellipse cx="18.5" cy="12" rx="2" ry="4" fill="#E3C17E" stroke="#8C5F14" stroke-width="1"/><ellipse cx="18.5" cy="12" rx=".8" ry="1.6" fill="none" stroke="#8C5F14" stroke-width=".8"/><rect x="10.4" y="7.5" width="3.2" height="9" rx=".6" fill="#D9534F" stroke="#8C2B28" stroke-width=".7"/></g></svg>',
    lock:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="#8C5F14" stroke-width="2"/><rect x="5" y="10.5" width="14" height="10.5" rx="2.2" fill="#F2C14E" stroke="#8C5F14" stroke-width="1"/><circle cx="12" cy="15.2" r="1.5" fill="#8C5F14"/><path d="M12 15.6v2.6" stroke="#8C5F14" stroke-width="1.4" stroke-linecap="round"/></svg>',
    chat:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4h0A2.5 2.5 0 0 1 4 13.5z" fill="#7FB3E8" stroke="#2F5A86" stroke-width="1" stroke-linejoin="round"/><circle cx="8.5" cy="9.5" r="1.1" fill="#2F5A86"/><circle cx="12" cy="9.5" r="1.1" fill="#2F5A86"/><circle cx="15.5" cy="9.5" r="1.1" fill="#2F5A86"/></svg>',
    key:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="12" r="4.5" fill="#F2C14E" stroke="#8C5F14" stroke-width="1"/><circle cx="8" cy="12" r="1.6" fill="#8C5F14"/><path d="M12.3 12H21M18 12v3M20.5 12v2.2" stroke="#8C5F14" stroke-width="2" stroke-linecap="round"/></svg>',
    join:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="8" r="4" fill="#F0A13A" stroke="#8C4F14" stroke-width="1"/><path d="M2.5 21a7.5 7.5 0 0 1 15 0z" fill="#F0A13A" stroke="#8C4F14" stroke-width="1" stroke-linejoin="round"/><circle cx="18.5" cy="6.5" r="4" fill="#6FB27A" stroke="#2F5E37" stroke-width="1"/><path d="M18.5 4.6v3.8M16.6 6.5h3.8" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></svg>',
    mail:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2.2" fill="#F3E2B8" stroke="#8C5F14" stroke-width="1"/><path d="M3.2 6.2l8.8 6.6 8.8-6.6" fill="none" stroke="#8C5F14" stroke-width="1.2" stroke-linejoin="round"/><circle cx="12" cy="12.6" r="2" fill="#D9534F" stroke="#8C2B28" stroke-width=".7"/></svg>',
    door:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="2.5" width="11" height="19" rx="1.2" fill="#A9784A" stroke="#4A2E14" stroke-width="1"/><circle cx="12.4" cy="12.4" r="1" fill="#F2C14E"/><path d="M14.5 12H21M18.2 9l2.9 3-2.9 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  function ic(k){return '<i class="jic">'+MI[k]+'</i>'}
  // Wraps a label (+ optional <small>) so the icon sits in its own column
  function lb(k,t){return ic(k)+'<span class="jtx">'+t+'</span>'}
  var LABEL={founding:'Founding member',premium:'Jonin Club member',free:'Free member'};
  var CARET='<svg class="jcar" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function themeRow(){
    var T=window.JONIN_THEMES||[];if(!T.length)return '';
    var cur;try{cur=localStorage.getItem('jtheme')||'jonin'}catch(_){cur='jonin'}
    return '<div class="jth"><span>Theme</span><div class="jsw">'+T.map(function(t){
      return '<button type="button" data-jt="'+t.id+'" aria-checked="'+(t.id===cur)+'" role="menuitemradio" title="'+esc(t.n+' · '+t.d)+'" aria-label="Theme: '+esc(t.n)+'" style="--a:'+t.bg+';--b:'+t.a+';--c:'+t.c+";--f:url('"+t.f+"')"+'"></button>'}).join('')+'</div></div>';
  }
  function avatar(s,sz){
    var src=avSrc(s.fav,s.avatar);
    return src?'<img src="'+esc(src)+'" alt="" width="'+sz+'" height="'+sz+'" decoding="async">':'<span class="jini">'+esc((s.handle||'').charAt(0).toUpperCase())+'</span>';
  }

  // s = {home, user, handle, fav, avatar, badge:'founding'|'premium'|null, pts:{xp,rank,next,next_at,prev_at}|null (from my_xp), guest, seller (on the slab scanner list, profiles.can_scan)}
  function html(s){
    if(s&&s.user&&s.pts&&s.home)introMaybe(s);
    try{if(!s||!s.user){premUI(null);freeUI(false)}else premUI(s.badge||'member')}catch(_){}  // Club is free for every signed-in member (db/083)
    var mine=s.home?'href="#mine" data-v="mine"':'href="/#mine"';
    var up=s.home?'<button type="button" class="jab jsu" data-auth="up"':'<a class="jab jsu" href="/#signup"';
    var upEnd=s.home?'</button>':'</a>';
    var inB=s.home?'<button type="button" class="jmi" role="menuitem" data-auth="in">'+lb('key','Sign in')+'</button>':'<a class="jmi" role="menuitem" href="/#signin">'+lb('key','Sign in')+'</a>';
    var fb='<button type="button" class="jmi" role="menuitem" data-fb data-fbname="Header profile menu">'+lb('chat','Send feedback<small>Notes we use earn scrolls</small>')+'</button>';
    if(!s.user){
      return '<div class="jac'+(OPEN?' open':'')+'">'+up+' aria-haspopup="menu">'+'<span>'+(s.guest?'Sign up<span class="jx"> to save</span>':'Sign up')+'</span>'+CARET+upEnd+
        '<div class="jam" role="menu"><div class="jmp"><b>Free account</b><span>Save your collection and vote for the coolest cards. '+offerLine()+'</span></div>'+
        (s.home?'<button type="button" class="jmi jgo" role="menuitem" data-auth="up">'+lb('join','Create free account')+'</button>':'<a class="jmi jgo" role="menuitem" href="/#signup">'+lb('join','Create free account')+'</a>')+
        inB+(s.guest?'<a class="jmi" role="menuitem" '+mine+'>'+lb('shelf','My collection<small>'+s.guest+' card'+(s.guest===1?'':'s')+' saved on this device only</small>')+'</a>':'')+
        '<a class="jmi" role="menuitem" href="/missions/">'+lb('scrollClosed','Missions<small>Earn scrolls and rank up</small>')+'</a>'+fb+themeRow()+'</div></div>';
    }
    var st=s.badge==='founding'?'founding':s.badge==='premium'?'premium':'free';
    var p=s.pts,rank=p&&p.rank?p.rank:'',pts=p?(p.xp!=null?p.xp:(p.points||0)):0,lo=p&&p.prev_at||0;
    var pct=p&&p.next_at?Math.min(100,Math.round((pts-lo)/(p.next_at-lo)*100)):100;
    var name=s.handle||'',ld=!name; // no name yet: profile still loading, show a quiet placeholder
    // Quick add next to Sell (David, Dec 17 2026): signed-in members only. PLACEHOLDER label/look.
    var qa=(s.home?'<button type="button" class="jqa" data-bulk="import"':'<a class="jqa" href="/?quickadd=1#mine"')+' title="Quick add cards and slabs" aria-label="Quick add"><span aria-hidden="true">+</span><i>Quick add</i>'+(s.home?'</button>':'</a>');
    return qa+'<a class="jbell" href="/alerts/#inbox" title="Your alerts"'+(ALERTN==null?' hidden':'')+' aria-label="Your alerts">'+MI.bell+'<b class="jbn"'+(ALERTN?'':' hidden')+'>'+(ALERTN||'')+'</b></a>'+'<div class="jac'+(OPEN?' open':'')+'">'+
      '<a class="jab jpf st-'+st+'" '+mine+' aria-haspopup="menu" title="'+esc((name||'Profile')+' · '+LABEL[st]+(rank?' · '+rank:''))+'">'+
        '<span class="jav">'+avatar(s,30)+(st==='premium'?band(st):st==='free'?'<i class="jbg">'+ICON[st]+'</i>':'')+'<i class="jdot"'+(UNREAD?'':' hidden')+' title="New message"></i></span>'+
        '<span class="jat">'+(ld?'<i class="jld"></i>':'<b>'+esc(name)+'</b>')+(p&&p.top?'<small class="jtop" title="#1 on the scroll leaderboard">#1 Shinobi</small>':rank?'<small>'+esc(rank)+'</small>':'')+'</span>'+CARET+'</a>'+
      '<div class="jam" role="menu">'+
        '<div class="jah st-'+st+'"><span class="jav big">'+avatar(s,48)+band(st)+'</span><div><b>'+esc(name||'Loading…')+'</b>'+(p&&p.top?'<span class="ptitle ptop sm" style="margin:2px 0 3px"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18.5h18l1-11-5.5 4.5L12 4.5 7.5 12 2 7.5z"/></svg> #1 Shinobi</span>':'')+'<span class="jst st-'+st+'">'+ICON[st]+LABEL[st]+'</span></div></div>'+
        (p?'<a class="jrk" href="/leaderboard/" role="menuitem" style="display:block;text-decoration:none" title="See the leaderboard"><div><span>Rank</span> <b>'+esc(rank)+'</b><span class="jpt">📜 '+pts+(pts===1?' scroll':' scrolls')+'</span></div><span class="jbar"><i style="width:'+pct+'%"></i></span>'+
          (p.next?'<small>'+(p.next_at-pts)+((p.next_at-pts)===1?' scroll':' scrolls')+' to '+esc(p.next)+'</small>':'<small>Top rank</small>')+'</a>':'')+
        nextRow(s)+
        '<a class="jmi" role="menuitem" '+mine+'>'+lb('shelf','My collection<small>Haves, wants, slabs and profile</small>')+'</a>'+
        // Removed from the menu (David, Dec 18 2026): Quick add (+ button in the header), My lists (Lists tab in My collection),
        // My alerts (bell in the header), Missions (Missions box at the top), Leaderboard (rank box), Send feedback (floating button).
        // Card scanner (David, Dec 17 2026): every signed-in member gets Raw card; Graded only for the scanner access list,
        // profiles.can_scan (db/129, set in Jonin Hub). Opens public/slab-scan.js. PLACEHOLDER wording.
        (s.home?'<button type="button" class="jmi" role="menuitem" data-slabscan>':'<a class="jmi" role="menuitem" href="/?scan=1#mine">')+lb('join','Scan a card<small>'+(s.seller?'Point your phone at a card or a PSA slab to price it':'Point your phone at a card to price it')+'</small>')+(s.home?'</button>':'</a>')+
        // My leads (David OK 2026-12-18): only for vendors David has passed a lot (my_header_counts.leads is null for everyone else).
        // Opens /my-leads/ (public/my-leads.js, db/141). Red count = live lots.
        '<a class="jmi jlm" role="menuitem" href="/my-leads/"'+(LEADN==null?' hidden':'')+'>'+lb('shelf','My leads<b class="jln"'+(LEADN?'':' hidden')+'>'+(LEADN||'')+'</b><small>Comp and buy collections</small>')+'</a>'+
        // Discord in the account menu (David, 2026-12-01; one-click join for everyone 2026-12-02): "Connect Discord & join"
        // links Discord and adds them to the Jonin Club server (/discord/). PLACEHOLDER wording for David.
        (dcLinked()&&dcJoined()?'<a class="jmi" role="menuitem" href="/alerts/#prefs">'+lb('chat','Discord connected<small>Alert DMs come from the Jonin bot</small>')+'</a>'
          :'<a class="jmi" role="menuitem" href="/discord/?go=1&amp;next='+encodeURIComponent(location.pathname)+'">'+lb('chat','Connect Discord &amp; join<small>Join the Jonin Club Discord in one click</small>')+'</a>')+
        // Jonin Club / Founder moved here from the top bar for signed-in members (David, Dec 22 2026: the bar ran out of room and
        // the pill slid under Sell cards). Signed-out visitors keep the Jonin Club pill. PLACEHOLDER wording.
        '<a class="jmi" role="menuitem" href="/club/">'+lb('scrollOpen','Jonin Club<small>'+(s.badge==='founding'?'You\u2019re a founder. See what\u2019s included':'See what your account includes')+'</small>')+'</a>'+
        // Messages hidden from the menu for now (David, Dec 17 2026); the code below still works if it comes back.
        '<a class="jmi" role="menuitem" href="/missions/#m-inv">'+lb('join','Invite friends<small>Earn scrolls for each friend who joins</small>')+'</a>'+
        themeRow()+
        '<button type="button" class="jmi jout" role="menuitem" '+(s.home?'data-signout':'data-jsignout')+'>'+lb('door','Sign out')+'</button>'+
        // Delete account moved out of the menu to My collection → Profile settings (David, Dec 17 2026); [data-jdel] still opens it anywhere.
      '</div></div>';
  }

  // Remember what the header showed, so other pages can show it right away
  function cache(s){try{if(s&&s.user)localStorage.setItem(CK,JSON.stringify({uid:s.uid,handle:s.handle,fav:s.fav,avatar:s.avatar,badge:s.badge,pts:s.pts,seller:!!s.seller}));else localStorage.removeItem(CK)}catch(_){}}

  // Interactions: hover/focus opens on desktop (CSS); on touch the first tap opens the menu
  // Phones: (hover:none) or a coarse pointer (some Android phones report hover). OPEN keeps the menu open when the
  // header is redrawn (profile, scrolls and alert count arrive after load); before, a redraw closed it and the
  // profile picture needed a second tap (David, Dec 17 2026).
  var touch=window.matchMedia&&matchMedia('(hover: none), (pointer: coarse)').matches;
  var OPEN=false;
  function place(w){var b=w&&w.querySelector('.jab');if(!b)return;var r=b.getBoundingClientRect();document.documentElement.style.setProperty('--jamt',Math.max(8,Math.round(r.bottom+8))+'px')}
  document.addEventListener('focusin',function(ev){var w=ev.target.closest&&ev.target.closest('.jac');if(w&&!(ev.target.closest('.jam')))place(w)});
  function closeAll(except){OPEN=!!except;var o=document.querySelectorAll('.jac.open');for(var i=0;i<o.length;i++)if(o[i]!==except)o[i].classList.remove('open');var a=document.activeElement;if(a&&a.closest&&a.closest('.jac')&&!(except&&except.contains(a)))a.blur()}
  document.addEventListener('click',function(ev){
    var t=ev.target;
    var ab=t.closest&&t.closest('.jab');
    if(ab&&touch){var w=ab.parentNode;if(!w.classList.contains('open')){ev.preventDefault();ev.stopPropagation();closeAll(w);place(w);w.classList.add('open');OPEN=true;return}}
    var th=t.closest&&t.closest('[data-jt]');
    if(th&&window.joninSetTheme){var id=window.joninSetTheme(th.getAttribute('data-jt'));var b=document.querySelectorAll('[data-jt]');for(var i=0;i<b.length;i++)b[i].setAttribute('aria-checked',b[i].getAttribute('data-jt')===id);return}
    if(t.closest&&t.closest('[data-jsignout]')){signOut();return}
    if(t.closest&&t.closest('[data-jmsg]')){closeAll();openMsgs();return}
    if(t.closest&&t.closest('[data-jdel]')){closeAll();openDelete();return}
    if(t.closest&&t.closest('.jmi'))closeAll();
    else if(!(t.closest&&t.closest('.jac')))closeAll();
  },true);
  document.addEventListener('keydown',function(ev){if(ev.key==='Escape'){closeAll();var a=document.activeElement;if(a&&a.closest&&a.closest('.jam'))a.blur()}});

  // ---- other pages ----
  var EL=null;
  function session(){var s=ls(TK);if(s&&s.currentSession)s=s.currentSession;return s&&s.access_token&&s.user?s:null}
  function dcJoined(){try{return localStorage.getItem('jonin_dc_joined')==='1'}catch(_){return false}}
  function dcLinked(){var s=session(),ids=s&&s.user&&s.user.identities||[];for(var i=0;i<ids.length;i++)if(ids[i]&&ids[i].provider==='discord')return true;return false}
  // same count as the homepage: distinct cards across haves, wants and slabs
  function guestCount(){var g=ls(GK);if(!g)return 0;var ids={},n=0,it=g.items||[],sl=g.slabs||[],i,k;
    for(i=0;i<it.length;i++){k=String(it[i][0]||'').split('|')[0];if(k&&!ids[k]){ids[k]=1;n++}}
    for(i=0;i<sl.length;i++){k=sl[i]&&sl[i].card_id;if(k&&!ids[k]){ids[k]=1;n++}}return n}
  function paint(st){if(EL)EL.innerHTML=html(st)}
  function rest(path,tok,body){
    return fetch(SUPA+path,{method:body?'POST':'GET',headers:{apikey:KEY,Authorization:'Bearer '+tok,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}).then(function(r){if(!r.ok)throw r.status;return r.json()});
  }
  // ---- Jonin Club unlock on every page (2026-11-26) ----
  // Members (founding or premium) never see Jonin Club locks: the header Jonin Club button loses its lock and reads
  // "⭐ Founder" / "⭐ Jonin Club", static card pages swap the blurred teaser for real price estimates and sold listings,
  // and the "Every sale of this card" locks on list pages link to the card page instead. Signing out puts it back.
  // PLACEHOLDER wording ("Founder", "Your Jonin Club includes", "See sales →") for David to fine-tune.
  // customid = jonin_<spot>_<card slug> (plan v2 step 2, 2026-11-30; same format as pipeline/build_pages.py epn()).
  var EPNB='mkevt=1&mkcid=1&mkrid=711-53200-19255-0&campid=5339262225&toolid=10001&customid=';
  function epn(spot,cardId){return EPNB+('jonin_'+spot+(cardId?'_'+String(cardId).replace(/:/,'-'):'')).toLowerCase().replace(/[^a-z0-9_-]+/g,'-').slice(0,100)}
  var EPN=epn('site');
  var PREM='';
  function money(v){v=+v;return '$'+(v>=100?Math.round(v).toLocaleString('en-US'):v.toFixed(2).replace(/\.00$/,''))}
  function lDate(d){try{return new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}catch(_){return ''}}
  function sDate(d){try{return new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric'})}catch(_){return ''}}
  function premUI(b){
    var on=!!b,key=on?b:'';if(key===PREM)return;var was=PREM;PREM=key;
    if(!on&&was&&document.querySelector('[data-unlocked]')){location.reload();return}
    document.documentElement.classList.toggle('jmem',on);
    each('.pn>.pnb',function(a){if(a.dataset.orig==null)a.dataset.orig=a.innerHTML;
      a.innerHTML=on?'<svg class="jstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.5l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>'+(b==='founding'?'Founder':'Jonin Club'):a.dataset.orig;a.classList.toggle('mem',on)});
    each('.pdd h4',function(h){if(h.dataset.orig==null)h.dataset.orig=h.textContent;h.textContent=on?'Your Jonin Club includes':h.dataset.orig});
    if(!on)return;
    each('a.pxlock',function(a){var row=a.closest('.mvrow'),art=row&&row.querySelector('.mvart');if(!art)return;
      a.href=art.getAttribute('href');a.innerHTML='<span>Every sale of this card, by edition, foil and grade</span><b>See sales →</b>';a.setAttribute('data-unlocked','')});
    each('a.pxt',unlockCard);
  }
  // ---- Recent sales for everyone who isn't in Jonin Club (David, 2026-11-27) ----
  // Card pages keep the free price range. Signed in (not Club): the newest sales of the card, any version, show under it,
  // linked to eBay. Signed out: the last 5 (db/035) plus a "See more recent sales" sign-in line. Club members get the full
  // breakdown from unlockCard, which removes this box. PLACEHOLDERS for David: 5 / 10 sales (db/035), wording.
  var FREE='';
  function freeUI(signedIn){
    var key=signedIn?'in':'out';if(FREE===key||PREM)return;
    var a=document.querySelector('a.pxt'),m=a&&/[?&]card=([^&]+)/.exec(a.getAttribute('href')||'');if(!m)return;
    // The page already carries the last 5 sales (built in for Google): signed out, keep them as they are.
    if(!signedIn&&document.querySelector('.pxfree[data-static]')){FREE=key;return}
    FREE=key;each('.pxfree',function(x){x.remove()});
    var box=document.createElement('div');box.className='pxfree';a.parentNode.insertBefore(box,a);
    // Signed out (2026-11-27): the last 5 sales too, to push affiliate purchases, plus a "sign in for more" line.
    var s=signedIn?session():null;if(signedIn&&!s){box.remove();FREE='';return}
    var more=signedIn?'':'<a class="pxlock" href="/#signup" data-jt="signup-click" data-jt-from="recent-sales"><span>See more recent sales</span><b>Sign in free →</b></a>';
    box.innerHTML='<p class="none">Loading recent sales…</p>';
    var TYPE={best_offer:'Best offer',auction:'Auction',buy_it_now:'Buy It Now',private:'Private sale'};
    (s?rest('/rest/v1/rpc/recent_card_sales',s.access_token,{p_card_id:decodeURIComponent(m[1])}):fetch(SUPA+'/rest/v1/rpc/recent_card_sales',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({p_card_id:decodeURIComponent(m[1])})}).then(function(r){if(!r.ok)throw r.status;return r.json()})).then(function(rows){
      if(!rows||!rows.length){box.innerHTML='<p class="none">No sales logged for this card yet.</p>';return}
      box.innerHTML='<h4 class="pxfh">Recent sales</h4><p class="adn" style="margin:4px 0 12px;font-size:12px;color:var(--mute)">#ad · As an eBay Partner, Jonin may be compensated if you make a purchase.</p><div class="pvsl">'+rows.map(function(y){
        var g=!y.grader||y.grader==='Raw'?'Raw':y.grader+' '+(y.grade||'');
        var ver=[y.edition,y.printing].filter(Boolean).concat([g]).map(esc).join(' · ');
        var ok=/^https:\/\//.test(y.url||''),href=ok?esc(y.url+(y.url.indexOf('?')>-1?'&':'?')+epn('card-sold',decodeURIComponent(m[1]))):'';
        return '<'+(ok?'a href="'+href+'" target="_blank" rel="sponsored noopener"':'span')+' class="pvsr pvfr"><span>'+esc(lDate(y.sold_at))+'</span><span class="pvty">'+ver+' · '+esc(TYPE[y.sale_type]||'Sale')+'</span><b>'+money(y.price)+'</b><span class="pvl">'+(ok?'eBay ↗':'')+'</span></'+(ok?'a':'span')+'>'}).join('')+'</div>'+(rows.length>=5?more:'');
    }).catch(function(){box.innerHTML='<p class="none">Could not load recent sales. Refresh to try again.</p>'});
  }
  function each(sel,f){[].forEach.call(document.querySelectorAll(sel),f)}
  function unlockCard(a){
    var m=/[?&]card=([^&]+)/.exec(a.getAttribute('href')||''),s=session();if(!m||!s)return;
    var id=decodeURIComponent(m[1]),tok=s.access_token,box=document.createElement('div');
    box.className='pxreal';box.setAttribute('data-unlocked','');box.innerHTML='<p class="none">Loading prices…</p>';
    a.replaceWith(box);
    var sec=box.closest('.px'),h=sec&&(sec.querySelector('h3')||sec.querySelector('h2'));
    each('.pxfree',function(x){x.remove()});FREE='';
    if(h)h.innerHTML='Price estimate';
    var band=sec&&sec.querySelector('.band');if(band)band.remove();
    Promise.all([
      rest('/rest/v1/price_estimates?card_id=eq.'+encodeURIComponent(id)+'&select=printing,edition,grader,grade,estimate,sales_count,last_sold_at,last_price,avg_price,listing_cap',tok).catch(function(){return null}),
      rest('/rest/v1/rpc/member_card_sales',tok,{p_card_id:id}).catch(function(){return []})
    ]).then(function(r){
      var rows=r[0],sales=r[1]||[];
      if(!rows){box.innerHTML='<p class="none">Could not load prices. Refresh to try again.</p>';return}
      if(!rows.length){box.innerHTML='<p class="none">No approved sales for this card yet.</p>';return}
      var vk=function(x){return [x.printing||'',x.edition||'',x.grader||'Raw',x.grade||''].join('|')},by={};
      sales.forEach(function(x){var k=vk(x);(by[k]=by[k]||[]).push(x)});
      rows.sort(function(a,b){return (a.edition!=='1st Edition')-(b.edition!=='1st Edition')||String(a.printing).localeCompare(String(b.printing))||((a.grader||'Raw')!=='Raw')-((b.grader||'Raw')!=='Raw')||(parseFloat(b.grade)||0)-(parseFloat(a.grade)||0)});
      // Price estimate cleanup (2026-11-26): one compact row per version (version · sales · estimate). Tap a row to
      // open its sold listings. PLACEHOLDERS for David: all rows start closed, type labels, wording.
      var TYPE={best_offer:'Best offer',auction:'Auction',buy_it_now:'Buy It Now',private:'Private sale'};
      box.innerHTML=(document.querySelector('.cp4')?'':'<p class="adn" style="margin:4px 0 12px;font-size:12px;color:var(--mute)">#ad · As an eBay Partner, Jonin may be compensated if you make a purchase.</p>')+'<div class="pvhd"><span>Version</span><span>Sales</span><span>Price</span></div>'+rows.map(function(x){
        var g=!x.grader||x.grader==='Raw'?'Raw':x.grader+' '+(x.grade||'');
        var ver=[x.edition,x.printing].filter(Boolean).map(esc).join(' · ')+' · <em'+(g==='Raw'?'':' class="slab"')+'>'+esc(g)+'</em>';
        var list=by[vk(x)]||[];
        var lis=list.map(function(y){var ok=/^https:\/\//.test(y.url||''),href=ok?esc(y.url+(y.url.indexOf('?')>-1?'&':'?')+epn('card-club',id)):'';
          return '<'+(ok?'a href="'+href+'" target="_blank" rel="sponsored noopener"':'span')+' class="pvsr"><span>'+esc(lDate(y.sold_at))+'</span><span class="pvty">'+esc(TYPE[y.sale_type]||'Sale')+'</span><b>'+money(y.price)+'</b><span class="pvl">'+(ok?'eBay ↗':'')+'</span></'+(ok?'a':'span')+'>'}).join('');
        return '<details class="pvrow"><summary><span class="pvn">'+ver.replace(/^ · /,'')+'</span><span class="pvc">'+x.sales_count+(x.last_sold_at?'<small>last '+esc(sDate(x.last_sold_at))+'</small>':'')+'</span>'+(+x.sales_count===1?'<b><small class="pvav">last sold</small>'+money(x.last_price!=null?x.last_price:x.estimate)+'<small class="pvav">only 1 sale</small></b>':'<b>'+money(x.estimate)+'</b>')+'</summary>'+(x.listing_cap!=null?'<p class="pvcap">Listed lower right now: '+money(x.listing_cap)+' (an asking price, not counted in the estimate).</p>':'')+
          (lis?'<div class="pvsl">'+lis+'</div>':'')+'</details>'}).join('')+
        '<p class="none">Tap a version to see its sales.</p>';
    });
  }
  var LAST='';
  function load(){
    if(!EL)return;
    var s=session();
    var key=s?s.user.id:'out:'+guestCount();if(key===LAST)return;LAST=key;
    if(!s){paint({user:false,guest:guestCount()});return}
    var c=ls(CK);if(!c||c.uid!==s.user.id)c={uid:s.user.id};
    var base={user:true,uid:s.user.id,handle:c.handle||'',fav:c.fav,avatar:c.avatar,badge:c.badge,pts:c.pts,seller:!!c.seller};
    paint(base);
    if(s.expires_at&&s.expires_at*1000<Date.now()+5000)return; // stale token: keep showing the remembered profile
    var tok=s.access_token,uid=encodeURIComponent(s.user.id);
    Promise.all([
      rest('/rest/v1/profiles?id=eq.'+uid+'&select=handle,fav_character,avatar,title,title_seen,share_slug,sharing,can_scan',tok).catch(function(){return null}),
      rest('/rest/v1/memberships?user_id=eq.'+uid+'&select=active,until,founding,upgrade_notice',tok).catch(function(){return null}),
      rest('/rest/v1/rpc/my_xp',tok,{}).catch(function(){return null})
    ]).then(function(r){
      var p=r[0]&&r[0][0],m=r[1]&&r[1][0];
      if(p){base.handle=p.handle||base.handle;base.fav=p.fav_character||null;base.avatar=p.avatar||null;base.seller=!!p.can_scan}
      // Club went free (David, Dec 4 2026; db/083): every signed-in member gets the Club tools; only founders wear a badge.
      var act=!!(m&&m.active&&(!m.until||new Date(m.until)>new Date())),on=true;if(r[1])base.badge=act?(m.founding?'founding':'premium'):null
      var up=act&&m.upgrade_notice&&upgradeShow(m.upgrade_notice,tok,m.until);
      if(r[2]){base.pts=r[2];rankCheck(s.user.id,r[2],up&&m.upgrade_notice==='reward')}
      paint(base);cache(base);premUI(base.badge||'member');if(!up)introMaybe(base);
      if(p&&p.title&&p.title!==p.title_seen)titleReveal(p,tok);
    });
  }
  // ---- Rank-up popups (David, 2026-11-27) ----
  // The last rank we've seen for this account is kept in this browser. When my_xp comes back with a higher rank, a
  // celebration popup shows once. The first time we see an account we just remember its rank (no popup for ranks
  // earned before this existed). Scroll-earning actions fire a 'jonin:xp' event (battle.js) so it can show right away.
  // PLACEHOLDER wording for David.
  var RK='jonin_rank_v1';
  function rankCheck(uid,pts,quietJonin){
    if(!pts||pts.rank==null)return;var at=+pts.prev_at||0,old=ls(RK);
    try{localStorage.setItem(RK,JSON.stringify({uid:uid,rank:pts.rank,at:at}))}catch(_){}
    if(!old||old.uid!==uid||!(at>(+old.at||0)))return;
    if(quietJonin&&pts.rank==='Jonin')return; // the free-month popup already covers reaching Jonin
    rankPopup(pts);
  }
  function rankPopup(p){
    var free=false; // free-month rewards ended when Club went free (David, Dec 4 2026; db/083)
    var d=document.createElement('div');d.className='jmo jsi jrk';
    d.innerHTML='<div class="jmbox" role="dialog" aria-modal="true" aria-labelledby="jrkh"><button class="jmx" type="button" aria-label="Close">×</button>'+
      '<div class="jrkb" aria-hidden="true">📜</div><h2 id="jrkh">You’re now a '+esc(p.rank)+'!</h2>'+
      '<p class="jsr">You’ve earned '+(+p.xp||0).toLocaleString('en-US')+' scrolls.'+(p.next?' Next up: <b>'+esc(p.next)+'</b> at '+p.next_at+' scrolls.':' That’s the top rank.')+'</p>'+
      '<div class="jsb"><a class="jmgo" href="/missions/">Keep earning scrolls</a><button type="button" class="jsl">Nice!</button></div></div>';
    var go=function(){if(!document.body)return setTimeout(go,50);document.body.appendChild(d);if(window.jtrack)jtrack('rank-up',{rank:p.rank})};go();
    d.addEventListener('click',function(e){if(e.target===d||e.target.closest('.jmx,.jsl'))d.remove()});
  }
  // ---- Title reveal (David, 2026-12-12; db/119) ----
  // A member given a title by an admin (e.g. "Diamond King") gets a sealed scroll on their next visit. Tapping the seal
  // unrolls it and shows the title; that calls open_title() so it only happens once per account, on any device.
  // Closing without breaking the seal keeps it waiting for next time. Only admin-given titles, not #1 Shinobi.
  // PLACEHOLDER wording and timing for David.
  var REVEALING=false;
  function titleReveal(p,tok){
    if(REVEALING)return;REVEALING=true;
    var t=p.title,prof=p.sharing&&p.handle?'/@'+encodeURIComponent(p.handle):p.sharing&&p.share_slug?'/u/'+encodeURIComponent(p.share_slug)+'/':'/#mine';
    var d=document.createElement('div');d.className='jmo jsi jtr';
    d.innerHTML='<div class="jtrw" role="dialog" aria-modal="true" aria-labelledby="jtrh"><button class="jmx" type="button" aria-label="Close">×</button>'+
      '<p class="jtrk" id="jtrh">A sealed scroll has arrived for you</p>'+
      '<div class="jtrs"><span class="jtrr l"></span><div class="jtrp"><div class="jtrin">'+
        '<p class="jtrf">By order of Jonin, you are now</p>'+
        '<span class="ptitle jtrt"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h11l4 5.2L12 20.8 2.5 8.7z M2.5 8.7h19 M9 3.5 7.6 8.7 12 20.8l4.4-12.1L15 3.5"/></svg> '+esc(t)+'</span>'+
        '<p class="jtrn">It shows next to your name on your collection, the leaderboard and your slab listings.</p>'+
      '</div></div><span class="jtrr r"></span>'+
      '<button type="button" class="jtrseal" aria-label="Break the seal and open the scroll"><span>封</span></button></div>'+
      '<p class="jtrh">Tap the seal to open it</p>'+
      '<div class="jsb jtrb"><a class="jmgo" href="'+prof+'">See it on my profile</a><button type="button" class="jsl">Nice!</button></div></div>';
    var shown=function(){if(!document.body)return setTimeout(shown,50);
      if(document.querySelector('.jmo:not(.jtr)'))return setTimeout(shown,800); // wait for any other popup to close first
      document.body.appendChild(d);if(window.jtrack)jtrack('title-scroll-shown',{title:t})};
    setTimeout(shown,600);
    d.querySelector('.jtrseal').addEventListener('click',function(){
      if(d.classList.contains('open'))return;d.classList.add('open');
      rest('/rest/v1/rpc/open_title',tok,{}).catch(function(){});
      if(window.jtrack)jtrack('title-opened',{title:t});
    });
    d.addEventListener('click',function(e){if(e.target===d||e.target.closest('.jmx,.jsl')){d.remove();if(!d.classList.contains('open'))REVEALING=false}});
  }
  (function(){var c=document.createElement('style');c.textContent=
    '.jtrw{position:relative;width:min(520px,100%);display:flex;flex-direction:column;align-items:center;gap:14px;color:var(--ink,#F7F1E3);font:14px/1.45 Inter,system-ui,sans-serif;text-align:center}'+
    '.jtrw .jmx{top:-6px;right:0}.jtrk{margin:0;padding:0 34px;font:800 22px/1.2 "Baloo 2",sans-serif;transition:opacity .4s}.jtrh{margin:0;color:var(--mute,#BDB2A2);font-size:13px;transition:opacity .3s}'+
    '.jtrs{position:relative;display:flex;align-items:center;justify-content:center;height:230px;width:100%}'+
    '.jtrr{position:relative;z-index:2;flex:none;width:30px;height:230px;border-radius:15px;background:linear-gradient(90deg,#4A2512,#9A5A2E 35%,#C98A50 50%,#8A4C24 70%,#3E1E0E);box-shadow:0 8px 18px rgba(0,0,0,.5)}'+
    '.jtrr::before,.jtrr::after{content:"";position:absolute;left:-5px;width:40px;height:14px;border-radius:7px;background:linear-gradient(90deg,#2B140A,#6B3A1C,#2B140A)}.jtrr::before{top:-6px}.jtrr::after{bottom:-6px}'+
    '.jtrp{position:relative;z-index:1;width:0;height:204px;overflow:hidden;background:linear-gradient(180deg,#F4E6C4,#EAD5A4 50%,#F1E0B8);box-shadow:inset 0 0 22px rgba(120,80,30,.35);transition:width 1.1s cubic-bezier(.2,.8,.2,1) .25s}'+
    '.jtrin{width:min(400px,calc(100vw - 110px));height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:0 22px;box-sizing:border-box;color:#3A2612;opacity:0;transition:opacity .5s 1.1s}'+
    '.jtrf{margin:0;font:700 15px/1.3 "Baloo 2",sans-serif;letter-spacing:.02em}.jtrn{margin:0;font-size:12.5px;color:#6B4E2C}'+
    '.ptitle.jtrt{margin:0;font-size:20px;padding:7px 18px 7px 14px;gap:8px}.ptitle.jtrt svg{width:20px;height:20px}'+
    '.jtrseal{position:absolute;z-index:3;left:50%;top:50%;width:74px;height:74px;margin:-37px 0 0 -37px;border:0;border-radius:50%;cursor:pointer;padding:0;'+
      'background:radial-gradient(circle at 38% 32%,#E8605A,#B3221F 55%,#7A0F0D);box-shadow:0 0 0 4px rgba(179,34,31,.35),0 6px 16px rgba(0,0,0,.55),inset 0 -4px 8px rgba(0,0,0,.35);animation:jtrpulse 1.8s ease-in-out infinite;transition:transform .45s,opacity .45s}'+
    '.jtrseal span{font:700 30px/74px serif;color:#FFD9C9;text-shadow:0 1px 0 rgba(0,0,0,.4)}.jtrseal:focus-visible{outline:3px solid #fff;outline-offset:3px}'+
    '@keyframes jtrpulse{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}'+
    '.jsi .jtrb{justify-content:center}.jtr .jsl{margin-left:0}.jtrb{opacity:0;pointer-events:none;transition:opacity .4s 1.6s}'+
    '.jtr.open .jtrp{width:min(400px,calc(100vw - 110px))}.jtr.open .jtrin{opacity:1}.jtr.open .jtrseal{animation:none;transform:scale(1.6) rotate(25deg);opacity:0;pointer-events:none}'+
    '.jtr.open .jtrh{opacity:0}.jtr.open .jtrb{opacity:1;pointer-events:auto}'+
    '@media (prefers-reduced-motion:reduce){.jtrseal{animation:none}.jtrp,.jtrin,.jtrb,.jtrseal{transition:none}}';
    document.head.appendChild(c)})();
  window.addEventListener('jonin:xp',function(){var s=session();if(!s)return;
    rest('/rest/v1/rpc/my_xp',s.access_token,{}).then(function(x){if(!x)return;var c=ls(CK);if(c&&c.uid===s.user.id){c.pts=x;try{localStorage.setItem(CK,JSON.stringify(c))}catch(_){}}LAST='';load()}).catch(function(){})});
  // ---- delete account (plan v2, B12): type DELETE, then the delete-account edge function does the rest ----
  function openDelete(){
    var s=session();if(!s||!s.access_token)return;
    var d=document.createElement('div');d.className='jmo';
    d.innerHTML='<div class="jmbox" role="dialog" aria-modal="true" aria-labelledby="jdelh"><button class="jmx" type="button" aria-label="Close">×</button>'+
      '<h2 id="jdelh">Delete your account?</h2>'+
      '<p>This permanently deletes your profile, collection, slabs, lists, votes and scrolls. It can’t be undone.</p>'+
      '<p>If you’re in Jonin Club, your subscription is cancelled right away.</p>'+
      '<p>Type <b>DELETE</b> to confirm.</p>'+
      '<textarea rows="1" style="min-height:44px" aria-label="Type DELETE to confirm" autocomplete="off"></textarea>'+
      '<p class="jme" aria-live="polite"></p>'+
      '<button type="button" class="jmgo" disabled>Delete my account</button></div>';
    document.body.appendChild(d);
    var box=d.querySelector('textarea'),go=d.querySelector('.jmgo'),msg=d.querySelector('.jme');
    box.addEventListener('input',function(){go.disabled=box.value.trim()!=='DELETE'});
    d.addEventListener('click',function(e){if(e.target===d||e.target.closest('.jmx'))d.remove()});
    go.addEventListener('click',function(){
      go.disabled=true;msg.className='jme';msg.textContent='Deleting…';
      fetch(SUPA+'/functions/v1/delete-account',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({confirm:'DELETE'})})
        .then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j}})})
        .then(function(x){
          if(!x.ok||!x.j.ok){msg.className='jme err';msg.textContent=(x.j&&x.j.error)||'Something went wrong. Nothing was deleted.';go.disabled=false;return}
          try{localStorage.removeItem(TK);localStorage.removeItem(CK)}catch(_){}
          if(window.jtrack)jtrack('account-deleted',{});
          d.querySelector('.jmbox').innerHTML='<h2>Your account is deleted</h2><p>Thanks for being part of Jonin.</p><button type="button" class="jmgo">Close</button>';
          d.querySelector('.jmgo').addEventListener('click',function(){location.href='/'});
        })
        .catch(function(){msg.className='jme err';msg.textContent='Couldn’t reach Jonin. Nothing was deleted. Try again.';go.disabled=false});
    });
    setTimeout(function(){box.focus()},50);
  }
  function signOut(){
    var s=session();
    if(s&&s.access_token)fetch(SUPA+'/auth/v1/logout',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+s.access_token}}).catch(function(){});
    try{localStorage.removeItem(TK);localStorage.removeItem(CK)}catch(_){}
    LAST='';closeAll();load();
  }
  function auto(){
    EL=document.querySelector('#acct[data-auto]');if(!EL)return;
    load();
    // pick up a sign-in or sign-out made elsewhere on the page or in another tab
    window.addEventListener('storage',function(e){if(e.key===TK||e.key===GK||e.key===CK){LAST='';load()}});
    document.addEventListener('visibilitychange',function(){if(!document.hidden)load()});
    setInterval(load,4000);
  }

  // ---- invites: jonin.cards/?invite=<code> ----
  // Remember the code for 30 days; once the visitor is signed in, claim it once (Supabase claim_invite only accepts
  // accounts made in the last 3 days, never your own code, one inviter per account).
  var IK='jonin_invite';
  (function(){try{var m=/[?&]invite=([a-z0-9]{4,12})/i.exec(location.search);if(!m)return;
    var cur=ls(IK);if(!cur||cur.c!==m[1].toLowerCase())localStorage.setItem(IK,JSON.stringify({c:m[1].toLowerCase(),t:Date.now()}));
    var q=location.search.replace(/([?&])invite=[^&]*&?/i,'$1').replace(/[?&]$/,'');history.replaceState(null,'',location.pathname+q+location.hash)}catch(_){}})();
  var claiming=false;
  function claimInvite(){
    var iv=ls(IK);if(!iv||claiming)return;
    if(!iv.c||Date.now()-iv.t>30*864e5){try{localStorage.removeItem(IK)}catch(_){}return}
    var s=session();if(!s||(s.expires_at&&s.expires_at*1000<Date.now()+5000))return;
    claiming=true;
    rest('/rest/v1/rpc/claim_invite',s.access_token,{p_code:iv.c}).then(function(){try{localStorage.removeItem(IK)}catch(_){}})
      .catch(function(st){if(typeof st==='number'&&st!==401){try{localStorage.removeItem(IK)}catch(_){}}}).then(function(){claiming=false});
  }
  claimInvite();setInterval(claimInvite,5000);
  // ---- last seen (2026-11-26): tells Supabase this member opened a page, at most every 5 minutes (touch_seen). Shown on /admin/ → Accounts.
  var SK='jonin_seen';
  function seen(){var s=session();if(!s||(s.expires_at&&s.expires_at*1000<Date.now()+5000))return;var l=ls(SK);
    if(l&&l.u===s.user.id&&Date.now()-l.t<3e5)return;try{localStorage.setItem(SK,JSON.stringify({u:s.user.id,t:Date.now()}))}catch(_){}
    fetch(SUPA+'/rest/v1/rpc/touch_seen',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:'{}'}).catch(function(){})}
  seen();setInterval(seen,6e4);document.addEventListener('visibilitychange',function(){if(!document.hidden)seen()});
  window.addEventListener('storage',function(e){if(e.key===TK)claimInvite()});


  // ---- Scroll nudges (2026-11-26) ----
  // Most members hadn't found voting, so: a "Next mission" line under the rank card in the profile menu, and a one-time
  // "How scrolls work" popup for members with fewer than INTRO_UNDER characters voted. Amounts come from my_xp.rules (Supabase xp_rules).
  // PLACEHOLDERS for David: popup shows 4s after a page opens, at most INTRO_MAX times, "Later" waits INTRO_GAP days.
  var INTRO_UNDER=3,INTRO_MAX=3,INTRO_GAP=7*864e5,CHARS=null;
  function chars(){if(CHARS)return CHARS;var c=ls('jonin_chars');if(c&&Date.now()-c.t<864e5){CHARS=c.l;return CHARS}
    fetch('/chars.json').then(function(r){return r.json()}).then(function(l){CHARS=l.map(function(x){return [x.slug,x.label]});try{localStorage.setItem('jonin_chars',JSON.stringify({t:Date.now(),l:CHARS}))}catch(_){}}).catch(function(){});
    return null}
  function scr(n){return '+'+n+' 📜'}
  function nextMission(s){var p=s&&s.pts;if(!p)return null;var R=p.rules||{},v={},i,L=chars()||[];(p.voted||[]).forEach(function(c){v[c]=1});
    var nm=function(sl){for(var j=0;j<L.length;j++)if(L[j][0]===sl)return L[j][1];return sl.charAt(0).toUpperCase()+sl.slice(1).replace(/-./g,function(m){return ' '+m.charAt(1).toUpperCase()})};
    var has=function(sl){if(!L.length)return true;for(var j=0;j<L.length;j++)if(L[j][0]===sl)return true;return false};
    // First alert (David, 2026-12-02): Club members with no alert yet see this before anything else. Free members never do.
    if(s.user&&R.first_alert&&!p.first_alert)return p.wants_open>0?{href:'/alerts/#wants',t:'Turn on alerts for your '+p.wants_open+(p.wants_open===1?' Want':' Wants'),n:R.first_alert,al:1}:{href:'/alerts/',t:'Set your first alert',n:R.first_alert,al:1};
    var pick=s.fav&&!v[s.fav]&&has(s.fav)?s.fav:null;
    if(!pick)for(i=0;i<L.length;i++)if(!v[L[i][0]]){pick=L[i][0];break}
    if(pick&&R.vote_character)return {href:'/character/'+pick+'/#vote-top',t:'Vote for '+nm(pick)+'’s coolest cards',n:R.vote_character,ch:pick,name:nm(pick)};
    if(!p.cards_100&&R.cards_100)return {href:'/#mine',t:'Log 100 cards ('+Math.min(100,p.cards||0)+'/100)',n:R.cards_100};
    if(R.invite_signup)return {href:'/missions/#m-inv',t:'Invite a friend',n:R.invite_signup};
    return null}
  // Missions box (David, Dec 18 2026): heading links to /missions/, then today's battle (until you've voted) and the next mission.
  // The battle opens in a popup (battle.js). battle.js saves the New York day you voted in jonin_battle_done.
  function nyDay(){try{return new Date().toLocaleDateString('en-CA',{timeZone:'America/New_York'})}catch(_){return ''}}
  function battleDone(){try{return localStorage.getItem('jonin_battle_done')===nyDay()}catch(_){return false}}
  function nextRow(s){var m=nextMission(s),R=(s.pts&&s.pts.rules)||{},bt=!battleDone();
    return '<div class="jnx"><a class="jnh" role="menuitem" href="/missions/">🎯 Missions<em>See all →</em></a>'+
      (bt?'<button type="button" class="jnr" role="menuitem" data-jbattle><b>⚔️ Daily battle: who wins?</b>'+(R.daily_battle?'<i>'+scr(R.daily_battle)+'</i>':'')+'</button>':'')+
      (m?'<a class="jnr" role="menuitem" href="'+esc(m.href)+'"><b>'+esc(m.t)+'</b><i>'+scr(m.n)+'</i></a>':'')+'</div>'}
  function battlePop(){if(document.querySelector('.jbtp'))return;closeAll();
    var d=document.createElement('div');d.className='jmo jbtp';
    d.innerHTML='<div class="jmbox" role="dialog" aria-modal="true" aria-label="Daily battle"><button class="jmx" type="button" aria-label="Close">×</button><div data-battle data-big data-pop></div></div>';
    document.body.appendChild(d);var el=d.querySelector('[data-battle]');
    var mount=function(){if(window.JoninBattle)window.JoninBattle.mount(el)};
    if(window.JoninBattle)mount();else{var sc=document.createElement('script');sc.src='/battle.js?v='+nyDay();sc.onload=mount;document.head.appendChild(sc)}
    var close=function(){d.remove();document.removeEventListener('keydown',k)},k=function(e){if(e.key==='Escape')close()};
    d.addEventListener('click',function(e){if(e.target===d||e.target.closest('.jmx'))close()});document.addEventListener('keydown',k);
    if(window.jtrack)jtrack('battle-menu',{})}
  document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-jbattle]');if(b){e.preventDefault();battlePop()}});
  // ---- Daily visit reward (David, Dec 19 2026; db/148) ----
  // Signed-in members get 3 📜 on their first visit each New York day (claim_daily_visit, once per account per day on any
  // device). 7 days in a row = +10 bonus, missing a day resets the streak. The first visit shows one popup with the reward
  // and today's battle (battle left out if already voted). "Don't show this popup again" (profiles.daily_popup_off) keeps
  // the scrolls coming with a small "+3 📜" note by the header instead, and also hides the phone battle button
  // (battle.js reads jonin_dpop_off). Signed-out visitors never see it. PLACEHOLDER wording for David.
  var VK='jonin_visit',DOFF='jonin_dpop_off';
  function visitClaim(){
    if(document.documentElement.classList.contains('embed')||/^\/(admin|hub)\b/.test(location.pathname))return;
    var s=session();if(!s||(s.expires_at&&s.expires_at*1000<Date.now()+5000))return;
    var day=nyDay(),l=ls(VK);if(l&&l.u===s.user.id&&l.d===day)return;
    if(visitClaim.busy)return;visitClaim.busy=1;
    rest('/rest/v1/rpc/claim_daily_visit',s.access_token,{}).then(function(r){
      try{localStorage.setItem(VK,JSON.stringify({u:s.user.id,d:day}));localStorage.setItem(DOFF,r.popup_off?'1':'0')}catch(_){}
      if(!r||!r.claimed)return;
      try{window.dispatchEvent(new Event('jonin:xp'))}catch(_){}   // header scroll count + rank-up popup
      if(r.popup_off)visitNote(r);else visitPop(r);
      if(window.jtrack)jtrack('daily-visit',{streak:r.streak,popup:r.popup_off?0:1});
    }).catch(function(){}).then(function(){visitClaim.busy=0});
  }
  function streakLine(r){return r.bonus?'🔥 <b>'+r.streak+' days in a row!</b> +'+r.bonus+' 📜 bonus':
    '🔥 Day '+r.streak+' · '+r.to_bonus+' more day'+(r.to_bonus===1?'':'s')+' in a row for +'+r.bonus_scrolls+' 📜'}
  function visitNote(r){var go=function(){if(!document.body)return setTimeout(go,50);
    var t=document.createElement('div');t.className='jdvt';t.setAttribute('role','status');
    t.innerHTML='+'+(r.scrolls+(r.bonus||0))+' 📜'+(r.bonus?' <small>🔥 '+r.streak+'-day streak</small>':'');
    var a=document.getElementById('acct');if(a){var b=a.getBoundingClientRect();if(b.bottom>0){t.style.top=Math.round(b.bottom+8)+'px';t.style.right=Math.max(12,Math.round(innerWidth-b.right))+'px'}}
    document.body.appendChild(t);setTimeout(function(){t.classList.add('out')},3500);setTimeout(function(){t.remove()},4200)};
    setTimeout(go,600)}
  function visitPop(r){
    var withBattle=!r.battle_done&&!/^\/battle\b/.test(location.pathname);
    var d=document.createElement('div');d.className='jmo jsi jdv';
    d.innerHTML='<div class="jmbox" role="dialog" aria-modal="true" aria-labelledby="jdvh"><button class="jmx" type="button" aria-label="Close">×</button>'+
      '<div class="jdvr"><span class="jdvi" aria-hidden="true">📜</span><div><h2 id="jdvh">+'+r.scrolls+' scrolls for visiting today</h2><p class="jdvs">'+streakLine(r)+'</p></div></div>'+
      (withBattle?'<div data-battle data-big data-pop></div>':'')+
      '<div class="jsb"><label class="jdvc"><input type="checkbox"> Don’t show this popup again</label><button type="button" class="jsl">Nice!</button></div></div>';
    var shown=function(){if(!document.body)return setTimeout(shown,50);
      if(document.querySelector('.jmo:not(.jdv):not([hidden]),.jfb-ov:not([hidden]),dialog[open]'))return setTimeout(shown,800); // wait for other popups
      document.body.appendChild(d);
      if(withBattle){var el=d.querySelector('[data-battle]'),mount=function(){if(window.JoninBattle)window.JoninBattle.mount(el)};
        if(window.JoninBattle)mount();else{var sc=document.createElement('script');sc.src='/battle.js?v='+nyDay();sc.onload=mount;document.head.appendChild(sc)}}};
    setTimeout(shown,700);
    d.querySelector('.jdvc input').addEventListener('change',function(e){var off=e.target.checked,s=session();
      try{localStorage.setItem(DOFF,off?'1':'0')}catch(_){}
      if(s)rest('/rest/v1/rpc/set_daily_popup',s.access_token,{p_off:off}).catch(function(){});
      if(window.jtrack)jtrack('daily-popup-off',{off:off?1:0})});
    var close=function(){d.remove();document.removeEventListener('keydown',k)},k=function(e){if(e.key==='Escape')close()};
    d.addEventListener('click',function(e){if(e.target===d||e.target.closest('.jmx,.jsl'))close()});document.addEventListener('keydown',k);
  }
  (function(){var c=document.createElement('style');c.textContent=
    '.jdv .jmbox{width:min(560px,100%);overflow-y:auto}.jdv .jbt{border:0;padding:4px 0 0;background:none}'+
    '.jdvr{display:flex;gap:12px;align-items:center;padding-right:28px}.jdvi{font-size:38px;line-height:1}.jdvr h2{margin:0;font:800 21px/1.15 "Baloo 2",sans-serif}'+
    '.jdvs{margin:2px 0 0;font-size:13px;color:var(--mute,#BDB2A2)}.jdvs b{color:#F2C14E}'+
    '.jdvc{display:inline-flex;gap:7px;align-items:center;font-size:13px;color:var(--mute,#BDB2A2);cursor:pointer}.jdvc input{width:16px;height:16px;accent-color:#F2C14E;margin:0}'+
    '.jdvt{position:fixed;top:64px;right:16px;z-index:999;padding:6px 12px;border-radius:999px;background:var(--panel,#1E1A16);border:1px solid #F2C14E;color:#F2C14E;'+
      'font:800 15px "Baloo 2",sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.45);animation:jdvin .35s ease-out;transition:opacity .6s,transform .6s;pointer-events:none}'+
    '.jdvt small{font:600 12px Inter,sans-serif;color:var(--ink,#F7F1E3);margin-left:4px}.jdvt.out{opacity:0;transform:translateY(-6px)}'+
    '@keyframes jdvin{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.jdvt{animation:none;transition:none}}';
    document.head.appendChild(c)})();
  visitClaim();setInterval(visitClaim,6e4);document.addEventListener('visibilitychange',function(){if(!document.hidden)visitClaim()});
  window.addEventListener('storage',function(e){if(e.key===TK)visitClaim()});
  (function(){var c=document.createElement('style');c.textContent=
    '.jnx{display:grid;gap:2px;margin:-2px 8px 6px;padding:6px;border-radius:10px;border:1px dashed #F2C14E;background:rgba(242,193,78,.08)}'+
    '.jnh{display:flex;justify-content:space-between;align-items:baseline;padding:2px 4px;font-size:11px;letter-spacing:.5px;color:#F2C14E!important;font-weight:700;text-decoration:none!important}.jnh em{font-style:normal;font-weight:600;opacity:.85}.jnh:hover em{text-decoration:underline}'+
    '.jnr{all:unset;box-sizing:border-box;cursor:pointer;display:grid;grid-template-columns:1fr auto;gap:0 8px;align-items:center;width:100%;padding:6px 4px;border-radius:7px;color:var(--ink,#F7F1E3)!important;text-decoration:none!important}'+
    '.jnr:hover,.jnr:focus-visible{background:rgba(242,193,78,.14)}.jnr b{font:600 13.5px Inter,sans-serif}.jnr i{font-style:normal;font:800 13px "Baloo 2",sans-serif;color:#F2C14E}'+
    '.jam{overflow-x:hidden}.jmi .jtx{min-width:0;overflow-wrap:anywhere}.jbtp .jmbox{width:min(560px,100%);overflow-y:auto}.jbtp .jbt{border:0;padding:4px 0 0;background:none}'+
    '.jsi .jmbox{width:min(460px,100%)}.jsi ul{list-style:none;margin:2px 0 4px;padding:0;display:grid;gap:6px}.jsi li{display:flex;justify-content:space-between;gap:10px;padding:9px 12px;border-radius:10px;background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B)}'+
    '.jsi li b{font:800 14px "Baloo 2",sans-serif;color:#F2C14E;white-space:nowrap}.jsi li small{display:block;color:var(--mute,#BDB2A2);font-size:12px}.jsi .jsr{font-size:15px}.jsi .jsr b{color:#F2C14E}'+
    '.jsi .jsb{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.jsi .jsb a{text-decoration:none;display:inline-flex;align-items:center;justify-content:center;padding:0 16px}.jsi .jsl{background:none;border:0;color:var(--mute,#BDB2A2);font:14px Inter,system-ui,sans-serif;cursor:pointer;margin-left:auto}';
    document.head.appendChild(c)})();
  // ---- Upgrade popup (David, 2026-11-26) ----
  // When David gives someone Jonin Club or Founding member from /admin/, Supabase sets memberships.upgrade_notice.
  // The next page they open while signed in shows this once; dismiss_upgrade_notice clears it as soon as it shows.
  // PLACEHOLDER wording for David to change.
  var UPG={founding:{h:'<svg class="jstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.5l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg> You’re a Founding member',p:'You’ve been made one of Jonin’s founding members. Jonin Club is yours free, forever, and your profile now shows the founding ring.'},
           premium:{h:'You’re in Jonin Club',p:'You’ve been upgraded to Jonin Club. Everything below is unlocked on your account now.'},
           // Free month earned at Jonin rank (check_reward_50 sets 'reward'; db/078). Wording approved by David 2026-12-01.
           reward:{h:'You earned a free month of Jonin Club',p:'You reached Jonin rank, so Jonin Club is yours free{until}. Here’s what you’ve unlocked:',
             x:'<p class="jsr"><b>Want to know the moment a card you’re hunting gets listed?</b> Open Alerts and switch on the cards you want. You can get pings on the site, by Discord DM, or by email.</p>',
             go:['/alerts/','Set up alerts']}};
  function upgradeShow(kind,tok,until){var u=UPG[kind];if(!u||upgradeShow.on||/^\/admin\//.test(location.pathname))return false;upgradeShow.on=1;
    rest('/rest/v1/rpc/dismiss_upgrade_notice',tok,{}).catch(function(){});
    var d=document.createElement('div');d.className='jmo jsi jup';
    d.innerHTML='<div class="jmbox" role="dialog" aria-modal="true" aria-labelledby="juph"><button class="jmx" type="button" aria-label="Close">×</button>'+
      '<h2 id="juph">'+u.h+'</h2><p class="jsr">'+u.p.replace('{until}',until?' until <b>'+new Date(until).toLocaleDateString('en-US',{month:'short',day:'numeric'})+'</b>':'')+'</p><ul>'+
      ['Alerts for the cards you’re hunting','Alt Art /20 sniper alerts','Buy and sell posts from the marketplaces','Average sale price and a live estimate for every version','Every sale, by edition, foil and grade','A spreadsheet export and a badge']
        .map(function(t){return '<li><span>'+t+'</span><b>✓</b></li>'}).join('')+
      '</ul>'+(u.x||'')+'<div class="jsb"><a class="jmgo" href="'+(u.go?u.go[0]:'/#mine')+'">'+(u.go?u.go[1]:'See my collection')+'</a><button type="button" class="jsl">Close</button></div></div>';
    var go=function(){if(!document.body)return setTimeout(go,50);document.body.appendChild(d);if(window.jtrack)jtrack('upgrade-popup',{kind:kind})};go();
    var close=function(){d.remove()};d.addEventListener('click',function(e){if(e.target===d||e.target.closest('.jmx,.jsl'))close()});
    document.addEventListener('keydown',function f(e){if(e.key==='Escape'){close();document.removeEventListener('keydown',f)}});
    return true}
  function introMaybe(st){
    if(!st||!st.user||!st.pts||/^\/(missions|admin)\//.test(location.pathname))return;
    var p=st.pts,R=p.rules||{};if((p.voted||[]).length>=INTRO_UNDER||!R.vote_character)return;
    var k='jonin_sintro_'+st.uid,r=ls(k)||{n:0,t:0};if(r.n>=INTRO_MAX||Date.now()-r.t<INTRO_GAP)return;
    if(introMaybe.on)return;introMaybe.on=1;
    setTimeout(function(){
      if(document.querySelector('.jmo:not([hidden]),.jfb-ov:not([hidden]),dialog[open]'))return; // never on top of another popup
      try{localStorage.setItem(k,JSON.stringify({n:r.n+1,t:Date.now()}))}catch(_){}
      var m=nextMission(st),nC=(CHARS||[]).length||40,xp=p.xp||0,d=document.createElement('div');d.className='jmo jsi';
      d.innerHTML='<div class="jmbox" role="dialog" aria-modal="true" aria-labelledby="jsih"><button class="jmx" type="button" aria-label="Close">×</button>'+
        '<h2 id="jsih">📜 Earn scrolls, rank up</h2><p class="jsr">You’re <b>'+esc(p.rank||'')+'</b> with '+xp+(xp===1?' scroll':' scrolls')+(p.next?'. '+(p.next_at-xp)+' more to reach <b>'+esc(p.next)+'</b>.':'.')+'</p>'+
        '<p>Scrolls show your rank next to your name. Here’s how to earn them:</p><ul>'+
        '<li><span>Vote for each character’s coolest cards<small>3 votes per character, '+nC+' characters</small></span><b>'+scr(R.vote_character)+' each</b></li>'+
        (st.user&&R.first_alert&&!p.first_alert?'<li><span>Set your first alert<small>Get a DM or email when a card you want is listed</small></span><b>'+scr(R.first_alert)+'</b></li>':'')+
        (R.cards_100?'<li><span>Log 100 cards in your collection<small>'+Math.min(100,p.cards||0)+' of 100 so far</small></span><b>'+scr(R.cards_100)+'</b></li>':'')+
        (R.invite_signup?'<li><span>Invite a friend who joins</span><b>'+scr(R.invite_signup)+' each</b></li>':'')+
        (R.feedback_accepted?'<li><span>Send feedback we use<small>Fixes, missing cards, ideas</small></span><b>'+scr(R.feedback_accepted)+' each</b></li>':'')+
        '</ul><div class="jsb">'+(m&&m.al?'<a class="jmgo" href="'+esc(m.href)+'">'+esc(m.t)+'</a>':m&&m.ch?'<a class="jmgo" href="'+esc(m.href)+'">Vote on '+esc(m.name)+'’s cards</a>':'')+'<a class="jmgo" style="background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B)" href="/missions/">All missions</a><button type="button" class="jsl">Later</button></div></div>';
      document.body.appendChild(d);if(window.jtrack)jtrack('scrolls-intro',{});
      var close=function(){d.remove()};d.addEventListener('click',function(e){if(e.target===d||e.target.closest('.jmx,.jsl'))close();else if(e.target.closest('a')&&window.jtrack)jtrack('scrolls-intro-click',{to:e.target.closest('a').getAttribute('href')})});
      document.addEventListener('keydown',function f(e){if(e.key==='Escape'){close();document.removeEventListener('keydown',f)}});
    },4000);
  }

  // ---- Messages (2026-11-26) ----
  // David can message members from /admin/ (mostly follow-up questions about their feedback notes). Members see a red dot
  // on their profile button, a count on Messages in the menu, and can reply here. Supabase: my_unread_messages, my_messages,
  // send_message (replies only once David has written; one message per 10 seconds). jonin.cards/#messages opens it.
  var LEADN=(function(){try{var v=localStorage.getItem('jonin-leadn');return v===null||v==='x'?null:+v}catch(_){return null}})();
  var UNREAD=0,ALERTN=(function(){try{var v=localStorage.getItem('jonin-alertn');return v===null||v==='x'?null:+v}catch(_){return null}})();
  // Alerts bell (David, Dec 1): shows for members with alerts; red count = new listings in their /alerts/ inbox.
  function setAlerts(n){ALERTN=n==null?null:(n||0);try{localStorage.setItem('jonin-alertn',ALERTN==null?'x':String(ALERTN))}catch(_){}
    each('.jbell',function(b){b.hidden=ALERTN==null});each('.jbn',function(b){b.hidden=!ALERTN;b.textContent=ALERTN>99?'99+':ALERTN||''})}
  (function(){var c=document.createElement('style');c.textContent=
    '.jbell{position:relative;display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:10px;margin-right:6px;flex:none;vertical-align:middle}.jbell:hover{background:rgba(255,255,255,.06)}.jbell svg{width:24px;height:24px}.jbell[hidden],.jbn[hidden]{display:none}'+
    '.jbn{position:absolute;top:1px;right:0;min-width:17px;padding:0 4px;border-radius:99px;background:#E5322D;color:#fff;font:700 11px/17px Inter,system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px var(--bg,#15120F)}'+
    '.jdot{position:absolute;top:-2px;right:-2px;width:10px;height:10px;border-radius:50%;background:#E5322D;box-shadow:0 0 0 2px var(--bg,#15120F)}.jdot[hidden],.jmn[hidden]{display:none}'+
    '.jmn{display:inline-block;margin-left:6px;min-width:17px;padding:0 5px;border-radius:99px;background:#E5322D;color:#fff;font:700 11px/17px Inter,system-ui,sans-serif;text-align:center;vertical-align:1px}'+
    '.jrk .jrkb{font-size:44px;text-align:center;line-height:1;margin:4px 0 6px;animation:jrkpop .5s ease-out}@keyframes jrkpop{0%{transform:scale(.3) rotate(-20deg);opacity:0}70%{transform:scale(1.15) rotate(6deg);opacity:1}100%{transform:none}}.jrk h2{text-align:center}'+
    '.jmo{position:fixed;inset:0;z-index:1000;background:rgba(10,7,14,.82);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px}'+
    '.jmo[hidden]{display:none}.jmbox{position:relative;width:min(480px,100%);max-height:100%;display:flex;flex-direction:column;gap:10px;background:var(--deep,#110E0C);border:1px solid var(--edge2,#332C25);border-radius:18px;padding:20px;color:var(--ink,#F7F1E3);font:14px/1.45 Inter,system-ui,sans-serif;box-shadow:0 30px 80px -20px rgba(0,0,0,.8)}'+
    '.jmbox h2{margin:0;font:800 24px "Baloo 2",sans-serif}.jmbox p{margin:0;color:var(--mute,#BDB2A2)}.jmx{position:absolute;top:8px;right:10px;background:none;border:0;color:var(--mute,#BDB2A2);font-size:20px;cursor:pointer;padding:6px}'+
    '.jml{display:grid;gap:8px;overflow-y:auto;min-height:80px;max-height:52vh;padding:2px}.jmb{max-width:85%;padding:9px 12px;border-radius:12px;white-space:pre-wrap;word-wrap:break-word}'+
    '.jmb.a{justify-self:start;background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B)}.jmb.m{justify-self:end;background:var(--red,#C9474B);color:#fff}'+
    '.jmb small{display:block;margin-top:3px;font-size:11px;opacity:.75}.jmq{display:block;margin-bottom:6px;padding:6px 8px;border-left:3px solid var(--acc,#E0603F);background:rgba(255,255,255,.04);border-radius:4px;font-size:12.5px;color:var(--mute,#BDB2A2)}'+
    '.jmbox textarea{background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B);border-radius:10px;padding:10px 12px;color:var(--ink,#F7F1E3);font:15px/1.45 Inter,system-ui,sans-serif;outline:none;width:100%;box-sizing:border-box;resize:vertical;min-height:70px}'+
    '.jmbox textarea:focus{border-color:var(--red,#C9474B)}.jmgo{min-height:42px;border-radius:10px;background:var(--red,#C9474B);border:0;color:var(--ont,#fff);font:600 15px Inter,system-ui,sans-serif;cursor:pointer}.jmgo:disabled{opacity:.6}'+
    '.jme{font-size:13px;min-height:18px}.jme.err{color:#ff8b8b}'+
    '.jmi.jlm[hidden],.jln[hidden]{display:none!important}.jln{display:inline-block;margin-left:6px;min-width:17px;padding:0 5px;border-radius:99px;background:#E5322D;color:#fff;font:700 11px/17px Inter,system-ui,sans-serif;text-align:center;vertical-align:1px}'+
    '.jmi.jdel{font-size:12px;color:var(--mute,#BDB2A2)!important;opacity:.7;padding-top:4px;padding-bottom:6px}.jmi.jdel:hover{color:#ff8b8b!important;opacity:1}';
    document.head.appendChild(c)})();
  // My leads count (db/141): null = not a vendor, so the menu item stays hidden.
  function setLeads(n){LEADN=n==null?null:(n||0);try{localStorage.setItem('jonin-leadn',LEADN==null?'x':String(LEADN))}catch(_){}
    each('.jlm',function(a){a.hidden=LEADN==null});each('.jln',function(b){b.hidden=!LEADN;b.textContent=LEADN>99?'99+':LEADN||''})}
  function setUnread(n){UNREAD=n||0;each('.jdot',function(d){d.hidden=!UNREAD});each('.jmn',function(b){b.hidden=!UNREAD;b.textContent=UNREAD})}
  var lastPoll=0;
  function pollUnread(force){if(document.documentElement.classList.contains('embed'))return;   // card-page collection frame has no header
    var s=session();if(!s){setUnread(0);setAlerts(null);setLeads(null);return}if(s.expires_at&&s.expires_at*1000<Date.now()+5000)return;
    if(!force&&Date.now()-lastPoll<55e3){setUnread(UNREAD);return}lastPoll=Date.now();
    // one call for the message dot and the alerts bell (db/070 my_header_counts)
    rest('/rest/v1/rpc/my_header_counts',s.access_token,{}).then(function(c){c=c||{};setUnread(typeof c.messages==='number'?c.messages:0);setAlerts(typeof c.alerts==='number'?c.alerts:null);setLeads(typeof c.leads==='number'?c.leads:null)}).catch(function(){})}
  // One-tap alerts (David, Dec 1): for signed-in members, "Get alerts for this card" (and the want toast's link) turns the
  // alert on right there (my_alert_quick, no filters) and becomes "Alert on · Edit filters". Not in Club, or signed out:
  // the link opens /alerts/, which shows the Jonin Club pitch.
  document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a.alertbtn,a.jqa');if(!a||a.getAttribute('data-aon'))return;
    var s=session(),m=/[?&]add=([^&#]+)/.exec(a.getAttribute('href')||'');if(!s||!m)return;e.preventDefault();
    var card=decodeURIComponent(m[1]),was=a.innerHTML;a.innerHTML='Turning on…';
    rest('/rest/v1/rpc/my_alert_quick',s.access_token,{p_card:card}).then(function(){
      a.setAttribute('data-aon','1');a.innerHTML='✓ Alert on · <u>Edit filters</u>';if(ALERTN==null)setAlerts(0);
      if(window.jtrack)jtrack('alert-quick',{card:card});
    }).catch(function(){a.innerHTML=was;location.href=a.href})});
  function mDate(d){try{return new Date(d).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}catch(_){return ''}}
  var MO=null;
  function openMsgs(){var s=session();if(!s){location.href='/#signin';return}
    if(!MO){MO=document.createElement('div');MO.className='jmo';MO.hidden=true;
      MO.innerHTML='<div class="jmbox" role="dialog" aria-modal="true" aria-labelledby="jmh"><button class="jmx" type="button" aria-label="Close">×</button><h2 id="jmh">Messages</h2><p>Questions from David at Jonin, usually about feedback you sent.</p><div class="jml"></div><form class="jmf"><textarea name="b" maxlength="2000" placeholder="Write a reply…"></textarea><div class="jme"></div><button class="jmgo">Send</button></form></div>';
      document.body.appendChild(MO);
      MO.addEventListener('click',function(e){if(e.target===MO||e.target.closest('.jmx'))MO.hidden=true});
      document.addEventListener('keydown',function(e){if(e.key==='Escape'&&MO&&!MO.hidden)MO.hidden=true});
      MO.querySelector('.jmf').onsubmit=function(e){e.preventDefault();var f=e.target,b=f.b.value.trim(),er=MO.querySelector('.jme'),s=session();if(!b||!s)return;
        f.querySelector('button').disabled=true;er.className='jme';er.textContent='';
        fetch(SUPA+'/rest/v1/rpc/send_message',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_body:b})})
          .then(function(r){return r.json().then(function(j){if(!r.ok)throw j;return j})})
          .then(function(){f.b.value='';fillMsgs()}).catch(function(j){er.className='jme err';er.textContent=(j&&j.message)||'Could not send. Try again.'})
          .then(function(){f.querySelector('button').disabled=false})};
      MO.querySelector('textarea').addEventListener('keydown',function(e){if(e.key==='Enter'&&(e.metaKey||e.ctrlKey))MO.querySelector('.jmf').requestSubmit()});
    }
    MO.hidden=false;MO.querySelector('.jml').innerHTML='<p>Loading…</p>';fillMsgs();
  }
  function fillMsgs(){var s=session(),l=MO.querySelector('.jml'),f=MO.querySelector('.jmf');if(!s)return;
    rest('/rest/v1/rpc/my_messages',s.access_token,{}).then(function(d){
      var ms=d.messages||[],notes=d.notes||{},shown={};
      f.hidden=!ms.some(function(m){return m.from_admin});
      l.innerHTML=ms.length?ms.map(function(m){var q='';
        if(m.from_admin&&m.feedback_id&&notes[m.feedback_id]&&!shown[m.feedback_id]){shown[m.feedback_id]=1;q='<span class="jmq">Your note: “'+esc(notes[m.feedback_id].message)+'”</span>'}
        return '<div class="jmb '+(m.from_admin?'a':'m')+'">'+q+esc(m.body)+'<small>'+(m.from_admin?'David · Jonin':'You')+' · '+esc(mDate(m.created_at))+'</small></div>'}).join('')
        :'<p>No messages yet. If David has a question about a note you sent, it shows up here.</p>';
      l.scrollTop=l.scrollHeight;setUnread(0);
    }).catch(function(){l.innerHTML='<p>Could not load your messages. Refresh to try again.</p>'});
  }
  pollUnread(true);setInterval(function(){if(!document.hidden)pollUnread()},6e4);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)pollUnread()});
  window.addEventListener('storage',function(e){if(e.key===TK)pollUnread(true)});
  function hashOpen(){if(location.hash==='#messages'){if(session())openMsgs();try{history.replaceState(null,'',location.pathname+location.search)}catch(_){}}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',hashOpen);else setTimeout(hashOpen,0);

  // "For sale" header link (every page, David Dec 6 2026): accent colour + live count of slabs on /slabs/.
  // Count = rows from featured_slabs_live, cached 2 minutes in localStorage so browsing doesn't refetch on every page
  // (was 10; David saw 8 while 10 were up). featured-slabs.js also updates it whenever it loads the full list.
  function fsNav(){
    var links=document.querySelectorAll('header nav a.fsn');if(!links.length)return;
    if(!document.getElementById('fsn-css')){var st=document.createElement('style');st.id='fsn-css';
      st.textContent='header nav a.fsn{color:var(--acc,#E0603F);white-space:nowrap}header nav a.fsn:hover{color:var(--acc2,#FF9A2E)}header nav a.fsn .fsn-n{display:inline-block;font:700 9px/13px Inter,sans-serif;background:var(--acc,#E0603F);color:#15120F;border-radius:999px;padding:0 4px;min-width:13px;text-align:center;vertical-align:super;margin-left:2px;box-sizing:border-box}header nav a.fsn .fsn-n[hidden]{display:none}';
      document.head.appendChild(st)}
    if(location.pathname.indexOf('/slabs/')===0)for(var i=0;i<links.length;i++)links[i].classList.add('on');
    function paint(n){for(var i=0;i<links.length;i++){var b=links[i].querySelector('.fsn-n');if(!b)continue;if(n>0){b.textContent=n;b.hidden=false}else b.hidden=true}}
    var SK='jonin_fscount',c=ls(SK);if(c)paint(c.n);
    if(!c||Date.now()-c.t>12e4)fetch(SUPA+'/rest/v1/rpc/featured_slabs_live',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:'{}'})
      .then(function(r){return r.ok?r.json():null}).then(function(rows){if(!Array.isArray(rows))return;var n=rows.length;
        try{localStorage.setItem(SK,JSON.stringify({n:n,t:Date.now()}))}catch(_){}paint(n)}).catch(function(){});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',fsNav);else fsNav();
  window.JoninAcct={alerts:setAlerts,rankCheck:rankCheck,html:html,cache:cache,cached:function(){return ls(CK)},icon:ICON,label:LABEL,refresh:function(){LAST='';load()}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',auto);else auto();
})();
