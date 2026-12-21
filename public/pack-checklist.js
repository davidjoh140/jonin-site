/* Pack checklist (/sealed/checklist/, David Dec 21 2026): every booster pack and blister pack art as one spot. Tap a pack
   to mark it as yours, tap again to undo. Two tabs, each with its own progress.
   Saved in collection_sealed (edition ''), the same rows as /sealed/ and the product pages, so both always agree.
   Signed out: kept on this device (jonin_guest_sealed_v1 = {product_id: qty}) and moved into the account at the next
   sign-in, here or on the homepage (mergeGuestSealed in home.js). A pack already in the account keeps the larger count. */
(function () {
  'use strict';
  var root = document.getElementById('packck'); if (!root) return;
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.min.js', GK = 'jonin_guest_sealed_v1';
  var tiles = [].slice.call(root.querySelectorAll('.ck-i')), tabs = [].slice.call(root.querySelectorAll('[data-tab]'));
  var $ = function (s) { return root.querySelector(s); };
  var have = {}, sb = null, me = null, ready = false, chain = {}, tab = 'booster_pack', show = 'all';

  function guestRead() { try { var g = JSON.parse(localStorage.getItem(GK) || '{}'); return g && typeof g === 'object' ? g : {}; } catch (_) { return {}; } }
  function guestWrite() {
    var g = {}; Object.keys(have).forEach(function (k) { if (have[k] > 0) g[k] = have[k]; });
    try { if (Object.keys(g).length) localStorage.setItem(GK, JSON.stringify(g)); else localStorage.removeItem(GK); return true; } catch (_) { return false; }
  }
  function signedIn() { try { for (var i = 0; i < localStorage.length; i++) if (/^sb-.*-auth-token$/.test(localStorage.key(i))) return true; } catch (_) {} return false; }
  function label(t) { return t.querySelector('.ck-n').textContent + ', ' + t.querySelector('.ck-s').textContent; }

  function paintTile(t) {
    var q = have[t.dataset.id] || 0, b = t.querySelector('.ck-t');
    t.classList.toggle('own', q > 0); b.setAttribute('aria-pressed', String(q > 0));
    t.querySelector('.ck-ok').textContent = q > 1 ? '×' + q : '✓'; t.querySelector('.ck-q b').textContent = '×' + q;
  }
  function counts(k) { var own = 0, n = 0; tiles.forEach(function (t) { if (t.dataset.kind !== k) return; n++; if (have[t.dataset.id] > 0) own++; }); return [own, n]; }
  function paintHead() {
    var c = counts(tab), p = c[1] ? Math.floor(c[0] * 100 / c[1]) : 0;
    $('.ck-pct').textContent = p + '%';
    $('.ck-cnt').textContent = c[0] + ' of ' + c[1] + (tab === 'booster_pack' ? ' booster packs' : ' blister packs');
    $('.ck-bar i').style.width = p + '%'; $('.ck-bar').setAttribute('aria-valuenow', p);
    tabs.forEach(function (b) { var k = counts(b.dataset.tab); b.setAttribute('aria-pressed', String(b.dataset.tab === tab)); b.querySelector('span').textContent = k[0] + '/' + k[1]; });
    var any = Object.keys(have).some(function (k) { return have[k] > 0; });
    $('.ck-guest').hidden = !(ready && !me && any);
  }
  function filter() {   // only on a tab or All/Need switch, so a pack doesn't vanish under your finger as you tap it
    var n = 0;
    tiles.forEach(function (t) { var own = have[t.dataset.id] > 0, ok = t.dataset.kind === tab && (show === 'all' || !own); t.hidden = !ok; if (ok) n++; });
    [].forEach.call(root.querySelectorAll('[data-show]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.show === show)); });
    $('.ck-empty').hidden = n > 0;
  }
  function all() { tiles.forEach(paintTile); paintHead(); filter(); }

  function toast(msg, undo) {
    [].forEach.call(document.querySelectorAll('.ck-toast'), function (x) { x.remove(); });
    var t = document.createElement('div'); t.className = 'ck-toast'; t.setAttribute('role', 'status');
    var s = document.createElement('span'); s.textContent = msg; t.appendChild(s);
    if (undo) { var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Undo'; b.onclick = function () { t.remove(); undo(); }; t.appendChild(b); }
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 5000);
  }
  function write(id, q) {
    var r = q > 0 ? sb.from('collection_sealed').upsert({ user_id: me, product_id: id, kind: 'have', qty: q, edition: '', updated_at: new Date().toISOString() })
      : sb.from('collection_sealed').delete().match({ user_id: me, product_id: id, kind: 'have', edition: '' });
    return r.then(function (x) { if (x.error) throw x.error; });
  }
  // Taps on one pack save one after another, so quick on/off taps can't land out of order.
  function set(t, q) {
    var id = t.dataset.id, was = have[id] || 0; q = Math.max(0, Math.min(999, q)); if (q === was) return;
    have[id] = q; paintTile(t); paintHead();
    if (!me) { if (!guestWrite()) toast("This browser is blocking saves. Sign up to keep your packs."); return; }
    chain[id] = (chain[id] || Promise.resolve()).then(function () { return write(id, q); }).catch(function () {
      if (have[id] === q) { have[id] = was; paintTile(t); paintHead(); }
      toast("Couldn't save that. Check your connection and try again.");
    });
  }
  root.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; try { history.replaceState(null, '', tab === 'blister_pack' ? '#blisters' : location.pathname); } catch (_) {} filter(); paintHead(); return; }
    if (b.dataset.show) { show = b.dataset.show; filter(); return; }
    var t = b.closest('.ck-i'); if (!t || !ready) return;
    var q = have[t.dataset.id] || 0;
    if (b.dataset.d) return set(t, q + +b.dataset.d);
    if (!b.classList.contains('ck-t')) return;
    if (!q) return set(t, 1);
    set(t, 0); if (q > 1) toast('Removed all ' + q + ': ' + label(t), function () { set(t, q); });
  });

  function guest() { me = null; have = guestRead(); ready = true; all(); }
  function load() {
    sb = window.supabase.createClient(SUPA, KEY);
    return sb.auth.getSession().then(function (r) {
      var s = r.data && r.data.session; if (!s) return guest();
      return sb.from('collection_sealed').select('product_id,qty').eq('kind', 'have').then(function (q) {
        if (q.error) throw q.error;
        me = s.user.id; have = {};
        (q.data || []).forEach(function (x) { have[x.product_id] = (have[x.product_id] || 0) + x.qty; });
        var g = guestRead(), ids = Object.keys(g).filter(function (id) { return g[id] > (have[id] || 0); });
        ready = true;
        if (!Object.keys(g).length) return all();
        return Promise.all(ids.map(function (id) { return write(id, g[id]).then(function () { have[id] = g[id]; }); })).then(function () {
          try { localStorage.removeItem(GK); } catch (_) {}
          all(); if (ids.length) toast('Saved ' + ids.length + (ids.length === 1 ? ' pack' : ' packs') + ' from this device to your account.');
        }).catch(function () { all(); toast("Couldn't move this device's packs to your account yet. Reload to try again."); });
      });
    }).catch(function () { $('.ck-err').hidden = false; });   // signed in but unreachable: don't take taps we can't save
  }
  if (location.hash === '#blisters') tab = 'blister_pack';
  all();
  if (!signedIn()) guest();
  else if (window.supabase) load();
  else { var s = document.createElement('script'); s.src = LIB; s.onload = load; s.onerror = function () { $('.ck-err').hidden = false; }; document.head.appendChild(s); }
})();
