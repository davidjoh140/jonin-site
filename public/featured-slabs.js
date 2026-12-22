/* Slabs for sale (David, Dec 5 2026; db/094; from members' collections since db/102, Dec 6 2026).
   Members list slabs from their collection; David approves each one in Jonin Hub. Sellers David verified get a check.
   /slabs/ has a Sold tab (featured_slabs_sold: sales David marked as going through Jonin).
   A few big slabs from vendors David trusts, added by hand in /admin/ → Featured slabs. Buyers contact the vendor
   directly (Instagram, Whatnot or their site; db/095); Jonin isn't part of the sale and only counts clicks (site_events kind 'featured-slab-click',
   term = slab id) so David can show vendors it works.

   Fills whichever of these is on the page:
     #fslabs            homepage: turns on the "For sale" ticker under the header (+ preview popup)
     #fslabs-all        /slabs/ page: every live slab
     [data-fslab-card]  card page box: live slabs of that card (data-fslab-card="<set>:<number>")
     #fshop             /shop/<slug>/ page: one seller's shop (David, Dec 17 2026)
   Filters (David, Dec 17 2026): /slabs/ and shop pages filter by character, set, rarity, grader, grade, foil type,
   edition, seller and price, with a sort. Filters live in the address (?ch=…&set=…) so a filtered view can be shared.
   Seller shops: every seller's name links to jonin.cards/shop/<slug>/, a page with only their slabs, their sales
   through Jonin, a contact button and a copy-link button, for sellers to put in their Instagram bio.
   Each stays hidden when there's nothing to show. PLACEHOLDER wording.
   Want matches (db/100, David Dec 6 2026): for a signed-in member, slabs of cards on their Wants (or fitting one of
   their eBay alerts) get an "On your want list" badge, and the homepage shows a banner for the newest unseen match
   until they open it or close it. /slabs/?s=<id> opens that slab's preview (used by the DM / email alerts). */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
    var NOTE = 'Listed by Jonin members and checked by Jonin. Jonin isn’t part of the sale: you deal with the seller directly.';
  var TK = 'sb-cfzpayanhvvqtkuqfgof-auth-token', MINE = {};
  function session() { var x = null; try { x = JSON.parse(localStorage.getItem(TK) || 'null'); } catch (_) {} if (x && x.currentSession) x = x.currentSession; return x && x.access_token && x.user && (!x.expires_at || x.expires_at * 1000 > Date.now()) ? x : null; }
  function mrpc(name, body) {
    var x = session(); if (!x) return Promise.resolve(null);
    return fetch(SUPA + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + x.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function want(s) { return !!MINE[String(s.id)]; }
  var WANT_TAG = 'On your want list';
  var car = document.getElementById('fslabs'), all = document.getElementById('fslabs-all'), cardBox = document.querySelector('[data-fslab-card]'), shop = document.getElementById('fshop');
  if (!car && !all && !cardBox && !shop) return;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return n == null || n === '' ? 'Make offer' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
  function handle(h) { return String(h || '').replace(/^@/, '').replace(/[^A-Za-z0-9._]/g, ''); }
  function cardUrl(id) { return '/card/' + encodeURIComponent(String(id).toLowerCase().replace(':', '-')) + '/'; }
  function okImg(u) { return /^https:\/\//.test(u || ''); }
  // PSA's photos come in ready-made sizes (David, Dec 17 2026): /cert/<id>/medium/<file> is 760 px wide (grid),
  // /large/ 1140 px (pop-up); the original (up to 2,600 px) opens on "full size". Other photos are used as they are.
  function sz(u, size) { return String(u || '').replace(/^(https:\/\/d1htnxwo4o0jhw\.cloudfront\.net\/cert\/[^/]+\/)(?!(?:thumbnail|small|medium|large)\/)([^/]+)$/, '$1' + size + '/$2'); }
  // PSA pop (hand-entered per slab for now, db/098). The pop report link goes to PSA's page for the card's set
  // (copy of pipeline/psa_sets.json; update both together).
  var PSA_SETS = {"1":"2006/naruto-ccg-series-1-path-hokage/224462","2":"2006/naruto-ccg-series-2-coils-snake/224780","3":"2006/naruto-ccg-series-3-curse-sand/224465","4":"2007/naruto-ccg-series-4-revenge-rebirth/224467","5":"2007/naruto-ccg-series-5-dream-legacy/224234","6":"2007/naruto-ccg-series-6-eternal-rivalry/224226","7":"2007/naruto-ccg-series-7-quest-power/224852","8":"2008/naruto-ccg-series-8-battle-destiny/224854","9":"2008/naruto-ccg-series-9-chosen/224464","10":"2008/naruto-ccg-series-10-lineage-legends/224460","11":"2008/naruto-ccg-series-11-approaching-wind/224459","12":"2009/naruto-ccg-series-12-new-chronicle/228769","13":"2009/naruto-ccg-series-13-fateful-reunion/224856","14":"2009/naruto-ccg-series-14-emerging-alliance/224858","15":"2009/naruto-ccg-series-15-foretold-prophecy/224463","16":"2010/naruto-ccg-series-16-broken-promise/224859","17":"2010/naruto-ccg-series-17-will-fire/234830","18":"2010/naruto-ccg-series-18-fangs-snake/224781","19":"2010/naruto-ccg-series-19-path-pain/224405","20":"2011/naruto-ccg-series-20-tales-gallant-sage/224328","21":"2011/naruto-ccg-series-21-shattered-truth/224326","22":"2011/naruto-ccg-series-22-weapons-war/224457","23":"2011/naruto-ccg-series-23-invasion/230138","24":"2012/naruto-ccg-series-24-sages-legacy/225147","25":"2012/naruto-ccg-series-25-kage-summit/225149","26":"2012/naruto-ccg-series-26-avengers-wrath/224862","27":"2012/naruto-ccg-series-27-heros-ascension/224622","28":"2013/naruto-ccg-series-28-ultimate-ninja-storm-3/224407","TP1":"2010/naruto-ccg-tournament-pack-1/230139","TP2":"2010/naruto-ccg-tournament-pack-2/232468","TP3":"2011/naruto-ccg-tournament-pack-3/235895","TP4":"2012/naruto-ccg-tournament-pack-4/230143","T2":"2010/naruto-ccg-untouchable-tins/230974","T3":"2011/naruto-ccg-ultimate-battle-tins/224461","T4":"2011/naruto-ccg-rebirth-tins/224867"};
  function popUrl(s) { var k = PSA_SETS[String(s.set_id || String(s.card_id).split(':')[0])]; return 'https://www.psacard.com/pop/tcg-cards' + (k ? '/' + k : ''); }
  // Vendor name links to their jonin.cards profile when it's public (featured_slabs_live.profile_url, db/097).
  function sv(s) { return s.seller_verified ? ' <span class="fs-sv" title="Verified seller: Jonin checked this seller">✓ Verified seller</span>' : ''; }
  // Special member title (profiles.title via featured_slab_json.vendor_title, db/117), e.g. "Diamond King".
  function vtitle(s) { return s.vendor_title ? '<span class="ptitle sm"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h11l4 5.2L12 20.8 2.5 8.7z M2.5 8.7h19 M9 3.5 7.6 8.7 12 20.8l4.4-12.1L15 3.5"/></svg> ' + esc(s.vendor_title) + '</span>' : ''; }
  // Shop slug (db/126 sends shop_slug; worked out the same way here when it's missing): the seller's Jonin username
  // (David, Dec 17 2026); vendors David added by hand with no account use the name he gave them.
  function cleanSlug(x) { return String(x || '').replace(/^@/, '').replace(/[^A-Za-z0-9._-]/g, '').toLowerCase(); }
  function slugOf(s) { return s.shop_slug || cleanSlug(s.vendor_name); }
  function shopUrl(s) { var g = slugOf(s); return g ? '/shop/' + encodeURIComponent(g) + '/' : ''; }
  function vendorLink(s) { var n = esc(s.vendor_name || 'Seller'), u = shopUrl(s); return (u ? '<a class="fs-pf" href="' + esc(u) + '">' + n + '</a>' : '<b>' + n + '</b>') + vtitle(s); }
  // The slab's own printing and edition: from its collection record (db/126) or read from its note
  // ("1st Edition · Diamond foil"); when the card only comes in one printing or edition, that one.
  function printEd(s) {
    var arr = function (a) { return Array.isArray(a) ? a : []; }, pr = arr(s.printings), ed = arr(s.editions), rest = [], p = s.printing || '', e = s.edition || '';
    String(s.note || '').split(/\s*[·,|]\s*/).forEach(function (t) {
      if (!t) return;
      if (/^(1st|first)\b|^unlimited$/i.test(t)) { if (!e) e = /unlimited/i.test(t) ? 'Unlimited' : '1st Edition'; return; }
      if (/foil|^normal$|^non-?foil$/i.test(t)) {
        if (p) return;
        var hit = pr.filter(function (x) { return x.toLowerCase() === t.toLowerCase(); })[0];
        if (!hit && /^foil$/i.test(t)) { var f = pr.filter(function (x) { return /foil/i.test(x); }); if (f.length === 1) hit = f[0]; }
        p = hit || t; return;
      }
      rest.push(t);
    });
    if (!p && pr.length === 1) p = pr[0];
    if (!e && ed.length === 1) e = ed[0];
    return { p: p, e: e, rest: rest.join(' · ') };
  }
  // Vendor picture (uploaded by David in /admin/, db/099) or their first letter; links to their Instagram / Whatnot /
  // website profile (featured_slabs_live.vendor_link) in a new tab.
  function vLink(s) { return /^https:\/\//.test(s.vendor_link || '') ? s.vendor_link : ''; }
  function avatar(s, cls) {
    var pic = okImg(s.vendor_avatar) ? '<img src="' + esc(s.vendor_avatar) + '" alt="" loading="lazy" decoding="async">' : esc((s.vendor_name || 'S').charAt(0).toUpperCase());
    var l = vLink(s);
    return l ? '<a class="' + cls + '" href="' + esc(l) + '" target="_blank" rel="noopener" aria-label="' + esc((s.vendor_name || 'Seller') + ' on ' + ({ whatnot: 'Whatnot', website: 'their website' }[s.contact_kind] || 'Instagram')) + '">' + pic + '</a>'
      : '<span class="' + cls + '" aria-hidden="true">' + pic + '</span>';
  }
  function handleLink(s, cls, label) {
    if (!label) return ''; var l = vLink(s);
    return l ? '<a class="' + cls + '" href="' + esc(l) + '" target="_blank" rel="noopener">' + esc(label) + '</a>' : '<span class="' + cls + '">' + esc(label) + '</span>';
  }
  var VID = ''; try { VID = localStorage.getItem('jv') || ''; } catch (_) {}
  function click(s, where) {
    try {
      fetch(SUPA + '/rest/v1/site_events', { method: 'POST', keepalive: true,
        headers: { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ kind: 'featured-slab-click', term: String(s.id), card_id: String(s.card_id).slice(0, 24), page: where, visitor: VID }) }).catch(function () {});
    } catch (_) {}
    if (window.jtrack) try { jtrack('featured-slab-click', { slab: s.id, card: s.card_id, page: where }); } catch (_) {}
  }

  function css() {
    if (document.getElementById('fs-css')) return;
    var st = document.createElement('style'); st.id = 'fs-css';
    st.textContent =
      '#v-cards>#fslabs{order:8;width:100%}.fsl{border:1px solid var(--edge,#3A332B);border-radius:16px;background:var(--panel,#1E1A16);padding:14px 16px;margin:14px 0}' +
      '.fsl-h{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 0 10px}.fsl-h h2{margin:0;font:800 20px/1.1 "Baloo 2",sans-serif}.fsl-h a{margin-left:auto;font-weight:700;font-size:14px;color:var(--acc2,#EC7A5C);text-decoration:none}' +
      '.fsl-v{position:relative;overflow:hidden}.fsl-t{display:flex;transition:transform .45s ease}.fsl-t>.fsc{flex:0 0 100%}' +
      '.fsc{display:grid;grid-template-columns:120px minmax(0,1fr);gap:14px;align-items:center}' +
      '.fsc .fs-ph{display:block;width:120px;aspect-ratio:3/5;border-radius:10px;overflow:hidden;background:var(--deep,#110E0C)}.fsc .fs-ph img{width:100%;height:100%;object-fit:contain;display:block}' +
      '.fsc .fs-gb{display:inline-block;font:800 12px Inter,sans-serif;padding:2px 8px;border-radius:6px;background:#C8102E;color:#fff;margin-right:6px;vertical-align:2px}' +
      '.fsc h3{margin:0;font:800 19px/1.2 "Baloo 2",sans-serif}.fsc h3 a{color:var(--ink,#F7F1E3);text-decoration:none}.fsc h3 a:hover{text-decoration:underline}' +
      '.fsc .fs-px{font:800 26px/1.1 "Baloo 2",sans-serif;margin:4px 0 2px;color:var(--ink,#F7F1E3)}.fsc .fs-nt{margin:2px 0;font-size:13.5px;color:var(--mute,#BDB2A2)}' +
      '.fs-sv{display:inline-block;margin-left:4px;padding:1px 7px;border-radius:999px;background:rgba(63,178,127,.14);color:#3FB27F;font:700 11.5px Inter,sans-serif;white-space:nowrap}.fs-sd{display:inline-block;margin-right:4px;padding:1px 8px;border-radius:999px;background:var(--line,#2E2822);color:var(--ink,#F7F1E3);font:800 12px Inter,sans-serif;vertical-align:middle}.fsl-tabs{display:flex;gap:8px;margin:0 0 14px}.fsl-tabs button{min-height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--line,#2E2822);background:transparent;color:var(--ink,#F7F1E3);font:700 14px Inter,sans-serif;cursor:pointer}.fsl-tabs button[aria-pressed=true]{background:var(--acc,#FF7A1A);border-color:var(--acc,#FF7A1A);color:#110E0C}.fsc .fs-vd{display:flex;align-items:center;gap:8px;margin:2px 0 8px;font-size:13.5px;color:var(--mute,#BDB2A2)}.fs-av{flex:none;width:26px;height:26px;display:grid;place-items:center;overflow:hidden;border-radius:50%;background:var(--line,#2E2822);color:var(--ink,#F7F1E3);font:800 12px Inter,sans-serif;text-decoration:none}.fs-av img,.fsd-av img{width:100%;height:100%;object-fit:cover;display:block}.fsc a.fs-hd{color:inherit;text-decoration:underline;text-underline-offset:2px;text-decoration-color:#6B5E79}.fsc .fs-vd b{color:var(--ink,#F7F1E3)}' +
      '.fsc .fs-ig{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px;border-radius:10px;background:var(--acc,#E0603F);color:var(--onacc,#15120F);font:700 14px Inter,sans-serif;text-decoration:none}.fsc .fs-ig:hover{background:var(--acc2,#EC7A5C)}' +
      '.fsl-n{display:flex;align-items:center;gap:8px;margin-top:10px}.fsl-n button{min-width:36px;min-height:36px;border-radius:10px;border:1px solid var(--line,#2E2822);background:none;color:var(--ink,#F7F1E3);font:700 16px Inter,sans-serif;cursor:pointer}' +
      '.fsl-d{display:flex;gap:6px;margin:0 4px}.fsl-d i{width:8px;height:8px;border-radius:50%;background:var(--line,#2E2822)}.fsl-d i.on{background:var(--acc,#E0603F)}' +
      '.fsl-f{margin:10px 0 0;font-size:12px;color:var(--mute,#BDB2A2)}.fsc .fs-vf{margin:0 0 4px;font:700 12px Inter,sans-serif;color:#3FB27F}' +
      '.fsl-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}.fsl-g .fsc{border:1px solid var(--line,#2E2822);border-radius:14px;padding:12px;background:var(--panel,#1E1A16)}' +
      '.ftk{display:flex;align-items:center;gap:10px;height:40px;padding:0 max(12px,2vw);border-bottom:1px solid var(--line2,#25201B);background:var(--deep,#110E0C);overflow:hidden}' +
      '.ftk-l{flex:none;align-self:center;font:800 11px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;padding:4px 8px;border-radius:6px;text-decoration:none;margin-right:14px;white-space:nowrap}.ftk-la{color:var(--mute,#BDB2A2);background:var(--line,#2E2822)}' +
      '.ftk-i.ftk-a b{color:var(--ink,#F7F1E3);font-weight:700}.ftk-i.ftk-a b small{font:600 11px Inter,sans-serif;color:var(--mute,#BDB2A2)}.ftk-i.ftk-a{color:var(--mute,#BDB2A2)}a.ftk-i{text-decoration:none}' +
      '.ftk-v{flex:1;min-width:0;overflow:hidden;-webkit-mask:linear-gradient(90deg,transparent,#000 24px,#000 calc(100% - 24px),transparent);mask:linear-gradient(90deg,transparent,#000 24px,#000 calc(100% - 24px),transparent)}' +
      '.ftk-t{display:flex;width:max-content;animation:ftk var(--ftk-s,20s) linear infinite}.ftk:hover .ftk-t,.ftk:focus-within .ftk-t{animation-play-state:paused}.ftk-c{display:flex}@keyframes ftk{to{transform:translateX(-50%)}}' +
      '.ftk-i{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 18px 0 0;margin:0;border:0;background:none;color:var(--ink,#F7F1E3);font:600 13.5px Inter,sans-serif;white-space:nowrap;cursor:pointer}.ftk-i:hover{color:var(--acc2,#EC7A5C)}.ftk-i img{height:30px;width:18px;object-fit:cover;border-radius:3px}' +
      '.ftk-g{font-weight:800;color:#C8102E;background:#fff;border-radius:4px;padding:0 5px;font-size:12px}.ftk-n{color:var(--mute,#BDB2A2);font-weight:500}.ftk-i b{font:800 15px "Baloo 2",Inter,sans-serif;color:var(--acc2,#EC7A5C);margin-left:4px}.ftk-i+.ftk-i:before{content:"";width:4px;height:4px;border-radius:50%;background:var(--line,#4A3F57);margin-right:12px}' +
      '@media(prefers-reduced-motion:reduce){.ftk-t{animation:none}.ftk-v{overflow-x:auto}.ftk-c+.ftk-c{display:none}}' +
      '.fsd{border:1px solid var(--line,#2E2822);padding:0;border-radius:18px;background:var(--panel,#1E1A16);color:var(--ink,#F7F1E3);max-width:min(1000px,96vw);width:100%;max-height:94vh;box-shadow:0 24px 60px rgba(0,0,0,.45)}.fsd::backdrop{background:rgba(10,7,14,.78);backdrop-filter:blur(3px)}' +
      '.fsd-b{position:relative;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}.fsd-ph{display:grid;place-items:center;padding:20px;background:#0E0B12;border-radius:18px 0 0 18px}.fsd-ph a{display:block;cursor:zoom-in}.fsd-ph img{display:block;width:100%;max-height:calc(94vh - 40px);object-fit:contain}' +
      '.fsd-x{position:absolute;right:14px;top:14px;z-index:2;width:40px;height:40px;display:grid;place-items:center;border:1px solid var(--line,#2E2822);border-radius:50%;background:var(--panel,#1E1A16);color:var(--ink,#F7F1E3);cursor:pointer}.fsd-x svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}.fsd-x:hover{background:var(--line,#2E2822)}' +
      '.fsd-i{padding:30px 30px 24px;display:flex;flex-direction:column;min-width:0;overflow-y:auto;max-height:94vh}.fsd-tags{display:flex;flex-wrap:wrap;gap:8px;margin-right:44px}.fsd-t{display:inline-flex;align-items:center;height:28px;padding:0 11px;border-radius:7px;font:700 13.5px/1 Inter,sans-serif}' +
      '.fsd-t-g{background:#fff;color:#B0122A;font-weight:800}.fsd-t-v{background:rgba(63,178,127,.16);color:#5AD49E}.fsd-t-v:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;margin-right:7px}.fsd-t-l{background:rgba(255,193,61,.16);color:#FFC94F}' +
      '.fsd h3{margin:16px 0 4px;font:800 28px/1.15 Inter,sans-serif;letter-spacing:-.015em}.fsd-sub{margin:0;font-size:16px;line-height:1.45;color:#D9D0C8}' +
      '.fsd-buy{margin-top:22px;padding:18px;border-radius:14px;background:rgba(245,124,0,.08);border:1px solid rgba(245,124,0,.35)}.fsd-pr{display:flex;flex-direction:column;font:800 44px/1.05 Inter,sans-serif;letter-spacing:-.02em;font-variant-numeric:tabular-nums}.fsd-pr span{font:600 14px Inter,sans-serif;letter-spacing:0;color:#D9D0C8;margin-bottom:4px}' +
      '.fsd-cta{display:flex;align-items:center;justify-content:center;gap:8px;min-height:56px;margin-top:14px;border-radius:12px;background:var(--acc,#E0603F);color:#15120F;font:800 17px Inter,sans-serif;text-decoration:none;box-shadow:0 6px 18px rgba(245,124,0,.3)}.fsd-cta:hover{background:var(--acc2,#EC7A5C)}.fsd-cta svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round}' +
      '.fsd-via{margin:10px 0 0;font-size:13.5px;line-height:1.45;color:#D9D0C8;text-align:center}' +
      '.fsd-pop{margin-top:16px;border:1px solid var(--line,#2E2822);border-radius:12px;overflow:hidden}.fsd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr))}.fsd-st{padding:14px 16px}.fsd-st+.fsd-st{border-left:1px solid var(--line,#2E2822)}.fsd-st span{display:block;font:600 13.5px Inter,sans-serif;color:#D9D0C8}.fsd-st b{display:block;margin-top:2px;font:800 28px/1.15 Inter,sans-serif;font-variant-numeric:tabular-nums}' +
      '.fsd-lk{display:flex;align-items:center;justify-content:space-between;min-height:46px;padding:0 16px;border-top:1px solid var(--line,#2E2822);font:600 14.5px Inter,sans-serif;color:var(--ink,#F7F1E3);text-decoration:none}.fsd-lk:hover{background:rgba(255,255,255,.04)}.fsd-lk svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;opacity:.75}' +
      '.fsd-sel{display:flex;align-items:center;gap:12px;margin-top:16px}.fsd-lb{display:block;font:600 13px Inter,sans-serif;color:#D9D0C8}.fsd-av{flex:none;width:44px;height:44px;display:grid;place-items:center;overflow:hidden;border-radius:50%;background:var(--line,#2E2822);color:var(--ink,#F7F1E3);font:800 16px Inter,sans-serif;text-decoration:none}a.fsd-av{box-shadow:0 0 0 2px #6B5E79}a.fsd-av:hover,a.fsd-av:focus-visible{box-shadow:0 0 0 2px var(--ink,#F7F1E3)}.fsd-sel a,.fsd-sel b{font:700 16px Inter,sans-serif;color:var(--ink,#F7F1E3)}.fsd-sel a{text-decoration:underline;text-underline-offset:3px;text-decoration-color:#6B5E79}.fsd-sel a.fsd-av{text-decoration:none}.fsd-sel .fsd-h{margin-left:8px;font:400 14px Inter,sans-serif;color:#D9D0C8}' +
      '.fsd-ft{display:flex;flex-wrap:wrap;gap:8px 20px;margin:18px 0 0}.fsd-ft a{font:600 14.5px Inter,sans-serif;color:var(--acc2,#EC7A5C);text-decoration:none}.fsd-ft a:hover{text-decoration:underline}' +
      '@media(max-width:720px){.fsd{max-height:none;height:100%;max-width:100vw;border-radius:0;overflow-y:auto}.fsd-b{grid-template-columns:1fr}.fsd-ph{border-radius:0;padding:14px}.fsd-ph img{max-height:62vh}.fsd-i{padding:20px 18px 0;max-height:none;overflow:visible}.fsd h3{font-size:24px}.fsd-pr{font-size:38px}' +
      '.fsd-buy{position:sticky;bottom:0;z-index:1;margin:18px -18px 0;border-radius:0;border-width:1px 0 0;background:var(--panel,#1E1A16);padding:12px 18px calc(12px + env(safe-area-inset-bottom));display:grid;grid-template-columns:auto 1fr;align-items:center;gap:4px 14px;order:5;box-shadow:0 -8px 20px rgba(0,0,0,.35)}.fsd-buy .fsd-pr{font-size:28px}.fsd-buy .fsd-cta{margin:0;min-height:52px;font-size:16px}.fsd-via{grid-column:1/-1;margin:4px 0 0;font-size:12.5px}.fsd-ft{order:4;margin-bottom:16px}.fsd-x{position:fixed;background:rgba(36,30,45,.9)}}' +
      '.fsd-2{display:grid;grid-template-columns:1fr auto;align-items:center;gap:0 10px;margin-top:16px;padding:12px 16px;border:1px solid var(--line,#2E2822);border-radius:12px;color:var(--ink,#F7F1E3);font:700 16px Inter,sans-serif;text-decoration:none}.fsd-2 small{grid-row:2;font:500 13.5px Inter,sans-serif;color:#D9D0C8}.fsd-2 svg{grid-row:1/3;grid-column:2;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}.fsd-2:hover{background:rgba(255,255,255,.05);border-color:#6B5E79}' +
      '.fsd-inf,.fsd-pop{flex:none}.fsd-inf{margin:16px 0 0;border:1px solid var(--line,#2E2822);border-radius:12px;overflow:hidden;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1px;background:var(--line,#2E2822)}.fsd-inf div{padding:10px 16px;min-width:0;background:var(--panel,#1E1A16)}.fsd-inf div.w{grid-column:1/-1}' +
      '.fsd-inf dt{font:600 13px Inter,sans-serif;color:#D9D0C8}.fsd-inf dd{margin:2px 0 0;font:700 15.5px/1.3 Inter,sans-serif;color:var(--ink,#F7F1E3);overflow-wrap:anywhere}.fsd-inf dd a{color:inherit;text-decoration:underline;text-underline-offset:3px;text-decoration-color:#6B5E79}.fsd-inf dd small{font:500 13px Inter,sans-serif;color:#D9D0C8}' +
      '.fsl-g .fs-ph[data-fsprev]{cursor:zoom-in}@media(max-width:720px){.fsd-2{order:4;margin-bottom:12px}}' +
      'a.fs-pl{font-weight:600;color:var(--acc2,#EC7A5C);text-decoration:none}a.fs-pl:hover{text-decoration:underline}.fs-pp b{color:var(--ink,#F7F1E3);font-variant-numeric:tabular-nums}.fs-pp .fsd-t{height:20px;font-size:11px;vertical-align:1px}' +
      '.fs-wt{display:inline-flex;align-items:center;gap:5px;margin:0 0 4px;padding:2px 8px;border-radius:6px;background:rgba(255,193,61,.16);color:#FFC94F;font:800 12px Inter,sans-serif}.fs-wt:before{content:"★"}' +
      '.fsc.fs-w{box-shadow:inset 0 0 0 2px rgba(255,193,61,.55)}.fsd-t-w{background:rgba(255,193,61,.16);color:#FFC94F}.fsd-t-w:before{content:"★";margin-right:6px}' +
      '.ftk-w{color:#FFC94F;font-weight:800}' +
      '.fwb{display:flex;align-items:center;gap:12px;padding:10px max(12px,2vw);background:linear-gradient(90deg,rgba(255,193,61,.18),rgba(245,124,0,.10));border-bottom:1px solid rgba(255,193,61,.45);color:var(--ink,#F7F1E3);font:600 14.5px Inter,sans-serif}' +
      '.fwb img{flex:none;height:44px;width:27px;object-fit:cover;border-radius:4px}.fwb-t{flex:1;min-width:0}.fwb-t b{display:block;font:800 12px Inter,sans-serif;letter-spacing:.05em;text-transform:uppercase;color:#FFC94F}.fwb-t span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.fwb-v{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:10px;background:var(--acc,#E0603F);color:#15120F;font:800 14px Inter,sans-serif;cursor:pointer}.fwb-v:hover{background:var(--acc2,#EC7A5C)}' +
      '.fwb-x{flex:none;width:34px;height:34px;border:0;border-radius:50%;background:none;color:var(--ink,#F7F1E3);font:700 18px Inter,sans-serif;cursor:pointer}.fwb-x:hover{background:rgba(255,255,255,.08)}' +
      '@media(prefers-reduced-motion:reduce){.fsl-t{transition:none}}@media(max-width:420px){.fsc{grid-template-columns:96px minmax(0,1fr)}.fsc .fs-ph{width:96px}}' +
      // Bigger photos on /slabs/ and shop pages (David, Dec 17 2026): photo on top, details under it.
      // PLACEHOLDER sizes: cards at least 340 px wide (3 a row on a laptop, 1 on a phone), photo up to 380 px wide.
      '.fs-phw{position:relative;min-width:0}.fs-bk{position:absolute;right:4px;bottom:4px;min-height:24px;padding:0 8px;border:1px solid rgba(255,255,255,.25);border-radius:999px;background:rgba(17,14,12,.82);color:#F7F1E3;font:700 11px Inter,sans-serif;cursor:pointer;-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}' +
      '.fs-bk:hover{background:rgba(17,14,12,.95)}.fs-bk[aria-pressed="true"]{background:#F7F1E3;color:#15120F}.fsl-big .fs-bk{right:10px;bottom:10px;min-height:34px;padding:0 14px;font-size:13px}' +
      '.fsl-g.fsl-big{grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:16px}.fsl-big .fsc{grid-template-columns:minmax(0,1fr);align-items:start;gap:12px;padding:14px}' +
      '.fsl-big .fs-phw{width:100%;max-width:380px;margin:0 auto}.fsl-big .fs-ph{width:100%;border-radius:12px}.fsl-big .fs-ph img{transition:opacity .15s}' +
      '@media(max-width:420px){.fsl-big .fsc{grid-template-columns:minmax(0,1fr)}.fsl-big .fs-ph{width:100%}}' +
      // Pop-up with a back photo: front and back side by side (swipe between them on a phone).
      '.fsd.fsd-2up{max-width:min(1240px,96vw)}.fsd-2up .fsd-b{grid-template-columns:minmax(0,1.55fr) minmax(0,1fr)}' +
      '.fsd-pair{display:grid;grid-template-columns:1fr 1fr;gap:14px;width:100%;align-items:start}.fsd-pair figure{margin:0;min-width:0;text-align:center}.fsd-pair figcaption{margin-top:8px;font:700 12px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#BDB2A2}' +
      '.fsd-pair img{max-height:80vh;width:100%;object-fit:contain}' +
      '@media(max-width:720px){.fsd-2up .fsd-b{grid-template-columns:1fr}.fsd-pair{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;gap:10px;padding-bottom:4px;scrollbar-width:none}.fsd-pair::-webkit-scrollbar{display:none}.fsd-pair figure{flex:0 0 86%;scroll-snap-align:center}.fsd-pair img{max-height:62vh}}' +
      '.fsl-err button{margin-left:8px;min-height:34px;padding:0 12px;border-radius:999px;border:1px solid var(--line,#2E2822);background:none;color:var(--ink,#F7F1E3);font:700 13px Inter,sans-serif;cursor:pointer}';
    document.head.appendChild(st);
  }

  function slide(s, where, showCard, pv) {
    var h = handle(s.vendor_ig), name = esc(s.name || s.card_id), num = esc(s.number || '');
    // db/095: each vendor has one contact (Instagram DM, Whatnot or their website); older rows fall back to Instagram.
    var cu = /^https:\/\//.test(s.contact_url || '') ? s.contact_url : (h ? 'https://ig.me/m/' + h : '');
    var cl = { instagram: 'Message on Instagram', whatnot: 'Contact on Whatnot', website: 'Contact seller' }[s.contact_kind || 'instagram'] || 'Contact seller';
    var who = s.contact_label || (h ? '@' + h : '');
    var alt = esc((s.grader || '') + ' ' + (s.grade || '') + ' ' + (s.name || ''));
    var img = okImg(s.photo_url) ? '<img src="' + esc(sz(s.photo_url, 'medium')) + '" alt="' + alt + '" loading="lazy" decoding="async">' : '';
    // Back of the slab (db/133): a Back button on the photo flips it; the pop-up shows both.
    var back = okImg(s.photo_url) && okImg(s.back_url);
    return '<article class="fsc' + (want(s) ? ' fs-w' : '') + '">' +
      '<div class="fs-phw"><a class="fs-ph" href="' + cardUrl(s.card_id) + '" tabindex="-1" aria-hidden="true"' + (pv ? ' data-fsprev="' + esc(s.id) + '"' : '') + '>' + img + '</a>' +
      (back ? '<button type="button" class="fs-bk" data-fsflip data-f="' + esc(sz(s.photo_url, 'medium')) + '" data-b="' + esc(sz(s.back_url, 'medium')) + '" aria-pressed="false" aria-label="Show the back of the slab">Back</button>' : '') + '</div>' +
      '<div>' + (want(s) ? '<p class="fs-wt">' + WANT_TAG + '</p>' : '') + (s.verified ? '<p class="fs-vf" title="PSA cert checked against this card">✓ Verified PSA cert</p>' : '') + '<h3><span class="fs-gb">' + esc((s.grader || '') + ' ' + (s.grade || '')) + '</span>' +
        (showCard === false ? name + ' <small>' + num + '</small>' : '<a href="' + cardUrl(s.card_id) + '"' + (pv ? ' data-fsprev="' + esc(s.id) + '"' : '') + '>' + name + ' <small>' + num + '</small></a>') + '</h3>' +
      '<p class="fs-px">' + (s.sold ? '<span class="fs-sd">Sold' + (s.sold_at ? ' ' + esc(new Date(s.sold_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) : '') + '</span> ' + (s.sold_price != null ? esc(money(s.sold_price)) : '') : esc(money(s.price))) + '</p>' +
      (s.note ? '<p class="fs-nt">' + esc(s.note) + '</p>' : '') +
      (s.pop != null ? '<p class="fs-nt fs-pp">Pop <b>' + esc(s.pop) + '</b>' + (s.pop_higher != null ? ' · <b>' + esc(s.pop_higher) + '</b> higher' : '') + (s.pop < 5 ? ' <span class="fsd-t fsd-t-l">Low pop</span>' : '') + ' · <a class="fs-pl" href="' + esc(popUrl(s)) + '" target="_blank" rel="noopener">Pop report</a></p>' : '') +
      '<p class="fs-vd">' + avatar(s, 'fs-av') + '<span>Listed by ' + vendorLink(s) + sv(s) + (who && !s.sold ? ' · ' + handleLink(s, 'fs-hd', who) : '') + '</span></p>' +
      (cu && !s.sold ? '<a class="fs-ig" href="' + esc(cu) + '" target="_blank" rel="noopener" data-fsid="' + esc(s.id) + '" data-fsw="' + where + '" aria-label="' + esc(cl + ' ' + (s.vendor_name || '')) + '">' + esc(cl) + ' ↗</a>' : '') +
      '</div></article>';
  }
  // Back button on a slab photo: swaps the photo between front and back.
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-fsflip]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var on = b.getAttribute('aria-pressed') !== 'true', im = b.parentNode.querySelector('.fs-ph img');
    if (im) im.src = b.getAttribute(on ? 'data-b' : 'data-f');
    b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Front' : 'Back';
    b.setAttribute('aria-label', on ? 'Show the front of the slab' : 'Show the back of the slab');
    if (window.jtrack) try { jtrack('slab-flip', { side: on ? 'back' : 'front' }); } catch (_) {}
  });
  function wire(root, rows) {
    root.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-fsid]'); if (!a) return;
      var s = rows.filter(function (x) { return String(x.id) === a.getAttribute('data-fsid'); })[0];
      if (s) click(s, a.getAttribute('data-fsw'));
    });
  }

  // Homepage strip right under the header: slabs for sale only (David, Dec 6 2026; the "Just sold" segment added
  // earlier that day was taken back out). Every price is marked "Ask". It slowly scrolls (pauses on hover/focus;
  // still, swipeable row with reduced motion). Tapping a slab opens its preview popup.
  function ticker(rows) {
    rows = rows || [];
    if (!rows.length) return;
    css();
    var hd = document.querySelector('header'), bar = document.createElement('div');
    bar.className = 'ftk'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Slabs for sale');
    var gtag = function (g, gr) { return g && g !== 'Raw' ? '<span class="ftk-g">' + esc(g + ' ' + (gr || '')) + '</span> ' : ''; };
    var slabItem = function (s) {
      return '<button type="button" class="ftk-i ftk-a" data-fsprev="' + esc(s.id) + '">' +
        (okImg(s.photo_url) ? '<img src="' + esc(s.photo_url) + '" alt="" loading="lazy" decoding="async">' : '') +
        gtag(s.grader, s.grade) + esc(s.name || s.card_id) + ' <span class="ftk-n">' + esc(s.number || '') + '</span>' +
        '<b><small>Ask</small> ' + esc(money(s.price)) + '</b>' + (want(s) ? ' <span class="ftk-w" title="' + WANT_TAG + '">★ Want</span>' : '') + '</button>';
    };
    var one = '<a class="ftk-l ftk-la" href="/slabs/">For sale</a>' + rows.map(slabItem).join('');
    var n = rows.length, rep = Math.max(1, Math.ceil(6 / n)), all1 = '';
    for (var k = 0; k < rep; k++) all1 += one;
    var dup = all1.replace(/<button /g, '<button tabindex="-1" ').replace(/<a /g, '<a tabindex="-1" ');
    bar.innerHTML = '<div class="ftk-v"><div class="ftk-t" style="--ftk-s:' + (n * rep * 6) + 's">' +
      '<div class="ftk-c">' + all1 + '</div><div class="ftk-c" aria-hidden="true">' + dup + '</div></div></div>';
    if (hd) hd.insertAdjacentElement('afterend', bar); else car.appendChild(bar);
    bar.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-fsprev]'); if (!t) return;
      var s = rows.filter(function (x) { return String(x.id) === t.getAttribute('data-fsprev'); })[0]; if (s) preview(s, rows);
    });
  }
  // Character pages: card id → character page slug, from /char-cards.json (built with the character pages). Loaded
  // the first time a preview opens; until then (or for characters with no page) the link is a filtered card search.
  var CHAR = null, charLoading = false;
  function charSlug(s) {
    if (!CHAR) return '';
    var hits = CHAR[s.card_id] || [], nm = String(s.character || '').toLowerCase();
    var best = hits.filter(function (h) { return nm.indexOf(h.label.toLowerCase()) === 0; })[0] || hits[0];
    return best ? best.slug : '';
  }
  function loadChars(done) {
    if (CHAR || charLoading) return; charLoading = true;
    Promise.all([fetch('/char-cards.json').then(function (r) { return r.json(); }), fetch('/chars.json').then(function (r) { return r.json(); })])
      .then(function (x) {
        var lab = {}; (x[1] || []).forEach(function (c) { lab[c.slug] = c.label || c.slug; });
        CHAR = {}; Object.keys(x[0] || {}).forEach(function (sl) { (x[0][sl] || []).forEach(function (id) { (CHAR[id] = CHAR[id] || []).push({ slug: sl, label: lab[sl] || sl }); }); });
        done();
      }).catch(function () {});
  }
  // Basic card info for the preview (David, Dec 6 2026; db/100). The slab's own printing and edition are read from
  // its note ("1st Edition · Diamond foil"); when the card only comes in one printing or edition, that one is used.
  // Whatever's left of the note shows under the title. Rows with nothing known are left out.
  function cardInfo(s) {
    var pe = printEd(s), p = pe.p, e = pe.e;
    var sid = String(s.set_id || String(s.card_id).split(':')[0]), sn = s.set_name || sid;
    var setSub = [s.set_kind === 'Main' ? 'Series ' + sid : '', s.set_released || ''].filter(Boolean).join(' · ');
    // Every value is a link (David, Dec 6 2026): set → set page, rarity → card search filtered to that rarity,
    // card # → card page, character → their character page (or a search filtered to them when they don't have one),
    // printing → foil types guide, edition → 1st Edition vs Unlimited guide.
    var a = function (href, txt, attr) { return txt ? '<a href="' + esc(href) + '"' + (attr || '') + '>' + esc(txt) + '</a>' : ''; };
    var row = function (l, v, w) { return v ? '<div' + (w ? ' class="w"' : '') + '><dt>' + l + '</dt><dd>' + v + '</dd></div>' : ''; };
    var ch = s.character || '', cs = charSlug(s);
    var rows = [
      row('Set', a('/set/' + encodeURIComponent(sid.toLowerCase()) + '/', sn) + (setSub ? ' <small>' + esc(setSub) + '</small>' : ''), true),
      row('Rarity', s.rarity_code ? a('/#rars=' + encodeURIComponent(s.rarity_code), s.rarity) : esc(s.rarity || '')),
      row('Card #', a(cardUrl(s.card_id), s.number)),
      row('Character', a(cs ? '/character/' + cs + '/' : '/#chars=' + encodeURIComponent(ch), ch, cs ? '' : ' data-fsch="' + esc(s.card_id) + '"')),
      row('Printing', a('/articles/naruto-ccg-foil-types/', p)),
      row('Edition', a('/articles/naruto-ccg-1st-edition-vs-unlimited/', e))
    ].filter(Boolean);
    // Keep the grid even: a lone last cell spans the full width.
    if ((rows.length - 1) % 2) rows[rows.length - 1] = rows[rows.length - 1].replace('<div>', '<div class="w">');
    return { html: '<dl class="fsd-inf">' + rows.join('') + '</dl>', rest: pe.rest };
  }
  function preview(s, rows, where) {
    where = where || 'home';
    var d = document.getElementById('fs-dlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'fs-dlg'; d.className = 'fsd'; document.body.appendChild(d);
      d.addEventListener('click', function (e) { if (e.target === d || (e.target.closest && e.target.closest('[data-fsx]'))) d.close(); });
      // Search links ("/#rars=SR") from the homepage itself only change the #hash, which the homepage doesn't watch,
      // so reload it with the new filters.
      d.addEventListener('click', function (e) {
        var l = e.target.closest && e.target.closest('a[href^="/#"]');
        if (!l || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || location.pathname !== '/') return;
        e.preventDefault(); d.close(); location.hash = l.getAttribute('href').slice(1); location.reload();
      });
      wire(d, rows); }
    var h = handle(s.vendor_ig), cu = /^https:\/\//.test(s.contact_url || '') ? s.contact_url : (h ? 'https://ig.me/m/' + h : '');
    var cl = { instagram: 'Message on Instagram', whatnot: 'Contact on Whatnot', website: 'Contact seller' }[s.contact_kind || 'instagram'] || 'Message to buy';
    var g = esc(((s.grader || '') + ' ' + (s.grade || '')).trim()), psa = (s.grader || 'PSA') === 'PSA', low = s.pop != null && s.pop < 5;
    var ci = cardInfo(s);
    var stat = function (v, l) { return '<div class="fsd-st"><span>' + l + '</span><b>' + v + '</b></div>'; };
    var vn = esc(s.vendor_name || 'Seller'), pf = shopUrl(s);
    var via = { instagram: 'Opens an Instagram DM with the seller', whatnot: 'Opens the seller on Whatnot', website: "Opens the seller's website" }[s.contact_kind || 'instagram'] || 'Contact the seller directly';
    var buy = cu ? '<a class="fsd-cta" href="' + esc(cu) + '" target="_blank" rel="noopener" data-fsid="' + esc(s.id) + '" data-fsw="' + where + '">Message to buy<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></a>' : '';
    // Front, or front and back side by side (db/133). Each opens the original full size in a new tab.
    var alt = g + ' ' + esc(s.name || '') + ' ' + esc(s.number || ''), two = okImg(s.photo_url) && okImg(s.back_url);
    var pic = function (u, a) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener" title="Open full size"><img src="' + esc(sz(u, 'large')) + '" alt="' + a + '"></a>'; };
    var photos = !okImg(s.photo_url) ? '' : two
      ? '<div class="fsd-pair"><figure>' + pic(s.photo_url, alt + ', front') + '<figcaption>Front</figcaption></figure><figure>' + pic(s.back_url, alt + ', back') + '<figcaption>Back</figcaption></figure></div>'
      : pic(s.photo_url, alt);
    d.classList.toggle('fsd-2up', two);
    d.innerHTML = '<div class="fsd-b"><button type="button" class="fsd-x" data-fsx aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '<div class="fsd-ph">' + photos + '</div>' +
      '<div class="fsd-i">' +
        '<div class="fsd-tags"><span class="fsd-t fsd-t-g">' + g + '</span>' + (s.verified ? '<span class="fsd-t fsd-t-v">Cert verified</span>' : '') + (low ? '<span class="fsd-t fsd-t-l">Low pop</span>' : '') + (want(s) ? '<span class="fsd-t fsd-t-w">' + WANT_TAG + '</span>' : '') + '</div>' +
        '<h3>' + esc(s.name || s.card_id) + '</h3>' +
        (ci.rest ? '<p class="fsd-sub">' + esc(ci.rest) + '</p>' : '') +
        '<div class="fsd-buy"><div class="fsd-pr"><span>For sale</span>' + esc(money(s.price)) + '</div>' + buy +
          (cu ? '<p class="fsd-via">' + via + '. Jonin isn’t part of the sale.</p>' : '') + '</div>' +
        ci.html +
        (s.pop != null || psa ? '<div class="fsd-pop"><div class="fsd-grid">' +
          (s.pop != null ? stat(esc(s.pop), 'PSA pop at ' + esc(s.grade || '')) + (s.pop_higher != null ? stat(esc(s.pop_higher), 'Graded higher') : '') : stat('—', 'PSA pop')) +
          '</div>' + (psa ? '<a class="fsd-lk" href="' + esc(popUrl(s)) + '" target="_blank" rel="noopener">See the full PSA population report<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></a>' : '') + '</div>' : '') +
        '<div class="fsd-sel">' + avatar(s, 'fsd-av') + '<div><span class="fsd-lb">Seller</span>' +
          (pf ? '<a href="' + esc(pf) + '">' + vn + '</a>' : '<b>' + vn + '</b>') + vtitle(s) + sv(s) + handleLink(s, 'fsd-h', s.contact_label) + '</div></div>' +
        (pf && where !== 'shop' ? '<a class="fsd-2" href="' + esc(pf) + '">See ' + vn + '’s shop<small>Every slab they have for sale</small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></a>' : '') +
        '<a class="fsd-2" href="' + cardUrl(s.card_id) + '">View card page<small>Card details and sold prices</small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></a>' +
        (where === 'slabs' ? '' : '<p class="fsd-ft"><a href="/slabs/">All ' + rows.length + ' slabs for sale</a></p>') +
      '</div></div>';
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    loadChars(function () {
      var l = d.querySelector('[data-fsch]'); if (!l) return;
      var cs = charSlug(s); if (cs && l.getAttribute('data-fsch') === s.card_id) { l.href = '/character/' + cs + '/'; l.removeAttribute('data-fsch'); }
    });
    if (window.jtrack) try { jtrack('featured-slab-preview', { slab: s.id, card: s.card_id, page: where }); } catch (_) {}
  }

  // Homepage banner: newest live slab on the member's Wants they haven't seen yet. Closes for good on View or ×.
  function banner(rows, matches) {
    var m = (matches || []).filter(function (x) { return x.banner; })[0]; if (!m) return;
    var s = rows.filter(function (x) { return String(x.id) === String(m.slab_id); })[0]; if (!s) return;
    css();
    var b = document.createElement('div'); b.className = 'fwb'; b.setAttribute('role', 'status');
    b.innerHTML = (okImg(s.photo_url) ? '<img src="' + esc(s.photo_url) + '" alt="">' : '') +
      '<div class="fwb-t"><b>A slab you want just went up</b><span>' + esc(((s.grader || '') + ' ' + (s.grade || '')).trim()) + ' ' + esc(s.name || s.card_id) + ' ' + esc(s.number || '') + ' · ' + esc(money(s.price)) + '</span></div>' +
      '<button type="button" class="fwb-v">View</button><button type="button" class="fwb-x" aria-label="Close">×</button>';
    var tk = document.querySelector('.ftk'), hd = document.querySelector('header');
    if (tk) tk.insertAdjacentElement('afterend', b); else if (hd) hd.insertAdjacentElement('afterend', b); else car.appendChild(b);
    var close = function () { b.remove(); mrpc('my_featured_banner_close', { p_slab: s.id }); };
    b.querySelector('.fwb-x').addEventListener('click', close);
    b.querySelector('.fwb-v').addEventListener('click', function () { close(); preview(s, rows, 'want-banner'); });
    if (window.jtrack) try { jtrack('featured-want-banner', { slab: s.id, card: s.card_id }); } catch (_) {}
  }

  // ---- Filters (David, Dec 17 2026) -------------------------------------------------------------------------------
  // Each dropdown only offers values that some listing has, with how many match given the other filters, so a pick
  // never leads to an empty page. PLACEHOLDER: grade is a minimum ("9+"), the top grade is exact.
  var FK = ['ch', 'set', 'rar', 'gr', 'gd', 'foil', 'ed', 'sel'];
  var FL = { ch: 'Character', set: 'Set', rar: 'Rarity', gr: 'Grader', gd: 'Grade', foil: 'Foil type', ed: 'Edition', sel: 'Seller' };
  function gnum(s) { var n = parseFloat(s.grade); return isNaN(n) ? -1 : n; }
  // Character icons (David, Dec 17 2026): the character filter is a row of face icons at the top instead of a
  // dropdown. A slab's character name ("Itachi Uchiha & Kisame Hoshigaki") is matched to the site's characters
  // (/chars.json) by name, so a pair slab shows under both. A name with no character page gets a letter icon.
  var CL = null;
  function charList() {
    if (CL) return Promise.resolve(CL);
    return fetch('/chars.json').then(function (r) { return r.json(); }).then(function (a) {
      CL = (a || []).map(function (c) {
        var lab = String(c.label || c.slug);
        return { slug: c.slug, label: lab, re: new RegExp('(^|[^a-z])' + lab.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z]|$)') };
      });
      return CL;
    }).catch(function () { CL = []; return CL; });
  }
  function chKeys(s) {
    var nm = String(s.character || ''), lo = nm.toLowerCase(); if (!nm) return [];
    var out = (CL || []).filter(function (c) { return c.re.test(lo); }).map(function (c) { return c.slug; });
    return out.length ? out : [nm];
  }
  function chInfo(k) { return (CL || []).filter(function (c) { return c.slug === k; })[0] || null; }
  // Old shared links used the full name (?ch=Sasuke Uchiha): turn that into the character it names.
  function chNorm(v) {
    if (!v || chInfo(v)) return v;
    var ks = chKeys({ character: v }); return ks[0] || v;
  }
  function fval(s, k) {
    if (k === 'ch') return s.character || '';
    if (k === 'set') return String(s.set_id || String(s.card_id).split(':')[0]);
    if (k === 'rar') return s.rarity || '';
    if (k === 'gr') return s.grader || '';
    if (k === 'foil') return printEd(s).p;
    if (k === 'ed') return printEd(s).e;
    if (k === 'sel') return slugOf(s);
    return '';
  }
  function flabel(s, k) {
    if (k === 'set') { var id = fval(s, 'set'); return (s.set_kind === 'Main' ? id + '. ' : '') + (s.set_name || id); }
    if (k === 'sel') return s.vendor_name || slugOf(s);
    return fval(s, k);
  }
  function setOrder(id) { var n = parseInt(id, 10); return isNaN(n) ? 1000 + String(id).charCodeAt(0) * 10 + (parseInt(String(id).replace(/\D/g, ''), 10) || 0) : n; }
  function match(s, F, skip) {
    for (var i = 0; i < FK.length; i++) {
      var k = FK[i]; if (k === skip || !F[k]) continue;
      if (k === 'gd') { if (gnum(s) < parseFloat(F.gd)) return false; continue; }
      if (k === 'ch') { if (chKeys(s).indexOf(F.ch) < 0) return false; continue; }
      if (fval(s, k) !== F[k]) return false;
    }
    var pr = s.price == null || s.price === '' ? null : Number(s.price);
    if (F.min && (pr == null || pr < Number(F.min))) return false;
    if (F.max && (pr == null || pr > Number(F.max))) return false;
    return true;
  }
  function sorted(list, how) {
    var l = list.slice(), pv = function (s) { return s.price == null || s.price === '' ? null : Number(s.price); };
    if (how === 'phi' || how === 'plo') l.sort(function (a, b) { var x = pv(a), y = pv(b); if (x == null) return y == null ? 0 : 1; if (y == null) return -1; return how === 'phi' ? y - x : x - y; });
    else if (how === 'grade') l.sort(function (a, b) { return gnum(b) - gnum(a); });
    return l;
  }
  function readF() {
    var F = { sort: 'new' }, u = new URLSearchParams(location.search);
    FK.concat(['min', 'max', 'sort']).forEach(function (k) { var v = u.get(k); if (v) F[k] = v; });
    return F;
  }
  function writeF(F) {
    var u = new URLSearchParams(location.search);
    FK.concat(['min', 'max', 'sort']).forEach(function (k) { if (F[k] && !(k === 'sort' && F[k] === 'new')) u.set(k, F[k]); else u.delete(k); });
    u.delete('s');
    var q = u.toString();
    try { history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash); } catch (_) {}
  }
  function fcss() {
    if (document.getElementById('fsf-css')) return;
    var st = document.createElement('style'); st.id = 'fsf-css';
    st.textContent =
      '.fsf{margin:0 0 14px;padding:12px;border:1px solid var(--line,#2E2822);border-radius:14px;background:var(--panel,#1E1A16)}' +
      '.fsf-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}' +
      '.fsf label{display:flex;flex-direction:column;gap:4px;min-width:0;font:600 12.5px Inter,sans-serif;color:var(--mute,#BDB2A2)}' +
      '.fsf select,.fsf input{width:100%;min-height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--line,#2E2822);background:var(--deep,#110E0C);color:var(--ink,#F7F1E3);font:600 14px Inter,sans-serif}' +
      '.fsf select.on,.fsf input.on{border-color:var(--acc,#E0603F);box-shadow:0 0 0 1px var(--acc,#E0603F)}' +
      '.fsf-pr{display:flex;gap:6px}.fsf-pr input{min-width:0}.fsf label.fsf-w{grid-column:span 2}' +
      '.fsf-b{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:10px;font:600 13.5px Inter,sans-serif;color:var(--mute,#BDB2A2)}' +
      '.fsf-b b{color:var(--ink,#F7F1E3)}.fsf-x{margin-left:auto;min-height:34px;padding:0 12px;border-radius:999px;border:1px solid var(--line,#2E2822);background:none;color:var(--ink,#F7F1E3);font:700 13px Inter,sans-serif;cursor:pointer}.fsf-x[hidden]{display:none}' +
      '.fsf-t{display:none}@media(max-width:620px){.fsf-t{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:40px;padding:0;border:0;background:none;color:var(--ink,#F7F1E3);font:800 15px Inter,sans-serif;cursor:pointer}.fsf-t:after{content:"▾"}.fsf.cl .fsf-g,.fsf.cl .fsf-b{display:none}.fsf:not(.cl) .fsf-t{margin-bottom:8px}.fsf:not(.cl) .fsf-t:after{content:"▴"}.fsf-g{grid-template-columns:1fr 1fr}}' +
      '.fsci{display:flex;gap:8px;overflow-x:auto;margin:0 0 12px;padding:2px 2px 8px;scrollbar-width:thin;-webkit-overflow-scrolling:touch}' +
      '.fsci button{flex:none;display:flex;flex-direction:column;align-items:center;gap:4px;width:76px;padding:8px 4px 7px;border-radius:14px;border:1px solid var(--line,#2E2822);background:var(--panel,#1E1A16);color:var(--ink,#F7F1E3);font:700 12.5px Inter,sans-serif;cursor:pointer}' +
      '.fsci button:hover{background:rgba(255,255,255,.05)}.fsci button[aria-pressed="true"]{border-color:var(--acc,#E0603F);box-shadow:0 0 0 1px var(--acc,#E0603F);background:rgba(224,96,63,.12)}' +
      '.fsci button:disabled{opacity:.38;cursor:default}' +
      '.fsci i{width:52px;height:52px;display:grid;place-items:center;overflow:hidden;border-radius:50%;background:var(--line,#2E2822);font:800 20px "Baloo 2",sans-serif;font-style:normal;color:var(--ink,#F7F1E3)}.fsci i img{width:100%;height:100%;object-fit:cover}' +
      '.fsci button[aria-pressed="true"] i{box-shadow:0 0 0 2px var(--acc,#E0603F)}' +
      '.fsci span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fsci em{font:600 11.5px Inter,sans-serif;font-style:normal;color:var(--mute,#BDB2A2)}' +
      '@media(max-width:520px){.fsci button{width:66px}.fsci i{width:46px;height:46px}}' +
      '.fsh{display:grid;grid-template-columns:auto minmax(0,1fr);gap:16px;align-items:center;margin:4px 0 18px;padding:18px;border:1px solid var(--line,#2E2822);border-radius:18px;background:var(--panel,#1E1A16)}' +
      '.fsh-av{width:84px;height:84px;display:grid;place-items:center;overflow:hidden;border-radius:50%;background:var(--line,#2E2822);color:var(--ink,#F7F1E3);font:800 32px "Baloo 2",sans-serif}.fsh-av img{width:100%;height:100%;object-fit:cover}' +
      '.fsh h1{margin:0;font:800 30px/1.1 "Baloo 2",sans-serif;overflow-wrap:anywhere}.fsh-m{margin:4px 0 0;font:500 14px Inter,sans-serif;color:var(--mute,#BDB2A2)}.fsh-m a{color:inherit}.fsh-m b{color:var(--ink,#F7F1E3)}' +
      '.fsh-a{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:10px}.fsh-a a,.fsh-a button{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:12px;font:800 15px Inter,sans-serif;text-decoration:none;cursor:pointer}' +
      '.fsh-c{background:var(--acc,#E0603F);color:#15120F;border:0}.fsh-c:hover{background:var(--acc2,#EC7A5C)}.fsh-s{background:none;color:var(--ink,#F7F1E3);border:1px solid var(--line,#2E2822)}.fsh-s:hover{background:rgba(255,255,255,.05)}' +
      '.fsy{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 14px;padding:12px 14px;border-radius:14px;border:1px solid rgba(255,193,61,.45);background:rgba(255,193,61,.08);font:600 14px Inter,sans-serif;color:var(--ink,#F7F1E3)}' +
      '.fsy code{font:700 14px Inter,sans-serif;color:#FFC94F}.fsy button,.fsy a{min-height:34px;padding:0 12px;border-radius:999px;border:1px solid var(--line,#2E2822);background:none;color:var(--ink,#F7F1E3);font:700 13px Inter,sans-serif;text-decoration:none;display:inline-flex;align-items:center;cursor:pointer}.fsy span{flex:1;min-width:200px}' +
      '.fsh2{margin:26px 0 12px;font:800 22px/1.1 "Baloo 2",sans-serif}' +
      '@media(max-width:520px){.fsh{grid-template-columns:auto minmax(0,1fr);padding:14px}.fsh-av{width:64px;height:64px;font-size:24px}.fsh h1{font-size:24px}.fsh-a a,.fsh-a button{flex:1;justify-content:center;padding:0 10px;font-size:14px;white-space:nowrap}}';
    document.head.appendChild(st);
  }
  // A filter bar + slab grid over `rows`, drawn into `box`. opts.noSeller hides the seller filter (shop pages).
  function filtered(box, rows, where, opts) {
    opts = opts || {}; css(); fcss();
    var F = readF(), keys = FK.filter(function (k) { return !(opts.noSeller && k === 'sel'); });
    if (opts.noSeller) delete F.sel;
    if (F.ch) F.ch = chNorm(F.ch);
    var show = rows.length > 1;
    // Characters on these slabs, most slabs first; the icon row only shows when there's more than one.
    var chTot = {}, chOrd = [];
    rows.forEach(function (s) { chKeys(s).forEach(function (k) { if (!chTot[k]) { chTot[k] = 0; chOrd.push(k); } chTot[k]++; }); });
    chOrd.sort(function (a, b) { return chTot[b] - chTot[a] || chLab(a).localeCompare(chLab(b)); });
    var chips = show && chOrd.length > 1, sel = keys.filter(function (k) { return k !== 'ch'; });
    function chLab(k) { var c = chInfo(k); return c ? c.label : k; }
    function chIcon(k) { var c = chInfo(k); return '<i>' + (c ? '<img src="/chars/' + esc(c.slug) + '.webp" alt="" loading="lazy" decoding="async">' : esc(String(k).charAt(0).toUpperCase())) + '</i>'; }
    function chipsHtml() {
      var pool = rows.filter(function (s) { return match(s, F, 'ch'); }), n = {};
      pool.forEach(function (s) { chKeys(s).forEach(function (k) { n[k] = (n[k] || 0) + 1; }); });
      return '<button type="button" data-fch="" aria-pressed="' + !F.ch + '"><i>All</i><span>All</span><em>' + pool.length + '</em></button>' +
        chOrd.map(function (k) {
          var c = n[k] || 0, on = F.ch === k;
          return '<button type="button" data-fch="' + esc(k) + '" aria-pressed="' + on + '"' + (c || on ? '' : ' disabled') + ' title="' + esc(chLab(k)) + '">' + chIcon(k) + '<span>' + esc(chLab(k)) + '</span><em>' + c + '</em></button>';
        }).join('');
    }
    box.innerHTML = (chips ? '<div class="fsci" role="group" aria-label="Filter by character"></div>' : '') + (show ? '<div class="fsf' + (window.innerWidth <= 620 && !keys.some(function (k) { return F[k]; }) ? ' cl' : '') + '"><button type="button" class="fsf-t" aria-expanded="false">Filter and sort</button><div class="fsf-g">' +
      sel.map(function (k) { return '<label><span>' + FL[k] + '</span><select data-fk="' + k + '"></select></label>'; }).join('') +
      '<label class="fsf-w"><span>Price</span><span class="fsf-pr"><input type="number" inputmode="numeric" min="0" placeholder="Min $" data-fk="min" value="' + esc(F.min || '') + '"><input type="number" inputmode="numeric" min="0" placeholder="Max $" data-fk="max" value="' + esc(F.max || '') + '"></span></label>' +
      '<label><span>Sort</span><select data-fk="sort"><option value="new">Newest</option><option value="phi">Price: high to low</option><option value="plo">Price: low to high</option><option value="grade">Grade: high to low</option></select></label>' +
      '</div><div class="fsf-b"><span class="fsf-n"></span><button type="button" class="fsf-x">Clear filters</button></div></div>' : '') +
      '<div class="fsf-l"></div>';
    var list = box.querySelector('.fsf-l');
    function opts1(k) {
      var pool = rows.filter(function (s) { return match(s, F, k); }), seen = {}, out = [];
      if (k === 'gd') {
        rows.forEach(function (s) { var g = gnum(s); if (g >= 0 && !seen[g]) { seen[g] = 1; out.push(g); } });
        out.sort(function (a, b) { return b - a; });
        return '<option value="">Any grade</option>' + out.map(function (g, i) {
          var n = pool.filter(function (s) { return gnum(s) >= g; }).length;
          return '<option value="' + g + '"' + (String(F.gd) === String(g) ? ' selected' : '') + (n ? '' : ' disabled') + '>' + g + (i ? '+' : '') + ' (' + n + ')</option>';
        }).join('');
      }
      rows.forEach(function (s) { var v = fval(s, k); if (v && !seen[v]) { seen[v] = { v: v, l: flabel(s, k), n: 0 }; out.push(seen[v]); } });
      pool.forEach(function (s) { var v = fval(s, k); if (seen[v]) seen[v].n++; });
      if (k === 'set') out.sort(function (a, b) { return setOrder(a.v) - setOrder(b.v); });
      else out.sort(function (a, b) { return a.l.localeCompare(b.l); });
      if (F[k] && !seen[F[k]]) out.unshift({ v: F[k], l: F[k], n: 0 });
      return '<option value="">All</option>' + out.map(function (o) {
        return '<option value="' + esc(o.v) + '"' + (F[k] === o.v ? ' selected' : '') + (o.n || F[k] === o.v ? '' : ' disabled') + '>' + esc(o.l) + ' (' + o.n + ')</option>';
      }).join('');
    }
    function draw() {
      if (show) {
        sel.forEach(function (k) { var el = box.querySelector('select[data-fk="' + k + '"]'); el.innerHTML = opts1(k); el.classList.toggle('on', !!F[k]); });
        if (chips) box.querySelector('.fsci').innerHTML = chipsHtml();
        var so = box.querySelector('select[data-fk="sort"]'); so.value = F.sort || 'new';
        ['min', 'max'].forEach(function (k) { box.querySelector('input[data-fk="' + k + '"]').classList.toggle('on', !!F[k]); });
      }
      var hit = sorted(rows.filter(function (s) { return match(s, F); }), F.sort);
      var any = keys.some(function (k) { return F[k]; }) || F.min || F.max;
      if (show) {
        box.querySelector('.fsf-n').innerHTML = any ? 'Showing <b>' + hit.length + '</b> of ' + rows.length + ' slabs' : '<b>' + rows.length + '</b> slabs for sale';
        box.querySelector('.fsf-x').hidden = !any;
      }
      list.innerHTML = hit.length ? '<div class="fsl-g fsl-big">' + hit.map(function (s) { return slide(s, where, true, true); }).join('') + '</div>'
        : '<p class="mt">No slabs match these filters. <button type="button" class="fsf-x" style="margin:0 0 0 6px">Clear filters</button></p>';
      if (opts.onDraw) opts.onDraw(hit);
    }
    draw();
    var tmr = null;
    box.addEventListener('change', function (e) {
      var k = e.target.getAttribute && e.target.getAttribute('data-fk'); if (!k) return;
      F[k] = e.target.value; writeF(F); draw();
      if (window.jtrack) try { jtrack('slab-filter', { key: k, value: e.target.value, page: where }); } catch (_) {}
    });
    box.addEventListener('input', function (e) {
      var k = e.target.getAttribute && e.target.getAttribute('data-fk'); if (k !== 'min' && k !== 'max') return;
      F[k] = e.target.value.replace(/[^\d.]/g, ''); clearTimeout(tmr); tmr = setTimeout(function () { writeF(F); draw(); }, 250);
    });
    box.addEventListener('click', function (e) {
      var cb = e.target.closest && e.target.closest('[data-fch]');
      if (cb) {
        var v = cb.getAttribute('data-fch'); F.ch = v && F.ch !== v ? v : ''; writeF(F); draw();
        if (window.jtrack) try { jtrack('slab-filter', { key: 'ch', value: F.ch, page: where, via: 'icon' }); } catch (_) {}
        return;
      }
      if (e.target.closest && e.target.closest('.fsf-t')) { var f = box.querySelector('.fsf'); f.classList.toggle('cl'); e.target.setAttribute('aria-expanded', String(!f.classList.contains('cl'))); return; }
      if (e.target.closest && e.target.closest('.fsf-x')) {
        F = { sort: F.sort || 'new' }; writeF(F);
        box.querySelectorAll('input[data-fk]').forEach(function (i) { i.value = ''; });
        draw(); return;
      }
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      var t = e.target.closest && e.target.closest('[data-fsprev]'); if (!t) return;
      var s = rows.filter(function (x) { return String(x.id) === t.getAttribute('data-fsprev'); })[0];
      if (s) { e.preventDefault(); preview(s, rows, where); }
    });
    wire(box, rows);
  }

  // The signed-in member's own shop slug, worked out from their profile the same way as slugOf().
  function myShopSlug() {
    var x = session(); if (!x) return Promise.resolve('');
    return fetch(SUPA + '/rest/v1/profiles?id=eq.' + encodeURIComponent(x.user.id) + '&select=handle', { headers: { apikey: KEY, Authorization: 'Bearer ' + x.access_token } })
      .then(function (r) { return r.ok ? r.json() : []; }).then(function (a) { return a && a[0] ? cleanSlug(a[0].handle) : ''; })
      .catch(function () { return ''; });
  }
  function copyLink(btn, url) {
    var done = function () { var t = btn.textContent; btn.textContent = 'Copied!'; setTimeout(function () { btn.textContent = t; }, 1600); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { window.prompt('Copy your shop link:', url); });
    else window.prompt('Copy your shop link:', url);
    if (window.jtrack) try { jtrack('shop-link-copy', { url: url }); } catch (_) {}
  }
  // "Your shop" box: a seller sees their own shop link, ready to paste into their Instagram bio.
  function yourShop(box, slug) {
    var url = 'https://jonin.cards/shop/' + slug + '/', y = document.createElement('div');
    y.className = 'fsy';
    y.innerHTML = '<span>Your shop link: <code>jonin.cards/shop/' + esc(slug) + '</code>. Put it in your Instagram bio so buyers see every slab you have for sale.</span>' +
      '<button type="button">Copy link</button>' + (location.pathname.indexOf('/shop/') === 0 ? '' : '<a href="/shop/' + esc(slug) + '/">View my shop</a>');
    y.querySelector('button').addEventListener('click', function () { copyLink(this, url); });
    box.insertBefore(y, box.firstChild);
  }

  function grid(rows) {
    css(); fcss();
    var SOLD = null, tab = 'sale';
    function draw() {
      all.innerHTML = '<div class="fsl-tabs" role="group" aria-label="Show"><button type="button" data-fst="sale" aria-pressed="' + (tab === 'sale') + '">For sale · ' + rows.length + '</button>' +
        '<button type="button" data-fst="sold" aria-pressed="' + (tab === 'sold') + '">Sold' + (SOLD ? ' · ' + SOLD.length : '') + '</button></div><div class="fsl-b"></div><p class="fsl-f">' + esc(NOTE) + '</p>';
      var b = all.querySelector('.fsl-b');
      if (tab === 'sale') {
        if (rows.length) filtered(b, rows, 'slabs');
        else b.innerHTML = '<p class="mt">No slabs for sale right now. Check back soon.</p>';
      } else {
        b.innerHTML = !SOLD ? '<p class="mt">Loading…</p>' : SOLD.length ? '<div class="fsl-g fsl-big">' + SOLD.map(function (s) { return slide(s, 'slabs', true, false); }).join('') + '</div>' : '<p class="mt">No sales through Jonin yet.</p>';
      }
      if (MYSLUG && rows.concat(SOLD || []).some(function (s) { return slugOf(s) === MYSLUG; })) yourShop(all, MYSLUG);
    }
    var MYSLUG = '';
    draw();
    myShopSlug().then(function (m) { MYSLUG = m; if (m && rows.some(function (s) { return slugOf(s) === m; })) yourShop(all, m); });
    all.addEventListener('click', function (e) {
      var tb = e.target.closest && e.target.closest('[data-fst]'); if (!tb) return;
      tab = tb.getAttribute('data-fst'); draw();
      if (tab === 'sold' && !SOLD) fetch(SUPA + '/rest/v1/rpc/featured_slabs_sold', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: '{}' })
        .then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }).then(function (x) { SOLD = x || []; if (tab === 'sold') draw(); });
    });
    var q = /[?&]s=(\d+)/.exec(location.search), d = q && rows.filter(function (x) { return String(x.id) === q[1]; })[0];
    if (d) preview(d, rows, 'alert-link');
  }

  // ---- Seller shop page: /shop/<slug>/ (David, Dec 17 2026) -------------------------------------------------------
  function shopPage(live, sold) {
    css(); fcss();
    var m = /^\/shop\/([^/]+)/.exec(location.pathname), slug = cleanSlug(decodeURIComponent(m ? m[1] : (new URLSearchParams(location.search).get('n') || '')));
    var mine = live.filter(function (s) { return slugOf(s) === slug; }), done = sold.filter(function (s) { return slugOf(s) === slug; });
    var s = mine[0] || done[0];
    if (!s) {
      document.title = 'Shop not found | Jonin';
      shop.innerHTML = '<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/slabs/">For sale</a> › Shop</nav><h1>Shop not found</h1><p class="mt">No seller on Jonin goes by that name, or they have nothing listed. <a href="/slabs/">See every slab for sale →</a></p>';
      return;
    }
    var vn = s.vendor_name || 'Seller', h = handle(s.vendor_ig), cu = /^https:\/\//.test(s.contact_url || '') ? s.contact_url : (h ? 'https://ig.me/m/' + h : '');
    var cl = { instagram: 'Message on Instagram', whatnot: 'Contact on Whatnot', website: 'Contact seller' }[s.contact_kind || 'instagram'] || 'Contact seller';
    var url = 'https://jonin.cards/shop/' + slug + '/';
    document.title = vn + '’s Naruto CCG slabs for sale | Jonin';
    var pic = okImg(s.vendor_avatar) ? '<img src="' + esc(s.vendor_avatar) + '" alt="">' : esc(vn.charAt(0).toUpperCase());
    shop.innerHTML = '<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/slabs/">For sale</a> › ' + esc(vn) + '</nav>' +
      '<section class="fsh"><div class="fsh-av">' + pic + '</div><div><h1>' + esc(vn) + '</h1>' +
        '<p class="fsh-m">' + vtitle(s) + sv(s) + (s.contact_label ? ' ' + handleLink(s, 'fs-hd', s.contact_label) : '') + '</p>' +
        '<p class="fsh-m"><b>' + mine.length + '</b> for sale' + (done.length ? ' · <b>' + done.length + '</b> sold through Jonin' : '') +
          (/^\/u\/[A-Za-z0-9_-]+\/$/.test(s.profile_url || '') ? ' · <a href="' + esc(s.profile_url) + '">Collection</a>' : '') + '</p></div>' +
        '<div class="fsh-a">' + (cu ? '<a class="fsh-c" href="' + esc(cu) + '" target="_blank" rel="noopener" data-fsid="' + esc(s.id) + '" data-fsw="shop">' + esc(cl) + ' ↗</a>' : '') +
        '<button type="button" class="fsh-s" data-fscopy>Copy shop link</button></div></section>' +
      '<div class="fsl-b"></div>' +
      (done.length ? '<h2 class="fsh2">Sold through Jonin</h2><div class="fsl-g fsl-big">' + done.map(function (x) { return slide(x, 'shop', true, false); }).join('') + '</div>' : '') +
      '<p class="fsl-f">' + esc(NOTE) + '</p>';
    var b = shop.querySelector('.fsl-b');
    if (mine.length) filtered(b, mine, 'shop', { noSeller: true });
    else b.innerHTML = '<p class="mt">Nothing for sale right now. Check back soon.</p>';
    shop.querySelector('[data-fscopy]').addEventListener('click', function () { copyLink(this, url); });
    wire(shop.querySelector('.fsh'), mine.concat(done));
    myShopSlug().then(function (my) { if (my && my === slug) yourShop(shop, slug); });
    var q = /[?&]s=(\d+)/.exec(location.search), d = q && mine.filter(function (x) { return String(x.id) === q[1]; })[0];
    if (d) preview(d, mine, 'alert-link');
    if (window.jtrack) try { jtrack('shop-view', { shop: slug }); } catch (_) {}
  }

  // Card page: a slim row per slab at the top of the shop (card page redesign, David Dec 22 2026). Styles are in
  // pages.css (.mslab); card-shop.js shows a row only when All grades or its own grade is picked (data-sg).
  function cardPage(rows) {
    if (!rows.length) return;
    cardBox.innerHTML = rows.map(function (s) {
      var h = handle(s.vendor_ig), cu = /^https:\/\//.test(s.contact_url || '') ? s.contact_url : (h ? 'https://ig.me/m/' + h : ''), g = ((s.grader || '') + ' ' + (s.grade || '')).trim(), pe = printEd(s);
      var ver = [(s.printings || []).length > 1 ? pe.p : '', (s.editions || []).length > 1 ? pe.e : ''].filter(Boolean).join(' · ');
      var ok = s.verified && s.seller_verified ? '✓ Verified cert and seller' : s.verified ? '✓ Verified PSA cert' : s.seller_verified ? '✓ Verified seller' : '';
      return '<div class="mslab" data-sg="' + esc(g) + '">' +
        (okImg(s.photo_url) ? '<button type="button" class="ms-ph" data-fsprev="' + esc(s.id) + '" aria-label="See this ' + esc(g) + ' slab bigger"><img src="' + esc(sz(s.photo_url, 'medium')) + '" alt="' + esc(g + ' ' + (s.name || '')) + '" loading="lazy" decoding="async"></button>' : '') +
        '<div class="ms-t"><b>' + esc(g) + ' · ' + esc(money(s.price)) + '</b>' + (ver ? '<span>' + esc(ver) + '</span>' : '') + '<span>Listed by Jonin member ' + vendorLink(s) + '</span>' + (ok ? '<span class="ms-ok">' + ok + '</span>' : '') + '</div>' +
        (cu ? '<a class="ms-go" href="' + esc(cu) + '" target="_blank" rel="noopener" data-fsid="' + esc(s.id) + '" data-fsw="card">Message seller</a>' : '') + '</div>';
    }).join('') + '<p class="ms-n">' + esc(NOTE) + '</p>';
    cardBox.hidden = false; css(); wire(cardBox, rows);
    cardBox.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-fsprev]'); if (!t) return;
      var s = rows.filter(function (x) { return String(x.id) === t.getAttribute('data-fsprev'); })[0]; if (s) preview(s, rows);
    });
    document.dispatchEvent(new CustomEvent('jonin:fslab'));
  }

  // Live slabs. A failed or empty-handed answer is retried once, then shown as an error with Try again, never as
  // "No slabs for sale" (David, Dec 17 2026: a slow database once showed 0 for sale while 10 were up).
  function live(arg) {
    var go = function () {
      return fetch(SUPA + '/rest/v1/rpc/featured_slabs_live', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(arg || {}) })
        .then(function (r) { if (!r.ok) throw new Error('slabs ' + r.status); return r.json(); })
        .then(function (rows) { if (!Array.isArray(rows)) throw new Error('slabs'); return rows; });
    };
    return go().catch(function () { return new Promise(function (ok) { setTimeout(ok, 1500); }).then(go); })
      .then(function (rows) { if (!arg || !arg.p_card_id) count(rows.length); return rows; });
  }
  // The "For sale" badge in the header (acct.js) keeps its number for a few minutes; whenever this page loads the full
  // list, update it right away so the badge and the page always agree.
  function count(n) {
    try { localStorage.setItem('jonin_fscount', JSON.stringify({ n: n, t: Date.now() })); } catch (_) {}
    document.querySelectorAll('header nav a.fsn .fsn-n').forEach(function (b) { if (n > 0) { b.textContent = n; b.hidden = false; } else b.hidden = true; });
  }
  function failed(box, retry) {
    box.innerHTML = '<p class="mt fsl-err">Couldn’t load the slabs for sale. <button type="button">Try again</button></p>';
    box.querySelector('button').addEventListener('click', function () { box.innerHTML = '<p class="mt">Loading slabs…</p>'; retry(); });
  }

  if (shop) {
    var loadShop = function () {
      var sold = fetch(SUPA + '/rest/v1/rpc/featured_slabs_sold', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: '{"p_limit":200}' })
        .then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
      Promise.all([live({}), sold, charList()])
        .then(function (x) { shopPage(x[0] || [], x[1] || []); })
        .catch(function () { failed(shop, loadShop); });
    };
    loadShop();
    return;
  }
  var arg = cardBox && !car && !all ? { p_card_id: cardBox.getAttribute('data-fslab-card') } : {};
  var load = function () {
    Promise.all([live(arg), all ? charList() : null]).then(function (x) { return x[0]; })
      .then(function (rows) { return (rows.length ? mrpc('my_featured_matches') : Promise.resolve(null)).then(function (m) { return [rows, m || []]; }); })
      .then(function (res) {
        var rows = res[0], matches = res[1];
        matches.forEach(function (x) { MINE[String(x.slab_id)] = 1; });
        if (car) { ticker(rows); banner(rows, matches); }
        if (all) grid(rows);
        if (cardBox) cardPage(rows.filter(function (s) { return s.card_id === cardBox.getAttribute('data-fslab-card'); }));
      }).catch(function () { if (all) failed(all, load); });
  };
  load();
})();
