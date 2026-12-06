/* Featured vendor slabs (David, Dec 5 2026; db/094_featured_slabs.sql).
   A few big slabs from vendors David trusts, added by hand in /admin/ → Featured slabs. Buyers contact the vendor
   directly (Instagram, Whatnot or their site; db/095); Jonin isn't part of the sale and only counts clicks (site_events kind 'featured-slab-click',
   term = slab id) so David can show vendors it works.

   Fills whichever of these is on the page:
     #fslabs            homepage carousel: one slab at a time, flips every FLIP_MS, arrows + dots, "See all available"
     #fslabs-all        /slabs/ page: every live slab
     [data-fslab-card]  card page box: live slabs of that card (data-fslab-card="<set>:<number>")
   Each stays hidden when there's nothing to show. PLACEHOLDER wording and FLIP_MS. */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var FLIP_MS = 5000;
  var NOTE = 'Sold by trusted vendors, not Jonin. You deal with the seller directly.';
  var car = document.getElementById('fslabs'), all = document.getElementById('fslabs-all'), cardBox = document.querySelector('[data-fslab-card]');
  if (!car && !all && !cardBox) return;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return n == null || n === '' ? 'Ask' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
  function handle(h) { return String(h || '').replace(/^@/, '').replace(/[^A-Za-z0-9._]/g, ''); }
  function cardUrl(id) { return '/card/' + encodeURIComponent(String(id).toLowerCase().replace(':', '-')) + '/'; }
  function okImg(u) { return /^https:\/\//.test(u || ''); }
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
      '<p class="fs-vd">Listed by <b>' + esc(s.vendor_name) + '</b>' + (who ? ' · ' + esc(who) : '') + '</p>' +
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

  function carousel(rows) {
    if (!rows.length) return;
    css();
    var n = rows.length, i = 0, timer = 0;
    car.className = 'fsl'; car.setAttribute('aria-roledescription', 'carousel'); car.setAttribute('aria-label', 'Featured slabs for sale');
    car.innerHTML = '<div class="fsl-h"><h2>Featured slabs for sale</h2><a href="/slabs/">See all ' + n + ' available →</a></div>' +
      '<div class="fsl-v"><div class="fsl-t">' + rows.map(function (s) { return slide(s, 'home'); }).join('') + '</div></div>' +
      (n > 1 ? '<div class="fsl-n"><button type="button" data-fsp aria-label="Previous slab">‹</button><span class="fsl-d" aria-hidden="true">' +
        rows.map(function (_, j) { return '<i' + (j ? '' : ' class="on"') + '></i>'; }).join('') + '</span><button type="button" data-fsn aria-label="Next slab">›</button></div>' : '') +
      '<p class="fsl-f">' + esc(NOTE) + '</p>';
    car.hidden = false;
    var track = car.querySelector('.fsl-t'), dots = car.querySelectorAll('.fsl-d i'), slides = car.querySelectorAll('.fsc');
    function go(k) {
      i = (k + n) % n; track.style.transform = 'translateX(' + (-100 * i) + '%)';
      [].forEach.call(dots, function (d, j) { d.classList.toggle('on', j === i); });
      [].forEach.call(slides, function (sl, j) { sl.setAttribute('aria-hidden', j === i ? 'false' : 'true'); [].forEach.call(sl.querySelectorAll('a'), function (a) { a.tabIndex = j === i ? 0 : -1; }); });
    }
    function play() { stop(); if (n > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setInterval(function () { if (!document.hidden) go(i + 1); }, FLIP_MS); }
    function stop() { if (timer) clearInterval(timer); timer = 0; }
    var p = car.querySelector('[data-fsp]'), nx = car.querySelector('[data-fsn]');
    if (p) p.onclick = function () { go(i - 1); play(); };
    if (nx) nx.onclick = function () { go(i + 1); play(); };
    car.addEventListener('mouseenter', stop); car.addEventListener('mouseleave', play);
    car.addEventListener('focusin', stop); car.addEventListener('focusout', play);
    var x0 = null;   // swipe on phones
    car.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; stop(); }, { passive: true });
    car.addEventListener('touchend', function (e) { if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40) go(i + (dx < 0 ? 1 : -1)); play(); });
    go(0); play(); wire(car, rows);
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
      if (car) carousel(rows);
      if (all) grid(rows);
      if (cardBox) cardPage(rows.filter(function (s) { return s.card_id === cardBox.getAttribute('data-fslab-card'); }));
    }).catch(function () { if (all) all.innerHTML = '<p class="mt">Could not load slabs. Refresh to try again.</p>'; });
})();
