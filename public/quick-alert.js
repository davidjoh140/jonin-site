/* Quick alert popup (David, 2026-12-01): set a want-list alert without leaving the page.
   Used on card pages (🔔 Alert under the scan, and the "Alert me" links in Available to buy) and on the homepage card
   grid (the 🔔 on each card). Any element with data-qalert="<card id>" opens it.

   The popup asks only the common things: version, edition, raw or graded (each with an Either choice) and a max price.
   "More filters" opens the full editor on /alerts/ (grader, lowest grade, condition, listing type, min price).
   Editing an existing alert keeps its other filters as they are. Saves through the same my_alert_save RPC as /alerts/.

   Signed out: prompts to sign up (the homepage's own sign-up box when there is one, else /#signup, coming back here after).
   Signed in but not in Jonin Club: the Club pitch, with Join going to /club/ for this card.

   window.JoninQA.open(cardId, card) — card is optional {name, n, v: [versions], ed: [editions], th}; without it the
   popup reads /alerts-cards.json (the same small card list /alerts/ uses).
   window.JoninQA.has(cardId) — true once the member's alerts are loaded and one is on for this card.
   Fires a 'jonin:alerts' event on document whenever the member's alerts change (detail: {ids: {cardId: count}}).
   window.JoninQA.signup — the homepage sets this to open its own sign-up box. */
