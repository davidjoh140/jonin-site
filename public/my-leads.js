/* jonin.cards /my-leads/: a vendor's live lots (David OK 2026-12-18). Opened from "My leads" in the profile menu.
   Reads my_vendor_leads() (db/141): every live lot David passed this signed-in vendor, one row per lead, closed and expired
   links hidden. Clicking a lot opens its /lot/ page (the full shared comp). Filters: rough value, search (PLACEHOLDER picks). No claiming (David, Dec 18). */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var TK = 'sb-cfzpayanhvvqtkuqfgof-auth-token', FN = SUPA + '/functions/v1/lot-view';
  var box = document.getElementById('mlx'); if (!box) return;
  var css = document.createElement('style');
  css.textContent =
    '.mlf{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px}' +
    '.mlf button{font:inherit;font-size:13px;padding:7px 12px;border-radius:999px;border:1px solid var(--line);background:none;color:var(--ink);cursor:pointer}' +
    '.mlf button.on{background:var(--acc,#E8743B);border-color:var(--acc,#E8743B);color:var(--onacc,#1A0F02);font-weight:600}' +
    '.mlf select,.mlf input{font:inherit;font-size:14px;padding:7px 10px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:var(--ink)}' +
    '.mlf input{flex:1 1 180px;min-width:0}' +
    '.mll{display:grid;gap:10px}' +
    '.mlr{display:grid;grid-template-columns:96px 1fr auto;gap:14px;align-items:center;padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);color:inherit;text-decoration:none}' +
    '.mlr:hover{border-color:var(--acc,#E8743B)}' +
    '.mlr img,.mlr .ph{width:96px;height:96px;object-fit:cover;border-radius:10px;background:var(--line);display:block}' +
    '.mlr h2{font-size:17px;margin:0 0 4px}.mlr .mt{margin:0;font-size:13px}' +
    '.mlr dl{display:flex;flex-wrap:wrap;gap:4px 16px;margin:6px 0 0;font-size:13px}.mlr dt{display:inline;color:var(--mute)}.mlr dd{display:inline;margin:0 0 0 4px;font-weight:600}' +
    '.mls{font-size:12px;font-weight:700;border-radius:8px;padding:4px 9px;border:1px solid var(--line);white-space:nowrap}' +
    '.mls.open{color:#3fb950;border-color:#3fb95066}.mls.mine{color:#F2C14E;border-color:#F2C14E66}.mls.taken{color:var(--mute)}' +
    '.mlr .go{font-size:13px;color:var(--acc,#E8743B);margin-top:6px;display:block;text-align:right}' +
    '@media(max-width:560px){.mlr{grid-template-columns:72px 1fr}.mlr img,.mlr .ph{width:72px;height:72px}.mlr>div:last-child{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center}}';
  document.head.appendChild(css);

  var F = { val: '', q: '' }, ROWS = [];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function session() { var s = null; try { s = JSON.parse(localStorage.getItem(TK) || 'null'); } catch (_) {} if (s && s.currentSession) s = s.currentSession; return s && s.access_token && s.user && (!s.expires_at || s.expires_at * 1000 > Date.now()) ? s : null; }
  function ago(iso) { var d = Math.floor((Date.now() - new Date(iso)) / 864e5); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; }

  function row(r) {
    var info = [['Where', r.where], ['Cards', r.cards], ['Value', r.value], ['Asking', r.asking], ['Whole lot', r.whole_lot]].filter(function (x) { return x[1]; });
    var img = r.photo ? '<img loading="lazy" alt="" src="' + FN + '?t=' + encodeURIComponent(r.token) + '&n=' + (+r.photo) + '">' : '<span class="ph"></span>';
    return '<a class="mlr" href="/lot/?t=' + encodeURIComponent(r.token) + '">' + img +
      '<div><h2>' + esc(r.title) + '</h2>' + (r.note ? '<p class="mt">' + esc(r.note) + '</p>' : '') +
      (info.length ? '<dl>' + info.map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') + '</dl>' : '') +
      '<p class="mt" style="margin-top:6px">Sent ' + ago(r.sent) + (r.photos ? ' · ' + r.photos + ' photo' + (r.photos > 1 ? 's' : '') : '') + '</p></div>' +
      '<div><span class="go">See the comp →</span></div></a>';
  }
  function draw() {
    var vals = []; ROWS.forEach(function (r) { if (r.value && vals.indexOf(r.value) < 0) vals.push(r.value); });
    var q = F.q.toLowerCase();
    var list = ROWS.filter(function (r) {
      return (!F.val || r.value === F.val) &&
        (!q || [r.title, r.note, r.where, r.cards, r.value, r.asking].join(' ').toLowerCase().indexOf(q) >= 0);
    });
    box.innerHTML = '<div class="mlf">' +
      (vals.length > 1 ? '<select id="mlv" aria-label="Rough value"><option value="">Any value</option>' + vals.map(function (v) { return '<option' + (v === F.val ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select>' : '') +
      '<input id="mlq" type="search" placeholder="Search lots" aria-label="Search lots" value="' + esc(F.q) + '"></div>' +
      (list.length ? '<div class="mll">' + list.map(row).join('') + '</div>' : '<p class="mt">' + (ROWS.length ? 'No lots match these filters.' : 'No live lots right now. When Dave passes you a lot it shows up here.') + '</p>');
  }
  box.addEventListener('change', function (e) { if (e.target.id === 'mlv') { F.val = e.target.value; draw(); } });
  box.addEventListener('input', function (e) { if (e.target.id === 'mlq') { F.q = e.target.value; var p = e.target.selectionStart; draw(); var i = document.getElementById('mlq'); i.focus(); try { i.setSelectionRange(p, p); } catch (_) {} } });

  function load(tries) {
    var s = session();
    if (!s) { if (tries < 3) return setTimeout(function () { load(tries + 1); }, 1200); // acct.js may still be refreshing the sign-in
      box.innerHTML = '<p class="mt">Sign in to see your leads.</p><p class="btns"><a class="primary" href="/#signin">Sign in</a></p>'; return; }
    fetch(SUPA + '/rest/v1/rpc/my_vendor_leads', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: '{}' })
      .then(function (r) { if (!r.ok) throw r.status; return r.json(); })
      .then(function (rows) { ROWS = Array.isArray(rows) ? rows : []; draw(); })
      .catch(function () { box.innerHTML = '<p class="mt">Couldn’t load your leads. Refresh to try again.</p>'; });
  }
  load(0);
})();
