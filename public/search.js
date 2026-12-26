/* Search box in the top bar of every page except the homepage (David, Dec 26 2026: design A, "always showing").
   Before this, only people who landed on the homepage could search.
   - Cards come from /search-cards.json (short copy of cards.json, written by build_pages.py); characters, sets, sealed,
     rankings and guides from /search-index.json. Both load the first time someone taps the box, never on page load.
   - Same dropdown and ranking order as the homepage box. The full search (rarity, foil and edition words, typo help, card
     text) stays on the homepage: Enter or "See all" opens /#q=<search> there.
   - Phones: the box opens as a full screen with Cancel.
   - Searches are logged to site_events like the homepage's, plus the page they came from (path only). Homepage searches
     have no page, so the two can be compared. */
(function () {
  var root = document.getElementById('hs');
  if (!root || window.top !== window) return;
  var form = root.querySelector('form'), q = root.querySelector('input'), x = root.querySelector('.hsx'),
    box = root.querySelector('.hsug'), cancel = root.querySelector('.hsc'), hd = document.querySelector('body>header');
  var CARDS = null, SI = null, SETN = {}, loading = null, failed = false, items = [], cur = -1, open = false, tDraw, tLog, logged = '';
  var RAR = { C: 'Common', U: 'Uncommon', R: 'Rare', SR: 'Super Rare', ALT: 'Alt Art /20', UR: 'Ultra Rare', P: 'Promo', F: 'Starter' };
  var N_CARDS = 5;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rx(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function jt(n, p) { try { if (window.jtrack) window.jtrack(n, p || {}); } catch (_) { } }
  function key(t) { return String(t || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9&]+/g, ' ').trim(); }
  // Card numbers: dashes, spaces, # and leading zeros don't matter; a bare number matches any prefix (same as home.js).
  function numKey(t) { return t.toUpperCase().replace(/[#\s-]/g, '').replace(/(^|[A-Z])0+(?=\d)/g, '$1'); }
  function numHit(w, n) { if (!/\d/.test(w)) return false; var k = numKey(w), c = numKey(n); return /^\d+[A-Z]?$/.test(k) ? c.replace(/^[A-Z]+/, '') === k : c === k; }

  function load() {
    if (loading) return loading;
    failed = false;
    function get(u) { return fetch(u).then(function (r) { if (!r.ok) throw 0; return r.json(); }); }
    loading = Promise.all([get('/search-cards.json'), get('/search-index.json').catch(function () { return null; })]).then(function (r) {
      SI = r[1] && r[1].v === 1 ? r[1] : null;
      r[0].sets.forEach(function (s) { SETN[s[0]] = s[1]; });
      CARDS = r[0].cards.map(function (c) {
        var nm = c[2].toLowerCase();
        return { s: c[0], n: c[1], name: c[2], r: c[3], th: c[4] ? (/^https:/.test(c[4]) ? c[4] : r[0].th + c[4]) : '', p: c[5], v: c[6] || 0,
          lo: nm, who: nm.split(/\s*&\s*/).map(function (x) { return x.replace(/\s*\(.*?\)\s*/g, ' ').trim(); }),
          hay: (nm + ' ' + c[1] + ' ' + (SETN[c[0]] || '') + ' ' + (RAR[c[3]] || '')).toLowerCase() };
      });
    }).catch(function () { loading = null; failed = true; });
    return loading;
  }

  function score(c, t, ws, who, wre) {
    var one = ws.length === 1 && /\d/.test(ws[0]);
    if (numKey(c.n) === numKey(t)) return 1000;
    if (c.lo === t || c.who.indexOf(t) >= 0) return 900;
    if (one && numHit(t, c.n)) return 800;
    if (c.lo.indexOf(t) === 0 || c.who.some(function (n) { return n.indexOf(t) === 0; })) return 750;
    if (wre.test(c.lo)) return 650;
    if (who && c.who.some(function (n) { return who.indexOf(n) >= 0; })) return 600;
    if (ws.every(function (w) { return c.lo.indexOf(w) >= 0; })) return 500;
    if (ws.every(function (w) { return numHit(w, c.n) || (w.length <= 3 || /\d/.test(w) ? new RegExp('(^|[^a-z0-9])' + rx(w)).test(c.hay) : c.hay.indexOf(w) >= 0); })) return 300;
    return 0;
  }
  function tScore(text, t) { var a = key(text), b = key(t); if (!a || !b) return 0; if (a === b) return 4; if (a.indexOf(b) === 0) return 3; if ((' ' + a).indexOf(' ' + b) >= 0) return 2; return b.length >= 3 && a.indexOf(b) >= 0 ? 1 : 0; }
  function best(list, f, min, n) { return list.map(function (e) { return [e, f(e)]; }).filter(function (e) { return e[1] >= min; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n).map(function (e) { return e[0]; }); }
  function hl(name, t) { var i = name.toLowerCase().indexOf(t); return t && i >= 0 ? esc(name.slice(0, i)) + '<mark>' + esc(name.slice(i, i + t.length)) + '</mark>' + esc(name.slice(i + t.length)) : esc(name); }
  function face(sl) { return '<img class="hsface" src="/chars/' + esc(sl) + '.webp" alt="" width="36" height="36">'; }
  function glyph(g) { return '<span class="hsgl" aria-hidden="true">' + g + '</span>'; }
  function chItem(c, g) { return { g: g, ty: 'character', href: '/character/' + c[0] + '/', ic: face(c[0]), t1: esc(c[1] + ' cards'), t2: 'Character collection', t3: c[3] + ' cards' }; }

  function find(t) {
    var out = [];
    if (!t) {
      if (SI) ['naruto', 'sasuke', 'itachi', 'kakashi'].forEach(function (sl) { SI.chars.forEach(function (c) { if (c[0] === sl) out.push(chItem(c, 'Popular characters')); }); });
      out.push({ g: 'Explore', ty: 'page', href: '/most-valuable/', ic: glyph('$'), t1: 'Most valuable by character', t2: 'Rankings from verified sales' },
        { g: 'Explore', ty: 'page', href: '/sets/', ic: glyph('▦'), t1: 'Every set', t2: 'Main sets, packs, tins and promos' });
      return out;
    }
    var ws = t.split(' '), who = null, wre = new RegExp('(^|[^a-z0-9])' + rx(t)), chars = [];
    if (SI) {
      chars = best(SI.chars, function (c) { return Math.max.apply(null, [tScore(c[1], t)].concat(c[2].map(function (n) { return tScore(n, t); }))); }, 2, 2);
      SI.chars.forEach(function (c) { if (t.length > 2 && [c[1]].concat(c[2]).some(function (n) { return key(n).replace(/^the /, '') === key(t).replace(/^the /, ''); })) who = c[2].map(function (n) { return n.toLowerCase(); }); });
    }
    if (CARDS) CARDS.map(function (c) { return [c, score(c, t, ws, who, wre)]; }).filter(function (e) { return e[1]; })
      .sort(function (a, b) { return b[1] - a[1] || b[0].v - a[0].v; }).slice(0, N_CARDS).forEach(function (e) {
        var c = e[0];
        out.push({ g: 'Cards', ty: 'card', href: '/card/' + encodeURIComponent((c.s + '-' + c.n).toLowerCase()) + '/',
          ic: c.th ? '<img class="hsth" src="' + esc(c.th) + '" alt="" width="34" height="48">' : glyph('#'),
          t1: hl(c.name, t), t2: [c.n, SETN[c.s], RAR[c.r]].filter(Boolean).join(' · '), t3: c.p || '' });
      });
    chars.forEach(function (c) { out.push(chItem(c, 'Characters')); });
    if (SI) {
      var m = t.match(/^set (\d{1,2}|tp\d|t\d)$/);
      best(SI.sets, function (s) { return m ? (s[0].toLowerCase() === m[1] ? 4 : 0) : tScore(s[2], t); }, 2, 2).forEach(function (s) {
        out.push({ g: 'Sets', ty: 'set', href: '/set/' + s[1] + '/', ic: glyph('▦'), t1: esc(s[2]), t2: (s[4] === 'Main' ? 'Set ' + s[0] : s[4]) + (s[6] ? ' · ' + s[6] : '') + ' · checklist', t3: s[5] ? s[5] + ' cards' : '' });
      });
      if (key(t).length > 2) best(SI.pages, function (p) { return tScore(p[1], t); }, 2, out.length > N_CARDS ? 1 : 2).forEach(function (p) {
        out.push({ g: 'Rankings and guides', ty: 'page', href: p[0], ic: glyph(/news|articles/.test(p[0]) ? '✎' : '$'), t1: esc(p[1]), t2: p[2] });
      });
      best(SI.sealed, function (p) { return tScore(p[1], t); }, 2, out.length > N_CARDS ? 1 : 2).forEach(function (p) {
        out.push({ g: 'Sealed product', ty: 'sealed', href: '/sealed/' + p[0] + '/', ic: glyph('▣'), t1: esc(p[1]), t2: 'Sealed product' });
      });
    }
    return out;
  }

  function term() { return q.value.toLowerCase().trim().replace(/\s+/g, ' '); }
  function allUrl() { return '/#q=' + encodeURIComponent(q.value.trim()); }
  function draw() {
    if (!open) return;
    var t = term(), h = '', g = '';
    cur = -1; q.removeAttribute('aria-activedescendant');
    if (!CARDS && !failed) { box.innerHTML = '<p class="hsm">Loading cards…</p>'; box.hidden = false; return; }
    items = find(t);
    items.forEach(function (it, i) {
      if (it.g !== g) { g = it.g; h += '<div class="sg" role="presentation">' + g + '</div>'; }
      h += '<a class="so" role="option" tabindex="-1" id="hso' + i + '" aria-selected="false" data-i="' + i + '" href="' + esc(it.href) + '">' + it.ic +
        '<span class="tx"><span class="t1">' + it.t1 + '</span><span class="t2">' + esc(it.t2 || '') + '</span></span><span class="t3">' + esc(it.t3 || '') + '</span></a>';
    });
    if (t && !items.length) h += '<p class="hsm">' + (failed ? 'The quick list didn’t load.' : 'No quick match for “' + esc(q.value.trim()) + '”.') + '</p>';
    if (t) h += '<a class="so sall" role="option" tabindex="-1" id="hsoall" aria-selected="false" data-i="all" href="' + esc(allUrl()) + '">Search every card for “' + esc(q.value.trim()) + '”</a>';
    box.innerHTML = h; box.hidden = false; box.scrollTop = 0;
  }
  function show() {
    if (!open) { open = true; root.classList.add('on'); if (hd) hd.classList.add('hson'); document.documentElement.classList.add('hslock'); q.setAttribute('aria-expanded', 'true'); }
    draw();
    if (!CARDS) load().then(draw);
  }
  function hide() {
    if (!open) return;
    open = false; root.classList.remove('on'); if (hd) hd.classList.remove('hson'); document.documentElement.classList.remove('hslock');
    box.hidden = true; box.innerHTML = ''; cur = -1; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant');
  }
  function move(d) {
    var os = box.querySelectorAll('.so'), n = os.length; if (!n) return;
    cur = ((cur + 1 + d) % (n + 1) + n + 1) % (n + 1) - 1;
    for (var i = 0; i < n; i++) os[i].setAttribute('aria-selected', i === cur);
    if (cur >= 0) { q.setAttribute('aria-activedescendant', os[cur].id); os[cur].scrollIntoView({ block: 'nearest' }); } else q.removeAttribute('aria-activedescendant');
  }
  // One row per finished search (after a 1.5s pause, or when a result is opened first), with the page it came from.
  function log() {
    clearTimeout(tLog);
    var t = q.value.trim().slice(0, 80); if (t.length < 2 || t === logged) return; logged = t;
    var VID = ''; try { VID = localStorage.getItem('jv') || ''; if (!VID) { VID = Math.random().toString(36).slice(2, 12); localStorage.setItem('jv', VID); } } catch (_) { }
    try {
      fetch('https://cfzpayanhvvqtkuqfgof.supabase.co/rest/v1/site_events', { method: 'POST', keepalive: true,
        headers: { apikey: 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe', 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ kind: 'search', term: t, page: location.pathname.slice(0, 120), visitor: VID }) }).catch(function () { });
    } catch (_) { }
  }
  function picked(el) {
    log();
    var i = el.getAttribute('data-i');
    if (i === 'all') jt('search-submit', { from: 'header' });
    else jt('search-pick', { type: items[+i].ty, pos: +i + 1, empty: term() ? 0 : 1, from: 'header' });
  }

  root.classList.add('js');
  q.addEventListener('focus', show);
  q.addEventListener('click', show);
  q.addEventListener('input', function () {
    x.hidden = !q.value; clearTimeout(tDraw); tDraw = setTimeout(show, 90);
    clearTimeout(tLog); tLog = setTimeout(log, 1500);
  });
  q.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (open) move(1); else show(); }
    else if (e.key === 'ArrowUp' && open) { e.preventDefault(); move(-1); }
    else if (e.key === 'Escape') { if (open) { e.preventDefault(); hide(); q.blur(); } }
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var el = cur >= 0 && box.querySelectorAll('.so')[cur];
    if (el) { picked(el); location.href = el.getAttribute('href'); return; }
    if (!q.value.trim()) return;
    log(); jt('search-submit', { from: 'header' }); location.href = allUrl();
  });
  box.addEventListener('mousedown', function (e) { e.preventDefault(); });   // keep the box focused so the click lands
  box.addEventListener('click', function (e) { var a = e.target.closest('.so'); if (a) picked(a); });
  box.addEventListener('error', function (e) { if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);   // no broken-image icons
  x.addEventListener('click', function () { q.value = ''; x.hidden = true; q.focus(); show(); });
  cancel.addEventListener('click', function () { q.value = ''; x.hidden = true; hide(); q.blur(); });
  document.addEventListener('pointerdown', function (e) { if (open && !root.contains(e.target)) hide(); });
  root.addEventListener('focusout', function (e) { if (e.relatedTarget && !root.contains(e.relatedTarget)) hide(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) hide(); });   // back button: page comes back with search closed
})();
