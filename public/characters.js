/* /characters/ hub (redesign Dec 1 2026).
   1. Search, sort and affiliation filters for "Explore all characters". Every character is a plain link in the HTML;
      this only hides and reorders tiles. State lives in the #hash (q=, a=, sort=), so filters never make new URLs to index.
   2. Character collection progress, private to the visitor: a card counts as owned if you have ANY printing or edition
      of it (the same rule as set completion, set-progress.js), and each card counts once per character, so foils and
      editions are never double counted. Signed-in members read their own collection_items (row-level security: owner
      only); guests read the haves saved in this browser. Nothing personal is in the page HTML, so it stays cacheable. */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var grid = document.getElementById('chx-grid');
  if (!grid) return;
  var tiles = Array.prototype.slice.call(grid.children);
  var q = document.getElementById('chx-q'), sortSel = document.getElementById('chx-sort'), affSel = document.getElementById('chx-aff');
  var count = document.getElementById('chx-count'), empty = document.getElementById('chx-empty');
  var affBtns = Array.prototype.slice.call(document.querySelectorAll('.chx-a'));
  var names = {};
  tiles.forEach(function (t) { names[t.dataset.ch] = t.querySelector('b').textContent; });
  var PROG = null;   // slug -> [have, total], once known
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.querySelector('.chx-bar').hidden = false;

  // Missing art: directory tiles fall back to the character's initials, other images just hide.
  Array.prototype.forEach.call(document.querySelectorAll('.chx img'), function (img) {
    function fail() {
      var t = img.closest('.chx-tl');
      if (t) { var s = document.createElement('span'); s.className = 'chx-noimg'; s.setAttribute('aria-hidden', 'true');
        s.textContent = t.querySelector('b').textContent.split(/\s+/).map(function (w) { return w[0]; }).join('').slice(0, 2); img.replaceWith(s); }
      else img.style.visibility = 'hidden';
    }
    if (img.complete && !img.naturalWidth && img.currentSrc) fail(); else img.addEventListener('error', fail);
  });

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').trim(); }
  tiles.forEach(function (t) { t._q = norm(t.dataset.q); });

  function apply(push) {
    var words = norm(q.value).split(/\s+/).filter(Boolean), aff = affSel.value, sort = sortSel.value;
    var shown = tiles.filter(function (t) {
      var ok = (!aff || (' ' + t.dataset.aff + ' ').indexOf(' ' + aff + ' ') >= 0) &&
        words.every(function (w) { return (' ' + t._q).indexOf(' ' + w) >= 0 || t._q.indexOf(w) >= 0 && w.length > 2; });
      t.hidden = !ok;
      return ok;
    });
    var key = {
      '': function (t) { return +t.dataset.i; },
      az: null,
      most: function (t) { return -t.dataset.n; },
      fewest: function (t) { return +t.dataset.n; },
      prog: function (t) { var p = PROG && PROG[t.dataset.ch]; return p && p[0] ? -(p[0] / p[1]) - p[0] / 1e6 : 1; }
    }[sort];
    var order = tiles.slice().sort(sort === 'az'
      ? function (a, b) { return names[a.dataset.ch].localeCompare(names[b.dataset.ch]); }
      : function (a, b) { return (key || key0)(a) - (key || key0)(b) || a.dataset.i - b.dataset.i; });
    order.forEach(function (t) { grid.appendChild(t); });
    var g = aff && affBtns.filter(function (b) { return b.dataset.aff === aff; })[0];
    count.textContent = shown.length + ' of ' + tiles.length + ' characters' + (g ? ' · ' + g.querySelector('b').textContent : '');
    if (!words.length && !aff) count.textContent = tiles.length + ' characters';
    empty.hidden = shown.length > 0;
    affBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.aff === aff)); });
    if (push !== false) writeHash();
  }
  function key0(t) { return +t.dataset.i; }

  function writeHash() {
    var h = [];
    if (q.value.trim()) h.push('q=' + encodeURIComponent(q.value.trim()));
    if (affSel.value) h.push('a=' + affSel.value);
    if (sortSel.value) h.push('sort=' + sortSel.value);
    history.replaceState(null, '', h.length ? '#' + h.join('&') : location.pathname);
  }
  function readHash() {
    location.hash.slice(1).split('&').forEach(function (p) {
      var i = p.indexOf('='); if (i < 0) return;
      var k = p.slice(0, i), v = decodeURIComponent(p.slice(i + 1));
      if (k === 'q') q.value = v;
      if (k === 'a' && affSel.querySelector('option[value="' + v.replace(/[^a-z0-9-]/g, '') + '"]')) affSel.value = v;
      if (k === 'sort') { sortSel.value = v; if (sortSel.value !== v) sortSel.dataset.want = v; }
    });
  }
  function toDir() {
    var top = document.getElementById('all-characters').getBoundingClientRect().top + scrollY - 76;
    if (Math.abs(top - scrollY) > 40) scrollTo({ top: top, behavior: reduce ? 'auto' : 'smooth' });
  }

  var tq;
  q.addEventListener('input', function () { clearTimeout(tq); tq = setTimeout(apply, 60); });
  q.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && q.value) { q.value = ''; apply(); } });
  sortSel.addEventListener('change', function () { apply(); });
  affSel.addEventListener('change', function () { apply(); });
  affBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      affSel.value = affSel.value === b.dataset.aff ? '' : b.dataset.aff;
      apply();
      if (affSel.value) toDir();
    });
  });
  document.getElementById('chx-clear').addEventListener('click', function () { q.value = ''; affSel.value = ''; apply(); q.focus(); });
  if (location.hash.length > 1) { readHash(); apply(false); if (/(^#|&)(q|a)=/.test(location.hash)) toDir(); }

  /* ---------- collection progress ---------- */
  var mine = document.getElementById('chx-mine');
  var SHOW = 6, showAll = false;

  function pct(p) { return Math.floor(p[0] / p[1] * 100); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function paintTiles() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-prog]'), function (el) {
      var p = PROG[el.dataset.prog];
      if (!p || !p[0]) { el.innerHTML = ''; return; }
      el.innerHTML = '<span class="chx-pb" aria-hidden="true"><i style="width:' + pct(p) + '%"></i></span>' +
        '<span class="chx-pn">' + (p[0] === p[1] ? 'Complete ✓' : p[0] + ' / ' + p[1] + ' owned') + '</span>';
    });
  }

  function paintMine(signedIn) {
    var started = Object.keys(PROG).filter(function (s) { return PROG[s][0] > 0 && names[s]; })
      // In progress first, closest to complete on top; finished collections after them.
      .sort(function (a, b) { var A = PROG[a], B = PROG[b], da = A[0] === A[1], db = B[0] === B[1];
        return da - db || B[0] / B[1] - A[0] / A[1] || B[0] - A[0]; });
    mine.hidden = false;
    if (!started.length) {
      mine.classList.add('chx-cta');
      mine.innerHTML = '<p><b>Your character collections</b> ' + (signedIn
        ? 'Mark the cards you have and you’ll see how close you are to every character’s full collection, right here.'
        : 'Mark the cards you own and see how close you are to every character’s full collection.') +
        ' <a href="/#mine">' + (signedIn ? 'Add cards you have' : 'Start your collection') + ' →</a></p>';
      return;
    }
    mine.classList.remove('chx-cta');
    var done = started.filter(function (s) { return PROG[s][0] === PROG[s][1]; }).length;
    var next = started.filter(function (s) { return PROG[s][0] < PROG[s][1]; })[0];
    var rows = (showAll ? started : started.slice(0, SHOW)).map(function (s) {
      var p = PROG[s], n = pct(p), left = p[1] - p[0];
      return '<li><a class="chx-mr" href="/character/' + s + '/"><img src="/chars/' + s + '.webp" alt="" width="40" height="40">' +
        '<span class="chx-mt"><b>' + esc(names[s]) + '</b><span>' + p[0] + ' of ' + p[1] + ' cards' + (left ? '' : ' · complete') + '</span></span>' +
        '<span class="chx-mp">' + n + '%</span>' +
        '<span class="chx-pb" role="progressbar" aria-label="' + esc(names[s]) + ' collection" aria-valuemin="0" aria-valuemax="' + p[1] + '" aria-valuenow="' + p[0] + '"><i style="width:' + n + '%"></i></span></a>' +
        (left ? '<a class="chx-miss" href="/character/' + s + '/#missing">' + left + ' missing<span class="vh"> ' + esc(names[s]) + ' cards</span></a>' : '<span class="chx-miss chx-ok">✓</span>') + '</li>';
    }).join('');
    mine.innerHTML = '<h2 id="chx-mine-h">Your character collections<span>' + started.length + ' started' + (done ? ' · ' + done + ' complete' : '') +
      (next ? ' · closest: ' + esc(names[next]) + ', ' + (PROG[next][1] - PROG[next][0]) + ' to go' : '') + '</span></h2>' +
      '<ul class="chx-mlist">' + rows + '</ul>' +
      '<p class="chx-mfoot">' + (started.length > SHOW ? '<button type="button" class="chx-more">' + (showAll ? 'Show fewer' : 'Show all ' + started.length) + '</button>' : '') +
      '<span>Any printing counts as owned' + (signedIn ? '' : ' · saved on this device only, <a href="/#mine">sign up to keep it</a>') + '.</span></p>';
    var more = mine.querySelector('.chx-more');
    if (more) more.onclick = function () { showAll = !showAll; paintMine(signedIn); };
  }

  function paint(owned, signedIn) {
    fetch('/char-cards.json').then(function (r) { return r.json(); }).then(function (ids) {
      PROG = {};
      Object.keys(ids).forEach(function (s) {
        var h = 0; ids[s].forEach(function (id) { if (owned.has(id)) h++; });
        PROG[s] = [h, ids[s].length];
      });
      paintTiles();
      paintMine(signedIn);
      if (!sortSel.querySelector('option[value="prog"]') && Object.keys(PROG).some(function (s) { return PROG[s][0]; })) {
        var o = document.createElement('option'); o.value = 'prog'; o.textContent = 'Your progress'; sortSel.appendChild(o);
        if (sortSel.dataset.want === 'prog') { sortSel.value = 'prog'; delete sortSel.dataset.want; }
      }
      apply(false);
    }).catch(function () {});
  }

  function guestHaves() {
    var out = new Set();
    try {
      var g = JSON.parse(localStorage.getItem('jonin_guest_v1') || '{}');
      (g.items || []).forEach(function (it) { var a = String(it[0]).split('|'); if (a[3] === 'have' && it[1] > 0) out.add(a[0]); });
    } catch (_) {}
    return out;
  }

  var hasSession = false;
  try { for (var i = 0; i < localStorage.length; i++) { if (/^sb-.*-auth-token$/.test(localStorage.key(i))) hasSession = true; } } catch (_) {}
  var guest = guestHaves();
  if (!hasSession) {
    if (guest.size) paint(guest, false);
    else { mine.hidden = false; PROG = {}; paintMine(false); }
    return;
  }
  function start() {
    var sb = window.supabase.createClient(SUPA, KEY);
    sb.auth.getSession().then(function (r) {
      if (!r.data.session) { if (guest.size) paint(guest, false); else { PROG = {}; paintMine(false); } return; }
      // One query for the whole collection (owner-only by RLS), then counted per character in the browser: no per-character requests.
      // Paged: Supabase returns at most 1,000 rows per request (Dec 17 2026).
      var ids = new Set();
      (function page(i) {
        sb.from('collection_items').select('card_id').eq('kind', 'have').gt('qty', 0).order('card_id').range(i, i + 999).then(function (res) {
          if (res.error) { if (i) paint(ids, true); return; }
          (res.data || []).forEach(function (x) { ids.add(x.card_id); });
          if ((res.data || []).length === 1000 && i < 60000) page(i + 1000); else paint(ids, true);
        });
      })(0);
    });
  }
  if (window.supabase) start();
  else { var s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.min.js'; s.onload = start; document.head.appendChild(s); }
})();
