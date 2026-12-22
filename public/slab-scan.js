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

  // The floating Feedback button sat on top of the lot count in the list bar (David, Dec 17), so it hides while the scanner is open.
  var css = 'html.ss-open .jfb-fab{display:none!important}.ss-ov[hidden]{display:none}.ss-ov{position:fixed;inset:0;z-index:29;display:flex;align-items:center;justify-content:center;padding:12px;background:color-mix(in srgb,var(--deeper,#0C0A08) 86%,transparent);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}' +
    '.ss{position:relative;width:min(560px,100%);max-height:calc(100vh - 24px);display:flex;flex-direction:column;background:var(--deep,#110E0C);border:1px solid var(--edge2,#332C25);border-radius:18px;box-shadow:0 30px 80px -20px rgba(0,0,0,.8);color:var(--ink,#F7F1E3);font:14px Inter,sans-serif}' +
    '.ss-hd{display:flex;align-items:center;gap:8px;padding:8px 10px 6px 14px}.ss-hd h2{margin:0;font:800 18px "Baloo 2",sans-serif;flex:1;white-space:nowrap}.ss-hd .ss-m{min-height:30px;padding:0 10px;font-size:13px}.ss-hd .ss-x{padding:2px 6px}' +
    '.ss-x{background:none;border:0;color:var(--mute,#BDB2A2);font-size:26px;cursor:pointer;line-height:1;padding:4px 8px}' +
    '.ss-body{overflow:auto;padding:0 12px 6px;flex:1}.ss-cam{width:100%;min-height:240px;border-radius:12px;overflow:hidden;background:#000}.ss-cam video{width:100%!important;border-radius:12px}' +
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
    '.ss-mode{display:flex;gap:3px;padding:3px;border-radius:10px;background:var(--panel,#1E1A16);border:1px solid var(--edge,#3A332B)}' +
    '.ss-hd h2{min-width:0;overflow:hidden;text-overflow:ellipsis}.ss-mode{flex:0 0 auto}.ss-m{white-space:nowrap}.ss-hd .ss-x{flex:0 0 auto;min-width:40px;min-height:40px}' +
    '@media (max-width:420px){.ss-hd{gap:6px;padding:8px 6px 6px 12px}.ss-hd h2{font-size:16px}.ss-hd .ss-m{padding:0 9px}}' +
    '@media (max-width:350px){.ss-hd{gap:4px;padding-left:10px}.ss-hd h2{font-size:15px}.ss-hd .ss-m{padding:0 7px;font-size:13px}.ss-hd .ss-x{min-width:34px}}' +
    '@media (max-width:600px){.ss-ov{padding:0}.ss{width:100%;height:100dvh;max-height:100dvh;border-radius:0;border:0}}' +
    '.rs-srch{position:absolute;left:8px;top:8px;width:38px;height:38px;border-radius:50%;border:0;background:rgba(0,0,0,.55);font-size:16px;cursor:pointer}' +
    '.rs-cam .rs-stat{position:absolute;left:0;right:0;bottom:0;margin:0;padding:6px 8px;background:linear-gradient(transparent,rgba(0,0,0,.7));color:#fff;font-size:12.5px}.rs-cam .rs-sub{color:#ddd;font-size:11px}' +
    '.rs-top{display:flex;align-items:center;gap:10px}.rs-top img{width:40px;border-radius:4px;flex:0 0 auto}.rs-nm{flex:1;min-width:0;display:flex;flex-direction:column}.rs-nm b{font-size:15px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rs-nm span{font-size:12px;color:var(--mute,#BDB2A2)}' +
    '.rs-p{display:flex;flex-direction:column;align-items:flex-end;flex:0 0 auto}.rs-p b{font:800 22px "Baloo 2",sans-serif;line-height:1}.rs-ps{font-size:11px;color:var(--mute,#BDB2A2)}.rs-p.est b{color:#e7c56a}' +
    '.rs-eds{display:flex;gap:4px;flex:0 0 auto}.rs-fixed{font-size:12px;color:var(--mute,#BDB2A2)}' +
    '.rs-conds{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin-top:6px}.rs-conds .ss-v{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 2px;min-height:38px;line-height:1.1}.rs-conds small{font-size:10.5px;font-weight:500;color:var(--mute,#BDB2A2)}' +
    '.rs-mk{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:8px;padding-top:6px;border-top:1px solid var(--line2,#29231E);font-size:12.5px;color:var(--mute,#BDB2A2)}.rs-mk b{color:var(--ink,#F7F1E3)}' +
    '.rs-mk2{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;padding-top:6px;border-top:1px solid var(--line2,#29231E)}.rs-ch{font-size:11px;color:var(--mute,#BDB2A2);margin-bottom:2px}' +
    '.rs-r{display:flex;justify-content:space-between;gap:6px;padding:3px 0;font-size:12.5px;color:var(--ink,#F7F1E3);text-decoration:none;border-bottom:1px solid var(--line2,#29231E)}.rs-r span{color:var(--mute,#BDB2A2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rs-none{font-size:12px;color:var(--mute,#BDB2A2)}' +
    '.rs-foot2{display:flex;justify-content:space-between;gap:8px;margin-top:4px;font-size:10.5px;color:var(--mute,#BDB2A2)}.rs-foot2 a{color:var(--mute,#BDB2A2)}' +
    '.ss-acts.rs-foot{display:block;padding:8px 12px 10px}.rs-actrow{display:flex;gap:6px}.rs-actrow:empty{display:none}.rs-actrow .ss-btn{flex:1;min-height:42px;padding:0 8px}.rs-actrow .rs-ic{flex:0 0 auto}.rs-foot .rs-lbar{position:static;margin:6px 0 0;padding:4px 0 0;border-top:1px solid var(--line2,#29231E)}' +
    '.ss-m{flex:0 0 auto;min-height:38px;border:0;border-radius:9px;background:none;color:var(--mute,#BDB2A2);font:700 14px Inter,sans-serif;cursor:pointer}.ss-m.on{background:var(--red,#C9474B);color:#fff}.ss-m.lk{opacity:.55}' +
    '.rs-cam{position:relative;width:auto;height:31vh;min-height:150px;aspect-ratio:3/4;max-width:100%;margin:0 auto;border-radius:12px;overflow:hidden;background:#000}.rs-cam video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}' +
    '.rs-guide{position:absolute;left:50%;top:50%;height:84%;aspect-ratio:63/88;transform:translate(-50%,-50%);border:3px dashed rgba(255,255,255,.85);border-radius:14px;box-shadow:0 0 0 999px rgba(0,0,0,.38);transition:border-color .2s}' +
    '.rs-still{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}.rs-still[hidden],.rs-nx[hidden]{display:none}.rs-cam.lk .rs-guide{border-color:#8be38b;border-style:solid;box-shadow:0 0 0 999px rgba(0,0,0,.2)}' +
    '.rs-nx{position:absolute;left:6px;right:6px;bottom:6px;min-height:44px;border:0;border-radius:10px;background:var(--red,#C9474B);color:#fff;font:700 14px Inter,sans-serif;white-space:nowrap;cursor:pointer;padding:0 2px}.rs-cam.nx .rs-stat{display:none}' +
    '.rs-auto{display:flex;align-items:center;justify-content:center;gap:7px;min-height:30px;margin-top:4px;font-size:12.5px;color:var(--mute,#BDB2A2);cursor:pointer}.rs-auto input{width:17px;height:17px;margin:0;accent-color:var(--red,#C9474B)}.rs-again{width:100%;margin-top:8px}' +
    '.rs-guide.steady{border-color:#8be38b;border-style:solid}.ss-bad a{color:inherit;text-decoration:underline}.rs-snap{width:100%;min-height:52px;font-size:17px;margin-top:4px}.rs-left{text-align:center;margin:6px 0 0}' +
    '.rs-torch{position:absolute;right:8px;top:8px;width:42px;height:42px;border-radius:50%;border:0;background:rgba(0,0,0,.55);font-size:20px;cursor:pointer}.rs-torch.on{background:#f2d36b}' +
    '.rs-stat{display:flex;flex-direction:column;align-items:center;gap:2px;margin:8px 0;text-align:center;font-size:13.5px}.rs-msg{color:var(--ink,#F7F1E3)}.rs-sub{color:var(--mute,#BDB2A2);font-size:12px}' +
    '.rs-link{background:none;border:0;padding:0;color:var(--mute,#BDB2A2);text-decoration:underline;font:inherit;cursor:pointer}' +
    '.rs-spin{display:inline-block;width:12px;height:12px;border:2px solid var(--mute,#BDB2A2);border-top-color:transparent;border-radius:50%;animation:rsspin .8s linear infinite;vertical-align:-1px}@keyframes rsspin{to{transform:rotate(360deg)}}' +
    '.rs-box{padding:10px;border:1px solid var(--edge,#3A332B);border-radius:14px;background:var(--panel,#1E1A16);margin:8px 0 4px}.rs-box .ss-card img{width:72px}.rs-box .ss-est{background:var(--deep,#110E0C)}.rs-q1{margin:0 0 8px;font-weight:700}' +
    '.rs-row{display:flex;align-items:center;gap:6px;margin-top:8px}.rs-l{flex:0 0 66px;font-size:12px;color:var(--mute,#BDB2A2)}.rs-chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;flex:1}.rs-chips::-webkit-scrollbar{display:none}' +
    '.rs-chips .ss-v{flex:0 0 auto;display:inline-flex;align-items:center;gap:5px}.rs-chips .ss-v img{width:20px;border-radius:3px}' +
    '.rs-acts{display:flex;gap:6px;margin-top:10px}.rs-acts .ss-btn{flex:1;padding:0 10px}.rs-acts .rs-ic{flex:0 0 auto}' +
    '.rs-lbar{position:sticky;bottom:0;margin:0 -16px -16px;padding:8px 16px 12px;background:var(--deep,#110E0C);border-top:1px solid var(--line2,#29231E)}' +
    '.rs-lhead{display:flex;justify-content:space-between;align-items:center;width:100%;min-height:40px;background:none;border:0;color:var(--ink,#F7F1E3);font:14px Inter,sans-serif;cursor:pointer;padding:0}' +
    '.rs-litems{max-height:42vh;overflow:auto}.rs-li{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line2,#29231E);font-size:13px}.rs-li img{width:30px;border-radius:3px}.rs-li small{color:var(--mute,#BDB2A2)}' +
    '.rs-x{background:none;border:0;color:var(--mute,#BDB2A2);font-size:20px;cursor:pointer;padding:0 4px}.rs-lacts{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.rs-x{min-width:40px;min-height:40px;font-size:24px;line-height:1;border-radius:8px}.rs-x:hover,.rs-x:active{color:var(--ink,#F7F1E3);background:var(--line2,#29231E)}.rs-lm{flex:1;min-width:0;display:flex;flex-direction:column}.rs-lm b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rs-lq{display:inline-block;margin-left:4px;padding:0 6px;border-radius:6px;background:var(--red,#C9474B);color:#fff;font-size:12px}.rs-li{flex-wrap:wrap}.rs-lsel{flex:1 0 100%;display:flex;gap:6px;padding-left:38px;box-sizing:border-box}.rs-sel{background:var(--deep,#110E0C);color:var(--ink,#F7F1E3);border:1px solid var(--edge,#3A332B);border-radius:6px;font:12px Inter,sans-serif;padding:4px 6px;max-width:130px}.rs-lv{flex:0 0 92px;display:flex;flex-direction:column;align-items:flex-end;gap:2px}.rs-lv small{font-size:11px;color:var(--mute,#BDB2A2)}.rs-in{display:flex;align-items:center;width:100%;background:var(--deep,#110E0C);border:1px solid var(--edge,#3A332B);border-radius:7px;padding:0 6px;box-sizing:border-box}.rs-in i{font-style:normal;color:var(--mute,#BDB2A2);font-size:13px}.rs-in input{width:100%;min-width:0;background:none;border:0;color:var(--ink,#F7F1E3);font:16px Inter,sans-serif;padding:6px 2px;text-align:right;outline:none}.rs-in input::placeholder{color:var(--mute,#BDB2A2);opacity:.75}.rs-eb{font-size:11.5px;color:var(--mute,#BDB2A2);text-decoration:underline;white-space:nowrap}.rs-sum{margin-top:8px;padding:10px 12px;border:1px solid var(--edge,#3A332B);border-radius:12px;background:var(--panel,#1E1A16);font-size:13.5px}.rs-sr{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:2px 0}.rs-pct{width:100%;margin:6px 0;accent-color:var(--red,#C9474B);height:28px}.rs-off{font-size:16px;border-top:1px solid var(--line2,#29231E);padding-top:6px;margin-top:2px}.rs-off b{font-size:20px}.rs-qa{margin:4px 0 10px}#rs-qal{display:flex;flex-direction:column;gap:6px}.rs-qr{display:flex;align-items:center;gap:10px;padding:6px;border:1px solid var(--edge,#3A332B);border-radius:10px;background:var(--panel,#1E1A16);font-size:13.5px}.rs-qr img{width:34px;border-radius:4px}.rs-qr span{flex:1;min-width:0;display:flex;flex-direction:column}.rs-qr small{color:var(--mute,#BDB2A2);font-size:12px}.rs-qr .ss-btn{flex:0 0 auto;padding:0 12px;min-height:36px}.rs-lacts .ss-btn{flex:1}' +
    '.rs-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.rs-g{display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px;border:1px solid var(--edge,#3A332B);border-radius:10px;background:var(--panel,#1E1A16);color:var(--ink,#F7F1E3);font:600 12px Inter,sans-serif;cursor:pointer}.rs-g img{width:100%;border-radius:5px}.rs-g span{display:flex;flex-direction:column;text-align:center}.rs-g small{font-weight:400;color:var(--mute,#BDB2A2)}' +
    '.rs-wrong{align-self:flex-start;background:none;border:0;padding:4px 0;color:var(--mute,#BDB2A2);text-decoration:underline;font:13px Inter,sans-serif;cursor:pointer}' +
    '.rs-alt{margin:8px 0;padding:10px;border:1px solid var(--edge,#3A332B);border-radius:12px;background:var(--panel,#1E1A16)}.rs-alts{display:flex;flex-direction:column;gap:6px;margin-bottom:8px}' +
    '.rs-a{display:flex;align-items:center;gap:10px;padding:6px;border:1px solid var(--edge,#3A332B);border-radius:10px;background:var(--deep,#110E0C);color:var(--ink,#F7F1E3);font:600 14px Inter,sans-serif;text-align:left;cursor:pointer}.rs-a img{width:40px;border-radius:4px}.rs-a span{display:flex;flex-direction:column}.rs-a small{font-weight:400;color:var(--mute,#BDB2A2);font-size:12px}' +
    '.rs-q{width:100%;box-sizing:border-box;background:var(--deep,#110E0C);border:1px solid var(--edge,#3A332B);border-radius:10px;color:var(--ink,#F7F1E3);font:16px Inter,sans-serif;padding:9px 12px;margin:4px 0 8px}' +
    '.rs-f{display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px;min-height:0}.rs-f img{width:58px;border-radius:5px}.rs-f span{font-size:12px}' +
    '.rs-tag{display:inline-block;background:#6b5a2a;color:#fff;border-radius:6px;padding:1px 8px;font-size:12px;font-weight:700;margin-bottom:4px}' +
    'a.ss-btn{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;box-sizing:border-box}' +
    '@media (max-height:720px){.rs-cam{height:20vh;min-height:120px}.rs-box{padding:8px}.rs-conds .ss-v{min-height:34px}}' +
    // Big while it's looking for a card, small once one is found (younguncsensei via David, Dec 22). PLACEHOLDER sizes.
    '.rs-cam.big{height:min(56vh,calc(133vw - 32px));height:min(56dvh,calc(133vw - 32px));min-height:200px}.rs-cam.big .rs-stat{font-size:14px;padding:10px 8px}';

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
      ov.innerHTML = '<div class="ss" role="dialog" aria-modal="true" aria-labelledby="ss-h"><div class="ss-hd"><h2 id="ss-h">Scan a card</h2><div class="ss-mode" id="ss-mode" role="group" aria-label="Scan mode"></div><button type="button" class="ss-x" data-ssx aria-label="Close">×</button></div><div class="ss-body" id="ss-in"></div><div class="ss-acts" id="ss-acts" hidden></div></div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', onClick);
      ov.addEventListener('submit', function (e) { e.preventDefault(); var i = ov.querySelector('[data-ssman]'); if (i) gotCode(i.value, 'typed'); });
      ov.addEventListener('input', function (e) {
        var t = e.target;
        if (t.matches('[data-rsfq]')) findList(t.value);
        else if (t.matches('[data-rsqa]')) qaList(t.value);
        else if (t.matches('[data-rslv]')) {
          var a = listGet(), x = a[+t.dataset.rslv]; if (!x) return;
          var v = t.value.replace(/[$,\s]/g, '');
          if (v === '' || isNaN(+v)) delete x.mv; else x.mv = v;
          listSet(a); paintSums();
        } else if (t.matches('[data-rslpct]')) { pctSet(+t.value); paintSums(); }
      });
      ov.addEventListener('change', function (e) {
        var t = e.target;
        if (t.matches('[data-rslsel]')) {
          var a = listGet(), x = a[+t.dataset.rslsel], f = t.dataset.f; if (!x || ['p', 'e', 'cond'].indexOf(f) < 0) return;
          x[f] = t.value; x.est = null; x.wait = true; listSet(a); paintList(); priceItem(x.at);
        } else if (t.matches('[data-rslpct]')) track('raw-lot-pct', { pct: +t.value });
        else if (t.matches('[data-rsauto]')) { RW.auto = t.checked; try { localStorage.setItem(AKEY, t.checked ? '1' : '0'); } catch (_) {} track('raw-autonext', { on: t.checked }); }
      });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ov && !ov.hidden && !document.querySelector('.jb-ov:not([hidden])') && !document.querySelector('dialog[open]')) close(); });
    }
    ov.hidden = false; document.documentElement.style.overflow = 'hidden'; document.documentElement.classList.add('ss-open');
    var m = ''; try { m = localStorage.getItem('jss-mode') || ''; } catch (_) {}
    MODE = m === 'slab' && canSlab() ? 'slab' : 'raw';
    track('card-scan-open', { mode: MODE });
    show();
  }
  function close() { stopCam(); stopRaw(); if (ov) ov.hidden = true; document.documentElement.style.overflow = ''; document.documentElement.classList.remove('ss-open'); }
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
    ov.querySelector('#ss-acts').hidden = true; ov.querySelector('#ss-acts').classList.remove('rs-foot');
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
    else if (d.reason === 'limit') msg = d.paid ? 'You’ve used this month’s ' + (d.limit || 300) + ' new PSA lookups. Slabs someone already looked up still work. For this one, add it by hand with Quick add; lookups reset on the 1st.'
      : 'You’ve used your ' + (d.limit || 10) + ' free scans this month. Slabs someone already looked up still work. <a href="/club/">Join Jonin Club</a> ($5/month) for unlimited raw scans and 300 PSA lookups a month, or add this one with Quick add.';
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
    if (t.closest('[data-rstorch]')) { torch(); return; }
    if (t.closest('#rs-cam') && !t.closest('[data-rsfind]')) {   // tap on the camera (or its Scan next button): go on to the next card / read again
      nextCard(false); return;
    }
    var b = t.closest('button'); if (!b || b.disabled) return;
    if (b.matches('[data-ssmode]')) { setMode(b.dataset.ssmode); return; }
    if (b.matches('[data-qalert]')) return;   // quick-alert.js opens its own popup
    if (b.matches('[data-rsnext]')) { nextCard(false); return; }
    if (rawClick(b)) return;
    if (b.matches('[data-ssrescan]')) { rescan(); return; }
    if (b.matches('[data-ssnext]')) { camView(''); return; }
    if (b.matches('[data-ssquick]')) { if (UI()) UI().open('import'); return; }
    if (b.matches('[data-ssadd]')) { add(b.dataset.ssadd === 'sell', b); return; }
    if (b.matches('[data-sssell]')) { sellIt(); return; }
    if (b.matches('[data-ssv]')) { var x = J().combos(S.c)[+b.dataset.ssv]; if (x) { S.p = x[0]; S.e = x[1]; paintResult(); } }
  }

  /* ======================================================================================================
     RAW CARD MODE: ONE PAGE (David, Dec 17 2026). The camera stays on at the top and reads each card by itself when it's
     held still in the outline (no button). The card it found shows right under the camera with foil type, edition and
     condition (changeable), the price and listings, and: + List (a running list of the cards scanned, with a total),
     + Collection, and Scan next (or Auto-next) for the next card. The list stays on the device until cleared.
     Reading: card-identify Edge Function (Gemini Flash-Lite reads name + number; Flash rereads if that doesn't settle it;
     Jonin finds the card by name, then number). Replaced in-browser art matching (0 of 4 on real photos).
     Allowance (card-identify): free 100 reads a day, paying members 5,000 a month, admins no limit.
     PLACEHOLDERS: defaults picked before the member changes them (foil: Normal unless Gemini says it's foil, then the
     first foil; edition: 1st Edition if Gemini saw the stamp, else Unlimited; condition: NM), the auto-read thresholds,
     the photo size, wording, how many listings / sales show. Sell to Jonin goes to /sell/ (no card prefilled yet). */
  var SNAP_PX = 1280, AR = 63 / 88, CROP = 1.1;   // photo sent = the outline plus CROP, up to SNAP_PX (Dec 22: was the whole view at 1024). PLACEHOLDERS
  /* Continuous reading (David, Dec 17 2026: "it waits until it's perfectly in line, which is impossible; just start
     reading like other card scanning apps"). No stillness check: while something is in the outline (contrast over
     FILLED) and it isn't the card already shown (a tiny grey picture differing by more than NEW_CARD), a photo is read
     every READ_GAP ms, one at a time, until a card is found. A read that finds the card already shown changes nothing
     on screen, so a shaky hand on the same card never resets your foil / condition picks. Only reads that find a card
     count toward the allowance (card-identify). PLACEHOLDERS: FILLED, NEW_CARD, READ_GAP. */
  var FILLED = 14, NEW_CARD = 22, AUTO_MS = 250, READ_GAP = 1200, MAX_MISS = 10, SHOW_LIST = 3, SHOW_SALES = 3;
  // MAX_MISS: after this many reads in a row find no card, reading pauses until the camera is tapped (so a phone left
  // pointing at a table doesn't keep reading). PLACEHOLDER.
  /* LOCK AND STOP (David, Dec 22 2026, after younguncsensei's feedback: "it just kept scanning"). Replaces the Dec 19
     lock-in, which held the card on screen but kept reading behind it.
     - Nothing found so far is shown while it's still working it out: only a final card, or one fixed list of options.
     - A sure read (Gemini says name + number are clear) that fits one card LOCKS at once. An unsure read that fits one
       card needs AGREE reads of that same card. Several cards fit: it tries again for the number.
     - Not settled after TRIES reads: reading stops and the options are shown once.
     - Locked, or options shown: reading STOPS. The picture freezes with a green outline. "Scan next" / "Try again", or a
       tap on the camera, starts the next read. + List / + Collection don't start it.
     - Auto-next (switch under the camera, off by default, kept on this device): starts the next read by itself once the
       outline has been empty for CLEAR_MS. It doesn't while the member has changed something on an unlisted card.
     - The first TRIES - 1 reads are quick ones (card-identify {quick}: no slow rereads), the last one gets everything.
     - The card just scanned, still lying there after "Scan next", is ignored until a different card shows.
     COPIES (David, Dec 19: "if people scan multiple copies in a row we account for that"): the same card read again after
     the outline was empty for CLEAR_MS is a NEW COPY: foil / edition / condition reset to the scanner's guess, and it goes
     onto the list by itself (the copy before it too, if it wasn't listed). The list holds a quantity per row: a copy with
     the same foil + edition + condition (and no typed value) raises that row's quantity. Changing a listed copy's foil /
     edition / condition moves it to the right row.
     PLACEHOLDERS (to tune with David after testing): TRIES, AGREE, CLEAR_MS. */
  var TRIES = 3, AGREE = 2, CLEAR_MS = 1000;
  /* ART (David, Dec 22 2026: "it's mostly to determine between Kakashis or Sasukes"). When a read gets the name but not
     which card, the same photo's art is compared with every card of that name, on the phone (art-match.js in a worker;
     /art-spots/<name>.bin, built by pipeline/art_spots.mjs). No AI. Points add up over the tries for one card.
     - A clear winner (ART_MIN points and ART_X times the runner-up) locks.
     - Close: the likeliest ART_LIST cards are shown first, with "Show all".
     - A sure name + number read never waits for it. Cards sharing the same art stay close, so they're never locked by it.
     PLACEHOLDERS: ART_MIN, ART_X, ART_LIST, ART_WAIT. */
  var ART_MIN = 14, ART_X = 1.6, ART_LIST = 6, ART_WAIT = 3500;
  var ART = { w: null, off: false, n: 0, wait: {} };
  function artWorker() {
    if (ART.w || ART.off) return ART.w;
    try {
      ART.w = new Worker('/art-match.js?v=1');
      ART.w.onmessage = function (e) { var f = ART.wait[e.data.id]; delete ART.wait[e.data.id]; if (f) f(e.data); };
      ART.w.onerror = function () { ART.off = true; ART.w = null; Object.keys(ART.wait).forEach(function (k) { ART.wait[k](null); }); ART.wait = {}; };
    } catch (_) { ART.off = true; }
    return ART.w;
  }
  var artSlug = function (n) { return String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };   // same as art-match.js slug()
  // Points per card for this photo, or null (no file for that name, too slow, not supported): the scanner goes on without it.
  function artLook(shot, id) {
    var c = J().card(id), w = c && shot && artWorker(); if (!w) return Promise.resolve(null);
    var k = Math.min(1, 760 / Math.max(shot.width, shot.height)), cv = document.createElement('canvas'); cv.width = Math.round(shot.width * k); cv.height = Math.round(shot.height * k);
    var cx = cv.getContext('2d', { willReadFrequently: true }); cx.imageSmoothingQuality = 'high'; cx.drawImage(shot, 0, 0, cv.width, cv.height);
    var d = cx.getImageData(0, 0, cv.width, cv.height).data, n = ++ART.n;
    return new Promise(function (ok) {
      var t = setTimeout(function () { delete ART.wait[n]; ok(null); }, ART_WAIT);
      ART.wait[n] = function (r) { clearTimeout(t); ok(r && r.scores ? r : null); };
      w.postMessage({ id: n, slug: artSlug(c.name), rgba: d, w: cv.width, h: cv.height }, [d.buffer]);
    });
  }
  function artRank() { return Object.keys(RW.art).sort(function (a, b) { return RW.art[b] - RW.art[a]; }); }
  function artWinner() { var o = artRank(), a = RW.art[o[0]] || 0, b = RW.art[o[1]] || 0; return a >= ART_MIN && a >= ART_X * b ? o[0] : ''; }
  var CONDS = [['NM', 'Near Mint'], ['LP', 'Lightly Played'], ['MP', 'Moderately Played'], ['HP', 'Heavily Played'], ['DMG', 'Damaged']];
  var ek = function (x) { return x || 'Unlimited'; };
  var partP = null;
  function printingArt() {
    if (!partP) partP = fetch('/printing-art.json', { cache: 'force-cache' }).then(function (r) { return r.ok ? r.json() : { cards: {} }; }).then(function (j) { return j.cards || {}; }).catch(function () { return {}; });
    return partP;
  }
  function setName(c) { var D = J().data(); return ((D && D.byId && D.byId[c.s]) || {}).name || c.s; }

  var AKEY = 'jss-autonext';
  var RW = { stream: null, run: 0, seq: 0, busy: false, left: null, period: '', lastRead: null, lastAt: 0, miss: 0, paused: false, timer: 0, msg: '', listOpen: false,
    lock: null, frozen: false, emptyAt: 0, cleared: false, tries: 0, votes: {}, art: {}, artName: '', opts: null, shot: null, view: null, auto: false, copyN: 1 };
  function resetTry() { RW.tries = 0; RW.votes = {}; RW.art = {}; RW.artName = ''; RW.opts = null; }
  function unlock() { RW.seq++; RW.lock = null; RW.frozen = false; RW.emptyAt = 0; RW.cleared = false; RW.copyN = 1; resetTry(); }
  // Stop reading: the photo that was read stays on screen until the next card is asked for.
  function freeze(view) {
    RW.seq++; RW.frozen = true; resetTry(); RW.miss = 0; RW.paused = false;
    var el = ov.querySelector('#rs-still'); view = view || viewShot();
    if (el && view) { el.width = view.width; el.height = view.height; el.getContext('2d').drawImage(view, 0, 0); el.hidden = false; }
    stat('');
  }
  // Start reading again. byItself = Auto-next.
  function nextCard(byItself) {
    if (RW.frozen) track('raw-next', { auto: byItself });
    RW.seq++; RW.frozen = false; RW.paused = false; RW.miss = 0; RW.lastRead = null; RW.lastAt = 0; resetTry();
    if (S.raw) S.raw.keep = false;
    if (S.raw && (S.raw.pick || S.raw.find)) { S.raw = null; panel(''); paintActs(); }
    var el = ov.querySelector('#rs-still'); if (el) el.hidden = true;
    stat('');
    var bd = ov.querySelector('.ss-body'); if (bd) bd.scrollTop = 0;
  }
  /* ---------- the scanned list (this device) ---------- */
  var LKEY = 'jss-list';
  function listGet() { try { var a = JSON.parse(localStorage.getItem(LKEY) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } }
  function listSet(a) { try { localStorage.setItem(LKEY, JSON.stringify(a)); } catch (_) {} }

  function rawView() {
    S.c = null; S.pr = null; S.raw = null; RW.busy = false; RW.msg = ''; unlock();
    try { RW.auto = localStorage.getItem(AKEY) === '1'; } catch (_) {}
    acts('<div class="rs-actrow" id="rs-actrow"></div><div id="rs-list"></div>'); ov.querySelector('#ss-acts').classList.add('rs-foot');
    ov.querySelector('#ss-in').innerHTML = '<div class="rs-cam" id="rs-cam"><video id="rs-v" playsinline muted autoplay></video><canvas class="rs-still" id="rs-still" hidden></canvas><div class="rs-guide" id="rs-g"></div>' +
      '<button type="button" class="rs-torch" id="rs-torch" data-rstorch hidden aria-pressed="false" aria-label="Flashlight">🔦</button>' +
      '<button type="button" class="rs-srch" data-rsfind aria-label="Search by name">🔍</button><div class="rs-stat" id="rs-stat" aria-live="polite"></div><button type="button" class="rs-nx" id="rs-nx" data-rsnext hidden>Scan next</button></div>' +
      '<label class="rs-auto"><input type="checkbox" data-rsauto' + (RW.auto ? ' checked' : '') + '> Auto-next when you take the card away</label><div id="rs-panel"></div>';
    artWorker();
    stat(); paintList(); listGet().forEach(function (x) { if (x.wait) priceItem(x.at); }); startRaw();
    if (RW.left == null) J().identify({ check: true }).then(function (r) { if (r && r.status === 'allowance') { RW.left = r.left; RW.period = r.period; RW.shared = !!r.shared; stat(); } }, function () {});
  }
  function stat(msg, bad) {
    if (msg != null) RW.msg = msg ? (bad ? '<span class="ss-bad">' + msg + '</span>' : msg) : '';
    var el = ov && ov.querySelector('#rs-stat'); if (!el) return;
    var left = RW.left == null ? '' : RW.left + (RW.shared ? ' free scan' : ' read') + (RW.left === 1 ? '' : 's') + ' left ' + (RW.period === 'month' ? 'this month' : 'today');
    var html = '<span class="rs-msg">' + (RW.msg || (S.c ? 'Looking for the next card…' : 'Looking for a card…')) + '</span>' + (left ? '<span class="rs-sub">' + esc(left) + '</span>' : '');
    if (el._h !== html) { el._h = html; el.innerHTML = html; }   // only when it changed, so it never flickers
    var cam = ov.querySelector('#rs-cam'), nx = ov.querySelector('#rs-nx'), stop = RW.frozen || RW.paused;
    cam.classList.toggle('lk', RW.frozen && !!S.c); cam.classList.toggle('nx', stop); cam.classList.toggle('big', !RW.frozen); nx.hidden = !stop;
    nx.textContent = RW.paused ? 'Keep scanning' : S.raw && S.raw.pick ? 'Try again' : S.raw && S.raw.find ? 'Back to camera' : 'Scan next';
  }
  function startRaw() {
    var run = ++RW.run;
    (navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1440 } } }) : Promise.reject(new Error('nocam'))).then(function (st) {
      if (run !== RW.run || !ov || ov.hidden || !ov.querySelector('#rs-v')) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
      RW.stream = st;
      var v = ov.querySelector('#rs-v'); v.srcObject = st; var p = v.play(); if (p && p.catch) p.catch(function () {});
      RW.lastAt = 0; RW.miss = 0; RW.paused = false; autoTick(run);
      /* Flashlight (David, Dec 17 2026, for dark rooms): only shown when this phone's browser lets a page turn the light on
         (Android Chrome does; iPhone Safari may not). Off by default: it adds glare on foil and toploaders. */
      setTimeout(function () {
        var tr = st.getVideoTracks()[0], cap = null; try { cap = tr && tr.getCapabilities ? tr.getCapabilities() : null; } catch (_) {}
        var tb = ov && ov.querySelector('#rs-torch'); if (tb && cap && cap.torch && run === RW.run) { tb.hidden = false; RW.torch = false; }
      }, 500);
    }).catch(function (e) {
      var why = String((e && (e.name || e.message)) || e || '');
      stat(/NotAllowed|Permission/i.test(why) ? 'Camera access is off for jonin.cards. Allow the camera in your browser’s site settings, or search by name.' : 'Couldn’t start the camera. Search by name instead.', true);
    });
  }
  function torch() {
    var tr = RW.stream && RW.stream.getVideoTracks()[0], tb = ov.querySelector('#rs-torch'); if (!tr || !tb) return;
    var on = !RW.torch;
    tr.applyConstraints({ advanced: [{ torch: on }] }).then(function () { RW.torch = on; tb.setAttribute('aria-pressed', String(on)); tb.classList.toggle('on', on); track('raw-torch', { on: on }); },
      function () { tb.hidden = true; });
  }
  function stopRaw() {
    RW.run++; clearTimeout(RW.timer);
    if (RW.stream) { RW.stream.getTracks().forEach(function (t) { t.stop(); }); RW.stream = null; }
  }
  // The outline as a tiny grey picture (16 x 22), for the "held still / new card" checks.
  var TINY = null;
  function tiny() {
    var v = ov && ov.querySelector('#rs-v'), gd = ov && ov.querySelector('#rs-g');
    if (!v || !gd || v.readyState < 2 || !v.videoWidth) return null;
    var bx = v.getBoundingClientRect(), gr = gd.getBoundingClientRect(), vw = v.videoWidth, vh = v.videoHeight;
    var sc = Math.max(bx.width / vw, bx.height / vh), ox = (vw * sc - bx.width) / 2, oy = (vh * sc - bx.height) / 2;
    var cv = TINY || (TINY = document.createElement('canvas')); cv.width = 16; cv.height = 22;
    var cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(v, (gr.left - bx.left + ox) / sc, (gr.top - bx.top + oy) / sc, gr.width / sc, gr.height / sc, 0, 0, 16, 22);
    var d = cx.getImageData(0, 0, 16, 22).data, g = new Float32Array(352);
    for (var i = 0; i < 352; i++) g[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114;
    return g;
  }
  function diff(a, b) { var t = 0; for (var i = 0; i < a.length; i++) t += Math.abs(a[i] - b[i]); return t / a.length; }
  function spread(a) { var m = 0, i, t = 0; for (i = 0; i < a.length; i++) m += a[i]; m /= a.length; for (i = 0; i < a.length; i++) t += Math.abs(a[i] - m); return t / a.length; }
  function autoTick(run) {
    if (run !== RW.run) return;
    var g = null; try { g = tiny(); } catch (_) {}   // the live picture, also while a frozen one is shown
    if (g && RW.lock) {   // checked every look (250 ms): outline empty for CLEAR_MS = the locked card was taken away
      if (spread(g) <= FILLED) { if (!RW.emptyAt) RW.emptyAt = Date.now(); else if (Date.now() - RW.emptyAt >= CLEAR_MS && !RW.cleared) { RW.cleared = true; RW.lastRead = null; resetTry(); } }
      else RW.emptyAt = 0;
    }
    if (RW.frozen && RW.auto && RW.cleared && S.c && !(S.raw && S.raw.keep)) nextCard(true);
    if (!RW.busy && !RW.paused && !RW.frozen && Date.now() - RW.lastAt >= READ_GAP) {
      if (g && spread(g) > FILLED && (RW.tries || !RW.lastRead || diff(g, RW.lastRead) > NEW_CARD)) read(g);
    }
    RW.timer = setTimeout(function () { autoTick(run); }, AUTO_MS);
  }
  // The part of the video shown on screen, in video pixels, and the outline's box inside it.
  function shown() {
    var v = ov.querySelector('#rs-v'), gd = ov.querySelector('#rs-g');
    if (!v || !gd || v.readyState < 2 || !v.videoWidth) return null;
    var bx = v.getBoundingClientRect(), gr = gd.getBoundingClientRect(), vw = v.videoWidth, vh = v.videoHeight;
    if (!bx.width || !bx.height) return null;
    var sc = Math.max(bx.width / vw, bx.height / vh), w = bx.width / sc, h = bx.height / sc, x = (vw - w) / 2, y = (vh - h) / 2;
    return { v: v, x: x, y: y, w: w, h: h, gx: x + (gr.left - bx.left) / sc, gy: y + (gr.top - bx.top) / sc, gw: gr.width / sc, gh: gr.height / sc };
  }
  // The camera picture as shown, for the frozen view.
  function viewShot() {
    var a = shown(); if (!a) return null;
    var k = Math.min(1, 720 / a.h), cv = document.createElement('canvas'); cv.width = Math.round(a.w * k); cv.height = Math.round(a.h * k);
    cv.getContext('2d').drawImage(a.v, a.x, a.y, a.w, a.h, 0, 0, cv.width, cv.height); return cv;
  }
  // The photo that's read: the outline plus a margin (a card held a bit off still fits), so the small number is bigger.
  function grab() {
    var a = shown(); if (!a) return null;
    var w = Math.min(a.w, a.gw * CROP * 1.06), h = Math.min(a.h, a.gh * CROP), x = a.gx + a.gw / 2 - w / 2, y = a.gy + a.gh / 2 - h / 2;
    x = Math.max(a.x, Math.min(x, a.x + a.w - w)); y = Math.max(a.y, Math.min(y, a.y + a.h - h));
    var k = Math.min(1, SNAP_PX / Math.max(w, h)), cv = document.createElement('canvas');
    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    cv.getContext('2d').drawImage(a.v, x, y, w, h, 0, 0, cv.width, cv.height);
    RW.px = cv.width * cv.height; RW.view = viewShot(); RW.shot = cv;
    return cv.toDataURL('image/jpeg', 0.85).split(',')[1];
  }
  /* Empty-view skip (Dec 17, speed): in David's reads, views with no card made small, plain photos (80-110 KB) and each
     cost a 6-8 s read that blocked the next card; photos with a card were 150-490 KB. Measured per pixel so it works at
     any camera resolution: a photo under MIN_BPP bytes per pixel isn't sent.
     PLACEHOLDER: MIN_BPP (a very far-away card could fall under it). */
  var MIN_BPP = 0.08;   // was 0.15 at 1024 px. A bigger photo has fewer bytes per pixel, and skipping a soft-focus card is worse than one wasted quick read
  function read(g) {
    if (RW.busy) return;
    var img = grab(); if (!img) return;
    if (RW.px && img.length * 0.75 / RW.px < MIN_BPP) { RW.lastAt = Date.now() - READ_GAP / 2; return; }
    RW.busy = true; RW.lastAt = Date.now();
    var run = RW.run, seq = RW.seq, view = RW.view, shot = RW.shot, t0 = Date.now(), quick = RW.tries < TRIES - 1;
    track('raw-snap', { auto: true });
    var fresh = (!RW.lock || RW.cleared) && !RW.tries;   // a new card or a card held up again: counts as a scan (db/147); its rereads don't
    if (!RW.tries) RW.fresh = fresh;
    J().identify({ image: img, fresh: fresh, quick: quick }).then(function (r) {
      if (run !== RW.run) return;
      RW.busy = false; r = r || {};
      if (r.left != null) { RW.left = r.left; RW.period = r.period || RW.period; }
      track('raw-snap-result', { status: r.status || 'error', ms: Date.now() - t0 });
      RW.lastAt = Date.now();
      if (seq !== RW.seq || RW.frozen) { stat(); return; }   // the member moved on meanwhile: this answer is for the card before
      var cands = r.candidates || [], id = r.status === 'ok' && J().card(r.card_id) ? r.card_id : '';
      if (id || ((r.status === 'pick' || r.status === 'retry') && cands.length)) {
        RW.miss = 0;
        if (id && RW.lock && RW.lock.id === id && !RW.cleared) { RW.lastRead = g; resetTry(); stat(''); return; }   // the card just scanned is still there
        var near = id ? '' : nearest(cands, r.read);
        if (id || near) { var k = id || near, vt = RW.votes[k] = RW.votes[k] || { n: 0, ok: 0 }; vt.n++; if (id) { vt.ok++; vt.r = r; } }
        var win = id && r.read && r.read.sure === true ? id : Object.keys(RW.votes).filter(function (x) { return RW.votes[x].n >= AGREE && RW.votes[x].ok; })[0];
        if (win) { RW.lastRead = g; lockCard(win, RW.votes[win].r || r, view); return; }
        // the name is read but not which card: look at the art of the same photo
        RW.busy = true;
        artLook(shot, id || cands[0]).then(function (ar) {
          if (run !== RW.run) return;
          RW.busy = false; RW.lastAt = Date.now();
          if (seq !== RW.seq || RW.frozen) { stat(); return; }
          if (ar) {
            var nm = J().card(id || cands[0]).name; if (nm !== RW.artName) { RW.art = {}; RW.artName = nm; }   // another name: start over
            var only = r.final && cands.length ? cands : null;   // name + number read, card in several sets: only between those
            ar.scores.forEach(function (x) { if (J().card(x[0]) && (!only || only.indexOf(x[0]) > -1)) RW.art[x[0]] = (RW.art[x[0]] || 0) + x[1]; });
            var aw = artWinner(); track('raw-art', { ms: ar.ms, clear: !!aw });
            if (aw && RW.lock && RW.lock.id === aw && !RW.cleared) { RW.lastRead = g; resetTry(); stat(''); return; }   // the card just scanned is still there
            if (aw) { RW.lastRead = g; var rr = {}; Object.keys(r).forEach(function (q) { rr[q] = r[q]; }); rr.candidates = artRank().slice(0, 12); lockCard(aw, rr, view);
              if (r.status === 'retry') J().identify({ settled: aw, fresh: !!RW.fresh }).then(function (x) { if (x && x.status === 'ok' && x.left != null) { RW.left = x.left; RW.period = x.period || RW.period; stat(); } }, function () {});   // counts as a scan (David, Dec 22)
              return; }
          }
          RW.tries++;
          if (!id && (!RW.opts || (r.read && r.read.number) || !(RW.opts.read && RW.opts.read.number))) RW.opts = r;   // the best list so far: one ordered by a number that was read
          if (RW.tries < TRIES) { RW.lastAt = Date.now() - READ_GAP * .75; return; }   // look again right away
          var o = RW.opts || r, first = Object.keys(RW.votes).sort(function (a, b) { return RW.votes[b].n - RW.votes[a].n; }), likely = artRank().filter(function (x) { return RW.art[x] >= 8; });
          var all = first.concat(likely, o.candidates || []).filter(function (x, i, a) { return a.indexOf(x) === i; });
          RW.lastRead = g; pickHtml({ candidates: all, read: o.read, likely: likely.length ? Math.max(3, Math.min(ART_LIST, first.length + likely.length)) : 0 }); freeze(view);
        });
        return;
      }
      // nothing found in this photo: keep looking, nothing changes on screen
      if (r.status === 'no_match' || r.status === 'error' && r.reason === 'read') {
        if (++RW.miss >= MAX_MISS) { RW.paused = true; resetTry(); } stat('');
        return;
      }
      stat(r.status === 'no_match' ? 'Couldn’t tell which card that is' + (r.read && r.read.name ? ' (read “' + esc(r.read.name) + '”)' : '') + '. Hold it straight, whole card in the outline, no glare on the name.'
        : r.status === 'limit' ? (r.period === 'guard' ? 'You’ve hit today’s scan ceiling. It resets tomorrow.'
            : r.period === 'month' && r.shared ? 'You’ve used your ' + (r.limit || 10) + ' free scans this month. <a href="/club/">Join Jonin Club</a> ($5/month) for unlimited scans.'
            : r.period === 'month' ? 'You’ve used this month’s reads.'
            : 'You’ve used today’s ' + (r.limit || '') + ' free reads. They reset tomorrow, or <a href="/club/">join Jonin Club</a> for 5,000 a month.') + ' Search by name still works.'
        : r.status === 'signin' ? 'Sign in to use the scanner.'
        : r.reason === 'no_key' ? 'The scanner isn’t switched on yet. Search by name for now.'
        : 'Couldn’t read that one. Hold it still again.', true);
      if (r.status === 'limit') stopRaw();
    }, function () { RW.busy = false; RW.lastAt = Date.now(); stat('Couldn’t reach Jonin. Check your connection.', true); });
  }
  // Which card a list read points to: the only one whose number is one misread digit away. Counts as a vote, never locks by itself.
  function nearest(ids, rd) {
    var d = (String(rd && rd.number || '').match(/\d+/g) || []).join('').replace(/^0+/, ''); if (d.length < 2) return '';
    var hit = ids.filter(function (id) { var c = J().card(id); return c && lev1((String(c.n).match(/\d+/g) || []).join('').replace(/^0+/, ''), d); });
    return hit.length === 1 ? hit[0] : '';
  }
  function lockCard(id, r, view) {
    var again = S.c && J().cid(S.c) === id && RW.lock && RW.cleared;
    RW.lock = { id: id }; RW.cleared = false; RW.emptyAt = 0;
    freeze(view); track('raw-lock', { copy: !!again });
    if (again) { newCopy({ card_id: id, candidates: r.candidates, read: r.read }); return; }   // held up again after the outline was empty: another copy
    RW.copyN = 1;
    try { if (navigator.vibrate) navigator.vibrate(40); } catch (_) {}
    showCard(id, r.candidates, r.read); var bd = ov.querySelector('.ss-body'); if (bd) bd.scrollTop = 0;
  }
  function panel(html) { var p = ov.querySelector('#rs-panel'); if (p) p.innerHTML = html; }
  function cardBtn(c) { return '<button type="button" class="rs-g" data-rsalt="' + esc(J().cid(c)) + '"><img src="' + esc(c.th || c.img || '') + '" alt="" loading="lazy"><span>' + esc(setName(c)) + '<small>' + esc(c.n) + '</small></span></button>'; }
  // Name read but more than one card fits: pick it (closest numbers first).
  function pickHtml(r) {
    var every = r.candidates.map(function (id) { return J().card(id); }).filter(Boolean), list = every.slice(0, r.all ? 99 : r.likely || 24);
    S.c = null; S.raw = { pick: r };
    panel('<div class="rs-box"><p class="rs-q1">Which ' + esc(list[0].name) + ' is it?</p><div class="rs-grid">' + list.map(cardBtn).join('') + '</div>' + (every.length > list.length ? '<button type="button" class="ss-btn rs-again" data-rsallopts>Show all ' + every.length + '</button>' : '') + '<button type="button" class="ss-btn rs-again" data-rsnext>↻ None of these, try again</button></div>'); paintActs();
  }
  // Search by name or number, inside the panel.
  function findHtml() {
    S.c = null; S.raw = { find: true };
    panel('<div class="rs-box"><input class="rs-q" data-rsfq placeholder="Card name or number, e.g. Naruto or N-001" aria-label="Search cards" autocomplete="off"><div class="rs-grid" id="rs-fl"></div></div>');
    paintActs(); freeze(); var i = ov.querySelector('[data-rsfq]'); if (i) i.focus();   // reading stops while searching
  }
  function findList(q) {
    var D = J().data(), el = ov.querySelector('#rs-fl'); if (!el) return;
    q = q.trim().toLowerCase(); var qn = q.replace(/\s+/g, '');
    var list = searchCards(q, 15);
    el.innerHTML = list.map(cardBtn).join('') || (q.length >= 2 ? '<p class="ss-help">No cards match that.</p>' : '');
  }

  /* Relaxed search (David, Dec 17 2026: "neji 18 doesn't bring up Neji N-US-018; all variations should filter down to
     the right card"). The query is split into pieces at spaces, dashes and letter/number boundaries ("n-us-018",
     "us18", "neji 18", "hyuga us 018", "neij 18" all work). Every piece has to match something on the card:
       - a number piece matches the card number's digits (leading zeros ignored; 18 = 018), best when equal;
       - a word piece matches the start of a word in the name (1 typo allowed from 4 letters), else the letters of the
         card number (n, us, j, m...) or the set name.
     Words about the version (1st, unlimited, foil, diamond, wavy, nm...) are ignored: the version is picked after.
     Best matches first. PLACEHOLDER: scores. */
  var SKIP = /^(1st|first|ed|edition|unl|unlimited|foil|holo|diamond|wavy|super|rare|normal|nm|lp|mp|hp|dmg|raw|card|ccg)$/;
  function pieces(v, skip) {   // words first (so "1st" is dropped whole), then letters and numbers apart ("us018" -> us 018)
    var out = [];
    String(v || '').toLowerCase().split(/[^a-z0-9]+/).forEach(function (w) {
      if (!w || (skip && SKIP.test(w))) return;
      w.replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').split(' ').forEach(function (x) { if (x) out.push(x); });
    });
    return out;
  }
  function lev1(a, b) {   // one typo at most: a letter added, missing, wrong, or two letters swapped ("neij")
    if (a.length === b.length) { var d = []; for (var q = 0; q < a.length; q++) if (a[q] !== b[q]) d.push(q); if (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]) return true; }
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, e = 0;
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
    return e + (a.length - i) + (b.length - j) <= 1;
  }
  var SIDX = null;
  function searchIdx() {
    var D = J().data(); if (SIDX && SIDX.D === D) return SIDX.list;
    var list = (D && D.cards || []).map(function (c) {
      var np = pieces(c.n);
      return { c: c, words: pieces(c.name), nl: np.filter(function (x) { return /^[a-z]+$/.test(x); }), nd: np.filter(function (x) { return /^\d+$/.test(x); }).map(function (x) { return x.replace(/^0+/, '') || '0'; }), set: pieces(setName(c)) };
    });
    SIDX = { D: D, list: list }; return list;
  }
  function searchCards(q, max) {
    var t = pieces(q, true);
    if (!t.length || String(q || '').trim().length < 2) return [];
    var out = [];
    searchIdx().forEach(function (e) {
      var score = 0;
      for (var k = 0; k < t.length; k++) {
        var w = t[k], s = 0;
        if (/^\d+$/.test(w)) {
          var d = w.replace(/^0+/, '') || '0';
          if (e.nd.indexOf(d) > -1) s = 6; else if (e.nd.some(function (x) { return x.indexOf(d) === 0; })) s = 2;
        } else {
          if (e.words.indexOf(w) > -1) s = 5;
          else if (e.words.some(function (x) { return x.indexOf(w) === 0; })) s = 4;
          else if (w.length >= 4 && e.words.some(function (x) { return lev1(w, x) || (x.length > w.length && lev1(w, x.slice(0, w.length))); })) s = 3;
          else if (e.nl.indexOf(w) > -1) s = 2;
          else if (e.set.some(function (x) { return x.indexOf(w) === 0; })) s = 1;
        }
        if (!s) return;
        score += s;
      }
      out.push([score, e.c]);
    });
    out.sort(function (a, b) { return b[0] - a[0] || a[1].name.length - b[1].name.length; });
    return out.slice(0, max).map(function (x) { return x[1]; });
  }

  /* ---------- the card found: versions, condition, price, + List / + Collection ---------- */
  function showCard(id, alts, rd) {
    var c = J().card(id); if (!c) return;
    var vs = c.v && c.v.length ? c.v : ['Normal'], eds = (c.ed || []).filter(Boolean), foils = vs.filter(function (p) { return p !== 'Normal'; });
    var p = vs.length === 1 ? vs[0] : rd && rd.foil && foils.length ? foils[0] : (vs.indexOf('Normal') > -1 ? 'Normal' : vs[0]);
    var e = eds.length < 2 ? (eds[0] || '') : rd && rd.edition && eds.indexOf('1st Edition') > -1 ? '1st Edition' : (eds.indexOf('Unlimited') > -1 ? 'Unlimited' : eds[0]);
    S.c = c; S.pr = null;
    S.raw = { alts: (alts || []).filter(function (x) { return x !== id; }), wrong: false, p: p, e: e, cond: 'NM', added: false, listed: false, art: {} };
    printingArt().then(function (a) { if (S.c === c) { S.raw.art = a[J().cid(c)] || {}; paintCard(); } });
    paintCard(); stat();
    J().rawPrices(J().cid(c)).then(function (pr) { if (S.c === c) { S.pr = pr; paintCard(); } }, function () { if (S.c === c) { S.pr = { cond: null }; paintCard(); } });
  }
  function chips(label, items, on, attr) {
    return '<div class="rs-row"><span class="rs-l">' + label + '</span><div class="rs-chips">' + items.map(function (x, j) {
      var a = x[0] === on; return '<button type="button" class="ss-v' + (a ? ' on' : '') + '" ' + attr + '="' + j + '" aria-pressed="' + a + '">' + (x[2] ? '<img src="' + esc(x[2]) + '" alt="" loading="lazy">' : '') + esc(x[1]) + '</button>';
    }).join('') + '</div></div>';
  }
  function curEst() { var hit = S.pr && S.pr.cond ? closest(S.pr.cond) : null; return hit ? +hit.row.estimate : null; }
  /* Compact one-screen layout (David, Dec 17 2026: "remain in one screen without scrolling to choose the settings").
     Card + price on one line; Foil and Edition share a row; the Condition row shows each condition's price; one market
     line (cheapest listed and last sold for this exact version) with More for the full listings and sales; + List,
     + Collection and the list bar are pinned at the bottom (#ss-acts). PLACEHOLDER layout and wording. */
  function market() {
    var pr = S.pr, r = S.raw, same = function (x) { return x.printing === r.p && ek(x.edition) === ek(r.e); };
    var raw = (pr.list || []).filter(function (x) { return (x.grader || 'Raw') === 'Raw' && /^\d{9,13}$/.test(x.item_id || ''); });
    var cost = function (x) { return x.total != null && x.total !== '' ? +x.total : +x.price; };
    // exact version only: listings that don't say their foil or edition ('?') are counted, not shown
    var ls = raw.filter(function (x) { return x.printing === r.p && ek(x.edition) === ek(r.e); }).sort(function (a, b) { return cost(a) - cost(b); });
    var unk = raw.filter(function (x) { return x.printing === '?' || x.edition === '?'; }).length;
    var sales = (pr.comps || []).filter(function (x) { return (x.grader || 'Raw') === 'Raw' && same(x); }).sort(function (a, b) { return new Date(b.sold_at) - new Date(a.sold_at); });
    return { ls: ls, sales: sales, unk: unk, cost: cost, vname: esc([r.p || 'Normal', r.e].filter(Boolean).join(', ')) };
  }
  function shortDay(d) { try { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch (_) { return ''; } }
  function priceTop() {
    var pr = S.pr, r = S.raw;
    if (!pr) return '<span class="rs-p"><span class="rs-ps">Loading…</span></span>';
    if (!pr.cond) return '<span class="rs-p"><span class="rs-ps">No price</span></span>';
    var hit = closest(pr.cond);
    if (!hit) return '<span class="rs-p"><b>—</b><span class="rs-ps">No sales yet</span></span>';
    var x = hit.row, sub = !hit.label ? esc(r.cond) + ' · ' + x.sales_count + ' sale' + (x.sales_count == 1 ? '' : 's')
      : x.condition && x.printing === r.p && ek(x.edition) === ek(r.e) ? 'from ' + esc(x.condition) + ' sales'
      : x.condition ? 'from ' + esc((x.printing || 'Normal').replace(/ foil$/, '')) + (x.edition && x.edition !== r.e ? ' ' + esc(x.edition === '1st Edition' ? '1st' : x.edition) : '') : 'all conditions';
    return '<span class="rs-p' + (hit.label ? ' est' : '') + '" title="' + esc(hit.label || 'Jonin estimate for this version and condition') + '"><b>' + (hit.label ? '≈ ' : '') + money(x.estimate) + '</b><span class="rs-ps">' + sub + '</span></span>';
  }
  function paintCard() {
    var c = S.c, r = S.raw, vs = c.v && c.v.length ? c.v : ['Normal'], eds = (c.ed || []).filter(Boolean), pr = S.pr;
    var h = '<div class="rs-box"><div class="rs-top"><img src="' + esc(c.th || c.img || '') + '" alt=""><div class="rs-nm"><b>' + esc(c.name) + '</b><span>' + esc(setName(c) + ' · ' + c.n) +
      ' · <button type="button" class="rs-link" data-rswrong aria-expanded="' + r.wrong + '">Wrong?</button></span></div>' + priceTop() + '</div>';
    if (r.wrong) h += '<div class="rs-grid rs-alts">' + r.alts.map(function (x) { return J().card(x); }).filter(Boolean).slice(0, 12).map(cardBtn).join('') + '</div><button type="button" class="rs-link" data-rsfind>Search by name instead</button>';
    // Foil + Edition on one row
    var fo = vs.length > 1 ? vs.map(function (p, j) {
      var a = p === r.p, t = p === 'Normal' ? '' : ((r.art[p] || {}).t || '');
      return '<button type="button" class="ss-v' + (a ? ' on' : '') + '" data-rsp="' + j + '" aria-pressed="' + a + '">' + (t ? '<img src="' + esc(t) + '" alt="" loading="lazy">' : '') + esc(p.replace(/ foil$/, '')) + '</button>';
    }).join('') : '<span class="rs-fixed">' + esc(vs[0]) + '</span>';
    var ed = eds.length > 1 ? eds.map(function (e, j) { var a = e === r.e; return '<button type="button" class="ss-v' + (a ? ' on' : '') + '" data-rse="' + j + '" aria-pressed="' + a + '">' + esc(e === '1st Edition' ? '1st' : e === 'Unlimited' ? 'Unl' : e) + '</button>'; }).join('') : '';
    h += '<div class="rs-row"><div class="rs-chips">' + fo + '</div>' + (ed ? '<div class="rs-eds">' + ed + '</div>' : '') + '</div>';
    // Condition, each with its own price for this version when there is one
    var cp = {}; if (pr && pr.cond) pr.cond.forEach(function (x) { if (x.printing === r.p && ek(x.edition) === ek(r.e) && x.estimate != null) cp[x.condition] = x.estimate; });
    h += '<div class="rs-conds">' + CONDS.map(function (x, j) {
      var a = x[0] === r.cond; return '<button type="button" class="ss-v' + (a ? ' on' : '') + '" data-rsc="' + j + '" aria-pressed="' + a + '" title="' + x[1] + '">' + x[0] + (cp[x[0]] != null && !a ? '<small>' + money(cp[x[0]]) + '</small>' : '') + '</button>';
    }).join('') + '</div>';
    /* Market, always shown (David, Dec 17 2026: "show only the few lowest listings, no need for high ones; the data
       should be there without clicking More"): two columns for this exact version, the LOW_N cheapest listings and the
       LOW_N latest sales, each row a link. The card page has everything else. PLACEHOLDER: LOW_N. */
    if (pr && pr.cond) {
      var m = market(), id = J().cid(c), LOW_N = 3;
      var col = function (title, rows, empty) { return '<div class="rs-col"><div class="rs-ch">' + title + '</div>' + (rows || '<span class="rs-none">' + empty + '</span>') + '</div>'; };
      var lsRows = m.ls.slice(0, LOW_N).map(function (x) {
        return '<a class="rs-r" href="' + esc(J().ebay('https://www.ebay.com/itm/' + x.item_id, id, 'raw-scan')) + '" target="_blank" rel="sponsored noopener"><span>' + esc(x.condition || '·') + (x.kind === 'AUCTION' ? ' · bid' : '') + '</span><b>' + money(m.cost(x)) + '</b></a>';
      }).join('');
      var slRows = m.sales.slice(0, LOW_N).map(function (x) {
        var ok = /^https:\/\//.test(x.url || ''), inner = '<span>' + esc((x.condition || 'Raw') + ' · ' + shortDay(x.sold_at)) + '</span><b>' + money(x.price) + '</b>';
        return ok ? '<a class="rs-r" href="' + esc(J().ebay(x.url, id, 'raw-scan')) + '" target="_blank" rel="sponsored noopener">' + inner + '</a>' : '<span class="rs-r">' + inner + '</span>';
      }).join('');
      h += '<div class="rs-mk2">' + col('Lowest listed', lsRows, 'None listed') + col('Recent sales', slRows, 'No sales yet') + '</div>';
      h += '<div class="rs-foot2"><span>#ad · eBay Partner links</span>' + (m.unk ? '<a href="/card/' + encodeURIComponent((c.s + '-' + c.n).toLowerCase()) + '/#buy" target="_blank" rel="noopener">+' + m.unk + ' listing' + (m.unk === 1 ? '' : 's') + ' with no version</a>' : '') + '</div>';
    }
    panel(h + '</div>');
    paintActs();
  }
  // Pinned bottom: + List / + Collection / alert / sell (when a card is showing), then the list bar.
  function paintActs() {
    var el = ov && ov.querySelector('#rs-actrow'); if (!el) return;
    var c = S.c, r = S.raw;
    if (!c || !r || r.pick || r.find) { el.innerHTML = ''; return; }
    el.innerHTML = '<button type="button" class="ss-btn go" data-rslist' + (r.listed ? ' disabled' : '') + '>' + (r.listed ? '✓ Listed' + (r.copy ? ' · copy ' + r.copy : '') : '+ List') + '</button>' +
      '<button type="button" class="ss-btn" data-rsadd' + (r.added ? ' disabled' : '') + '>' + (r.added ? '✓ Added' : '+ Collection') + '</button>' +
      '<button type="button" class="ss-btn rs-ic" data-qalert="' + esc(J().cid(c)) + '" title="Alert me when one is listed" aria-label="Alert me">🔔</button>' +
      '<a class="ss-btn rs-ic" href="/sell/" target="_blank" rel="noopener" data-jt="sell-click" data-jt-placement="raw-scan" title="Sell to Jonin">Sell</a>';
  }
  function closest(rows) { return closestFor(rows, S.raw, S.pr.est); }
  function closestFor(rows, r, estRows) {
    var ci = CONDS.map(function (x) { return x[0]; }), k = ci.indexOf(r.cond);
    var same = function (x) { return x.printing === r.p && ek(x.edition) === ek(r.e); };
    var exact = rows.find(function (x) { return same(x) && x.condition === r.cond && x.estimate != null; });
    if (exact) return { row: exact, label: '' };
    var near = rows.filter(function (x) { return same(x) && x.estimate != null && ci.indexOf(x.condition) > -1; })
      .sort(function (a, b) { var da = ci.indexOf(a.condition) - k, db = ci.indexOf(b.condition) - k; return Math.abs(da) - Math.abs(db) || da - db; })[0];
    if (near) return { row: near, label: 'No ' + r.cond + ' sales of this version yet. Showing ' + near.condition + ' copies of the same version.' };
    var other = rows.filter(function (x) { return !same(x) && x.condition === r.cond && x.estimate != null; })
      .sort(function (a, b) { return (b.printing === r.p ? 1 : 0) - (a.printing === r.p ? 1 : 0) || (ek(b.edition) === ek(r.e) ? 1 : 0) - (ek(a.edition) === ek(r.e) ? 1 : 0) || b.sales_count - a.sales_count; })[0];
    if (other) return { row: other, label: 'No sales of this version yet. Showing ' + r.cond + ' copies of ' + (other.printing || 'Normal') + (other.edition ? ', ' + other.edition : '') + '.' };
    var all = (estRows || []).find(function (x) { return same(x) && (x.grader || 'Raw') === 'Raw' && x.estimate != null; });
    if (all) return { row: all, label: 'No sales of this version in any one condition yet. Showing raw sales of this version across all conditions.' };
    return null;
  }
  /* ---------- + List and the list bar: the list is the lot ----------
     Each card shows the Jonin raw estimate for its version + condition when there is one; anyone can type their own
     value over it (mv), and cards with no estimate get an eBay sold-listings search + a value box. The % slider sets
     the offer on the whole lot (remembered on this device). Quick add by name or number sits above, always there. */
  var PKEY = 'jss-pct', PDEF = 50;
  function pctGet() { var v = NaN; try { v = parseInt(localStorage.getItem(PKEY), 10); } catch (_) {} return isNaN(v) ? PDEF : Math.max(0, Math.min(100, v)); }
  function pctSet(v) { try { localStorage.setItem(PKEY, String(v)); } catch (_) {} }
  function valOf(x) { return x.mv != null && x.mv !== '' && !isNaN(+x.mv) ? +x.mv : x.est != null && !isNaN(+x.est) ? +x.est : null; }
  function lotSums(a) {
    var tot = 0, un = 0; a.forEach(function (x) { var v = valOf(x), q = qOf(x); if (v != null) tot += v * q; else un += q; });
    var pct = pctGet(); return { tot: tot, un: un, pct: pct, offer: tot * pct / 100 };
  }
  var qOf = function (x) { return Math.max(1, +x.q || 1); };
  var listCount = function (a) { return a.reduce(function (t, x) { return t + qOf(x); }, 0); };
  // One copy onto the list: raises the quantity of a row with the same card + foil + edition + condition (no typed value),
  // else a new row. Returns the row's key (at).
  function listPut(c, p, e, cond, est) {
    var a = listGet(), id = J().cid(c);
    var x = a.find(function (y) { return y.id === id && y.p === p && (y.e || '') === (e || '') && y.cond === cond && (y.mv == null || y.mv === ''); });
    if (x) { x.q = qOf(x) + 1; listSet(a); return x.at; }
    var at = Date.now(); while (a.some(function (y) { return y.at === at; })) at++;
    a.push({ id: id, name: c.name, n: c.n, th: c.th || c.img || '', p: p, e: e, cond: cond, q: 1, est: est, wait: est == null, at: at });
    listSet(a); if (est == null) priceItem(at); return at;
  }
  // One copy off the row it was put on (the row goes when it reaches 0).
  function listTake(at) {
    var a = listGet(), i = a.findIndex(function (y) { return y.at === at; }); if (i < 0) return;
    if (qOf(a[i]) > 1) a[i].q = qOf(a[i]) - 1; else a.splice(i, 1);
    listSet(a);
  }
  function listAdd() {
    var c = S.c, r = S.raw;
    r.lat = listPut(c, r.p, r.e, r.cond, curEst());
    r.listed = true; r.keep = false; track('raw-list-add', { n: listCount(listGet()) }); paintCard(); paintList(); stat();   // stays locked: Scan next (or Auto-next) goes on
  }
  // A listed copy's foil / edition / condition changed: move that copy to the matching row.
  function listMove() {
    var r = S.raw; if (!r || !r.listed || r.lat == null) return;
    listTake(r.lat); r.lat = listPut(S.c, r.p, r.e, r.cond, null); paintList();
  }
  // The same card held up again after the outline was empty: another copy (David, Dec 19).
  function newCopy(res) {
    var prev = S.raw, c = S.c;
    if (prev && !prev.listed && c) listPut(c, prev.p, prev.e, prev.cond, curEst());   // the copy before it was scanned too
    RW.copyN = (RW.copyN || 1) + 1;
    showCard(res.card_id, res.candidates, res.read);   // foil / edition / condition back to the scanner's guess
    var r = S.raw; r.copy = RW.copyN; r.lat = listPut(S.c, r.p, r.e, r.cond, null); r.listed = true; r.auto = true;
    try { if (navigator.vibrate) navigator.vibrate([40, 60, 40]); } catch (_) {}
    track('raw-copy', { n: RW.copyN }); paintCard(); paintList();
    stat('Same card again · copy ' + RW.copyN + ' added to the list');
    var bd = ov.querySelector('.ss-body'); if (bd) bd.scrollTop = 0;
  }
  // Prices for list rows (estimates only), cached per card for this visit.
  var EST = {};
  function priceItem(at) {
    var a = listGet(), x = a.find(function (y) { return y.at === at; }); if (!x) return;
    var go = EST[x.id] || (EST[x.id] = J().rawEst ? J().rawEst(x.id) : J().rawPrices(x.id));
    go.then(function (pr) {
      var a2 = listGet(), y = a2.find(function (z) { return z.at === at; }); if (!y) return;
      var hit = pr && pr.cond ? closestFor(pr.cond, y, pr.est) : null;
      y.est = hit ? +hit.row.estimate : null; y.wait = false; listSet(a2); paintList();
    }, function () { delete EST[x.id]; var a2 = listGet(), y = a2.find(function (z) { return z.at === at; }); if (y) { y.wait = false; listSet(a2); paintList(); } });
  }
  function quickAdd(id, b) {
    var c = J().card(id); if (!c) return;
    var vs = c.v && c.v.length ? c.v : ['Normal'], eds = (c.ed || []).filter(Boolean);
    var p = vs.indexOf('Normal') > -1 ? 'Normal' : vs[0], e = eds.length < 2 ? (eds[0] || '') : (eds.indexOf('Unlimited') > -1 ? 'Unlimited' : eds[0]);
    var a = listGet(), at = Date.now(); while (a.some(function (y) { return y.at === at; })) at++;
    a.push({ id: id, name: c.name, n: c.n, th: c.th || c.img || '', p: p, e: e, cond: 'NM', est: null, wait: true, at: at });
    listSet(a); track('raw-list-quickadd', { n: a.length });
    if (b) { b.textContent = '✓ Added'; setTimeout(function () { if (b.isConnected) b.textContent = '+ Add'; }, 1200); }
    paintList(); priceItem(at);
  }
  function qaList(q) {
    var el = ov && ov.querySelector('#rs-qal'); if (!el) return;
    var list = searchCards(q, 8);
    el.innerHTML = list.map(function (c) {
      return '<div class="rs-qr"><img src="' + esc(c.th || c.img || '') + '" alt="" loading="lazy"><span><b>' + esc(c.name) + '</b><small>' + esc(setName(c) + ' · ' + c.n) + '</small></span>' +
        '<button type="button" class="ss-btn" data-rsqadd="' + esc(J().cid(c)) + '">+ Add</button></div>';
    }).join('') || (String(q).trim().length >= 2 ? '<p class="ss-help">No cards match that.</p>' : '');
  }
  function sel(i, f, opts, on, lab) {
    if (opts.length < 2) return '';
    return '<select class="rs-sel" data-rslsel="' + i + '" data-f="' + f + '" aria-label="' + lab + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === on ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
  }
  function ebaySold(x) {
    var q = 'Naruto ' + x.name + ' ' + x.n + (x.e === '1st Edition' ? ' 1st' : '');
    return J().ebay('https://www.ebay.com/sch/i.html?_nkw=' + encodeURIComponent(q) + '&LH_Sold=1&LH_Complete=1', x.id, 'raw-lot');
  }
  function rowHtml(x, i) {
    var c = J().card(x.id) || {}, vs = c.v && c.v.length ? c.v : [x.p || 'Normal'], eds = (c.ed || []).filter(Boolean);
    var own = x.mv != null && x.mv !== '', has = x.est != null;
    var note = own ? 'Your value' : x.wait ? 'Pricing…' : has ? 'Jonin est.' : '<span class="ss-bad">No price</span>';
    return '<div class="rs-li"><img src="' + esc(x.th) + '" alt=""><span class="rs-lm"><b>' + esc(x.name) + (qOf(x) > 1 ? ' <span class="rs-lq">×' + qOf(x) + '</span>' : '') + '</b><small>' + esc(x.n) + '</small></span>' +
      '<span class="rs-lv"><label class="rs-in"><i>$</i><input inputmode="decimal" data-rslv="' + i + '" value="' + (own ? esc(x.mv) : '') + '" placeholder="' + (has ? esc((+x.est).toFixed(2)) : '0.00') + '" aria-label="Market value"></label>' +
      '<small>' + note + '</small><a class="rs-eb" href="' + esc(ebaySold(x)) + '" target="_blank" rel="sponsored noopener" data-jt="raw-lot-ebay">eBay sold ↗</a></span>' +
      '<button type="button" class="rs-x" data-rslrm="' + i + '" aria-label="' + (qOf(x) > 1 ? 'Remove one copy of ' : 'Remove ') + esc(x.name) + '">' + (qOf(x) > 1 ? '−' : '×') + '</button>' +
      '<span class="rs-lsel">' + sel(i, 'p', vs.map(function (p) { return [p, p.replace(/ foil$/, '')]; }), x.p, 'Foil') +
      sel(i, 'e', eds.map(function (e) { return [e, e === '1st Edition' ? '1st' : e]; }), x.e, 'Edition') +
      sel(i, 'cond', CONDS.map(function (y) { return [y[0], y[0]]; }), x.cond, 'Condition') + '</span></div>';
  }
  function sumsHtml(a) {
    var m = lotSums(a);
    return '<div class="rs-sum" id="rs-sum"><div class="rs-sr"><span>Market value · ' + listCount(a) + ' card' + (listCount(a) === 1 ? '' : 's') + '</span><b>' + money(m.tot) + '</b></div>' +
      (m.un ? '<div class="rs-sr ss-bad"><span>' + m.un + ' card' + (m.un === 1 ? '' : 's') + ' without a value</span><span>not counted</span></div>' : '') +
      '<div class="rs-sr"><span>Offer at</span><b id="rs-pctv">' + m.pct + '%</b></div>' +
      '<input type="range" class="rs-pct" min="0" max="100" step="1" value="' + m.pct + '" data-rslpct aria-label="Offer percent">' +
      '<div class="rs-sr rs-off"><span>Offer</span><b>' + money(m.offer) + '</b></div></div>';
  }
  function headHtml(a) {
    var m = lotSums(a);
    return '<b>List · ' + listCount(a) + ' card' + (listCount(a) === 1 ? '' : 's') + '</b><span>' + money(m.tot) + (m.un ? ' + ' + m.un + ' no value' : '') + ' · offer ' + money(m.offer) + ' ' + (RW.listOpen ? '▴' : '▾') + '</span>';
  }
  // Totals only (typing a value or moving the slider), so the box being typed in keeps focus.
  function paintSums() {
    var a = listGet(), s = ov && ov.querySelector('#rs-sum'), h = ov && ov.querySelector('[data-rslopen]');
    if (h) h.innerHTML = headHtml(a);
    if (s) { var t = document.createElement('div'); t.innerHTML = sumsHtml(a); var n = t.firstChild, old = s.querySelector('[data-rslpct]');
      // keep the slider element itself while it is being dragged
      var nr = n.querySelector('[data-rslpct]'); if (old && nr) nr.replaceWith(old); s.replaceWith(n); }
    var notes = ov && ov.querySelectorAll('[data-rslv]'); if (notes) notes.forEach(function (inp) {
      var x = a[+inp.dataset.rslv], sm = inp.closest('.rs-lv').querySelector('small'); if (!x || !sm) return;
      sm.innerHTML = x.mv != null && x.mv !== '' ? 'Your value' : x.wait ? 'Pricing…' : x.est != null ? 'Jonin est.' : '<span class="ss-bad">No price</span>';
    });
  }
  function paintList() {
    var el = ov && ov.querySelector('#rs-list'); if (!el) return;
    if (!el.querySelector('#rs-qa')) el.innerHTML = '<div class="rs-qa" id="rs-qa"><input class="rs-q" data-rsqa placeholder="Add a card by name or number" aria-label="Add a card by name or number" autocomplete="off"><div id="rs-qal"></div></div><div id="rs-lb"></div>';
    var lb = el.querySelector('#rs-lb'), a = listGet(); if (!a.length) { lb.innerHTML = ''; return; }
    var h = '<div class="rs-lbar"><button type="button" class="rs-lhead" data-rslopen aria-expanded="' + RW.listOpen + '">' + headHtml(a) + '</button>';
    if (RW.listOpen) {
      var rows = a.map(function (x, i) { return [x, i]; }).reverse();
      h += '<div class="rs-litems">' + rows.map(function (r) { return rowHtml(r[0], r[1]); }).join('') + '</div>' + sumsHtml(a) +
        '<div class="rs-lacts"><button type="button" class="ss-btn" data-rslall>Add all to collection</button><button type="button" class="ss-btn" data-rslcsv>Export CSV</button><button type="button" class="ss-btn" data-rslclear>Clear list</button></div>';
    }
    lb.innerHTML = h + '</div>';
  }
  /* Export CSV: the lot as a spreadsheet file. Same card + foil + edition + condition + value = one row with a quantity.
     Jonin estimate = the estimate shown on the list; Your value = what was typed over it; Value each = what the lot uses.
     Ends with the market total, the offer % and the offer. The list itself is left as it is. */
  function listCsv() {
    var a = listGet(); if (!a.length) return;
    var D = J().data() || {}, rows = [], by = {};
    a.forEach(function (x) {
      var own = x.mv != null && x.mv !== '' ? +x.mv : null, k = [x.id, x.p, x.e, x.cond, own, x.est].join('|'), r = by[k];
      if (r) { r.q += qOf(x); return; }
      var c = J().card(x.id), s = c ? (D.byId && D.byId[c.s] || {}).name || c.s : '';
      r = by[k] = { name: x.name, n: x.n, set: s, p: x.p || '', e: x.e || '', cond: x.cond || '', q: qOf(x), est: x.est, own: own, v: valOf(x), id: x.id };
      rows.push(r);
    });
    var cell = function (v) { v = v == null ? '' : String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var num = function (v) { return v == null || v === '' || isNaN(+v) ? '' : (+v).toFixed(2); };
    var link = function (id) { return location.origin + '/card/' + encodeURIComponent(String(id).toLowerCase().replace(':', '-')) + '/'; };
    var m = lotSums(a), pc = m.pct + '%';
    var out = [['Card', 'Number', 'Set', 'Foil', 'Edition', 'Condition', 'Qty', 'Jonin estimate', 'Your value', 'Value each', 'Line total', 'Offer each @ ' + pc, 'Offer total @ ' + pc, 'Link']], n = 0;
    rows.forEach(function (r) {
      n += r.q;
      var has = r.v != null;
      out.push([r.name, r.n, r.set, r.p, r.e, r.cond, r.q, num(r.est), num(r.own), num(r.v), has ? num(r.v * r.q) : '',
        has ? num(r.v * m.pct / 100) : '', has ? num(r.v * r.q * m.pct / 100) : '', link(r.id)]);
    });
    out.push([]);
    out.push(['Market value', '', '', '', '', '', n, '', '', '', num(m.tot), '', '', m.un ? m.un + ' without a value (not counted)' : '']);
    out.push(['Offer %', '', '', '', '', '', '', '', '', '', '', pc]);
    out.push(['Offer', '', '', '', '', '', '', '', '', '', '', '', num(m.offer)]);
    var csv = '\ufeff' + out.map(function (r) { return r.map(cell).join(','); }).join('\r\n') + '\r\n';
    var d = new Date(), day = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    var url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), el = document.createElement('a');
    el.href = url; el.download = 'jonin-scan-list-' + day + '.csv'; document.body.appendChild(el); el.click(); el.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    track('raw-list-csv', { n: n, rows: rows.length, pct: m.pct });
  }
  function rawAdd(b) {
    var r = S.raw; if (!S.c || r.added) return;
    b.disabled = true; b.textContent = 'Adding…';
    J().add([{ c: S.c, p: r.p, e: r.e, q: 1, cond: r.cond }]).then(function (x) {
      if (!x || !x.ok) { b.disabled = false; b.textContent = 'Couldn’t add. Try again'; return; }
      r.added = true; r.keep = false; track('raw-scan-add'); paintCard(); stat();
    }, function () { b.disabled = false; b.textContent = 'Couldn’t add. Try again'; });
  }
  function listAll(b) {
    var a = listGet(), items = a.map(function (x) { var c = J().card(x.id); return c ? { c: c, p: x.p, e: x.e, q: qOf(x), cond: x.cond } : null; }).filter(Boolean);
    if (!items.length) return;
    b.disabled = true; b.textContent = 'Adding ' + items.length + '…';
    J().add(items).then(function (x) {
      b.textContent = x && x.ok ? '✓ Added ' + items.length + ' to your collection' : 'Couldn’t add. Try again'; if (!(x && x.ok)) b.disabled = false;
      track('raw-list-collect', { n: items.length });
    }, function () { b.disabled = false; b.textContent = 'Couldn’t add. Try again'; });
  }
  function rawClick(b) {
    var r = S.raw, c = S.c;
    if (b.matches('[data-rsfind]')) { findHtml(); return true; }
    if (b.matches('[data-rsalt]')) { track('raw-snap-pick', { from: r && r.pick ? 'list' : r && r.find ? 'search' : 'wrong-card' }); var al = r && r.pick ? r.pick.candidates : r && r.alts ? r.alts.concat(c ? [J().cid(c)] : []) : []; showCard(b.dataset.rsalt, al, r && r.pick ? r.pick.read : null); RW.lock = { id: b.dataset.rsalt, manual: true }; RW.cleared = false; RW.emptyAt = 0; RW.copyN = 1; if (!RW.frozen) freeze(); if (S.raw) { S.raw.keep = true; stat(); } return true; }
    if (b.matches('[data-rsallopts]')) { r.pick.all = true; pickHtml(r.pick); return true; }
    if (b.matches('[data-rslopen]')) { RW.listOpen = !RW.listOpen; paintList(); return true; }
    if (b.matches('[data-rslrm]')) { var a = listGet(), x = a[+b.dataset.rslrm]; if (x) { if (qOf(x) > 1) x.q = qOf(x) - 1; else a.splice(+b.dataset.rslrm, 1); listSet(a); } paintList(); return true; }
    if (b.matches('[data-rslclear]')) { if (b.dataset.sure) { listSet([]); RW.listOpen = false; paintList(); } else { b.dataset.sure = 1; b.textContent = 'Tap again to clear'; } return true; }
    if (b.matches('[data-rslall]')) { listAll(b); return true; }
    if (b.matches('[data-rslcsv]')) { listCsv(); return true; }
    if (b.matches('[data-rsqadd]')) { quickAdd(b.dataset.rsqadd, b); return true; }
    if (!r || !c) return false;
    if (b.matches('[data-rswrong]')) { r.wrong = !r.wrong; r.keep = true; paintCard(); stat(); return true; }
    if (b.matches('[data-rsmore]')) { r.more = !r.more; track('raw-more', { open: r.more }); r.keep = true; paintCard(); stat(); return true; }
    // A listed copy (+ List, or a copy added by itself) moves to the matching list row and scanning goes on;
    // an unlisted card is kept on screen (Auto-next waits) until + List / + Collection / Scan next.
    var picked = function () { r.added = false; if (r.listed) listMove(); else r.keep = true; paintCard(); stat(); return true; };
    if (b.matches('[data-rsp]')) { r.p = (c.v && c.v.length ? c.v : ['Normal'])[+b.dataset.rsp]; return picked(); }
    if (b.matches('[data-rse]')) { r.e = (c.ed || []).filter(Boolean)[+b.dataset.rse]; return picked(); }
    if (b.matches('[data-rsc]')) { r.cond = CONDS[+b.dataset.rsc][0]; return picked(); }
    if (b.matches('[data-rslist]')) { listAdd(); return true; }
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
  window.JoninSlabScan = { open: open, close: close, certFrom: certFrom, _search: searchCards };
})();
