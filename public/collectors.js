/* jonin.cards /collectors/: browse every member who shares their profile (David, 2026-12-12).
   Reads collectors_directory() (db/118): a snapshot refreshed every 10 minutes by pg_cron.
   Each card: picture, name, special title, Club badge, favorite character, cards owned, % of all cards, slabs (only if
   they show slabs), and their 4 best cards. Sort: most cards (default), most slabs, most scrolls, newest.
   Profiles with no cards or shown slabs yet always go at the bottom (David's call). PLACEHOLDERS: sort list, "best cards" rule (db/118). */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var THEMEF = ['naruto', 'sasuke', 'itachi', 'kakashi', 'gaara', 'hinata', 'sakura', 'rock-lee'];
  var GEM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h11l4 5.2L12 20.8 2.5 8.7z M2.5 8.7h19 M9 3.5 7.6 8.7 12 20.8l4.4-12.1L15 3.5"/></svg>';
  var STAR = '<svg class="jstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.5l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>';
  var SORTS = [['cards', 'Most cards'], ['slabs', 'Most slabs'], ['xp', 'Most scrolls'], ['new', 'Newest members']];
  var css = document.createElement('style');
  css.textContent =
    '.clbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px}.clbar label{font-size:14px;opacity:.8}' +
    '.clbar select{font:600 14px Inter,sans-serif;padding:7px 10px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:inherit}' +
    '.clbar .cln{margin-left:auto;font-size:14px;opacity:.7}' +
    '.clg{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;margin:0 0 18px}' +
    '.clc{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--line);border-radius:14px;background:var(--panel);color:inherit;text-decoration:none;transition:transform .15s,border-color .15s}' +
    '.clc:hover{transform:translateY(-2px);border-color:var(--acc)}' +
    '.clh{display:flex;align-items:center;gap:10px;min-width:0}' +
    '.cla{flex:none;width:48px;height:48px;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.08);font:800 20px "Baloo 2",sans-serif}' +
    '.cla img{width:100%;height:100%;object-fit:cover}.cla.founding{box-shadow:0 0 0 3px #F2C14E}.cla.premium{box-shadow:0 0 0 3px #E2553B}' +
    '.clw{min-width:0}.clw b{display:block;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.clw small{display:flex;flex-wrap:wrap;gap:4px;align-items:center;font-size:12px;opacity:.85;margin-top:3px}.clw .ptitle{margin-left:0}' +
    '.clst{display:flex;gap:14px;font-size:13px}.clst span{display:grid}.clst em{font:800 18px/1.1 "Baloo 2",sans-serif;font-style:normal}' +
    '.cltop{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.cltop i{aspect-ratio:5/7;border-radius:6px;overflow:hidden;background:rgba(255,255,255,.05)}' +
    '.cltop img{width:100%;height:100%;object-fit:cover;display:block}' +
    '.clc.empty .clst,.clc.empty .cltop{display:none}.cle{font-size:13px;opacity:.65}' +
    '.clsep{grid-column:1/-1;margin:8px 0 0;font-size:14px;opacity:.7}';
  document.head.appendChild(css);

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function avSrc(sl, a) { if (!sl) return ''; if (a === 'portrait' && THEMEF.indexOf(sl) > -1) return '/theme-faces/' + sl + '.webp'; if (a === 'action') return '/char-art/' + sl + '.webp'; return '/chars/' + sl + '.webp'; }
  function okImg(u) { return /^https:\/\/(img\.jonin\.cards|cfzpayanhvvqtkuqfgof\.supabase\.co)\//.test(u || ''); }
  var NAMES = {};
  function has(c) { return (c.cards || 0) + (c.slabs || 0) > 0 ? 1 : 0; }

  function card(c, total) {
    var src = avSrc(c.fav, c.avatar), name = esc(c.handle || 'Collector');
    var pic = src ? '<img src="' + esc(src) + '" alt="" width="48" height="48" loading="lazy">' : esc((c.handle || '?').charAt(0).toUpperCase());
    var tags = (c.title ? '<span class="ptitle sm">' + GEM + ' ' + esc(c.title) + '</span>' : '') +
      (c.badge ? '<span>' + STAR + ' ' + (c.badge === 'founding' ? 'Founding member' : 'Club member') + '</span>' : '') +
      (c.fav ? '<span>♥ ' + esc(NAMES[c.fav] || c.fav) + '</span>' : '');
    var pct = total ? Math.round(c.cards / total * 1000) / 10 : 0;
    var top = (c.top || []).map(function (t) { return '<i>' + (okImg(t.img) ? '<img src="' + esc(t.img) + '" alt="" loading="lazy" decoding="async">' : '') + '</i>'; }).join('');
    return '<a class="clc' + (has(c) ? '' : ' empty') + '" href="/u/' + encodeURIComponent(c.slug) + '/">' +
      '<div class="clh"><span class="cla ' + (c.badge || '') + '">' + pic + '</span><span class="clw"><b>' + name + '</b>' + (tags ? '<small>' + tags + '</small>' : '') + '</span></div>' +
      '<div class="clst"><span><em>' + (c.cards || 0) + '</em>cards</span><span><em>' + pct + '%</em>of all cards</span>' +
        (c.slabs != null ? '<span><em>' + c.slabs + '</em>' + (c.slabs === 1 ? 'slab' : 'slabs') + '</span>' : '') + '</div>' +
      (top ? '<div class="cltop">' + top + '</div>' : '') +
      (has(c) ? '' : '<p class="cle">No cards added yet</p>') + '</a>';
  }

  var box = document.getElementById('clx'), D = null, SORT = 'cards';
  function sorted() {
    var f = { cards: function (c) { return c.cards || 0; }, slabs: function (c) { return c.slabs || 0; }, xp: function (c) { return c.xp || 0; }, 'new': function (c) { return Date.parse(c.joined) || 0; } }[SORT];
    return D.collectors.slice().sort(function (a, b) { return (has(b) - has(a)) || (f(b) - f(a)) || (b.cards - a.cards) || String(a.handle).localeCompare(String(b.handle)); });
  }
  function render() {
    var list = sorted(), withCards = list.filter(has).length;
    var html = list.map(function (c, i) { return (i === withCards && i > 0 ? '<p class="clsep">Just getting started</p>' : '') + card(c, D.total_cards); }).join('');
    box.innerHTML = '<div class="clbar"><label for="clsort">Sort by</label><select id="clsort">' +
      SORTS.map(function (s) { return '<option value="' + s[0] + '"' + (s[0] === SORT ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') +
      '</select><span class="cln">' + list.length + ' collectors</span></div>' + (list.length ? '<div class="clg">' + html + '</div>' : '<p class="mt">No shared profiles yet.</p>');
    box.querySelector('#clsort').onchange = function () { SORT = this.value; try { history.replaceState(null, '', SORT === 'cards' ? location.pathname : '#sort=' + SORT); } catch (_) {} render(); };
  }
  var m = /sort=(\w+)/.exec(location.hash); if (m && SORTS.some(function (s) { return s[0] === m[1]; })) SORT = m[1];
  Promise.all([
    fetch(SUPA + '/rest/v1/rpc/collectors_directory', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: '{}' }).then(function (r) { if (!r.ok) throw r.status; return r.json(); }),
    fetch('/chars.json').then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })
  ]).then(function (x) {
    (x[1] || []).forEach(function (c) { NAMES[c.slug] = c.label; });
    D = x[0] || { collectors: [] }; D.collectors = D.collectors || []; render();
  }).catch(function () { box.innerHTML = '<p class="mt">Collectors couldn’t load. Try again in a minute.</p>'; });
})();
