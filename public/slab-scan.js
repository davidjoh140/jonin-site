/* jonin.cards card scanner (David, Dec 17 2026): one scanner with a Raw card / Graded switch at the top.
   - Raw card (every signed-in member): see RAW CARD MODE below.
   - Graded (only members on the scanner access list, profiles.can_scan, because of PSA's daily call limit): the slab
     scanner described next. Others see the Graded switch locked.
   "Scan a card" in the profile menu (acct.js) opens it; on other pages it links to /?scan=1#mine. The last mode used
   is remembered on the device (localStorage 'jss-mode').
   PLACEHOLDER: the wording on the locked Graded switch.

   Slab scanner (David, Dec 17 2026): point a phone at a PSA slab's label to price it or add it.
   Who: its own access list, profiles.can_scan (db/129), separate from verified sellers. David turns it on per member in
   Jonin Hub (Members → member page → Slab scanner). "Scan a slab" in the profile menu (acct.js) only shows for them;
   on other pages it links to /?scan=1#mine. JoninBulk.seller() is the check.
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
   - Barcode types read: QR, Code 128, Code 39 (ITF off: false reads). Not yet checked against every era of PSA label.
   - Cert from a read: see certFrom(); a barcode must read the same cert twice in a row, a QR once.
   - Raw reads are logged to site_events (kind 'slab-scan-read') while we tune this; remove once it works.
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
    '.ss-ad{font-size:11.5px;color:var(--mute,#BDB2A2);margin:2px 0 4px}' +
    '.ss-mode{display:flex;gap:4px;margin:0 16px 10px;padding:4px;border-radius:12px;background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B)}' +
    '.ss-m{flex:1;min-height:38px;border:0;border-radius:9px;background:none;color:var(--mute,#BDB2A2);font:700 14px Inter,sans-serif;cursor:pointer}.ss-m.on{background:var(--red,#C9474B);color:#fff}.ss-m.lk{opacity:.55}' +
    '.rs-cam{position:relative;width:100%;aspect-ratio:3/4;max-height:56vh;margin:0 auto;border-radius:12px;overflow:hidden;background:#000}.rs-cam video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}' +
    '.rs-guide{position:absolute;left:50%;top:50%;height:84%;aspect-ratio:63/88;transform:translate(-50%,-50%);border:3px dashed rgba(255,255,255,.85);border-radius:14px;box-shadow:0 0 0 999px rgba(0,0,0,.38);transition:border-color .2s}.rs-guide.near{border-color:#8be38b;border-style:solid}' +
    '.rs-live{display:flex;align-items:center;gap:10px;margin:8px 0;padding:8px;border:1px solid var(--edge,#3A332B);border-radius:12px;background:var(--panel,#1E1A16)}.rs-live img{width:44px;border-radius:5px}.rs-live span{flex:1;display:flex;flex-direction:column;font-size:12px;color:var(--mute,#BDB2A2)}.rs-live b{color:var(--ink,#F7F1E3);font-size:14px}.rs-live .ss-btn{min-height:38px}' +
    '.rs-pic{position:relative;flex:0 0 96px;padding:0;border:0;background:none;cursor:pointer}.rs-pic img{width:96px!important;display:block}.rs-pic small{position:absolute;left:4px;right:4px;bottom:4px;background:rgba(0,0,0,.72);color:#fff;border-radius:6px;font:600 10.5px Inter,sans-serif;padding:2px 0}.rs-pic:disabled{cursor:default}' +
    '.rs-wrong{align-self:flex-start;background:none;border:0;padding:4px 0;color:var(--mute,#BDB2A2);text-decoration:underline;font:13px Inter,sans-serif;cursor:pointer}' +
    '.rs-alt{margin:8px 0;padding:10px;border:1px solid var(--edge,#3A332B);border-radius:12px;background:var(--panel,#1E1A16)}.rs-alts{display:flex;flex-direction:column;gap:6px;margin-bottom:8px}' +
    '.rs-a{display:flex;align-items:center;gap:10px;padding:6px;border:1px solid var(--edge,#3A332B);border-radius:10px;background:var(--deep,#110E0C);color:var(--ink,#F7F1E3);font:600 14px Inter,sans-serif;text-align:left;cursor:pointer}.rs-a img{width:40px;border-radius:4px}.rs-a span{display:flex;flex-direction:column}.rs-a small{font-weight:400;color:var(--mute,#BDB2A2);font-size:12px}' +
    '.rs-q{width:100%;box-sizing:border-box;background:var(--deep,#110E0C);border:1px solid var(--edge,#3A332B);border-radius:10px;color:var(--ink,#F7F1E3);font:16px Inter,sans-serif;padding:9px 12px;margin:4px 0 8px}' +
    '.rs-f{display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px;min-height:0}.rs-f img{width:58px;border-radius:5px}.rs-f span{font-size:12px}' +
    '.rs-tag{display:inline-block;background:#6b5a2a;color:#fff;border-radius:6px;padding:1px 8px;font-size:12px;font-weight:700;margin-bottom:4px}' +
    'a.ss-btn{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;box-sizing:border-box}';

  var ov = null, scanner = null, S = { cert: '', d: null, c: null, p: '', e: '', pr: null, slab: null, busy: false, msg: '', raw: null };
  var MODE = 'raw';
  var canSlab = function () { var B = J(); return !!(B && B.seller && B.seller()); };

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
    if (!B || !B.signed || !B.signed()) return;
    if (!ov) {
      var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
      ov = document.createElement('div'); ov.className = 'ss-ov'; ov.hidden = true;
      ov.innerHTML = '<div class="ss" role="dialog" aria-modal="true" aria-labelledby="ss-h"><div class="ss-hd"><h2 id="ss-h">Scan a card</h2><button type="button" class="ss-x" data-ssx aria-label="Close">×</button></div><div class="ss-mode" id="ss-mode" role="group" aria-label="Scan mode"></div><div class="ss-body" id="ss-in"></div><div class="ss-acts" id="ss-acts" hidden></div></div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', onClick);
      ov.addEventListener('submit', function (e) { e.preventDefault(); var i = ov.querySelector('[data-ssman]'); if (i) gotCode(i.value, 'typed'); });
      ov.addEventListener('input', function (e) {
        var t = e.target;
        if (t.matches('[data-rsq]') && S.raw) { S.raw.q = t.value; paintRaw(); }
        else if (t.matches('[data-rsfq]')) findList(t.value);
      });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ov && !ov.hidden && !document.querySelector('.jb-ov:not([hidden])') && !document.querySelector('dialog[open]')) close(); });
    }
    ov.hidden = false; document.documentElement.style.overflow = 'hidden';
    var m = ''; try { m = localStorage.getItem('jss-mode') || ''; } catch (_) {}
    MODE = m === 'slab' && canSlab() ? 'slab' : 'raw';
    track('card-scan-open', { mode: MODE });
    show();
  }
  function close() { stopCam(); stopRaw(); if (ov) ov.hidden = true; document.documentElement.style.overflow = ''; }
  // The Raw card / Graded switch. Graded is locked unless the member is on the scanner access list (PSA call limits).
  function paintMode() {
    var lk = !canSlab();
    ov.querySelector('#ss-mode').innerHTML = '<button type="button" class="ss-m' + (MODE === 'raw' ? ' on' : '') + '" data-ssmode="raw" aria-pressed="' + (MODE === 'raw') + '">Raw card</button>' +
      '<button type="button" class="ss-m' + (MODE === 'slab' ? ' on' : '') + (lk ? ' lk' : '') + '" data-ssmode="slab" aria-pressed="' + (MODE === 'slab') + '"' + (lk ? ' title="Graded scanning is open to approved vendors for now"' : '') + '>' + (lk ? '🔒 ' : '') + 'Graded</button>';
  }
  function show() { paintMode(); if (MODE === 'slab') camView(''); else rawView(''); }
  function setMode(m) {
    if (m === 'slab' && !canSlab()) {
      var msg = '<span class="ss-bad">Graded scanning is open to approved vendors for now, because PSA limits how many slabs Jonin can look up each day.</span>';
      if (ov.querySelector('#ss-camm')) camMsg(msg); else { var n = ov.querySelector('#ss-lk') || document.createElement('p'); n.id = 'ss-lk'; n.className = 'ss-help'; n.innerHTML = msg; ov.querySelector('#ss-in').prepend(n); }
      return;
    }
    if (m === MODE || S.busy) return;
    MODE = m; try { localStorage.setItem('jss-mode', m); } catch (_) {}
    track('card-scan-mode', { mode: m });
    stopRaw(); stopCam().then(show);
  }

  /* ---------- camera ---------- */
  /* Scan mechanics v2 (David, Dec 17 2026: first try said "not the right number"):
     - Only the codes a PSA label carries: QR (newer labels) and Code 128 / Code 39 barcodes. ITF is off: it "found"
       numbers in label text and card art.
     - A barcode only counts once the same cert is read twice in a row (a QR once), so a half-read doesn't go to PSA.
     - Reads that aren't a cert are ignored quietly; after a few, the hint says what it keeps reading.
     - Every distinct read is logged to site_events (kind 'slab-scan-read', term = what was read, ref = code type +
       valid/invalid) so we can see what real labels hold. PLACEHOLDER: take this logging out once scans work. */
  var R = { last: '', n: 0, bad: 0, seen: {} };
  function camView(msg) {
    S.d = null; S.c = null; S.pr = null; S.slab = null; S.msg = '';
    R = { last: '', n: 0, bad: 0, seen: {} };
    ov.querySelector('#ss-acts').hidden = true;
    ov.querySelector('#ss-in').innerHTML = '<div class="ss-cam" id="ss-cam"></div>' +
      '<p class="ss-help" id="ss-camm">' + (msg ? msg : 'Fill the box with the <b>barcode</b> or <b>QR code</b> on the PSA label (newer slabs have both on the back). Hold still a second.') + '</p>' +
      '<div class="ss-man"><button type="button" class="ss-btn" data-ssrescan style="flex:1">↻ Rescan</button></div>' +
      '<form class="ss-man"><input data-ssman inputmode="numeric" autocomplete="off" placeholder="Or type the cert number" aria-label="PSA cert number"><button class="ss-btn" type="submit">Look up</button></form>';
    startCam();
  }
  /* Rescan (David, Dec 17 2026): the ↻ Rescan button, or tapping the camera picture, restarts the camera from scratch
     and forgets what it had read so far. */
  var restarting = false;
  function rescan() {
    if (restarting || S.busy) return;
    restarting = true; R = { last: '', n: 0, bad: 0, seen: R.seen || {} };
    camMsg('Restarting the camera…');
    stopCam().then(function () {
      restarting = false;
      if (!ov || ov.hidden || !ov.querySelector('#ss-cam')) return;
      ov.querySelector('#ss-cam').innerHTML = '';
      camMsg('Fill the box with the <b>barcode</b> or <b>QR code</b> on the PSA label. Hold still a second.');
      startCam();
    });
  }
  function camMsg(html) { var m = ov && ov.querySelector('#ss-camm'); if (m) m.innerHTML = html; }
  function startCam() {
    loadLib().then(function () {
      if (!ov || ov.hidden || !ov.querySelector('#ss-cam') || scanner) return;
      var F = window.Html5QrcodeSupportedFormats;
      scanner = new window.Html5Qrcode('ss-cam', { verbose: false, formatsToSupport: [F.QR_CODE, F.CODE_128, F.CODE_39],
        experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
      // A wide, short box: a slab barcode is long and thin, and a smaller box keeps the label's text out of it.
      var box = function (w, h) { var bw = Math.max(200, Math.floor(w * 0.9)); return { width: bw, height: Math.max(110, Math.floor(Math.min(h * 0.45, bw * 0.42))) }; };
      var cfg = { fps: 15, qrbox: box, disableFlip: true,
        videoConstraints: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, advanced: [{ focusMode: 'continuous' }] } };
      var hit = function (txt, res) {
        var f = res && res.result && res.result.format ? String(res.result.format.formatName || res.result.format) : '';
        gotCode(txt, 'camera', f);
      };
      // Sharp, high-resolution video first; phones that refuse those settings get the plain back camera.
      var sc = scanner;
      return sc.start({ facingMode: 'environment' }, cfg, hit, function () {}).catch(function () {
        if (scanner !== sc) return;
        return sc.start({ facingMode: 'environment' }, { fps: 15, qrbox: box, disableFlip: true }, hit, function () {});
      });
    }).catch(function (e) {
      var why = String((e && (e.name || e.message)) || e || '');
      camMsg('<span class="ss-bad">' + (/NotAllowed|Permission/i.test(why) ? 'Camera access is off for jonin.cards. Allow the camera in your browser’s site settings, or type the cert number below.'
        : /lib/.test(why) ? 'The scanner didn’t load. Check your connection, or type the cert number below.'
        : 'Couldn’t start the camera. Type the cert number below instead.') + '</span>');
      scanner = null;
    });
  }
  function stopCam() {
    var s = scanner; scanner = null;
    if (!s) return Promise.resolve();
    try { return s.stop().then(function () { try { s.clear(); } catch (_) {} }, function () {}); } catch (_) { return Promise.resolve(); }
  }

  function logRead(raw, fmt, ok) {
    var k = fmt + '|' + raw; if (R.seen[k]) return; R.seen[k] = 1;
    try {
      fetch('https://cfzpayanhvvqtkuqfgof.supabase.co/rest/v1/site_events', { method: 'POST', keepalive: true,
        headers: { apikey: 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe', 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ kind: 'slab-scan-read', page: '/scan', term: String(raw).slice(0, 80), ref: ((fmt || '?') + (ok ? ' ok:' + ok : ' no')).slice(0, 80) }) }).catch(function () {});
    } catch (_) {}
  }

  /* A PSA cert from what was read.
     - A link (newer labels' QR): the number after /cert/ (or a cert= / certNo= setting), else the only 7-10 digit run.
     - A barcode or typed number: digits only once spaces and dashes are gone; leading zeros dropped (some labels pad).
     PSA certs are 6-10 digits today (psa-lookup's rule). */
  function certFrom(txt) {
    var t = String(txt || '').trim(), m;
    if (/^https?:\/\/|www\.|\.com|\.cards/i.test(t)) {
      m = t.match(/\/cert\/0*(\d{6,10})(?!\d)/i) || t.match(/[?&](?:cert|certno|certnumber|c)=0*(\d{6,10})(?!\d)/i);
      if (m) return m[1];
      var runs = t.match(/\d{7,10}/g) || [];
      return runs.length === 1 ? runs[0].replace(/^0+/, '') : '';
    }
    t = t.replace(/[\s-]/g, '').replace(/^0+/, '');
    return /^\d{6,10}$/.test(t) ? t : '';
  }

  function gotCode(txt, how, fmt) {
    if (S.busy) return;
    var cert = certFrom(txt);
    if (how === 'camera') {
      logRead(txt, fmt, cert);
      if (!cert) {
        R.bad++; R.last = ''; R.n = 0;
        if (R.bad >= 4) camMsg('Still looking for the cert barcode. It keeps reading <code>' + esc(String(txt).slice(0, 40)) + '</code>, which isn’t a PSA cert. Aim at the barcode under the cert number, or the QR code on the back.');
        return;
      }
      var qr = /QR/i.test(fmt || '');
      if (!qr) {
        if (R.last === cert) R.n++; else { R.last = cert; R.n = 1; }
        if (R.n < 2) return;   // a barcode has to read the same twice in a row
      }
    } else if (!cert) { camMsg('<span class="ss-bad">That isn’t a PSA cert number (6 to 10 digits).</span>'); return; }
    S.busy = true; S.cert = cert; S.how = how;
    try { if (navigator.vibrate) navigator.vibrate(40); } catch (_) {}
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
    else if (d.status === 'not_found') msg = 'PSA has no record of cert ' + cert + '.' + (S.how === 'camera' ? ' The camera may have misread it: check it against the number on the label, or type it below the camera.' : ' Check the number and try again.');
    else if (d.status === 'bad_cert') msg = 'That isn’t a PSA cert number.';
    else if (d.status === 'signin') msg = 'Sign in to look up certs.';
    // PLACEHOLDER (David: "we'll figure that out"): what to do once PSA lookups run out for the day.
    else if (d.reason === 'daily_cap') msg = 'You’ve used your PSA lookups for today. Slabs someone already looked up still work. For this one, add it by hand with Quick add, or scan it again tomorrow.';
    else if (d.reason === 'psa_limit') msg = 'Jonin has used today’s PSA lookups. Slabs someone already looked up still work. For this one, add it by hand with Quick add, or scan it again tomorrow.';
    else msg = 'PSA can’t look this up right now. Try again in a bit, or add it by hand with Quick add.';
    ov.querySelector('#ss-in').innerHTML = '<p class="ss-help" style="font-size:14px;color:var(--ink,#F7F1E3)">' + msg + '</p><p class="ss-help">Cert ' + cert + '</p>';
    acts('<button type="button" class="ss-btn" data-ssquick>Quick add</button><button type="button" class="ss-btn go" data-ssnext>↻ Scan again</button>');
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
    if (t.closest('#ss-cam')) { rescan(); return; }
    if (t.closest('#rs-cam')) { flipLive(); return; }
    var b = t.closest('button'); if (!b || b.disabled) return;
    if (b.matches('[data-ssmode]')) { setMode(b.dataset.ssmode); return; }
    if (b.matches('[data-qalert]')) return;   // quick-alert.js opens its own popup
    if (rawClick(b)) return;
    if (b.matches('[data-ssrescan]')) { rescan(); return; }
    if (b.matches('[data-ssnext]')) { camView(''); return; }
    if (b.matches('[data-ssquick]')) { if (UI()) UI().open('import'); return; }
    if (b.matches('[data-ssadd]')) { add(b.dataset.ssadd === 'sell', b); return; }
    if (b.matches('[data-sssell]')) { sellIt(); return; }
    if (b.matches('[data-ssv]')) { var x = J().combos(S.c)[+b.dataset.ssv]; if (x) { S.p = x[0]; S.e = x[1]; paintResult(); } }
  }

  /* ======================================================================================================
     RAW CARD MODE (David, Dec 17 2026): point the phone at a raw card; it locks on by itself and shows its one best
     guess, then the member picks foil type, edition and condition and gets the price.
     Matching runs in the browser against /art-sigs.json (pipeline/art_sigs.py: every card scan shrunk to 12x17 grey
     cells), the same fingerprints the report-sale photo scan uses. No AI, no Claude usage, no per-scan cost.
     A photo can't tell foils or 1st Edition from Unlimited apart, so those are always picked by hand.
     PLACEHOLDERS to revisit with David (thresholds untested on real phone photos):
     - LOCK_MIN (best score needed), LOCK_GAP (lead over the next card), LOCK_FRAMES (same guess this many frames).
     - Closest-data order when this version + condition has no sales: same version in the nearest condition (better
       condition first on a tie), then the other foil/edition in the same condition, then this version across all
       conditions. Always labeled.
     - Listings shown: up to 4 raw copies of this version, cheapest first. Sales shown: up to 8, this condition first.
     - Sell to Jonin goes to /sell/ (no card prefilled yet).
     - Locks are logged to site_events (kind 'raw-scan-lock') while we tune the thresholds; remove once it works. */
  /* Sticky guess (David, Dec 17 2026: "it's ripping through the second I pull it away, lock in once the card is
     recognized"). The scanner holds on to the card it recognized: frames scoring under SEEN (moving away, blur, no
     card) are ignored, and another card only takes over when it scores SWITCH higher or the held guess hasn't been
     seen for STALE ms. It locks once the held card has been seen LOCK_FRAMES times at LOCK_MIN with a LOCK_GAP lead,
     and shows the held card with a "That's it" button as soon as it's seen twice at GUESS_MIN. All PLACEHOLDERS.
     Scans that end without a lock log the best guess to site_events (kind 'raw-scan-miss') so we can tune these. */
  var LOCK_MIN = 0.85, LOCK_GAP = 0.08, TWIN = 0.97, LOCK_FRAMES = 2, SEEN = 0.6, SWITCH = 0.05, STALE = 3000, GUESS_MIN = 0.6, AR = 63 / 88, PAD = 0.08, CH = 180, SHORT = 40;
  var CONDS = [['NM', 'Near Mint'], ['LP', 'Lightly Played'], ['MP', 'Moderately Played'], ['HP', 'Heavily Played'], ['DMG', 'Damaged']];
  var ek = function (x) { return x || 'Unlimited'; };

  /* Fingerprints: /art-sigs2.json + .bin (pipeline/art_sigs2.py, the card's art in color plus whole-card grey; David
     Dec 17 2026 after grey-only guesses came out wrong on his phone). Falls back to the grey-only /art-sigs.json. */
  var sigsP = null;
  function unit(f, n) { for (var o = 0; o < f.length; o += n) { var q = 0, j; for (j = 0; j < n; j++) q += f[o + j] * f[o + j]; q = Math.sqrt(q) || 1; for (j = 0; j < n; j++) f[o + j] /= q; } return f; }
  function sigs() {
    if (!sigsP) sigsP = Promise.all([fetch('/art-sigs2.json', { cache: 'no-cache' }), fetch('/art-sigs2.bin', { cache: 'no-cache' })]).then(function (r) {
      if (!r[0].ok || !r[1].ok) throw 0;
      return Promise.all([r[0].json(), r[1].arrayBuffer()]);
    }).then(function (x) {
      var j = x[0], b = new Int8Array(x[1]);
      if (j.v !== 2 || b.length !== j.ids.length * j.dim) throw 0;
      var f = new Float32Array(b.length); for (var i = 0; i < b.length; i++) f[i] = b[i];
      j.f = unit(f, j.dim); j.n = j.dim; return j;
    }).catch(function () {
      return fetch('/art-sigs.json', { cache: 'force-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) {
        var b = atob(j.sig), f = new Float32Array(b.length);
        for (var i = 0; i < b.length; i++) f[i] = ((b.charCodeAt(i) << 24) >> 24) / 127;
        j.v = 1; j.f = f; j.n = j.w * j.h; return j;
      });
    }).catch(function () { sigsP = null; return null; });
    return sigsP;
  }
  var partP = null;
  function printingArt() {
    if (!partP) partP = fetch('/printing-art.json', { cache: 'force-cache' }).then(function (r) { return r.ok ? r.json() : { cards: {} }; }).then(function (j) { return j.cards || {}; }).catch(function () { return {}; });
    return partP;
  }

  /* px (RGBA, w x h: the guide box plus PAD on each side) -> card-shaped windows -> each the same fingerprint as
     art_sigs2.py (art window in color, each channel brightness-free, plus whole-card grey at weight wg) or, with the
     old file, art_sigs.py (whole-card grey). Centered windows at 3 sizes first, then the same sizes nudged a little. */
  function rawWindows(px, w, h, S) {
    var s = w + 1, L = new Float64Array(s * (h + 1)), Rr = new Float64Array(s * (h + 1)), Gg = new Float64Array(s * (h + 1)), Bb = new Float64Array(s * (h + 1)), x, y;
    for (y = 1; y <= h; y++) { var l = 0, r0 = 0, g0 = 0, b0 = 0; for (x = 1; x <= w; x++) { var q = ((y - 1) * w + x - 1) * 4, R = px[q], G = px[q + 1], B = px[q + 2];
      l += R * .299 + G * .587 + B * .114; r0 += R; g0 += G; b0 += B; var at = y * s + x, up = at - s; L[at] = L[up] + l; Rr[at] = Rr[up] + r0; Gg[at] = Gg[up] + g0; Bb[at] = Bb[up] + b0; } }
    function cells(I, xx, yy, ww, wh, W, H, out, o) {   // W x H box means, mean removed, unit length, written at out[o..]
      var cw = ww / W, ch = wh / H, m = 0, r, k, j = o;
      for (r = 0; r < H; r++) for (k = 0; k < W; k++) {
        var x0 = Math.max(0, Math.floor(xx + k * cw)), y0 = Math.max(0, Math.floor(yy + r * ch));
        var x1 = Math.min(w, Math.max(x0 + 1, Math.floor(xx + (k + 1) * cw))), y1 = Math.min(h, Math.max(y0 + 1, Math.floor(yy + (r + 1) * ch)));
        out[j] = (I[y1 * s + x1] - I[y0 * s + x1] - I[y1 * s + x0] + I[y0 * s + x0]) / Math.max(1, (x1 - x0) * (y1 - y0)); m += out[j++];
      }
      var n = W * H, q = 0; m /= n; for (j = o; j < o + n; j++) { out[j] -= m; q += out[j] * out[j]; }
      q = Math.sqrt(q); if (q < 1e-3) { for (j = o; j < o + n; j++) out[j] = 0; return false; } for (j = o; j < o + n; j++) out[j] /= q; return true;
    }
    function sig(xx, yy, ww, wh) {
      var v = new Float32Array(S.n), j;
      if (S.v !== 2) return cells(L, xx, yy, ww, wh, S.w, S.h, v, 0) ? v : null;
      var a = S.art, ax = xx + a[0] * ww, ay = yy + a[1] * wh, aw = (a[2] - a[0]) * ww, ah = (a[3] - a[1]) * wh, k = S.aw * S.ah;
      cells(Rr, ax, ay, aw, ah, S.aw, S.ah, v, 0); cells(Gg, ax, ay, aw, ah, S.aw, S.ah, v, k); cells(Bb, ax, ay, aw, ah, S.aw, S.ah, v, 2 * k);
      if (!cells(L, xx, yy, ww, wh, S.w, S.h, v, 3 * k)) return null;
      var q = 0; for (j = 3 * k; j < v.length; j++) v[j] *= S.wg; for (j = 0; j < v.length; j++) q += v[j] * v[j];
      q = Math.sqrt(q); for (j = 0; j < v.length; j++) v[j] /= q; return v;
    }
    return sig;
  }
  /* Where to look (David, Dec 17 2026: "the scanner isn't finding cards"): a real hand rarely fills the outline
     exactly, and the color fingerprint only matches a window that lines up with the card. So each frame tries one size
     from SIZES (as a share of the outline) at 9 spots across the outline, plus, once a card has been seen, the window
     it was seen in and small nudges of it (TRACK), so it follows the card as the hand moves. */
  var SIZES = [1, 0.84, 0.72, 0.93, 0.78, 1.08, 0.64, 0.88];
  function rect(w, h, f, fx, fy) {
    var wh = h / (1 + 2 * PAD) * f, ww = wh * AR;
    if (ww > w) { ww = w; wh = ww / AR; } if (wh > h) { wh = h; ww = wh * AR; }
    return [Math.max(0, (w - ww) * fx), Math.max(0, (h - wh) * fy), ww, wh];
  }
  function around(r, w, h) {
    var out = [], d = r[3] * 0.04;
    [[0, 0, 1], [-d, 0, 1], [d, 0, 1], [0, -d, 1], [0, d, 1], [0, 0, 0.95], [0, 0, 1.05], [-d, -d, 1], [d, d, 1]].forEach(function (o) {
      var ww = Math.min(w, r[2] * o[2]), wh = ww / AR; if (wh > h) { wh = h; ww = wh * AR; }
      var cx = r[0] + r[2] / 2 + o[0], cy = r[1] + r[3] / 2 + o[1];
      out.push([Math.min(Math.max(0, cx - ww / 2), w - ww), Math.min(Math.max(0, cy - wh / 2), h - wh), ww, wh]);
    });
    return out;
  }
  function sweep(w, h, f) { var out = []; [0.15, 0.5, 0.85].forEach(function (fy) { [0.15, 0.5, 0.85].forEach(function (fx) { out.push(rect(w, h, f, fx, fy)); }); }); return out; }
  /* -> [{id, score}] best first (top 6); out[0].rect = the window the top card was seen in.
     st = {n: frame count, track: rect or null}; without st (tests) every size is tried at once. */
  function rawMatch(px, w, h, S, st) {
    var sigAt = rawWindows(px, w, h, S), rects = [];
    if (st) { rects = sweep(w, h, SIZES[st.n % SIZES.length]); if (st.track) rects = around(st.track, w, h).concat(rects); else rects.push(rect(w, h, 1, 0.5, 0.5)); }
    else SIZES.forEach(function (f) { rects = rects.concat(sweep(w, h, f)); });
    var wins = [], wr = [];
    rects.forEach(function (r) { var v = sigAt(r[0], r[1], r[2], r[3]); if (v) { wins.push(v); wr.push(r); } });
    if (!wins.length) return [];
    var a = [], i, n = S.n, f = S.f, nw = wins.length;
    for (i = 0; i < S.ids.length; i++) {
      var o = i * n, top = -2, tk = 0;
      for (var k = 0; k < nw; k++) { var v = wins[k], d = 0; for (var j = 0; j < n; j++) d += v[j] * f[o + j]; if (d > top) { top = d; tk = k; } }
      a.push([i, top, tk]);
    }
    var byI = st && st.must ? a.slice() : null;
    a.sort(function (x, y) { return y[1] - x[1]; });
    a = a.slice(0, SHORT);
    // refine: nudges around the window where the leader was seen, for the shortlist only
    var extra = around(wr[a[0][2]], w, h), ew = [], er = [];
    extra.forEach(function (r) { var v = sigAt(r[0], r[1], r[2], r[3]); if (v) { ew.push(v); er.push(r); } });
    a = a.map(function (x) {
      var o = x[0] * n, top = x[1], r = wr[x[2]];
      for (var k = 0; k < ew.length; k++) { var v = ew[k], d = 0; for (var j = 0; j < n; j++) d += v[j] * f[o + j]; if (d > top) { top = d; r = er[k]; } }
      return [x[0], top, r];
    });
    a.sort(function (x, y) { return y[1] - x[1]; });
    /* Twins: reprints with the same art have near-identical fingerprints (about 120 cards), so the lead is measured
       against the best card that isn't a twin of the top guess, and twins are listed first under "Wrong card?". */
    var t = a[0][0], n = S.n, sim = function (i) { var d = 0; for (var j = 0; j < n; j++) d += S.f[t * n + j] * S.f[i * n + j]; return d; };
    var tw = [], rest = [];
    a.slice(1).forEach(function (x) { (sim(x[0]) > TWIN ? tw : rest).push(x); });
    var out = [a[0]].concat(tw, rest).slice(0, 10).map(function (x) { return { id: S.ids[x[0]], score: Math.round(x[1] * 1000) / 1000 }; });
    out[0].gap = Math.round((a[0][1] - (rest[0] ? rest[0][1] : 0)) * 1000) / 1000; out[0].rect = a[0][2];
    // cards whose name was read on the card (see Name reading): their art scores, best first
    if (byI) out.must = st.must.map(function (i) { return { id: S.ids[i], score: Math.round(byI[i][1] * 1000) / 1000 }; }).sort(function (x, y) { return y.score - x.score; });
    return out;
  }

  /* ---------- raw camera ---------- */
  var RW = { stream: null, timer: 0, run: 0, t0: 0, top: [], cv: null, cand: null, locked: false, frames: 0 };
  function rawView(msg) {
    S.c = null; S.pr = null; S.raw = null;
    ov.querySelector('#ss-acts').hidden = true;
    ov.querySelector('#ss-in').innerHTML = '<div class="rs-cam" id="rs-cam"><video id="rs-v" playsinline muted autoplay></video><div class="rs-guide" id="rs-g"></div></div>' +
      '<p class="ss-help" id="ss-camm">' + (msg || 'Fit the card inside the outline, front up, flat and in good light. It scans by itself.') + '</p>' +
      '<div id="rs-live" class="rs-live" hidden></div>' +
      '<div class="ss-man"><button type="button" class="ss-btn" data-rsfind style="flex:1">Search by name instead</button></div>';
    startRaw();
  }
  /* Name reading (David, Dec 17 2026: "if it's a Naruto Uzumaki card the name is large and visible, this would
     narrow the search down"). About once a second, the part of the card where names sit (NAME_BAND: the name moves
     between sets, from about a third of the way down to three quarters) is read with Tesseract.js (free, runs on the
     phone, no AI; ~3 MB, loaded when the raw scanner opens). Every card whose name appears in the text (fuzzy,
     NAME_FUZZ) is then compared by art, and the best of them becomes the guess (see named()). Rules text can name other
     characters too, so the art still has to agree. Tested on card scans: the right name was found on about 3 in 4
     cards. All PLACEHOLDERS. */
  var TESS = window.JONIN_TESS || 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  var NAME_BAND = [0.28, 0.8], NAME_FUZZ = 0.86, NAME_ART = 0.5, NAME_BEHIND = 0.15, NAME_LEAD = 0.04, OCR_EVERY = 900, OCR_FRESH = 3000;
  var tessP = null;
  function ocrWorker() {
    if (!tessP) tessP = new Promise(function (ok, bad) {
      if (window.Tesseract) return ok(window.Tesseract);
      var sc = document.createElement('script'); sc.src = TESS; sc.onload = function () { ok(window.Tesseract); }; sc.onerror = function () { bad(new Error('tess')); };
      document.head.appendChild(sc);
    }).then(function (T) { return T.createWorker('eng', 1, window.JONIN_TESS_OPTS || {}); }).then(function (w) {
      return w.setParameters({ tessedit_pageseg_mode: '11' }).then(function () { return w; });
    }).catch(function () { tessP = null; return null; });
    return tessP;
  }
  var normN = function (x) { return String(x || '').toLowerCase().replace(/[^a-z]/g, ''); };
  function fuzzIn(n, t) {   // how well name n appears somewhere in text t (1 = exactly), by edit distance
    if (n.length < 4 || !t) return 0;
    var best = 99, L, i, b, p, c, d;
    for (i = 0; i + n.length - 2 <= t.length; i++) for (L = n.length - 1; L <= n.length + 1; L++) {
      b = t.substr(i, L); p = []; for (c = 0; c <= b.length; c++) p.push(c);
      for (var x = 1; x <= n.length; x++) { var q = [x]; for (var y = 1; y <= b.length; y++) q[y] = Math.min(p[y] + 1, q[y - 1] + 1, p[y - 1] + (n[x - 1] === b[y - 1] ? 0 : 1)); p = q; }
      d = p[b.length]; if (d < best) best = d; if (!best) return 1;
    }
    return 1 - best / n.length;
  }
  /* The name read on the card narrows the search (David's idea): every card with that name gets an art score (see
     rawMatch, st.must) and the best of them is the named guess, if its art scores at least NAME_ART. It locks on its
     own only if it leads the other cards with that name by NAME_LEAD (versions of one character can look alike);
     otherwise it's shown as the guess and tapping the camera flips through the others. */
  function named(m) {
    var ms = m.must; if (!ms || !ms.length || ms[0].score < NAME_ART || ms[0].score < m[0].score - NAME_BEHIND) return null;   // art must roughly agree
    var x = ms[0]; x.lead = ms[1] ? x.score - ms[1].score : 1; x.alts = ms.slice(1);
    return x;
  }
  var NIDX = null;
  function nameIndex(S) {   // normalized name -> card positions in the fingerprint list, plus each name's 3-letter pieces
    if (NIDX && NIDX.S === S) return NIDX;
    var by = {}; S.ids.forEach(function (id, i) { var c = J().card(id), n = c && normN(c.name); if (n && n.length >= 5) (by[n] = by[n] || []).push(i); });
    NIDX = { S: S, names: Object.keys(by).map(function (n) { var g = []; for (var i = 0; i + 3 <= n.length; i++) g.push(n.substr(i, 3)); return { n: n, idx: by[n], g: g }; }) };
    return NIDX;
  }
  // names that appear in the text: quick 3-letter-piece check, then the edit-distance check; longer names count more
  function namesIn(text, S) {
    if (!text || text.length < 4) return [];
    var tg = {}; for (var i = 0; i + 3 <= text.length; i++) tg[text.substr(i, 3)] = 1;
    var hits = [];
    nameIndex(S).names.forEach(function (x) {
      var have = 0; x.g.forEach(function (g) { if (tg[g]) have++; });
      if (have < x.g.length * 0.6) return;
      var r = fuzzIn(x.n, text); if (r >= NAME_FUZZ) hits.push(x);
    });
    var must = []; hits.forEach(function (x) { must = must.concat(x.idx); });
    return must.slice(0, 400);
  }
  function ocrMaybe(r, score) {
    var o = RW.ocr || (RW.ocr = { busy: false, at: 0, last: 0, text: '' });
    if (o.busy || score < 0.45 || Date.now() - o.last < OCR_EVERY || !RW.map) return;
    var M = RW.map, run = RW.run;
    var vx = M.x0 + r[0] * M.sx, vy = M.y0 + (r[1] + r[3] * NAME_BAND[0]) * M.sy, vw = r[2] * M.sx, vh = r[3] * (NAME_BAND[1] - NAME_BAND[0]) * M.sy;
    var cv = document.createElement('canvas'); cv.width = 480; cv.height = Math.max(40, Math.round(480 * vh / vw));
    try { cv.getContext('2d').drawImage(M.v, vx, vy, vw, vh, 0, 0, cv.width, cv.height); } catch (_) { return; }
    o.busy = true; o.last = Date.now();
    ocrWorker().then(function (w) { return w ? w.recognize(cv) : null; }).then(function (res) {
      o.busy = false; if (run !== RW.run || !res) return;
      o.text = normN(res.data && res.data.text); o.at = Date.now();
      sigs().then(function (S2) { if (S2 && run === RW.run) o.must = namesIn(o.text, S2); });
    }, function () { o.busy = false; });
  }
  function startRaw() {
    ocrWorker();
    var run = ++RW.run;
    RW.t0 = Date.now(); RW.top = []; RW.cand = null; RW.locked = false; RW.frames = 0; RW.manual = false; RW.alt = 0; RW.st = { n: 0, track: null, miss: 0 }; RW.ocr = null; RW.map = null;
    Promise.all([sigs(), navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } } }) : Promise.reject(new Error('nocam'))]).then(function (r) {
      var st = r[1];
      if (run !== RW.run || !ov || ov.hidden || !ov.querySelector('#rs-v')) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
      if (!r[0]) { st.getTracks().forEach(function (t) { t.stop(); }); camMsg('<span class="ss-bad">The card matcher didn’t load. Check your connection and tap Scan again.</span>'); return; }
      RW.stream = st;
      var v = ov.querySelector('#rs-v'); v.srcObject = st; var p = v.play(); if (p && p.catch) p.catch(function () {});
      tick(run, r[0]);
    }).catch(function (e) {
      var why = String((e && (e.name || e.message)) || e || '');
      camMsg('<span class="ss-bad">' + (/NotAllowed|Permission/i.test(why) ? 'Camera access is off for jonin.cards. Allow the camera in your browser’s site settings, or search by name below.'
        : 'Couldn’t start the camera. Search by name below instead.') + '</span>');
    });
  }
  function stopRaw() {
    if (RW.stream && !RW.locked && RW.cand) { var k = RW.cand; logEv('raw-scan-miss', k.id, 'hits:' + k.hits + ' s:' + k.score.toFixed(3) + ' g:' + k.gap.toFixed(3) + ' f:' + RW.frames); }
    RW.cand = null; RW.run++; clearTimeout(RW.timer);
    if (RW.stream) { RW.stream.getTracks().forEach(function (t) { t.stop(); }); RW.stream = null; }
  }
  // One frame: the outline's part of the video (plus PAD) -> grey -> match. About 3-4 a second, one at a time.
  function frame(S2) {
    var v = ov.querySelector('#rs-v'), gd = ov.querySelector('#rs-g');
    if (!v || !gd || v.readyState < 2 || !v.videoWidth) return null;
    var bx = v.getBoundingClientRect(), gr = gd.getBoundingClientRect(), vw = v.videoWidth, vh = v.videoHeight;
    var sc = Math.max(bx.width / vw, bx.height / vh), ox = (vw * sc - bx.width) / 2, oy = (vh * sc - bx.height) / 2;
    var gx = (gr.left - bx.left + ox) / sc, gy = (gr.top - bx.top + oy) / sc, gw = gr.width / sc, gh = gr.height / sc;
    var x0 = Math.max(0, gx - gw * PAD), y0 = Math.max(0, gy - gh * PAD), x1 = Math.min(vw, gx + gw * (1 + PAD)), y1 = Math.min(vh, gy + gh * (1 + PAD));
    var cw = Math.max(20, Math.round(CH * (x1 - x0) / (y1 - y0)));
    var cv = RW.cv || (RW.cv = document.createElement('canvas')); cv.width = cw; cv.height = CH;
    var cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(v, x0, y0, x1 - x0, y1 - y0, 0, 0, cw, CH);
    RW.map = { v: v, x0: x0, y0: y0, sx: (x1 - x0) / cw, sy: (y1 - y0) / CH };
    RW.st.n++; var o = RW.ocr; RW.st.must = o && o.must && o.must.length && Date.now() - o.at < OCR_FRESH ? o.must : null;
    return rawMatch(cx.getImageData(0, 0, cw, CH).data, cw, CH, S2, RW.st);
  }
  function tick(run, S2) {
    if (run !== RW.run) return;
    var m = null; try { m = frame(S2); } catch (_) {}
    if (m && m.length) {
      RW.frames++;
      var a = m[0], k = RW.cand, now = Date.now();
      // Name check: if one of the close art guesses has its name printed on the card, it wins and counts as named.
      var nm = named(m);
      if (nm) {
        a = { id: nm.id, score: nm.score, gap: 0, lead: nm.lead, rect: m[0].rect, named: true };
        m = [nm].concat(nm.alts, m.filter(function (x) { return x.id !== nm.id && !nm.alts.some(function (y) { return y.id === x.id; }); }));   // same-name cards first under flips
      }
      if (a.rect) ocrMaybe(a.rect, a.score);
      // follow the card: keep looking where it was seen while it scores well; forget the spot after a few weak frames
      if (a.score >= SEEN) { RW.st.track = a.rect; RW.st.miss = 0; } else if (++RW.st.miss > 4) RW.st.track = null;
      if (a.score >= SEEN || a.named) {
        if (k && a.id === k.id) { k.hits++; k.at = now; if (a.score > k.score || a.named) { k.score = Math.max(k.score, a.score); k.top = m; } k.gap = Math.max(k.gap, a.gap); if (a.named) { k.named = true; k.lead = Math.max(k.lead || 0, a.lead); } }
        else if (!k || (a.named && !k.named) || (!k.named && a.score > k.score + SWITCH) || now - k.at > STALE) RW.cand = k = { id: a.id, score: a.score, gap: a.gap, hits: 1, at: now, top: m, named: !!a.named, lead: a.lead || 0 };
      }
      ov.querySelector('#rs-g').classList.toggle('near', !!(k && k.score >= LOCK_MIN - 0.05));
      if (!RW.manual && k && k.hits >= LOCK_FRAMES && (k.named ? k.lead >= NAME_LEAD : k.score >= LOCK_MIN && k.gap >= (S2.v === 2 ? LOCK_GAP : 0.03))) { RW.top = k.top; lock(k.id, k.named ? 'named' : 'auto', k.score, k.gap); return; }
      if (k && k.hits >= 2 && (k.score >= GUESS_MIN || k.named)) liveGuess(k);
      else if (RW.manual && k) liveGuess(k);
    }
    RW.timer = setTimeout(function () { tick(run, S2); }, 220);
  }
  /* Tap to flip (David, Dec 17 2026: "if you tap the screen it changes the guess"). Tapping the camera while a card is
     recognized shows the next closest match instead (twins first) and stops it locking on by itself; "That's it"
     takes the one shown. On the result, tapping the card picture swaps to the next closest match. */
  function shownId(k) { var t = k.top || [], i = (RW.alt || 0) % Math.max(1, t.length); return RW.alt && t[i] ? t[i].id : k.id; }
  function flipLive() {
    var k = RW.cand; if (!k) return false;
    RW.manual = true; RW.alt = (RW.alt || 0) + 1; liveGuess(k); track('raw-scan-flip', { where: 'camera' }); return true;
  }
  function liveGuess(k) {
    var id = shownId(k), el = ov.querySelector('#rs-live'), c = J().card(id); if (!el || !c) return;
    if (el.dataset.id === id && !el.hidden) return;
    var a = { id: id };
    el.dataset.id = a.id; el.hidden = false;
    el.innerHTML = '<img src="' + esc(c.th || c.img || '') + '" alt=""><span>' + (RW.alt ? 'Next guess · tap the camera for another' : 'Recognized · tap the camera if it’s wrong') + '<b>' + esc(c.name) + '</b><small>' + esc(setName(c) + ' · ' + c.n) + '</small></span><button type="button" class="ss-btn go" data-rspick="' + esc(a.id) + '">That’s it</button>';
  }
  function setName(c) { var D = J().data(); return ((D && D.byId && D.byId[c.s]) || {}).name || c.s; }
  function logLock(id, how, score, gap) { logEv('raw-scan-lock', id, how + ' s:' + (score != null ? score.toFixed(3) : '-') + ' g:' + (gap != null ? gap.toFixed(3) : '-')); }
  function logEv(kind, id, ref) {
    try {
      fetch('https://cfzpayanhvvqtkuqfgof.supabase.co/rest/v1/site_events', { method: 'POST',
        headers: { apikey: 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe', 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ kind: kind, page: '/scan', term: String(id).slice(0, 80), ref: String(ref).slice(0, 80) }) }).catch(function () {});
    } catch (_) {}
  }

  /* ---------- result: best guess, foil / edition / condition, price ---------- */
  function lock(id, how, score, gap) {
    var c = J().card(id); if (!c) return;
    var alts = (RW.top || []).filter(function (x) { return x.id !== id; }).map(function (x) { return x.id; });
    RW.locked = true; stopRaw();
    try { if (navigator.vibrate) navigator.vibrate(40); } catch (_) {}
    track('raw-scan-lock', { how: how }); if (how !== 'search' && how !== 'flip') logLock(id, how, score, gap);
    var vs = c.v && c.v.length ? c.v : ['Normal'], eds = (c.ed || []).filter(Boolean);
    S.c = c; S.pr = null;
    S.raw = { alts: alts, wrong: false, q: '', p: vs.length === 1 ? vs[0] : '', e: eds.length < 2 ? (eds[0] || '') : '', cond: '', added: false, art: {} };
    printingArt().then(function (a) { if (S.c === c) { S.raw.art = a[J().cid(c)] || {}; paintRaw(); } });
    paintRaw();
    J().rawPrices(J().cid(c)).then(function (pr) { if (S.c === c) { S.pr = pr; paintRaw(); } }, function () { if (S.c === c) { S.pr = { cond: null }; paintRaw(); } });
  }
  function ready() { var r = S.raw; return !!(r && r.p && r.cond && (r.e || !(S.c.ed || []).filter(Boolean).length)); }
  function paintRaw() {
    var c = S.c, r = S.raw, vs = c.v && c.v.length ? c.v : ['Normal'], eds = (c.ed || []).filter(Boolean);
    var h = '<div class="ss-card"><button type="button" class="rs-pic" data-rsflip aria-label="Show the next closest match"' + (r.alts.length ? '' : ' disabled') + '><img src="' + esc(c.th || c.img || '') + '" alt="">' +
      (r.alts.length ? '<small>Tap for next guess</small>' : '') + '</button><div><b>' + esc(c.name) + '</b><span class="ss-help" style="margin:0">' + esc(setName(c) + ' · ' + c.n) + '</span>' +
      '<button type="button" class="rs-wrong" data-rswrong aria-expanded="' + r.wrong + '">Wrong card?</button></div></div>';
    if (r.wrong) h += wrongHtml();
    if (vs.length > 1) h += '<div class="ss-h">Foil type</div><div class="ss-vers rs-foils" role="group" aria-label="Foil type">' + vs.map(function (p, j) {
      var t = p === 'Normal' ? (c.th || '') : ((r.art[p] || {}).t || ''), on = p === r.p;
      return '<button type="button" class="ss-v rs-f' + (on ? ' on' : '') + '" data-rsp="' + j + '" aria-pressed="' + on + '">' + (t ? '<img src="' + esc(t) + '" alt="" loading="lazy">' : '') + '<span>' + esc(p) + '</span></button>';
    }).join('') + '</div>';
    if (eds.length > 1) h += '<div class="ss-h">Edition</div><div class="ss-vers" role="group" aria-label="Edition">' + eds.map(function (e, j) {
      var on = e === r.e; return '<button type="button" class="ss-v' + (on ? ' on' : '') + '" data-rse="' + j + '" aria-pressed="' + on + '">' + esc(e) + '</button>';
    }).join('') + '</div>';
    h += '<div class="ss-h">Condition</div><div class="ss-vers" role="group" aria-label="Condition">' + CONDS.map(function (x) {
      var on = x[0] === r.cond; return '<button type="button" class="ss-v' + (on ? ' on' : '') + '" data-rsc="' + x[0] + '" aria-pressed="' + on + '" title="' + x[1] + '">' + x[0] + '</button>';
    }).join('') + '</div>';
    h += ready() ? rawPriceHtml() : '<div class="ss-est"><span class="sub">Pick the ' + [vs.length > 1 && !r.p ? 'foil type' : '', eds.length > 1 && !r.e ? 'edition' : '', !r.cond ? 'condition' : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1') + ' to see the price.</span></div>';
    var keep = ov.querySelector('[data-rsq]'), had = keep && document.activeElement === keep;
    ov.querySelector('#ss-in').innerHTML = h;
    if (had) { var nq = ov.querySelector('[data-rsq]'); if (nq) { nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); } }
    var id = J().cid(c);
    acts('<button type="button" class="ss-btn" data-qalert="' + esc(id) + '">🔔 Alert me</button>' +
      '<a class="ss-btn" href="/sell/" target="_blank" rel="noopener" data-jt="sell-click" data-jt-placement="raw-scan">Sell to Jonin</a>' +
      (ready() ? '<button type="button" class="ss-btn" data-rsadd' + (r.added ? ' disabled' : '') + '>' + (r.added ? '✓ Added' : 'Add to my collection') + '</button>' : '') +
      '<button type="button" class="ss-btn go" data-rsnext>Scan next</button>');
  }
  function wrongHtml() {
    var r = S.raw, D = J().data(), q = r.q.trim().toLowerCase(), list;
    if (q.length >= 2) {
      var qn = q.replace(/\s+/g, '');
      list = (D && D.cards || []).filter(function (c) { return String(c.name || '').toLowerCase().indexOf(q) > -1 || String(c.n).toLowerCase().replace(/\s+/g, '') === qn; }).slice(0, 12);
    } else list = r.alts.map(function (id) { return J().card(id); }).filter(Boolean).slice(0, 4);
    return '<div class="rs-alt"><div class="ss-help" style="margin:4px 0 6px">' + (q.length >= 2 ? (list.length ? 'Tap the right card:' : 'No cards match that.') : r.alts.length ? 'Next closest matches, or search:' : 'Search by name or card number:') + '</div>' +
      '<div class="rs-alts">' + list.map(function (c) {
        return '<button type="button" class="rs-a" data-rsalt="' + esc(J().cid(c)) + '"><img src="' + esc(c.th || c.img || '') + '" alt="" loading="lazy"><span>' + esc(c.name) + '<small>' + esc(setName(c) + ' · ' + c.n) + '</small></span></button>';
      }).join('') + '</div><input class="rs-q" data-rsq value="' + esc(r.q) + '" placeholder="Card name or number, e.g. Naruto or N-001" aria-label="Search cards" autocomplete="off"></div>';
  }
  function findView() {
    stopRaw();
    S.c = null; S.raw = null;
    ov.querySelector('#ss-acts').hidden = true;
    ov.querySelector('#ss-in').innerHTML = '<p class="ss-help">Search by name or card number:</p><input class="rs-q" data-rsfq placeholder="e.g. Naruto or N-001" aria-label="Search cards" autocomplete="off"><div class="rs-alts" id="rs-fl"></div>';
    acts('<button type="button" class="ss-btn go" data-rsnext>Back to the camera</button>');
    var i = ov.querySelector('[data-rsfq]'); if (i) i.focus();
  }
  function findList(q) {
    var D = J().data(), el = ov.querySelector('#rs-fl'); if (!el) return;
    q = q.trim().toLowerCase(); var qn = q.replace(/\s+/g, '');
    var list = q.length < 2 ? [] : (D && D.cards || []).filter(function (c) { return String(c.name || '').toLowerCase().indexOf(q) > -1 || String(c.n).toLowerCase().replace(/\s+/g, '') === qn; }).slice(0, 16);
    el.innerHTML = list.map(function (c) { return '<button type="button" class="rs-a" data-rsalt="' + esc(J().cid(c)) + '"><img src="' + esc(c.th || c.img || '') + '" alt="" loading="lazy"><span>' + esc(c.name) + '<small>' + esc(setName(c) + ' · ' + c.n) + '</small></span></button>'; }).join('') ||
      (q.length >= 2 ? '<p class="ss-help">No cards match that.</p>' : '');
  }

  /* Price for this version + condition; when it has no sales, the closest data, labeled (order: see PLACEHOLDERS). */
  function closest(rows) {
    var r = S.raw, ci = CONDS.map(function (x) { return x[0]; }), k = ci.indexOf(r.cond);
    var same = function (x) { return x.printing === r.p && ek(x.edition) === ek(r.e); };
    var exact = rows.find(function (x) { return same(x) && x.condition === r.cond && x.estimate != null; });
    if (exact) return { row: exact, label: '' };
    var near = rows.filter(function (x) { return same(x) && x.estimate != null && ci.indexOf(x.condition) > -1; })
      .sort(function (a, b) { var da = ci.indexOf(a.condition) - k, db = ci.indexOf(b.condition) - k; return Math.abs(da) - Math.abs(db) || da - db; })[0];
    if (near) return { row: near, label: 'No ' + r.cond + ' sales of this version yet. Showing ' + near.condition + ' copies of the same version.' };
    var other = rows.filter(function (x) { return !same(x) && x.condition === r.cond && x.estimate != null; })
      .sort(function (a, b) { return (b.printing === r.p ? 1 : 0) - (a.printing === r.p ? 1 : 0) || (ek(b.edition) === ek(r.e) ? 1 : 0) - (ek(a.edition) === ek(r.e) ? 1 : 0) || b.sales_count - a.sales_count; })[0];
    if (other) return { row: other, label: 'No sales of this version yet. Showing ' + r.cond + ' copies of ' + (other.printing || 'Normal') + (other.edition ? ', ' + other.edition : '') + '.' };
    var all = (S.pr.est || []).find(function (x) { return same(x) && (x.grader || 'Raw') === 'Raw' && x.estimate != null; });
    if (all) return { row: all, label: 'No sales of this version in any one condition yet. Showing raw sales of this version across all conditions.' };
    return null;
  }
  function rawPriceHtml() {
    var pr = S.pr, r = S.raw;
    if (!pr) return '<div class="ss-est"><span class="sub">Loading prices…</span></div>';
    if (!pr.cond) return '<div class="ss-est"><span class="sub">Couldn’t load prices. Tap Scan next and try again.</span></div>';
    var same = function (x) { return x.printing === r.p && ek(x.edition) === ek(r.e); };
    var hit = closest(pr.cond), h = '<div class="ss-est">';
    if (hit) {
      var x = hit.row;
      h += hit.label ? '<div class="rs-tag">Closest data</div><div class="sub">' + esc(hit.label) + '</div>' : '<div class="sub">Jonin estimate · ' + esc(r.cond) + ' · raw</div>';
      h += '<div class="big">' + money(x.estimate) + '</div><div class="sub">From ' + x.sales_count + ' sale' + (x.sales_count == 1 ? '' : 's') +
        (x.last_price != null ? ' · last sold ' + money(x.last_price) + (x.last_sold_at ? ' on ' + day(x.last_sold_at) : '') : '') + '</div>';
    } else h += '<div class="sub">No raw sales of this card logged yet, so no estimate.</div>';
    var oth = pr.cond.filter(function (x) { return same(x) && x.condition !== r.cond && x.estimate != null; })
      .sort(function (a, b) { return CONDS.findIndex(function (c) { return c[0] === a.condition; }) - CONDS.findIndex(function (c) { return c[0] === b.condition; }); });
    if (oth.length) h += '<div class="ss-oth">' + oth.map(function (x) { return '<span>' + esc(x.condition) + ' <b>' + money(x.estimate) + '</b></span>'; }).join('') + '</div>';
    h += '</div>';
    var id = J().cid(S.c);
    var ls = (pr.list || []).filter(function (x) {
      return (x.grader || 'Raw') === 'Raw' && /^\d{9,13}$/.test(x.item_id || '') && (!x.printing || x.printing === '?' || x.printing === r.p) && (!x.edition || x.edition === '?' || ek(x.edition) === ek(r.e));
    }).sort(function (a, b) { return (+(a.total != null && a.total !== '' ? a.total : a.price)) - (+(b.total != null && b.total !== '' ? b.total : b.price)); }).slice(0, 4);
    var sales = (pr.comps || []).filter(function (x) { return (x.grader || 'Raw') === 'Raw' && same(x); });
    var mine = sales.filter(function (x) { return x.condition === r.cond; }), list = mine.concat(sales.filter(function (x) { return mine.indexOf(x) < 0; })).slice(0, 8);
    if (ls.length || list.length) h += '<p class="ss-ad">#ad · As an eBay Partner, Jonin may be compensated if you make a purchase.</p>';
    h += '<div class="ss-h">For sale now · raw, this version</div>';
    h += ls.length ? '<div class="ss-sl">' + ls.map(function (x) {
      var cost = x.total != null && x.total !== '' ? +x.total : +x.price;
      return '<a class="ss-s" href="' + esc(J().ebay('https://www.ebay.com/itm/' + x.item_id, id, 'raw-scan')) + '" target="_blank" rel="sponsored noopener"><span>' + esc(x.condition || '·') + '</span><span class="t">' +
        esc(x.kind === 'AUCTION' ? 'Auction' : 'Buy It Now') + '</span><b>' + money(cost) + '</b></a>';
    }).join('') + '</div>' : '<p class="ss-help">No raw copies of this version listed right now.</p>';
    h += '<div class="ss-h">Recent sales · raw, this version</div>';
    if (!list.length) return h + '<p class="ss-help">No raw sales of this version logged yet.</p>';
    return h + '<div class="ss-sl">' + list.map(function (x) {
      var ok = /^https:\/\//.test(x.url || ''), me = mine.indexOf(x) >= 0;
      var inner = '<span>' + esc(day(x.sold_at)) + '</span><span class="t">' + esc((x.condition || 'Raw') + ' · ' + (TYPE[x.sale_type] || 'Sale')) + '</span><b>' + money(x.price) + '</b>';
      return ok ? '<a class="ss-s' + (me ? ' me' : '') + '" href="' + esc(J().ebay(x.url, id, 'raw-scan')) + '" target="_blank" rel="sponsored noopener">' + inner + '</a>' : '<span class="ss-s' + (me ? ' me' : '') + '">' + inner + '</span>';
    }).join('') + '</div>';
  }
  function rawAdd(b) {
    var r = S.raw; if (!ready() || r.added) return;
    b.disabled = true; b.textContent = 'Adding…';
    J().add([{ c: S.c, p: r.p, e: r.e, q: 1, cond: r.cond }]).then(function (x) {
      if (!x || !x.ok) { b.disabled = false; b.textContent = 'Couldn’t add. Try again'; return; }
      r.added = true; track('raw-scan-add'); paintRaw();
    }, function () { b.disabled = false; b.textContent = 'Couldn’t add. Try again'; });
  }
  function rawClick(b) {
    var r = S.raw, c = S.c;
    if (b.matches('[data-rspick]')) { var k = RW.cand || {}; if (k.top) RW.top = k.top; lock(b.dataset.rspick, 'guess', k.score, k.gap); return true; }
    if (b.matches('[data-rsfind]')) { findView(); return true; }
    if (b.matches('[data-rsnext]')) { rawView(''); return true; }
    if (b.matches('[data-rsalt]')) { var was = r ? r.alts : []; lock(b.dataset.rsalt, 'search', null, null); if (S.raw) S.raw.alts = was.filter(function (x) { return x !== b.dataset.rsalt; }); return true; }
    if (!r) return false;
    if (b.matches('[data-rswrong]')) { r.wrong = !r.wrong; paintRaw(); return true; }
    if (b.matches('[data-rsflip]')) {   // next closest match; the one shown goes to the back of the line
      var nx = r.alts[0]; if (!nx) return true;
      var rest = r.alts.slice(1).concat([J().cid(c)]), wr = r.wrong;
      track('raw-scan-flip', { where: 'result' }); lock(nx, 'flip', null, null);
      if (S.raw) { S.raw.alts = rest; S.raw.wrong = wr; paintRaw(); }
      return true;
    }
    if (b.matches('[data-rsp]')) { r.p = (c.v && c.v.length ? c.v : ['Normal'])[+b.dataset.rsp]; r.added = false; paintRaw(); return true; }
    if (b.matches('[data-rse]')) { r.e = (c.ed || []).filter(Boolean)[+b.dataset.rse]; r.added = false; paintRaw(); return true; }
    if (b.matches('[data-rsc]')) { r.cond = b.dataset.rsc; r.added = false; paintRaw(); return true; }
    if (b.matches('[data-rsadd]')) { rawAdd(b); return true; }
    return false;
  }

  document.addEventListener('click', function (e) { var b = e.target.closest('[data-slabscan]'); if (b) { e.preventDefault(); open(); } });
  /* /?scan=1#mine ("Scan a card" in the profile menu on other pages): open once the card list and sign-in are in. */
  if (new URLSearchParams(location.search).get('scan')) {
    var tries = 0, wait = setInterval(function () {
      var B = J();
      if (B && B.data() && B.signed && B.signed()) { clearInterval(wait); history.replaceState(null, '', location.pathname + location.hash); open(); }
      else if (++tries > 100) clearInterval(wait);
    }, 150);
  }
  window.JoninSlabScan = { open: open, close: close, certFrom: certFrom, _rawMatch: rawMatch, _fuzzIn: fuzzIn };
})();
