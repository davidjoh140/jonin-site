/* Featured vendor slabs (David, Dec 5 2026; db/094_featured_slabs.sql).
   A few big slabs from vendors David trusts, added by hand in /admin/ → Featured slabs. Buyers contact the vendor
   directly (Instagram, Whatnot or their site; db/095); Jonin isn't part of the sale and only counts clicks (site_events kind 'featured-slab-click',
   term = slab id) so David can show vendors it works.

   Fills whichever of these is on the page:
     #fslabs            homepage row: big slab photos with a For sale tag, sideways scroll, "See all"
     #fslabs-all        /slabs/ page: every live slab
     [data-fslab-card]  card page box: live slabs of that card (data-fslab-card="<set>:<number>")
   Each stays hidden when there's nothing to show. PLACEHOLDER wording. */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
    var NOTE = 'Sold by trusted vendors, not Jonin. You deal with the seller directly.';
  var car = document.getElementById('fslabs'), all = document.getElementById('fslabs-all'), cardBox = document.querySelector('[data-fslab-card]');
  if (!car && !all && !cardBox) return;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return n == null || n === '' ? 'Ask' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
  function handle(h) { return String(h || '').replace(/^@/, '').replace(/[^A-Za-z0-9._]/g, ''); }
  function cardUrl(id) { return '/card/' + encodeURIComponent(String(id).toLowerCase().replace(':', '-')) + '/'; }
  function okImg(u) { return /^https:\/\//.test(u || ''); }
  // Vendor name links to their jonin.cards profile when it's public (featured_slabs_live.profile_url, db/097).
  function vendorLink(s) { var n = esc(s.vendor_name || 'Seller'); return /^\/u\/[A-Za-z0-9_-]+\/$/.test(s.profile_url || '') ? '<a class="fs-pf" href="' + esc(s.profile_url) + '">' + n + '</a>' : '<b>' + n + '</b>'; }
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
      '.fsc .fs-vd{margin:2px 0 8px;font-size:13.5px;color:var(--mute,#B8AEA6)}.fsc .fs-vd b{color:var(--ink,#FFF4E6)}' +
      '.fsc .fs-ig{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px;border-radius:10px;background:var(--acc,#F57C00);color:var(--onacc,#1B1622);font:700 14px Inter,sans-serif;text-decoration:none}.fsc .fs-ig:hover{background:var(--acc2,#FF9A3D)}' +
      '.fsl-n{display:flex;align-items:center;gap:8px;margin-top:10px}.fsl-n button{min-width:36px;min-height:36px;border-radius:10px;border:1px solid var(--line,#352C40);background:none;color:var(--ink,#FFF4E6);font:700 16px Inter,sans-serif;cursor:pointer}' +
      '.fsl-d{display:flex;gap:6px;margin:0 4px}.fsl-d i{width:8px;height:8px;border-radius:50%;background:var(--line,#352C40)}.fsl-d i.on{background:var(--acc,#F57C00)}' +
      '.fsl-f{margin:10px 0 0;font-size:12px;color:var(--mute,#B8AEA6)}.fsc .fs-vf{margin:0 0 4px;font:700 12px Inter,sans-serif;color:#3FB27F}' +
      '.fsl-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}.fsl-g .fsc{border:1px solid var(--line,#352C40);border-radius:14px;padding:12px;background:var(--panel,#241E2D)}' +
      '#v-cards>#fslabs{order:8;width:100%}.fsr{margin:14px 0 6px}.fsr-h{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 0 10px}.fsr-h h2{margin:0;font:800 20px/1.1 "Baloo 2",sans-serif}.fsr-s{font-size:13px;color:var(--mute,#B8AEA6)}.fsr-h a{margin-left:auto;font-weight:700;font-size:14px;color:var(--acc2,#FF9A3D);text-decoration:none}' +
      '.fsr-w{position:relative}.fsr-t{display:flex;gap:18px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding-bottom:4px}.fsr-t::-webkit-scrollbar{display:none}.fsr-t:focus-visible{outline:2px solid var(--acc,#F57C00);outline-offset:4px;border-radius:8px}' +
      '.fsr-i{flex:0 0 auto;width:clamp(190px,24vw,260px);margin:0;scroll-snap-align:start;min-width:0}.fsr-ph{position:relative;display:block;aspect-ratio:3/5;border-radius:10px;overflow:hidden}.fsr-ph img{width:100%;height:100%;object-fit:contain;display:block;transition:transform .2s}.fsr-ph:hover img{transform:scale(1.02)}' +
      '.fsr-tag{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);display:flex;align-items:baseline;gap:7px;padding:4px 12px 5px;border-radius:9px;background:#fff;color:#17121D;font:800 19px/1.1 "Baloo 2",Inter,sans-serif;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,.35)}.fsr-tag small{font:700 10.5px Inter,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#C8102E}' +
      '.fsr-i figcaption{margin-top:8px;font-size:13.5px;line-height:1.35;color:var(--ink,#FFF4E6)}.fsr-i figcaption span{color:var(--mute,#B8AEA6)}.fsr-i figcaption i{font-style:normal;color:#3FB27F;font-weight:700}.fsr-by{display:block;margin-top:3px;color:var(--mute,#B8AEA6)}.fsr-by a{font-weight:700;color:var(--acc2,#FF9A3D);text-decoration:none}a.fs-pf{font-weight:700;color:var(--ink,#FFF4E6);text-decoration:underline;text-underline-offset:2px}.fsr-i figcaption a:hover{text-decoration:underline}' +
      '.fsr-a{position:absolute;top:calc(50% - 40px);z-index:2;width:40px;height:40px;border-radius:50%;border:1px solid var(--line,#352C40);background:var(--panel,#241E2D);color:var(--ink,#FFF4E6);font:700 20px Inter,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.3)}.fsr-p{left:-8px}.fsr-n{right:-8px}@media(hover:none){.fsr-a{display:none}}' +
      '@media(max-width:600px){.fsr-i{width:62vw}}' +
      '@media(prefers-reduced-motion:reduce){.fsl-t{transition:none}}@media(max-width:420px){.fsc{grid-template-columns:96px minmax(0,1fr)}.fsc .fs-ph{width:96px}}';
    document.head.appendChild(st);
  }

  function slide(s, where, showCard) {
    var h = handle(s.vendor_ig), name = esc(s.name || s.card_id), num = esc(s.number || '');
    // db/095: each vendor has one contact (Instagram DM, Whatnot or their website); older rows fall back to Instagram.
    var cu = /^https:\/\//.test(s.contact_url || '') ? s.contact_url : (h ? 'https://ig.me/m/' + h : '');
    var cl = { instagram: 'Message on Instagram', whatnot: 'Contact on Whatnot', website: 'Contact seller' }[s.contact_kind || 'instagram'] || 'Contact seller';
    var who = s.contact_label || (h ? '@' + h : '');
    var img = okImg(s.photo_url) ? '<img src="' + esc(s.photo_url) + '" alt="' + esc((s.grader || '') + ' ' + (s.grade || '') + ' ' + (s.name || '')) + '" loading="lazy" decoding="async">' : '';
    return '<article class="fsc">' +
      '<a class="fs-ph" href="' + cardUrl(s.card_id) + '" tabindex="-1" aria-hidden="true">' + img + '</a>' +
      '<div>' + (s.verified ? '<p class="fs-vf" title="PSA cert checked against this card">✓ Verified PSA cert</p>' : '') + '<h3><span class="fs-gb">' + esc((s.grader || '') + ' ' + (s.grade || '')) + '</span>' +
        (showCard === false ? name + ' <small>' + num + '</small>' : '<a href="' + cardUrl(s.card_id) + '">' + name + ' <small>' + num + '</small></a>') + '</h3>' +
      '<p class="fs-px">' + esc(money(s.price)) + '</p>' +
      (s.note ? '<p class="fs-nt">' + esc(s.note) + '</p>' : '') +
      '<p class="fs-vd">Listed by ' + vendorLink(s) + (who ? ' · ' + esc(who) : '') + '</p>' +
      (cu ? '<a class="fs-ig" href="' + esc(cu) + '" target="_blank" rel="noopener" data-fsid="' + esc(s.id) + '" data-fsw="' + where + '" aria-label="' + esc(cl + ' ' + (s.vendor_name || '')) + '">' + esc(cl) + ' ↗</a>' : '') +
      '</div></article>';
  }
  function wire(root, rows) {
    root.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-fsid]'); if (!a) return;
      var s = rows.filter(function (x) { return String(x.id) === a.getAttribute('data-fsid'); })[0];
      if (s) click(s, a.getAttribute('data-fsw'));
    });
  }

  // Homepage (David, Dec 6 2026): big slab photos in a row, no box around them, just a small "For sale" tag and
  // price on each photo and one short line under it. Scrolls sideways when there are more than fit; arrows on desktop.
  function homeRow(rows) {
    if (!rows.length) return;
    css();
    car.className = 'fsr'; car.setAttribute('aria-label', 'Slabs for sale');
    car.innerHTML = '<div class="fsr-h"><h2>Slabs for sale</h2><span class="fsr-s">from trusted vendors</span><a href="/slabs/">See all ' + rows.length + ' →</a></div>' +
      '<div class="fsr-w"><button type="button" class="fsr-a fsr-p" data-fsp aria-label="Previous slabs" hidden>‹</button><div class="fsr-t" tabindex="0">' +
      rows.map(function (s) {
        var h = handle(s.vendor_ig), cu = /^https:\/\//.test(s.contact_url || '') ? s.contact_url : (h ? 'https://ig.me/m/' + h : ''),
          slab = esc((s.grader || '') + ' ' + (s.grade || '')), name = esc(s.name || s.card_id), num = esc(s.number || '');
        return '<figure class="fsr-i"><a class="fsr-ph" href="' + cardUrl(s.card_id) + '">' +
          (okImg(s.photo_url) ? '<img src="' + esc(s.photo_url) + '" alt="' + slab + ' ' + name + ' ' + num + '" loading="lazy" decoding="async">' : '') +
          '<span class="fsr-tag"><small>For sale</small>' + esc(money(s.price)) + '</span></a>' +
          '<figcaption><b>' + slab + '</b> ' + name + ' <span>' + num + '</span>' + (s.verified ? ' <i title="PSA cert checked">✓</i>' : '') +
          '<span class="fsr-by">' + vendorLink(s) + (cu ? ' · <a href="' + esc(cu) + '" target="_blank" rel="noopener" data-fsid="' + esc(s.id) + '" data-fsw="home">Message to buy ↗</a>' : '') + '</span>' +
          '</figcaption></figure>';
      }).join('') + '</div><button type="button" class="fsr-a fsr-n" data-fsn aria-label="More slabs" hidden>›</button></div>' +
      '<p class="fsl-f">' + esc(NOTE) + '</p>';
    car.hidden = false;
    var t = car.querySelector('.fsr-t'), p = car.querySelector('[data-fsp]'), nx = car.querySelector('[data-fsn]');
    function arrows() { var more = t.scrollWidth > t.clientWidth + 4; p.hidden = !more || t.scrollLeft < 4; nx.hidden = !more || t.scrollLeft + t.clientWidth > t.scrollWidth - 4; }
    function step(d) { t.scrollBy({ left: d * t.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    p.onclick = function () { step(-1); }; nx.onclick = function () { step(1); };
    t.addEventListener('scroll', arrows, { passive: true }); addEventListener('resize', arrows);
    t.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') { e.preventDefault(); step(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); } });
    [].forEach.call(t.querySelectorAll('img'), function (im) { im.addEventListener('load', arrows); });
    arrows(); wire(car, rows);
  }

  function grid(rows) {
    css();
    all.innerHTML = rows.length ? '<div class="fsl-g">' + rows.map(function (s) { return slide(s, 'slabs'); }).join('') + '</div><p class="fsl-f">' + esc(NOTE) + '</p>'
      : '<p class="mt">No featured slabs right now. Check back soon.</p>';
    wire(all, rows);
  }

  function cardPage(rows) {
    if (!rows.length) return;
    css();
    cardBox.classList.add('fsl'); cardBox.innerHTML = '<div class="fsl-h"><h2>Featured slab' + (rows.length > 1 ? 's' : '') + ' for sale</h2><a href="/slabs/">All featured slabs →</a></div>' +
      rows.map(function (s) { return slide(s, 'card', false); }).join('<hr style="border:0;border-top:1px solid var(--line,#352C40);margin:12px 0">') +
      '<p class="fsl-f">' + esc(NOTE) + '</p>';
    cardBox.hidden = false; wire(cardBox, rows);
  }

  var arg = cardBox && !car && !all ? { p_card_id: cardBox.getAttribute('data-fslab-card') } : {};
  fetch(SUPA + '/rest/v1/rpc/featured_slabs_live', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(arg) })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (rows) {
      rows = rows || [];
      if (car) homeRow(rows);
      if (all) grid(rows);
      if (cardBox) cardPage(rows.filter(function (s) { return s.card_id === cardBox.getAttribute('data-fslab-card'); }));
    }).catch(function () { if (all) all.innerHTML = '<p class="mt">Could not load slabs. Refresh to try again.</p>'; });
})();
