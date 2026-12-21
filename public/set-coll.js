/* Jonin set collection progress (Sets redesign, Dec 2026). One calculator for /sets/ and every /set/<id>/ page.

   Data: /set-checklist.json (built by pipeline/sets_build.py from the same function that counts the printings shown on the
   pages) and your own collection rows: collection_items when signed in (row-level security: only your rows come back),
   else the guest copy in this browser (localStorage jonin_guest_v1). Nothing personal is ever in the HTML, so the pages
   stay one public, cacheable copy for everyone.

   Rules:
   - Base set: a card counts once you have ANY printing or edition of it (qty > 0). Extra copies never count twice.
   - Master set: each printing x edition of each card counts once, if you have it. Rows saved with no edition, or with a
     printing the card doesn't list, still count for the base set but not for the master set (shown as a note).
   - 1st Edition / Unlimited / Foils: the master-set printings in that edition, or with a foil printing.
   - Sealed: sealed products Jonin lists for the set that you marked as had (collection_sealed), signed-in only.
   Every count is (owned eligible items) / (eligible items), so it can't pass 100%. */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.min.js';
  var clP = null, sbP = null;

  function hasSession() {
    try { for (var i = 0; i < localStorage.length; i++) if (/^sb-.*-auth-token$/.test(localStorage.key(i))) return true; } catch (_) {}
    return false;
  }
  function guestRows() {
    var out = [];
    try {
      var g = JSON.parse(localStorage.getItem('jonin_guest_v1') || '{}');
      (g.items || []).forEach(function (it) {
        var a = String(it[0]).split('|');
        if (a.length >= 4 && +it[1] > 0) out.push({ card_id: a[0], printing: a[1], edition: a[2] || '', kind: a[3], qty: +it[1] });
      });
    } catch (_) {}
    return out;
  }
  function client() {
    if (sbP) return sbP;
    sbP = new Promise(function (ok, no) {
      function go() { try { ok(window.supabase.createClient(SUPA, KEY)); } catch (x) { no(x); } }
      if (window.supabase) return go();
      var s = document.createElement('script'); s.src = SDK; s.onload = go; s.onerror = no; document.head.appendChild(s);
    });
    return sbP;
  }
  /* -> Promise<{who: 'member'|'guest'|null, rows: [...], sealed: [...]}> */
  function load(opts) {
    opts = opts || {};
    var guest = function () { var r = guestRows(); return { who: r.length ? 'guest' : null, rows: r, sealed: [] }; };
    if (!hasSession()) return Promise.resolve(guest());
    return client().then(function (sb) {
      return sb.auth.getSession().then(function (r) {
        if (!r.data.session) return guest();
        var q = sb.from('collection_items').select('card_id,printing,edition,kind,qty').gt('qty', 0);
        if (opts.set) q = q.like('card_id', opts.set + ':%');
        // Paged: Supabase returns at most 1,000 rows per request (Dec 17 2026).
        var mk = function () { var x = sb.from('collection_items').select('card_id,printing,edition,kind,qty').gt('qty', 0); if (opts.set) x = x.like('card_id', opts.set + ':%'); return x.order('card_id').order('printing').order('edition').order('kind'); };
        var all = function (i, acc) { return mk().range(i, i + 999).then(function (r) { if (r.error) return i ? { data: acc, error: null } : r; var d = r.data || []; acc = acc.concat(d); return d.length === 1000 && i < 60000 ? all(i + 1000, acc) : { data: acc, error: null }; }); };
        var jobs = [all(0, [])];
        if (opts.sealed && opts.sealed.length) jobs.push(sb.from('collection_sealed').select('product_id,kind,qty').in('product_id', opts.sealed).gt('qty', 0));
        return Promise.all(jobs).then(function (res) {
          if (res[0].error) throw res[0].error;
          return { who: 'member', rows: res[0].data || [], sealed: (res[1] && !res[1].error && res[1].data) || [] };
        });
      });
    }).catch(function () { return guest(); });
  }
  function checklist() {
    if (!clP) clP = fetch('/set-checklist.json', { credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error('checklist ' + r.status); return r.json(); })
      .then(function (cl) {
        cl.pidx = {}; cl.p.forEach(function (p, i) { cl.pidx[p] = i; });
        cl.eidx = {}; cl.e.forEach(function (x, i) { cl.eidx[x] = i; });
        cl.foil = {}; cl.f.forEach(function (i) { cl.foil[i] = 1; });
        return cl;
      });
    return clP;
  }
  /* Your rows -> what you own, keyed the checklist's way. */
  function index(cl, rows) {
    var ix = { have: new Map(), code: new Map(), want: new Set(), raw: new Map() };
    rows.forEach(function (r) {
      var q = +r.qty || 0;
      if (q <= 0) return;
      if (r.kind === 'want') { ix.want.add(r.card_id); return; }
      if (r.kind !== 'have') return;
      ix.have.set(r.card_id, (ix.have.get(r.card_id) || 0) + q);
      var p = cl.pidx[(cl.alias && cl.alias[r.printing]) || r.printing], e = cl.eidx[r.edition || ''];
      var code = p == null || e == null ? -1 : p * 3 + e;
      if (!ix.raw.has(r.card_id)) ix.raw.set(r.card_id, []);
      ix.raw.get(r.card_id).push(code);
      if (code >= 0) { var k = r.card_id + '|' + code; ix.code.set(k, (ix.code.get(k) || 0) + q); }
    });
    return ix;
  }
  function modeOf(cl, code) {
    var e = code % 3, m = ['master'];
    if (e === 1) m.push('first'); else if (e === 2) m.push('unl');
    if (cl.foil[(code / 3) | 0]) m.push('foil');
    return m;
  }
  /* One set: {base|first|unl|foil|master|sealed: {own, total}, miss: {mode: [card ids]}, loose: n, copies: n} */
  function setStats(cl, ix, sid, sealedRows) {
    var s = cl.sets[sid], z = function () { return { own: 0, total: 0 }; };
    var o = { base: z(), first: z(), unl: z(), foil: z(), master: z(), sealed: z(), miss: { base: [], first: [], unl: [], foil: [], master: [] }, loose: 0, copies: 0 };
    if (!s) return o;
    s.c.forEach(function (row) {
      var id = sid + ':' + row[0], has = ix.have.has(id), gap = {};
      o.base.total++;
      if (has) { o.base.own++; o.copies += ix.have.get(id); } else o.miss.base.push(id);
      var codes = row.slice(1), valid = {};
      codes.forEach(function (code) {
        valid[code] = 1;
        var own = ix.code.has(id + '|' + code);
        modeOf(cl, code).forEach(function (m) { o[m].total++; if (own) o[m].own++; else gap[m] = 1; });
      });
      Object.keys(gap).forEach(function (m) { o.miss[m].push(id); });
      if (has && (ix.raw.get(id) || []).some(function (c) { return !valid[c]; })) o.loose++;
    });
    var sp = s.sp || [], mine = {};
    (sealedRows || []).forEach(function (r) { if (r.kind === 'have' && +r.qty > 0) mine[r.product_id] = 1; });
    o.sealed.total = sp.length;
    o.sealed.own = sp.filter(function (id) { return mine[id]; }).length;
    return o;
  }
  function pct(a) { return a.total ? Math.floor(a.own / a.total * 1000) / 10 : 0; }   // floor: never 100% while one is missing
  function fmt(n) { return (+n).toLocaleString('en-US'); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var MODE_KEY = 'jonin_set_mode';
  function prefMode(def) { try { return localStorage.getItem(MODE_KEY) || def; } catch (_) { return def; } }
  function setPrefMode(m) { try { localStorage.setItem(MODE_KEY, m); } catch (_) {} }

  window.JoninColl = { hasSession: hasSession, guestRows: guestRows, load: load, checklist: checklist, index: index, setStats: setStats,
    pct: pct, fmt: fmt, esc: esc, prefMode: prefMode, setPrefMode: setPrefMode, modeOf: modeOf };

  /* ---------- set pages ---------- */
  var box = document.getElementById('progress');
  if (!box || !box.dataset.set) return;
  var SID = box.dataset.set, MODES = (box.dataset.modes || 'base').split(' ');
  var tiles = [].slice.call(document.querySelectorAll('#setgrid .tile[data-card]'));
  var NAMES = {}; tiles.forEach(function (t) { var n = t.querySelector('.tt'); NAMES[t.dataset.card] = n ? n.textContent : t.dataset.card; });
  var LABEL = { base: 'Base set', first: '1st Edition', unl: 'Unlimited', foil: 'Foils', master: 'Master set', sealed: 'Sealed' };
  var state = { cl: null, ix: null, st: null, who: null, mode: 'base' };
  var pm = prefMode('base'); state.mode = MODES.indexOf(pm) >= 0 && pm !== 'sealed' ? pm : 'base';

  function markTiles() {
    var miss = {}; (state.st.miss[state.mode] || state.st.miss.base).forEach(function (id) { miss[id] = 1; });
    tiles.forEach(function (t) {
      var id = t.dataset.card, q = state.ix.have.get(id) || 0;
      t.dataset.own = q ? '1' : '0'; t.dataset.qty = q; t.dataset.miss = miss[id] ? '1' : '0'; t.dataset.want = state.ix.want.has(id) ? '1' : '0';
      t.classList.toggle('owned', !!q);
      var b = t.querySelector('.tqty');
      if (q) { if (!b) { b = document.createElement('span'); b.className = 'tqty'; t.querySelector('.tart').appendChild(b); } b.textContent = '✓ ' + q; b.title = 'You have ' + q + (q === 1 ? ' copy' : ' copies'); }
      else if (b) b.remove();
    });
    if (window.joninSet) window.joninSet.apply();
  }
  function paint() {
    var st = state.st, ul = document.getElementById('cmodes');
    box.classList.add('on');
    document.getElementById('sc-cta').hidden = true;
    document.getElementById('sc-who').textContent = state.who === 'member' ? 'From your Jonin collection' : 'Saved on this device · sign up to keep it';
    [].forEach.call(ul.children, function (li) {
      var m = li.dataset.m, a = st[m], p = pct(a), done = a.total && a.own === a.total;
      if (m === 'sealed' && state.who !== 'member') { li.hidden = true; return; }
      // Audit cleanup (Dec 4): nothing from this set yet = one base-set line, not five empty 0% bars above the checklist.
      li.hidden = !st.base.own && m !== 'base';
      li.querySelector('.cm-n b').textContent = fmt(a.own);
      li.querySelector('.cm-p').textContent = done ? 'Complete' : p + '%';
      li.querySelector('.cm-bar i').style.width = Math.min(100, p) + '%';
      li.classList.toggle('done', !!done);
      var on = m === state.mode;
      li.classList.toggle('sel', on);
      if (m !== 'sealed') { li.tabIndex = 0; li.setAttribute('role', 'button'); li.setAttribute('aria-pressed', on); li.title = 'Use ' + LABEL[m] + ' for "missing"'; }
    });
    var missN = (st.miss[state.mode] || []).length, act = document.getElementById('sc-act');
    act.hidden = false;
    // Dec 7 2026: nothing from this set yet = one slim line (Your progress 0 / N · Start this set), not a big empty box.
    box.classList.toggle('zero', !st.base.own);
    if (!st.base.own) {
      act.innerHTML = '<a class="primary sm" href="/#set=' + encodeURIComponent(SID) + '">Start this set</a>' + quickAdd();
      var me0 = document.querySelector('.mine-only'); if (me0) me0.hidden = false;
      valueLine(); return;
    }
    act.innerHTML =
      (missN ? '<button type="button" class="primary sm" data-act="miss">Show my ' + missN + ' missing (' + esc(LABEL[state.mode]) + ')</button>'
             : '<span class="sc-done">' + esc(LABEL[state.mode]) + ' complete ✓</span>') +
      (missN ? '<button type="button" class="ghostbtn sm" data-act="copy">Copy missing list</button>' : '') +
      '<a class="ghostbtn sm" href="/#set=' + encodeURIComponent(SID) + '">Add cards you have</a>' + quickAdd() +
      (state.who === 'member' ? '<a class="ghostbtn sm" href="/#mine">My collection</a>' : '') +
      (st.loose ? '<p class="sc-note">' + st.loose + ' card' + (st.loose === 1 ? ' is' : 's are') + ' saved without an edition or with a printing this set doesn’t list: ' +
        'they count for the base set, not the master set. Open the card to pick its exact version.</p>' : '') +
      (st.copies > st.base.own ? '<p class="sc-note">' + fmt(st.copies) + ' copies in all; extra copies of a card count once.</p>' : '');
    var me = document.querySelector('.mine-only'); if (me) me.hidden = false;
    [].forEach.call(document.querySelectorAll('.mine-opt'), function (o) { o.hidden = false; o.disabled = false; });
    valueLine();
  }
  /* Set binder (Dec 21 2026): the whole set as a grid, missing cards greyed out (public/binder.js).
     Bulk add (Dec 5 2026): opens the set's checklist on My collection (public/bulk-add.js). */
  function quickAdd() { return '<a class="ghostbtn sm" href="/?binder=' + encodeURIComponent(SID) + '#mine" data-jt="binder-set-click">Open set binder</a>' +
    '<a class="ghostbtn sm" href="/?addset=' + encodeURIComponent(SID) + '#mine" data-jt="bulk-set-click">Quick-add from checklist</a>'; }
  function valueLine() {
    var el = document.getElementById('myvalue');
    if (!el) return;
    var own = [0, 0, 0, 0], miss = [0, 0, 0, 0];   // lo, hi, priced, all
    tiles.forEach(function (t) {
      var b = t.dataset.own === '1' ? own : miss, lo = t.dataset.pl, hi = t.dataset.px;
      b[3]++; if (hi !== '' && hi != null) { b[0] += +lo || +hi; b[1] += +hi; b[2]++; }
    });
    var money = function (v) { return '$' + Math.round(v).toLocaleString('en-US'); };
    var part = function (b, what) {
      return b[2] ? '<div><b>' + money(b[0]) + '–' + money(b[1]) + '</b><span>' + what + ': ' + b[2] + ' of ' + b[3] + ' cards have price data' +
        (b[2] < b[3] ? ' (the rest aren’t counted)' : '') + '</span></div>' : '';
    };
    var h = part(own, 'Cards you have') + part(miss, 'Cards you’re missing');
    if (!h) return;
    el.innerHTML = '<h3>Your copies (base set, typical raw copies)</h3><div class="sval">' + h + '</div>';
    el.hidden = false;
  }
  function choose(m) {
    if (!state.st || MODES.indexOf(m) < 0 || m === 'sealed') return;
    state.mode = m; setPrefMode(m); markTiles(); paint();
  }
  box.addEventListener('click', function (e) {
    var li = e.target.closest('#cmodes li[data-m]'); if (li) return choose(li.dataset.m);
    var a = e.target.closest('[data-act]'); if (!a) return;
    if (a.dataset.act === 'miss' && window.joninSet) { window.joninSet.filter('own', 'miss'); document.getElementById('cards').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    if (a.dataset.act === 'copy') {
      var txt = state.st.miss[state.mode].map(function (id) { return id.split(':')[1] + ' ' + (NAMES[id] || ''); }).join('\n');
      var done = function () { a.textContent = 'Copied ✓'; setTimeout(function () { a.textContent = 'Copy missing list'; }, 1800); };
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, function () { window.prompt('Missing cards', txt); });
      else window.prompt('Missing cards', txt);
    }
  });
  box.addEventListener('keydown', function (e) { var li = e.target.closest('#cmodes li[data-m]'); if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); choose(li.dataset.m); } });

  /* Printings view: every printing x edition, with what you have. Built on demand from the checklist. */
  var pf = { ed: '', foil: '', own: '' };
  function renderPrints() {
    var host = document.getElementById('prints');
    if (!host) return;
    checklist().then(function (cl) {
      var s = cl.sets[SID]; if (!s) return;
      var shown = {}; tiles.forEach(function (t) { if (!t.classList.contains('fout')) shown[t.dataset.card] = t; });
      var rows = '', n = 0, own = 0;
      s.c.forEach(function (r) {
        var id = SID + ':' + r[0], t = shown[id]; if (!t) return;
        r.slice(1).forEach(function (code) {
          var p = cl.p[(code / 3) | 0], ed = cl.e[code % 3], q = state.ix ? state.ix.code.get(id + '|' + code) || 0 : null;
          if (pf.ed && ed !== pf.ed) return;
          if (pf.foil === '1' && !cl.foil[(code / 3) | 0]) return;
          if (pf.own === 'have' && !q) return;
          if (pf.own === 'miss' && q) return;
          n++; if (q) own++;
          rows += '<tr class="' + (q ? 'own' : '') + '"><td>' + esc(r[0]) + '</td><td><a href="' + t.getAttribute('href') + '">' + esc(NAMES[id]) + '</a></td><td>' + esc(p) +
            '</td><td>' + esc(ed || '—') + '</td><td>' + (q == null ? '' : q ? '✓ ' + q : '<span class="pmiss">Missing</span>') + '</td></tr>';
        });
      });
      var opt = function (k, v, l) { return '<option value="' + v + '"' + (pf[k] === v ? ' selected' : '') + '>' + l + '</option>'; };
      host.innerHTML = '<div class="pbar"><select data-pf="ed" aria-label="Edition">' + opt('ed', '', 'Both editions') + opt('ed', '1st Edition', '1st Edition') + opt('ed', 'Unlimited', 'Unlimited') + '</select>' +
        '<select data-pf="foil" aria-label="Foil">' + opt('foil', '', 'All printings') + opt('foil', '1', 'Foils only') + '</select>' +
        (state.ix ? '<select data-pf="own" aria-label="Owned">' + opt('own', '', 'Owned and missing') + opt('own', 'have', 'Owned') + opt('own', 'miss', 'Missing') + '</select>' : '') +
        '<span class="mt0">' + fmt(n) + ' printings' + (state.ix ? ' · you have ' + fmt(own) : '') + '</span></div>' +
        '<div class="ptw"><table class="ptab"><thead><tr><th scope="col">No.</th><th scope="col">Card</th><th scope="col">Printing</th><th scope="col">Edition</th><th scope="col">' + (state.ix ? 'You' : '') + '</th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="5">No printings match.</td></tr>') + '</tbody></table></div>' +
        '<p class="mt0">The master set counts each of these once. Printings come from Jonin’s card list; if one is missing, <button type="button" class="linkbtn" data-fb>tell us</button>.</p>';
    });
  }
  document.addEventListener('change', function (e) { var k = e.target.getAttribute('data-pf'); if (k) { pf[k] = e.target.value; renderPrints(); } });
  document.addEventListener('joninprints', renderPrints);

  // Quick add on the tiles (tile-qa.js, Dec 7 2026) fires "jonincoll" after each save: recount from your rows.
  document.addEventListener('jonincoll', function () { refresh(); });
  if (!hasSession() && !guestRows().length) return;   // nothing to show: keep the static sign-up line, load nothing
  refresh();
  function refresh() { checklist().then(function (cl) {
    var sp = (cl.sets[SID] && cl.sets[SID].sp) || [];
    return load({ set: SID, sealed: sp }).then(function (res) {
      if (!res.who) return;
      state.cl = cl; state.who = res.who; state.ix = index(cl, res.rows); state.st = setStats(cl, state.ix, SID, res.sealed);
      markTiles(); paint();
      if (location.hash === '#missing' && window.joninSet) { window.joninSet.filter('own', 'miss'); var c = document.getElementById('cards'); if (c) c.scrollIntoView({ block: 'start' }); }
      var pv = document.getElementById('prints'); if (pv && !pv.hidden) renderPrints();
    });
  }).catch(function () {}); }
})();
