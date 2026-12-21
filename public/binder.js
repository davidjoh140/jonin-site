/* Set binder in My collection (David, Dec 21 2026): "Check completion" opens one set as a grid of spots. Cards you have
   are in color, the ones you still need are greyed out; tap a grey card to fill it in, tap again to undo.
   What counts as complete is the member's choice, kept per set on this device (jonin_binder):
   - Collecting: One of every card (any version), one version (non-foil, Diamond foil, ...), or Master set (every version).
   - Edition: any, 1st Edition or Unlimited. Rarity: all, or just one (e.g. Super Rares).
   Which versions exist comes from /set-checklist.json, the same file the set pages count with, so "One of every card" is
   the set page's Base set and Master set is its Master set. Saving goes through window.JoninBulk (home.js), so it works
   signed in and as a guest.

   PLACEHOLDERS to revisit with David:
   - With "One of every card", a tap saves a non-foil copy in the edition picked in "Taps add" (foil-only cards save that foil).
     The starting edition follows the site rule: sets 13-25 1st Edition, everything else Unlimited.
   - Tapping a card you have more than one copy or version of opens its versions instead of removing them.
   - A copy added by a slab isn't removed here; that stays with the slab. */
(function () {
  'use strict';
  var CSS = (document.currentScript && document.currentScript.dataset.css) || '/checklist.css';
  var J = function () { return window.JoninBulk; };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var P_ORDER = ['Normal', 'Starter (no foil)', 'Promo', 'Diamond foil', 'Wavy foil', 'Flat foil', 'Prism foil', 'Spiral foil', 'Super Rare', 'Full Art', 'Black & Gold foil', 'Black & Gold', 'Alt Art /20', 'Platinum'];
  var P_NAME = { Normal: 'Non-foil', 'Starter (no foil)': 'Starter deck (non-foil)' };
  var R_NAME = { C: 'Common', U: 'Uncommon', R: 'Rare', SR: 'Super Rare', ALT: 'Alt Art /20', UR: 'Ultra Rare', P: 'Promo', F: 'Starter' };
  var R_ORDER = ['UR', 'ALT', 'SR', 'R', 'U', 'C', 'F', 'P'];
  var pi = function (p) { var i = P_ORDER.indexOf(p); return i < 0 ? 99 : i; };
  var pn = function (p) { return P_NAME[p] || p; };
  var vlabel = function (v) { return pn(v[0]) + (v[1] ? ' · ' + v[1] : ''); };
  var ov, clP, cl, SID = '', G = null, spots = [], pushed = false, dirty = false, sheet = null, back = null;

  /* ---------- choices, kept per set ---------- */
  var KEY = 'jonin_binder';
  function prefs() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; } }
  function savePrefs() { try { var p = prefs(); p[SID] = { v: G.v, e: G.e, r: G.r, add: G.add }; localStorage.setItem(KEY, JSON.stringify(p)); } catch (_) {} }

  function checklist() {
    if (!clP) clP = fetch('/set-checklist.json', { credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error('checklist'); return r.json(); }).catch(function (e) { clP = null; throw e; });
    return clP;
  }
  /* The set's cards with their real versions: [{c, id, vs: [[printing, edition], ...]}] in checklist order. */
  function cardsOf(sid) {
    var by = {}; J().data().cards.forEach(function (c) { if (c.s === sid) by[c.n] = c; });
    return ((cl.sets[sid] || {}).c || []).map(function (row) {
      var c = by[row[0]]; if (!c) return null;
      return { c: c, id: J().cid(c), vs: row.slice(1).map(function (code) { return [cl.p[(code / 3) | 0], cl.e[code % 3]]; }) };
    }).filter(Boolean);
  }
  /* What you have of one card: {total, by: {"printing|edition": qty}} with old printing names read as today's. */
  function owned(id) {
    var o = { total: 0, by: {} };
    J().rows(id).forEach(function (r) { var k = ((cl.alias && cl.alias[r.p]) || r.p) + '|' + r.e; o.by[k] = (o.by[k] || 0) + r.q; o.total += r.q; });
    return o;
  }
  /* Versions of a card that count for the current goal. */
  function wanted(x) { return x.vs.filter(function (v) { return (!G.e || v[1] === G.e) && (G.v === 'any' || G.v === 'all' || v[0] === G.v); }); }
  function state(x) {
    var o = owned(x.id), w = wanted(x), n = w.filter(function (v) { return o.by[v[0] + '|' + v[1]] > 0; }).length;
    if (G.v === 'all') return { own: n, need: w.length, full: n === w.length, part: n > 0 && n < w.length, q: o.total, o: o };
    // Any version, any edition: a copy saved without an edition still counts, as on the set page.
    var f = G.v === 'any' && !G.e ? o.total > 0 : n > 0, q = 0;
    if (G.v === 'any' && !G.e) q = o.total; else w.forEach(function (v) { q += o.by[v[0] + '|' + v[1]] || 0; });
    return { own: f ? 1 : 0, need: 1, full: f, part: false, q: q, o: o };
  }
  /* The version a tap saves. */
  function tapVersion(x) {
    var w = wanted(x).slice().sort(function (a, b) { return pi(a[0]) - pi(b[0]); });
    if (!G.e) { var first = w.filter(function (v) { return v[0] === w[0][0]; }); return first.filter(function (v) { return v[1] === G.add; })[0] || first[0]; }
    return w[0];
  }

  /* ---------- window ---------- */
  function open(sid) {
    if (!J() || !J().data() || !J().data().byId[sid]) return;
    if (!ov) {
      if (!document.querySelector('link[href^="/checklist.css"]')) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = CSS; document.head.appendChild(l); }
      ov = document.createElement('div'); ov.className = 'bd-ov'; ov.hidden = true; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Set completion');
      document.body.appendChild(ov);
      ov.addEventListener('click', onClick); ov.addEventListener('change', onChange);
      document.addEventListener('keydown', function (e) { if (e.key !== 'Escape' || !ov || ov.hidden) return; e.stopPropagation(); if (sheet) shut(); else close(); });
    }
    back = document.activeElement; ov.hidden = false; document.body.style.overflow = 'hidden'; dirty = false;
    ov.innerHTML = '<div class="bd"><p class="ck-empty">Loading the set…</p></div>';
    if (!pushed) { history.pushState({ binder: 1 }, '', location.href); pushed = true; }   // the phone's Back button closes the binder
    checklist().then(function (d) { cl = d; if (!ov.hidden) load(sid); }).catch(function () {
      ov.innerHTML = '<div class="bd"><p class="ck-empty">Couldn’t load the set list. <button type="button" class="pill" data-bd="retry" data-sid="' + esc(sid) + '">Try again</button> <button type="button" class="clear" data-bd="x">Close</button></p></div>';
    });
    if (window.jtrack) try { jtrack('binder-open', { set: sid, signed_in: J().signed() }); } catch (_) {}
  }
  function hide() { if (!ov || ov.hidden) return; ov.hidden = true; ov.innerHTML = ''; sheet = null; document.body.style.overflow = ''; if (dirty) J().repaint(); if (back && back.isConnected) back.focus(); }
  function close() { if (pushed) history.back(); else hide(); }
  /* home.js asks this first on every Back: true = the binder took it, so the page underneath stays where it was. */
  function popped() { if (!pushed) return false; pushed = false; hide(); return true; }

  function load(sid) {
    SID = sid; spots = cardsOf(sid);
    var p = prefs()[sid] || {}, n = +sid, vs = printings(), eds = editions();
    G = { v: p.v === 'all' || vs.indexOf(p.v) >= 0 ? p.v : 'any', e: eds.indexOf(p.e) >= 0 ? p.e : '', r: p.r || '', show: 'all',
      add: p.add || (n >= 13 && n <= 25 ? '1st Edition' : 'Unlimited') };
    if (G.r && !spots.some(function (x) { return x.c.src === G.r; })) G.r = '';
    paint(); ov.scrollTop = 0;
  }
  function printings() { var s = {}; spots.forEach(function (x) { x.vs.forEach(function (v) { s[v[0]] = 1; }); }); return Object.keys(s).sort(function (a, b) { return pi(a) - pi(b); }); }
  function editions() { var s = {}; spots.forEach(function (x) { x.vs.forEach(function (v) { if (v[1]) s[v[1]] = 1; }); }); return ['1st Edition', 'Unlimited'].filter(function (e) { return s[e]; }); }
  function sel(k, lab, opts, cur) {
    return '<label class="ck-f"><span>' + lab + '</span><select data-bs="' + k + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === cur ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
  }
  function setName(s) { return (s.kind === 'Main' ? 'Set ' + s.id : s.kind === 'Promo' ? 'Promos' : s.id) + ' · ' + s.name; }
  function inGoal() { return spots.filter(function (x) { return (!G.r || x.c.src === G.r) && wanted(x).length; }); }

  function paint() {
    var D = J().data(), eds = editions(), vs = printings(), rar = {};
    spots.forEach(function (x) { rar[x.c.src] = (rar[x.c.src] || 0) + 1; });
    var goals = [['any', 'One of every card']].concat(vs.length > 1 ? vs.map(function (p) { return [p, pn(p)]; }) : []).concat([['all', 'Master set (every version)']]);
    var rs = R_ORDER.filter(function (r) { return rar[r]; }).map(function (r) { return [r, R_NAME[r] + ' (' + rar[r] + ')']; });
    var ctl = sel('v', 'Collecting', goals, G.v) + (eds.length > 1 ? sel('e', 'Edition', [['', 'Any edition']].concat(eds.map(function (e) { return [e, e]; })), G.e) : '') +
      (rs.length > 1 ? sel('r', 'Rarity', [['', 'All rarities']].concat(rs), G.r) : '') +
      (!G.e && G.v !== 'all' && eds.length > 1 ? sel('add', 'Taps add', eds.map(function (e) { return [e, e]; }), G.add) : '');
    ov.innerHTML = '<div class="bd ck ck-cards"><div class="bd-top"><div class="bd-r"><select data-bs="set" aria-label="Set">' +
      D.sets.filter(function (s) { return cl.sets[s.id] && cl.sets[s.id].c.length; }).map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === SID ? ' selected' : '') + '>' + esc(setName(s)) + '</option>'; }).join('') +
      '</select><button type="button" class="bd-x" data-bd="x" aria-label="Close">×</button></div>' +
      '<div class="ck-head" aria-live="polite"><span class="ck-pct"></span><span class="ck-cnt"></span><span class="ck-sub"></span></div>' +
      '<div class="ck-bar" role="progressbar" aria-label="Set completion" aria-valuemin="0" aria-valuemax="100"><i></i></div></div>' +
      '<div class="ck-ctl">' + ctl + '<span class="ck-seg">' + [['all', 'All'], ['have', 'Have'], ['need', 'Need']].map(function (s) { return '<button type="button" data-show="' + s[0] + '" aria-pressed="' + (G.show === s[0]) + '">' + s[1] + '</button>'; }).join('') + '</span></div>' +
      (J().signed() ? '' : '<p class="ck-note">Saved on this device only. <button type="button" class="clear" data-auth="up" data-bd="auth">Sign up free</button> to keep it.</p>') +
      slabNote() + '<div class="ck-grid">' + inGoal().map(tile).join('') + '</div><p class="ck-empty" hidden></p></div><div class="bd-sh" hidden></div>';
    head(); filter();
  }
  function slabNote() {
    var n = J().slabs().filter(function (s) { return s.card_id.split(':')[0] === SID && !s.counted; }).length;
    return n ? '<p class="ck-note">' + (n === 1 ? '1 slab' : n + ' slabs') + ' from this set ' + (n === 1 ? 'isn’t' : 'aren’t') + ' counted here. Tap the card to count ' + (n === 1 ? 'it' : 'them') + '.</p>' : '';
  }
  function tile(x) {
    var s = state(x), c = x.c, sl = J().slabs().filter(function (z) { return z.card_id === x.id; }), src = c.th || c.img;
    return '<div class="ck-i' + (s.full ? ' own' : s.part ? ' part' : '') + '" data-id="' + esc(x.id) + '"><button type="button" class="ck-t" aria-pressed="' + s.full + '" aria-label="' + esc(c.n + ' ' + c.name + (G.v === 'all' ? ', ' + s.own + ' of ' + s.need + ' versions' : '')) + '">' +
      '<span class="ck-im">' + (src ? '<img src="' + esc(src) + '" alt="" width="150" height="210" loading="lazy" decoding="async">' : '<span class="ck-ph">No scan yet</span>') +
      '<span class="ck-ok" aria-hidden="true">' + (G.v === 'all' ? s.own + '/' + s.need : s.q > 1 ? '×' + s.q : '✓') + '</span>' +
      (sl.length ? '<span class="ck-sl">' + esc(sl[0].grader + ' ' + sl[0].grade) + (sl.length > 1 ? ' +' + (sl.length - 1) : '') + '</span>' : '') +
      '</span><span class="ck-n">' + esc(c.name) + '</span><span class="ck-s">' + esc(c.n) + (G.v === 'all' ? ' · ' + s.own + ' of ' + s.need : '') + '</span></button>' +
      '<button type="button" class="ck-more" data-bd="more" aria-label="Versions of ' + esc(c.n + ' ' + c.name) + '"><span aria-hidden="true">⋯</span></button></div>';
  }
  function head() {
    var own = 0, need = 0, cards = inGoal(), done = 0;
    cards.forEach(function (x) { var s = state(x); own += s.own; need += s.need; if (s.full) done++; });
    var p = need ? Math.floor(own * 1000 / need) / 10 : 0;   // rounded down: never 100% while one is missing
    ov.querySelector('.ck-pct').textContent = p + '%';
    ov.querySelector('.ck-cnt').textContent = own.toLocaleString('en-US') + ' of ' + need.toLocaleString('en-US') + (G.v === 'all' ? ' versions' : ' cards');
    ov.querySelector('.ck-sub').textContent = own === need && need ? 'Complete ✓' : G.v === 'all' ? done + ' of ' + cards.length + ' cards finished' : (need - own) + ' to go';
    ov.querySelector('.ck-bar i').style.width = p + '%'; ov.querySelector('.ck-bar').setAttribute('aria-valuenow', p);
  }
  function filter() {   // only when a choice changes, so a card doesn't vanish from "Need" as you tap it
    var n = 0, em = ov.querySelector('.ck-empty');
    [].forEach.call(ov.querySelectorAll('.ck-i'), function (t) { var full = t.classList.contains('own'), some = full || t.classList.contains('part'), ok = G.show === 'all' || (G.show === 'have' ? some : !full); t.hidden = !ok; if (ok) n++; });
    [].forEach.call(ov.querySelectorAll('[data-show]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.show === G.show)); });
    em.hidden = n > 0; em.textContent = G.show === 'need' ? 'Nothing left to find here. Complete ✓' : G.show === 'have' ? 'Nothing here yet. Switch to All and tap the cards you have.' : 'No cards in this set match.';
  }
  function repaintCard(x) { var t = [].filter.call(ov.querySelectorAll('.ck-i'), function (y) { return y.dataset.id === x.id; })[0]; if (t) { var f = t.contains(document.activeElement), d = document.createElement('div'); d.innerHTML = tile(x); var nw = d.firstChild; t.replaceWith(nw); if (f) nw.querySelector('.ck-t').focus({ preventScroll: true }); } head(); if (sheet === x) sheetPaint(); }

  function toast(msg, undo) {
    [].forEach.call(document.querySelectorAll('.ck-toast'), function (x) { x.remove(); });
    var t = document.createElement('div'); t.className = 'ck-toast'; t.setAttribute('role', 'status'); t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button type="button">Undo</button>' : '');
    if (undo) t.querySelector('button').onclick = function () { t.remove(); undo(); };
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 5000);
  }
  /* ---------- saving ---------- */
  var chain = Promise.resolve();
  function put(x, v, q, conds) {
    dirty = true;
    var p = J().setHave(x.c, v[0], v[1], q, conds);     // changes the screen's copy at once, then saves
    repaintCard(x);
    chain = chain.then(function () { return p; }).then(function (ok) { if (ok === false && !ov.hidden) { repaintCard(x); toast('Couldn’t save ' + x.c.n + '. Check your connection and try again.'); } });
  }
  function qty(x, v) { return J().rows(x.id).filter(function (r) { return r.p === v[0] && r.e === v[1]; }).reduce(function (n, r) { return n + r.q; }, 0); }
  function slabHeld(x, v) { return J().slabs().filter(function (s) { return s.card_id === x.id && s.counted && s.printing === v[0] && (s.edition || '') === v[1]; }).length; }
  function tap(x) {
    var s = state(x);
    if (G.v === 'all') return sheetOpen(x);
    if (!s.full) { var v = tapVersion(x); return put(x, v, qty(x, v) + 1); }
    var mine = J().rows(x.id).filter(function (r) { return r.q > 0 && (G.v === 'any' && !G.e || wanted(x).some(function (w) { return w[0] === r.p && w[1] === r.e; })); });
    if (mine.length !== 1 || mine[0].q !== 1 || slabHeld(x, [mine[0].p, mine[0].e])) return sheetOpen(x);
    var r = mine[0], cd = J().condsFor(x.id, r.p, r.e);
    put(x, [r.p, r.e], 0);
    toast('Removed ' + x.c.n + ' ' + x.c.name + ' (' + vlabel([r.p, r.e]) + ')', function () { put(x, [r.p, r.e], 1, cd); });
  }

  /* ---------- one card's versions ---------- */
  function sheetOpen(x) { sheet = x; sheetPaint(); ov.querySelector('.bd-sh').hidden = false; var b = ov.querySelector('.bd-shb button'); if (b) b.focus(); }
  function shut() { var id = sheet && sheet.id; sheet = null; var s = ov.querySelector('.bd-sh'); if (s) { s.hidden = true; s.innerHTML = ''; } [].forEach.call(ov.querySelectorAll('.ck-i'), function (t) { if (t.dataset.id === id) t.querySelector('.ck-t').focus({ preventScroll: true }); }); }
  function sheetRows(x) {
    var vs = x.vs.slice().sort(function (a, b) { return pi(a[0]) - pi(b[0]) || (a[1] < b[1] ? -1 : 1); });
    J().rows(x.id).forEach(function (r) { if (r.q > 0 && !vs.some(function (v) { return v[0] === r.p && v[1] === r.e; })) vs.push([r.p, r.e]); });   // saved under an old name or without an edition
    return vs;
  }
  function sheetPaint() {
    var x = sheet, w = wanted(x), box = ov.querySelector('.bd-sh'), c = x.c, foc = box.contains(document.activeElement) ? document.activeElement.getAttribute('data-k') : null;
    box.innerHTML = '<div class="bd-shb" role="dialog" aria-label="Versions"><h3>' + esc(c.name) + '</h3><p class="ck-note">' + esc(c.n) + ' · which versions do you have?</p>' +
      sheetRows(x).map(function (v, i) {
        var q = qty(x, v), h = slabHeld(x, v), dim = !w.some(function (y) { return y[0] === v[0] && y[1] === v[1]; });
        return '<div class="bd-v' + (dim ? ' dim' : '') + '"><span>' + esc(vlabel(v)) + (h ? '<br><small class="ck-s">' + h + ' from a slab</small>' : '') + '</span><button type="button" data-vq="-1" data-k="m' + i + '" data-i="' + i + '" aria-label="One less"' + (q <= h ? ' disabled style="opacity:.35"' : '') + '>−</button><b>' + q + '</b><button type="button" data-vq="1" data-k="p' + i + '" data-i="' + i + '" aria-label="One more">+</button></div>';
      }).join('') + '<div class="bd-shf"><a href="/card/' + encodeURIComponent((c.s + '-' + c.n).toLowerCase()) + '/" target="_blank" rel="noopener">Open card page</a><button type="button" class="pill" data-bd="shut">Done</button></div></div>';
    if (foc) { var b = box.querySelector('[data-k="' + foc + '"]'); if (b) b.focus(); }
  }

  function onClick(e) {
    if (e.target.classList.contains('bd-sh')) return shut();
    var b = e.target.closest('button'); if (!b) return;
    var a = b.dataset.bd;
    if (a === 'x') return close(); if (a === 'shut') return shut();
    if (a === 'auth') return close();   // the sign-up window itself opens from data-auth (home.js)
    if (a === 'retry') return open(b.dataset.sid);
    if (b.dataset.show) { G.show = b.dataset.show; return filter(); }
    if (b.dataset.vq && sheet) { var v = sheetRows(sheet)[+b.dataset.i], q = qty(sheet, v); return put(sheet, v, Math.max(slabHeld(sheet, v), Math.min(999, q + +b.dataset.vq))); }
    var t = b.closest('.ck-i'); if (!t) return;
    var x = spots.filter(function (y) { return y.id === t.dataset.id; })[0]; if (!x) return;
    if (a === 'more') sheetOpen(x); else tap(x);
  }
  function onChange(e) {
    var k = e.target.dataset.bs; if (!k) return;
    if (k === 'set') return load(e.target.value);
    G[k] = e.target.value; savePrefs(); paint();
    var s = ov.querySelector('[data-bs="' + k + '"]'); if (s) s.focus();
  }

  document.addEventListener('click', function (e) { var b = e.target.closest('[data-binder]'); if (b) { e.preventDefault(); open(b.dataset.binder); } });
  window.JoninBinder = { open: open, popped: popped };
  /* /?binder=<set id>#mine (link on set pages) opens the binder once the cards and your collection have loaded. */
  var want = new URLSearchParams(location.search).get('binder');
  if (want) { var tries = 0, wait = setInterval(function () {
    if (J() && J().data() && J().loaded()) { clearInterval(wait); history.replaceState(null, '', location.pathname + location.hash); open(want); }
    else if (++tries > 130) { clearInterval(wait); } }, 150); }
})();
