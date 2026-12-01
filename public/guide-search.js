/* Homepage search hint: when a search names a collecting topic ("diamond foil", "1st edition", "rarity", "alt art"),
   show a one-line link to the collector guide that explains it, above the card results. Matches only the guides'
   tags and short names (from /articles/search.json, published guides only), never card names, so plain card searches
   are untouched. Loaded on the homepage only; the card search itself lives in home.js and is not changed. */
(function () {
  var q = document.getElementById('q'), grid = document.getElementById('grid');
  if (!q || !grid) return;
  var idx = null, loading = false, bar = null, t;
  function norm(s) { return (s || '').toLowerCase().replace(/first/g, '1st').replace(/[’']/g, '').replace(/\s+/g, ' ').trim(); }
  function hits(v) {
    if (!idx || v.length < 3) return [];
    return idx.filter(function (g) {
      return g.k.some(function (k) {
        k = norm(k);
        return k === v || (v.length >= 4 && k.indexOf(v) === 0) || (k.length >= 4 && v.indexOf(k) >= 0);
      });
    }).slice(0, 2);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function paint() {
    var v = norm(q.value), hs = hits(v);
    if (!hs.length) { if (bar) bar.hidden = true; return; }
    if (!bar) {
      bar = document.createElement('p');
      bar.className = 'mt gsugg';
      bar.style.cssText = 'margin:0 0 10px;padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--panel)';
      grid.parentNode.insertBefore(bar, grid);
    }
    bar.innerHTML = '📘 Collector guide: ' + hs.map(function (g) {
      return '<a href="' + esc(g.u) + '" data-jt="guide-search-click" data-jt-to="' + esc(g.u) + '">' + esc(g.t) + ' →</a>';
    }).join(' · ');
    bar.hidden = false;
  }
  function load() {
    if (idx || loading) return; loading = true;
    fetch('/articles/search.json').then(function (r) { return r.ok ? r.json() : []; })
      .then(function (d) { idx = Array.isArray(d) ? d : []; paint(); }).catch(function () { idx = []; });
  }
  q.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { if (norm(q.value).length >= 3) load(); paint(); }, 150); });
  if (norm(q.value).length >= 3) load();
})();
