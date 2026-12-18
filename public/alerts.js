/* jonin.cards /alerts/ page: Jonin Club want-list alerts (David, 2026-12-01).
   Buying-first redesign (Dec 2026): three tabs, Inbox (#inbox, default), My alerts (#alerts), Archived (#archived).
   Settings (where alerts go) open in a dialog from the gear button or /alerts/#prefs.

   A member turns an alert on for any card (?add=<card id> opens the editor) or for any of their collection Wants, sets
   filters, and gets a ping on the site, by Discord DM and/or email the moment a matching NEW listing is seen
   (sleepers-scanner's 1-minute Naruto search calls jonin_queue_alerts in Supabase). Supabase RPCs (db/067, db/069):
   my_alert_prefs, my_alert_prefs_save, my_alerts, my_alert_save, my_alert_delete, my_alert_history, my_alert_inbox,
   my_alert_inbox_seen. Club only. Connect Discord links a Discord login to their account (manual identity linking).

   Market value in the inbox comes from price_estimates / price_estimates_cond (Club members can read them), and is only
   shown when the listing's version, edition and grade are known and match a row exactly (see marketFor()).
   Sealed alerts (db/081, 2026-12-02): sealed matches come in the same inbox (h.sealed, no card_id, no archive) and the
   My alerts tab lists them; they're created and edited on each /sealed/<item>/ page (sealed-alert.js).
   db/077 (archive + auction end times) is optional: without it the page hides Archive buttons and auction end times. */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var TK = 'sb-cfzpayanhvvqtkuqfgof-auth-token';
  var GRADERS = ['PSA', 'BGS', 'CGC', 'SGC', 'TAG', 'ACE'];
  var GRADES = ['', '1', '2', '3', '4', '5', '6', '7', '8', '8.5', '9', '9.5', '10'];
  var CONDS = [['NM', 'Near Mint'], ['LP', 'Lightly Played'], ['MP', 'Moderately Played'], ['HP', 'Heavily Played'], ['DMG', 'Damaged']];
  var FORMATS = [['BIN', 'Buy It Now'], ['AUCTION', 'Auction'], ['OFFER', 'Accepts offers']];
  // PLACEHOLDERS for David (market comparison):
  var MIN_SALES = 3;      // a version needs at least this many sales before we compare a listing to its market value
  var GOOD_PCT = 10;      // "% below market" turns green (and counts for the Below market filter) from this much below
  var INBOX_LIMIT = 100;  // matches loaded into the inbox (the RPC allows up to 200)

  var $ = function (q) { return document.querySelector(q); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function session() { var s = null; try { s = JSON.parse(localStorage.getItem(TK) || 'null'); } catch (_) {} if (s && s.currentSession) s = s.currentSession; return s && s.access_token && s.user && (!s.expires_at || s.expires_at * 1000 > Date.now()) ? s : null; }
  function rpc(name, body) {
    var s = session();
    return fetch(SUPA + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + (s ? s.access_token : KEY), 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = t ? JSON.parse(t) : null; } catch (_) {} if (!r.ok) throw new Error((j && j.message) || ('error ' + r.status)); return j; }); });
  }
  function rest(path) {
    var s = session();
    return fetch(SUPA + '/rest/v1/' + path, { headers: { apikey: KEY, Authorization: 'Bearer ' + (s ? s.access_token : KEY) } })
      .then(function (r) { if (!r.ok) throw new Error('error ' + r.status); return r.json(); });
  }
  function money(n) { return n == null || n === '' ? '' : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function ago(t) { if (!t) return ''; var m = (Date.now() - new Date(t)) / 6e4; return m < 1 ? 'just now' : m < 60 ? Math.round(m) + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago'; }
  function left(t) {
    var m = (new Date(t) - Date.now()) / 6e4; if (!(m > 0)) return '';
    return m < 60 ? Math.max(1, Math.round(m)) + 'm left' : m < 1440 ? Math.floor(m / 60) + 'h ' + Math.round(m % 60) + 'm left' : Math.round(m / 1440) + 'd left';
  }
  function slug(id) { return id.toLowerCase().replace(':', '-'); }
  function okUrl(u) { return /^https:\/\//.test(u || ''); }
  // eBay affiliate tag for inbox links (same format as build_pages.epn(): customid jonin_<spot>_<key>)
  var EPNB = 'mkevt=1&mkcid=1&mkrid=711-53200-19255-0&campid=5339262225&toolid=10001&customid=';
  function epn(u, spot, key) {
    if (!/^https:\/\/(www\.)?ebay\.[a-z.]+\//.test(u || '') || /[?&]campid=/.test(u)) return u;
    return u + (u.indexOf('?') > -1 ? '&' : '?') + EPNB + ('jonin_' + spot + '_' + key).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 100);
  }
  var ICO = {
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>'
  };

  var CARDS = {}, SETS = {}, LIST = [], PREFS = null, DATA = null, EDIT = null;
  var ITEMS = [], FROM_HISTORY = false, CAN_ARCHIVE = false, EST = {}, ESTC = {}, EST_OK = false;
  var TAB = 'inbox', SORT = 'new', F = { q: '', avail: true, below: false, unread: false, set: '', gr: '', kind: '', min: '', max: '' }, ADV = false;
  var app = $('#alerts'), hact = $('#al-hact');
  function card(id) { return CARDS[id] || { name: id, n: '', s: '', v: [], ed: [], r: '' }; }
  function thumbSrc(id) { var c = card(id); return c.th || c.img || '/og.png'; }

  /* ---------- market value ---------- */
  function gradeKey(g) { var n = parseFloat(g), rest = String(g || '').replace(/^[\d.]+\s*/, ''); return isNaN(n) ? String(g || '') : String(n) + (rest ? ' ' + rest : ''); }   // keeps "10 Pristine" / "10 Black Label" apart from "10"
  function known(v) { return v != null && v !== '' && v !== '?'; }
  // Only compare like with like: the listing's version, edition and grader+grade must be stated (or the card only comes
  // one way) and match a price_estimates row exactly. Raw cards with a stated condition use the condition estimate;
  // raw cards with no stated condition use the raw estimate. Auctions show the market value but no % (a bid isn't a price).
  function marketFor(h) {
    if (!EST_OK || !h.card_id) return null;
    var c = card(h.card_id);
    var pr = known(h.printing) ? h.printing : (c.v.length === 1 ? c.v[0] : null);
    var ed = known(h.edition) ? h.edition : (c.ed.length <= 1 ? (c.ed[0] || '') : null);
    if (pr == null || ed == null) return null;
    var raw = !h.grader || h.grader === 'Raw', row = null, basis = '';
    if (raw && known(h.condition)) { row = ESTC[[h.card_id, pr, ed, h.condition].join('|')]; basis = h.condition; if (!row && h.condition !== 'NM') return { limited: true }; }
    if (!row) { row = EST[[h.card_id, pr, ed, raw ? 'Raw' : h.grader, raw ? '' : gradeKey(h.grade)].join('|')]; basis = raw ? 'raw' : h.grader + ' ' + (h.grade || ''); }
    if (!row || !(row.sales_count >= MIN_SALES) || !(+row.estimate > 0)) return { limited: true };
    var v = +row.estimate, pct = h.price != null ? Math.round((v - h.price) / v * 100) : null;
    return { value: v, n: row.sales_count, basis: basis, pct: h.kind === 'AUCTION' || !available(h) ? null : pct };
  }
  function loadMarket(ids) {
    ids = ids.filter(function (x, i) { return x && ids.indexOf(x) === i; });
    if (!ids.length) { EST_OK = true; return Promise.resolve(); }
    var inq = 'in.(' + ids.map(function (x) { return '"' + x.replace(/"/g, '') + '"'; }).join(',') + ')';
    return Promise.all([
      rest('price_estimates?select=card_id,printing,edition,grader,grade,estimate,sales_count&card_id=' + encodeURIComponent(inq)),
      rest('price_estimates_cond?select=card_id,printing,edition,condition,estimate,sales_count&card_id=' + encodeURIComponent(inq)).catch(function () { return []; })
    ]).then(function (r) {
      EST = {}; ESTC = {};
      (r[0] || []).forEach(function (x) { EST[[x.card_id, x.printing || '', x.edition || '', x.grader || 'Raw', (x.grader || 'Raw') === 'Raw' ? '' : gradeKey(x.grade)].join('|')] = x; });
      (r[1] || []).forEach(function (x) { ESTC[[x.card_id, x.printing || '', x.edition || '', x.condition].join('|')] = x; });
      EST_OK = true;
    }).catch(function () { EST_OK = false; });
  }

  /* ---------- shell: header actions, tabs, settings ---------- */
  function signedOut() {
    app.innerHTML = '<div class="al-empty"><b>Sign in to see your alerts</b><p>Alerts are free with a Jonin account. They ping you on the site, by Discord DM or by email the moment a card you want is listed.</p>' +
      '<p><a class="al-btn pri" href="/#signup" data-jt="signup-click" data-jt-from="alerts">Sign up free</a> <a class="al-btn" href="/#signin">Sign in</a></p></div>';
  }
  function notClub() {
    var add = new URLSearchParams(location.search).get('add'), c = add && card(add);
    app.innerHTML = '<div class="al-empty"><b>Alerts are part of Jonin Club, free with your account</b><p>Pick the cards you’re hunting, set the version, edition, grade, condition and price, and get pinged on the site, by Discord DM or by email the moment one is listed.</p>' +
      '<p><a class="al-btn pri" href="/club/' + (add ? '?card=' + encodeURIComponent(add) + '&name=' + encodeURIComponent(c.name || '') : '') + '#join" data-jt="alerts-join">See Jonin Club</a> <a class="al-btn" href="/club/">What’s included</a></p></div>';
  }
  function skeleton() {
    var r = '';
    for (var i = 0; i < 5; i++) r += '<div class="lr skel" aria-hidden="true"><span class="lr-img sk"></span><div class="lr-body"><div class="sk" style="height:14px;width:' + (40 + i * 7 % 30) + '%"></div><div class="sk" style="height:11px;width:30%;margin-top:7px"></div><div class="sk" style="height:11px;width:45%;margin-top:6px"></div></div><div class="sk" style="height:20px;width:64px"></div></div>';
    app.innerHTML = '<div class="al-tabs"><span class="al-tab" aria-selected="true">Inbox</span><span class="al-tab">My alerts</span><span class="al-tab">Archived</span></div><p class="tb-sum" role="status">Loading your matches…</p>' + r;
  }
  function loadError(e) {
    app.innerHTML = '<div class="al-empty"><b>Couldn’t load your alerts</b><p>' + esc(e && e.message ? e.message : 'Check your connection and try again.') + '</p><p><button class="al-btn" id="al-retry">Try again</button></p></div>';
    $('#al-retry').onclick = function () { skeleton(); start(); };
  }

  var dlg = null;
  function prefsDialog() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog'); dlg.className = 'al-dlg'; dlg.setAttribute('aria-labelledby', 'al-dlg-h');
    document.body.appendChild(dlg);
    dlg.addEventListener('close', function () { if (location.hash === '#prefs') history.replaceState(null, '', '/alerts/#' + TAB); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    return dlg;
  }
  function openPrefs() {
    var d = prefsDialog(); paintPrefs();
    if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  }
  function paintPrefs() {
    var p = PREFS, d = prefsDialog();
    d.innerHTML = '<div class="hd"><h2 id="al-dlg-h">Where alerts go</h2><button class="lr-x" id="al-dlg-x" aria-label="Close">' + ICO.x + '</button></div><div class="bd">' +
      '<label class="ch"><span>On jonin.cards<small>Your Inbox here and the bell at the top of the site</small></span><input type="checkbox" id="al-st"' + (p.site_on ? ' checked' : '') + '></label>' +
      '<label class="ch"><span>Discord DM<small>' + (p.discord_linked ? 'From the Jonin bot. You need to be in the <a href="/club/#discord">Jonin Club Discord</a>.' : 'Connect your Discord account first.') + '</small></span>' +
        (p.discord_linked ? '<input type="checkbox" id="al-dc"' + (p.discord_on ? ' checked' : '') + '>' : '<button type="button" class="al-btn sm" id="al-link">Connect Discord &amp; join</button>') + '</label>' +
      '<label class="ch"><span>Email' + (p.email ? '<small>' + esc(p.email) + '</small>' : '') + '</span><input type="checkbox" id="al-em"' + (p.email_on ? ' checked' : '') + '></label>' +
      (p.discord_failing ? '<p class="al-msg al-err">Your last Discord DM didn’t go through. Make sure you’re still in the <a href="/club/#discord">Jonin Club Discord</a> and that your DMs are open.</p>' : '') +
      (!(p.site_on || p.discord_on || p.email_on) ? '<p class="al-msg al-err">Everything is off, so your alerts won’t reach you. Turn one on.</p>' : '') +
      '<p class="al-msg al-err" id="al-lerr" role="alert"></p></div>';
    d.querySelectorAll('input[type=checkbox]').forEach(function (x) { x.style.cssText = 'width:20px;height:20px;accent-color:var(--acc);flex:none'; });
    $('#al-dlg-x').onclick = function () { d.close(); };
    var em = $('#al-em'), dc = $('#al-dc'), st = $('#al-st');
    var save = function () {
      [em, dc, st].forEach(function (x) { if (x) x.disabled = true; });
      rpc('my_alert_prefs_save', { p_site_on: st.checked, p_discord_on: dc ? dc.checked : !!p.discord_on, p_email_on: em.checked })
        .then(function (np) { PREFS = Object.assign({}, PREFS, np); paintPrefs(); reload(); })
        .catch(function (e) { paintPrefs(); $('#al-lerr').textContent = 'Couldn’t save: ' + e.message; });
    };
    [em, dc, st].forEach(function (x) { if (x) x.onchange = save; });
    var lk = $('#al-link');
    // One-click join (2026-12-02): Connect Discord now also adds them to the Jonin Club server (/discord/).
    if (lk) lk.onclick = function (e) {
      e.preventDefault(); lk.disabled = true; lk.textContent = 'Opening Discord…';
      if (window.jtrack) jtrack('alert-connect-discord', {});
      location.href = '/discord/?go=1&next=' + encodeURIComponent('/alerts/#prefs');
    };
  }

  function counts() {
    var inbox = 0, unread = 0, arch = 0;
    ITEMS.forEach(function (h) { if (archived(h)) arch++; else { inbox++; if (h.new) unread++; } });
    return { inbox: inbox, unread: unread, arch: arch, on: (DATA.alerts.concat(DATA.sealed || [])).filter(function (a) { return a.active; }).length };
  }
  function available(h) { return !h.state || h.state === 'active'; }  // no state = unknown, never assume sold
  function archived(h) { return !!h.dismissed || !available(h); }

  function paint() {
    var n = counts(), p = PREFS, warn = '';
    if (!(p.site_on || p.discord_on || p.email_on)) warn = '<div class="al-notice" role="status"><span>Your alerts are off everywhere, so nothing will reach you.</span><button class="al-btn sm" data-prefs>Settings</button></div>';
    else if (p.discord_failing) warn = '<div class="al-notice" role="status"><span>Your last Discord DM didn’t go through.</span><button class="al-btn sm" data-prefs>Fix it</button></div>';
    var tab = function (id, label, num, hot) {
      return '<button class="al-tab" role="tab" id="t-' + id + '" aria-controls="p-tab" aria-selected="' + (TAB === id) + '" tabindex="' + (TAB === id ? 0 : -1) + '" data-tab="' + id + '">' + label +
        (num ? '<span class="n' + (hot ? ' hot' : '') + '">' + num + '</span>' : '') + '</button>';
    };
    app.innerHTML = warn + '<div class="al-tabs" role="tablist" aria-label="Alerts">' +
      tab('inbox', 'Inbox', n.unread ? n.unread + ' new' : n.inbox, n.unread > 0) + tab('alerts', 'My alerts', n.on) + tab('archived', 'Archived', n.arch) + '</div>' +
      '<div id="p-tab" role="tabpanel" aria-labelledby="t-' + TAB + '"></div>';
    app.querySelectorAll('[data-prefs]').forEach(function (b) { b.onclick = openPrefs; });
    var tabs = [].slice.call(app.querySelectorAll('.al-tab'));
    tabs.forEach(function (b, i) {
      b.onclick = function () { go(b.dataset.tab); };
      b.onkeydown = function (e) {
        var j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -9; if (j === -9) return;
        e.preventDefault(); var t = tabs[(j + tabs.length) % tabs.length]; go(t.dataset.tab); var nb = app.querySelector('[data-tab="' + t.dataset.tab + '"]'); if (nb) nb.focus();
      };
    });
    if (TAB === 'alerts') paintAlerts(); else paintInbox();
  }
  function go(t, keepHash) {
    if (['inbox', 'alerts', 'archived'].indexOf(t) < 0) t = 'inbox';
    TAB = t; if (!keepHash) history.replaceState(null, '', '/alerts/' + location.search + '#' + t);
    paint();
  }

  /* ---------- inbox + archived ---------- */
  function pickSets() {
    var s = {}; ITEMS.forEach(function (h) { var k = h.sealed ? h.set_id : card(h.card_id).s; if (k && SETS[k]) s[k] = SETS[k].name; });
    return Object.keys(s).map(function (k) { return [k, s[k]]; }).sort(function (a, b) { return a[1].localeCompare(b[1]); });
  }
  function toolbar() {
    var n = counts(), hasEnd = ITEMS.some(function (h) { return h.ends_at && h.kind === 'AUCTION'; });
    var chip = function (k, l) { return '<button type="button" class="tb-chip" data-f="' + k + '" aria-pressed="' + !!F[k] + '">' + l + '</button>'; };
    var sorts = [['new', 'Newest'], ['disc', 'Biggest discount'], ['low', 'Lowest price'], ['high', 'Highest price']].concat(hasEnd ? [['end', 'Ending soon']] : []);
    var advN = ['set', 'gr', 'kind', 'min', 'max'].filter(function (k) { return F[k] !== ''; }).length;
    return '<div class="tb"><input class="tb-q" id="tb-q" type="search" placeholder="Search card, number or set" aria-label="Search matches" value="' + esc(F.q) + '" autocomplete="off">' +
      '<div class="tb-chips">' + (TAB === 'inbox' ? chip('avail', 'Available') : '') + (EST_OK && TAB === 'inbox' ? chip('below', 'Below market') : '') + (TAB === 'inbox' && n.unread ? chip('unread', 'Unread') : '') + '</div>' +
      '<div class="tb-end"><button type="button" class="tb-chip" id="tb-more" aria-expanded="' + ADV + '" aria-controls="tb-adv">Filters' + (advN ? ' · ' + advN : '') + '</button>' +
      '<select id="tb-sort" aria-label="Sort">' + sorts.map(function (s) { return '<option value="' + s[0] + '"' + (SORT === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="tb-adv" id="tb-adv"' + (ADV ? '' : ' hidden') + '>' +
        '<label>Set<select data-a="set"><option value="">All sets</option>' + pickSets().map(function (s) { return '<option value="' + esc(s[0]) + '"' + (F.set === s[0] ? ' selected' : '') + '>' + esc(s[1]) + '</option>'; }).join('') + '</select></label>' +
        '<label>Raw or graded<select data-a="gr"><option value="">Either</option><option value="raw"' + (F.gr === 'raw' ? ' selected' : '') + '>Raw</option><option value="slab"' + (F.gr === 'slab' ? ' selected' : '') + '>Graded</option></select></label>' +
        '<label>Listing type<select data-a="kind"><option value="">Any</option><option value="BIN"' + (F.kind === 'BIN' ? ' selected' : '') + '>Buy It Now</option><option value="AUCTION"' + (F.kind === 'AUCTION' ? ' selected' : '') + '>Auction</option></select></label>' +
        '<label>Price<span class="pr"><input data-a="min" type="number" min="0" inputmode="decimal" placeholder="Min $" value="' + esc(F.min) + '"><input data-a="max" type="number" min="0" inputmode="decimal" placeholder="Max $" value="' + esc(F.max) + '"></span></label>' +
        (advN ? '<button type="button" class="al-link" id="tb-clear" style="margin-bottom:8px">Clear filters</button>' : '') + '</div>' +
      '<p class="tb-sum" id="tb-sum" role="status" aria-live="polite"></p>';
  }
  function paintInbox() {
    var p = $('#p-tab');
    if (!ITEMS.length && TAB === 'inbox') { p.innerHTML = noteFromHistory() + emptyInbox(); wireEmpty(p); return; }
    p.innerHTML = noteFromHistory() + '<p class="adn" style="margin:4px 0 12px;font-size:12px;color:var(--mute)">#ad · As an eBay Partner, Jonin may be compensated if you make a purchase.</p>' + toolbar() + '<div id="lr-list"></div>';
    var q = $('#tb-q');
    q.oninput = function () { F.q = q.value; list(); };
    p.querySelectorAll('[data-f]').forEach(function (b) { b.onclick = function () { F[b.dataset.f] = !F[b.dataset.f]; b.setAttribute('aria-pressed', F[b.dataset.f]); list(); }; });
    $('#tb-sort').onchange = function () { SORT = this.value; list(); };
    $('#tb-more').onclick = function () { ADV = !ADV; this.setAttribute('aria-expanded', ADV); $('#tb-adv').hidden = !ADV; };
    p.querySelectorAll('[data-a]').forEach(function (x) { x.onchange = x.oninput = function () { F[x.dataset.a] = x.value; if (x.tagName === 'SELECT') paintInbox(); else list(); }; });
    var cl = $('#tb-clear'); if (cl) cl.onclick = function () { F.set = F.gr = F.kind = F.min = F.max = ''; paintInbox(); };
    list();
  }
  function noteFromHistory() {
    return FROM_HISTORY && TAB === 'inbox' ? '<div class="al-notice info"><span>Your site inbox is off, so this shows the alerts sent to your Discord or email.</span><button class="al-btn sm" data-prefs>Settings</button></div>' : '';
  }
  function emptyInbox() {
    var nw = (DATA.wants || []).length;
    if (!DATA.alerts.length && !(DATA.sealed || []).length) return '<div class="al-empty"><b>Track your first card.</b><p>Pick a card, set the version, grade and price you want, and matching listings land here the minute they’re listed.</p><p>' +
      (nw ? '<button class="al-btn pri" data-allw>🔔 Alert me on ' + (nw === 1 ? 'my Want' : 'all ' + nw + ' Wants') + '</button> ' : '') + '<button class="al-btn' + (nw ? '' : ' pri') + '" data-new>+ Create alert</button></p></div>';
    return '<div class="al-empty"><b>No new matches yet.</b><p>We’ll ping you the minute a listing matches one of your ' + (DATA.alerts.concat(DATA.sealed || [])).filter(function (a) { return a.active; }).length + ' active alerts. New eBay listings are checked every minute.</p><p><button class="al-btn" data-tab-go="alerts">Manage alerts</button></p></div>';
  }
  function wireEmpty(p) {
    p.querySelectorAll('[data-new]').forEach(function (b) { b.onclick = createAlert; });
    p.querySelectorAll('[data-allw]').forEach(function (b) { b.onclick = function () { allWants(b); }; });
    p.querySelectorAll('[data-tab-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.tabGo); }; });
    p.querySelectorAll('[data-prefs]').forEach(function (b) { b.onclick = openPrefs; });
  }

  function filtered() {
    var t = F.q.trim().toLowerCase(), mn = F.min === '' ? null : +F.min, mx = F.max === '' ? null : +F.max;
    var rows = ITEMS.filter(function (h) {
      if (TAB === 'archived' ? !archived(h) : h.dismissed) return false;
      if (TAB === 'inbox' && F.avail && !available(h)) return false;
      if (TAB === 'inbox' && F.unread && !h.new) return false;
      if (F.below && !(h.mv && h.mv.pct != null && h.mv.pct >= GOOD_PCT)) return false;
      var c = card(h.card_id);
      if (F.set && (h.sealed ? h.set_id : c.s) !== F.set) return false;
      if (F.gr === 'raw' && h.grader && h.grader !== 'Raw') return false;
      if (F.gr === 'slab' && (!h.grader || h.grader === 'Raw')) return false;
      if (F.kind === 'AUCTION' && h.kind !== 'AUCTION') return false;
      if (F.kind === 'BIN' && (!h.kind || h.kind === 'AUCTION')) return false;
      if (mn != null && !(h.price >= mn)) return false;
      if (mx != null && !(h.price <= mx)) return false;
      if (t && h._k.indexOf(t) < 0) return false;
      return true;
    });
    var by = {
      new: function (a, b) { return String(b.sent_at).localeCompare(String(a.sent_at)); },
      disc: function (a, b) { var x = a.mv && a.mv.pct != null ? a.mv.pct : -1e9, y = b.mv && b.mv.pct != null ? b.mv.pct : -1e9; return y - x || by.new(a, b); },
      low: function (a, b) { return (a.price == null ? 1e12 : a.price) - (b.price == null ? 1e12 : b.price); },
      high: function (a, b) { return (b.price || 0) - (a.price || 0); },
      end: function (a, b) { var x = a.ends_at && a.kind === 'AUCTION' && available(a) ? +new Date(a.ends_at) : 9e15, y = b.ends_at && b.kind === 'AUCTION' && available(b) ? +new Date(b.ends_at) : 9e15; return x - y || by.new(a, b); }
    };
    return rows.sort(by[SORT] || by.new);
  }
  function dayLabel(t) {
    var d = new Date(t), now = new Date(), d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return d >= d0 ? 'Today' : d >= new Date(d0 - 864e5) ? 'Yesterday' : 'Earlier';
  }
  function list() {
    var box = $('#lr-list'); if (!box) return;
    var rows = filtered(), sum = $('#tb-sum'), any = ITEMS.some(function (h) { return TAB === 'archived' ? archived(h) : !h.dismissed; });
    if (sum) sum.textContent = rows.length ? rows.length + (rows.length === 1 ? ' listing' : ' listings') : '';
    if (!rows.length) {
      var hiddenEnded = TAB === 'inbox' && F.avail && ITEMS.some(function (h) { return !h.dismissed && !available(h); });
      box.innerHTML = !any ? (TAB === 'archived' ? '<div class="al-empty"><b>Nothing here yet.</b><p>Sold, ended and archived matches move here so your Inbox stays on what you can still buy.</p></div>'
          : '<div class="al-empty"><b>You’re all caught up.</b><p>We’ll ping you when a new matching listing appears.</p></div>')
        : (TAB === 'inbox' && F.avail && !F.q && !F.below && !F.unread && !F.set && !F.gr && !F.kind && F.min === '' && F.max === '' && hiddenEnded)
          ? '<div class="al-empty"><b>You’re all caught up.</b><p>Every match so far has sold or ended. They’re in <button class="al-link" data-tab-go="archived">Archived</button>.</p></div>'
          : '<div class="al-empty"><b>No listings match these filters.</b><p><button class="al-btn sm" id="lr-clear">Clear filters</button></p></div>';
      var c = $('#lr-clear'); if (c) c.onclick = function () { F = { q: '', avail: TAB === 'inbox', below: false, unread: false, set: '', gr: '', kind: '', min: '', max: '' }; paintInbox(); };
      wireEmpty(box); return;
    }
    var html = '', last = '';
    rows.forEach(function (h) {
      if (SORT === 'new') { var g = dayLabel(h.sent_at); if (g !== last) { html += '<h2 class="lg">' + g + '</h2>'; last = g; } }
      html += row(h);
    });
    box.innerHTML = html;
    box.querySelectorAll('[data-arch]').forEach(function (b) { b.onclick = function () { archive(+b.dataset.arch, b.dataset.on === '1'); }; });
    box.querySelectorAll('[data-tab-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.tabGo); }; });
  }
  function variant(h) {
    var c = card(h.card_id), p = [];
    if (known(h.edition)) p.push(h.edition);
    if (known(h.printing)) p.push(h.printing);
    else if (c.v.length > 1) p.push('Version not stated');
    p.push(h.grader && h.grader !== 'Raw' ? h.grader + ' ' + (h.grade || '') : 'Raw' + (known(h.condition) ? ' ' + h.condition : ''));
    return p.join(' · ');
  }
  function sealedRow(h) {
    var st = SETS[h.set_id], live = available(h), url = okUrl(h.url) ? h.url : '';
    var fb = okUrl(h.product_img) ? h.product_img : '/og.png', img = h.image_url && okUrl(h.image_url) ? h.image_url : fb;
    var name = esc(h.product_name || h.title || 'Sealed product');
    var type = h.kind === 'AUCTION' ? 'Auction' + (h.bids ? ' · ' + h.bids + (h.bids === 1 ? ' bid' : ' bids') : '') + (live && h.ends_at ? ' · ' + left(h.ends_at) : '')
      : h.kind ? 'Buy It Now' + (h.best_offer ? ' · Offers' : '') : '';
    var status = !live ? '<span class="st">' + (h.state === 'sold' ? 'Sold' : 'Ended') + '</span>' : '';
    var cta = live && url ? '<a class="al-btn pri" href="' + esc(url) + '" target="_blank" rel="noopener sponsored" data-jt="alert-inbox-click" data-jt-kind="sealed" aria-label="View listing on eBay: ' + name + ' ' + esc(money(h.price)) + '">' + (h.kind === 'AUCTION' ? 'View auction' : 'View listing') + '</a>'
      : url ? '<a class="al-link" href="' + esc(url) + '" target="_blank" rel="noopener sponsored">' + (live ? 'View listing' : 'See ended listing') + '</a>' : '';
    return '<article class="lr' + (h.new && !archived(h) ? ' new' : '') + (archived(h) ? ' off' : '') + '">' +
      (url ? '<a class="lr-img" href="' + esc(url) + '" target="_blank" rel="noopener sponsored" tabindex="-1" aria-hidden="true">' : '<span class="lr-img">') +
      '<img src="' + esc(img) + '" alt="" loading="lazy" decoding="async" width="60" height="84" onerror="this.onerror=null;this.src=\'' + esc(fb) + '\'">' + (url ? '</a>' : '</span>') +
      '<div class="lr-body"><h3 class="lr-name">' + (h.new && !archived(h) ? '<span class="sr-only" style="position:absolute;left:-9999px">New: </span>' : '') +
        (h.product_slug ? '<a href="/sealed/' + esc(h.product_slug) + '/" title="Sealed page: prices and sales">' + name + '</a>' : name) + '<span class="lr-no">Sealed</span></h3>' +
        '<p>' + (st ? esc(st.name) : '') + '</p>' +
        '<p class="lr-var">' + esc(h.edition || 'Edition not stated') + '</p>' +
        '<p>' + status + esc([type, 'eBay · found ' + ago(h.sent_at)].filter(Boolean).join(' · ')) + '</p></div>' +
      '<div class="lr-buy"><div class="lr-px"><b>' + (money(h.price) || '—') + '</b>' + (h.kind === 'AUCTION' && live ? '<small>Current bid</small>' : '') + '</div>' +
        '<div class="lr-act">' + cta + '</div></div></article>';
  }
  // Featured vendor slab of a card on the member's Wants (db/094, David Dec 5 2026). Not an eBay listing: the buyer
  // messages the vendor on Instagram, and the click is counted like the carousel's (site_events featured-slab-click).
  function featuredRow(h) {
    var c = card(h.card_id), st = SETS[c.s], live = available(h), ig = String(h.vendor_ig || '').replace(/^@/, '').replace(/[^A-Za-z0-9._]/g, '');
    var img = h.image_url && okUrl(h.image_url) ? h.image_url : thumbSrc(h.card_id);
    var name = esc(c.name || h.card_id), num = c.n ? '<span class="lr-no">' + esc(c.n) + '</span>' : '';
    var status = !live ? '<span class="st">' + (h.state === 'sold' ? 'Sold' : 'No longer featured') + '</span>' : '';
    // db/095: vendors can be reached on Instagram, Whatnot or their own site (contact_url); older rows use vendor_ig.
    var cu = /^https:\/\//.test(h.contact_url || '') ? h.contact_url : (ig ? 'https://ig.me/m/' + ig : '');
    var cl = { instagram: 'Message' + (ig ? ' @' + ig : ' on Instagram'), whatnot: 'Contact on Whatnot', website: 'Contact seller' }[h.contact_kind || 'instagram'] || 'Contact seller';
    var cta = live && cu ? '<a class="al-btn pri" href="' + esc(cu) + '" target="_blank" rel="noopener" data-fsid="' + esc(h.slab_id) + '" data-fscard="' + esc(h.card_id) + '">' + esc(cl) + '</a>' : '';
    return '<article class="lr' + (h.new && live ? ' new' : '') + (live ? '' : ' off') + '">' +
      '<a class="lr-img" href="/card/' + slug(h.card_id) + '/" tabindex="-1" aria-hidden="true"><img src="' + esc(img) + '" alt="" loading="lazy" decoding="async" width="60" height="84" onerror="this.onerror=null;this.src=\'' + esc(thumbSrc(h.card_id)) + '\'"></a>' +
      '<div class="lr-body"><h3 class="lr-name"><a href="/card/' + slug(h.card_id) + '/" title="Card page: prices and sales">' + name + '</a>' + num + '</h3>' +
        '<p>' + (st ? esc(st.name) : '') + ' · On your Wants</p>' +
        '<p class="lr-var">' + esc(((h.grader || '') + ' ' + (h.grade || '')).trim()) + (h.note ? ' · ' + esc(h.note) : '') + '</p>' +
        '<p>' + status + esc('Slab for sale from ' + (h.vendor_name || 'a Jonin seller') + ' · ' + ago(h.sent_at)) + '</p></div>' +
      '<div class="lr-buy"><div class="lr-px"><b>' + (h.price == null ? 'Ask' : money(h.price)) + '</b><small>Sold by the vendor, not Jonin</small></div>' +
        '<div class="lr-act">' + cta + '</div></div></article>';
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-fsid]'); if (!a) return;
    try { var vid = ''; try { vid = localStorage.getItem('jv') || ''; } catch (_) {}
      fetch(SUPA + '/rest/v1/site_events', { method: 'POST', keepalive: true, headers: { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ kind: 'featured-slab-click', term: a.getAttribute('data-fsid'), card_id: String(a.getAttribute('data-fscard') || '').slice(0, 24), page: 'alerts', visitor: vid }) }).catch(function () {}); } catch (_) {}
  });
  // New collection passed to a vendor (db/142, David OK 2026-12-18): opens its /lot/ page (photos + full comp).
  function leadRow(h) {
    var live = available(h), fn = SUPA + '/functions/v1/lot-view?t=' + encodeURIComponent(h.token || '');
    var img = h.photo ? fn + '&n=' + (+h.photo) : '/og.png', url = '/lot/?t=' + encodeURIComponent(h.token || '');
    var bits = [h.where, h.cards && h.cards + ' cards', h.value && 'Value ' + h.value, h.asking && 'Asking ' + h.asking].filter(Boolean);
    return '<article class="lr' + (h.new && live ? ' new' : '') + (live ? '' : ' off') + '">' +
      '<a class="lr-img" href="' + url + '" tabindex="-1" aria-hidden="true"><img src="' + esc(img) + '" alt="" loading="lazy" decoding="async" width="60" height="84" style="object-fit:cover"></a>' +
      '<div class="lr-body"><h3 class="lr-name"><a href="' + url + '">' + esc(h.title || 'New collection') + '</a><span class="lr-no">New collection</span></h3>' +
        (h.note ? '<p>' + esc(h.note) + '</p>' : '') + (bits.length ? '<p class="lr-var">' + esc(bits.join(' · ')) + '</p>' : '') +
        '<p>' + (live ? '' : '<span class="st">Closed</span>') + esc('From Dave · ' + ago(h.sent_at)) + '</p></div>' +
      '<div class="lr-buy"><div class="lr-px"><b>' + (h.photos ? h.photos + ' photo' + (h.photos > 1 ? 's' : '') : '') + '</b><small>In My leads</small></div>' +
        '<div class="lr-act">' + (live ? '<a class="al-btn pri" href="' + url + '">See the comp</a>' : '') + '</div></div></article>';
  }
  function row(h) {
    if (h.lead) return leadRow(h);
    if (h.sealed) return sealedRow(h);
    if (h.featured) return featuredRow(h);
    var c = card(h.card_id), st = SETS[c.s], live = available(h), url = okUrl(h.url) ? h.url : '';
    var img = h.image_url && okUrl(h.image_url) ? h.image_url : thumbSrc(h.card_id);
    var name = esc(c.name || h.title || h.card_id), num = c.n ? '<span class="lr-no">' + esc(c.n) + '</span>' : '';
    var type = h.kind === 'AUCTION' ? 'Auction' + (h.bids ? ' · ' + h.bids + (h.bids === 1 ? ' bid' : ' bids') : '') + (live && h.ends_at ? ' · ' + left(h.ends_at) : '')
      : h.kind ? 'Buy It Now' + (h.best_offer ? ' · Offers' : '') : '';
    var status = !live ? '<span class="st">' + (h.state === 'sold' ? 'Sold' : 'Ended') + '</span>' : h.dismissed ? '<span class="st">Archived</span>' : '';
    var mv = h.mv, mvh = '';
    if (mv && mv.value) mvh = '<small>Market ' + money(mv.value) + (mv.pct == null ? '' : mv.pct >= GOOD_PCT ? ' · <span class="good">' + mv.pct + '% below</span>' : mv.pct > 0 ? ' · ' + mv.pct + '% below' : mv.pct < 0 ? ' · ' + (-mv.pct) + '% above' : ' · at market') + '</small>';
    else if (mv && mv.limited) mvh = '<small>Limited market data</small>';
    var src = h.source && h.source !== 'eBay' ? h.source : 'eBay';
    var cta = live && url && !h.dismissed ? '<a class="al-btn pri" href="' + esc(url) + '" target="_blank" rel="noopener sponsored" data-jt="alert-inbox-click" aria-label="View listing on ' + esc(src) + ': ' + name + ' ' + esc(money(h.price)) + '">' + (h.kind === 'AUCTION' ? 'View auction' : 'View listing') + '</a>'
      : url ? '<a class="al-link" href="' + esc(url) + '" target="_blank" rel="noopener sponsored">' + (live ? 'View listing' : 'See ended listing') + '</a>' : '';
    var arch = CAN_ARCHIVE && h.id ? (h.dismissed ? '<button class="lr-x" data-arch="' + h.id + '" data-on="0" aria-label="Move back to Inbox" title="Move back to Inbox">' + ICO.undo + '</button>'
      : live ? '<button class="lr-x" data-arch="' + h.id + '" data-on="1" aria-label="Archive this match" title="Archive">' + ICO.x + '</button>' : '') : '';
    return '<article class="lr' + (h.new && !archived(h) ? ' new' : '') + (archived(h) ? ' off' : '') + '">' +
      (url ? '<a class="lr-img" href="' + esc(url) + '" target="_blank" rel="noopener sponsored" tabindex="-1" aria-hidden="true">' : '<span class="lr-img">') +
      '<img src="' + esc(img) + '" alt="" loading="lazy" decoding="async" width="60" height="84" onerror="this.onerror=null;this.src=\'' + esc(thumbSrc(h.card_id)) + '\'">' + (url ? '</a>' : '</span>') +
      '<div class="lr-body"><h3 class="lr-name">' + (h.new && !archived(h) ? '<span class="sr-only" style="position:absolute;left:-9999px">New: </span>' : '') +
        '<a href="/card/' + slug(h.card_id) + '/" title="Card page: prices and sales">' + name + '</a>' + num + '</h3>' +
        '<p>' + (st ? esc(st.name) : '') + (c.r ? ' · ' + esc(c.r) : '') + '</p>' +
        '<p class="lr-var">' + esc(variant(h)) + '</p>' +
        '<p>' + status + esc([type, src + ' · found ' + ago(h.sent_at)].filter(Boolean).join(' · ')) + '</p></div>' +
      '<div class="lr-buy"><div class="lr-px"><b>' + (money(h.price) || '—') + '</b>' + (h.kind === 'AUCTION' && live ? '<small>Current bid</small>' : '') + mvh + '</div>' +
        '<div class="lr-act">' + cta + arch + '</div></div></article>';
  }
  function archive(id, on) {
    var h = ITEMS.filter(function (x) { return x.id === id; })[0]; if (!h) return;
    h.dismissed = on; paint();
    rpc('my_alert_inbox_dismiss', { p_id: id, p_on: on }).then(function () { if (window.jtrack) jtrack(on ? 'alert-archive' : 'alert-unarchive', {}); })
      .catch(function (e) { h.dismissed = !on; paint(); alert('Couldn’t update that: ' + e.message); });
  }

  /* ---------- My alerts tab ---------- */
  function summary(a) {
    var p = [];
    if (a.printings && a.printings.length) p.push(a.printings.join(' / '));
    if (a.editions && a.editions.length) p.push(a.editions.join(' / '));
    if (a.graded === true) p.push('Graded' + (a.graders && a.graders.length ? ' ' + a.graders.join('/') : '') + (a.min_grade ? ' ' + a.min_grade + '+' : ''));
    else if (a.graded === false) p.push('Raw');
    if (a.graded !== true && a.conditions && a.conditions.length) p.push(a.conditions.join('/'));
    if (a.formats && a.formats.length) p.push(a.formats.map(function (f) { return { BIN: 'Buy It Now', AUCTION: 'Auction', OFFER: 'Offers' }[f]; }).join(' / '));
    if (a.min_price != null && a.max_price != null) p.push(money(a.min_price) + '–' + money(a.max_price));
    else if (a.max_price != null) p.push('Under ' + money(a.max_price));
    else if (a.min_price != null) p.push('Over ' + money(a.min_price));
    return p.length ? p.join(' · ') : 'Any version, any price';
  }
  function deliveryLine() {
    var p = PREFS, on = [p.site_on && 'Site', p.discord_on && 'Discord', p.email_on && 'Email'].filter(Boolean);
    return on.length ? on.join(' · ') : 'Off everywhere';
  }
  function rr(id, inner, act, cls) {
    var c = card(id), st = SETS[c.s];
    return '<div class="rr' + (cls ? ' ' + cls : '') + '"><img src="' + esc(thumbSrc(id)) + '" alt="" loading="lazy" width="40" height="56"><div style="min-width:0"><b><a href="/card/' + slug(id) + '/">' + esc(c.name) + '</a>' + (c.n ? ' <span>' + esc(c.n) + '</span>' : '') + '</b>' +
      (st ? '<small>' + esc(st.name) + '</small>' : '') + inner + '</div><div class="act">' + act + '</div></div>';
  }
  var WLIST = [], FLASH = '';
  function wantKey(card_id, pr, ed) { return card_id + '|' + (pr || '') + '|' + (ed || ''); }
  function paintAlerts() {
    var A = DATA.alerts, w = DATA.wants, on = {};
    A.forEach(function (a) {
      on[wantKey(a.card_id, a.printings && a.printings.length === 1 ? a.printings[0] : '', a.editions && a.editions.length === 1 ? a.editions[0] : '')] = 1;
      if (!(a.printings && a.printings.length) && !(a.editions && a.editions.length)) on[a.card_id + '|any'] = 1;
    });
    WLIST = w.filter(function (x) { return !on[wantKey(x.card_id, x.printing, x.edition)] && !on[x.card_id + '|any']; });
    var p = $('#p-tab');
    p.innerHTML = '<div id="al-editor"></div>' +
      '<section class="al-sec"><div class="al-add"><input id="al-q" type="search" placeholder="Add a card: name or number (e.g. PR-073)" aria-label="Find a card to track" autocomplete="off"></div><div class="al-res" id="al-res"></div></section>' +
      '<section class="al-sec"><h2>Tracking ' + A.length + (A.length === 1 ? ' card' : ' cards') + ' <small>Alerts go to: ' + esc(deliveryLine()) + ' · <button class="al-link" data-prefs>Change</button></small></h2>' +
      (A.length ? A.map(function (a) {
        return rr(a.card_id, '<small>' + esc(summary(a)) + '</small><small>' + (a.active ? '<span class="al-on">● On</span>' : '<span class="al-off">● Paused</span>') +
          (a.sent ? ' · ' + a.sent + (a.sent === 1 ? ' match' : ' matches') + ' · last ' + ago(a.last_sent) : ' · no matches yet') + '</small>',
          '<button class="al-btn sm" data-edit="' + a.id + '">Edit</button><button class="al-btn sm" data-tog="' + a.id + '">' + (a.active ? 'Pause' : 'Resume') + '</button>' +
          '<button class="lr-x" data-del="' + a.id + '" aria-label="Delete alert" title="Delete">' + ICO.x + '</button>', a.active ? '' : 'paused');
      }).join('') : '<p class="al-note">No alerts yet. Search for a card above, or turn one on for a Want below.</p>') + '</section>' +
      sealedSec() +
      '<section class="al-sec" id="wants"><h2>From your Wants <small>Cards marked ♡ Want in your collection</small></h2>' + wantRows() + '</section>' +
      '<p class="al-note">Alerts are for new eBay listings, checked every minute. Listings that don’t say the version, edition or condition still alert unless you turn that off in an alert’s filters.</p>';
    wireAlerts();
    if (EDIT) openEditor(EDIT);
  }
  function sealedSec() {
    var S = DATA.sealed;
    return '<section class="al-sec" id="sealed"><h2>Sealed ' + (S.length ? '<small>' + S.length + (S.length === 1 ? ' product' : ' products') + ' · checked about hourly</small>' : '') + '</h2>' +
      (S.length ? S.map(function (a) {
        var p = [];
        if (a.has_arts) p.push('Any art or deck');
        p.push(a.editions && a.editions.length ? a.editions.join(' / ') : 'Any edition');
        if (a.formats && a.formats.length) p.push(a.formats.map(function (f) { return { BIN: 'Buy It Now', AUCTION: 'Auction', OFFER: 'Offers' }[f]; }).join(' / '));
        if (a.min_price != null && a.max_price != null) p.push(money(a.min_price) + '–' + money(a.max_price));
        else if (a.max_price != null) p.push('Up to ' + money(a.max_price));
        else if (a.min_price != null) p.push(money(a.min_price) + ' and up');
        var img = okUrl(a.image_url) ? a.image_url : '/og.png', href = '/sealed/' + esc(a.slug) + '/';
        return '<div class="rr' + (a.active ? '' : ' paused') + '"><img src="' + esc(img) + '" alt="" loading="lazy" width="40" height="56" style="object-fit:contain"><div style="min-width:0"><b><a href="' + href + '">' + esc(a.name) + '</a></b>' +
          '<small>' + esc(p.join(' · ')) + '</small><small>' + (a.active ? '<span class="al-on">● On</span>' : '<span class="al-off">● Paused</span>') +
          (a.sent ? ' · ' + a.sent + (a.sent === 1 ? ' match' : ' matches') + ' · last ' + ago(a.last_sent) : ' · no matches yet') + '</small></div>' +
          '<div class="act"><a class="al-btn sm" href="' + href + '#salert">Edit</a><button class="al-btn sm" data-stog="' + a.id + '">' + (a.active ? 'Pause' : 'Resume') + '</button>' +
          '<button class="lr-x" data-sdel="' + a.id + '" aria-label="Delete alert" title="Delete">' + ICO.x + '</button></div></div>';
      }).join('') : '<p class="al-note">No sealed alerts yet. Open any product on the <a href="/sealed/">sealed page</a> and tap 🔔 Alert me.</p>') + '</section>';
  }
  function wantRows() {
    var W = WLIST;
    if (!DATA.wants.length) return '<p class="al-note">You haven’t marked any Wants yet. Tap ♡ Want on a card page or in <a href="/#mine">My collection</a>.</p>';
    var fl = FLASH; FLASH = '';
    if (!W.length) return fl + '<p class="al-note">Every Want has an alert.</p>';
    return fl + '<p style="margin:4px 0 6px"><button class="al-btn pri" id="al-allw">🔔 Alert me on ' + (W.length === 1 ? 'my Want' : 'all ' + W.length + ' Wants') + '</button></p>' +
      W.map(function (x, i) { return rr(x.card_id, '<small>' + esc([x.printing, x.edition].filter(Boolean).join(' · ') || 'Any version') + '</small>', '<button class="al-btn sm pri" data-want="' + i + '">Alert me</button>'); }).join('');
  }
  function fromWant(x) { return { card_id: x.card_id, from_want: true, active: true, printings: x.printing ? [x.printing] : [], editions: x.edition ? [x.edition] : [] }; }
  function allWants(all) {
    // One click, no confirm (David, 2026-12-02). my_alerts_from_wants uses each Want's version and edition, no other filters.
    all.disabled = true; all.textContent = 'Turning on…';
    rpc('my_alerts_from_wants', {}).then(function (r) {
      r = r || {}; var n = r.added || 0;
      FLASH = '<p class="al-note al-ok">🔔 Alerts on for ' + n + (n === 1 ? ' Want' : ' Wants') + (r.scrolls ? ' · <b>+' + r.scrolls + ' scrolls</b> for your first alert' : '') + '. Each one uses that Want’s version and edition. Tap Edit on any of them to add a max price or other filters.</p>';
      if (window.jtrack) jtrack('alert-all-wants', { n: n });
      if (r.scrolls) try { window.dispatchEvent(new Event('jonin:xp')); } catch (_) {}
      if (TAB !== 'alerts') TAB = 'alerts';
      reload();
    }).catch(fail);
  }
  function wireAlerts() {
    var p = $('#p-tab');
    p.querySelectorAll('[data-prefs]').forEach(function (b) { b.onclick = openPrefs; });
    p.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { openEditor(DATA.alerts.filter(function (a) { return a.id === +b.dataset.edit; })[0]); }; });
    p.querySelectorAll('[data-tog]').forEach(function (b) { b.onclick = function () { var a = DATA.alerts.filter(function (x) { return x.id === +b.dataset.tog; })[0]; b.disabled = true; save(Object.assign({}, a, { active: !a.active })); }; });
    p.querySelectorAll('[data-stog]').forEach(function (b) { b.onclick = function () {
      var a = DATA.sealed.filter(function (x) { return x.id === +b.dataset.stog; })[0]; b.disabled = true;
      rpc('my_sealed_alert_save', { p: { id: a.id, product_id: a.product_id, active: !a.active, editions: a.editions || [], formats: a.formats || [],
        min_price: a.min_price == null ? '' : a.min_price, max_price: a.max_price == null ? '' : a.max_price, include_unknown: a.include_unknown } }).then(reload).catch(fail);
    }; });
    p.querySelectorAll('[data-sdel]').forEach(function (b) { b.onclick = function () { if (!confirm('Delete this alert?')) return; rpc('my_sealed_alert_delete', { p_id: +b.dataset.sdel }).then(reload).catch(fail); }; });
    p.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { if (!confirm('Delete this alert?')) return; rpc('my_alert_delete', { p_id: +b.dataset.del }).then(reload).catch(fail); }; });
    p.querySelectorAll('[data-want]').forEach(function (b) { b.onclick = function () { openEditor(fromWant(WLIST[+b.dataset.want])); }; });
    var all = $('#al-allw');
    if (all) all.onclick = function () { allWants(all); };
    var q = $('#al-q'), res = $('#al-res');
    q.oninput = function () {
      var t = q.value.trim().toLowerCase();
      if (t.length < 2) { res.innerHTML = ''; return; }
      var hits = LIST.filter(function (c) { return c._k.indexOf(t) > -1; }).slice(0, 8);
      res.innerHTML = hits.length ? hits.map(function (c) { return rr(c.id, c.r ? '<small>' + esc(c.r) + '</small>' : '', '<button class="al-btn sm pri" data-add="' + esc(c.id) + '">Alert me</button>'); }).join('') : '<p class="al-msg">No cards match.</p>';
      res.querySelectorAll('[data-add]').forEach(function (b) { b.onclick = function () { openEditor({ card_id: b.dataset.add, active: true }); }; });
    };
  }
  function createAlert() {
    if (TAB !== 'alerts') go('alerts');
    var q = $('#al-q'); if (q) { q.focus(); q.scrollIntoView({ block: 'center' }); }
  }

  function chips(name, opts, sel) {
    sel = sel || [];
    return '<div class="al-chips" data-g="' + name + '">' + opts.map(function (o) {
      var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o;
      return '<button type="button" class="al-chip" data-v="' + esc(v) + '" aria-pressed="' + (sel.indexOf(v) > -1) + '">' + esc(l) + '</button>';
    }).join('') + '</div>';
  }
  function picked(box, name) { return [].slice.call(box.querySelectorAll('[data-g="' + name + '"] [aria-pressed=true]')).map(function (b) { return b.dataset.v; }); }

  function openEditor(a) {
    EDIT = a;
    if (TAB !== 'alerts') { go('alerts'); return; }  // paintAlerts() reopens the editor
    var c = card(a.card_id), box = $('#al-editor');
    var vers = (c.v || []).slice(), eds = (c.ed || []).filter(Boolean);
    (a.printings || []).forEach(function (v) { if (vers.indexOf(v) < 0) vers.push(v); });
    (a.editions || []).forEach(function (v) { if (eds.indexOf(v) < 0) eds.push(v); });
    var g = a.graded === true ? 'slab' : a.graded === false ? 'raw' : 'any';
    box.innerHTML = '<section class="al-ed" aria-labelledby="al-ed-h"><div class="rr" style="border:0;padding-top:0"><img src="' + esc(thumbSrc(a.card_id)) + '" alt="" width="40" height="56"><div style="min-width:0"><h3 id="al-ed-h">' + (a.id ? 'Edit alert' : 'New alert') + '</h3><b>' + esc(c.name) + (c.n ? ' <span>' + esc(c.n) + '</span>' : '') + '</b></div></div>' +
      '<p class="al-note" style="margin:0">Leave a group with nothing picked to match all of it.</p>' +
      (vers.length > 1 ? '<span class="al-lbl">Version</span>' + chips('pr', vers, a.printings) : '') +
      (eds.length > 1 ? '<span class="al-lbl">Edition</span>' + chips('ed', eds, a.editions) : '') +
      '<span class="al-lbl">Raw or graded</span>' + chips('gr', [['any', 'Either'], ['raw', 'Raw only'], ['slab', 'Graded only']], [g]) +
      '<div id="al-slab"><span class="al-lbl">Grading company</span>' + chips('gc', GRADERS, a.graders) +
      '<span class="al-lbl">Lowest grade</span><select id="al-mg" aria-label="Lowest grade">' + GRADES.map(function (x) { return '<option value="' + x + '"' + (String(a.min_grade || '') === x ? ' selected' : '') + '>' + (x ? x + ' or higher' : 'Any grade') + '</option>'; }).join('') + '</select></div>' +
      '<div id="al-raw"><span class="al-lbl">Condition (raw cards)</span>' + chips('cd', CONDS, a.conditions) + '</div>' +
      '<span class="al-lbl">Listing type</span>' + chips('fm', FORMATS, a.formats) +
      '<span class="al-lbl">Price</span><div class="al-pr"><input id="al-min" type="number" min="0" step="1" inputmode="decimal" placeholder="Min $" aria-label="Minimum price" value="' + (a.min_price != null ? a.min_price : '') + '"> to <input id="al-max" type="number" min="0" step="1" inputmode="decimal" placeholder="Max $" aria-label="Maximum price" value="' + (a.max_price != null ? a.max_price : '') + '"></div>' +
      '<label class="al-tog" style="margin-top:12px"><input type="checkbox" id="al-unk"' + (a.include_unknown === false ? '' : ' checked') + '> Also alert when a listing doesn’t say the version, edition or condition</label>' +
      '<p style="margin:12px 0 0;display:flex;gap:8px"><button class="al-btn pri" id="al-save">' + (a.id ? 'Save' : 'Turn on alert') + '</button><button class="al-btn" id="al-cancel">Cancel</button></p><p class="al-msg" id="al-emsg" role="alert"></p></section>';
    var sync = function () { var m = picked(box, 'gr')[0] || 'any'; $('#al-slab').classList.toggle('al-hide', m === 'raw'); $('#al-raw').classList.toggle('al-hide', m === 'slab'); };
    box.querySelectorAll('.al-chips').forEach(function (grp) {
      var one = grp.dataset.g === 'gr';
      grp.querySelectorAll('.al-chip').forEach(function (b) {
        b.onclick = function () {
          if (one) grp.querySelectorAll('.al-chip').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
          else b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
          sync();
        };
      });
    });
    sync();
    $('#al-cancel').onclick = function () { box.innerHTML = ''; EDIT = null; };
    $('#al-save').onclick = function () {
      var m = picked(box, 'gr')[0] || 'any', mn = $('#al-min').value, mx = $('#al-max').value;
      if (mn !== '' && mx !== '' && +mn > +mx) { $('#al-emsg').textContent = 'Min price is above max price.'; return; }
      this.disabled = true;
      save({ id: a.id || null, card_id: a.card_id, active: a.id ? a.active : true, from_want: !!a.from_want,
        printings: picked(box, 'pr'), editions: picked(box, 'ed'),
        graded: m === 'any' ? null : m === 'slab',
        graders: m === 'raw' ? [] : picked(box, 'gc'), min_grade: m === 'raw' ? '' : $('#al-mg').value,
        conditions: m === 'slab' ? [] : picked(box, 'cd'), formats: picked(box, 'fm'),
        min_price: mn, max_price: mx, include_unknown: $('#al-unk').checked }, true);
    };
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function save(a, fromEditor) {
    var body = Object.assign({}, a);
    ['sent', 'last_sent', 'created_at'].forEach(function (k) { delete body[k]; });
    if (body.min_price == null) body.min_price = ''; if (body.max_price == null) body.max_price = ''; if (body.min_grade == null) body.min_grade = '';
    if (!body.id) delete body.id;
    return rpc('my_alert_save', { p: body }).then(function () {
      if (window.jtrack) jtrack(a.id ? 'alert-edit' : 'alert-create', { card: a.card_id, from_want: !!a.from_want });
      EDIT = null; reload();
    }).catch(function (e) {
      if (fromEditor && $('#al-emsg')) { $('#al-emsg').textContent = e.message; $('#al-emsg').classList.add('al-err'); var s = $('#al-save'); if (s) s.disabled = false; } else fail(e);
    });
  }
  function fail(e) { alert(e && e.message ? e.message : 'Something went wrong. Try again.'); reload(); }

  /* ---------- data ---------- */
  function norm(h, i) {
    if (h.lead) { h._k = ['new collection', h.title, h.note, h.where, h.value].join(' ').toLowerCase(); h.mv = null; return h; }
    var c = card(h.card_id), st = SETS[h.sealed ? h.set_id : c.s];
    h._k = (h.sealed ? [h.product_name, 'sealed', st && st.name, h.title] : [c.name, c.n, st && st.name, h.title, c.r]).join(' ').toLowerCase();
    // every inbox / history link carries the affiliate tag: jonin_card-alert_<card> or jonin_sealed-alert_<product>
    if (!h.featured) h.url = h.sealed ? epn(h.url, 'sealed-alert', h.product_id) : epn(h.url, 'card-alert', h.card_id ? slug(h.card_id) : '');
    if (h.sealed) h.id = null;
    if (FROM_HISTORY) { h.id = null; h.new = false; h.sent_at = h.sent_at || ''; }
    h.mv = marketFor(h);
    return h;
  }
  function reload() {
    // Lead alerts for vendors (db/142) always show here, whatever the site-inbox setting (David, Dec 18).
    return Promise.all([rpc('my_alerts'), PREFS.site_on ? rpc('my_alert_inbox', { p_limit: INBOX_LIMIT }) : rpc('my_alert_history', { p_limit: INBOX_LIMIT }),
      rpc('my_lead_notices').catch(function () { return []; })]).then(function (r) {
      DATA = r[0] || { alerts: [], wants: [] }; DATA.sealed = DATA.sealed || [];
      FROM_HISTORY = !PREFS.site_on;
      var leads = r[2] || [];
      var raw = (r[1] || []).concat(leads).sort(function (a, b) { return String(b.sent_at || '').localeCompare(String(a.sent_at || '')); });
      var firstCard = raw.filter(function (x) { return !x.sealed && !x.lead; })[0];
      CAN_ARCHIVE = !FROM_HISTORY && !!firstCard && Object.prototype.hasOwnProperty.call(firstCard, 'dismissed');
      return loadMarket(raw.map(function (x) { return x.card_id; })).then(function () {
        ITEMS = raw.map(norm);
        var add = new URLSearchParams(location.search).get('add');
        if (add && CARDS[add] && !reload.done) {
          reload.done = true;
          var have = DATA.alerts.filter(function (a) { return a.card_id === add; })[0];
          EDIT = have || { card_id: add, active: true }; TAB = 'alerts';
        }
        paint();
        if (location.hash === '#wants' && !reload.sw) { reload.sw = true; var ws = document.getElementById('wants'); if (ws) ws.scrollIntoView({ block: 'start' }); }
        if (ITEMS.some(function (x) { return x.new; })) rpc('my_alert_inbox_seen').then(function () { if (window.JoninAcct && JoninAcct.alerts) JoninAcct.alerts(0); }).catch(function () {});
      });
    });
  }

  function takeLinkTokens() {
    var h = new URLSearchParams(location.hash.slice(1));
    if (h.get('access_token')) {
      try { var cur = JSON.parse(localStorage.getItem(TK) || 'null') || {}; var tgt = cur.currentSession || cur;
        tgt.access_token = h.get('access_token'); if (h.get('refresh_token')) tgt.refresh_token = h.get('refresh_token');
        if (h.get('expires_at')) tgt.expires_at = +h.get('expires_at'); localStorage.setItem(TK, JSON.stringify(cur)); } catch (_) {}
    }
    if (h.get('access_token') || h.get('error') || /linked=/.test(location.search)) {
      if (h.get('error_description')) LINK_ERR = 'Discord didn’t connect: ' + h.get('error_description');
      OPEN_PREFS = true;  // back from Discord: show where alerts go so they can turn DMs on
      window.history.replaceState(null, '', '/alerts/');
    }
  }
  var LINK_ERR = '', OPEN_PREFS = location.hash === '#prefs';
  // "Connect Discord" in the account menu opens /alerts/?connect=discord: start the link flow once the page is drawn.
  var AUTO_CONNECT = /[?&]connect=discord/.test(location.search);
  if (AUTO_CONNECT) window.history.replaceState(null, '', '/alerts/' + location.hash);
  takeLinkTokens();
  var h0 = location.hash.slice(1); if (['inbox', 'alerts', 'archived'].indexOf(h0) > -1) TAB = h0;
  if (h0 === 'wants') TAB = 'alerts';  // Next mission link (2026-12-02): open the Alerts tab at the Wants list

  function start() {
    if (hact) hact.hidden = true;
    if (!session()) { loadCards().then(signedOut); return; }
    skeleton();
    Promise.all([loadCards(), rpc('my_alert_prefs')]).then(function (r) {
      PREFS = r[1];
      if (!PREFS || !PREFS.club) { notClub(); return; }
      return reload().then(function () {
        if (hact) {
          hact.hidden = false;
          $('#al-new').onclick = createAlert;
          var sb = $('#al-set'); sb.innerHTML = ICO.gear; sb.onclick = function () { history.replaceState(null, '', '/alerts/#prefs'); openPrefs(); };
        }
        if (OPEN_PREFS || AUTO_CONNECT) {
          OPEN_PREFS = false; openPrefs();
          if (LINK_ERR) { $('#al-lerr').textContent = LINK_ERR; LINK_ERR = ''; }
          var lk = $('#al-link'); if (AUTO_CONNECT && lk) { AUTO_CONNECT = false; lk.click(); }
        }
      });
    }).catch(loadError);
  }

  function loadCards() {
    if (LIST.length) return Promise.resolve();
    // alerts-cards.json: a small copy of the card list made by build_pages.py (names, versions, editions, thumbs, rarity)
    return fetch('/alerts-cards.json').then(function (r) { return r.json(); }).then(function (d) {
      (d.sets || []).forEach(function (x) { SETS[x[0]] = { id: x[0], name: x[1] }; });
      LIST = (d.cards || []).map(function (x) {
        var t = x[5] || '', c = { s: x[0], n: x[1], name: x[2], v: x[3] || [], ed: x[4] || [], r: x[6] || '', th: t ? (/^https?:/.test(t) ? t : d.th + t) : '' };
        c.id = c.s + ':' + c.n; c._k = (c.name + ' ' + c.n + ' ' + (SETS[c.s] ? SETS[c.s].name : '')).toLowerCase(); CARDS[c.id] = c; return c;
      });
    }).catch(function () {});
  }

  window.addEventListener('hashchange', function () {
    var t = location.hash.slice(1);
    if (!DATA) return;
    if (t === 'prefs') openPrefs(); else if (['inbox', 'alerts', 'archived'].indexOf(t) > -1 && t !== TAB) go(t, true);
  });
  start();
  window.addEventListener('storage', function (e) { if (e.key === TK) start(); });
})();
