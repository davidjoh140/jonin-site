/* jonin.cards bulk add (David, Dec 5 2026): two ways to fill My collection fast.
   1. Add a whole set: the set's checklist, one row per card, one column per printing x edition. Tick boxes one by one,
      a whole row (every version of that card), a whole column, or use the quick buttons. Adds +1 copy (or the "copies
      each" number) of every ticked version.
   2. Import a list: paste text (one card per line, e.g. "Set 3 J-092 x2 1st diamond") or upload a CSV (columns like
      set, number, name, qty, printing, edition, condition; Jonin's own CSV export works too). Shows what matched and what
      didn't, then adds the matched cards.
   Quick add (David, Dec 17 2026): the Import tab became "Quick add". Same box, now also slabs:
      "N-001 PSA 10", "Set 3 J-092 BGS 9.5 1st diamond", "N-001 PSA 10 12345678" (card + grade + cert), or a PSA cert on its
      own (looked up with psa-lookup; if PSA can't say which card, the row asks for the card number). Each row's version,
      condition or grade can be changed before adding. Slabs go into the collection (+1 have each when "count slabs as
      haves" is on), then a "List any for sale?" step offers each new slab for sale (price, photo if PSA has none,
      contact the first time) through the same list_my_slab path as the slab row form. Signed-out guests can add slabs
      to this device but need an account to list.
   Saving goes through window.JoninBulk.add() in home.js, so it works signed in (Supabase) and as a guest (this device).

   PLACEHOLDERS to revisit with David:
   - Default version a card gets when nothing says otherwise: Normal printing (or the card's only printing), edition by
     the set rule (sets 13-25: 1st Edition, 26-28: Unlimited), every other set: Unlimited.
   - "Add a whole set" opens with each card's default version ticked (one of every card = the base set).
   - New copies are Near Mint unless the line or the condition picker says otherwise.
   - Quick add: "x2" on a slab line adds 2 slabs (the cert goes on the first); a cert-only line's version comes from PSA's
     variety text (foil/1st Edition words), else the default version. The first-slab "show slabs on profile?" question is
     not asked here; it still shows once the next time they open My collection. */
