/* jonin.cards /alerts/ page: Jonin Club want-list alerts (David, 2026-12-01).
   A member turns an alert on for any card (?add=<card id> opens it) or for any of their collection Wants, sets any
   filters, and gets a Discord DM and/or email the moment a matching NEW listing is seen (sleepers-scanner's 1-minute
   Naruto search calls jonin_queue_alerts in Supabase). Supabase RPCs (db/067_want_alerts.sql): my_alert_prefs,
   my_alert_prefs_save, my_alerts, my_alert_save, my_alert_delete, my_alert_history, my_alert_inbox, my_alert_inbox_seen. Club only.
   Members choose where alerts go (David, Dec 1): on the site (header bell + inbox here), Discord DM, email. New members start
   with the site only. Connect Discord links a Discord login to their account (Supabase manual identity linking). */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var TK = 'sb-cfzpayanhvvqtkuqfgof-auth-token';
  var GRADERS = ['PSA', 'BGS', 'CGC', 'SGC', 'TAG', 'ACE'];
  var GRADES = ['', '1', '2', '3', '4', '5', '6', '7', '8', '8.5', '9', '9.5', '10'];
  var CONDS = [['NM', 'Near Mint'], ['LP', 'Lightly Played'], ['MP', 'Moderately Played'], ['HP', 'Heavily Played'], ['DMG', 'Damaged']];
  var FORMATS = [['BIN', 'Buy It Now'], ['AUCTION', 'Auction'], ['OFFER', 'Accepts offers']];
  var css = document.createElement('style');
  css.textContent =
    '.al-box{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:16px 18px;margin:0 0 16px}' +
    '.al-box h2{margin:0 0 8px;font-size:20px}.al-row{display:flex;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}' +
    '.al-row:first-of-type{border-top:0}.al-row img{width:44px;height:62px;object-fit:cover;border-radius:5px;flex:none;background:var(--bg)}' +
    '.al-main{flex:1;min-width:0}.al-main b{display:block}.al-main small{display:block;color:var(--mute);font-size:13px}' +
    '.al-act{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}' +
    '.al-btn{min-height:36px;padding:6px 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:inherit;font:600 13px Inter,system-ui,sans-serif;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:6px}' +
    '.al-btn.pri{background:var(--acc);border-color:var(--acc);color:var(--bg)}.al-btn.del{color:#ff8a80}' +
    '.al-tog{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-size:14px;margin:4px 16px 4px 0}' +
    '.al-tog input{width:18px;height:18px;accent-color:var(--acc)}' +
    '.al-chips{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 12px}.al-chip{min-height:34px;padding:5px 12px;border-radius:99px;border:1px solid var(--line);background:var(--bg);color:inherit;font:500 13px Inter,system-ui,sans-serif;cursor:pointer}' +
    '.al-chip[aria-pressed=true]{background:rgba(242,193,78,.15);border-color:#F2C14E;color:#F2C14E;font-weight:600}' +
    '.al-ed{border:1px solid #F2C14E;border-radius:14px;padding:16px 18px;margin:0 0 16px;background:var(--panel)}' +
    '.al-ed h3{margin:0 0 4px;font:800 20px "Baloo 2",sans-serif}.al-lbl{display:block;font-size:12px;color:var(--mute);margin:10px 0 2px;text-transform:uppercase;letter-spacing:.04em}' +
    '.al-pr{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.al-pr input,.al-ed select,.al-q{min-height:40px;padding:6px 10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:inherit;font:15px Inter,system-ui,sans-serif}' +
    '.al-pr input{width:110px}.al-q{width:100%;max-width:420px}.al-res{display:grid;gap:0;margin-top:6px;max-width:520px}' +
    '.al-on{color:#6FB27A;font-weight:600}.al-off{color:var(--mute)}.al-msg{color:var(--mute);font-size:14px;margin:6px 0 0}.al-err{color:#ff8a80}' +
    '.al-note{font-size:13px;color:var(--mute);margin:6px 0 0}.al-hide{display:none!important}';
  document.head.appendChild(css);

  var $ = function (q) { return document.querySelector(q); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function session() { var s = null; try { s = JSON.parse(localStorage.getItem(TK) || 'null'); } catch (_) {} if (s && s.currentSession) s = s.currentSession; return s && s.access_token && s.user && (!s.expires_at || s.expires_at * 1000 > Date.now()) ? s : null; }
  function rpc(name, body) {
    var s = session();
    return fetch(SUPA + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + (s ? s.access_token : KEY), 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = t ? JSON.parse(t) : null; } catch (_) {} if (!r.ok) throw new Error((j && j.message) || ('error ' + r.status)); return j; }); });
  }
  function money(n) { return n == null || n === '' ? '' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function ago(t) { if (!t) return ''; var m = (Date.now() - new Date(t)) / 6e4; return m < 60 ? Math.max(1, Math.round(m)) + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago'; }
  function slug(id) { return id.toLowerCase().replace(':', '-'); }

  var CARDS = {}, SETS = {}, LIST = [], PREFS = null, DATA = null, EDIT = null, INBOX = [];
  var app = $('#alerts');
  function card(id) { return CARDS[id] || { name: id, n: '', s: '', v: [], ed: [] }; }
  function cardLine(id) { var c = card(id), st = SETS[c.s]; return esc(c.name) + (c.n ? ' <span class="al-off">' + esc(c.n) + '</span>' : '') + (st ? '<small>' + esc(st.name) + '</small>' : ''); }
  function thumb(id) { var c = card(id); return '<img src="' + esc(c.th || c.img || '/og.png') + '" alt="" loading="lazy">'; }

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
    return p.length ? p.join(' · ') : 'Every new listing';
  }

  function signedOut() {
    app.innerHTML = '<div class="al-box"><h2>Sign in to set up alerts</h2><p class="mt">Alerts ping you on the site, by Discord DM or by email the moment a card you want is listed.</p>' +
      '<p class="btns"><a class="al-btn pri" href="/#signin">Sign in</a> <a class="al-btn" href="/club/">What’s in Jonin Club</a></p></div>';
  }
  function notClub() {
    var add = new URLSearchParams(location.search).get('add'), c = add && card(add);
    app.innerHTML = '<div class="al-box"><h2>Alerts are part of Jonin Club</h2><p class="mt">Pick the cards you’re hunting, set your filters (version, edition, grade, condition, price) and get pinged on the site, by Discord DM or by email the moment one is listed.</p>' +
      '<p class="al-note" style="margin:0 0 8px">$9.99 a month or $89 a year. Cancel anytime.</p>' +
      '<p class="btns"><a class="al-btn pri" href="/club/' + (add ? '?card=' + encodeURIComponent(add) + '&name=' + encodeURIComponent(c.name || '') : '') + '#join" data-jt="alerts-join">Join Jonin Club</a> <a class="al-btn" href="/club/">What’s included</a></p></div>';
  }

  function delivery() {
    var p = PREFS;
    var on = p.site_on || p.discord_on || p.email_on;
    return '<section class="al-box" id="al-del"><h2>Where alerts go</h2><p class="al-note" style="margin:0 0 6px">Pick as many as you like.</p>' +
      '<label class="al-tog"><input type="checkbox" id="al-st"' + (p.site_on ? ' checked' : '') + '> 🔔 On jonin.cards <span class="al-off">(the bell at the top of the site)</span></label><br>' +
      '<label class="al-tog"><input type="checkbox" id="al-dc"' + (p.discord_on ? ' checked' : '') + (p.discord_linked ? '' : ' disabled') + '> Discord DM</label>' +
      (p.discord_linked ? '' : '<button type="button" class="al-btn" id="al-link">Connect Discord</button>') + '<br>' +
      '<label class="al-tog"><input type="checkbox" id="al-em"' + (p.email_on ? ' checked' : '') + '> Email' + (p.email ? ' <span class="al-off">(' + esc(p.email) + ')</span>' : '') + '</label>' +
      (p.discord_linked ? '<p class="al-note">Discord DMs come from the Jonin bot, so you need to be in the <a href="/club/#discord">Jonin Club Discord</a> for them to reach you.</p>'
        : '<p class="al-note">To get Discord DMs, connect your Discord account first.</p>') +
      (p.discord_failing ? '<p class="al-msg al-err">Your last Discord DM didn’t go through. Make sure you’re still in the <a href="/club/#discord">Jonin Club Discord</a> and that your DMs are open.</p>' : '') +
      (!on ? '<p class="al-msg al-err">Everything is off, so your alerts won’t reach you. Turn one on.</p>' : '') +
      '<p class="al-msg al-err" id="al-lerr"></p></section>';
  }

  function inbox(I) {
    var n = I.filter(function (x) { return x.new; }).length;
    return '<section class="al-box" id="inbox"><h2>🔔 New listings for you' + (n ? ' · <span style="color:#F2C14E">' + n + ' new</span>' : '') + '</h2>' +
      (I.length ? I.map(function (h) {
        var v = [h.printing && h.printing !== '?' ? h.printing : '', h.edition && h.edition !== '?' ? h.edition : '', h.grader && h.grader !== 'Raw' ? h.grader + ' ' + (h.grade || '') : 'Raw', h.kind === 'AUCTION' ? 'Auction' : 'Buy It Now'].filter(Boolean).join(' · ');
        return '<div class="al-row"' + (h.new ? ' style="background:rgba(242,193,78,.07);border-radius:10px;padding-left:8px"' : '') + '>' + (h.image_url ? '<img src="' + esc(h.image_url) + '" alt="" loading="lazy">' : thumb(h.card_id)) +
          '<div class="al-main"><b>' + (h.new ? '<span style="color:#F2C14E">● </span>' : '') + cardLine(h.card_id) + '</b><small>' + esc(v) + '</small><small><b style="display:inline">' + money(h.price) + '</b> · ' + ago(h.sent_at) + (h.state !== 'active' ? ' · <span class="al-off">ended or sold</span>' : '') + '</small></div>' +
          '<div class="al-act">' + (h.state === 'active' && /^https:\/\//.test(h.url || '') ? '<a class="al-btn pri" href="' + esc(h.url) + '" target="_blank" rel="noopener sponsored" data-jt="alert-inbox-click">View on eBay</a>' : '') + '</div></div>';
      }).join('') : '<p class="mt">Nothing yet. New listings that match your alerts show up here the minute they’re listed.</p>') + '</section>';
  }

  function alertRows() {
    var A = DATA.alerts;
    if (!A.length) return '<p class="mt">No alerts yet. Turn one on for a card you want below, or add any card.</p>';
    return A.map(function (a) {
      return '<div class="al-row" data-id="' + a.id + '">' + thumb(a.card_id) + '<div class="al-main"><b><a href="/card/' + slug(a.card_id) + '/">' + cardLine(a.card_id) + '</a></b>' +
        '<small>' + esc(summary(a)) + '</small><small>' + (a.active ? '<span class="al-on">● On</span>' : '<span class="al-off">● Paused</span>') +
        (a.sent ? ' · ' + a.sent + (a.sent === 1 ? ' alert' : ' alerts') + ' sent · last ' + ago(a.last_sent) : ' · nothing sent yet') + '</small></div>' +
        '<div class="al-act"><button class="al-btn" data-edit="' + a.id + '">Edit</button><button class="al-btn" data-tog="' + a.id + '">' + (a.active ? 'Pause' : 'Turn on') + '</button>' +
        '<button class="al-btn del" data-del="' + a.id + '" aria-label="Delete alert">✕</button></div></div>';
    }).join('');
  }

  function wantKey(card_id, pr, ed) { return card_id + '|' + (pr || '') + '|' + (ed || ''); }
  var WLIST = [];

  function history(H) {
    if (!H.length) return '<p class="mt">No alerts sent yet.</p>';
    return H.map(function (h) {
      return '<div class="al-row">' + (h.image_url ? '<img src="' + esc(h.image_url) + '" alt="" loading="lazy">' : thumb(h.card_id)) +
        '<div class="al-main"><b>' + cardLine(h.card_id) + '</b><small>' + esc(h.title || '') + '</small><small>' + money(h.price) + ' · ' + ago(h.sent_at) + (h.state !== 'active' ? ' · <span class="al-off">ended or sold</span>' : '') + '</small></div>' +
        '<div class="al-act">' + (h.state === 'active' ? '<a class="al-btn" href="' + esc(h.url) + '" target="_blank" rel="noopener sponsored" data-jt="alert-history-click">View on eBay</a>' : '') + '</div></div>';
    }).join('');
  }

  function paint(H) {
    var w = DATA.wants, on = {};
    DATA.alerts.forEach(function (a) {
      on[wantKey(a.card_id, a.printings && a.printings.length === 1 ? a.printings[0] : '', a.editions && a.editions.length === 1 ? a.editions[0] : '')] = 1;
      if (!(a.printings && a.printings.length) && !(a.editions && a.editions.length)) on[a.card_id + '|any'] = 1;
    });
    WLIST = w.filter(function (x) { return !on[wantKey(x.card_id, x.printing, x.edition)] && !on[x.card_id + '|any']; });
    DATA._w = WLIST;
    app.innerHTML = (PREFS.site_on ? inbox(INBOX) : '') + '<div id="al-editor"></div>' + delivery() +
      '<section class="al-box"><h2>My alerts · ' + DATA.alerts.filter(function (a) { return a.active; }).length + ' on</h2>' + alertRows() +
      '<span class="al-lbl" style="margin-top:14px">Add an alert for any card</span><input class="al-q" id="al-q" type="search" placeholder="Card name or number, e.g. Itachi or PR-073" autocomplete="off"><div class="al-res" id="al-res"></div></section>' +
      '<section class="al-box"><h2>My Wants</h2><p class="al-note" style="margin:0 0 8px">Cards you marked as Wants in your collection. Turn an alert on for any of them.</p>' + wantRows2() + '</section>' +
      (PREFS.site_on ? '' : '<section class="al-box"><h2>Recent alerts</h2>' + history(H) + '</section>') +
      '<p class="al-note">Alerts are for new listings on eBay, checked every minute. Listings that don’t say the version, edition or condition still alert unless you turn that off in an alert’s filters.</p>';
    wire();
  }
  function wantRows2() {
    var W = WLIST;
    if (!DATA.wants.length) return '<p class="mt">You haven’t marked any Wants yet. Tap ♡ Want on a card page or in <a href="/#mine">My collection</a>, and they’ll show here.</p>';
    if (!W.length) return '<p class="mt">Every Want has an alert. 🎯</p>';
    return (W.length > 1 ? '<p class="btns" style="margin:0 0 6px"><button class="al-btn pri" id="al-allw">🔔 Turn on alerts for all ' + W.length + ' Wants</button></p>' : '') +
      W.map(function (x, i) {
        return '<div class="al-row">' + thumb(x.card_id) + '<div class="al-main"><b>' + cardLine(x.card_id) + '</b><small>' + esc([x.printing, x.edition].filter(Boolean).join(' · ') || 'Any version') + '</small></div>' +
          '<div class="al-act"><button class="al-btn pri" data-want="' + i + '">🔔 Alert me</button></div></div>';
      }).join('');
  }

  function fromWant(x) { return { card_id: x.card_id, from_want: true, active: true, printings: x.printing ? [x.printing] : [], editions: x.edition ? [x.edition] : [] }; }

  function wire() {
    var em = $('#al-em'), dc = $('#al-dc'), stb = $('#al-st');
    var savePrefs = function () { rpc('my_alert_prefs_save', { p_site_on: stb.checked, p_discord_on: dc.checked, p_email_on: em.checked }).then(function (p) { PREFS = p; reload(); }).catch(fail); };
    em.onchange = savePrefs; dc.onchange = savePrefs; stb.onchange = savePrefs;
    var lk = $('#al-link');
    if (lk && AUTO_CONNECT) { AUTO_CONNECT = false; setTimeout(function () { lk.click(); }, 0); }
    if (lk) lk.onclick = function () {
      var s = session(); lk.disabled = true; lk.textContent = 'Opening Discord…';
      fetch(SUPA + '/auth/v1/user/identities/authorize?provider=discord&skip_http_redirect=true&redirect_to=' + encodeURIComponent(location.origin + '/alerts/?linked=discord'),
        { headers: { apikey: KEY, Authorization: 'Bearer ' + s.access_token } })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.url) throw new Error(j.msg || j.message || ('error ' + r.status)); return j.url; }); })
        .then(function (u) { if (window.jtrack) jtrack('alert-connect-discord', {}); location.href = u; })
        .catch(function (e) { lk.disabled = false; lk.textContent = 'Connect Discord'; $('#al-lerr').textContent = 'Couldn’t connect Discord: ' + e.message; });
    };
    app.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { openEditor(DATA.alerts.filter(function (a) { return a.id === +b.dataset.edit; })[0]); }; });
    app.querySelectorAll('[data-tog]').forEach(function (b) { b.onclick = function () { var a = DATA.alerts.filter(function (x) { return x.id === +b.dataset.tog; })[0]; b.disabled = true; save(Object.assign({}, a, { active: !a.active })); }; });
    app.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { if (!confirm('Delete this alert?')) return; rpc('my_alert_delete', { p_id: +b.dataset.del }).then(reload).catch(fail); }; });
    app.querySelectorAll('[data-want]').forEach(function (b) { b.onclick = function () { openEditor(fromWant(WLIST[+b.dataset.want])); }; });
    var all = $('#al-allw');
    if (all) all.onclick = function () {
      if (!confirm('Turn on alerts for all ' + WLIST.length + ' Wants? Each uses the Want’s version and edition, with no other filters. You can edit any of them after.')) return;
      all.disabled = true; all.textContent = 'Turning on…';
      WLIST.reduce(function (p, x) { return p.then(function () { return rpc('my_alert_save', { p: fromWant(x) }); }); }, Promise.resolve())
        .then(function () { if (window.jtrack) jtrack('alert-all-wants', { n: WLIST.length }); reload(); }).catch(fail);
    };
    var q = $('#al-q'), res = $('#al-res');
    q.oninput = function () {
      var t = q.value.trim().toLowerCase();
      if (t.length < 2) { res.innerHTML = ''; return; }
      var hits = LIST.filter(function (c) { return c._k.indexOf(t) > -1; }).slice(0, 8);
      res.innerHTML = hits.length ? hits.map(function (c) { return '<div class="al-row">' + thumb(c.id) + '<div class="al-main"><b>' + cardLine(c.id) + '</b></div><div class="al-act"><button class="al-btn pri" data-add="' + esc(c.id) + '">🔔 Alert me</button></div></div>'; }).join('') : '<p class="al-msg">No cards match.</p>';
      res.querySelectorAll('[data-add]').forEach(function (b) { b.onclick = function () { openEditor({ card_id: b.dataset.add, active: true }); }; });
    };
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
    var c = card(a.card_id), box = $('#al-editor');
    var vers = (c.v || []).slice(), eds = (c.ed || []).slice();
    (a.printings || []).forEach(function (v) { if (vers.indexOf(v) < 0) vers.push(v); });
    (a.editions || []).forEach(function (v) { if (eds.indexOf(v) < 0) eds.push(v); });
    var g = a.graded === true ? 'slab' : a.graded === false ? 'raw' : 'any';
    box.innerHTML = '<section class="al-ed"><div class="al-row" style="border:0;padding-top:0">' + thumb(a.card_id) + '<div class="al-main"><h3>' + (a.id ? 'Edit alert' : 'New alert') + '</h3><b>' + cardLine(a.card_id) + '</b></div></div>' +
      '<p class="al-note" style="margin:0">Leave a group with nothing picked to match all of it.</p>' +
      (vers.length > 1 ? '<span class="al-lbl">Version</span>' + chips('pr', vers, a.printings) : '') +
      (eds.length > 1 ? '<span class="al-lbl">Edition</span>' + chips('ed', eds, a.editions) : '') +
      '<span class="al-lbl">Raw or graded</span>' + chips('gr', [['any', 'Either'], ['raw', 'Raw only'], ['slab', 'Graded only']], [g]) +
      '<div id="al-slab"><span class="al-lbl">Grading company</span>' + chips('gc', GRADERS, a.graders) +
      '<span class="al-lbl">Lowest grade</span><select id="al-mg">' + GRADES.map(function (x) { return '<option value="' + x + '"' + (String(a.min_grade || '') === x ? ' selected' : '') + '>' + (x ? x + ' or higher' : 'Any grade') + '</option>'; }).join('') + '</select></div>' +
      '<div id="al-raw"><span class="al-lbl">Condition (raw cards)</span>' + chips('cd', CONDS, a.conditions) + '</div>' +
      '<span class="al-lbl">Listing type</span>' + chips('fm', FORMATS, a.formats) +
      '<span class="al-lbl">Price</span><div class="al-pr"><input id="al-min" type="number" min="0" step="1" inputmode="decimal" placeholder="Min $" value="' + (a.min_price != null ? a.min_price : '') + '"> to <input id="al-max" type="number" min="0" step="1" inputmode="decimal" placeholder="Max $" value="' + (a.max_price != null ? a.max_price : '') + '"></div>' +
      '<label class="al-tog" style="margin-top:12px"><input type="checkbox" id="al-unk"' + (a.include_unknown === false ? '' : ' checked') + '> Also alert when a listing doesn’t say the version, edition or condition</label>' +
      '<p class="btns" style="margin-top:12px"><button class="al-btn pri" id="al-save">' + (a.id ? 'Save' : '🔔 Turn on alert') + '</button> <button class="al-btn" id="al-cancel">Cancel</button></p><p class="al-msg" id="al-emsg"></p></section>';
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
    }).catch(function (e) { if (fromEditor && $('#al-emsg')) { $('#al-emsg').textContent = e.message; $('#al-emsg').classList.add('al-err'); } else fail(e); });
  }

  function fail(e) { alert(e && e.message ? e.message : 'Something went wrong. Try again.'); reload(); }

  function reload() {
    return Promise.all([rpc('my_alerts'), rpc('my_alert_history', { p_limit: 20 }), rpc('my_alert_inbox', { p_limit: 50 })]).then(function (r) {
      DATA = r[0] || { alerts: [], wants: [] }; INBOX = r[2] || []; paint(r[1] || []);
      if (INBOX.some(function (x) { return x.new; })) rpc('my_alert_inbox_seen').then(function () { if (window.JoninAcct && JoninAcct.alerts) JoninAcct.alerts(0); }).catch(function () {});
      if (location.hash === '#inbox' && !reload.jumped) { reload.jumped = true; var ib = $('#inbox'); if (ib) ib.scrollIntoView(); }
      var add = new URLSearchParams(location.search).get('add');
      if (add && CARDS[add] && !reload.done) {
        reload.done = true;
        var have = DATA.alerts.filter(function (a) { return a.card_id === add; })[0];
        openEditor(have || { card_id: add, active: true });
      }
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
      if (h.get('error_description')) setTimeout(function () { var e = $('#al-lerr'); if (e) e.textContent = 'Discord didn’t connect: ' + h.get('error_description'); }, 1500);
      window.history.replaceState(null, '', '/alerts/');
    }
  }
  // "Connect Discord" in the account menu opens /alerts/?connect=discord: start the link flow once the page is drawn.
  var AUTO_CONNECT = /[?&]connect=discord/.test(location.search);
  if (AUTO_CONNECT) window.history.replaceState(null, '', '/alerts/' + location.hash);
  takeLinkTokens();

  function start() {
    if (!session()) { loadCards().then(signedOut); return; }
    Promise.all([loadCards(), rpc('my_alert_prefs')]).then(function (r) {
      PREFS = r[1];
      if (!PREFS || !PREFS.club) { notClub(); return; }
      return reload();
    }).catch(function (e) { app.innerHTML = '<div class="al-box"><p class="al-err">Couldn’t load your alerts: ' + esc(e.message) + '</p></div>'; });
  }

  function loadCards() {
    // alerts-cards.json: a small copy of the card list made by build_pages.py (names, versions, editions, thumbs)
    return fetch('/alerts-cards.json').then(function (r) { return r.json(); }).then(function (d) {
      (d.sets || []).forEach(function (x) { SETS[x[0]] = { id: x[0], name: x[1] }; });
      LIST = (d.cards || []).map(function (x) {
        var t = x[5] || '', c = { s: x[0], n: x[1], name: x[2], v: x[3] || [], ed: x[4] || [], th: t ? (/^https?:/.test(t) ? t : d.th + t) : '' };
        c.id = c.s + ':' + c.n; c._k = (c.name + ' ' + c.n + ' ' + (SETS[c.s] ? SETS[c.s].name : '')).toLowerCase(); CARDS[c.id] = c; return c;
      });
    }).catch(function () {});
  }

  start();
  window.addEventListener('storage', function (e) { if (e.key === TK) start(); });
})();
