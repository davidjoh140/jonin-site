/* Sealed catalog (2026-12-01): /sealed/ and /sealed/<type>/.
   The server-rendered HTML already lists every product, grouped by set in release order (crawlable, works without JS).
   This adds: search, filters, sort, grouping, grid / list view, shareable filters (?q=&type=&set=… on the URL; the
   canonical stays the clean page), and, Have / Want / Alert quick buttons on each tile (save for signed-in members) and "Your Sealed Collection".
   Collection rows come from collection_sealed with the member's own session (row level security: own rows only), so
   nothing personal is ever in the cached page. Same storage as public/sealed-coll.js on product pages (edition ''). */
(function () {
  'use strict';
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.min.js';
  var VIEW_KEY = 'jonin_sealed_view';
  var KIND_ORDER = ['booster_box', 'booster_pack', 'blister_box', 'blister_3pack', 'blister_pack', 'theme', 'tin', 'tournament_pack'];
  var KIND_PLURAL = { booster_box: 'Booster boxes', booster_pack: 'Booster packs', blister_pack: 'Blister packs', blister_3pack: '3-pack blisters',
    blister_box: 'Blister boxes', theme: 'Theme & starter decks', tin: 'Tins', tournament_pack: 'Tournament packs' };
  var GOAL = { booster_box: 'Every booster box', booster_pack: 'Every booster pack art', blister_pack: 'Every blister pack art',
    blister_3pack: 'Every 3-pack blister', blister_box: 'Every blister box', theme: 'Every theme & starter deck',
    tin: 'Every collector tin', tournament_pack: 'Every tournament pack' };

  var page = document.querySelector('.sxpage'); if (!page) return;
  var form = page.querySelector('.sxbar'), res = document.getElementById('sxres');
  if (!form || !res) return;
  var scope = form.getAttribute('data-scope') || '';
  var countEl = page.querySelector('.sxcount'), chipsEl = page.querySelector('.sxchips'), empty = page.querySelector('.sxempty');
  var tiles = [].slice.call(res.querySelectorAll('.sxt'));
  var sets = [].slice.call(res.querySelectorAll('.sxgrp'));
  var TOTAL = tiles.length;
  var setName = {}, setOrder = {};
  sets.forEach(function (g, i) { var s = g.getAttribute('data-set'), b = g.querySelector('.sname'); setName[s] = b ? b.textContent : s; setOrder[s] = i; });

  // Units: a tile on its own, or a family box with its variants. They move as one when regrouping.
  var units = [];
  sets.forEach(function (g) {
    [].forEach.call(g.querySelector('.sxgrid').children, function (el) {
      var ts = el.classList.contains('sxfam') ? [].slice.call(el.querySelectorAll('.sxt')) : [el];
      units.push({ el: el, tiles: ts, set: g.getAttribute('data-set'), kind: ts[0].getAttribute('data-kind'), home: g.querySelector('.sxgrid'),
        i: +ts[0].getAttribute('data-i'), name: ts[0].getAttribute('data-name') });
    });
  });

  var mine = null;        // {have: {id: qty}, want: {id: 1}} once a signed-in member's collection is loaded
  var F = { q: '', type: '', set: '', year: '', photo: '', mine: '', live: false, sold: false, sort: '', group: '' };

  // ---------- state <-> URL ----------
  function readUrl() {
    var u = new URLSearchParams(location.search);
    Object.keys(F).forEach(function (k) {
      var v = u.get(k);
      if (v == null) return;
      F[k] = (k === 'live' || k === 'sold') ? v === '1' : v;
    });
    if (F.type === 'starter') F.type = 'theme';   // starter and theme decks share one filter (2026-12-01)
    if (scope) F.type = '';
  }
  function writeUrl() {
    var u = new URLSearchParams();
    Object.keys(F).forEach(function (k) { var v = F[k]; if (v === true) u.set(k, '1'); else if (v) u.set(k, v); });
    var qs = u.toString();
    try { history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch (_) {}
  }
  function toForm() {
    Object.keys(F).forEach(function (k) {
      var el = form.elements[k]; if (!el) return;
      if (el.type === 'checkbox') el.checked = !!F[k];
      else {
        el.value = F[k];
        if (el.value !== F[k]) { F[k] = ''; el.value = ''; }     // value not offered here (e.g. old link): drop it
      }
    });
  }
  function fromForm() {
    Object.keys(F).forEach(function (k) { var el = form.elements[k]; if (!el) return; F[k] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
  }

  // ---------- matching ----------
  function norm(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '').replace(/&/g, ' and '); }
  tiles.forEach(function (t) { t._q = norm(t.getAttribute('data-q')); });
  function match(t) {
    var d = t.dataset, id = d.id;
    if (F.type && d.kind !== F.type) return false;
    if (F.set && d.set !== F.set) return false;
    if (F.year && d.year !== F.year) return false;
    if (F.live && !(+d.live > 0)) return false;
    if (F.sold && !d.sold) return false;
    if (F.photo === 'has' && d.photo !== '1') return false;
    if (F.photo === 'needs' && d.photo === '1') return false;
    if (F.mine && mine) {
      var h = (mine.have[id] || 0) > 0, w = !!mine.want[id];
      if (F.mine === 'have' && !h) return false;
      if (F.mine === 'missing' && h) return false;
      if (F.mine === 'want' && !w) return false;
    }
    if (F.q) {
      var words = norm(F.q).split(/\s+/).filter(Boolean);
      for (var i = 0; i < words.length; i++) if (t._q.indexOf(words[i]) < 0) return false;
    }
    return true;
  }

  // ---------- sort / group ----------
  function unitKey(u) {
    var t = u.tiles, v = function (k) { return t.map(function (x) { return x.dataset[k]; }); };
    switch (F.sort) {
      case 'new': return [-setOrder[u.set], KIND_ORDER.indexOf(u.kind), u.i];
      case 'az': return [u.name];
      case 'za': return [u.name];
      case 'live': return [-Math.max.apply(null, v('live').map(Number)), u.i];
      case 'hi': return [-Math.max.apply(null, v('sold').map(function (x) { return x ? +x : -1; })), u.i];
      case 'lo': return [Math.min.apply(null, v('sold').map(function (x) { return x ? +x : 1e12; })), u.i];
      case 'recent': return [v('soldat').filter(Boolean).sort().reverse()[0] ? -Date.parse(v('soldat').filter(Boolean).sort().reverse()[0]) : 0, u.i];
      case 'owned': return [mine ? -(u.tiles.some(function (x) { return mine.have[x.dataset.id] > 0; }) ? 1 : 0) : 0, u.i];
      default: return [u.i];
    }
  }
  function cmp(a, b) {
    var ka = a._k, kb = b._k;
    for (var i = 0; i < ka.length; i++) {
      if (ka[i] === kb[i]) continue;
      var r = typeof ka[i] === 'string' ? ka[i].localeCompare(kb[i]) : ka[i] - kb[i];
      return F.sort === 'za' ? -r : r;
    }
    return a.i - b.i;
  }
  var extra = [];      // sections made for "by type" / "all products"
  function regroup() {
    units.forEach(function (u) { u._k = unitKey(u); });
    var sorted = units.slice().sort(cmp);
    extra.forEach(function (s) { s.remove(); }); extra = [];
    var g = F.group;
    if (!g) {
      sets.forEach(function (s) { s.hidden = false; });
      var bySet = {};
      sorted.forEach(function (u) { (bySet[u.set] = bySet[u.set] || []).push(u); });
      var order = sets.slice();
      if (F.sort === 'new') order.reverse();
      order.forEach(function (s) {
        res.appendChild(s);
        (bySet[s.getAttribute('data-set')] || []).forEach(function (u) { u.home.appendChild(u.el); });
      });
      return;
    }
    sets.forEach(function (s) { s.hidden = true; });
    var groups = [];
    if (g === 'type') {
      KIND_ORDER.forEach(function (k) {
        var us = sorted.filter(function (u) { return u.kind === k; });
        if (us.length) groups.push([KIND_PLURAL[k] || k, us]);
      });
    } else groups.push(['', sorted]);
    groups.forEach(function (gr) {
      var sec = document.createElement('section'); sec.className = 'sxgrp sxgx';
      if (gr[0]) { var h = document.createElement('h3'); h.textContent = gr[0]; sec.appendChild(h); }
      var grid = document.createElement('div'); grid.className = 'sxgrid'; sec.appendChild(grid);
      gr[1].forEach(function (u) { grid.appendChild(u.el); });
      res.appendChild(sec); extra.push(sec);
    });
  }

  // ---------- apply ----------
  var LABEL = { type: 'Type', set: 'Set', year: 'Year', photo: 'Photos', mine: 'Collection', q: 'Search' };
  function optText(name, v) { var el = form.elements[name]; if (!el || !el.options) return v; for (var i = 0; i < el.options.length; i++) if (el.options[i].value === v) return el.options[i].text; return v; }
  function apply(push) {
    regroup();
    var shown = 0;
    tiles.forEach(function (t) { var ok = match(t); t.hidden = !ok; if (ok) shown++; });
    [].forEach.call(res.querySelectorAll('.sxfam'), function (f) { f.hidden = !f.querySelector('.sxt:not([hidden])'); });
    [].forEach.call(res.querySelectorAll('.sxgrp'), function (s) {
      if (s.classList.contains('sxgx') || !F.group) s.hidden = !s.querySelector('.sxt:not([hidden])');
    });
    if (countEl) countEl.innerHTML = shown === TOTAL ? 'Showing all <b>' + TOTAL + '</b> products'
      : 'Showing <b>' + shown + '</b> of ' + TOTAL + ' products';
    if (empty) empty.hidden = shown > 0;
    // active filter chips
    var chips = [];
    ['q', 'type', 'set', 'year', 'photo', 'mine'].forEach(function (k) {
      if (F[k]) chips.push([k, LABEL[k] + ': ' + (k === 'q' ? '“' + F.q + '”' : optText(k, F[k]))]);
    });
    if (F.live) chips.push(['live', 'Listed for sale now']);
    if (F.sold) chips.push(['sold', 'Has verified sales']);
    chipsEl.innerHTML = chips.map(function (c) {
      return '<button type="button" class="sxchip" data-clear="' + c[0] + '" aria-label="Remove filter ' + esc(c[1]) + '">' + esc(c[1]) + '<i aria-hidden="true">×</i></button>';
    }).join('') + (chips.length > 1 ? '<button type="button" class="sxchip reset" data-reset>Reset all</button>' : '');
    var nf = chips.filter(function (c) { return c[0] !== 'q'; }).length, fn = form.querySelector('.sxfn');
    if (fn) { fn.hidden = !nf; fn.textContent = nf; }
    [].forEach.call(page.querySelectorAll('.sxcat[data-kind]'), function (a) {
      if (!scope) a.classList.toggle('on', a.getAttribute('data-kind') === F.type);
    });
    if (push !== false) writeUrl();
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function reset() { Object.keys(F).forEach(function (k) { F[k] = (k === 'live' || k === 'sold') ? false : ''; }); toForm(); apply(); }
  function toCatalog() { var c = document.getElementById('catalog'); if (c) c.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }

  // ---------- events ----------
  var qt;
  form.addEventListener('input', function (e) {
    if (e.target.name === 'q') { clearTimeout(qt); qt = setTimeout(function () { fromForm(); apply(); }, 120); return; }
  });
  form.addEventListener('change', function (e) { if (e.target.name !== 'q') { fromForm(); apply(); } });
  form.addEventListener('submit', function (e) { e.preventDefault(); fromForm(); apply(); });
  page.addEventListener('click', function (e) {
    var t = e.target.closest('[data-clear],[data-reset],[data-view],.sxmore,.sxcat[data-kind],[data-jump],[data-needphoto],[data-goal]');
    if (!t) return;
    if (t.hasAttribute('data-clear')) { var k = t.getAttribute('data-clear'); F[k] = (k === 'live' || k === 'sold') ? false : ''; toForm(); apply(); return; }
    if (t.hasAttribute('data-reset')) { reset(); return; }
    if (t.hasAttribute('data-view')) { setView(t.getAttribute('data-view')); return; }
    if (t.classList.contains('sxmore')) { var open = !form.classList.contains('open'); form.classList.toggle('open', open); t.setAttribute('aria-expanded', open); return; }
    if (t.hasAttribute('data-needphoto')) { if (!form.elements.photo) return; e.preventDefault(); F.photo = 'needs'; toForm(); apply(); toCatalog(); return; }
    if (t.hasAttribute('data-goal')) { e.preventDefault(); var g = t.getAttribute('data-goal').split(':');
      reset(); if (g[0] === 'type' && form.elements.type) F.type = g[1]; if (g[0] === 'set') F.set = g[1]; if (mine) F.mine = 'missing'; toForm(); apply(); toCatalog(); return; }
    if (t.classList.contains('sxcat')) {           // product type tile: filter here when this page lists that type
      if (scope || !form.elements.type) return;     // type pages: follow the link
      e.preventDefault(); var kk = t.getAttribute('data-kind'); F.type = F.type === kk ? '' : kk; toForm(); apply(); toCatalog(); return;
    }
    if (t.hasAttribute('data-jump')) {               // archive: jump to a set (back to set grouping if needed)
      var sid = t.getAttribute('data-jump');
      if (F.group || F.set || F.sort === 'new') { F.group = ''; F.set = ''; if (F.sort === 'new') F.sort = ''; toForm(); apply(); }
      var g2 = document.getElementById('set-' + sid.toLowerCase());
      if (g2 && g2.hidden) { reset(); }
      if (g2) { e.preventDefault(); g2.scrollIntoView({ block: 'start' }); try { history.replaceState(null, '', location.pathname + location.search + '#set-' + sid.toLowerCase()); } catch (_) {} var h = g2.querySelector('h3 a'); if (h) h.focus({ preventScroll: true }); }
    }
  });

  function setView(v) {
    res.classList.toggle('list', v === 'list');
    [].forEach.call(form.querySelectorAll('[data-view]'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-view') === v); });
    try { localStorage.setItem(VIEW_KEY, v); } catch (_) {}
  }

  var arch = page.querySelector('.sxarch[data-open-wide]');          // archive: open on wide screens, a tap away on phones
  if (arch && matchMedia('(min-width: 861px)').matches) arch.open = true;
  readUrl(); toForm();
  var hasFilter = Object.keys(F).some(function (k) { return F[k]; });
  try { var sv = localStorage.getItem(VIEW_KEY); if (sv === 'list') setView('list'); } catch (_) {}
  apply(false);
  if (hasFilter && !location.hash) toCatalog();

  // ---------- Have / Want / Alert + Your Sealed Collection ----------
  /* Same three quick buttons as the cards grid on the homepage (David, Dec 2): ＋ collection, ♡ want, 🔔 alert, on the
     photo. Hidden until you hover a tile on a computer, always shown on phones/touch. ＋ adds one (Undo in the toast),
     ♡ toggles, 🔔 opens the product page's Alerts box (sealed alerts are set up there; Club only). The bell lights for
     products with a sealed alert (my_alerts().sealed). In list view the buttons sit at the end of the row.
     PLACEHOLDER for David: signed-out taps go to the sign-up page (/#signup). */
  var sb, me, busy = {}, alerting = {};
  var QAI = { have: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    want: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="var(--qf,none)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    alert: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" fill="var(--qf,none)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>' };
  function signedIn() {
    try { for (var i = 0; i < localStorage.length; i++) if (/^sb-.*-auth-token$/.test(localStorage.key(i))) return true; } catch (_) {}
    return false;
  }
  function guest() { me = null; mine = null; [].forEach.call(page.querySelectorAll('.sxguest'), function (g) { g.hidden = false; }); tiles.forEach(paintTile); }
  tiles.forEach(paintTile);   // buttons show straight away (signed out until the session loads)
  if (!signedIn()) guest();
  else {
    function load(cb) { if (window.supabase) return cb(); var s = document.createElement('script'); s.src = LIB; s.onload = cb; s.onerror = guest; document.head.appendChild(s); }
    load(function () {
      sb = window.supabase.createClient(SUPA, KEY);
      sb.auth.getSession().then(function (r) {
        var s = r.data && r.data.session; if (!s) return guest();
        me = s.user.id;
        sb.rpc('my_alerts').then(function (q) {
          var l = q && !q.error && q.data && q.data.sealed;
          if (!l) return;
          l.forEach(function (a) { if (a.active !== false) alerting[a.product_id] = 1; });
          tiles.forEach(paintTile);
        });
        return sb.from('collection_sealed').select('product_id,kind,qty').then(function (q) {
          if (q.error) return;
          mine = { have: {}, want: {} };
          (q.data || []).forEach(function (x) {
            if (x.kind === 'have') mine.have[x.product_id] = (mine.have[x.product_id] || 0) + x.qty;
            if (x.kind === 'want' && x.qty > 0) mine.want[x.product_id] = 1;
          });
          [].forEach.call(page.querySelectorAll('.sxonly-in'), function (el) { el.hidden = false; });
          var so = form.elements.sort && form.elements.sort.querySelector('option[value=owned]'); if (so) { so.hidden = false; so.disabled = false; }
          readUrl(); toForm();
          tiles.forEach(paintTile);
          apply(false);
          paintMine();
        });
      });
    });
  }

  function qaHtml(t) {
    var id = t.dataset.id, a = t.querySelector('.sxa'), nm = a ? a.getAttribute('data-label') || '' : '';
    var h = mine ? mine.have[id] || 0 : 0, w = !!(mine && mine.want[id]), al = !!alerting[id];
    function b(k, on, l) { return '<button type="button" class="qab" data-qa="' + k + '" aria-pressed="' + on + '" aria-label="' + esc(l + ': ' + nm) + '" title="' + esc(l) + '">' + QAI[k] + '</button>'; }
    return '<span class="qa3">' + b('have', h > 0, h ? 'In your collection (' + h + '). Add another' : 'Add to collection') +
      b('want', w, w ? 'On your wants' : 'Add to wants') + b('alert', al, al ? 'Alerting. Edit alert' : 'Alert me when one is listed') + '</span>';
  }
  function paintTile(t) {
    var id = t.dataset.id, box = t.querySelector('.sxact'), im = t.querySelector('.sxim'); if (!box || !im) return;
    var html = qaHtml(t), old = im.querySelector('.qa3');
    if (old) old.outerHTML = html; else im.insertAdjacentHTML('beforeend', html);
    box.innerHTML = html;
    var b = t.querySelector('.sxown'); if (b) b.remove();
    var h = mine ? mine.have[id] || 0 : 0, w = !!(mine && mine.want[id]);
    if (h || w) { var s = document.createElement('span'); s.className = 'sxown' + (h ? '' : ' w'); s.textContent = h ? (h > 1 ? 'Owned ×' + h : 'Owned') : 'Wanted'; im.appendChild(s); }
  }
  function toast(msg, undo) {
    [].forEach.call(document.querySelectorAll('.sxtoast'), function (x) { x.remove(); });
    var t = document.createElement('div'); t.className = 'sxtoast'; t.setAttribute('role', 'status');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button type="button" class="u">Undo</button>' : '') + '<button type="button" class="x" aria-label="Dismiss">×</button>';
    if (undo) t.querySelector('.u').onclick = function () { t.remove(); undo(); };
    t.querySelector('.x').onclick = function () { t.remove(); };
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 6000);
  }
  function save(id, kind, qty) {
    return (qty > 0 ? sb.from('collection_sealed').upsert({ user_id: me, product_id: id, kind: kind, qty: qty, edition: '', updated_at: new Date().toISOString() })
      : sb.from('collection_sealed').delete().match({ user_id: me, product_id: id, kind: kind, edition: '' }))
      .then(function (r) { if (r.error) throw r.error; });
  }
  // Sets have to qty (or want on/off), saves, repaints; puts it back if the save fails.
  function setQ(t, kind, v, msg, undo) {
    var id = t.dataset.id, before = kind === 'have' ? mine.have[id] || 0 : (mine.want[id] ? 1 : 0);
    function put(x) { if (kind === 'have') mine.have[id] = x; else if (x) mine.want[id] = 1; else delete mine.want[id]; paintTile(t); paintMine(); }
    busy[id] = 1; put(v);
    save(id, kind, v).then(function () { if (msg) toast(msg, undo); })
      .catch(function () { put(before); toast("Couldn't save that. Check your connection and try again."); })
      .then(function () { delete busy[id]; });
  }
  // Capture phase: the buttons sit on the photo, inside the product link, so stop the link from opening.
  res.addEventListener('click', function (e) {
    var b = e.target.closest('.qab'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var t = b.closest('.sxt'), id = t.dataset.id, kind = b.getAttribute('data-qa'), a = t.querySelector('.sxa'), nm = a ? a.getAttribute('data-label') || '' : '';
    if (kind === 'alert') { if (a) location.href = a.getAttribute('href') + '#salert'; return; }
    if (!me || !mine) { location.href = '/#signup'; return; }
    if (busy[id]) return;
    if (kind === 'have') {
      var h = mine.have[id] || 0;
      setQ(t, 'have', h + 1, 'Added to your collection: ' + nm + (h ? ' (now ' + (h + 1) + ')' : ''), function () { setQ(t, 'have', h); });
    } else {
      var on = !mine.want[id];
      setQ(t, 'want', on ? 1 : 0, (on ? 'Added to your wants: ' : 'Removed from your wants: ') + nm, function () { setQ(t, 'want', on ? 0 : 1); });
    }
  }, true);

  function pct(a, b) { return b ? Math.round(a * 100 / b) : 0; }
  function bar(a, b) { return '<span class="sxbar2" role="presentation"><i style="width:' + pct(a, b) + '%"></i></span>'; }
  function paintMine() {
    var sec = document.getElementById('smine'); if (!sec || !mine) return;
    // Denominator: every product listed on this page (each art / deck counted once; hidden set-level entries are not
    // on the page, so a family is never counted twice). Owned = unique products with qty > 0.
    var ids = tiles.map(function (t) { return t.dataset.id; });
    var owned = ids.filter(function (id) { return mine.have[id] > 0; });
    var qty = owned.reduce(function (n, id) { return n + mine.have[id]; }, 0);
    var wants = ids.filter(function (id) { return mine.want[id] && !(mine.have[id] > 0); });
    var byKind = {}, bySet = {};
    tiles.forEach(function (t) {
      var k = t.dataset.kind, s = t.dataset.set, h = mine.have[t.dataset.id] > 0;
      byKind[k] = byKind[k] || [0, 0]; byKind[k][1]++; if (h) byKind[k][0]++;
      bySet[s] = bySet[s] || [0, 0]; bySet[s][1]++; if (h) bySet[s][0]++;
    });
    var scopeWord = scope ? (KIND_PLURAL[scope] || 'products').toLowerCase() : 'sealed products';
    var html = '<div class="sxprog"><b>' + owned.length + ' of ' + ids.length + '</b><span>' + scopeWord + ' collected, ' + pct(owned.length, ids.length) + '% complete' +
      (qty > owned.length ? ' · ' + qty + ' items in all' : '') + (wants.length ? ' · ' + wants.length + ' on your wishlist' : '') + '</span></div>' + bar(owned.length, ids.length);
    var goals = '';
    if (!scope) {
      KIND_ORDER.forEach(function (k) {
        var v = byKind[k]; if (!v) return;
        goals += '<button type="button" class="sxgoal' + (v[0] === v[1] ? ' done' : '') + '" data-goal="type:' + k + '"><span class="r"><span>' + (GOAL[k] || KIND_PLURAL[k]) + '</span><b>' + v[0] + '/' + v[1] + '</b></span>' + bar(v[0], v[1]) +
          '<small>' + (v[0] === v[1] ? 'Complete' : (v[1] - v[0]) + ' missing, show them') + '</small></button>';
      });
    }
    var started = Object.keys(bySet).filter(function (s) { return bySet[s][0] > 0; }).sort(function (a, b) { return setOrder[a] - setOrder[b]; });
    started.forEach(function (s) {
      var v = bySet[s];
      goals += '<button type="button" class="sxgoal' + (v[0] === v[1] ? ' done' : '') + '" data-goal="set:' + esc(s) + '"><span class="r"><span>' + esc(setName[s] || s) + '</span><b>' + v[0] + '/' + v[1] + '</b></span>' + bar(v[0], v[1]) +
        '<small>' + (v[0] === v[1] ? 'Set complete' : (v[1] - v[0]) + ' missing, show them') + '</small></button>';
    });
    if (goals) html += '<div class="sxgoals">' + goals + '</div>';
    html += '<p class="mt sxsmall">' + (owned.length ? '' : 'Tap <b>＋</b> or <b>♡</b> on any product photo below to start. ') +
      'Each pack art and deck version counts as its own product. Only you can see your collection. ' +
      'Sealed value isn\'t shown yet: there aren\'t enough verified sealed sales to value a collection honestly.</p>';
    sec.querySelector('.sxmbody').innerHTML = html;
    sec.hidden = false;
  }
})();
