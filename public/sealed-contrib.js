/* Sealed archive contributions (2026-12-01): any [data-scontrib] button opens a form for signed-in members to send a
   product photo, packaging photos, an undocumented art / edition, a correction, a missing release, history or a sale.
   Photos are re-encoded in the browser (JPEG, max 2400px) so camera metadata such as GPS is dropped, then uploaded to the
   private bucket sealed-contributions/<user id>/<random>/<n>.jpg, and one row goes into sealed_submissions as 'pending'.
   Nothing is published from here: David reviews each one in /admin/ (db/073_sealed_submissions.sql). */
(function () {
  'use strict';
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.min.js';
  var MAX_FILES = 6, MAX_IN = 25 * 1024 * 1024, MAX_OUT = 10 * 1024 * 1024, MAX_PX = 2400;
  var OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var KINDS = [['photo', 'Product photo (front)'], ['packaging_photo', 'More packaging photos (back, sides, inside)'],
    ['variant', 'A pack art or version that isn\'t listed'], ['edition', 'Edition information (1st Edition / Unlimited)'],
    ['correction', 'A correction to this product'], ['missing_release', 'A sealed release that\'s missing'],
    ['history', 'Release history or documentation'], ['sale_evidence', 'Proof of a completed sale']];
  var dlg, sb, session;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function products() {
    try { return JSON.parse((document.getElementById('sxprod') || {}).textContent || '[]'); } catch (_) { return []; }
  }
  function lib(cb) { if (window.supabase) return cb(); var s = document.createElement('script'); s.src = LIB; s.onload = cb; s.onerror = function () { cb(new Error('offline')); }; document.head.appendChild(s); }

  function open(btn) {
    var pid = btn.getAttribute('data-product') || '', kind = btn.getAttribute('data-kind') || 'photo';
    var pname = btn.getAttribute('data-name') || (document.querySelector('h1') || {}).textContent || '';
    if (!dlg) { dlg = document.createElement('dialog'); dlg.className = 'sxdlg'; dlg.setAttribute('aria-labelledby', 'sxdlg-h'); document.body.appendChild(dlg); }
    dlg.innerHTML = '<form method="dialog"><h2 id="sxdlg-h">Contribute to the sealed archive</h2><p class="msg">Checking your account…</p>' +
      '<div class="row"><button type="button" class="ghost" data-x>Close</button></div></form>';
    wire();
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    lib(function (err) {
      if (err) return say('Couldn\'t load. Check your connection and try again.', 'err');
      sb = sb || window.supabase.createClient(SUPA, KEY);
      sb.auth.getSession().then(function (r) {
        session = r.data && r.data.session;
        if (!session) return signin();
        render(pid, kind, pname);
      });
    });
  }
  function signin() {
    dlg.querySelector('form').innerHTML = '<h2 id="sxdlg-h">Contribute to the sealed archive</h2>' +
      '<p>Contributions are linked to a free Jonin account, so we can follow up on a photo or a detail and credit you if you want.</p>' +
      '<div class="row"><button type="button" class="ghost" data-x>Not now</button><a class="sxbtn" href="/#signin" style="text-decoration:none">Sign in</a>' +
      '<a class="sxbtn" href="/#signup" style="text-decoration:none" data-jt="signup-click" data-jt-from="sealed-contribute">Make a free account</a></div>';
    wire();
  }
  function render(pid, kind, pname) {
    var list = products(), pick;
    if (pid && !list.some(function (p) { return p[0] === pid; })) list.unshift([pid, pname]);
    if (pid && list.length <= 1) pick = '<input type="hidden" name="product" value="' + esc(pid) + '"><p class="mt">For: <b>' + esc(pname) + '</b></p>';
    else pick = '<label>Which product?<select name="product"><option value="">Not listed / something else</option>' +
      list.map(function (p) { return '<option value="' + esc(p[0]) + '"' + (p[0] === pid ? ' selected' : '') + '>' + esc(p[1]) + '</option>'; }).join('') + '</select></label>';
    dlg.querySelector('form').innerHTML = '<h2 id="sxdlg-h">Contribute to the sealed archive</h2>' + pick +
      '<label>What are you sending?<select name="kind">' + KINDS.map(function (k) { return '<option value="' + k[0] + '"' + (k[0] === kind ? ' selected' : '') + '>' + esc(k[1]) + '</option>'; }).join('') + '</select></label>' +
      '<label>Details<textarea name="message" maxlength="4000" required placeholder="What it is, where it came from, what\'s different (pack art, edition, contents, release date, sale link…)"></textarea></label>' +
      '<label>Photos (up to ' + MAX_FILES + ', JPEG, PNG or WebP)<input type="file" name="files" accept="image/jpeg,image/png,image/webp" multiple></label>' +
      '<div class="sxthumbs" aria-live="polite"></div>' +
      '<label class="ck"><input type="checkbox" name="license"> <span>These are my own photos, and Jonin may show them on the site.</span></label>' +
      '<label class="ck"><input type="checkbox" name="credit"> <span>Credit me by my Jonin name if a contribution is used (optional).</span></label>' +
      '<p class="mt" style="font-size:12.5px">Photos are resized and their camera data (like location) removed before upload. Nothing goes on the site until it\'s been checked by hand.</p>' +
      '<p class="msg" role="status"></p><div class="row"><button type="button" class="ghost" data-x>Cancel</button><button type="submit" class="sxbtn">Send for review</button></div>';
    wire();
    var f = dlg.querySelector('form');
    f.files.addEventListener('change', function () {
      var th = f.querySelector('.sxthumbs'), fs = [].slice.call(f.files.files, 0, MAX_FILES);
      th.innerHTML = '';
      fs.forEach(function (x) { if (OK_TYPES.indexOf(x.type) < 0) return; var i = new Image(); i.alt = ''; i.src = URL.createObjectURL(x); th.appendChild(i); });
      if (f.files.files.length > MAX_FILES) say('Only the first ' + MAX_FILES + ' photos will be sent.', '');
    });
    f.addEventListener('submit', submit);
    f.message.focus();
  }
  function wire() { [].forEach.call(dlg.querySelectorAll('[data-x]'), function (b) { b.onclick = function () { dlg.close ? dlg.close() : dlg.removeAttribute('open'); }; }); }
  function say(t, cls) { var m = dlg.querySelector('.msg'); if (m) { m.className = 'msg ' + (cls || ''); m.textContent = t; } }

  function shrink(file) {
    return new Promise(function (ok, bad) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var s = Math.min(1, MAX_PX / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        c.toBlob(function (b) { b && b.size <= MAX_OUT ? ok(b) : bad(new Error('too big')); }, 'image/jpeg', 0.9);   // re-encode: drops EXIF / GPS
      };
      im.onerror = function () { URL.revokeObjectURL(u); bad(new Error('unreadable')); };
      im.src = u;
    });
  }
  function rid() { var a = new Uint8Array(12); crypto.getRandomValues(a); return [].map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }

  function submit(e) {
    e.preventDefault();
    var f = e.target, go = f.querySelector('[type=submit]');
    var msg = f.message.value.trim(), fs = [].slice.call(f.files.files || [], 0, MAX_FILES);
    if (msg.length < 2) { say('Add a short description first.', 'err'); f.message.focus(); return; }
    for (var i = 0; i < fs.length; i++) {
      if (OK_TYPES.indexOf(fs[i].type) < 0) { say('"' + fs[i].name + '" isn\'t a JPEG, PNG or WebP photo.', 'err'); return; }
      if (fs[i].size > MAX_IN) { say('"' + fs[i].name + '" is over 25 MB.', 'err'); return; }
    }
    if (fs.length && !f.license.checked) { say('Please confirm the photos are yours and Jonin may show them.', 'err'); f.license.focus(); return; }
    go.disabled = true;
    var uid = session.user.id, folder = uid + '/' + rid(), paths = [];
    var chain = Promise.resolve();
    fs.forEach(function (file, n) {
      chain = chain.then(function () {
        say('Preparing photo ' + (n + 1) + ' of ' + fs.length + '…', '');
        return shrink(file).then(function (blob) {
          var path = folder + '/' + (n + 1) + '.jpg';
          return sb.storage.from('sealed-contributions').upload(path, blob, { contentType: 'image/jpeg', upsert: false }).then(function (r) {
            if (r.error) throw r.error; paths.push(path);
          });
        });
      });
    });
    chain.then(function () {
      say('Sending…', '');
      return sb.from('sealed_submissions').insert({
        user_id: uid, product_id: f.product.value || null, kind: f.kind.value, message: msg, files: paths,
        license_ok: !!f.license.checked, credit_ok: !!f.credit.checked, status: 'pending',
        page: (location.pathname + location.search).slice(0, 300)
      });
    }).then(function (r) {
      if (r.error) throw r.error;
      f.innerHTML = '<h2 id="sxdlg-h">Thank you!</h2><p>Your contribution is in the review queue. If it\'s used, the archive gets updated by hand, usually within a few days.</p>' +
        '<div class="row"><button type="button" class="sxbtn" data-x>Done</button></div>';
      wire();
      if (window.joninTrack) try { window.joninTrack('sealed-contribute', { kind: f.kind && f.kind.value }); } catch (_) {}
    }).catch(function (x) {
      go.disabled = false;
      var m = (x && x.message) || '';
      var off = /sealed_submissions|Bucket not found|does not exist|schema cache/i.test(m) || (x && (x.code === '42P01' || x.statusCode === '404'));
      say(off ? 'Contributions aren\'t switched on yet. For now, please use the Feedback button at the bottom of the page.'
        : /Too many/.test(m) ? 'You\'ve sent a lot in the last hour. Please try again a bit later.'
        : /unreadable/.test(m) ? 'One of the photos couldn\'t be read. Try a JPEG or PNG.'
        : /too big/.test(m) ? 'One of the photos is still too large after resizing. Try a smaller one.'
        : 'Couldn\'t send that. Check your connection and try again.', 'err');
    });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-scontrib]'); if (!b) return;
    e.preventDefault(); open(b);
  });
})();