(function () {
  'use strict';
  var API = function () { return window.JoninBulk; };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var P_ORDER = ['Normal', 'Starter (no foil)', 'Diamond foil', 'Wavy foil', 'Flat foil', 'Prism foil', 'Spiral foil', 'Super Rare', 'Black & Gold foil', 'Black & Gold', 'Alt Art /20', 'Promo'];
  var E_ORDER = ['1st Edition', 'Unlimited', ''];
  var CONDS = [['NM', 'Near Mint'], ['LP', 'Lightly Played'], ['MP', 'Moderately Played'], ['HP', 'Heavily Played'], ['DMG', 'Damaged']];
  var pIdx = function (p) { var i = P_ORDER.indexOf(p); return i < 0 ? 99 : i; };
  var short = function (p, e) { return p.replace(/^(?!Flat)(.*) foil$/, '$1').replace('Starter (no foil)', 'Starter') + (e ? ' · ' + (e === '1st Edition' ? '1st' : 'Unl') : ''); };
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
    '.jb-help{color:var(--mute,#BDB2A2);font-size:13px;margin:0 0 8px}.jb-help code{background:var(--panel,#1E1A16);padding:1px 5px;border-radius:5px}' +
    '.qa-in{background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B);border-radius:10px;color:var(--ink,#F7F1E3);font:16px Inter,sans-serif;padding:9px 12px;box-sizing:border-box}.qa-q{width:100%}' +
    '.qa-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:10px;padding:2px 0 12px}' +
    '.qa-card{all:unset;cursor:pointer;display:flex;flex-direction:column;gap:3px;padding:6px;border-radius:12px;border:1px solid var(--line2,#29231E);background:var(--panel,#1E1A16)}.qa-card:hover,.qa-card:focus-visible{border-color:var(--acc,#E0603F)}' +
    '.qa-card img{width:100%;aspect-ratio:5/7;object-fit:cover;border-radius:7px;background:var(--deep,#110E0C)}.qa-card b{font-size:12.5px;line-height:1.25}.qa-card span{font-size:11.5px;color:var(--mute,#BDB2A2)}' +
    '.qa-ed{border:1px solid var(--edge,#3A332B);border-radius:14px;padding:12px 14px;margin:2px 0 12px;background:var(--panel,#1E1A16)}.qa-edh{display:flex;gap:12px;align-items:center;margin-bottom:6px}.qa-edh img{width:64px;border-radius:6px}.qa-edh div{flex:1;display:flex;flex-direction:column;gap:2px}.qa-edh b{font-size:16px}' +
    '.qa-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 0}.qa-l{width:84px;color:var(--mute,#BDB2A2);font-size:13px}' +
    '.qa-b{min-height:36px;min-width:40px;padding:0 12px;border-radius:9px;border:1px solid var(--edge,#3A332B);background:var(--deep,#110E0C);color:var(--ink,#F7F1E3);font:600 14px Inter,sans-serif;cursor:pointer}.qa-b.on{background:var(--red,#C9474B);border-color:var(--red,#C9474B);color:#fff}' +
    '.qa-step{display:flex;gap:8px;align-items:center}.qa-step b{min-width:22px;text-align:center}' +
    '.qa-list{border-top:1px solid var(--line2,#29231E);padding-top:8px}.qa-lh{padding:4px 0}.qa-li{display:flex;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line2,#29231E);font-size:13.5px}.qa-li img{width:34px;border-radius:4px}.qa-li span{flex:1}' +
    '@media(max-width:600px){.qa-l{width:100%}.qa-grid{grid-template-columns:repeat(auto-fill,minmax(96px,1fr))}}';
  var ov = null, st = { tab: 'set', set: '', ticks: new Set(), imp: null };

  function open(tab, set) {
    var J = API(); if (!J || !J.data()) return;
    if (!document.getElementById('jb-css')) { var s = document.createElement('style'); s.id = 'jb-css'; s.textContent = css; document.head.appendChild(s); }
    if (!ov) {
      ov = document.createElement('div'); ov.className = 'jb-ov'; ov.hidden = true;
      ov.innerHTML = '<div class="jb" role="dialog" aria-modal="true" aria-labelledby="jb-h"><div class="jb-hd"><h2 id="jb-h">Add cards fast</h2><button class="jb-x" type="button" data-jbx aria-label="Close">×</button></div>' +
        '<div class="jb-tabs"><button type="button" class="pill" data-jbtab="import">Quick add</button><button type="button" class="pill" data-jbtab="set">Whole set</button></div><div id="jb-in"></div></div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', onClick); ov.addEventListener('change', onChange); ov.addEventListener('input', onInput);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ov && !ov.hidden) close(); });
    }
    st.tab = tab || st.tab;
    if (set && J.data().byId[set]) { st.set = set; st.ticks = null; }
    ov.hidden = false; document.body.style.overflow = 'hidden'; paint();
  }
  function close() {
    if (ov) ov.hidden = true; document.body.style.overflow = '';
    if (st.list) { st.list = null; API().done(); if (location.hash !== '#mine') location.hash = 'mine'; }   // closed the "List any for sale?" step
  }
  function paint() {
    // One window, two tabs (David, Dec 17 2026): Quick add from the profile menu, Whole set is its second tab.
    [].forEach.call(ov.querySelectorAll('[data-jbtab]'), function (b) { b.hidden = false; b.setAttribute('aria-pressed', String(b.dataset.jbtab === st.tab)); });
    ov.querySelector('#jb-h').textContent = 'Add cards';
    var box = ov.querySelector('#jb-in');
    if (st.tab === 'set') paintSet(box); else if (st.paste) paintImport(box); else paintPicker(box);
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

  /* ---------- 2. quick add (was "Import a list") ---------- */
  var GRADERS = ['PSA', 'BGS', 'CGC', 'SGC', 'TAG', 'Other'];
  function verSel(o, attr, i) {
    var cs = API().combos(o.c);
    if (cs.length < 2) return esc(short(o.p, o.e) || 'Normal');
    return '<select ' + attr + '="' + i + '" aria-label="Version">' + cs.map(function (x, j) { return '<option value="' + j + '"' + (x[0] === o.p && x[1] === o.e ? ' selected' : '') + '>' + esc(short(x[0], x[1])) + '</option>'; }).join('') + '</select>';
  }
  function gradeBits(o, i, pre) {
    return '<select data-' + pre + 'g="' + i + '" aria-label="Grader">' + GRADERS.map(function (g) { return '<option' + (g === o.grader ? ' selected' : '') + '>' + g + '</option>'; }).join('') + '</select> ' +
      '<input data-' + pre + 'gr="' + i + '" value="' + esc(o.grade || '') + '" maxlength="12" placeholder="Grade" aria-label="Grade" style="width:70px">';
  }
  function paintImport(box) {
    var imp = st.imp;
    box.innerHTML = '<div class="jb-body" style="padding-top:2px">' +
      '<p class="jb-help">One card or slab per line, or upload a CSV. Number first; set, copies, edition, foil and condition are optional.<br>' +
      'Raw cards: <code>Set 3 J-092 x2 1st diamond</code> <code>N-1456 unl LP</code> <code>2 PR018B</code><br>' +
      'Slabs: add the grader and grade, plus the cert if you have it: <code>N-001 PSA 10</code> <code>J-092 BGS 9.5 1st diamond</code> <code>N-001 PSA 10 12345678</code> or just a PSA cert <code>12345678</code></p>' +
      '<textarea data-jb="txt" placeholder="N-001 PSA 10&#10;Set 3 J-092 x2 1st diamond&#10;N-1456 unl LP&#10;..." spellcheck="false">' + esc(st.txt || '') + '</textarea>' +
      '<div class="jb-bar" style="padding:10px 0"><label class="pill" style="cursor:pointer">Upload CSV<input type="file" accept=".csv,.txt,text/csv,text/plain" data-jb="file" hidden></label>' +
      '<button type="button" class="pill" data-jbcheck' + (st.busy ? ' disabled' : '') + '>' + (st.busy ? esc(st.busy) : 'Check list') + '</button><label>Condition if not given ' + condSel('icond') + '</label></div>' +
      (imp ? impResult(imp) : '') + '</div>' +
      '<div class="jb-ft"><button type="button" class="pill" data-qapick-mode>Pick cards instead</button><span class="jb-s" id="jb-sum">' + (imp ? '' : 'Paste or upload, then Check list.') + '</span><button type="button" class="jb-go" data-jbgo="import" disabled>Add</button></div>';
    var c = ov.querySelector('[data-jb=icond]'); if (c && st.icond) c.value = st.icond;
    if (imp) syncImport();
  }
  function impResult(imp) {
    var miss = imp.bad.length ? '<div class="jb-miss"><b>' + imp.bad.length + ' line' + (imp.bad.length === 1 ? '' : 's') + ' didn’t match</b> (not added):<ul>' +
      imp.bad.slice(0, 60).map(function (b) { return '<li><code>' + esc(b.line.slice(0, 90)) + '</code> <span class="jb-note">' + esc(b.why) + '</span></li>'; }).join('') +
      (imp.bad.length > 60 ? '<li>…and ' + (imp.bad.length - 60) + ' more</li>' : '') + '</ul></div>' : '';
    var picks = imp.pick.length ? '<div class="jb-miss" style="border-color:var(--edge,#3A332B);background:var(--panel,#1E1A16)"><b>' + imp.pick.length + ' PSA cert' + (imp.pick.length === 1 ? '' : 's') + ' need the card</b>: type its number (and set if needed) and the grade.' +
      '<table class="jb-t" style="margin-top:6px"><tbody>' + imp.pick.map(function (k, i) {
        return '<tr' + (k.c ? ' class="on"' : '') + '><td><input type="checkbox" data-jbp="' + i + '"' + (k.on ? ' checked' : '') + ' aria-label="Add this slab"></td><td class="no">Cert ' + esc(k.cert) + '</td>' +
          '<td class="nm"><input data-jbpn="' + i + '" value="' + esc(k.num || '') + '" placeholder="Card number, e.g. N-001" aria-label="Card number" style="width:100%;box-sizing:border-box;background:var(--deep,#110E0C);border:1px solid var(--edge,#3A332B);border-radius:8px;color:var(--ink,#F7F1E3);padding:6px 8px;font:14px Inter,sans-serif"></td>' +
          '<td>' + (k.c ? verSel(k, 'data-jbpv', i) : '') + '</td><td>' + gradeBits(k, i, 'jbp') + '</td>' +
          '<td class="nm jb-note" data-jbpw="' + i + '">' + (k.c ? esc(k.c.name + ' · ' + k.setName) : esc(k.why || '')) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '';
    var rows = imp.ok.map(function (o, i) {
      var kind = o.kind === 'slab' ? gradeBits(o, i, 'jbi') + (o.cert ? ' <span class="jb-note">cert ' + esc(o.cert) + '</span>' : '')
        : '<select data-jbcd="' + i + '" aria-label="Condition">' + CONDS.map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === o.cond ? ' selected' : '') + '>' + c[0] + '</option>'; }).join('') + '</select>';
      return '<tr class="on"><td><input type="checkbox" data-jbi="' + i + '" checked></td><td class="no">' + esc(o.c.n) + '</td><td class="nm">' + esc(o.c.name) + ' <span class="jb-note">' + esc(o.setName) + '</span></td><td>' + verSel(o, 'data-jbv', i) + '</td><td>' + o.q + '</td><td style="text-align:left">' + (o.kind === 'slab' ? '<b>Slab</b> ' : 'Raw ') + kind + '</td><td class="nm jb-note">' + esc(o.note || '') + '</td></tr>';
    }).join('');
    return miss + picks + (imp.ok.length ? '<table class="jb-t"><thead><tr><th><input type="checkbox" data-jbiall checked aria-label="All"></th><th class="no">No.</th><th class="nm">Card</th><th>Version</th><th>Qty</th><th style="text-align:left">Raw or slab</th><th class="nm"></th></tr></thead><tbody>' + rows + '</tbody></table>' : '');
  }
  function chosen() {
    var imp = st.imp, raw = [], slab = [];
    if (!imp) return { raw: raw, slab: slab };
    [].forEach.call(ov.querySelectorAll('[data-jbi]'), function (cb) { if (!cb.checked) return; var o = imp.ok[+cb.dataset.jbi]; (o.kind === 'slab' ? slab : raw).push(o); });
    imp.pick.forEach(function (k) { if (k.on && k.c) slab.push(k); });
    return { raw: raw, slab: slab };
  }
  function syncImport() {
    var imp = st.imp, n = 0, ch = chosen(), cp = 0, sl = 0, noGrade = 0;
    [].forEach.call(ov.querySelectorAll('[data-jbi]'), function (cb) { cb.closest('tr').classList.toggle('on', cb.checked); if (cb.checked) n++; });
    ch.raw.forEach(function (o) { cp += o.q; });
    ch.slab.forEach(function (o) { sl += o.q || 1; if (!String(o.grade || '').trim()) noGrade++; });
    var all = ov.querySelector('[data-jbiall]'); if (all) { all.checked = n === imp.ok.length; all.indeterminate = n > 0 && n < imp.ok.length; }
    var waiting = imp.pick.filter(function (k) { return k.on && !k.c; }).length;
    var parts = [];
    if (cp) parts.push(cp + ' raw cop' + (cp === 1 ? 'y' : 'ies')); if (sl) parts.push(sl + ' slab' + (sl === 1 ? '' : 's'));
    ov.querySelector('#jb-sum').innerHTML = '<span class="jb-ok">' + (imp.ok.length + imp.pick.filter(function (k) { return k.c; }).length) + ' ready</span>' +
      (imp.bad.length ? ' · <span class="jb-bad">' + imp.bad.length + ' didn’t match</span>' : '') +
      (waiting ? ' · <span class="jb-bad">' + waiting + ' cert' + (waiting === 1 ? '' : 's') + ' still need the card</span>' : '') +
      (noGrade ? ' · <span class="jb-bad">' + noGrade + ' slab' + (noGrade === 1 ? '' : 's') + ' need a grade</span>' : '') +
      (parts.length ? ' · adds ' + parts.join(' and ') + ' to ' + esc(who()) : '');
    var go = ov.querySelector('[data-jbgo]'); go.disabled = !(cp + sl) || !!noGrade; go.textContent = (cp + sl) ? 'Add ' + parts.join(' + ') : 'Add';
  }
  /* PSA certs on their own line: ask psa-lookup which card it is (signed-in members only). */
  function lookCerts(imp, done) {
    var todo = imp.pick.slice(), i = 0, J = API();
    if (!todo.length) return done();
    if (!J.signed()) { todo.forEach(function (k) { k.why = 'Sign in to look certs up. For now, type the card number.'; }); return done(); }
    (function next() {
      if (i >= todo.length) return done();
      var k = todo[i++]; st.busy = 'Checking PSA ' + i + ' of ' + todo.length + '…'; var b = ov.querySelector('[data-jbcheck]'); if (b) b.textContent = st.busy;
      J.psaLookup(k.cert).then(function (d) {
        d = d || {};
        if (d.grade) k.grade = d.grade;
        if (d.front) k.front = d.front;
        var c = d.status === 'ok' && d.matched_card_id ? J.card(d.matched_card_id) : null;
        if (c) {
          var v = verFrom(c, d.variety || '');
          imp.ok.push({ kind: 'slab', c: c, p: v[0], e: v[1], q: 1, grader: 'PSA', grade: d.grade || '', cert: k.cert, front: d.front, note: 'From PSA' + (d.variety ? ': ' + d.variety : ''), setName: setName(c) });
          k.gone = true;
        } else if (d.status === 'ok') k.why = 'PSA says ' + [d.subject, d.card_number ? '#' + d.card_number : ''].filter(Boolean).join(' ') + '. Type the card number.';
        else if (d.status === 'not_found') k.why = 'PSA has no record of this cert. Check it, or type the card number.';
        else k.why = 'PSA can’t look this up right now. Type the card number and grade.';
      }).then(next, next);
    })();
  }

  /* ---------- Quick add picker (David, Dec 17 2026: "let people add cards with options") ----------
     Search -> tap a card -> pick Raw or Slab, version, condition / grader + grade (buttons) -> Add to list. The list
     builds up below; Add all saves it, then slabs get the "List any for sale?" step. Pasting a list stays behind a link.
     PLACEHOLDER: grade buttons 10 to 1 in half steps down to 8.5, then whole numbers; "Other" lets them type one. */
  var QA = { q: '', cur: null, list: [] };
  var GRADE_BTNS = ['10', '9.5', '9', '8.5', '8', '7', '6', '5', '4', '3', '2', '1'];
  var thumb = function (c) { return c.th || c.img || ''; };
  function qaSearch(q) {
    var D = API().data(), t = q.trim().toLowerCase(); if (!t) return [];
    var nk = numKey(t), words = t.split(/\s+/);
    var out = [];
    D.cards.forEach(function (c) {
      var num = numKey(c.n), hay = (c.name + ' ' + c.n + ' ' + setName(c) + ' ' + ((D.byId[c.s] || {}).code || '')).toLowerCase(), sc = 0;
      if (num === nk) sc = 100; else if (nk.length > 1 && num.indexOf(nk) === 0 && /\d/.test(nk)) sc = 60;
      else if (words.every(function (w) { return hay.indexOf(w) >= 0; })) sc = c.name.toLowerCase().indexOf(t) === 0 ? 40 : 20;
      if (sc) out.push([sc, c]);
    });
    out.sort(function (a, b) { return b[0] - a[0] || (+a[1].s || 99) - (+b[1].s || 99); });
    return out.slice(0, 30).map(function (x) { return x[1]; });
  }
  function qaNewCur(c) { var d = defVer(c); return { c: c, kind: 'raw', p: d[0], e: d[1], cond: 'NM', q: 1, grader: 'PSA', grade: '', cert: '' }; }
  var btn = function (on, attr, val, label) { return '<button type="button" class="qa-b' + (on ? ' on' : '') + '" ' + attr + '="' + esc(val) + '" aria-pressed="' + !!on + '">' + esc(label) + '</button>'; };
  function qaEditor(k) {
    var c = k.c, cs = API().combos(c);
    var vers = cs.length > 1 ? '<div class="qa-row"><span class="qa-l">Version</span>' + cs.map(function (x, j) { return btn(x[0] === k.p && x[1] === k.e, 'data-qav', j, short(x[0], x[1])); }).join('') + '</div>' : '';
    var kind = '<div class="qa-row"><span class="qa-l">Type</span>' + btn(k.kind === 'raw', 'data-qak', 'raw', 'Raw') + btn(k.kind === 'slab', 'data-qak', 'slab', 'Slab') + '</div>';
    var rest = k.kind === 'raw'
      ? '<div class="qa-row"><span class="qa-l">Condition</span>' + CONDS.map(function (x) { return btn(k.cond === x[0], 'data-qac', x[0], x[0]); }).join('') + '</div>' +
        '<div class="qa-row"><span class="qa-l">Copies</span><span class="qa-step"><button type="button" class="qa-b" data-qaq="-1" aria-label="One less">−</button><b>' + k.q + '</b><button type="button" class="qa-b" data-qaq="1" aria-label="One more">+</button></span></div>'
      : '<div class="qa-row"><span class="qa-l">Grader</span>' + GRADERS.map(function (g) { return btn(k.grader === g, 'data-qag', g, g); }).join('') + '</div>' +
        '<div class="qa-row"><span class="qa-l">Grade</span>' + GRADE_BTNS.map(function (g) { return btn(k.grade === g, 'data-qagr', g, g); }).join('') +
        '<input class="qa-in" data-qagx maxlength="12" placeholder="Other (Pristine 10…)" value="' + esc(GRADE_BTNS.indexOf(k.grade) < 0 ? k.grade : '') + '" style="width:150px"></div>' +
        '<div class="qa-row"><span class="qa-l">Cert</span><input class="qa-in" data-qacert maxlength="30" inputmode="numeric" placeholder="Optional, from the label" value="' + esc(k.cert) + '" style="width:200px"></div>';
    var ready = k.kind === 'raw' || k.grade;
    return '<div class="qa-ed"><div class="qa-edh"><img src="' + esc(thumb(c)) + '" alt="" loading="lazy"><div><b>' + esc(c.name) + '</b><span class="jb-note">' + esc(setName(c) + ' · ' + c.n) + '</span></div><button type="button" class="jb-x" data-qacancel aria-label="Back to search">×</button></div>' +
      kind + vers + rest + '<div class="qa-row"><button type="button" class="jb-go" data-qaadd' + (ready ? '' : ' disabled') + '>' + (ready ? 'Add to list' : 'Pick a grade') + '</button></div></div>';
  }
  function qaItemLine(k) {
    return k.kind === 'slab' ? k.grader + ' ' + k.grade + (k.cert ? ' · cert ' + k.cert : '') : 'Raw ' + k.cond + (k.q > 1 ? ' × ' + k.q : '');
  }
  function paintPicker(box) {
    var res = QA.cur ? '' : qaSearch(QA.q);
    var grid = QA.cur ? qaEditor(QA.cur) : QA.q.trim()
      ? (res.length ? '<div class="qa-grid">' + res.map(function (c, i) { return '<button type="button" class="qa-card" data-qapick="' + i + '"><img src="' + esc(thumb(c)) + '" alt="" loading="lazy"><b>' + esc(c.name) + '</b><span>' + esc(setName(c) + ' · ' + c.n) + '</span></button>'; }).join('') + '</div>'
        : '<p class="jb-help">No cards match “' + esc(QA.q) + '”.</p>')
      : '<p class="jb-help">Search for a card by name or number, tap it, pick the options, and add it to your list.</p>';
    var list = QA.list.length ? '<div class="qa-list"><div class="qa-lh"><b>Your list · ' + QA.list.length + '</b></div>' + QA.list.map(function (k, i) {
      return '<div class="qa-li"><img src="' + esc(thumb(k.c)) + '" alt="" loading="lazy"><span><b>' + esc(k.c.name) + '</b> <span class="jb-note">' + esc(k.c.n + ' · ' + short(k.p, k.e)) + '</span><br>' + esc(qaItemLine(k)) + '</span><button type="button" class="jb-x" data-qadel="' + i + '" aria-label="Remove">×</button></div>';
    }).join('') + '</div>' : '';
    box.innerHTML = (QA.cur ? '' : '<div class="jb-bar"><input class="qa-in qa-q" data-qaq-in type="search" placeholder="Search cards: Itachi, N-001, Path to Hokage…" value="' + esc(QA.q) + '" autocomplete="off" aria-label="Search cards"></div>') +
      '<div class="jb-body">' + grid + list + '</div>' +
      '<div class="jb-ft"><button type="button" class="pill" data-qapaste>Paste a list instead</button><span class="jb-s" id="jb-sum">' + qaSum() + '</span><button type="button" class="jb-go" data-qago' + (QA.list.length ? '' : ' disabled') + '>' + (QA.list.length ? 'Add all ' + QA.list.length : 'Add all') + '</button></div>';
    box._res = res;
    var qi = box.querySelector('[data-qaq-in]'); if (qi && !st.noFocus) { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); }
  }
  function qaSum() {
    var r = 0, s = 0; QA.list.forEach(function (k) { if (k.kind === 'slab') s++; else r += k.q; });
    return QA.list.length ? [r ? r + ' raw cop' + (r === 1 ? 'y' : 'ies') : '', s ? s + ' slab' + (s === 1 ? '' : 's') : ''].filter(Boolean).join(' + ') + ' ready to add to ' + esc(who()) : '';
  }
  function qaClick(t) {
    var b, box = ov.querySelector('#jb-in'), k = QA.cur;
    if ((b = t.closest('[data-qapick]'))) { QA.cur = qaNewCur(box._res[+b.dataset.qapick]); return paintPicker(box), true; }
    if (t.closest('[data-qacancel]')) { QA.cur = null; return paintPicker(box), true; }
    if (k && (b = t.closest('[data-qak]'))) { k.kind = b.dataset.qak; return paintPicker(box), true; }
    if (k && (b = t.closest('[data-qav]'))) { var x = API().combos(k.c)[+b.dataset.qav]; k.p = x[0]; k.e = x[1]; return paintPicker(box), true; }
    if (k && (b = t.closest('[data-qac]'))) { k.cond = b.dataset.qac; return paintPicker(box), true; }
    if (k && (b = t.closest('[data-qaq]'))) { k.q = Math.max(1, Math.min(99, k.q + +b.dataset.qaq)); return paintPicker(box), true; }
    if (k && (b = t.closest('[data-qag]'))) { k.grader = b.dataset.qag; return paintPicker(box), true; }
    if (k && (b = t.closest('[data-qagr]'))) { k.grade = b.dataset.qagr; return paintPicker(box), true; }
    if (k && t.closest('[data-qaadd]')) {
      if (k.kind === 'slab' && !k.grade) return true;
      QA.list.push(k); QA.cur = null; QA.q = ''; return paintPicker(box), true;
    }
    if ((b = t.closest('[data-qadel]'))) { QA.list.splice(+b.dataset.qadel, 1); return paintPicker(box), true; }
    if (t.closest('[data-qapaste]')) { st.paste = true; return paint(), true; }
    if (t.closest('[data-qapick-mode]')) { st.paste = false; return paint(), true; }
    if ((b = t.closest('[data-qago]'))) {
      var raw = QA.list.filter(function (k) { return k.kind === 'raw'; }), slab = QA.list.filter(function (k) { return k.kind === 'slab'; });
      saveQuick(b, raw, slab, function () { QA.list = []; QA.cur = null; QA.q = ''; });
      return true;
    }
    return false;
  }
  function qaInput(t) {
    var box = ov.querySelector('#jb-in');
    if (t.matches('[data-qaq-in]')) { QA.q = t.value; clearTimeout(qaInput.t); qaInput.t = setTimeout(function () { paintPicker(box); }, 120); return true; }
    if (QA.cur && t.matches('[data-qagx]')) { QA.cur.grade = t.value.trim(); var a = box.querySelector('[data-qaadd]'); if (a) { a.disabled = !QA.cur.grade; a.textContent = QA.cur.grade ? 'Add to list' : 'Pick a grade'; } [].forEach.call(box.querySelectorAll('[data-qagr]'), function (x) { x.classList.toggle('on', x.dataset.qagr === QA.cur.grade); }); return true; }
    if (QA.cur && t.matches('[data-qacert]')) { QA.cur.cert = t.value.replace(/\s/g, ''); return true; }
    return false;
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
  var FOILW = [[/black\s*(?:&|and)\s*gold|\bb\s*&\s*g\b/, ['Black & Gold foil', 'Black & Gold']], [/alt(?:ernate)?\s*art/, ['Alt Art /20']],
    [/super\s*rare\s*foil|\bsr\s*foil/, ['Super Rare']], [/diamond/, ['Diamond foil']], [/wavy/, ['Wavy foil']], [/prism/, ['Prism foil']], [/spiral/, ['Spiral foil']],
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
    var o = { c: c, p: p, e: e, q: q, cond: pickCond(f.cond) || defCond, note: note.join('; '), setName: setName(c), kind: 'raw' };
    if (f.grader) { o.kind = 'slab'; o.grader = f.grader; o.grade = f.grade || ''; o.cert = f.cert || ''; o.q = Math.min(q, 20); }
    return o;
  }
  function setName(c) { var D = API().data(); return (D.byId[c.s] || {}).name || c.s; }
  /* A card's version from free text (PSA's variety, e.g. "1st Edition-Diamond Foil"), else its default version. */
  function verFrom(c, txt) {
    var d = defVer(c), p = d[0], e = d[1], pp = pickPrinting(c, txt), pe = pickEdition(txt, true);
    if (typeof pp === 'string') p = pp; if (pe && edsOf(c).indexOf(pe) >= 0) e = pe;
    if (!hasVer(c, p, e)) { var fb = API().combos(c).find(function (x) { return x[0] === p; }) || API().combos(c)[0]; p = fb[0]; e = fb[1]; }
    return [p, e];
  }
  /* Slab bits of a line: grader + grade ("PSA 10", "BGS 9.5", "CGC Pristine 10", "BGS Black Label 10") and a 6-10 digit cert. */
  var GRX = /\s(PSA|BGS|CGC|SGC|TAG|beckett)\s*-?\s*((?:pristine|black\s*label|gem\s*mint|gem|mint)\s*)?(10|[1-9](?:\.5)?)(?=\s)/i;
  function slabBits(s, f) {
    var m = s.match(GRX);
    if (m) {
      var g = m[1].toUpperCase(); f.grader = g === 'BECKETT' ? 'BGS' : g;
      var lab = (m[2] || '').trim().toLowerCase(); f.grade = (/pristine/.test(lab) ? 'Pristine ' : /black/.test(lab) ? 'Black Label ' : '') + m[3];
      s = s.replace(m[0], ' ');
    }
    if ((m = s.match(/\s(?:cert\s*(?:no\.?|number|#)?\s*:?\s*)?#?(\d{6,10})(?=\s)/i))) { f.cert = m[1]; if (!f.grader) f.grader = 'PSA'; s = s.replace(m[0], ' '); }
    return s;
  }
  function pickRow(f, line) { return { kind: 'slab', cert: f.cert, grader: 'PSA', grade: f.grade || '', q: 1, line: line.trim(), on: true, c: null, num: '', why: '' }; }
  /* A cert row's card, typed by the member ("N-001", "Set 3 J-092"): -> sets k.c/p/e or k.why. */
  function pickCard(k, txt) {
    k.num = txt; k.c = null;
    if (!txt.trim()) { k.why = 'Type the card number.'; return; }
    var f = parseLine(txt); f.grader = null; var o = resolve(f, txt, 'NM');
    if (o.c) { var v = o.p && o.e !== undefined ? [o.p, o.e] : verFrom(o.c, ''); k.c = o.c; k.p = v[0]; k.e = v[1]; k.setName = o.setName; k.why = ''; }
    else k.why = o.why;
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
    qty: /^(qty|quantity|count|copies|amount|have)$/, grader: /^(grader|grading ?company|company|graded ?by)$/, grade: /^(grade)$/, cert: /^(cert|cert ?(no\.?|number|#)|certification)$/, printing: /^(printing|foil|version|finish|variant)$/, edition: /^(edition|ed\.?)$/, cond: /^(condition|cond\.?)$/, kind: /^(type|kind)$/ };
  function parseLine(raw) {
    var s = ' ' + raw.replace(/[,;|\t]+/g, ' ') + ' ', f = { printing: s, edition: s, cond: s }, m;
    if ((m = s.match(/\sx\s?(\d{1,3})\s|\s(\d{1,3})\s?x\s|\sqty:?\s?(\d{1,3})\s/i))) { f.qty = m[1] || m[2] || m[3]; s = s.replace(m[0], ' '); }
    if ((m = s.match(/\s(?:set|series)\s*#?\s*(\d{1,2})\s/i)) || (m = s.match(/\s(TP\s?[1-4]|T[1-8])\s/i))) { f.set = setFrom(m[1].replace(/\s/g, '')); s = s.replace(m[0], ' '); }
    s = slabBits(s, f); if (f.grader) { f.printing = f.edition = s; f.cond = ''; }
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
    var ok = [], bad = [], pick = [], rows = csvSplit(text), head = null;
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
        if (g('grade') || g('cert')) { f.grader = /^(beckett|bgs)$/i.test(g('grader')) ? 'BGS' : (g('grader') || 'PSA').toUpperCase(); f.grade = g('grade'); f.cert = (g('cert').match(/\d{6,10}/) || [''])[0]; }
        if (!f.num && !f.name) { if (f.cert && f.grader === 'PSA') pick.push(pickRow(f, line)); return; }
        var o = resolve(f, line, defCond); if (o.c) ok.push(o); else bad.push({ line: line, why: o.why });
      });
    } else {
      text.split(/\r?\n/).forEach(function (line) {
        if (!line.trim() || /^\s*(#|\/\/)/.test(line)) return;
        var f = parseLine(line);
        if (f.cert && !f.num && !f.name.trim()) { if (f.grader === 'PSA') pick.push(pickRow(f, line)); else bad.push({ line: line.trim(), why: 'Only PSA certs can be looked up. Add the card number.' }); return; }
        var o = resolve(f, line, defCond); if (o.c) ok.push(o); else bad.push({ line: line.trim(), why: o.why });
      });
    }
    var merged = new Map();   // same card, version and condition on several lines: one row, copies added up
    ok.forEach(function (o, i) { var k = o.kind === 'slab' ? 'slab' + i : o.c.s + ':' + o.c.n + '|' + o.p + '|' + o.e + '|' + o.cond, x = merged.get(k); if (x) { x.q += o.q; if (o.note && !x.note) x.note = o.note; } else merged.set(k, o); });
    var seen = {}; pick = pick.filter(function (k) { if (seen[k.cert]) return false; seen[k.cert] = 1; return true; });
    return { ok: Array.from(merged.values()), bad: bad, pick: pick };
  }

  /* ---------- events ---------- */
  function onClick(e) {
    var t = e.target;
    if (t === ov || t.closest('[data-jbx]')) return close();
    var b;
    if ((b = t.closest('[data-jbtab]'))) { st.tab = b.dataset.jbtab; return paint(); }
    if (st.tab === 'import' && !st.list && qaClick(t)) return;
    if ((b = t.closest('[data-jbq]'))) {
      var cards = ov.querySelector('#jb-in')._cards, how = b.dataset.jbq;
      if (how === 'base') tickBase(); else { st.ticks = new Set(); if (how === 'all') cards.forEach(function (c) { API().combos(c).forEach(function (x) { st.ticks.add(key(c, x[0], x[1])); }); }); }
      return paintSet(ov.querySelector('#jb-in'));
    }
    if (t.closest('[data-jbcheck]')) {
      var ta = ov.querySelector('[data-jb=txt]'); st.txt = ta.value; st.icond = ov.querySelector('[data-jb=icond]').value;
      return check(st.txt);
    }
    if ((b = t.closest('[data-jbgo]'))) return go(b);
    if (t.closest('[data-jblgo]')) return listGo();
    if (t.closest('[data-jbldone]')) return listDone(0);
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
      file.text().then(function (txt) { st.txt = txt; st.icond = ov.querySelector('[data-jb=icond]').value; check(txt); });
      return;
    }
    var im = st.imp, i;
    if (im && t.matches('[data-jbv]')) { i = +t.dataset.jbv; var x = API().combos(im.ok[i].c)[+t.value]; im.ok[i].p = x[0]; im.ok[i].e = x[1]; return; }
    if (im && t.matches('[data-jbpv]')) { i = +t.dataset.jbpv; var y = API().combos(im.pick[i].c)[+t.value]; im.pick[i].p = y[0]; im.pick[i].e = y[1]; return; }
    if (im && t.matches('[data-jbcd]')) { im.ok[+t.dataset.jbcd].cond = t.value; return; }
    if (im && t.matches('[data-jbig]')) { im.ok[+t.dataset.jbig].grader = t.value; return; }
    if (im && t.matches('[data-jbpg]')) { im.pick[+t.dataset.jbpg].grader = t.value; return; }
    if (im && t.matches('[data-jbp]')) { im.pick[+t.dataset.jbp].on = t.checked; return syncImport(); }
    if (t.matches('[data-jbl]')) return listSync();
    if (t.matches('[data-jblf]') && t.files && t.files[0]) { var cb = ov.querySelector('[data-jbl="' + t.dataset.jblf + '"]'); if (cb) cb.checked = true; return listSync(); }
    if (t.matches('[data-jbi]')) return syncImport();
    if (t.matches('[data-jbiall]')) { [].forEach.call(ov.querySelectorAll('[data-jbi]'), function (cb) { cb.checked = t.checked; }); return syncImport(); }
  }
  function onInput(e) {
    var t = e.target, im = st.imp;
    if (st.tab === 'import' && !st.paste && qaInput(t)) return;
    if (t.matches('[data-jb=qty]')) syncSet(); if (t.matches('[data-jb=txt]')) st.txt = t.value;
    if (im && t.matches('[data-jbigr]')) { im.ok[+t.dataset.jbigr].grade = t.value.trim(); return syncImport(); }
    if (im && t.matches('[data-jbpgr]')) { im.pick[+t.dataset.jbpgr].grade = t.value.trim(); return syncImport(); }
    if (im && t.matches('[data-jbpn]')) {
      var i = +t.dataset.jbpn, k = im.pick[i], had = !!k.c; pickCard(k, t.value);
      var w = ov.querySelector('[data-jbpw="' + i + '"]'); if (w) w.textContent = k.c ? k.c.name + ' · ' + k.setName : k.why;
      t.closest('tr').classList.toggle('on', !!k.c);
      if (!!k.c !== had || k.c) { var vc = t.closest('tr').children[3]; if (vc) vc.innerHTML = k.c ? verSel(k, 'data-jbpv', i) : ''; }
      return syncImport();
    }
    if (t.matches('[data-jblp]')) { var cb = ov.querySelector('[data-jbl="' + t.dataset.jblp + '"]'); if (cb && t.value.trim()) cb.checked = true; return listSync(); }
  }
  /* Check list: parse, then look up any cert-only lines with PSA, one at a time. */
  function check(txt) {
    st.imp = txt.trim() ? parse(txt, st.icond) : null;
    if (!st.imp || !st.imp.pick.length) return paint();
    st.busy = 'Checking PSA…'; paint();
    lookCerts(st.imp, function () { st.imp.pick = st.imp.pick.filter(function (k) { return !k.gone; }); st.busy = ''; paint(); });
  }
  function go(b) {
    var items = [], box = ov.querySelector('#jb-in');
    if (b.dataset.jbgo === 'set') {
      var q = Math.max(1, Math.min(99, +ov.querySelector('[data-jb=qty]').value || 1)), cond = ov.querySelector('[data-jb=cond]').value;
      [].forEach.call(ov.querySelectorAll('[data-jbc]:checked'), function (cb) { var rc = cb.dataset.jbc.split(','), x = box._cols[rc[1]]; items.push({ c: box._cards[rc[0]], p: x[0], e: x[1], q: q, cond: cond }); });
    } else return goQuick(b);
    if (!items.length) return;
    b.disabled = true; b.textContent = 'Adding…';
    API().add(items).then(function (r) {
      if (!r.ok) { b.disabled = false; b.textContent = 'Try again'; ov.querySelector('#jb-sum').innerHTML = '<span class="jb-bad">Some cards couldn’t be saved. Check your connection and try again.</span>'; return; }
      if (b.dataset.jbgo === 'import') { st.imp = null; st.txt = ''; }
      close(); toast('Added ' + r.n + ' cop' + (r.n === 1 ? 'y' : 'ies') + ' to your Haves.');
      if (location.hash !== '#mine') location.hash = 'mine';
    }).catch(function () { b.disabled = false; b.textContent = 'Try again'; });
  }
  /* Quick add: raw copies through add(), slabs through addSlabs(), then offer the new slabs for sale. */
  function goQuick(b) { var ch = chosen(); saveQuick(b, ch.raw, ch.slab, function () { st.imp = null; st.txt = ''; }); }
  function saveQuick(b, chRaw, chSlab, onOk) {
    var ch = { raw: chRaw, slab: chSlab }, J = API();
    if (!ch.raw.length && !ch.slab.length) return;
    b.disabled = true; b.textContent = 'Adding…';
    var raws = ch.raw.map(function (o) { return { c: o.c, p: o.p, e: o.e, q: o.q, cond: o.cond }; });
    var slabs = ch.slab.map(function (o) { return { c: o.c, p: o.p, e: o.e, q: o.q || 1, grader: o.grader || 'PSA', grade: o.grade, cert: o.cert }; });
    var fail = function () { b.disabled = false; b.textContent = 'Try again'; ov.querySelector('#jb-sum').innerHTML = '<span class="jb-bad">Some cards couldn’t be saved. Check your connection and try again.</span>'; };
    (raws.length ? J.add(raws) : Promise.resolve({ ok: true, n: 0 })).then(function (r1) {
      if (!r1.ok) return fail();
      return (slabs.length ? J.addSlabs(slabs) : Promise.resolve({ ok: true, slabs: [] })).then(function (r2) {
        if (!r2.ok) return fail();
        onOk();
        var msg = 'Added ' + [r1.n ? r1.n + ' raw cop' + (r1.n === 1 ? 'y' : 'ies') : '', r2.slabs.length ? r2.slabs.length + ' slab' + (r2.slabs.length === 1 ? '' : 's') : ''].filter(Boolean).join(' and ') + ' to your collection.';
        if (r2.slabs.length && J.signed()) return listStep(r2.slabs, msg);
        close(); toast(msg + (r2.slabs.length ? ' Make a free account to list slabs for sale.' : ''));
        if (location.hash !== '#mine') location.hash = 'mine';
      });
    }).catch(fail);
  }
  /* "List any for sale?" right after adding slabs. Same rules as the slab row form: price (empty = Make offer), PSA's photo
     or an uploaded one, a contact the first time; every listing waits for Jonin's approval. */
  function listStep(slabs, msg) {
    var box = ov.querySelector('#jb-in'); st.list = { slabs: slabs, msg: msg };
    [].forEach.call(ov.querySelectorAll('[data-jbtab]'), function (b) { b.hidden = true; });
    box.innerHTML = '<div class="jb-body"><p class="jb-help">Loading…</p></div>';
    API().vendor().then(function (v) {
      st.list.v = v;
      var J = API(), needContact = !(v && v.contact);
      var rows = slabs.map(function (s, i) {
        var c = J.card(s.card_id), ph = /^https:\/\//.test(s.psa_front || '');
        return '<tr><td><input type="checkbox" data-jbl="' + i + '"' + (msg ? '' : ' checked') + ' aria-label="List this slab"></td><td class="nm">' + esc(c ? c.name + ' · ' + c.n : s.card_id) + ' <span class="jb-note">' + esc(short(s.printing || 'Normal', s.edition || '')) + '</span></td>' +
          '<td><b>' + esc(s.grader + ' ' + s.grade) + '</b></td><td><input type="number" min="1" step="1" inputmode="numeric" data-jblp="' + i + '" placeholder="Make offer" aria-label="Price in dollars" style="width:110px"></td>' +
          '<td class="nm">' + (ph ? '<span class="jb-note">PSA’s photo</span>' : '<label class="jb-note" style="cursor:pointer">Photo of the front <input type="file" accept="image/*" data-jblf="' + i + '" style="max-width:190px"></label>') + '</td><td class="nm jb-note" data-jbls="' + i + '"></td></tr>';
      }).join('');
      box.innerHTML = '<div class="jb-body"><p class="jb-help">' + (msg ? '<b class="jb-ok">' + esc(msg) + '</b><br>List any of these slabs for sale? Tick them and add a price (empty = Make offer).' : 'Add a price (empty = Make offer).') + ' Jonin checks every listing before it goes up on <a href="/slabs/">Slabs for sale</a> and the card’s page. Buyers message you directly.</p>' +
        (needContact ? '<div class="jb-bar" style="padding:0 0 10px"><label>Buyers reach me on <select data-jblck><option value="instagram">Instagram</option><option value="whatnot">Whatnot</option><option value="website">My website</option></select></label><label>Handle or link <input data-jblc maxlength="120" placeholder="yourhandle" style="background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B);border-radius:10px;color:var(--ink,#F7F1E3);padding:7px 10px;font:14px Inter,sans-serif"></label></div>' : '') +
        '<table class="jb-t"><thead><tr><th></th><th class="nm">Slab</th><th>Grade</th><th>Price ($)</th><th class="nm">Photo</th><th class="nm"></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<div class="jb-ft"><span class="jb-s" id="jb-sum"></span><button type="button" class="pill" data-jbldone>Not now</button><button type="button" class="jb-go" data-jblgo disabled>List for sale</button></div>';
      listSync();
    });
  }
  function listSync() {
    var n = ov.querySelectorAll('[data-jbl]:checked').length, go = ov.querySelector('[data-jblgo]');
    if (!go) return; go.disabled = !n; go.textContent = n ? 'List ' + n + ' for sale' : 'List for sale';
    var sum = ov.querySelector('#jb-sum'); if (sum && !sum.dataset.err) sum.textContent = n ? '' : 'Tick the slabs you want to sell, or Not now.';
  }
  function listGo() {
    var L = st.list, J = API(), go = ov.querySelector('[data-jblgo]'), sum = ov.querySelector('#jb-sum'), picks = [];
    [].forEach.call(ov.querySelectorAll('[data-jbl]:checked'), function (cb) { picks.push(+cb.dataset.jbl); });
    if (!picks.length) return;
    for (var j = 0; j < picks.length; j++) {
      var pv = (ov.querySelector('[data-jblp="' + picks[j] + '"]') || {}).value || '';
      if (pv.trim() && !(+pv > 0)) { sum.dataset.err = 1; sum.innerHTML = '<span class="jb-bad">Prices must be above 0, or empty for Make offer.</span>'; return; }
      var s0 = L.slabs[picks[j]], fi = ov.querySelector('[data-jblf="' + picks[j] + '"]');
      if (!/^https:\/\//.test(s0.psa_front || '') && !(fi && fi.files[0])) { sum.dataset.err = 1; sum.innerHTML = '<span class="jb-bad">Add a photo of the front for each slab without a PSA photo.</span>'; return; }
    }
    var ck = ov.querySelector('[data-jblck]'), cc = ov.querySelector('[data-jblc]');
    if (cc && !cc.value.trim()) { sum.dataset.err = 1; sum.innerHTML = '<span class="jb-bad">Add how buyers can reach you.</span>'; return; }
    go.disabled = true; go.textContent = 'Listing…'; delete sum.dataset.err; sum.textContent = '';
    var listed = 0, errs = 0, k = 0;
    (cc ? J.saveContact(ck.value, cc.value.trim()) : Promise.resolve()).then(function () {
      (function next() {
        if (k >= picks.length) {
          if (!errs) return listDone(listed);
          J.done(); go.disabled = false; go.textContent = 'Try again'; sum.dataset.err = 1;
          sum.innerHTML = (listed ? '<span class="jb-ok">' + listed + ' listed.</span> ' : '') + '<span class="jb-bad">' + errs + ' couldn’t be listed (see the rows).</span>'; return;
        }
        var i = picks[k++], s = L.slabs[i], pv = (ov.querySelector('[data-jblp="' + i + '"]') || {}).value || '', fi = ov.querySelector('[data-jblf="' + i + '"]'), cell = ov.querySelector('[data-jbls="' + i + '"]');
        if (cell) cell.textContent = 'Listing…';
        J.listSlab(s.id, { price: pv.trim() ? +pv : null, file: fi && fi.files[0] }).then(function () {
          listed++; if (cell) cell.innerHTML = '<span class="jb-ok">Sent to Jonin</span>';
          var cb = ov.querySelector('[data-jbl="' + i + '"]'); if (cb) { cb.checked = false; cb.disabled = true; }
        }, function (er) { errs++; if (cell) cell.innerHTML = '<span class="jb-bad">' + esc((er && er.message) || String(er)) + '</span>'; }).then(next);
      })();
    }, function (er) { go.disabled = false; go.textContent = 'Try again'; sum.dataset.err = 1; sum.innerHTML = '<span class="jb-bad">' + esc((er && er.message) || String(er)) + '</span>'; });
  }
  function listDone(n) {
    var L = st.list || {}; st.list = null;
    [].forEach.call(ov.querySelectorAll('[data-jbtab]'), function (b) { b.hidden = false; });
    API().done(); close();
    if (!n && !L.msg) return;
    toast(n ? 'Listed ' + n + ' slab' + (n === 1 ? '' : 's') + '. Jonin will check ' + (n === 1 ? 'it' : 'them') + ', then ' + (n === 1 ? 'it goes' : 'they go') + ' up for sale.' : (L.msg || 'Added.') + ' You can list slabs anytime from My collection.');
    if (location.hash !== '#mine') location.hash = 'mine';
  }
  function toast(msg) { var t = document.createElement('div'); t.className = 'gtoast'; t.setAttribute('role', 'status'); t.innerHTML = '<span>' + esc(msg) + '</span><button class="x" aria-label="Dismiss">×</button>'; t.querySelector('.x').onclick = function () { t.remove(); }; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 6000); }

  document.addEventListener('click', function (e) { var b = e.target.closest('[data-bulk]'); if (b) { e.preventDefault(); open(b.dataset.bulk); } });
  /* /?addset=<set id>#mine (link on set pages) opens the set checklist once the card list has loaded.
     /?quickadd=1#mine (Quick add in the profile menu on other pages) opens Quick add. */
  var want = new URLSearchParams(location.search).get('addset');
  if (!want && new URLSearchParams(location.search).get('quickadd')) {
    var qt = 0, qw = setInterval(function () {
      var J = API();
      if (J && J.data()) { clearInterval(qw); history.replaceState(null, '', location.pathname + location.hash); open('import'); }
      else if (++qt > 100) clearInterval(qw);
    }, 150);
  }
  if (want) {
    var tries = 0, wait = setInterval(function () {
      var J = API();
      if (J && J.data()) { clearInterval(wait); history.replaceState(null, '', location.pathname + location.hash); open('set', setFrom(want) || want); }
      else if (++tries > 100) clearInterval(wait);
    }, 150);
  }
  /* List for sale straight from a slab (the slab pop-up on My collection): the same listing step as after Quick add. */
  function sell(slabs) {
    var J = API(); if (!J || !J.data() || !slabs.length) return;
    open('import'); ov.querySelector('#jb-h').textContent = 'List for sale'; listStep(slabs, '');
  }
  window.JoninBulkUI = { open: open, sell: sell, parse: function (t) { return parse(t, 'NM'); }, ver: verFrom, short: short };
})();
