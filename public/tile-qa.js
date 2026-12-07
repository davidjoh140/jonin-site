/* Quick add on card tiles, set pages (/set/<id>/) and character pages (/character/<slug>/) (David, Dec 7 2026).
   Same buttons as the homepage grid (home.js qaHtml) and the sealed catalog: ＋ collection, ♡ want, on the card image.
   Hidden until you hover a tile on a computer, always shown on phones/touch.
   - ＋ opens a small menu of that card's versions (printing x edition, from /set-checklist.json, the same list the set
     progress counts) and adds 1 Near Mint copy of the one you pick. Tapping again adds another (+1). Undo in the toast.
     A card with only one version saves in one tap.
   - ♡ uses the same menu and toggles that version on your wants.
   Saves straight to collection_items with your own session (row level security: own rows only), the same row the card
   page editor writes, then tells set-coll.js / set-progress.js to recount (event "jonincoll").
   PLACEHOLDERS for David: signed-out taps go to the sign-up page (/#signup), like the sealed catalog; new copies are
   Near Mint; quick adds here don't run the homepage's milestone/scroll check (that runs next time you open the homepage). */
(function () {
  'use strict';
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.min.js';
  var tiles = [].slice.call(document.querySelectorAll('a.tile[data-card]'));
  if (!tiles.length) return;
  var IDS = [], seen = {};
  tiles.forEach(function (t) { var id = t.dataset.card; if (!seen[id]) { seen[id] = 1; IDS.push(id); } });
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var QAI = {
    have: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    want: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="var(--qf,none)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'
  };
  var css = '.tqa{position:absolute;left:0;top:0;width:100%;aspect-ratio:5/7;pointer-events:none;z-index:2}' +
    '.tqa .qa3{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);display:flex;gap:6px;transition:opacity .15s}' +
    '.tqa .qab{all:unset;pointer-events:auto;box-sizing:border-box;width:34px;height:34px;border-radius:999px;display:grid;place-items:center;cursor:pointer;background:color-mix(in srgb,var(--deep,#110E0C) 88%,transparent);border:1px solid var(--edge,#3A332B);color:var(--ink,#F7F1E3)}' +
    '.tqa .qab svg{width:17px;height:17px}.tqa .qab:hover{border-color:var(--acc2,#F08A5D);color:var(--acc2,#F08A5D)}.tqa .qab:focus-visible{outline:2px solid var(--acc2,#F08A5D);outline-offset:2px}' +
    '.tqa .qab[data-qa=have][aria-pressed=true]{color:#7ee2a8;border-color:#2f6b4a}.tqa .qab[data-qa=want][aria-pressed=true]{color:#ff9db0;border-color:#6b2f3c;--qf:#ff9db0}' +
    '@media (hover:hover) and (pointer:fine){.tqa .qa3{opacity:0}.tile:hover .tqa .qa3,.tile:focus-within .tqa .qa3,.tqa .qa3:focus-within{opacity:1}}' +
    '@media (max-width:420px){.tqa .qab{width:30px;height:30px}.tqa .qab svg{width:15px;height:15px}.tqa .qa3{gap:4px;bottom:6px}}' +
    '#setgrid.lv .tqa{display:none}' +   // compact list view: rows are too short for the buttons
    '.qamenu{position:fixed;z-index:960;background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B);border-radius:12px;padding:6px;min-width:200px;max-width:min(92vw,300px);box-shadow:0 16px 32px -12px rgba(0,0,0,.7);display:grid;gap:2px}' +
    '.qamenu p{margin:4px 8px 6px;font-size:12px;font-weight:700;color:var(--mute,#BDB2A2)}' +
    '.qamenu button{all:unset;cursor:pointer;padding:9px 10px;border-radius:8px;font:600 14px Inter,sans-serif;color:var(--ink,#F7F1E3)}' +
    '.qamenu button:hover,.qamenu button:focus-visible{background:color-mix(in srgb,var(--acc,#E0603F) 14%,transparent)}.qamenu b{color:var(--acc2,#F08A5D);font-weight:700}' +
    '.qamenu a{padding:8px 10px;font-size:13px;color:var(--mute,#BDB2A2);text-decoration:none}.qamenu a:hover{color:var(--acc2,#F08A5D)}' +
    '.qatoast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:970;display:flex;align-items:center;gap:12px;max-width:min(92vw,520px);padding:12px 14px;border-radius:12px;background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B);color:var(--ink,#F7F1E3);font:14px Inter,sans-serif;box-shadow:0 16px 32px -12px rgba(0,0,0,.7)}' +
    '.qatoast button{all:unset;cursor:pointer;color:var(--acc2,#F08A5D);font-weight:600}.qatoast .x{color:var(--mute,#BDB2A2);font-size:18px;line-height:1}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  var sb = null, me = null, mine = null, busy = {}, clP = null, booting = null;
  var key = function (id, p, e, k) { return id + '|' + p + '|' + e + '|' + k; };
  function hasSession() {
    try { for (var i = 0; i < localStorage.length; i++) if (/^sb-.*-auth-token$/.test(localStorage.key(i))) return true; } catch (_) {}
    return false;
  }
  function qtyOf(id, kind) { var n = 0; if (!mine) return 0; Object.keys(mine).forEach(function (k) { var a = k.split('|'); if (a[0] === id && a[3] === kind) n += mine[k].qty; }); return n; }

  /* ---------- buttons ---------- */
  function paint(t) {
    var id = t.dataset.card, h = qtyOf(id, 'have'), w = qtyOf(id, 'want'), nm = (t.querySelector('.tt') || {}).textContent || id;
    var b = function (k, on, l) { return '<button type="button" class="qab" data-qa="' + k + '" aria-pressed="' + on + '" aria-label="' + esc(l + ': ' + nm) + '" title="' + esc(l) + '">' + QAI[k] + '</button>'; };
    var html = '<span class="qa3">' + b('have', !!h, h ? 'In your collection (' + h + '). Add another' : 'Add to collection') + b('want', !!w, w ? 'On your wants' : 'Add to wants') + '</span>';
    var box = t.querySelector('.tqa');
    if (!box) { box = document.createElement('span'); box.className = 'tqa'; t.appendChild(box); }
    box.innerHTML = html;
  }
  function paintAll() { tiles.forEach(paint); }
  paintAll();

  /* ---------- versions (printing x edition) ---------- */
  function checklist() {
    if (!clP) clP = fetch('/set-checklist.json', { credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error('checklist'); return r.json(); });
    return clP;
  }
  function versions(id) {
    return checklist().then(function (cl) {
      var i = id.indexOf(':'), s = cl.sets[id.slice(0, i)], n = id.slice(i + 1), row = null;
      if (s) for (var j = 0; j < s.c.length; j++) if (s.c[j][0] === n) { row = s.c[j]; break; }
      var out = row ? row.slice(1).map(function (code) { return [cl.p[(code / 3) | 0], cl.e[code % 3]]; }) : [];
      return out.length ? out : [['Normal', '']];
    }).catch(function () { return [['Normal', '']]; });
  }

  /* ---------- your rows ---------- */
  function boot() {
    if (booting) return booting;
    booting = new Promise(function (ok) {
      if (!hasSession()) return ok(false);
      function go() {
        try { sb = window.supabase.createClient(SUPA, KEY); } catch (_) { return ok(false); }
        sb.auth.getSession().then(function (r) {
          var s = r.data && r.data.session; if (!s) return ok(false);
          me = s.user.id;
          sb.from('collection_items').select('card_id,printing,edition,kind,qty,conds').in('card_id', IDS).gt('qty', 0).limit(20000).then(function (q) {
            if (q.error) return ok(false);
            mine = {};
            (q.data || []).forEach(function (x) { mine[key(x.card_id, x.printing, x.edition || '', x.kind)] = { qty: +x.qty, conds: x.conds || [] }; });
            paintAll(); ok(true);
          }, function () { ok(false); });
        }, function () { ok(false); });
      }
      if (window.supabase) go();
      else { var sc = document.createElement('script'); sc.src = LIB; sc.onload = go; sc.onerror = function () { ok(false); }; document.head.appendChild(sc); }
    });
    return booting;
  }
  if (hasSession()) boot();

  function save(id, p, e, kind, qty) {
    var k = key(id, p, e, kind), before = mine[k] ? { qty: mine[k].qty, conds: mine[k].conds.slice() } : null;
    if (qty > 0) {
      var conds = before ? before.conds.slice(0, qty) : [];
      while (conds.length < qty) conds.push('NM');
      mine[k] = { qty: qty, conds: conds };
    } else delete mine[k];
    busy[id] = 1; tiles.forEach(function (t) { if (t.dataset.card === id) paint(t); });
    var row = { user_id: me, card_id: id, printing: p, edition: e, kind: kind, qty: qty, updated_at: new Date().toISOString() };
    if (kind === 'have') row.conds = mine[k].conds;
    var req = qty > 0 ? sb.from('collection_items').upsert(row)
      : sb.from('collection_items').delete().match({ user_id: me, card_id: id, printing: p, edition: e, kind: kind });
    return req.then(function (r) {
      if (r.error) throw r.error;
      document.dispatchEvent(new CustomEvent('jonincoll', { detail: { card: id } }));
      return true;
    }).catch(function () {
      if (before) mine[k] = before; else delete mine[k];
      toast("Couldn't save that. Check your connection and try again.");
      return false;
    }).then(function (ok) { delete busy[id]; tiles.forEach(function (t) { if (t.dataset.card === id) paint(t); }); return ok; });
  }
  function act(id, kind, p, e) {
    var k = key(id, p, e, kind), before = mine[k] ? mine[k].qty : 0, label = esc(p) + (e ? ' · ' + esc(e) : '');
    if (kind === 'have') {
      save(id, p, e, 'have', before + 1).then(function (ok) {
        if (ok) toast('Added to your collection: ' + label + (before ? ' (now ' + (before + 1) + ')' : ''), function () { save(id, p, e, 'have', before); });
      });
    } else {
      var on = !before;
      save(id, p, e, 'want', on ? 1 : 0).then(function (ok) {
        if (ok) toast((on ? 'Added to your wants: ' : 'Removed from your wants: ') + label, function () { save(id, p, e, 'want', on ? 0 : 1); });
      });
    }
    if (window.jtrack) try { window.jtrack('tile-quick', { kind: kind, card: id, page: location.pathname.split('/')[1] }); } catch (_) {}
  }

  /* ---------- menu + toast ---------- */
  function menuClose() { [].forEach.call(document.querySelectorAll('.qamenu'), function (x) { x.remove(); }); }
  function menu(btn, t, kind, vs) {
    menuClose();
    var id = t.dataset.card, r = btn.getBoundingClientRect(), m = document.createElement('div');
    m.className = 'qamenu'; m.setAttribute('role', 'menu');
    m.innerHTML = '<p>' + (kind === 'have' ? 'Which one do you have?' : 'Which one do you want?') + '</p>' + vs.map(function (v, j) {
      var x = mine[key(id, v[0], v[1], kind)], n = x ? x.qty : 0;
      return '<button type="button" role="menuitem" data-qm="' + j + '">' + esc(v[0]) + (v[1] ? ' · ' + esc(v[1]) : '') +
        (kind === 'want' && n ? ' <b>♥</b>' : '') + (kind === 'have' && n ? ' <b>✓ ' + n + '</b>' : '') + '</button>';
    }).join('') + '<a href="' + esc(t.getAttribute('href')) + '">More on the card page →</a>';
    document.body.appendChild(m);
    var mw = m.offsetWidth, mh = m.offsetHeight;
    m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.left + r.width / 2 - mw / 2)) + 'px';
    m.style.top = (r.bottom + 6 + mh > innerHeight ? Math.max(8, r.top - mh - 6) : r.bottom + 6) + 'px';
    m.addEventListener('click', function (e) { var x = e.target.closest('[data-qm]'); if (!x) return; var v = vs[+x.dataset.qm]; menuClose(); act(id, kind, v[0], v[1]); });
    setTimeout(function () { var f = m.querySelector('[data-qm]'); if (f) f.focus(); }, 0);
  }
  function toast(msg, undo) {
    [].forEach.call(document.querySelectorAll('.qatoast'), function (x) { x.remove(); });
    var t = document.createElement('div'); t.className = 'qatoast'; t.setAttribute('role', 'status');
    t.innerHTML = '<span>' + msg + '</span>' + (undo ? '<button type="button" class="u">Undo</button>' : '') + '<button type="button" class="x" aria-label="Dismiss">×</button>';
    if (undo) t.querySelector('.u').onclick = function () { t.remove(); undo(); };
    t.querySelector('.x').onclick = function () { t.remove(); };
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 6000);
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') menuClose(); });
  window.addEventListener('scroll', menuClose, { passive: true });

  // Capture phase: the buttons sit inside the card link, so stop the link from opening.
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.tqa .qab');
    if (!b) { if (!e.target.closest('.qamenu')) menuClose(); return; }
    e.preventDefault(); e.stopPropagation();
    var t = b.closest('a.tile[data-card]'), kind = b.getAttribute('data-qa'); if (!t) return;
    if (document.querySelector('.qamenu')) return menuClose();
    if (!hasSession()) { location.href = '/#signup'; return; }
    var id = t.dataset.card; if (busy[id]) return;
    Promise.all([boot(), versions(id)]).then(function (r) {
      if (!r[0] || !me || !mine) { location.href = '/#signup'; return; }
      var vs = r[1];
      if (vs.length === 1) act(id, kind, vs[0][0], vs[0][1]); else menu(b, t, kind, vs);
    });
  }, true);
})();
