/* jonin.cards slab scanner (David, Dec 17 2026): point a phone at a PSA slab's label to price it or add it.
   Who: approved vendors only for now (profiles.seller_verified, via JoninBulk.seller()). "Scan a slab" in the profile
   menu (acct.js) only shows for them; on other pages it links to /?scan=1#mine.
   Flow: camera reads the label's barcode or QR code -> PSA cert number -> psa-lookup (cached per cert in psa_certs,
   so a slab anyone already looked up costs no PSA call) -> the card in the index -> price screen:
     - Jonin's estimate for that version + PSA grade (price_estimates), plus the other PSA grades of that version
     - recent sales of that version (member_card_sales), this grade first
     - Add to my collection / List for sale (the same listing window as Quick add) / Scan next
   Typing the cert works too, for when the camera can't read a label.
   Barcode reading: html5-qrcode 2.3.8 (Apache-2.0), self-hosted at /vendor/, loaded only when the scanner opens. It
   uses the phone's built-in barcode reader where there is one (Android Chrome) and its own reader elsewhere (iPhone).

   PLACEHOLDERS to revisit with David:
   - When PSA lookups run out (site-wide 100/day, or a member's own daily cap, psa_member_cap() = 10 now), the
     scanner just says so and offers Quick add by hand. What it should do instead is still open (David: "we'll figure
     that out").
   - Barcode types read: QR, Code 128, Code 39, ITF. Not yet checked against a real PSA label of every era.
   - Cert from a barcode: leading zeros dropped, must then be 6-10 digits (same rule as psa-lookup).
   - Version (printing/edition) starts from PSA's variety text (foil / 1st Edition words), else the card's default
     version, same as Quick add; the member can change it on the price screen.
   - Recent sales shown: up to 8, this version only, this PSA grade first, then other grades.
   - Version buttons, wording, layout. */
