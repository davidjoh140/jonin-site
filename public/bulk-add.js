/* jonin.cards bulk add (David, Dec 5 2026): two ways to fill My collection fast.
   1. Add a whole set: the set's checklist, one row per card, one column per printing x edition. Tick boxes one by one,
      a whole row (every version of that card), a whole column, or use the quick buttons. Adds +1 copy (or the "copies
      each" number) of every ticked version.
   2. Import a list: paste text (one card per line, e.g. "Set 3 J-092 x2 1st diamond") or upload a CSV (columns like
      set, number, name, qty, printing, edition, condition; Jonin's own CSV export works too). Shows what matched and what
      didn't, then adds the matched cards.
   Saving goes through window.JoninBulk.add() in home.js, so it works signed in (Supabase) and as a guest (this device).

   PLACEHOLDERS to revisit with David:
   - Default version a card gets when nothing says otherwise: Normal printing (or the card's only printing), edition by
     the set rule (sets 13-25: 1st Edition, 26-28: Unlimited), every other set: Unlimited.
   - "Add a whole set" opens with each card's default version ticked (one of every card = the base set).
   - New copies are Near Mint unless the line or the condition picker says otherwise. */
(function () {
  'use strict';
  var API = function () { return window.JoninBulk; };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var P_ORDER = ['Normal', 'Starter (no foil)', 'Diamond foil', 'Wavy foil', 'Flat foil', 'Prism foil', 'Spiral foil', 'Super Rare foil', 'Full art', 'Black & Gold foil', 'Black & Gold', 'Alt Art /20', 'Promo'];
  var E_ORDER = ['1st Edition', 'Unlimited', ''];
  var CONDS = [['NM', 'Near Mint'], ['LP', 'Lightly Played'], ['MP', 'Moderately Played'], ['HP', 'Heavily Played'], ['DMG', 'Damaged']];
  var pIdx = function (p) { var i = P_ORDER.indexOf(p); return i < 0 ? 99 : i; };
  var short = function (p, e) { return p.replace(/ foil$/, '').replace('Starter (no foil)', 'Starter') + (e ? ' · ' + (e === '1st Edition' ? '1st' : 'Unl') : ''); };
  var printsOf = function (c) { return c.v && c.v.length ? c.v : ['Normal']; };
  var edsOf = function (c) { var e = (c.ed || []).filter(Boolean); return e.length ? e : ['']; };

  function defVer(c) {
    var ps = printsOf(c), eds = edsOf(c), n = +c.s;
    var p = ps.indexOf('Normal') >= 0 ? 'Normal' : ps.indexOf('Starter (no foil)') >= 0 ? 'Starter (no foil)' : ps.slice().sort(function (a, b) { return pIdx(a) - pIdx(b); })[0];
    var e = eds.length === 1 ? eds[0]
      : n >= 13 && n <= 25 && eds.indexOf('1st Edition') >= 0 ? '1st Edition'
      : eds.indexOf('Unlimited') >= 0 ? 'Unlimited' : eds[0];   // PLACEHOLDER: sets 1-12, tins, TPs default to Unlimited
    return [p, e];
  }
  function hasVer(c, p, e) { return API().combos(c).some(function (x) { return x[0] === p && x[1] === e; }); }

  /* ---------- window ---------- */
  var css = '.jb-ov[hidden]{display:none}.jb-ov{position:fixed;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;padding:16px;background:color-mix(in srgb,var(--deeper,#0C0A08) 82%,transparent);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}' +
    '.jb{position:relative;width:min(980px,100%);max-height:calc(100vh - 32px);display:flex;flex-direction:column;background:var(--deep,#110E0C);border:1px solid var(--edge2,#332C25);border-radius:18px;box-shadow:0 30px 80px -20px rgba(0,0,0,.8);color:var(--ink,#F7F1E3);font:14px Inter,sans-serif}' +
    '.jb-hd{display:flex;align-items:center;gap:10px;padding:16px 18px 10px;flex-wrap:wrap}.jb-hd h2{margin:0;font:800 22px "Baloo 2",sans-serif;flex:1}' +
    '.jb-x{background:none;border:0;color:var(--mute,#BDB2A2);font-size:24px;cursor:pointer;line-height:1;padding:4px 8px}' +
    '.jb-tabs{display:flex;gap:6px;padding:0 18px 10px}.jb-tabs button[aria-pressed=true]{background:var(--red,#C9474B);border-color:var(--red,#C9474B);color:#fff}' +
    '.jb-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:0 18px 10px}.jb-bar label{display:flex;gap:6px;align-items:center;color:var(--mute,#BDB2A2);font-size:13px}' +
    '.jb select,.jb input[type=number],.jb textarea{background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B);border-radius:10px;color:var(--ink,#F7F1E3);font:14px Inter,sans-serif;padding:7px 10px}' +
    '.jb input[type=number]{width:64px}.jb textarea{width:100%;min-height:180px;resize:vertical;box-sizing:border-box}' +
    '#jb-in{display:flex;flex-direction:column;flex:1;min-height:0}.jb-body{overflow:auto;padding:0 18px;flex:1 1 auto;min-height:120px}' +
    '.jb-t{border-collapse:separate;border-spacing:0;font-size:13px;width:100%}.jb-t th,.jb-t td{padding:5px 8px;border-bottom:1px solid var(--line2,#29231E);text-align:center;white-space:nowrap}' +
    '.jb-t thead th{position:sticky;top:0;background:var(--deep,#110E0C);z-index:2;font-weight:600;color:var(--mute,#BDB2A2);vertical-align:bottom}' +
    '.jb-t thead th label{display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer}' +
    '.jb-t td.nm,.jb-t th.nm{text-align:left;white-space:normal;min-width:150px}.jb-t td.no{color:var(--mute,#BDB2A2);text-align:left}' +
    '.jb-t tr.on td{background:color-mix(in srgb,var(--acc,#E0603F) 7%,transparent)}.jb-t td.na{color:var(--line,#2E2822)}' +
    '.jb input[type=checkbox]{width:18px;height:18px;accent-color:var(--acc,#E0603F);cursor:pointer;margin:0}' +
    '.jb-ft{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 18px 16px;border-top:1px solid var(--line2,#29231E)}.jb-ft .jb-s{flex:1;color:var(--mute,#BDB2A2);font-size:13px}' +
    '.jb-go{min-height:42px;padding:0 18px;border-radius:10px;background:var(--red,#C9474B);border:0;color:#fff;font-weight:600;font-size:15px;cursor:pointer}.jb-go:disabled{opacity:.45;cursor:not-allowed}' +
    '.jb-note{color:var(--mute,#BDB2A2);font-size:12px}.jb-bad{color:#ff8b8b}.jb-ok{color:#8be38b}' +
    '.jb-miss{margin:10px 0;padding:10px 12px;border:1px solid var(--buyline,#5E2627);background:var(--buybg,#2B1512);border-radius:10px;font-size:13px}.jb-miss li{margin:2px 0}' +
    '.jb-help{color:var(--mute,#BDB2A2);font-size:13px;margin:0 0 8px}.jb-help code{background:var(--panel,#1E1A16);padding:1px 5px;border-radius:5px}';
  var ov = null, st = { tab: 'set', set: '', ticks: new Set(), imp: null };

  function open(tab, set) {
    var J = API(); if (!J || !J.data()) return;
    if (!document.getElementById('jb-css')) { var s = document.createElement('style'); s.id = 'jb-css'; s.textContent = css; document.head.appendChild(s); }
    if (!ov) {
      ov = document.createElement('div'); ov.className = 'jb-ov'; ov.hidden = true;
      ov.innerHTML = '<div class="jb" role="dialog" aria-modal="true" aria-labelledby="jb-h"><div class="jb-hd"><h2 id="jb-h">Add cards fast</h2><button class="jb-x" type="button" data-jbx aria-label="Close">×</button></div>' +
        '<div class="jb-tabs"><button type="button" class="pill" data-jbtab="set">Add a whole set</button><button type="button" class="pill" data-jbtab="import">Import a list</button></div><div id="jb-in"></div></div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', onClick); ov.addEventListener('change', onChange); ov.addEventListener('input', onInput);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ov && !ov.hidden) close(); });
    }
    st.tab = tab || st.tab;
    if (set && J.data().byId[set]) { st.set = set; st.ticks = null; }
    ov.hidden = false; document.body.style.overflow = 'hidden'; paint();
  }
  function close() { if (ov) ov.hidden = true; document.body.style.overflow = ''; }
  function paint() {
    [].forEach.call(ov.querySelectorAll('[data-jbtab]'), function (b) { b.setAttribute('aria-pressed', b.dataset.jbtab === st.tab); });
    var box = ov.querySelector('#jb-in');
    if (st.tab === 'set') paintSet(box); else paintImport(box);
  }
  function who() { return API().signed() ? 'your collection' : 'this device (sign up to keep it)'; }
  function condSel(name) { return '<select data-jb="' + name + '" aria-label="Condition">' + CONDS.map(function (c) { return '<option value="' + c[0] + '">' + c[1] + '</option>'; }).join('') + '</select>'; }

  /* ---------- 1. whole set ---------- */
  var setCards = function () { var D = API().data(); return D.cards.filter(function (c) { return c.s === st.set; }); };
  var key = function (c, p, e) { return c.n + '|' + p + '|' + e; };
  function columns(cards) {
    var seen = {}, cols = [];
    cards.forEach(function (c) { API().combos(c).forEach(function (x) { var k = x[0] + '|' + x[1]; if (!seen[k]) { seen[k] = 1; cols.push(x); } }); });
    return cols.sort(function (a, b) { return E_ORDER.indexOf(a[1]) - E_ORDER.indexOf(b[1]) || pIdx(a[0]) - pIdx(b[0]); });
  }
  function tickBase() { st.ticks = new Set(); setCards().forEach(function (c) { var d = defVer(c); st.ticks.add(key(c, d[0], d[1])); }); }
  function paintSet(box) {
    var D = API().data();
    if (!st.set) st.set = (D.sets[0] || {}).id || '';
    if (!st.ticks) tickBase();
    var cards = setCards(), cols = columns(cards);
    var opts = D.sets.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === st.set ? ' selected' : '') + '>' + esc((s.kind === 'Main' ? 'Set ' + s.id : s.kind === 'Promo' ? 'Promos' : s.id) + ' · ' + s.name) + '</option>'; }).join('');
    var head = '<tr><th><label title="Tick or clear everything"><input type="checkbox" data-jball></label></th><th class="no">No.</th><th class="nm">Card</th>' +
      cols.map(function (x, i) { return '<th><label title="Tick or clear this version for every card">' + esc(short(x[0], x[1])) + '<input type="checkbox" data-jbcol="' + i + '"></label></th>'; }).join('') + '</tr>';
    var body = cards.map(function (c, r) {
      var mine = {}; API().combos(c).forEach(function (x) { mine[x[0] + '|' + x[1]] = 1; });
      return '<tr data-r="' + r + '"><td><input type="checkbox" data-jbrow="' + r + '" aria-label="All versions of ' + esc(c.name) + '" title="Every version of this card"></td><td class="no">' + esc(c.n) + '</td><td class="nm">' + esc(c.name) + '</td>' +
        cols.map(function (x, i) { return mine[x[0] + '|' + x[1]] ? '<td><input type="checkbox" data-jbc="' + r + ',' + i + '"' + (st.ticks.has(key(c, x[0], x[1])) ? ' checked' : '') + ' aria-label="' + esc(c.n + ' ' + short(x[0], x[1])) + '"></td>' : '<td class="na">·</td>'; }).join('') + '</tr>';
    }).join('');
    box.innerHTML = '<div class="jb-bar"><select data-jb="set" aria-label="Set">' + opts + '</select>' +
      '<button type="button" class="pill" data-jbq="base" title="One copy of every card, default version">Base set</button>' +
      '<button type="button" class="pill" data-jbq="all" title="Every printing and edition">Master set</button>' +
      '<button type="button" class="pill" data-jbq="none">Clear</button>' +
      '<label>Copies each <input type="number" min="1" max="99" value="1" data-jb="qty"></label><label>Condition ' + condSel('cond') + '</label></div>' +
      '<p class="jb-help" style="padding:0 18px">Tick what you have. The box at the start of a row ticks every version of that card; the box under a column ticks that version for every card.</p>' +
      '<div class="jb-body"><table class="jb-t"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="jb-ft"><span class="jb-s" id="jb-sum"></span><button type="button" class="jb-go" data-jbgo="set">Add</button></div>';
    box._cards = cards; box._cols = cols;
    syncSet();
  }
  function syncSet() {
    var box = ov.querySelector('#jb-in'), cards = box._cards, cols = box._cols;
    var cells = ov.querySelectorAll('[data-jbc]'), byRow = {}, byCol = {}, n = 0, cardsN = 0;
    [].forEach.call(cells, function (cb) {
      var rc = cb.dataset.jbc.split(','), r = rc[0], i = rc[1];
      (byRow[r] = byRow[r] || []).push(cb.checked); (byCol[i] = byCol[i] || []).push(cb.checked); if (cb.checked) n++;
    });
    var tri = function (el, a) { var on = a.filter(Boolean).length; el.checked = !!a.length && on === a.length; el.indeterminate = on > 0 && on < a.length; };
    [].forEach.call(ov.querySelectorAll('[data-jbrow]'), function (el) { var a = byRow[el.dataset.jbrow] || []; tri(el, a); if (a.some(Boolean)) cardsN++; el.closest('tr').classList.toggle('on', a.some(Boolean)); });
    [].forEach.call(ov.querySelectorAll('[data-jbcol]'), function (el) { tri(el, byCol[el.dataset.jbcol] || []); });
    tri(ov.querySelector('[data-jball]'), [].map.call(cells, function (c) { return c.checked; }));
    var q = Math.max(1, +(ov.querySelector('[data-jb=qty]') || {}).value || 1);
    ov.querySelector('#jb-sum').textContent = n ? cardsN + ' of ' + cards.length + ' cards · ' + n + ' version' + (n === 1 ? '' : 's') + ' ticked · adds ' + (n * q) + ' cop' + (n * q === 1 ? 'y' : 'ies') + ' to ' + who() : 'Nothing ticked yet.';
    var go = ov.querySelector('[data-jbgo]'); go.disabled = !n; go.textContent = n ? 'Add ' + (n * q) + ' to Haves' : 'Add';
    void cols;
  }

  /* ---------- 2. import ---------- */
  function paintImport(box) {
    var imp = st.imp;
    box.innerHTML = '<div class="jb-body" style="padding-top:2px">' +
      '<p class="jb-help">Paste one card per line, or upload a CSV / spreadsheet export. A line needs the card number (set helps when a number is in more than one set). Copies, edition, foil and condition are optional:<br>' +
      '<code>Set 3 J-092 x2 1st diamond</code> <code>N-1456 unl LP</code> <code>2 PR018B</code> <code>Set 20, N-US-005, wavy</code></p>' +
      '<textarea data-jb="txt" placeholder="Set 3 J-092 x2 1st diamond&#10;N-1456 unlimited&#10;..." spellcheck="false">' + esc(st.txt || '') + '</textarea>' +
      '<div class="jb-bar" style="padding:10px 0"><label class="pill" style="cursor:pointer">Upload CSV<input type="file" accept=".csv,.txt,text/csv,text/plain" data-jb="file" hidden></label>' +
      '<button type="button" class="pill" data-jbcheck>Check list</button><label>Condition if not given ' + condSel('icond') + '</label></div>' +
      (imp ? impResult(imp) : '') + '</div>' +
      '<div class="jb-ft"><span class="jb-s" id="jb-sum">' + (imp ? '' : 'Paste or upload, then Check list.') + '</span><button type="button" class="jb-go" data-jbgo="import"' + (imp && imp.ok.length ? '' : ' disabled') + '>Add</button></div>';
    var c = ov.querySelector('[data-jb=icond]'); if (c && st.icond) c.value = st.icond;
    if (imp) syncImport();
  }
  function impResult(imp) {
    var miss = imp.bad.length ? '<div class="jb-miss"><b>' + imp.bad.length + ' line' + (imp.bad.length === 1 ? '' : 's') + ' didn’t match</b> (not added):<ul>' +
      imp.bad.slice(0, 60).map(function (b) { return '<li><code>' + esc(b.line.slice(0, 90)) + '</code> <span class="jb-note">' + esc(b.why) + '</span></li>'; }).join('') +
      (imp.bad.length > 60 ? '<li>…and ' + (imp.bad.length - 60) + ' more</li>' : '') + '</ul></div>' : '';
    var rows = imp.ok.map(function (o, i) {
      return '<tr class="on"><td><input type="checkbox" data-jbi="' + i + '" checked></td><td class="no">' + esc(o.c.n) + '</td><td class="nm">' + esc(o.c.name) + ' <span class="jb-note">' + esc(o.setName) + '</span></td><td>' + esc(short(o.p, o.e)) + '</td><td>' + o.q + '</td><td>' + esc(o.cond || '') + '</td><td class="nm jb-note">' + esc(o.note || '') + '</td></tr>';
    }).join('');
    return miss + (imp.ok.length ? '<table class="jb-t"><thead><tr><th><input type="checkbox" data-jbiall checked aria-label="All"></th><th class="no">No.</th><th class="nm">Card</th><th>Version</th><th>Qty</th><th>Cond.</th><th class="nm"></th></tr></thead><tbody>' + rows + '</tbody></table>' : '');
  }
  function syncImport() {
    var imp = st.imp, n = 0, cp = 0;
    [].forEach.call(ov.querySelectorAll('[data-jbi]'), function (cb) { var o = imp.ok[+cb.dataset.jbi]; cb.closest('tr').classList.toggle('on', cb.checked); if (cb.checked) { n++; cp += o.q; } });
    var all = ov.querySelector('[data-jbiall]'); if (all) { all.checked = n === imp.ok.length; all.indeterminate = n > 0 && n < imp.ok.length; }
    ov.querySelector('#jb-sum').innerHTML = '<span class="jb-ok">' + imp.ok.length + ' matched</span>' + (imp.bad.length ? ' · <span class="jb-bad">' + imp.bad.length + ' didn’t match</span>' : '') + (n ? ' · adds ' + cp + ' cop' + (cp === 1 ? 'y' : 'ies') + ' to ' + esc(who()) : '');
    var go = ov.querySelector('[data-jbgo]'); go.disabled = !n; go.textContent = n ? 'Add ' + cp + ' to Haves' : 'Add';
  }

  /* ---------- parsing ---------- */
  var numKey = function (x) { return String(x).toUpperCase().replace(/[#\s-]/g, '').replace(/(^|[A-Z])0+(?=\d)/g, '$1'); };
  var nameKey = function (x) { return String(x).toLowerCase().replace(/\s*[\[(].*?[\])]\s*/g, ' ').replace(/[^a-z0-9]+/g, ''); };
  var IX = null;
  function index() {
    if (IX) return IX;
    var D = API().data(); IX = { num: {}, name: {}, setByWord: {} };
    D.cards.forEach(function (c) { (IX.num[numKey(c.n)] = IX.num[numKey(c.n)] || []).push(c); (IX.name[nameKey(c.name)] = IX.name[nameKey(c.name)] || []).push(c); });
    D.sets.forEach(function (s) { IX.setByWord[nameKey(s.name)] = s.id; if (s.code) IX.setByWord[s.code.toLowerCase()] = s.id; IX.setByWord[String(s.id).toLowerCase()] = s.id; });
    return IX;
  }
  function setFrom(v) {
    var x = String(v || '').trim(); if (!x) return '';
    var D = API().data(), ix = index(), m;
    if (D.byId[x]) return x;
    if (D.byId[x.toUpperCase()]) return x.toUpperCase();
    if ((m = x.match(/^(?:set|series|s)\s*#?\s*(\d{1,2})$/i)) && D.byId[+m[1] + '']) return +m[1] + '';
    if (/^(promos?|pr)$/i.test(x)) return 'P';
    return ix.setByWord[nameKey(x)] || ix.setByWord[x.toLowerCase()] || '';
  }
  var FOILW = [[/black\s*(?:&|and)\s*gold|\bb\s*&\s*g\b/, ['Black & Gold foil', 'Black & Gold']], [/alt(?:ernate)?\s*art/, ['Alt Art /20']], [/full\s*art/, ['Full art']],
    [/super\s*rare\s*foil|\bsr\s*foil/, ['Super Rare foil']], [/diamond/, ['Diamond foil']], [/wavy/, ['Wavy foil']], [/prism/, ['Prism foil']], [/spiral/, ['Spiral foil']],
    [/\bflat\b|full\s*foil/, ['Flat foil']], [/starter/, ['Starter (no foil)']], [/non[\s-]?foil|\bnormal\b|\bregular\b/, ['Normal', 'Starter (no foil)']], [/\bpromo\b/, ['Promo']], [/\bfoil\b/, ['*foil']]];
  function pickPrinting(c, txt) {
    var t = String(txt || '').toLowerCase(); if (!t) return null;
    for (var i = 0; i < FOILW.length; i++) if (FOILW[i][0].test(t)) {
      var ps = printsOf(c), want = FOILW[i][1];
      if (want[0] === '*foil') { var f = ps.filter(function (p) { return /foil|art/i.test(p) && !/no foil/i.test(p); }); return f.length === 1 ? f[0] : { amb: f }; }
      for (var j = 0; j < want.length; j++) if (ps.indexOf(want[j]) >= 0) return want[j];
      return { none: want[0] };
    }
    if (printsOf(c).indexOf(txt) >= 0) return txt;
    return null;
  }
  function pickEdition(txt, field) { var t = String(txt || '').toLowerCase(); return (field ? /\b1st\b|first/ : /\b1st\b|first\s*ed/).test(t) ? '1st Edition' : /\bunl|unlimited/.test(t) ? 'Unlimited' : null; }
  function pickCond(txt) {
    var t = String(txt || '').toLowerCase();
    if (/\bdmg\b|damaged/.test(t)) return 'DMG'; if (/\bhp\b|heavily/.test(t)) return 'HP'; if (/\bmp\b|moderately/.test(t)) return 'MP';
    if (/\blp\b|lightly/.test(t)) return 'LP'; if (/\bnm\b|near\s*mint|mint/.test(t)) return 'NM'; return null;
  }
  /* -> {c, p, e, q, cond, note} or {why} */
  function resolve(f, line, defCond) {
    var ix = index(), D = API().data(), set = f.set, cands = null;
    if (f.num) cands = ix.num[numKey(f.num)] || null;
    if (!cands && f.name) cands = ix.name[nameKey(f.name)] || null;
    if (!cands) return { why: f.num ? 'No card numbered ' + f.num : 'No card number found' };
    if (set) { var inSet = cands.filter(function (c) { return c.s === set; }); if (inSet.length) cands = inSet; else if (f.num) return { why: f.num + ' isn’t in ' + (D.byId[set] ? D.byId[set].name : 'set ' + set) }; }
    if (cands.length > 1 && !set && f.setGuess) { var g = cands.filter(function (c) { return c.s === f.setGuess; }); if (g.length) cands = g; }
    if (cands.length > 1) {
      var main = cands.filter(function (c) { return (D.byId[c.s] || {}).kind === 'Main'; });
      if (main.length === 1 && !f.name) cands = main;
      else if (f.name && f.num) { var nm = cands.filter(function (c) { return nameKey(c.name) === nameKey(f.name); }); if (nm.length === 1) cands = nm; }
    }
    if (cands.length > 1) return { why: (f.num || f.name) + ' is in ' + cands.length + ' sets (' + cands.map(function (c) { return c.s; }).slice(0, 5).join(', ') + '): add the set' };
    var c = cands[0], d = defVer(c), note = [], p = d[0], e = d[1];
    var pp = pickPrinting(c, f.printing);
    if (typeof pp === 'string') p = pp;
    else if (pp && pp.amb) note.push('which foil? used ' + short(p, ''));
    else if (pp && pp.none) note.push(c.n + ' has no ' + short(pp.none, '') + ', used ' + short(p, ''));
    var pe = pickEdition(f.edition, f.field);
    if (pe) { if (edsOf(c).indexOf(pe) >= 0) e = pe; else note.push('no ' + pe + ', used ' + (e || 'no edition')); }
    if (!hasVer(c, p, e)) { var fb = API().combos(c).find(function (x) { return x[0] === p; }) || API().combos(c)[0]; p = fb[0]; e = fb[1]; }
    var q = Math.max(1, Math.min(999, parseInt(f.qty, 10) || 1));
        return { c: c, p: p, e: e, q: q, cond: pickCond(f.cond) || defCond, note: note.join('; '), setName: (D.byId[c.s] || {}).name || c.s };
  }
  function csvSplit(text) {
    var out = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
      if (ch === '"') q = true; else if (ch === ',' || ch === '\t' || ch === ';') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    row.push(cell); out.push(row);
    return out.filter(function (r) { return r.some(function (x) { return x.trim(); }); });
  }
  var HEAD = { set: /^(set|set ?id|series|set ?no\.?|set ?#)$/, setname: /^(set ?name|expansion)$/, num: /^(number|no\.?|#|card ?(no\.?|number|#)|num)$/, name: /^(name|card ?name|card)$/,
    qty: /^(qty|quantity|count|copies|amount|have)$/, printing: /^(printing|foil|version|finish|variant)$/, edition: /^(edition|ed\.?)$/, cond: /^(condition|cond\.?)$/, kind: /^(type|kind)$/ };
  function parseLine(raw) {
    var s = ' ' + raw.replace(/[,;|\t]+/g, ' ') + ' ', f = { printing: s, edition: s, cond: s }, m;
    if ((m = s.match(/\sx\s?(\d{1,3})\s|\s(\d{1,3})\s?x\s|\sqty:?\s?(\d{1,3})\s/i))) { f.qty = m[1] || m[2] || m[3]; s = s.replace(m[0], ' '); }
    if ((m = s.match(/\s(?:set|series)\s*#?\s*(\d{1,2})\s/i)) || (m = s.match(/\s(TP\s?[1-4]|T[1-8])\s/i))) { f.set = setFrom(m[1].replace(/\s/g, '')); s = s.replace(m[0], ' '); }
    var toks = s.trim().split(/\s+/), ix = index();
    for (var i = 0; i < toks.length && !f.num; i++) {
      var tries = [toks[i], toks[i] + (toks[i + 1] || ''), toks[i] + (toks[i + 1] || '') + (toks[i + 2] || '')];
      for (var j = tries.length - 1; j >= 0; j--) { var t = tries[j].replace(/[^\w-]/g, ''); if (/[a-z]/i.test(t) && /\d/.test(t) && ix.num[numKey(t)]) { f.num = t; toks.splice(i, j + 1); break; } }
    }
    if (!f.qty && toks.length && /^\d{1,3}$/.test(toks[0]) && f.num) f.qty = toks.shift();
    if (!f.set) { var sw = toks.join(' '); Object.keys(ix.setByWord).forEach(function (k) { if (k.length > 3 && nameKey(sw).indexOf(k) >= 0) f.setGuess = ix.setByWord[k]; }); }
    if (!f.num) f.name = toks.filter(function (t) { return !/^(1st|unl|unlimited|first|edition|ed|nm|lp|mp|hp|dmg|foil|diamond|wavy|prism|spiral|flat|normal)$/i.test(t); }).join(' ');
    return f;
  }
  function parse(text, defCond) {
    var ok = [], bad = [], rows = csvSplit(text), head = null;
    if (rows.length > 1) {
      var h = rows[0].map(function (x) { return x.trim().toLowerCase(); }), map = {};
      h.forEach(function (x, i) { Object.keys(HEAD).forEach(function (k) { if (map[k] == null && HEAD[k].test(x)) map[k] = i; }); });
      if (map.num != null || map.name != null) { head = map; rows = rows.slice(1); }
    }
    if (head) {
      rows.forEach(function (r) {
        var g = function (k) { return head[k] == null ? '' : (r[head[k]] || '').trim(); }, line = r.join(', ');
        if (head.kind != null && g('kind') && !/^have/i.test(g('kind'))) return;   // Jonin export: only Haves rows
        var f = { set: setFrom(g('set')) || setFrom(g('setname')), num: g('num'), name: g('name'), qty: g('qty'), printing: g('printing'), edition: g('edition'), cond: g('cond'), field: true };
        if (!f.num && !f.name) return;
        var o = resolve(f, line, defCond); if (o.c) ok.push(o); else bad.push({ line: line, why: o.why });
      });
    } else {
      text.split(/\r?\n/).forEach(function (line) {
        if (!line.trim() || /^\s*(#|\/\/)/.test(line)) return;
        var o = resolve(parseLine(line), line, defCond); if (o.c) ok.push(o); else bad.push({ line: line.trim(), why: o.why });
      });
    }
    var merged = new Map();   // same card, version and condition on several lines: one row, copies added up
    ok.forEach(function (o) { var k = o.c.s + ':' + o.c.n + '|' + o.p + '|' + o.e + '|' + o.cond, x = merged.get(k); if (x) { x.q += o.q; if (o.note && !x.note) x.note = o.note; } else merged.set(k, o); });
    return { ok: Array.from(merged.values()), bad: bad };
  }

  /* ---------- events ---------- */
  function onClick(e) {
    var t = e.target;
    if (t === ov || t.closest('[data-jbx]')) return close();
    var b;
    if ((b = t.closest('[data-jbtab]'))) { st.tab = b.dataset.jbtab; return paint(); }
    if ((b = t.closest('[data-jbq]'))) {
      var cards = ov.querySelector('#jb-in')._cards, how = b.dataset.jbq;
      if (how === 'base') tickBase(); else { st.ticks = new Set(); if (how === 'all') cards.forEach(function (c) { API().combos(c).forEach(function (x) { st.ticks.add(key(c, x[0], x[1])); }); }); }
      return paintSet(ov.querySelector('#jb-in'));
    }
    if (t.closest('[data-jbcheck]')) {
      var ta = ov.querySelector('[data-jb=txt]'); st.txt = ta.value; st.icond = ov.querySelector('[data-jb=icond]').value;
      st.imp = st.txt.trim() ? parse(st.txt, st.icond) : null; return paint();
    }
    if ((b = t.closest('[data-jbgo]'))) return go(b);
  }
  function onChange(e) {
    var t = e.target, box = ov.querySelector('#jb-in');
    if (t.matches('[data-jb=set]')) { st.set = t.value; st.ticks = null; return paintSet(box); }
    if (t.matches('[data-jbc]')) { var rc = t.dataset.jbc.split(','), c = box._cards[rc[0]], x = box._cols[rc[1]]; st.ticks[t.checked ? 'add' : 'delete'](key(c, x[0], x[1])); return syncSet(); }
    if (t.matches('[data-jbrow],[data-jbcol],[data-jball]')) {
      var row = t.dataset.jbrow, col = t.dataset.jbcol;
      [].forEach.call(ov.querySelectorAll('[data-jbc]'), function (cb) {
        var a = cb.dataset.jbc.split(','); if ((row != null && a[0] !== row) || (col != null && a[1] !== col)) return;
        cb.checked = t.checked; var rc = cb.dataset.jbc.split(','), c = box._cards[rc[0]], x = box._cols[rc[1]]; st.ticks[t.checked ? 'add' : 'delete'](key(c, x[0], x[1])); });
      return syncSet();
    }
    if (t.matches('[data-jb=file]') && t.files && t.files[0]) {
      var file = t.files[0];
      if (file.size > 2e6) { ov.querySelector('#jb-sum').textContent = 'That file is over 2 MB. Save it as CSV and try again.'; return; }
      if (!/\.(csv|txt|tsv)$/i.test(file.name) && !/text/.test(file.type)) { ov.querySelector('#jb-sum').textContent = 'Save the spreadsheet as CSV (File → Download → CSV), then upload that.'; return; }
      file.text().then(function (txt) { st.txt = txt; st.icond = ov.querySelector('[data-jb=icond]').value; st.imp = parse(txt, st.icond); paint(); });
      return;
    }
    if (t.matches('[data-jbi]')) return syncImport();
    if (t.matches('[data-jbiall]')) { [].forEach.call(ov.querySelectorAll('[data-jbi]'), function (cb) { cb.checked = t.checked; }); return syncImport(); }
  }
  function onInput(e) { if (e.target.matches('[data-jb=qty]')) syncSet(); if (e.target.matches('[data-jb=txt]')) st.txt = e.target.value; }
  function go(b) {
    var items = [], box = ov.querySelector('#jb-in');
    if (b.dataset.jbgo === 'set') {
      var q = Math.max(1, Math.min(99, +ov.querySelector('[data-jb=qty]').value || 1)), cond = ov.querySelector('[data-jb=cond]').value;
      [].forEach.call(ov.querySelectorAll('[data-jbc]:checked'), function (cb) { var rc = cb.dataset.jbc.split(','), x = box._cols[rc[1]]; items.push({ c: box._cards[rc[0]], p: x[0], e: x[1], q: q, cond: cond }); });
    } else {
      [].forEach.call(ov.querySelectorAll('[data-jbi]:checked'), function (cb) { var o = st.imp.ok[+cb.dataset.jbi]; items.push({ c: o.c, p: o.p, e: o.e, q: o.q, cond: o.cond }); });
    }
    if (!items.length) return;
    b.disabled = true; b.textContent = 'Adding…';
    API().add(items).then(function (r) {
      if (!r.ok) { b.disabled = false; b.textContent = 'Try again'; ov.querySelector('#jb-sum').innerHTML = '<span class="jb-bad">Some cards couldn’t be saved. Check your connection and try again.</span>'; return; }
      if (b.dataset.jbgo === 'import') { st.imp = null; st.txt = ''; }
      close(); toast('Added ' + r.n + ' cop' + (r.n === 1 ? 'y' : 'ies') + ' to your Haves.');
      if (location.hash !== '#mine') location.hash = 'mine';
    }).catch(function () { b.disabled = false; b.textContent = 'Try again'; });
  }
  function toast(msg) { var t = document.createElement('div'); t.className = 'gtoast'; t.setAttribute('role', 'status'); t.innerHTML = '<span>' + esc(msg) + '</span><button class="x" aria-label="Dismiss">×</button>'; t.querySelector('.x').onclick = function () { t.remove(); }; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 6000); }

  document.addEventListener('click', function (e) { var b = e.target.closest('[data-bulk]'); if (b) { e.preventDefault(); open(b.dataset.bulk); } });
  /* /?addset=<set id>#mine (link on set pages) opens the set checklist once the card list has loaded. */
  var want = new URLSearchParams(location.search).get('addset');
  if (want) {
    var tries = 0, wait = setInterval(function () {
      var J = API();
      if (J && J.data()) { clearInterval(wait); history.replaceState(null, '', location.pathname + location.hash); open('set', setFrom(want) || want); }
      else if (++tries > 100) clearInterval(wait);
    }, 150);
  }
  window.JoninBulkUI = { open: open, parse: function (t) { return parse(t, 'NM'); } };
})();
