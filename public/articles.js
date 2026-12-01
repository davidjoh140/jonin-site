/* Articles (/articles/ and article pages). Everything here is an enhancement: the pages work without it.
   - "In this article": highlights the section being read; on phones, closes the box after a link is tapped.
   - Directory filter box (only rendered once there are enough articles): filters the list as you type.
   - Analytics through the site's jtrack() (theme.js, Umami): which kind of page readers go to from an article
     (card, set, sealed, ranking, another article...) and whether they reach the end. No personal data. */
(function () {
  var page = document.querySelector('.apage');
  if (!page) return;
  var slug = page.getAttribute('data-article') || '';
  function track(n, p) { if (window.jtrack) window.jtrack(n, p); }

  // ---- table of contents ----
  var toc = document.getElementById('toc');
  if (toc) {
    var links = [].slice.call(toc.querySelectorAll('a[href^="#"]'));
    var map = {};
    links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    toc.addEventListener('click', function (e) {
      if (e.target.closest('a') && !matchMedia('(min-width:1001px)').matches) toc.open = false;
    });
    if ('IntersectionObserver' in window) {
      var on = null;
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (x) {
          if (!x.isIntersecting) return;
          var a = map[x.target.id];
          if (a && a !== on) { if (on) { on.classList.remove('on'); on.removeAttribute('aria-current'); } on = a; a.classList.add('on'); a.setAttribute('aria-current', 'true'); }
        });
      }, { rootMargin: '0px 0px -70% 0px' });
      Object.keys(map).forEach(function (id) { var h = document.getElementById(id); if (h) io.observe(h); });
    }
  }

  // ---- directory filter ----
  var box = document.getElementById('afilter');
  if (box) {
    var rows = [].slice.call(page.querySelectorAll('.arow[data-s]'));
    var out = document.getElementById('afilter-n');
    var t;
    box.addEventListener('input', function () {
      clearTimeout(t);
      t = setTimeout(function () {
        var ws = box.value.toLowerCase().trim().split(/\s+/).filter(Boolean), n = 0;
        rows.forEach(function (r) {
          var hit = ws.every(function (w) { return r.getAttribute('data-s').indexOf(w) >= 0; });
          r.hidden = !hit; if (hit) n++;
        });
        page.querySelectorAll('.ahub-cat').forEach(function (s) { s.hidden = !s.querySelector('.arow:not([hidden])'); });
        out.textContent = ws.length ? (n ? n + ' article' + (n === 1 ? '' : 's') + ' match' : 'No articles match. Try fewer words.') : '';
        if (ws.length && box.value.length >= 3) { clearTimeout(box._jt); box._jt = setTimeout(function () { track('article-search', { term: box.value.slice(0, 60), results: n }); }, 1200); }
      }, 80);
    });
  }

  // ---- analytics ----
  function kind(h) {
    if (/^\/card\//.test(h)) return 'card';
    if (/^\/set\//.test(h) || h === '/sets/') return 'set';
    if (/^\/sealed\//.test(h)) return 'sealed';
    if (/^\/articles\//.test(h)) return 'article';
    if (/^\/character\/[^/]+\/most-(valuable|popular)\//.test(h) || /^\/(most-valuable|most-popular|lists)\//.test(h)) return 'ranking';
    if (/^\/character\//.test(h)) return 'character';
    if (/^\/(price-guide|what-are-my-naruto-cards-worth|year)\//.test(h)) return 'prices';
    if (/^\/(#|$)/.test(h)) return 'cards';
    if (/^\/news\//.test(h)) return 'news';
    return '';
  }
  page.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="/"]');
    if (!a || a.closest('#toc')) return;
    var to = kind(a.getAttribute('href'));
    if (!to) return;   // /club/ and eBay links are already counted site-wide by theme.js
    var z = a.closest('[data-az]');
    track(slug ? 'article-link' : 'articles-hub-link', { article: slug || 'hub', to: to, zone: z ? z.getAttribute('data-az') : 'body' });
  });
  var end = document.getElementById('corrections');
  if (slug && end && 'IntersectionObserver' in window) {
    var eo = new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) { eo.disconnect(); track('article-end', { article: slug }); }
    });
    eo.observe(end);
  }
})();
