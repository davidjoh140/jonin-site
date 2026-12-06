/* Sealed alert box on /sealed/<item>/ pages (David, 2026-12-02; db/081). Jonin Club members turn on an alert for this
   sealed product and get a ping (site inbox, Discord DM and/or email, same settings as card alerts) when a new eBay
   listing matches. Options: this art / any art (only when the product is one art of a pack, blister or deck),
   edition, Buy It Now / auction / offers, price range, and whether listings that don't say the art or edition still
   alert (on by default, David). Sealed listings are checked about hourly (collect_sales.py).
   RPCs: my_alert_prefs, my_sealed_alert_for, my_sealed_alert_save, my_sealed_alert_delete.
   PLACEHOLDER copy throughout for David to edit. */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var box = document.getElementById('salert');
  if (!box) return;
  var D = box.dataset, PID = D.product, PAR = D.parent || '', WORD = D.word || 'art';
  var sb, A = null, open = false, busy = false;
  var EDS = ['1st Edition', 'Unlimited'], FMTS = [['BIN', 'Buy It Now'], ['AUCTION', 'Auction'], ['OFFER', 'Accepts offers']];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return n == null || n === '' ? '' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  var HEAD = '<p class="sct">🔔 Alerts</p>';

  function guest() {
    box.innerHTML = HEAD + '<p class="mt">Get pinged the moment one is listed on eBay. Alerts are free with a Jonin account. ' +
      '<a href="/#signup" data-jt="signup-click" data-jt-from="sealed-alert">Sign up free</a> or <a href="/#signin">sign in</a>.</p>';
  }
  function notClub() {
    box.innerHTML = HEAD + '<p class="mt">Get pinged on the site, by Discord DM or by email the moment this is listed. ' +
      'Alerts are part of Jonin Club, free with your account. <a href="/club/" data-jt="club-click" data-jt-from="sealed-alert">See Jonin Club →</a></p>';
  }
  function summary(a) {
    var p = [];
    if (PAR) p.push(a.any_art ? 'Any ' + WORD : 'This ' + WORD + ' only');
    p.push(a.editions && a.editions.length ? a.editions.join(' / ') : 'Any edition');
    if (a.formats && a.formats.length) p.push(a.formats.map(function (f) { return { BIN: 'Buy It Now', AUCTION: 'Auction', OFFER: 'Offers' }[f]; }).join(' / '));
    if (a.min_price != null && a.max_price != null) p.push(money(a.min_price) + '–' + money(a.max_price));
    else if (a.max_price != null) p.push('Up to ' + money(a.max_price));
    else if (a.min_price != null) p.push(money(a.min_price) + ' and up');
    return p.join(' · ');
  }
  function chip(g, v, l, on) { return '<button type="button" class="sa-chip" data-g="' + g + '" data-v="' + esc(v) + '" aria-pressed="' + !!on + '">' + esc(l) + '</button>'; }
  function paint(msg) {
    var a = A, h = HEAD;
    if (a && !open) {
      h += '<p class="mt"><b>' + (a.active ? '<span class="sa-on">● On</span>' : '<span class="sa-off">● Paused</span>') + '</b> · ' + esc(summary(a)) + '</p>' +
        '<div class="scrow sa-row"><button type="button" class="scw" data-act="edit">Edit</button>' +
        '<button type="button" class="scw" data-act="tog">' + (a.active ? 'Pause' : 'Resume') + '</button>' +
        '<button type="button" class="scw" data-act="del">Delete</button>' +
        '<a class="scw" href="/alerts/">My alerts</a></div>';
    } else if (!open) {
      h += '<p class="mt">Get pinged on the site, by Discord DM or by email when a new eBay listing for this shows up.</p>' +
        '<div class="scrow sa-row"><button type="button" class="scw on" data-act="new">🔔 Alert me</button></div>';
    } else {
      var f = a || { editions: [], formats: [], any_art: false, include_unknown: true };
      h += (PAR ? '<p class="sa-lbl">Which ' + WORD + '</p><div class="sa-chips" data-one="1">' + chip('art', 'one', 'This ' + WORD + ' only', !f.any_art) + chip('art', 'any', 'Any ' + WORD, f.any_art) + '</div>' : '') +
        '<p class="sa-lbl">Edition</p><div class="sa-chips">' + EDS.map(function (e) { return chip('ed', e, e, (f.editions || []).indexOf(e) > -1); }).join('') + '</div>' +
        '<p class="sa-lbl">Listing type</p><div class="sa-chips">' + FMTS.map(function (x) { return chip('fmt', x[0], x[1], (f.formats || []).indexOf(x[0]) > -1); }).join('') + '</div>' +
        '<p class="sa-lbl">Price</p><div class="scrow"><input id="sa-min" type="number" min="0" step="1" inputmode="decimal" placeholder="Min $" aria-label="Lowest price" value="' + esc(f.min_price == null ? '' : f.min_price) + '">' +
        '<span>to</span><input id="sa-max" type="number" min="0" step="1" inputmode="decimal" placeholder="Max $" aria-label="Highest price" value="' + esc(f.max_price == null ? '' : f.max_price) + '"></div>' +
        '<label class="sa-unk"><input type="checkbox" id="sa-unk"' + (f.include_unknown !== false ? ' checked' : '') + '> Also alert me when a listing doesn’t say the ' + (PAR ? WORD + ' or ' : '') + 'edition</label>' +
        '<p class="mt">Nothing picked means any. New listings are checked about every hour.</p>' +
        '<div class="scrow sa-row"><button type="button" class="scw on" data-act="save">' + (a ? 'Save' : 'Turn on alert') + '</button><button type="button" class="scw" data-act="cancel">Cancel</button></div>';
    }
    box.innerHTML = h + '<p class="mt scmsg" aria-live="polite">' + esc(msg || '') + '</p>';
  }
  function picked(g) { return [].slice.call(box.querySelectorAll('[data-g="' + g + '"][aria-pressed=true]')).map(function (b) { return b.dataset.v; }); }
  function load() {
    return sb.rpc('my_sealed_alert_for', { p_product: PID }).then(function (r) { if (r.error) throw r.error; A = r.data || null; });
  }
  function done(msg, ev) { return load().then(function () { open = false; paint(msg); if (ev && window.jtrack) jtrack(ev, { product: PID }); }); }
  function fail(e) { paint((e && e.message) || 'Couldn’t save. Try again.'); }
  box.addEventListener('click', function (e) {
    var c = e.target.closest('.sa-chip');
    if (c) {
      var grp = c.parentNode;
      if (grp.dataset.one) grp.querySelectorAll('.sa-chip').forEach(function (x) { x.setAttribute('aria-pressed', x === c); });
      else c.setAttribute('aria-pressed', c.getAttribute('aria-pressed') !== 'true');
      return;
    }
    var b = e.target.closest('button[data-act]'); if (!b || busy) return;
    var act = b.dataset.act;
    if (act === 'new' || act === 'edit') { open = true; return paint(); }
    if (act === 'cancel') { open = false; return paint(); }
    busy = true;
    var job;
    if (act === 'save') {
      var any = PAR && picked('art')[0] === 'any';
      job = sb.rpc('my_sealed_alert_save', { p: {
        id: A ? A.id : null, product_id: any ? PAR : PID, active: A ? A.active : true,
        editions: picked('ed'), formats: picked('fmt'),
        min_price: box.querySelector('#sa-min').value, max_price: box.querySelector('#sa-max').value,
        include_unknown: box.querySelector('#sa-unk').checked } })
        .then(function (r) { if (r.error) throw r.error; return done(A ? 'Alert saved.' : 'Alert on. We’ll ping you when one is listed.', A ? 'sealed-alert-edit' : 'sealed-alert-create'); });
    } else if (act === 'tog') {
      job = sb.rpc('my_sealed_alert_save', { p: Object.assign({}, A, { product_id: A.product_id, active: !A.active, editions: A.editions || [], formats: A.formats || [], min_price: A.min_price == null ? '' : A.min_price, max_price: A.max_price == null ? '' : A.max_price }) })
        .then(function (r) { if (r.error) throw r.error; return done(A.active ? 'Alert paused.' : 'Alert back on.'); });
    } else if (act === 'del') {
      if (!confirm('Delete this alert?')) { busy = false; return; }
      job = sb.rpc('my_sealed_alert_delete', { p_id: A.id }).then(function (r) { if (r.error) throw r.error; return done('Alert deleted.', 'sealed-alert-delete'); });
    }
    (job || Promise.resolve()).catch(fail).then(function () { busy = false; });
  });
  // Tapping ☆ Want in the collection box (sealed-coll.js) nudges toward an alert.
  document.addEventListener('jonin:sealed-want', function (e) {
    if (e.detail && e.detail.want && sb && !A && !open && box.querySelector('[data-act="new"]')) paint('Want a ping when one is listed? Turn on an alert.');
  });
  function start() {
    sb = window.supabase.createClient(SUPA, KEY);
    sb.auth.getSession().then(function (r) {
      if (!r.data.session) return guest();
      return sb.rpc('my_alert_prefs').then(function (q) {
        if (q.error || !q.data || !q.data.club) return notClub();
        return load().then(function () { paint(); });
      });
    }).catch(function () { box.innerHTML = HEAD + '<p class="mt">Couldn’t load alerts. Refresh to try again.</p>'; });
  }
  var hasSession = false;
  try { for (var i = 0; i < localStorage.length; i++) { if (/^sb-.*-auth-token$/.test(localStorage.key(i))) hasSession = true; } } catch (_) {}
  if (!hasSession) return guest();
  if (window.supabase) start();
  else {
    var s = document.querySelector('script[src*="supabase.min.js"]');
    if (s) s.addEventListener('load', start);
    else { s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.min.js'; s.onload = start; document.head.appendChild(s); }
  }
})();
