// /lists/ "Browse by Character" (lists_build.py). Every character list is already a plain link in the HTML; this only
// (1) switches which list each character card opens (Most valuable / Most popular), without changing the page URL, and
// (2) folds the grid to the first few characters behind a "View all" button.
(function () {
  var grid = document.querySelector('.lhchars');
  if (!grid) return;
  var tog = document.querySelector('.lhtog');
  var names = { mv: 'Most valuable', pop: 'Most popular' };

  function setMode(mode) {
    grid.setAttribute('data-mode', mode);
    grid.querySelectorAll('.lhcm').forEach(function (a) {
      a.href = a.getAttribute('data-' + mode);
      var li = a.closest('.lhc');
      var has = !li.classList.contains(mode === 'mv' ? 'nomv' : 'nopop');
      a.setAttribute('aria-label', has ? names[mode] + ' ' + a.textContent + ' cards' : a.textContent + ': all cards');
    });
    tog.querySelectorAll('button').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-mode') === mode ? 'true' : 'false');
    });
  }

  if (tog) {
    tog.hidden = false;
    tog.addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-mode]');
      if (b) setMode(b.getAttribute('data-mode'));
    });
    setMode('mv');
  }

  var all = document.querySelector('.lhall');
  if (all) {
    var btn = all.querySelector('button');
    var label = btn.textContent;
    grid.classList.add('clamp');
    all.hidden = false;
    btn.addEventListener('click', function () {
      var open = grid.classList.toggle('clamp') === false;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? 'Show fewer characters' : label;
      if (!open) grid.scrollIntoView({ block: 'start' });
    });
  }
})();