(function () {
  'use strict';
  var LIB = '/vendor/html5-qrcode-2.3.8.min.js';
  var J = function () { return window.JoninBulk; }, UI = function () { return window.JoninBulkUI; };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var money = function (v) { v = +v; return '$' + (v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2).replace(/\.00$/, '')); };
  var day = function (d) { try { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); } catch (_) { return ''; } };
  var TYPE = { best_offer: 'Best offer', auction: 'Auction', buy_it_now: 'Buy It Now', private: 'Private sale' };
  var track = function (n, o) { try { if (window.jtrack) window.jtrack(n, o || {}); } catch (_) {} };

  var css = '.ss-ov[hidden]{display:none}.ss-ov{position:fixed;inset:0;z-index:29;display:flex;align-items:center;justify-content:center;padding:12px;background:color-mix(in srgb,var(--deeper,#0C0A08) 86%,transparent);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}' +
    '.ss{position:relative;width:min(560px,100%);max-height:calc(100vh - 24px);display:flex;flex-direction:column;background:var(--deep,#110E0C);border:1px solid var(--edge2,#332C25);border-radius:18px;box-shadow:0 30px 80px -20px rgba(0,0,0,.8);color:var(--ink,#F7F1E3);font:14px Inter,sans-serif}' +
    '.ss-hd{display:flex;align-items:center;gap:10px;padding:14px 16px 8px}.ss-hd h2{margin:0;font:800 21px "Baloo 2",sans-serif;flex:1}' +
    '.ss-x{background:none;border:0;color:var(--mute,#BDB2A2);font-size:26px;cursor:pointer;line-height:1;padding:4px 8px}' +
    '.ss-body{overflow:auto;padding:0 16px 16px}.ss-cam{width:100%;min-height:240px;border-radius:12px;overflow:hidden;background:#000}.ss-cam video{width:100%!important;border-radius:12px}' +
    '.ss-help{color:var(--mute,#BDB2A2);font-size:13px;margin:8px 0}.ss-bad{color:#ff8b8b}.ss-ok{color:#8be38b}' +
    '.ss-man{display:flex;gap:8px;margin-top:10px}.ss-man input{flex:1;min-width:0;background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B);border-radius:10px;color:var(--ink,#F7F1E3);font:16px Inter,sans-serif;padding:9px 12px}' +
    '.ss-btn{min-height:44px;padding:0 16px;border-radius:10px;border:1px solid var(--edge,#3A332B);background:var(--panel,#1E1A16);color:var(--ink,#F7F1E3);font:600 15px Inter,sans-serif;cursor:pointer}.ss-btn.go{background:var(--red,#C9474B);border-color:var(--red,#C9474B);color:#fff}.ss-btn:disabled{opacity:.5;cursor:default}' +
    '.ss-card{display:flex;gap:12px;align-items:flex-start}.ss-card img{width:96px;border-radius:8px;background:var(--panel,#1E1A16)}.ss-card div{flex:1;display:flex;flex-direction:column;gap:3px}.ss-card b{font-size:17px;line-height:1.25}' +
    '.ss-g{display:inline-block;align-self:flex-start;background:var(--red,#C9474B);color:#fff;border-radius:7px;padding:2px 9px;font-weight:700;font-size:15px}' +
    '.ss-vers{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 4px}.ss-v{min-height:34px;padding:0 11px;border-radius:9px;border:1px solid var(--edge,#3A332B);background:var(--deep,#110E0C);color:var(--ink,#F7F1E3);font:600 13px Inter,sans-serif;cursor:pointer}.ss-v.on{background:var(--red,#C9474B);border-color:var(--red,#C9474B);color:#fff}' +
    '.ss-est{margin:12px 0;padding:12px 14px;border:1px solid var(--edge,#3A332B);border-radius:14px;background:var(--panel,#1E1A16)}.ss-est .big{font:800 30px "Baloo 2",sans-serif;line-height:1.1}.ss-est .sub{color:var(--mute,#BDB2A2);font-size:13px}' +
    '.ss-oth{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px;font-size:13px;color:var(--mute,#BDB2A2)}.ss-oth b{color:var(--ink,#F7F1E3)}' +
    '.ss-h{font-weight:700;margin:14px 0 4px}.ss-sl{display:flex;flex-direction:column}.ss-s{display:flex;gap:10px;align-items:baseline;padding:7px 0;border-bottom:1px solid var(--line2,#29231E);font-size:13.5px;color:inherit;text-decoration:none}.ss-s span:first-child{width:96px;color:var(--mute,#BDB2A2)}.ss-s span.t{flex:1}.ss-s b{min-width:64px;text-align:right}.ss-s.me{font-weight:600}' +
    '.ss-acts{display:flex;flex-wrap:wrap;gap:8px;padding:12px 16px 16px;border-top:1px solid var(--line2,#29231E)}.ss-acts .ss-btn{flex:1 1 140px}' +
    '.ss-ad{font-size:11.5px;color:var(--mute,#BDB2A2);margin:2px 0 4px}';

  var ov = null, scanner = null, S = { cert: '', d: null, c: null, p: '', e: '', pr: null, slab: null, busy: false, msg: '' };

  function loadLib() {
    if (window.Html5Qrcode) return Promise.resolve();
    if (loadLib.p) return loadLib.p;
    loadLib.p = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = LIB; s.onload = function () { ok(); }; s.onerror = function () { loadLib.p = null; no(new Error('lib')); };
      document.head.appendChild(s);
    });
    return loadLib.p;
  }

  function open() {
    var B = J();
    if (!B || !B.seller || !B.seller()) return;
    if (!ov) {
      var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
      ov = document.createElement('div'); ov.className = 'ss-ov'; ov.hidden = true;
      ov.innerHTML = '<div class="ss" role="dialog" aria-modal="true" aria-labelledby="ss-h"><div class="ss-hd"><h2 id="ss-h">Scan a slab</h2><button type="button" class="ss-x" data-ssx aria-label="Close">×</button></div><div class="ss-body" id="ss-in"></div><div class="ss-acts" id="ss-acts" hidden></div></div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', onClick);
      ov.addEventListener('submit', function (e) { e.preventDefault(); var i = ov.querySelector('[data-ssman]'); if (i) gotCode(i.value, 'typed'); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ov && !ov.hidden && !document.querySelector('.jb-ov:not([hidden])')) close(); });
    }
    ov.hidden = false; document.documentElement.style.overflow = 'hidden';
    track('slab-scan-open');
    camView('');
  }
  function close() { stopCam(); if (ov) ov.hidden = true; document.documentElement.style.overflow = ''; }

  /* ---------- camera ---------- */
  function camView(msg) {
    S.d = null; S.c = null; S.pr = null; S.slab = null; S.msg = '';
    ov.querySelector('#ss-acts').hidden = true;
    ov.querySelector('#ss-in').innerHTML = '<div class="ss-cam" id="ss-cam"></div>' +
      '<p class="ss-help" id="ss-camm">' + (msg ? msg : 'Point your camera at the barcode or QR code on the PSA label.') + '</p>' +
      '<form class="ss-man"><input data-ssman inputmode="numeric" autocomplete="off" placeholder="Or type the cert number" aria-label="PSA cert number"><button class="ss-btn" type="submit">Look up</button></form>';
    startCam();
  }
  function camMsg(html) { var m = ov && ov.querySelector('#ss-camm'); if (m) m.innerHTML = html; }
  function startCam() {
    loadLib().then(function () {
      if (!ov || ov.hidden || !ov.querySelector('#ss-cam')) return;
      var F = window.Html5QrcodeSupportedFormats;
      scanner = new window.Html5Qrcode('ss-cam', { verbose: false, formatsToSupport: [F.QR_CODE, F.CODE_128, F.CODE_39, F.ITF],
        experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
      var box = function (w, h) { return { width: Math.max(160, Math.floor(w * 0.86)), height: Math.max(100, Math.floor(Math.min(h * 0.55, w * 0.55))) }; };
      return scanner.start({ facingMode: 'environment' }, { fps: 12, qrbox: box }, function (txt) { gotCode(txt, 'camera'); }, function () {});
    }).catch(function (e) {
      var why = String((e && (e.name || e.message)) || e || '');
      camMsg('<span class="ss-bad">' + (/NotAllowed|Permission/i.test(why) ? 'Camera access is off for jonin.cards. Allow the camera in your browser’s site settings, or type the cert number below.'
        : why === 'Error: lib' || /lib/.test(why) ? 'The scanner didn’t load. Check your connection, or type the cert number below.'
        : 'Couldn’t start the camera. Type the cert number below instead.') + '</span>');
      scanner = null;
    });
  }
  function stopCam() {
    var s = scanner; scanner = null;
    if (!s) return Promise.resolve();
    try { return s.stop().then(function () { try { s.clear(); } catch (_) {} }, function () {}); } catch (_) { return Promise.resolve(); }
  }

  /* A PSA cert from what the camera read: psacard.com/cert/<n> links (QR) or a plain number (barcode). */
  function certFrom(txt) {
    var t = String(txt || '').trim(), m = t.match(/cert\/(\d{6,12})/i);
    if (m) t = m[1];
    t = t.replace(/[\s-]/g, '');
    if (!/^\d+$/.test(t)) return '';
    t = t.replace(/^0+/, '');
    return /^\d{6,10}$/.test(t) ? t : '';
  }

  function gotCode(txt, how) {
    if (S.busy) return;
    var cert = certFrom(txt);
    if (!cert) {
      if (how === 'typed') camMsg('<span class="ss-bad">That isn’t a PSA cert number (6 to 10 digits).</span>');
      else camMsg('<span class="ss-bad">That code isn’t a PSA cert. Try the other code on the label.</span>');
      return;
    }
    S.busy = true; S.cert = cert;
    stopCam().then(function () { lookup(cert, how); });
  }

  /* ---------- lookup + price screen ---------- */
  function lookup(cert, how) {
    ov.querySelector('#ss-in').innerHTML = '<p class="ss-help">Looking up PSA cert ' + esc(cert) + '…</p>';
    J().psaLookup(cert).then(function (d) {
      d = d || {}; S.d = d;
      var c = d.status === 'ok' && d.matched_card_id ? J().card(d.matched_card_id) : null;
      track('slab-scan-lookup', { how: how, status: d.status || 'error', matched: !!c, reason: d.reason || null });
      if (!c) { S.busy = false; return noCard(d); }
      S.c = c; S.slab = J().slabByCert(cert);
      var v = S.slab ? [S.slab.printing || 'Normal', S.slab.edition || ''] : (UI() && UI().ver ? UI().ver(c, d.variety || '') : J().combos(c)[0]);
      S.p = v[0]; S.e = v[1];
      paintResult();
      return J().prices(J().cid(c)).then(function (pr) { S.pr = pr; paintResult(); }, function () { S.pr = { est: null, sales: [] }; paintResult(); });
    }).then(function () { S.busy = false; }, function () { S.busy = false; noCard({ status: 'queued' }); });
  }

  function noCard(d) {
    var cert = esc(S.cert), msg;
    if (d.status === 'ok') msg = 'PSA says this is <b>' + esc([d.subject, d.card_number ? '#' + d.card_number : '', d.grade_label].filter(Boolean).join(' · ')) + '</b>, but Jonin couldn’t match it to a card in the index.' +
      ' You can still add it with Quick add by typing the card number.';
    else if (d.status === 'not_found') msg = 'PSA has no record of cert ' + cert + '. Check the number and try again.';
    else if (d.status === 'bad_cert') msg = 'That isn’t a PSA cert number.';
    else if (d.status === 'signin') msg = 'Sign in to look up certs.';
    // PLACEHOLDER (David: "we'll figure that out"): what to do once PSA lookups run out for the day.
    else if (d.reason === 'daily_cap') msg = 'You’ve used your PSA lookups for today. Slabs someone already looked up still work. For this one, add it by hand with Quick add, or scan it again tomorrow.';
    else if (d.reason === 'psa_limit') msg = 'Jonin has used today’s PSA lookups. Slabs someone already looked up still work. For this one, add it by hand with Quick add, or scan it again tomorrow.';
    else msg = 'PSA can’t look this up right now. Try again in a bit, or add it by hand with Quick add.';
    ov.querySelector('#ss-in').innerHTML = '<p class="ss-help" style="font-size:14px;color:var(--ink,#F7F1E3)">' + msg + '</p><p class="ss-help">Cert ' + cert + '</p>';
    acts('<button type="button" class="ss-btn" data-ssquick>Quick add</button><button type="button" class="ss-btn go" data-ssnext>Scan next</button>');
  }

  function acts(html) { var a = ov.querySelector('#ss-acts'); a.innerHTML = html; a.hidden = false; }

  function paintResult() {
    var c = S.c, d = S.d, B = J(), D = B.data(), g = String(d.grade || ''), short = UI() && UI().short ? UI().short : function (p, e) { return p + (e ? ' · ' + e : ''); };
    var setN = (D.byId && D.byId[c.s] || {}).name || c.s;
    var img = /^https:\/\//.test(d.front || '') ? d.front : (c.th || c.img || '');
    var cs = B.combos(c);
    var vers = cs.length > 1 ? '<div class="ss-vers" role="group" aria-label="Version">' + cs.map(function (x, j) {
      var on = x[0] === S.p && x[1] === S.e;
      return '<button type="button" class="ss-v' + (on ? ' on' : '') + '" data-ssv="' + j + '" aria-pressed="' + on + '"' + (S.slab ? ' disabled' : '') + '>' + esc(short(x[0], x[1])) + '</button>';
    }).join('') + '</div>' + (d.variety ? '<p class="ss-help" style="margin:2px 0 0">PSA label: ' + esc(d.variety) + '</p>' : '') : '';
    var h = '<div class="ss-card"><img src="' + esc(img) + '" alt=""><div><b>' + esc(c.name) + '</b><span class="ss-help" style="margin:0">' + esc(setN + ' · ' + c.n + (cs.length > 1 ? '' : ' · ' + short(S.p, S.e))) + '</span>' +
      '<span class="ss-g">PSA ' + esc(g || '?') + '</span><span class="ss-help" style="margin:0">Cert ' + esc(S.cert) + '</span>' +
      (S.slab ? '<span class="ss-ok">✓ In your collection</span>' : '') + (S.msg ? '<span class="ss-help" style="margin:0">' + S.msg + '</span>' : '') + '</div></div>' + vers;
    h += priceHtml(g);
    ov.querySelector('#ss-in').innerHTML = h;
    var ownL = S.slab && /^g/.test(String(S.slab.id)) ? '' : S.slab ? '<button type="button" class="ss-btn" data-sssell>List for sale</button>' : '';
    acts((S.slab ? ownL : '<button type="button" class="ss-btn" data-ssadd>Add to my collection</button><button type="button" class="ss-btn" data-ssadd="sell">Add + list for sale</button>') +
      '<button type="button" class="ss-btn go" data-ssnext>Scan next</button>');
  }

  function priceHtml(g) {
    var pr = S.pr;
    if (!pr) return '<div class="ss-est"><span class="sub">Loading prices…</span></div>';
    if (!pr.est) return '<div class="ss-est"><span class="sub">Couldn’t load prices. Close and scan again to retry.</span></div>';
    var same = function (x) { return (x.printing || '') === (S.p || '') && (x.edition || '') === (S.e || ''); };
    var psa = pr.est.filter(function (x) { return same(x) && x.grader === 'PSA'; });
    var row = psa.find(function (x) { return String(x.grade) === g; });
    var h = '<div class="ss-est">';
    if (row && row.estimate != null) h += '<div class="sub">Jonin estimate · PSA ' + esc(g) + '</div><div class="big">' + money(row.estimate) + '</div><div class="sub">From ' + row.sales_count + ' sale' + (row.sales_count == 1 ? '' : 's') +
      (row.last_price != null ? ' · last sold ' + money(row.last_price) + (row.last_sold_at ? ' on ' + day(row.last_sold_at) : '') : '') + '</div>';
    else h += '<div class="sub">No PSA ' + esc(g) + ' sales of this version yet, so no estimate.</div>';
    var oth = psa.filter(function (x) { return x !== row && x.estimate != null; }).sort(function (a, b) { return (parseFloat(b.grade) || 0) - (parseFloat(a.grade) || 0); });
    if (oth.length) h += '<div class="ss-oth">' + oth.slice(0, 6).map(function (x) { return '<span>PSA ' + esc(x.grade) + ' <b>' + money(x.estimate) + '</b></span>'; }).join('') + '</div>';
    h += '</div>';
    var sales = (pr.sales || []).filter(same);
    var mine = sales.filter(function (x) { return x.grader === 'PSA' && String(x.grade) === g; }), rest = sales.filter(function (x) { return mine.indexOf(x) < 0; });
    var list = mine.concat(rest).slice(0, 8);
    h += '<div class="ss-h">Recent sales · this version</div>';
    if (!list.length) return h + '<p class="ss-help">No sales of this version logged yet.</p>';
    var id = J().cid(S.c);
    h += '<p class="ss-ad">#ad · As an eBay Partner, Jonin may be compensated if you make a purchase.</p><div class="ss-sl">' + list.map(function (x) {
      var gr = !x.grader || x.grader === 'Raw' ? 'Raw' : x.grader + ' ' + (x.grade || ''), ok = /^https:\/\//.test(x.url || ''), me = mine.indexOf(x) >= 0;
      var inner = '<span>' + esc(day(x.sold_at)) + '</span><span class="t">' + esc(gr) + ' · ' + esc(TYPE[x.sale_type] || 'Sale') + '</span><b>' + money(x.price) + '</b>';
      return ok ? '<a class="ss-s' + (me ? ' me' : '') + '" href="' + esc(J().ebay(x.url, id)) + '" target="_blank" rel="sponsored noopener">' + inner + '</a>' : '<span class="ss-s' + (me ? ' me' : '') + '">' + inner + '</span>';
    }).join('') + '</div>';
    return h;
  }

  function add(sell, b) {
    if (!S.c || S.slab) return;
    b.disabled = true; b.textContent = 'Adding…';
    J().addSlabs([{ c: S.c, p: S.p, e: S.e, q: 1, grader: 'PSA', grade: S.d.grade || '', cert: S.cert }]).then(function (r) {
      if (!r || !r.ok || !r.slabs.length) { b.disabled = false; b.textContent = 'Couldn’t add. Try again'; return; }
      S.slab = r.slabs[0]; S.msg = '';
      track('slab-scan-add', { sell: !!sell });
      paintResult();
      if (sell) sellIt();
    }, function () { b.disabled = false; b.textContent = 'Couldn’t add. Try again'; });
  }
  function sellIt() { if (S.slab && UI()) UI().sell([S.slab]); }

  function onClick(e) {
    var t = e.target;
    if (t === ov || t.closest('[data-ssx]')) return close();
    var b = t.closest('button'); if (!b || b.disabled) return;
    if (b.matches('[data-ssnext]')) { camView(''); return; }
    if (b.matches('[data-ssquick]')) { if (UI()) UI().open('import'); return; }
    if (b.matches('[data-ssadd]')) { add(b.dataset.ssadd === 'sell', b); return; }
    if (b.matches('[data-sssell]')) { sellIt(); return; }
    if (b.matches('[data-ssv]')) { var x = J().combos(S.c)[+b.dataset.ssv]; if (x) { S.p = x[0]; S.e = x[1]; paintResult(); } }
  }

  document.addEventListener('click', function (e) { var b = e.target.closest('[data-slabscan]'); if (b) { e.preventDefault(); open(); } });
  /* /?scan=1#mine ("Scan a slab" in the profile menu on other pages): open once the card list and seller check are in. */
  if (new URLSearchParams(location.search).get('scan')) {
    var tries = 0, wait = setInterval(function () {
      var B = J();
      if (B && B.data() && B.seller && B.seller()) { clearInterval(wait); history.replaceState(null, '', location.pathname + location.hash); open(); }
      else if (++tries > 100) clearInterval(wait);
    }, 150);
  }
  window.JoninSlabScan = { open: open, close: close, certFrom: certFrom };
})();
