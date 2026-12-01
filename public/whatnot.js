/* jonin.cards /whatnot/: Whatnot sellers list their cards on Jonin card pages (David, 2026-12-01; db/066_whatnot_listings.sql).
   Signed-in members set their Whatnot username once, then add listings: card + edition + foil + Raw/graded + price + link.
   Listings show in the card page's "For sale now" list (card-art.js). Each is up for rules.days days; a reminder email
   links back here with ?renew=<token> ("Still for sale", no sign-in needed). ?card=<id> preselects a card.
   PLACEHOLDERS for David: the numbers in whatnot_rules() (7 days, reminder 2 days before, 200 active, 50 new a day) and
   all the wording on this page. */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var TK = 'sb-cfzpayanhvvqtkuqfgof-auth-token';
  var GRADERS = ['Raw', 'PSA', 'BGS', 'CGC', 'SGC', 'TAG', 'ACE'];
  var GRADES = ['10', '9.5', '9', '8.5', '8', '7.5', '7', '6.5', '6', '5.5', '5', '4.5', '4', '3.5', '3', '2.5', '2', '1.5', '1'];
  var COND = { NM: 'Near Mint', LP: 'Lightly Played', MP: 'Moderately Played', HP: 'Heavily Played', DMG: 'Damaged' };
  var box = document.getElementById('wnx'); if (!box) return;
  var css = document.createElement('style');
  css.textContent =
    '.wnb{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:16px;margin:0 0 16px}' +
    '.wnb h2{margin:0 0 8px;font:800 20px "Baloo 2",sans-serif}.wnb label{display:block;margin:10px 0 0;font-size:13px;color:var(--mute)}' +
    '.wnb input,.wnb select{display:block;width:100%;max-width:420px;margin-top:4px;padding:9px 10px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font:inherit}' +
    '.wnrow{display:flex;gap:10px;flex-wrap:wrap}.wnrow label{flex:1;min-width:140px}' +
    '.wnbtn{margin-top:14px;padding:10px 18px;border-radius:10px;border:0;background:var(--red,#b5121b);color:#fff;font:700 15px Inter,sans-serif;cursor:pointer}' +
    '.wnbtn.gh{background:transparent;border:1px solid var(--line);color:var(--ink);padding:6px 10px;margin:0;font-size:13px}' +
    '.wnmsg{margin:10px 0 0;font-size:14px}.wnmsg.err{color:#ff8a7a}.wnmsg.ok{color:#7fdc9a}' +
    '.wnres{display:grid;gap:6px;margin-top:8px;max-width:520px}.wnres button{display:flex;gap:10px;align-items:center;text-align:left;padding:6px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink);cursor:pointer;font:inherit}' +
    '.wnres img,.wnpick img{width:40px;height:56px;object-fit:cover;border-radius:4px}.wnres small,.wnpick small{display:block;color:var(--mute)}' +
    '.wnpick{display:flex;gap:10px;align-items:center;margin-top:8px}' +
    '.wnl{display:grid;gap:8px}.wnli{display:grid;grid-template-columns:44px 1fr auto;gap:10px;align-items:center;padding:8px;border:1px solid var(--line);border-radius:10px}' +
    '.wnli img{width:44px;height:62px;object-fit:cover;border-radius:4px}.wnli b{display:block}.wnli small{display:block;color:var(--mute)}' +
    '.wnli .act{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}.wnli.off{opacity:.55}' +
    '@media(max-width:560px){.wnli{grid-template-columns:44px 1fr}.wnli .act{grid-column:1/-1;justify-content:flex-start}}';
  document.head.appendChild(css);

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(v) { v = +v; return '$' + (v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(2).replace(/\.00$/, '')); }
  function day(d) { return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
  function slug(id) { return String(id).toLowerCase().replace(/:/, '-').replace(/[^a-z0-9_-]+/g, '-'); }
  function session() { var s = null; try { s = JSON.parse(localStorage.getItem(TK) || 'null'); } catch (_) {} if (s && s.currentSession) s = s.currentSession; return s && s.access_token && s.user && (!s.expires_at || s.expires_at * 1000 > Date.now()) ? s : null; }
  function rpc(fn, body, tok) {
    var h = { apikey: KEY, 'Content-Type': 'application/json' }; if (tok) h.Authorization = 'Bearer ' + tok;
    return fetch(SUPA + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(body || {}) }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) { if (!r.ok) throw new Error((j && (j.message || j.hint)) || 'Something went wrong. Try again.'); return j; });
    });
  }
  var params = new URLSearchParams(location.search);
  var CARDS = null, byId = {};
  function loadCards() {
    if (CARDS) return Promise.resolve(CARDS);
    return fetch('/cards.json').then(function (r) { return r.json(); }).then(function (d) {
      CARDS = d.cards.map(function (c) { var id = c.s + ':' + c.n; c.id = id; byId[id] = c; return c; }); return CARDS;
    });
  }
  function nm(id) { var c = byId[id]; return c ? c.name + ' (' + c.n + ')' : id; }
  function th(id) { var c = byId[id]; return c ? (c.th || c.img || '') : ''; }
  function ver(x) { return [x.edition, x.printing, x.grader && x.grader !== 'Raw' ? x.grader + ' ' + x.grade : 'Raw' + (x.condition ? ' · ' + (COND[x.condition] || x.condition) : '')].filter(Boolean).join(' · '); }

  // ---- "Still for sale" link from the reminder email ----
  var renew = params.get('renew');
  if (renew) {
    box.innerHTML = '<div class="wnb"><p>Checking your listing…</p></div>';
    Promise.all([loadCards(), rpc('whatnot_renew_token', { p_token: renew })]).then(function (r) {
      var j = r[1] || {};
      var msg = j.ok ? '✅ Done. <b>' + esc(nm(j.card_id)) + '</b> stays on jonin.cards for another ' + j.days + ' days.'
        : j.reason === 'sold' ? 'That listing was already marked sold.' : j.reason === 'removed' ? 'That listing was removed, so it isn\'t on the site anymore.'
        : j.reason === 'pulled' ? 'That listing was taken down by Jonin.' : 'We couldn\'t find that listing.';
      box.innerHTML = '<div class="wnb"><h2>Still for sale</h2><p>' + msg + '</p>' + (j.card_id ? '<p><a href="/card/' + slug(j.card_id) + '/">See it on the card page →</a></p>' : '') +
        '<p><a href="/whatnot/">Manage all your Whatnot listings →</a></p></div>';
    }).catch(function (e) { box.innerHTML = '<div class="wnb"><p class="wnmsg err">' + esc(e.message) + '</p></div>'; });
    return;
  }

  var S = session();
  if (!S) {
    box.innerHTML = '<div class="wnb"><h2>Sign in to list your cards</h2><p>It\'s free. Use your Jonin account (or make one in a few seconds), then come back to this page.</p>' +
      '<p><a class="wnbtn" style="display:inline-block;text-decoration:none" href="/#signup">Create free account</a> &nbsp; <a href="/#signin">Sign in</a></p></div>';
    return;
  }
  var TOKEN = S.access_token, ME = null, PICK = null;

  function refresh(note, cls) {
    return Promise.all([loadCards(), rpc('whatnot_me', {}, TOKEN)]).then(function (r) { ME = r[1]; draw(note, cls); })
      .catch(function (e) { box.innerHTML = '<div class="wnb"><p class="wnmsg err">' + esc(e.message) + '</p></div>'; });
  }

  function userForm() {
    return '<div class="wnb"><h2>Your Whatnot username</h2>' + (ME.username ? '<p>Listing as <b>@' + esc(ME.username) + '</b>. <button type="button" class="wnbtn gh" id="wnchg">Change</button></p>' : '<p>Buyers see it on every listing, so they know who they\'re buying from.</p>') +
      '<form id="wnuf"' + (ME.username ? ' hidden' : '') + '><label>Whatnot username<input name="u" required placeholder="@yourname" value="' + esc(ME.username || '') + '" autocomplete="off"></label><button class="wnbtn">Save</button><p class="wnmsg" id="wnum"></p></form></div>';
  }
  function addForm() {
    var R = ME.rules || {};
    return '<div class="wnb"><h2>Add a listing</h2><p>Paste the link to your Whatnot listing and pick the card. It shows on that card\'s page next to the eBay listings. Free. ' +
      'It stays up ' + (R.days || 7) + ' days, and we\'ll email you ' + (R.remind_days || 2) + ' days before so you can keep it up with one tap.</p>' +
      '<form id="wnaf"><label>Card<input id="wnq" placeholder="Search by name or number, e.g. Naruto or N-001" autocomplete="off"></label><div id="wnres" class="wnres"></div><div id="wnpk"></div>' +
      '<div id="wnmore"></div><p class="wnmsg" id="wnam"></p></form></div>';
  }
  function moreFields(c) {
    var eds = (c.ed && c.ed.length ? c.ed : ['']), vs = (c.v && c.v.length ? c.v : ['']);
    function opts(a, f) { return a.map(function (v) { return '<option value="' + esc(v) + '">' + esc(f ? f(v) : v) + '</option>'; }).join(''); }
    return '<div class="wnrow">' + (eds.length > 1 || eds[0] ? '<label>Edition<select name="ed">' + opts(eds) + '</select></label>' : '<input type="hidden" name="ed" value="">') +
      (vs.length > 1 || vs[0] ? '<label>Foil / printing<select name="pr">' + opts(vs) + '</select></label>' : '<input type="hidden" name="pr" value="">') + '</div>' +
      '<div class="wnrow"><label>Raw or graded<select name="gr">' + opts(GRADERS, function (g) { return g === 'Raw' ? 'Raw (ungraded)' : g; }) + '</select></label>' +
      '<label id="wngl" hidden>Grade<select name="gd">' + opts(GRADES) + '</select></label>' +
      '<label id="wncl">Condition<select name="cd"><option value="">Not saying</option>' + opts(Object.keys(COND), function (k) { return COND[k]; }) + '</select></label></div>' +
      '<div class="wnrow"><label>Price (USD)<input name="p" type="number" min="0.01" step="0.01" inputmode="decimal" required placeholder="25"></label>' +
      '<label style="flex:2">Whatnot link<input name="u" type="url" required placeholder="https://www.whatnot.com/listing/…"></label></div>' +
      '<button class="wnbtn">Add listing</button>';
  }
  function listView() {
    var L = (ME.listings || []);
    if (!L.length) return '<div class="wnb"><h2>Your listings</h2><p>None yet.</p></div>';
    var STATE = { sold: 'Sold', removed: 'Removed', pulled: 'Taken down by Jonin' };
    return '<div class="wnb"><h2>Your listings</h2><div class="wnl">' + L.map(function (x) {
      var st = x.live ? 'Live · comes off ' + day(x.expires_at) : x.state === 'active' ? 'Expired · not showing' : STATE[x.state] || x.state;
      var can = x.state === 'active';
      return '<div class="wnli' + (x.live ? '' : ' off') + '"><img src="' + esc(th(x.card_id)) + '" alt="" loading="lazy">' +
        '<div><b><a href="/card/' + slug(x.card_id) + '/">' + esc(nm(x.card_id)) + '</a> · ' + money(x.price) + '</b><small>' + esc(ver(x)) + '</small><small>' + esc(st) + ' · <a href="' + esc(x.url) + '" target="_blank" rel="noopener">Whatnot ↗</a></small></div>' +
        (can ? '<div class="act"><button type="button" class="wnbtn gh" data-a="renew" data-id="' + x.id + '">' + (x.live ? 'Keep up another week' : 'Put back up') + '</button>' +
          '<button type="button" class="wnbtn gh" data-a="price" data-id="' + x.id + '">Change price</button>' +
          '<button type="button" class="wnbtn gh" data-a="sold" data-id="' + x.id + '">Sold</button>' +
          '<button type="button" class="wnbtn gh" data-a="remove" data-id="' + x.id + '">Remove</button></div>' : '') + '</div>';
    }).join('') + '</div></div>';
  }

  function pickCard(c) {
    PICK = c;
    document.getElementById('wnres').innerHTML = ''; document.getElementById('wnq').value = '';
    document.getElementById('wnpk').innerHTML = '<div class="wnpick"><img src="' + esc(c.th || c.img || '') + '" alt=""><div><b>' + esc(c.name) + '</b><small>' + esc(c.n) + ' · ' + esc(c.r || '') + '</small></div></div>';
    document.getElementById('wnmore').innerHTML = moreFields(c);
    var f = document.getElementById('wnaf');
    f.gr.onchange = function () { var raw = f.gr.value === 'Raw'; document.getElementById('wngl').hidden = raw; document.getElementById('wncl').hidden = !raw; };
  }

  function draw(note, cls) {
    box.innerHTML = userForm() + (ME.username ? addForm() : '') + listView();
    var uf = document.getElementById('wnuf'), chg = document.getElementById('wnchg');
    if (chg) chg.onclick = function () { uf.hidden = false; chg.parentNode.hidden = true; };
    uf.onsubmit = function (e) {
      e.preventDefault(); var m = document.getElementById('wnum');
      rpc('whatnot_set_username', { p_username: uf.u.value }, TOKEN).then(function () { refresh(); })
        .catch(function (er) { m.className = 'wnmsg err'; m.textContent = er.message; });
    };
    var af = document.getElementById('wnaf'); if (!af) return;
    var q = document.getElementById('wnq'), res = document.getElementById('wnres'), tm;
    q.oninput = function () {
      clearTimeout(tm); tm = setTimeout(function () {
        var t = q.value.trim().toLowerCase(); if (t.length < 2) { res.innerHTML = ''; return; }
        var hits = CARDS.filter(function (c) { return (c.name + ' ' + c.n).toLowerCase().indexOf(t) > -1; }).slice(0, 8);
        res.innerHTML = hits.length ? hits.map(function (c) { return '<button type="button" data-c="' + esc(c.id) + '"><img src="' + esc(c.th || c.img || '') + '" alt="" loading="lazy"><span><b>' + esc(c.name) + '</b><small>' + esc(c.n) + ' · ' + esc(c.r || '') + '</small></span></button>'; }).join('') : '<p>No cards match.</p>';
      }, 200);
    };
    res.onclick = function (e) { var b = e.target.closest('[data-c]'); if (b) pickCard(byId[b.getAttribute('data-c')]); };
    var pre = params.get('card'); if (pre && byId[pre] && !PICK) pickCard(byId[pre]); else if (PICK) pickCard(PICK);
    af.onsubmit = function (e) {
      e.preventDefault(); var m = document.getElementById('wnam');
      if (!PICK) { m.className = 'wnmsg err'; m.textContent = 'Pick a card first.'; return; }
      var raw = af.gr.value === 'Raw', btn = af.querySelector('button.wnbtn:not(.gh)'); btn.disabled = true;
      rpc('whatnot_add', { p_card_id: PICK.id, p_url: af.u.value.trim(), p_price: +af.p.value, p_edition: af.ed.value, p_printing: af.pr.value,
        p_grader: af.gr.value, p_grade: raw ? '' : af.gd.value, p_condition: raw ? af.cd.value : '' }, TOKEN)
        .then(function () { var c = PICK; PICK = null; refresh('Added. ' + c.name + ' now shows your listing on its card page.', 'ok'); })
        .catch(function (er) { btn.disabled = false; m.className = 'wnmsg err'; m.textContent = er.message; });
    };
    if (note) { var m = document.getElementById('wnam'); m.className = 'wnmsg ' + (cls || ''); m.textContent = note; }
  }

  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var a = b.getAttribute('data-a'), id = +b.getAttribute('data-id'), body = { p_id: id, p_action: a };
    if (a === 'price') { var v = prompt('New price (USD):'); if (!v) return; body.p_price = +v; }
    if (a === 'sold') { var sp = prompt('Sold! What did it sell for (USD)? This helps Jonin price the card.', ''); if (sp === null) return; if (sp) body.p_price = +sp; }
    if (a === 'remove' && !confirm('Take this listing off jonin.cards?')) return;
    b.disabled = true;
    rpc('whatnot_act', body, TOKEN).then(function () { refresh({ renew: 'Kept up another week.', price: 'Price updated.', sold: 'Marked sold. Thanks!', remove: 'Removed.' }[a], 'ok'); })
      .catch(function (er) { b.disabled = false; alert(er.message); });
  });

  refresh();
})();
