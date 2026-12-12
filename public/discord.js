/* One-click Discord join (David, 2026-12-02).
   /discord/?go=1&next=/alerts/%23prefs  -> sends the member to Discord (asks for identify, email, guilds.join).
     Not yet linked: links Discord to their Jonin account (manual identity linking).
     Already linked (or signed up with Discord): signs in again with Discord, same account, to get a fresh token.
   Discord sends them back to /discord/#access_token=...&provider_token=... -> discord-join edge function adds them to
   the Jonin Club server (with the Club role if they have Club). PLACEHOLDER wording for David. */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var TK = 'sb-cfzpayanhvvqtkuqfgof-auth-token', NK = 'jonin_dc_next', JK = 'jonin_dc_joined';
  var INVITE = 'https://discord.gg/begadan33w';
  var SCOPES = 'identify email guilds.join';
  var box = document.getElementById('dj');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function show(h) { box.innerHTML = '<h1>Jonin Discord</h1>' + h; }
  function raw() { try { return JSON.parse(localStorage.getItem(TK) || 'null'); } catch (_) { return null; } }
  function session() { var s = raw(); if (s && s.currentSession) s = s.currentSession; return s && s.access_token && s.user && (!s.expires_at || s.expires_at * 1000 > Date.now()) ? s : null; }
  function safeNext(n) { return n && /^\/(?![\/\\])/.test(n) ? n : '/'; }
  function track(e, d) { if (window.jtrack) try { jtrack(e, d || {}); } catch (_) {} }
  function linked(s) { return ((s.user && s.user.identities) || []).some(function (i) { return i && i.provider === 'discord'; }); }
  function nextUrl() { try { return safeNext(localStorage.getItem(NK)); } catch (_) { return '/'; } }
  function fail(msg) {
    show('<p class="err">' + esc(msg) + '</p><p><button class="al-btn pri" type="button" id="dj-again">Try again</button>' +
      '<a class="al-btn" href="' + esc(nextUrl()) + '">Back to Jonin</a></p>' +
      '<p class="small">Or join with the <a href="' + INVITE + '" target="_blank" rel="noopener">invite link</a>.</p>');
    var a = document.getElementById('dj-again'); if (a) a.onclick = function () { start(); };
  }

  function start() {
    var s = session();
    if (!s) {
      show('<p>Sign in to Jonin first, then connect Discord.</p><p><a class="al-btn pri" href="/#signin">Sign in</a></p>' +
        '<p class="small">Just want to look around? Use the <a href="' + INVITE + '" target="_blank" rel="noopener">invite link</a>.</p>');
      return;
    }
    show('<p class="mt">Opening Discord…</p>');
    var to = encodeURIComponent(location.origin + '/discord/');
    track('discord-join-start', { linked: linked(s) ? 1 : 0 });
    if (linked(s)) {   // already connected: sign in with Discord again (same account) for a token that can join
      location.href = SUPA + '/auth/v1/authorize?provider=discord&scopes=' + encodeURIComponent(SCOPES) + '&redirect_to=' + to;
      return;
    }
    fetch(SUPA + '/auth/v1/user/identities/authorize?provider=discord&skip_http_redirect=true&scopes=' + encodeURIComponent(SCOPES) + '&redirect_to=' + to,
      { headers: { apikey: KEY, Authorization: 'Bearer ' + s.access_token } })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.url) throw new Error(j.msg || j.message || ('error ' + r.status)); return j.url; }); })
      .then(function (u) { location.href = u; })
      .catch(function (e) { fail('Couldn’t open Discord: ' + e.message); });
  }

  // Back from Discord: keep the new sign-in, then join.
  function finish(h) {
    var cur = raw() || {}, tgt = cur.currentSession || cur;
    tgt.access_token = h.get('access_token');
    if (h.get('refresh_token')) tgt.refresh_token = h.get('refresh_token');
    if (h.get('expires_at')) tgt.expires_at = +h.get('expires_at');
    var pt = h.get('provider_token');
    history.replaceState(null, '', '/discord/');
    show('<p class="mt">Adding you to the Jonin Discord…</p>');
    // refresh the saved user too (identities now include Discord, so the account menu shows it)
    fetch(SUPA + '/auth/v1/user', { headers: { apikey: KEY, Authorization: 'Bearer ' + tgt.access_token } })
      .then(function (r) { return r.ok ? r.json() : null; }).then(function (u) { if (u && u.id) tgt.user = u; }, function () {})
      .then(function () { try { localStorage.setItem(TK, JSON.stringify(cur)); } catch (_) {} })
      .then(function () {
        if (!pt) throw new Error('Discord didn’t send a sign-in token. Try again.');
        return fetch(SUPA + '/functions/v1/discord-join', { method: 'POST',
          headers: { apikey: KEY, Authorization: 'Bearer ' + tgt.access_token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider_token: pt }) })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error(j.message || ('error ' + r.status)); return j; }); });
      })
      .then(function (j) {
        try { localStorage.setItem(JK, '1'); } catch (_) {}
        track('discord-join', { joined: j.joined, role: j.role });
        var next = nextUrl(); try { localStorage.removeItem(NK); } catch (_) {}
        show('<p><b>' + (j.joined === 'new' ? 'You’re in!' : 'You’re already in, all set.') + '</b></p>' +
          '<p>' + (j.role === 'club' ? 'Your Jonin Club channels are unlocked.' : j.role === 'pending' ? 'Your Jonin Club channels unlock within a few minutes.' :
            'You can see the free channels now. The alert channels unlock within a few minutes.') + '</p>' +
          '<p><a class="al-btn pri" href="https://discord.com/channels/' + esc(j.guild_id) + '" target="_blank" rel="noopener">Open Discord</a>' +
          '<a class="al-btn" href="' + esc(next) + '">Back to Jonin</a></p>' +
          (j.role !== 'none' ? '<p class="small">Want alerts as Discord DMs? Turn on <b>Discord DM</b> on <a href="/alerts/#prefs">your alerts page</a>.</p>' : ''));
      })
      .catch(function (e) { fail(e.message); });
  }

  var q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1));
  if (h.get('access_token')) { finish(h); return; }
  if (h.get('error')) { history.replaceState(null, '', '/discord/'); fail('Discord didn’t connect: ' + (h.get('error_description') || h.get('error'))); return; }
  if (q.get('next')) try { localStorage.setItem(NK, safeNext(q.get('next'))); } catch (_) {}
  if (q.get('go')) { history.replaceState(null, '', '/discord/'); start(); return; }
  var s0 = session();
  if (s0 && linked(s0)) {   // already connected (David 2026-12-12: members saw "Connect" again). PLACEHOLDER wording.
    show('<p>Your Discord is connected to Jonin.</p>' +
      '<p><a class="al-btn pri" href="' + INVITE + '" target="_blank" rel="noopener" data-jt="discord-click" data-jt-placement="discord-page">Open the Jonin Discord</a></p>' +
      '<p class="small">Not in the server anymore? <button class="lnk" type="button" id="dj-go">Add me again</button></p>');
  } else {
    show('<p>Connect your Discord to Jonin and you’re added to the Jonin Discord in one click. Every alert channel is free for Jonin members.</p>' +
      '<p><button class="al-btn pri" type="button" id="dj-go">Connect Discord &amp; join</button></p>' +
      (s0 ? '' : '<p class="small">You’ll need to <a href="/#signin">sign in to Jonin</a> first.</p>'));
  }
  document.getElementById('dj-go').onclick = start;
  extras();

  // What's inside + one live #grails post (David 2026-12-12). Only on the plain page, not mid-join.
  function money(n) { return '$' + Math.round(+n).toLocaleString('en-US'); }
  function ago(t) {
    var m = Math.max(1, Math.round((Date.now() - new Date(t).getTime()) / 60000));
    return m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago';
  }
  function extras() {
    var x = document.getElementById('dj-x'); if (!x) return;
    x.hidden = false;
    var since = new Date(Date.now() - 14 * 864e5).toISOString();
    fetch(SUPA + '/rest/v1/standouts?select=card_id,title,price,grader,grade,printing,edition,image_url,created_at' +
      '&created_at=gt.' + encodeURIComponent(since) + '&order=created_at.desc&limit=1', { headers: { apikey: KEY } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        var g = rows && rows[0], el = document.getElementById('dj-live'); if (!g || !el) return;
        var img = /^https:\/\/i\.ebayimg\.com\//.test(g.image_url || '') ? g.image_url : '';
        var href = g.card_id ? '/card/' + encodeURIComponent(String(g.card_id).toLowerCase().replace(':', '-')) + '/' : '';
        var chip = g.grader && g.grader !== 'Raw' ? esc(g.grader + (g.grade ? ' ' + g.grade : '')) : '';
        var sub = [g.printing, g.edition].filter(function (v) { return v && v !== '?'; }).map(esc).join(' · ');
        el.innerHTML = '<h2>Latest in #grails</h2>' +
          '<' + (href ? 'a href="' + href + '"' : 'div') + ' class="dj-post">' +
          (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '') +
          '<span class="dj-pb"><span class="dj-ch">#grails · ' + esc(ago(g.created_at)) + '</span>' +
          '<b class="dj-pt">' + esc(g.title) + '</b>' +
          (sub ? '<span class="dj-ps">' + sub + '</span>' : '') +
          '<span class="dj-pp">' + (chip ? '<span class="dj-chip">' + chip + '</span>' : '') + money(g.price) + '</span></span>' +
          '</' + (href ? 'a' : 'div') + '>';
        el.hidden = false;
      }, function () {});
  }
})();