(function () {
  if (window.JoninQA) return;
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var TK = 'sb-cfzpayanhvvqtkuqfgof-auth-token';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function session() { var s = null; try { s = JSON.parse(localStorage.getItem(TK) || 'null'); } catch (_) {} if (s && s.currentSession) s = s.currentSession; return s && s.access_token && s.user && (!s.expires_at || s.expires_at * 1000 > Date.now()) ? s : null; }
  function rpc(name, body) {
    var s = session();
    return fetch(SUPA + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + (s ? s.access_token : KEY), 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = t ? JSON.parse(t) : null; } catch (_) {} if (!r.ok) throw new Error((j && j.message) || ('error ' + r.status)); return j; }); });
  }
  function money(n) { return n == null || n === '' ? '' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function track(n, d) { if (window.jtrack) try { jtrack(n, d || {}); } catch (_) {} }

  /* ---------- the member's state, loaded once per page ---------- */
  // my_alerts is a plain read (empty for non-members), so it runs on page load to mark cards that already have an alert.
  // my_alert_prefs (Club check + where alerts go) also creates the settings row, so it only runs when the popup opens.
  var PREFS = null, ALERTS = null, A_P = null, P_P = null;
  function loadAlerts(force) {
    if (!session()) return Promise.resolve([]);
    if (A_P && !force) return A_P;
    A_P = rpc('my_alerts').then(function (d) { ALERTS = (d && d.alerts) || []; fire(); return ALERTS; })
      .catch(function (e) { A_P = null; throw e; });
    return A_P;
  }
  function load(force) {
    if (!session()) return Promise.resolve(null);
    P_P = (!force && P_P) || rpc('my_alert_prefs').then(function (p) { PREFS = p || {}; return PREFS; }).catch(function (e) { P_P = null; throw e; });
    return Promise.all([P_P, loadAlerts(force)]).then(function (r) { return r[0]; });
  }
  function counts() { var o = {}; (ALERTS || []).forEach(function (a) { if (a.active) o[a.card_id] = (o[a.card_id] || 0) + 1; }); return o; }
  function fire() { try { document.dispatchEvent(new CustomEvent('jonin:alerts', { detail: { ids: counts() } })); } catch (_) {} }

  /* ---------- card names, versions and editions ---------- */
  var CARDS = null, CARDS_P = null;
  function cardInfo(id, given) {
    if (given && given.name) return Promise.resolve(given);
    if (CARDS) return Promise.resolve(CARDS[id] || { name: id, n: '', v: [], ed: [] });
    CARDS_P = CARDS_P || fetch('/alerts-cards.json').then(function (r) { return r.json(); }).then(function (d) {
      CARDS = {};
      (d.cards || []).forEach(function (x) { var t = x[5] || ''; CARDS[x[0] + ':' + x[1]] = { n: x[1], name: x[2], v: x[3] || [], ed: x[4] || [], th: t ? (/^https?:/.test(t) ? t : d.th + t) : '' }; });
    }).catch(function () { CARDS = {}; });
    return CARDS_P.then(function () { return CARDS[id] || { name: id, n: '', v: [], ed: [] }; });
  }

  /* ---------- styles (shared by card pages and the homepage) ---------- */
  function css() {
    if (document.getElementById('qa-css')) return;
    var s = document.createElement('style'); s.id = 'qa-css';
    s.textContent =
      '.qa-dlg{border:1px solid var(--edge,#3A3046);border-radius:16px;background:var(--panel,#241E2D);color:var(--ink,#FFF4E6);padding:0;width:min(420px,94vw);max-height:90vh;overflow:auto;font:400 14px Inter,sans-serif}' +
      '.qa-dlg::backdrop{background:rgba(10,6,14,.6)}' +
      '.qa-hd{display:flex;gap:12px;align-items:center;padding:16px 16px 4px}.qa-hd img{width:40px;height:56px;object-fit:cover;border-radius:4px;background:var(--art,#221C2A);flex:none}' +
      '.qa-hd h2{font:700 18px "Baloo 2",sans-serif;margin:0;line-height:1.15}.qa-hd small{display:block;color:var(--mute,#B8AEA6);font-size:12.5px}' +
      '.qa-x{margin-left:auto;align-self:flex-start;background:none;border:0;color:var(--mute,#B8AEA6);font-size:22px;line-height:1;cursor:pointer;padding:4px 6px;border-radius:8px}.qa-x:hover{color:var(--ink,#FFF4E6)}' +
      '.qa-bd{padding:8px 16px 16px}.qa-lbl{display:block;font-weight:700;font-size:12.5px;color:var(--mute,#B8AEA6);margin:12px 0 6px;text-transform:uppercase;letter-spacing:.04em}' +
      '.qa-chips{display:flex;flex-wrap:wrap;gap:6px}.qa-chip{border:1px solid var(--line,#352C40);background:none;color:var(--ink,#FFF4E6);border-radius:999px;padding:7px 12px;font:600 13.5px Inter,sans-serif;cursor:pointer;min-height:36px}' +
      '.qa-chip[aria-pressed=true]{background:var(--acc,#F57C00);border-color:var(--acc,#F57C00);color:#1B1622}.qa-chip:focus-visible,.qa-btn:focus-visible{outline:2px solid var(--acc2,#FF9A3D);outline-offset:2px}' +
      '.qa-pr{display:flex;align-items:center;gap:6px}.qa-pr input{width:120px;background:var(--deep,#17121D);border:1px solid var(--line,#352C40);color:var(--ink,#FFF4E6);border-radius:10px;padding:9px 10px;font:500 15px Inter,sans-serif}' +
      '.qa-act{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:16px}' +
      '.qa-btn{border:1px solid var(--line,#352C40);background:none;color:var(--ink,#FFF4E6);border-radius:10px;padding:10px 14px;font:700 14px Inter,sans-serif;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;min-height:42px}' +
      '.qa-btn.pri{background:var(--acc,#F57C00);border-color:var(--acc,#F57C00);color:#1B1622}.qa-btn:disabled{opacity:.6;cursor:default}' +
      '.qa-more{color:var(--acc2,#FF9A3D);font-weight:600;font-size:13.5px;margin-left:auto}' +
      '.qa-msg{margin:10px 0 0;font-size:13px;color:var(--mute,#B8AEA6)}.qa-err{color:#ff8b8b}' +
      '.qa-have{margin:4px 0 0;padding:0;list-style:none;display:grid;gap:6px}.qa-have li{display:flex;gap:8px;align-items:center;border:1px solid var(--line,#352C40);border-radius:10px;padding:8px 10px;font-size:13.5px}' +
      '.qa-have li span{flex:1;min-width:0}.qa-have li.off span{opacity:.55}.qa-have button{background:none;border:0;color:var(--acc2,#FF9A3D);font:600 13px Inter,sans-serif;cursor:pointer;padding:4px}' +
      '.qa-p{margin:6px 0 0;line-height:1.5}.qa-ok{font:700 16px "Baloo 2",sans-serif;margin:4px 0 0}' +
      '@media (max-width:560px){.qa-dlg{width:100vw;max-width:100vw;margin:auto 0 0;border-radius:16px 16px 0 0;max-height:88vh}}';
    document.head.appendChild(s);
  }

  /* ---------- the popup ---------- */
  var dlg = null, CUR = null;
  function box() {
    if (dlg) return dlg;
    css();
    dlg = document.createElement('dialog'); dlg.className = 'qa-dlg'; dlg.setAttribute('aria-labelledby', 'qa-h');
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    document.body.appendChild(dlg);
    return dlg;
  }
  function show() { var d = box(); if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); } }
  function head(c, sub) {
    return '<div class="qa-hd">' + (c.th ? '<img src="' + esc(c.th) + '" alt="" width="40" height="56">' : '') +
      '<div><h2 id="qa-h">' + esc(c.name || 'Alert') + '</h2><small>' + esc(sub || (c.n ? c.n : '')) + '</small></div>' +
      '<button type="button" class="qa-x" aria-label="Close" data-qx>×</button></div>';
  }
  function paint(html) { var d = box(); d.innerHTML = html; var x = d.querySelector('[data-qx]'); if (x) x.onclick = function () { d.close(); }; }

  function summary(a) {
    var p = [];
    p.push(a.printings && a.printings.length ? a.printings.join(' / ') : 'Any version');
    if (a.editions && a.editions.length) p.push(a.editions.join(' / '));
    if (a.graded === true) p.push('Graded' + (a.graders && a.graders.length ? ' ' + a.graders.join('/') : '') + (a.min_grade ? ' ' + a.min_grade + '+' : ''));
    else if (a.graded === false) p.push('Raw' + (a.conditions && a.conditions.length ? ' ' + a.conditions.join('/') : ''));
    if (a.min_price != null && a.max_price != null) p.push(money(a.min_price) + '–' + money(a.max_price));
    else if (a.max_price != null) p.push('Under ' + money(a.max_price));
    else if (a.min_price != null) p.push('Over ' + money(a.min_price));
    return p.join(' · ');
  }
  // An alert the quick form can show without losing anything: at most one version and one edition picked.
  function quickable(a) { return !(a.printings && a.printings.length > 1) && !(a.editions && a.editions.length > 1); }

  function chips(name, opts, val) {
    return '<div class="qa-chips" role="group" data-g="' + name + '">' + opts.map(function (o) {
      return '<button type="button" class="qa-chip" data-v="' + esc(o[0]) + '" aria-pressed="' + (o[0] === val) + '">' + esc(o[1]) + '</button>';
    }).join('') + '</div>';
  }
  function picked(name) { var b = dlg.querySelector('[data-g="' + name + '"] [aria-pressed=true]'); return b ? b.dataset.v : ''; }

  function fullLink(id) { return '/alerts/?add=' + encodeURIComponent(id); }

  function signedOut(id, c) {
    paint(head(c, 'Get pinged when one is listed') + '<div class="qa-bd">' +
      '<p class="qa-p">Make a free Jonin account to save cards and set alerts. Alerts are free too, and ping you on the site, by Discord DM or by email the minute a matching copy is listed on eBay.</p>' +
      '<div class="qa-act"><button type="button" class="qa-btn pri" data-qup>Sign up free</button><button type="button" class="qa-btn" data-qin>Sign in</button></div></div>');
    var go = function (mode) {
      track('quick-alert-signup', { card: id, mode: mode });
      dlg.close();
      if (typeof window.JoninQA.signup === 'function') { window.JoninQA.signup(mode); return; }
      try { localStorage.setItem('jnext', JSON.stringify({ p: location.pathname + location.search, t: Date.now() })); } catch (_) {}
      location.href = '/#' + (mode === 'in' ? 'signin' : 'signup');
    };
    dlg.querySelector('[data-qup]').onclick = function () { go('up'); };
    dlg.querySelector('[data-qin]').onclick = function () { go('in'); };
  }

  function notClub(id, c) {
    paint(head(c, 'Get pinged when one is listed') + '<div class="qa-bd">' +
      '<p class="qa-p"><b>Alerts are part of Jonin Club, free with your account.</b> Pick the version, edition, grade and price you want, and get pinged on the site, by Discord DM or by email the moment one is listed.</p>' +
      '<div class="qa-act"><a class="qa-btn pri" href="/club/?card=' + encodeURIComponent(id) + '&name=' + encodeURIComponent(c.name || '') + '#join" data-jt="alerts-join">See Jonin Club</a><a class="qa-btn" href="/club/">What’s included</a></div></div>');
  }

  // The form. a = the alert being edited (null for a new one).
  function form(id, c, a) {
    var mine = (ALERTS || []).filter(function (x) { return x.card_id === id; });
    var vers = (c.v || []).slice(), eds = (c.ed || []).filter(Boolean);
    a = a || null;
    var pv = a && a.printings && a.printings[0] || '', pe = a && a.editions && a.editions[0] || '';
    if (pv && vers.indexOf(pv) < 0) vers.push(pv);
    if (pe && eds.indexOf(pe) < 0) eds.push(pe);
    var g = a ? (a.graded === true ? 'slab' : a.graded === false ? 'raw' : '') : '';
    var others = mine.filter(function (x) { return !a || x.id !== a.id; });
    var list = others.length ? '<span class="qa-lbl">Your alerts on this card</span><ul class="qa-have">' + others.map(function (x) {
      return '<li class="' + (x.active ? '' : 'off') + '"><span>' + (x.active ? '🔔 ' : 'Off · ') + esc(summary(x)) + '</span>' +
        (quickable(x) ? '<button type="button" data-qedit="' + x.id + '">Edit</button>' : '<a class="qa-more" style="margin:0" href="' + fullLink(id) + '">Edit</a>') +
        '<button type="button" data-qdel="' + x.id + '">Delete</button></li>';
    }).join('') + '</ul>' + (a ? '' : '<span class="qa-lbl" style="margin-top:16px">Add another</span>') : '';
    paint(head(c, a ? 'Edit alert' : 'Alert me when one is listed') + '<div class="qa-bd">' + list +
      (vers.length > 1 ? '<span class="qa-lbl">Version</span>' + chips('pr', [['', 'Either']].concat(vers.map(function (v) { return [v, v]; })), pv) : '') +
      (eds.length > 1 ? '<span class="qa-lbl">Edition</span>' + chips('ed', [['', 'Either']].concat(eds.map(function (v) { return [v, v]; })), pe) : '') +
      '<span class="qa-lbl">Raw or graded</span>' + chips('gr', [['', 'Either'], ['raw', 'Raw'], ['slab', 'Graded']], g) +
      '<span class="qa-lbl">Max price <span style="text-transform:none;letter-spacing:0;font-weight:500">(optional)</span></span><div class="qa-pr"><input id="qa-max" type="number" min="0" step="1" inputmode="decimal" placeholder="Any price" aria-label="Max price" value="' + (a && a.max_price != null ? esc(a.max_price) : '') + '"></div>' +
      '<div class="qa-act"><button type="button" class="qa-btn pri" id="qa-save">' + (a ? 'Save' : 'Turn on alert') + '</button>' +
      (a ? '<button type="button" class="qa-btn" data-qback>Cancel</button>' : '') +
      '<a class="qa-more" href="' + fullLink(id) + '" data-jt="alerts-click">More filters →</a></div>' +
      '<p class="qa-msg" id="qa-msg" role="alert"></p></div>');
    dlg.querySelectorAll('.qa-chips').forEach(function (grp) {
      grp.querySelectorAll('.qa-chip').forEach(function (b) {
        b.onclick = function () { grp.querySelectorAll('.qa-chip').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); };
      });
    });
    dlg.querySelectorAll('[data-qedit]').forEach(function (b) { b.onclick = function () { form(id, c, mine.filter(function (x) { return x.id === +b.dataset.qedit; })[0]); }; });
    dlg.querySelectorAll('[data-qdel]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('Delete this alert?')) return;
        b.disabled = true;
        rpc('my_alert_delete', { p_id: +b.dataset.qdel }).then(function () { track('alert-delete', { card: id, from: 'quick' }); return load(true); })
          .then(function () { form(id, c, null); }).catch(function (e) { msg(e.message, true); b.disabled = false; });
      };
    });
    var back = dlg.querySelector('[data-qback]'); if (back) back.onclick = function () { form(id, c, null); };
    var mx = dlg.querySelector('#qa-max');
    mx.onkeydown = function (e) { if (e.key === 'Enter') dlg.querySelector('#qa-save').click(); };
    dlg.querySelector('#qa-save').onclick = function () {
      var btn = this, max = mx.value.trim(), m = picked('gr');
      if (max !== '' && !(+max >= 0)) { msg('Enter a price in dollars, or leave it empty for any price.', true); return; }
      btn.disabled = true; msg('');
      var vp = dlg.querySelector('[data-g="pr"]') ? picked('pr') : pv, ve = dlg.querySelector('[data-g="ed"]') ? picked('ed') : pe;
      // Editing keeps the alert's other filters (grader, grade, condition, listing type, min price) as they were.
      var body = Object.assign({}, a || {}, {
        card_id: id, active: true, printings: vp ? [vp] : [], editions: ve ? [ve] : [],
        graded: m === '' ? null : m === 'slab', max_price: max
      });
      if (!a) body.include_unknown = true;
      if (m === 'raw') { body.graders = []; body.min_grade = ''; }
      if (m === 'slab') body.conditions = [];
      ['sent', 'last_sent', 'created_at'].forEach(function (k) { delete body[k]; });
      if (body.min_price == null) body.min_price = ''; if (body.min_grade == null) body.min_grade = '';
      if (!body.id) delete body.id;
      rpc('my_alert_save', { p: body }).then(function () {
        track(a ? 'alert-edit' : 'alert-create', { card: id, from: 'quick', page: location.pathname === '/' ? 'home' : 'card' });
        return load(true);
      }).then(function () { done(id, c, body); }).catch(function (e) { msg(e.message, true); btn.disabled = false; });
    };
    function msg(t, err) { var p = dlg.querySelector('#qa-msg'); if (p) { p.textContent = t; p.classList.toggle('qa-err', !!err); } }
  }

  function done(id, c, a) {
    var p = PREFS || {}, ch = [];
    if (p.site_on) ch.push('here on the site');
    if (p.discord_on) ch.push('by Discord DM');
    if (p.email_on) ch.push('by email');
    paint(head(c, summary(a)) + '<div class="qa-bd"><p class="qa-ok">🔔 Alert on</p>' +
      '<p class="qa-p">' + (ch.length ? 'We’ll ping you ' + ch.join(', ').replace(/, ([^,]*)$/, ' and $1') + ' when a matching copy is listed.' : 'Alerts are turned off everywhere right now. Pick where they go in your alert settings.') + '</p>' +
      '<div class="qa-act"><button type="button" class="qa-btn pri" data-qx2>Done</button><a class="qa-btn" href="/alerts/#alerts">My alerts</a>' +
      (ch.length ? '' : '<a class="qa-more" href="/alerts/#prefs">Alert settings →</a>') + '</div></div>');
    dlg.querySelector('[data-qx2]').onclick = function () { dlg.close(); };
  }

  function open(id, given) {
    if (!id) return;
    track('quick-alert-open', { card: id, page: location.pathname === '/' ? 'home' : 'card' });
    var c0 = given && given.name ? given : { name: (given && given.name) || '', n: '' };
    if (!session()) { cardInfo(id, given).then(function (c) { CUR = id; signedOut(id, c); show(); }); paint(head(c0, '') + '<div class="qa-bd"><p class="qa-msg">Loading…</p></div>'); show(); return; }
    CUR = id;
    paint(head(c0, '') + '<div class="qa-bd"><p class="qa-msg">Loading…</p></div>'); show();
    Promise.all([cardInfo(id, given), load()]).then(function (r) {
      if (CUR !== id) return;
      var c = r[0], p = r[1];
      if (!p || !p.club) { notClub(id, c); return; }
      var mine = (ALERTS || []).filter(function (x) { return x.card_id === id; });
      form(id, c, null);
      if (!mine.length) { var f = dlg.querySelector('.qa-chip'); if (f) f.focus(); }
    }).catch(function (e) {
      paint(head(c0, '') + '<div class="qa-bd"><p class="qa-msg qa-err">' + esc(e && e.message || 'Something went wrong.') + '</p><div class="qa-act"><a class="qa-btn" href="' + fullLink(id) + '">Open alerts page</a></div></div>');
    });
  }

  window.JoninQA = {
    open: open,
    has: function (id) { return !!(ALERTS && ALERTS.some(function (a) { return a.card_id === id && a.active; })); },
    counts: counts,
    load: function (force) { return loadAlerts(!!force).catch(function () {}); },
    signup: null
  };

  // Any [data-qalert="<card id>"] opens the popup (card page buttons and listing links).
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-qalert]');
    if (!t) return;
    e.preventDefault(); e.stopPropagation();
    open(t.getAttribute('data-qalert'));
  }, true);

  // Show which cards already have an alert (🔔 Alerting) without a click: one small load for signed-in members.
  if (session()) setTimeout(function () { loadAlerts().catch(function () {}); }, 600);
})();
