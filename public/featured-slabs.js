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
  var car = document.getElementById('fslabs'), all = document.getElementById('fslabs-all'), cardBox = document.querySelector('[data-fslab-card]');
  if (!car && !all && !cardBox) return;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return n == null || n === '' ? 'Make offer' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
  function handle(h) { return String(h || '').replace(/^@/, '').replace(/[^A-Za-z0-9._]/g, ''); }
  function cardUrl(id) { return '/card/' + encodeURIComponent(String(id).toLowerCase().replace(':', '-')) + '/'; }
  function okImg(u) { return /^https:\/\//.test(u || ''); }
  // PSA pop (hand-entered per slab for now, db/098). The pop report link goes to PSA's page for the card's set
  // (copy of pipeline/psa_sets.json; update both together).
  var PSA_SETS = {"1":"2006/naruto-ccg-series-1-path-hokage/224462","2":"2006/naruto-ccg-series-2-coils-snake/224780","3":"2006/naruto-ccg-series-3-curse-sand/224465","4":"2007/naruto-ccg-series-4-revenge-rebirth/224467","5":"2007/naruto-ccg-series-5-dream-legacy/224234","6":"2007/naruto-ccg-series-6-eternal-rivalry/224226","7":"2007/naruto-ccg-series-7-quest-power/224852","8":"2008/naruto-ccg-series-8-battle-destiny/224854","9":"2008/naruto-ccg-series-9-chosen/224464","10":"2008/naruto-ccg-series-10-lineage-legends/224460","11":"2008/naruto-ccg-series-11-approaching-wind/224459","12":"2009/naruto-ccg-series-12-new-chronicle/228769","13":"2009/naruto-ccg-series-13-fateful-reunion/224856","14":"2009/naruto-ccg-series-14-emerging-alliance/224858","15":"2009/naruto-ccg-series-15-foretold-prophecy/224463","16":"2010/naruto-ccg-series-16-broken-promise/224859","17":"2010/naruto-ccg-series-17-will-fire/234830","18":"2010/naruto-ccg-series-18-fangs-snake/224781","19":"2010/naruto-ccg-series-19-path-pain/224405","20":"2011/naruto-ccg-series-20-tales-gallant-sage/224328","21":"2011/naruto-ccg-series-21-shattered-truth/224326","22":"2011/naruto-ccg-series-22-weapons-war/224457","23":"2011/naruto-ccg-series-23-invasion/230138","24":"2012/naruto-ccg-series-24-sages-legacy/225147","25":"2012/naruto-ccg-series-25-kage-summit/225149","26":"2012/naruto-ccg-series-26-avengers-wrath/224862","27":"2012/naruto-ccg-series-27-heros-ascension/224622","28":"2013/naruto-ccg-series-28-ultimate-ninja-storm-3/224407","TP1":"2010/naruto-ccg-tournament-pack-1/230139","TP2":"2010/naruto-ccg-tournament-pack-2/232468","TP3":"2011/naruto-ccg-tournament-pack-3/235895","TP4":"2012/naruto-ccg-tournament-pack-4/230143","T2":"2010/naruto-ccg-untouchable-tins/230974","T3":"2011/naruto-ccg-ultimate-battle-tins/224461","T4":"2011/naruto-ccg-rebirth-tins/224867"};
  function popUrl(s) { var k = PSA_SETS[String(s.set_id || String(s.card_id).split(':')[0])]; return 'https://www.psacard.com/pop/tcg-cards' + (k ? '/' + k : ''); }
  // Vendor name links to their jonin.cards profile when it's public (featured_slabs_live.profile_url, db/097).
  function sv(s) { return s.seller_verified ? ' <span class="fs-sv" title="Verified seller: Jonin checked this seller">✓ Verified seller</span>' : ''; }
  function vendorLink(s) { var n = esc(s.vendor_name || 'Seller'); return /^\/u\/[A-Za-z0-9_-]+\/$/.test(s.profile_url || '') ? '<a class="fs-pf" href="' + esc(s.profile_url) + '">' + n + '</a>' : '<b>' + n + '</b>'; }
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
      '#v-cards>#fslabs{order:8;width:100%}.fsl{border:1px solid var(--edge,#3A3046);border-radius:16px;background:var(--panel,#241E2D);padding:14px 16px;margin:14px 0}' +
      '.fsl-h{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 0 10px}.fsl-h h2{margin:0;font:800 20px/1.1 "Baloo 2",sans-serif}.fsl-h a{margin-left:auto;font-weight:700;font-size:14px;color:var(--acc2,#FF9A3D);text-decoration:none}' +
      '.fsl-v{position:relative;overflow:hidden}.fsl-t{display:flex;transition:transform .45s ease}.fsl-t>.fsc{flex:0 0 100%}' +
      '.fsc{display:grid;grid-template-columns:120px minmax(0,1fr);gap:14px;align-items:center}' +
      '.fsc .fs-ph{display:block;width:120px;aspect-ratio:3/5;border-radius:10px;overflow:hidden;background:var(--deep,#17121D)}.fsc .fs-ph img{width:100%;height:100%;object-fit:contain;display:block}' +
      '.fsc .fs-gb{display:inline-block;font:800 12px Inter,sans-serif;padding:2px 8px;border-radius:6px;background:#C8102E;color:#fff;margin-right:6px;vertical-align:2px}' +
      '.fsc h3{margin:0;font:800 19px/1.2 "Baloo 2",sans-serif}.fsc h3 a{color:var(--ink,#FFF4E6);text-decoration:none}.fsc h3 a:hover{text-decoration:underline}' +
      '.fsc .fs-px{font:800 26px/1.1 "Baloo 2",sans-serif;margin:4px 0 2px;color:var(--ink,#FFF4E6)}.fsc .fs-nt{margin:2px 0;font-size:13.5px;color:var(--mute,#B8AEA6)}' +
      '.fs-sv{display:inline-block;margin-left:4px;padding:1px 7px;border-radius:999px;background:rgba(63,178,127,.14);color:#3FB27F;font:700 11.5px Inter,sans-serif;white-space:nowrap}.fs-sd{display:inline-block;margin-right:4px;padding:1px 8px;border-radius:999px;background:var(--line,#352C40);color:var(--ink,#FFF4E6);font:800 12px Inter,sans-serif;vertical-align:middle}.fsl-tabs{display:flex;gap:8px;margin:0 0 14px}.fsl-tabs button{min-height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--line,#352C40);background:transparent;color:var(--ink,#FFF4E6);font:700 14px Inter,sans-serif;cursor:pointer}.fsl-tabs button[aria-pressed=true]{background:var(--acc,#FF7A1A);border-color:var(--acc,#FF7A1A);color:#17121D}.fsc .fs-vd{display:flex;align-items:center;gap:8px;margin:2px 0 8px;font-size:13.5px;color:var(--mute,#B8AEA6)}.fs-av{flex:none;width:26px;height:26px;display:grid;place-items:center;overflow:hidden;border-radius:50%;background:var(--line,#352C40);color:var(--ink,#FFF4E6);font:800 12px Inter,sans-serif;text-decoration:none}.fs-av img,.fsd-av img{width:100%;height:100%;object-fit:cover;display:block}.fsc a.fs-hd{color:inherit;text-decoration:underline;text-underline-offset:2px;text-decoration-color:#6B5E79}.fsc .fs-vd b{color:var(--ink,#FFF4E6)}' +
      '.fsc .fs-ig{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px;border-radius:10px;background:var(--acc,#F57C00);color:var(--onacc,#1B1622);font:700 14px Inter,sans-serif;text-decoration:none}.fsc .fs-ig:hover{background:var(--acc2,#FF9A3D)}' +
      '.fsl-n{display:flex;align-items:center;gap:8px;margin-top:10px}.fsl-n button{min-width:36px;min-height:36px;border-radius:10px;border:1px solid var(--line,#352C40);background:none;color:var(--ink,#FFF4E6);font:700 16px Inter,sans-serif;cursor:pointer}' +
      '.fsl-d{display:flex;gap:6px;margin:0 4px}.fsl-d i{width:8px;height:8px;border-radius:50%;background:var(--line,#352C40)}.fsl-d i.on{background:var(--acc,#F57C00)}' +
      '.fsl-f{margin:10px 0 0;font-size:12px;color:var(--mute,#B8AEA6)}.fsc .fs-vf{margin:0 0 4px;font:700 12px Inter,sans-serif;color:#3FB27F}' +
      '.fsl-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}.fsl-g .fsc{border:1px solid var(--line,#352C40);border-radius:14px;padding:12px;background:var(--panel,#241E2D)}' +
      '.ftk{display:flex;align-items:center;gap:10px;height:40px;padding:0 max(12px,2vw);border-bottom:1px solid var(--line2,#2A2333);background:var(--deep,#17121D);overflow:hidden}' +
      '.ftk-l{flex:none;align-self:center;font:800 11px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;padding:4px 8px;border-radius:6px;text-decoration:none;margin-right:14px;white-space:nowrap}.ftk-ls{color:#5AD49E;background:rgba(63,178,127,.14)}.ftk-la{color:var(--mute,#B8AEA6);background:var(--line,#352C40);margin-left:10px}' +
      '.ftk-i.ftk-s b{color:#5AD49E}.ftk-i.ftk-a b{color:var(--ink,#FFF4E6);font-weight:700}.ftk-i.ftk-a b small{font:600 11px Inter,sans-serif;color:var(--mute,#B8AEA6)}.ftk-i.ftk-a{color:var(--mute,#B8AEA6)}.ftk-d{color:var(--mute,#B8AEA6);font-weight:500;font-size:12.5px;margin-left:6px}a.ftk-i{text-decoration:none}' +
      '.ftk-v{flex:1;min-width:0;overflow:hidden;-webkit-mask:linear-gradient(90deg,transparent,#000 24px,#000 calc(100% - 24px),transparent);mask:linear-gradient(90deg,transparent,#000 24px,#000 calc(100% - 24px),transparent)}' +
      '.ftk-t{display:flex;width:max-content;animation:ftk var(--ftk-s,20s) linear infinite}.ftk:hover .ftk-t,.ftk:focus-within .ftk-t{animation-play-state:paused}.ftk-c{display:flex}@keyframes ftk{to{transform:translateX(-50%)}}' +
      '.ftk-i{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 18px 0 0;margin:0;border:0;background:none;color:var(--ink,#FFF4E6);font:600 13.5px Inter,sans-serif;white-space:nowrap;cursor:pointer}.ftk-i:hover{color:var(--acc2,#FF9A3D)}.ftk-i img{height:30px;width:18px;object-fit:cover;border-radius:3px}' +
      '.ftk-g{font-weight:800;color:#C8102E;background:#fff;border-radius:4px;padding:0 5px;font-size:12px}.ftk-n{color:var(--mute,#B8AEA6);font-weight:500}.ftk-i b{font:800 15px "Baloo 2",Inter,sans-serif;color:var(--acc2,#FF9A3D);margin-left:4px}.ftk-i+.ftk-i:before{content:"";width:4px;height:4px;border-radius:50%;background:var(--line,#4A3F57);margin-right:12px}' +
      '@media(prefers-reduced-motion:reduce){.ftk-t{animation:none}.ftk-v{overflow-x:auto}.ftk-c+.ftk-c{display:none}}' +
      '.fsd{border:1px solid var(--line,#352C40);padding:0;border-radius:18px;background:var(--panel,#241E2D);color:var(--ink,#FFF4E6);max-width:min(1000px,96vw);width:100%;max-height:94vh;box-shadow:0 24px 60px rgba(0,0,0,.45)}.fsd::backdrop{background:rgba(10,7,14,.78);backdrop-filter:blur(3px)}' +
      '.fsd-b{position:relative;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}.fsd-ph{display:grid;place-items:center;padding:20px;background:#0E0B12;border-radius:18px 0 0 18px}.fsd-ph a{display:block;cursor:zoom-in}.fsd-ph img{display:block;width:100%;max-height:calc(94vh - 40px);object-fit:contain}' +
      '.fsd-x{position:absolute;right:14px;top:14px;z-index:2;width:40px;height:40px;display:grid;place-items:center;border:1px solid var(--line,#352C40);border-radius:50%;background:var(--panel,#241E2D);color:var(--ink,#FFF4E6);cursor:pointer}.fsd-x svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}.fsd-x:hover{background:var(--line,#352C40)}' +
      '.fsd-i{padding:30px 30px 24px;display:flex;flex-direction:column;min-width:0;overflow-y:auto;max-height:94vh}.fsd-tags{display:flex;flex-wrap:wrap;gap:8px;margin-right:44px}.fsd-t{display:inline-flex;align-items:center;height:28px;padding:0 11px;border-radius:7px;font:700 13.5px/1 Inter,sans-serif}' +
      '.fsd-t-g{background:#fff;color:#B0122A;font-weight:800}.fsd-t-v{background:rgba(63,178,127,.16);color:#5AD49E}.fsd-t-v:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;margin-right:7px}.fsd-t-l{background:rgba(255,193,61,.16);color:#FFC94F}' +
      '.fsd h3{margin:16px 0 4px;font:800 28px/1.15 Inter,sans-serif;letter-spacing:-.015em}.fsd-sub{margin:0;font-size:16px;line-height:1.45;color:#D9D0C8}' +
      '.fsd-buy{margin-top:22px;padding:18px;border-radius:14px;background:rgba(245,124,0,.08);border:1px solid rgba(245,124,0,.35)}.fsd-pr{display:flex;flex-direction:column;font:800 44px/1.05 Inter,sans-serif;letter-spacing:-.02em;font-variant-numeric:tabular-nums}.fsd-pr span{font:600 14px Inter,sans-serif;letter-spacing:0;color:#D9D0C8;margin-bottom:4px}' +
      '.fsd-cta{display:flex;align-items:center;justify-content:center;gap:8px;min-height:56px;margin-top:14px;border-radius:12px;background:var(--acc,#F57C00);color:#1B1622;font:800 17px Inter,sans-serif;text-decoration:none;box-shadow:0 6px 18px rgba(245,124,0,.3)}.fsd-cta:hover{background:var(--acc2,#FF9A3D)}.fsd-cta svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round}' +
      '.fsd-via{margin:10px 0 0;font-size:13.5px;line-height:1.45;color:#D9D0C8;text-align:center}' +
      '.fsd-pop{margin-top:16px;border:1px solid var(--line,#352C40);border-radius:12px;overflow:hidden}.fsd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr))}.fsd-st{padding:14px 16px}.fsd-st+.fsd-st{border-left:1px solid var(--line,#352C40)}.fsd-st span{display:block;font:600 13.5px Inter,sans-serif;color:#D9D0C8}.fsd-st b{display:block;margin-top:2px;font:800 28px/1.15 Inter,sans-serif;font-variant-numeric:tabular-nums}' +
      '.fsd-lk{display:flex;align-items:center;justify-content:space-between;min-height:46px;padding:0 16px;border-top:1px solid var(--line,#352C40);font:600 14.5px Inter,sans-serif;color:var(--ink,#FFF4E6);text-decoration:none}.fsd-lk:hover{background:rgba(255,255,255,.04)}.fsd-lk svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;opacity:.75}' +
      '.fsd-sel{display:flex;align-items:center;gap:12px;margin-top:16px}.fsd-lb{display:block;font:600 13px Inter,sans-serif;color:#D9D0C8}.fsd-av{flex:none;width:44px;height:44px;display:grid;place-items:center;overflow:hidden;border-radius:50%;background:var(--line,#352C40);color:var(--ink,#FFF4E6);font:800 16px Inter,sans-serif;text-decoration:none}a.fsd-av{box-shadow:0 0 0 2px #6B5E79}a.fsd-av:hover,a.fsd-av:focus-visible{box-shadow:0 0 0 2px var(--ink,#FFF4E6)}.fsd-sel a,.fsd-sel b{font:700 16px Inter,sans-serif;color:var(--ink,#FFF4E6)}.fsd-sel a{text-decoration:underline;text-underline-offset:3px;text-decoration-color:#6B5E79}.fsd-sel a.fsd-av{text-decoration:none}.fsd-sel .fsd-h{margin-left:8px;font:400 14px Inter,sans-serif;color:#D9D0C8}' +
      '.fsd-ft{display:flex;flex-wrap:wrap;gap:8px 20px;margin:18px 0 0}.fsd-ft a{font:600 14.5px Inter,sans-serif;color:var(--acc2,#FF9A3D);text-decoration:none}.fsd-ft a:hover{text-decoration:underline}' +
      '@media(max-width:720px){.fsd{max-height:none;height:100%;max-width:100vw;border-radius:0;overflow-y:auto}.fsd-b{grid-template-columns:1fr}.fsd-ph{border-radius:0;padding:14px}.fsd-ph img{max-height:62vh}.fsd-i{padding:20px 18px 0;max-height:none;overflow:visible}.fsd h3{font-size:24px}.fsd-pr{font-size:38px}' +
      '.fsd-buy{position:sticky;bottom:0;z-index:1;margin:18px -18px 0;border-radius:0;border-width:1px 0 0;background:var(--panel,#241E2D);padding:12px 18px calc(12px + env(safe-area-inset-bottom));display:grid;grid-template-columns:auto 1fr;align-items:center;gap:4px 14px;order:5;box-shadow:0 -8px 20px rgba(0,0,0,.35)}.fsd-buy .fsd-pr{font-size:28px}.fsd-buy .fsd-cta{margin:0;min-height:52px;font-size:16px}.fsd-via{grid-column:1/-1;margin:4px 0 0;font-size:12.5px}.fsd-ft{order:4;margin-bottom:16px}.fsd-x{position:fixed;background:rgba(36,30,45,.9)}}' +
      '.fsd-2{display:grid;grid-template-columns:1fr auto;align-items:center;gap:0 10px;margin-top:16px;padding:12px 16px;border:1px solid var(--line,#352C40);border-radius:12px;color:var(--ink,#FFF4E6);font:700 16px Inter,sans-serif;text-decoration:none}.fsd-2 small{grid-row:2;font:500 13.5px Inter,sans-serif;color:#D9D0C8}.fsd-2 svg{grid-row:1/3;grid-column:2;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}.fsd-2:hover{background:rgba(255,255,255,.05);border-color:#6B5E79}' +
      '.fsd-inf,.fsd-pop{flex:none}.fsd-inf{margin:16px 0 0;border:1px solid var(--line,#352C40);border-radius:12px;overflow:hidden;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1px;background:var(--line,#352C40)}.fsd-inf div{padding:10px 16px;min-width:0;background:var(--panel,#241E2D)}.fsd-inf div.w{grid-column:1/-1}' +
      '.fsd-inf dt{font:600 13px Inter,sans-serif;color:#D9D0C8}.fsd-inf dd{margin:2px 0 0;font:700 15.5px/1.3 Inter,sans-serif;color:var(--ink,#FFF4E6);overflow-wrap:anywhere}.fsd-inf dd a{color:inherit;text-decoration:underline;text-underline-offset:3px;text-decoration-color:#6B5E79}.fsd-inf dd small{font:500 13px Inter,sans-serif;color:#D9D0C8}' +
      '.fsl-g .fs-ph[data-fsprev]{cursor:zoom-in}@media(max-width:720px){.fsd-2{order:4;margin-bottom:12px}}' +
      'a.fs-pl{font-weight:600;color:var(--acc2,#FF9A3D);text-decoration:none}a.fs-pl:hover{text-decoration:underline}.fs-pp b{color:var(--ink,#FFF4E6);font-variant-numeric:tabular-nums}.fs-pp .fsd-t{height:20px;font-size:11px;vertical-align:1px}' +
      '.fs-wt{display:inline-flex;align-items:center;gap:5px;margin:0 0 4px;padding:2px 8px;border-radius:6px;background:rgba(255,193,61,.16);color:#FFC94F;font:800 12px Inter,sans-serif}.fs-wt:before{content:"★"}' +
      '.fsc.fs-w{box-shadow:inset 0 0 0 2px rgba(255,193,61,.55)}.fsd-t-w{background:rgba(255,193,61,.16);color:#FFC94F}.fsd-t-w:before{content:"★";margin-right:6px}' +
      '.ftk-w{color:#FFC94F;font-weight:800}' +
      '.fwb{display:flex;align-items:center;gap:12px;padding:10px max(12px,2vw);background:linear-gradient(90deg,rgba(255,193,61,.18),rgba(245,124,0,.10));border-bottom:1px solid rgba(255,193,61,.45);color:var(--ink,#FFF4E6);font:600 14.5px Inter,sans-serif}' +
      '.fwb img{flex:none;height:44px;width:27px;object-fit:cover;border-radius:4px}.fwb-t{flex:1;min-width:0}.fwb-t b{display:block;font:800 12px Inter,sans-serif;letter-spacing:.05em;text-transform:uppercase;color:#FFC94F}.fwb-t span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.fwb-v{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:10px;background:var(--acc,#F57C00);color:#1B1622;font:800 14px Inter,sans-serif;cursor:pointer}.fwb-v:hover{background:var(--acc2,#FF9A3D)}' +
      '.fwb-x{flex:none;width:34px;height:34px;border:0;border-radius:50%;background:none;color:var(--ink,#FFF4E6);font:700 18px Inter,sans-serif;cursor:pointer}.fwb-x:hover{background:rgba(255,255,255,.08)}' +
      '@media(prefers-reduced-motion:reduce){.fsl-t{transition:none}}@media(max-width:420px){.fsc{grid-template-columns:96px minmax(0,1fr)}.fsc .fs-ph{width:96px}}';
    document.head.appendChild(st);
  }

  function slide(s, where, showCard, pv) {
    var h = handle(s.vendor_ig), name = esc(s.name || s.card_id), num = esc(s.number || '');
    // db/095: each vendor has one contact (Instagram DM, Whatnot or their website); older rows fall back to Instagram.
    var cu = /^https:\/\//.test(s.contact_url || '') ? s.contact_url : (h ? 'https://ig.me/m/' + h : '');
    var cl = { instagram: 'Message on Instagram', whatnot: 'Contact on Whatnot', website: 'Contact seller' }[s.contact_kind || 'instagram'] || 'Contact seller';
    var who = s.contact_label || (h ? '@' + h : '');
    var img = okImg(s.photo_url) ? '<img src="' + esc(s.photo_url) + '" alt="' + esc((s.grader || '') + ' ' + (s.grade || '') + ' ' + (s.name || '')) + '" loading="lazy" decoding="async">' : '';
    return '<article class="fsc' + (want(s) ? ' fs-w' : '') + '">' +
      '<a class="fs-ph" href="' + cardUrl(s.card_id) + '" tabindex="-1" aria-hidden="true"' + (pv ? ' data-fsprev="' + esc(s.id) + '"' : '') + '>' + img + '</a>' +
      '<div>' + (want(s) ? '<p class="fs-wt">' + WANT_TAG + '</p>' : '') + (s.verified ? '<p class="fs-vf" title="PSA cert checked against this card">✓ Verified PSA cert</p>' : '') + '<h3><span class="fs-gb">' + esc((s.grader || '') + ' ' + (s.grade || '')) + '</span>' +
        (showCard === false ? name + ' <small>' + num + '</small>' : '<a href="' + cardUrl(s.card_id) + '"' + (pv ? ' data-fsprev="' + esc(s.id) + '"' : '') + '>' + name + ' <small>' + num + '</small></a>') + '</h3>' +
      '<p class="fs-px">' + (s.sold ? '<span class="fs-sd">Sold' + (s.sold_at ? ' ' + esc(new Date(s.sold_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) : '') + '</span> ' + (s.sold_price != null ? esc(money(s.sold_price)) : '') : esc(money(s.price))) + '</p>' +
      (s.note ? '<p class="fs-nt">' + esc(s.note) + '</p>' : '') +
      (s.pop != null ? '<p class="fs-nt fs-pp">Pop <b>' + esc(s.pop) + '</b>' + (s.pop_higher != null ? ' · <b>' + esc(s.pop_higher) + '</b> higher' : '') + (s.pop < 5 ? ' <span class="fsd-t fsd-t-l">Low pop</span>' : '') + ' · <a class="fs-pl" href="' + esc(popUrl(s)) + '" target="_blank" rel="noopener">Pop report</a></p>' : '') +
      '<p class="fs-vd">' + avatar(s, 'fs-av') + '<span>Listed by ' + vendorLink(s) + sv(s) + (who && !s.sold ? ' · ' + handleLink(s, 'fs-hd', who) : '') + '</span></p>' +
      (cu && !s.sold ? '<a class="fs-ig" href="' + esc(cu) + '" target="_blank" rel="noopener" data-fsid="' + esc(s.id) + '" data-fsw="' + where + '" aria-label="' + esc(cl + ' ' + (s.vendor_name || '')) + '">' + esc(cl) + ' ↗</a>' : '') +
      '</div></article>';
  }
  function wire(root, rows) {
    root.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-fsid]'); if (!a) return;
      var s = rows.filter(function (x) { return String(x.id) === a.getAttribute('data-fsid'); })[0];
      if (s) click(s, a.getAttribute('data-fsw'));
    });
  }

  // Homepage strip right under the header (David, Dec 6 2026). Leads with "Just sold": the newest verified sales
  // (recent_sales_strip, db/105), green, each linking to its card page. Slabs for sale follow in their own quieter
  // segment, every price marked "Ask", so an asking price never reads as a sale Jonin vouches for. It slowly scrolls
  // (pauses on hover/focus; still, swipeable row with reduced motion). Tapping a slab opens the preview as before.
  // PLACEHOLDER (David to confirm): sold first then for sale, sold = last 14 days at $50+, newest 24.
  function sday(d) { return d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''; }
  function ticker(rows, sold) {
    rows = rows || []; sold = sold || [];
    if (!rows.length && !sold.length) return;
    css();
    var hd = document.querySelector('header'), bar = document.createElement('div');
    bar.className = 'ftk'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Recent sales and slabs for sale');
    var gtag = function (g, gr) { return g && g !== 'Raw' ? '<span class="ftk-g">' + esc(g + ' ' + (gr || '')) + '</span> ' : ''; };
    var soldItem = function (x) {
      return '<a class="ftk-i ftk-s" href="' + cardUrl(x.card_id) + '">' +
        (okImg(x.img) ? '<img src="' + esc(x.img) + '" alt="" loading="lazy" decoding="async">' : '') +
        gtag(x.grader, x.grade) + esc(x.name || x.card_id) + ' <span class="ftk-n">' + esc(x.number || '') + '</span>' +
        '<b>' + esc(money(x.price)) + '</b><span class="ftk-d">' + esc(sday(x.sold_at)) + '</span></a>';
    };
    var slabItem = function (s) {
      return '<button type="button" class="ftk-i ftk-a" data-fsprev="' + esc(s.id) + '">' +
        (okImg(s.photo_url) ? '<img src="' + esc(s.photo_url) + '" alt="" loading="lazy" decoding="async">' : '') +
        gtag(s.grader, s.grade) + esc(s.name || s.card_id) + ' <span class="ftk-n">' + esc(s.number || '') + '</span>' +
        '<b><small>Ask</small> ' + esc(money(s.price)) + '</b>' + (want(s) ? ' <span class="ftk-w" title="' + WANT_TAG + '">★ Want</span>' : '') + '</button>';
    };
    var one = (sold.length ? '<a class="ftk-l ftk-ls" href="/price-guide/">Just sold</a>' + sold.map(soldItem).join('') : '') +
      (rows.length ? '<a class="ftk-l ftk-la" href="/slabs/">For sale</a>' + rows.map(slabItem).join('') : '');
    var n = sold.length + rows.length, rep = Math.max(1, Math.ceil(6 / n)), all1 = '';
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
    var arr = function (a) { return Array.isArray(a) ? a : []; }, pr = arr(s.printings), ed = arr(s.editions), rest = [], p = '', e = '';
    String(s.note || '').split(/\s*[·,|]\s*/).forEach(function (t) {
      if (!t) return;
      if (!e && /^(1st|first)\b|^unlimited$/i.test(t)) { e = /unlimited/i.test(t) ? 'Unlimited' : '1st Edition'; return; }
      if (!p && /foil|^normal$|^non-?foil$/i.test(t)) {
        var hit = pr.filter(function (x) { return x.toLowerCase() === t.toLowerCase(); })[0];
        if (!hit && /^foil$/i.test(t)) { var f = pr.filter(function (x) { return /foil/i.test(x); }); if (f.length === 1) hit = f[0]; }
        p = hit || t; return;
      }
      rest.push(t);
    });
    if (!p && pr.length === 1) p = pr[0];
    if (!e && ed.length === 1) e = ed[0];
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
    return { html: '<dl class="fsd-inf">' + rows.join('') + '</dl>', rest: rest.join(' · ') };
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
    var vn = esc(s.vendor_name || 'Seller'), pf = /^\/u\/[A-Za-z0-9_-]+\/$/.test(s.profile_url || '') ? s.profile_url : '';
    var via = { instagram: 'Opens an Instagram DM with the seller', whatnot: 'Opens the seller on Whatnot', website: "Opens the seller's website" }[s.contact_kind || 'instagram'] || 'Contact the seller directly';
    var buy = cu ? '<a class="fsd-cta" href="' + esc(cu) + '" target="_blank" rel="noopener" data-fsid="' + esc(s.id) + '" data-fsw="' + where + '">Message to buy<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></a>' : '';
    d.innerHTML = '<div class="fsd-b"><button type="button" class="fsd-x" data-fsx aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '<div class="fsd-ph">' + (okImg(s.photo_url) ? '<a href="' + esc(s.photo_url) + '" target="_blank" rel="noopener" title="Open full size"><img src="' + esc(s.photo_url) + '" alt="' + g + ' ' + esc(s.name || '') + ' ' + esc(s.number || '') + '"></a>' : '') + '</div>' +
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
          (pf ? '<a href="' + esc(pf) + '">' + vn + '</a>' : '<b>' + vn + '</b>') + sv(s) + handleLink(s, 'fsd-h', s.contact_label) + '</div></div>' +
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

  function grid(rows) {
    css();
    var SOLD = null, tab = 'sale';
    function draw() {
      var list = tab === 'sold' ? (SOLD || []) : rows;
      all.innerHTML = '<div class="fsl-tabs" role="group" aria-label="Show"><button type="button" data-fst="sale" aria-pressed="' + (tab === 'sale') + '">For sale · ' + rows.length + '</button>' +
        '<button type="button" data-fst="sold" aria-pressed="' + (tab === 'sold') + '">Sold' + (SOLD ? ' · ' + SOLD.length : '') + '</button></div>' +
        (tab === 'sold' && !SOLD ? '<p class="mt">Loading…</p>' : list.length ? '<div class="fsl-g">' + list.map(function (s) { return slide(s, 'slabs', true, tab === 'sale'); }).join('') + '</div><p class="fsl-f">' + esc(NOTE) + '</p>'
          : '<p class="mt">' + (tab === 'sold' ? 'No sales through Jonin yet.' : 'No slabs for sale right now. Check back soon.') + '</p>');
    }
    draw();
    wire(all, rows);
    all.addEventListener('click', function (e) {
      var tb = e.target.closest && e.target.closest('[data-fst]');
      if (tb) {
        tab = tb.getAttribute('data-fst'); draw();
        if (tab === 'sold' && !SOLD) fetch(SUPA + '/rest/v1/rpc/featured_slabs_sold', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: '{}' })
          .then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }).then(function (x) { SOLD = x || []; if (tab === 'sold') draw(); });
        return;
      }
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      var t = e.target.closest && e.target.closest('[data-fsprev]'); if (!t) return;
      var s = rows.filter(function (x) { return String(x.id) === t.getAttribute('data-fsprev'); })[0];
      if (s) { e.preventDefault(); preview(s, rows, 'slabs'); }
    });
    var q = /[?&]s=(\d+)/.exec(location.search), d = q && rows.filter(function (x) { return String(x.id) === q[1]; })[0];
    if (d) preview(d, rows, 'alert-link');
  }

  function cardPage(rows) {
    if (!rows.length) return;
    css();
    cardBox.classList.add('fsl'); cardBox.innerHTML = '<div class="fsl-h"><h2>Slab' + (rows.length > 1 ? 's' : '') + ' for sale</h2><a href="/slabs/">All slabs for sale →</a></div>' +
      rows.map(function (s) { return slide(s, 'card', false); }).join('<hr style="border:0;border-top:1px solid var(--line,#352C40);margin:12px 0">') +
      '<p class="fsl-f">' + esc(NOTE) + '</p>';
    cardBox.hidden = false; wire(cardBox, rows);
  }

  var SOLDP = car ? fetch(SUPA + '/rest/v1/rpc/recent_sales_strip', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: '{}' })
    .then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }) : Promise.resolve([]);
  var arg = cardBox && !car && !all ? { p_card_id: cardBox.getAttribute('data-fslab-card') } : {};
  fetch(SUPA + '/rest/v1/rpc/featured_slabs_live', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(arg) })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (rows) { return (rows && rows.length ? mrpc('my_featured_matches') : Promise.resolve(null)).then(function (m) { return [rows || [], m || []]; }); })
    .then(function (res) {
      var rows = res[0], matches = res[1];
      matches.forEach(function (x) { MINE[String(x.slab_id)] = 1; });
      if (car) { SOLDP.then(function (sold) { ticker(rows, sold); }); banner(rows, matches); }
      if (all) grid(rows);
      if (cardBox) cardPage(rows.filter(function (s) { return s.card_id === cardBox.getAttribute('data-fslab-card'); }));
    }).catch(function () { if (car) SOLDP.then(function (sold) { ticker([], sold); }); if (all) all.innerHTML = '<p class="mt">Could not load slabs. Refresh to try again.</p>'; });
})();
