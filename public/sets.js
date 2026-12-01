/* /sets/ directory (Sets redesign, Dec 2026): search, filter, sort and grid/list view over the set library, plus your
   set collections (set-coll.js does the counting). Every set is a plain <a> in the HTML; this only shows, hides and
   reorders them. Filter state lives in the URL hash (#type=tp&sort=new), so a view can be shared and no new URL gets
   indexed. Year headings show only in release order, where they act as the timeline. */
(function () {
  var lib = document.getElementById('lib');
  if (!lib) return;
  var $ = function (id) { return document.getElementById(id); };
  var C = window.JoninColl;
  var items = [].slice.call(lib.children), tiles = items.filter(function (x) { return x.classList.contains('stl'); });
  var heads = items.filter(function (x) { return x.classList.contains('yh'); });
  var D = { q: '', type: '', y: '', foil: '', ed: '', sealed: '', coll: '', sort: 'rel', view: 'grid' };
  var S = Object.assign({}, D);
  var MINE = null;   // set id -> stats, once your collection has loaded
  var mode = C ? C.prefMode('base') : 'base';
  if (mode !== 'master') mode = 'base';
  var TYPE = { main: 'Main sets', tp: 'Tournament packs', tin: 'Collector tins', promo: 'Promos' };

  function num(t, k) { return +t.dataset[k] || 0; }
  function prog(t) { var m = MINE && MINE[t.dataset.id]; return m ? m[mode] : null; }
  var SORTS = {
    rel: function (a, b) { return num(a, 'o') - num(b, 'o'); },
    'new': function (a, b) { return (b.dataset.y || '0').localeCompare(a.dataset.y || '0') || num(b, 'o') - num(a, 'o'); },
    az: function (a, b) { return a.dataset.name.localeCompare(b.dataset.name); },
    za: function (a, b) { return b.dataset.name.localeCompare(a.dataset.name); },
    u: function (a, b) { return num(b, 'u') - num(a, 'u') || num(a, 'o') - num(b, 'o'); },
    p: function (a, b) { return num(b, 'p') - num(a, 'p') || num(a, 'o') - num(b, 'o'); },
    pct: function (a, b) { var x = prog(a), y = prog(b); return ((y && y.total ? y.own / y.total : -1) - (x && x.total ? x.own / x.total : -1)) || num(a, 'o') - num(b, 'o'); },
    miss: function (a, b) {   // fewest missing among sets you've started; untouched sets last
      var x = prog(a), y = prog(b), mx = x && x.own ? x.total - x.own : 1e9, my = y && y.own ? y.total - y.own : 1e9;
      return mx - my || num(a, 'o') - num(b, 'o');
    },
    own: function (a, b) { var x = prog(a), y = prog(b); return ((y ? y.own : 0) - (x ? x.own : 0)) || num(a, 'o') - num(b, 'o'); }
  };

  function readHash() {
    var h = new URLSearchParams(location.hash.slice(1));
    Object.keys(D).forEach(function (k) { if (k !== 'view' && h.has(k)) S[k] = h.get(k); });
    if (!SORTS[S.sort]) S.sort = 'rel';
  }
  function writeHash() {
    var h = new URLSearchParams();
    Object.keys(D).forEach(function (k) { if (k !== 'view' && S[k] !== D[k]) h.set(k, S[k]); });
    var s = h.toString();
    history.replaceState(null, '', s ? '#' + s : location.pathname + location.search);
  }
  function active() { return Object.keys(D).some(function (k) { return k !== 'sort' && k !== 'view' && S[k] !== D[k]; }); }

  function collOk(t) {
    if (!S.coll || !MINE) return true;
    var p = prog(t); if (!p || !p.total) return false;   // no card list: nothing to collect
    var done = p.own === p.total;
    return S.coll === 'started' ? p.own > 0 : S.coll === 'incomplete' ? p.own > 0 && !done : S.coll === 'complete' ? done : p.own === 0;
  }
  function apply(save) {
    var words = S.q.toLowerCase().trim().split(/\s+/).filter(Boolean), shown = 0, byY = {};
    tiles.forEach(function (t) {
      var d = t.dataset;
      var ok = words.every(function (w) { return d.q.indexOf(w) >= 0; }) && (!S.type || d.k === S.type) && (!S.y || d.y === S.y) &&
        (!S.foil || (' ' + d.foil + ' ').indexOf(' ' + S.foil + ' ') >= 0) && (!S.ed || (' ' + d.ed + ' ').indexOf(' ' + S.ed + ' ') >= 0) &&
        (!S.sealed || +d.sealed > 0) && collOk(t);
      t.hidden = !ok;
      if (ok) { shown++; byY[d.g] = 1; }
    });
    var rel = S.sort === 'rel';
    if (rel) items.forEach(function (x) { lib.appendChild(x); });
    else tiles.slice().sort(SORTS[S.sort]).forEach(function (t) { lib.appendChild(t); });
    heads.forEach(function (h) { h.hidden = !rel || !byY[h.dataset.g]; });
    lib.classList.toggle('flat', !rel);
    $('lcount').textContent = shown === tiles.length ? tiles.length + ' releases' : shown + ' of ' + tiles.length + ' releases';
    $('lnone').hidden = shown > 0;
    $('lreset').hidden = !active();
    chips();
    paint();
    if (save) writeHash();
  }
  function chips() {
    var out = [], lab = {
      q: function (v) { return '“' + v + '”'; }, type: function (v) { return TYPE[v] || v; }, y: function (v) { return v; },
      foil: function (v) { var o = $('lf').querySelector('option[value="' + v + '"]'); return o ? o.textContent : v; },
      ed: function (v) { return v === '1st' ? '1st Edition' : 'Unlimited'; }, sealed: function () { return 'Has sealed'; },
      coll: function (v) { var o = $('lc').querySelector('option[value="' + v + '"]'); return o ? o.textContent : v; }
    };
    Object.keys(lab).forEach(function (k) {
      if (S[k]) out.push('<button type="button" class="achip" data-unset="' + k + '" aria-label="Remove filter ' + C.esc(lab[k](S[k])) + '">' + C.esc(lab[k](S[k])) + ' ×</button>');
    });
    $('lchips').innerHTML = out.join('');
  }
  function paint() {
    if (document.activeElement !== $('lq')) $('lq').value = S.q;
    $('ly').value = S.y; $('lf').value = S.foil; $('le').value = S.ed; $('ls').checked = !!S.sealed; $('lo').value = S.sort; $('lc').value = S.coll;
    [].forEach.call(document.querySelectorAll('.segs [data-type]'), function (b) { var on = b.dataset.type === S.type; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  }
  function setView(v) {
    S.view = v; lib.classList.toggle('lv', v === 'list');
    [].forEach.call(document.querySelectorAll('[data-view]'), function (b) { b.setAttribute('aria-pressed', b.dataset.view === v); });
    try { localStorage.setItem('jonin_sets_view', v); } catch (_) {}
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-type]');
    if (t) {
      e.preventDefault();
      S.type = t.classList.contains('seg') && S.type === t.dataset.type ? '' : t.dataset.type; apply(true);
      if (!t.classList.contains('seg')) $('explore').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    var u = e.target.closest('[data-unset]'); if (u) { S[u.dataset.unset] = D[u.dataset.unset]; apply(true); return; }
    if (e.target.closest('#lreset,[data-reset]')) { var sv = S.sort; S = Object.assign({}, D, { sort: sv, view: S.view }); apply(true); return; }
    var v = e.target.closest('[data-view]'); if (v) { setView(v.dataset.view); return; }
    if (e.target.closest('#lfbtn')) { var o = $('lbar').classList.toggle('open'); $('lfbtn').setAttribute('aria-expanded', o); return; }
    var y = e.target.closest('[data-jy]');
    if (y && (S.sort !== 'rel' || S.y || S.q || S.type || S.coll)) {   // a year jump needs the year headings: show release order
      S.sort = 'rel'; S.q = ''; S.type = ''; S.coll = ''; apply(true);
    }
    var mm = e.target.closest('[data-mode]'); if (mm) { mode = mm.dataset.mode; C.setPrefMode(mode); renderMine(); apply(false); }
  });
  var tm;
  $('lq').addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(function () { S.q = $('lq').value; apply(true); }, 100); });
  [['ly', 'y'], ['lf', 'foil'], ['le', 'ed'], ['lo', 'sort'], ['lc', 'coll']].forEach(function (p) {
    $(p[0]).addEventListener('change', function () { S[p[1]] = $(p[0]).value; apply(true); });
  });
  $('ls').addEventListener('change', function () { S.sealed = $('ls').checked ? '1' : ''; apply(true); });
  window.addEventListener('hashchange', function () { if (/=/.test(location.hash)) { S = Object.assign({}, D, { view: S.view }); readHash(); apply(false); } });

  try { if (localStorage.getItem('jonin_sets_view') === 'list') setView('list'); } catch (_) {}
  if (/=/.test(location.hash)) readHash();
  apply(false);

  /* ---------- your set collections ---------- */
  var panel = $('mysets'), DATA = null;
  function bar(p) { return '<span class="pbar"><i style="width:' + Math.min(100, p) + '%"></i></span>'; }
  function tileMe() {
    tiles.forEach(function (t) {
      var box = t.querySelector('.stl-me'), p = prog(t);
      if (!box) return;
      if (!p || !p.total) { box.hidden = true; return; }
      var pc = C.pct(p), done = p.own === p.total, left = p.total - p.own, href = t.querySelector('a').getAttribute('href');
      box.hidden = false;
      box.className = 'stl-me' + (done ? ' done' : p.own ? '' : ' zero');
      box.innerHTML = '<span class="stl-mt"><span>' + (done ? '<b>Complete ✓</b>' : p.own ? '<b>' + C.fmt(p.own) + '</b> / ' + C.fmt(p.total) + ' · ' + pc + '%' : 'Not started') + '</span>' +
        '<small>' + (mode === 'master' ? 'master' : 'base') + '</small></span>' + bar(pc) +
        (p.own && !done ? '<a href="' + href + '#missing" class="stl-miss">' + C.fmt(left) + ' missing</a>' : '');
    });
  }
  function renderMine() {
    if (!DATA) return;
    var st = DATA.st, sets = DATA.cl.sets, T = { u: [0, 0], p: [0, 0] }, mainDone = 0, mainMDone = 0, mains = 0, started = 0, notStarted = 0, missStarted = 0, near = [];
    Object.keys(st).forEach(function (id) {
      var x = st[id], k = sets[id].k;
      if (!x.base.total) return;
      T.u[0] += x.base.own; T.u[1] += x.base.total; T.p[0] += x.master.own; T.p[1] += x.master.total;
      if (k === 'main') { mains++; if (x.base.own === x.base.total) mainDone++; if (x.master.own === x.master.total) mainMDone++; }
      if (x.base.own) { started++; missStarted += x.base.total - x.base.own; } else notStarted++;
      var m = x[mode];
      if (m.own && m.own < m.total) near.push({ id: id, m: m });
    });
    near.sort(function (a, b) { return b.m.own / b.m.total - a.m.own / a.m.total || (a.m.total - a.m.own) - (b.m.total - b.m.own); });
    var tile = function (id) { return lib.querySelector('.stl[data-id="' + id + '"]'); };
    var nearHtml = near.slice(0, 4).map(function (n) {
      var t = tile(n.id); if (!t) return '';
      var a = t.querySelector('a'), img = t.querySelector('.stl-img'), name = t.querySelector('.stl-name').textContent, num = t.querySelector('.stl-num').textContent;
      var pc = C.pct(n.m), href = a.getAttribute('href');
      return '<li><a class="nr-a" href="' + href + '#progress">' + (img ? '<img src="' + C.esc(img.getAttribute('src')) + '" alt="" loading="lazy">' : '<span class="nr-noimg"></span>') +
        '<span class="nr-t"><small>' + C.esc(num) + '</small><b>' + C.esc(name) + '</b><span>' + C.fmt(n.m.own) + ' of ' + C.fmt(n.m.total) + (mode === 'master' ? ' printings' : ' cards') + ' · ' + pc + '% · ' +
        C.fmt(n.m.total - n.m.own) + ' to go</span>' + bar(pc) + '</span></a>' +
        '<a class="nr-miss" href="' + href + '#missing">View missing</a></li>';
    }).join('');
    var who = DATA.who === 'member' ? 'From your Jonin collection.' : 'Saved on this device only. <a href="/#signup" data-jt="signup-click" data-jt-from="sets-mine">Sign up free</a> to keep it.';
    var stat = function (label, big, small, title) { return '<div' + (title ? ' title="' + C.esc(title) + '"' : '') + '><dt>' + label + '</dt><dd>' + big + '</dd><small>' + small + '</small></div>'; };
    panel.innerHTML =
      '<div class="ms-hd"><h2 id="mysets-h">Your Set Collections</h2><p class="mt0">' + who + '</p>' +
      '<div class="ms-mode" role="group" aria-label="Progress shown on set tiles">' +
      '<button type="button" data-mode="base" aria-pressed="' + (mode === 'base') + '">Base sets</button>' +
      '<button type="button" data-mode="master" aria-pressed="' + (mode === 'master') + '">Master sets</button></div></div>' +
      '<dl class="ms-st">' +
      stat('Unique cards owned', C.fmt(T.u[0]) + '<span> / ' + C.fmt(T.u[1]) + '</span>', C.pct({ own: T.u[0], total: T.u[1] }) + '% of the base catalog', 'One copy of each card, any printing or edition; extra copies count once') +
      stat('Printings owned', C.fmt(T.p[0]) + '<span> / ' + C.fmt(T.p[1]) + '</span>', C.pct({ own: T.p[0], total: T.p[1] }) + '% of the master catalog', 'Each printing and edition once') +
      stat('Main sets completed', mainDone + '<span> / ' + mains + '</span>', mainMDone + ' master set' + (mainMDone === 1 ? '' : 's') + ' complete') +
      stat('Sets started', started + '', notStarted + ' not started yet') +
      stat('Missing cards', C.fmt(missStarted), 'in the sets you’ve started', 'Base-set cards you don’t have yet, across every set you have at least one card from') +
      '</dl>' +
      (nearHtml ? '<h3 class="ms-h3">Closest to completion <small>' + (mode === 'master' ? 'master sets' : 'base sets') + '</small></h3><ol class="ms-near">' + nearHtml + '</ol>'
        : started ? '' : '<p class="mt0">Mark the cards you have and your progress on every set shows up here. <a href="/#mine">Open My collection</a></p>');
    tileMe();
  }
  function showMine(on) {
    document.documentElement.classList.toggle('has-coll', on);
    [].forEach.call(document.querySelectorAll('.mine-only'), function (x) { x.hidden = !on; });
    [].forEach.call(document.querySelectorAll('.mine-opt'), function (o) { o.hidden = !on; o.disabled = !on; });
  }
  if (!C || !(C.hasSession() || C.guestRows().length)) { showMine(false); return; }
  Promise.all([C.load({}), C.checklist()]).then(function (r) {
    var res = r[0], cl = r[1];
    if (!res.who) { showMine(false); return; }
    var ix = C.index(cl, res.rows), st = {};
    Object.keys(cl.sets).forEach(function (id) { st[id] = C.setStats(cl, ix, id, []); });
    DATA = { who: res.who, cl: cl, st: st };
    MINE = st;
    showMine(true);
    renderMine();
    if (/=/.test(location.hash)) readHash();
    apply(false);
  }).catch(function () { showMine(false); });
})();
