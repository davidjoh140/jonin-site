/* jonin.cards /vendor/: "My featured slabs" for vendors David invites (David, Dec 6 2026; db/095_featured_vendors.sql).
   A vendor signs in to jonin.cards with the email David saved for them (featured_vendors.email links the account the
   first time). They send slabs (PSA cert lookup fills the card, grade and PSA's photos and marks it verified; other
   graders upload a photo), up to their limit (5 for now, pending + live). Sent slabs wait for David's approval
   (he gets an email). Live slabs show on the homepage carousel, /slabs/ and the card page; buyers contact the vendor
   directly. Vendors can change price/note, renew, remove, or mark sold with the sale price (goes to David's price review).
   RPCs: vendor_me, vendor_add_slab, vendor_slab_action; Edge Function psa-lookup; storage bucket featured-slabs/v<id>/. */
(function () {
  var SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co', KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';
  var TK = 'sb-cfzpayanhvvqtkuqfgof-auth-token';
  var GRADERS = ['PSA', 'BGS', 'CGC', 'SGC', 'TAG', 'Other'];
  var app = document.getElementById('vendor'); if (!app) return;
  var ME = null, CARDS = null, PSA = null, EDIT = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return n == null || n === '' ? 'Ask' : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
  function day(d) { try { return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); } catch (_) { return ''; } }
  function cardUrl(id) { return '/card/' + encodeURIComponent(String(id).toLowerCase().replace(':', '-')) + '/'; }
  function session() { var s = null; try { s = JSON.parse(localStorage.getItem(TK) || 'null'); } catch (_) {} if (s && s.currentSession) s = s.currentSession; return s && s.access_token && s.user && (!s.expires_at || s.expires_at * 1000 > Date.now()) ? s : null; }
  function hdr(json) { var s = session(), h = { apikey: KEY, Authorization: 'Bearer ' + (s ? s.access_token : KEY) }; if (json) h['Content-Type'] = 'application/json'; return h; }
  function rpc(name, body) {
    return fetch(SUPA + '/rest/v1/rpc/' + name, { method: 'POST', headers: hdr(true), body: JSON.stringify(body || {}) })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = t ? JSON.parse(t) : null; } catch (_) {} if (!r.ok) throw new Error((j && j.message) || ('error ' + r.status)); return j; }); });
  }
  function psaLookup(cert, cardId) {
    return fetch(SUPA + '/functions/v1/psa-lookup', { method: 'POST', headers: hdr(true), body: JSON.stringify({ cert: cert, card_id: cardId || undefined }) })
      .then(function (r) { return r.json(); });
  }
  function upload(file) {
    var ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    var path = 'v' + ME.id + '/' + Date.now() + '.' + ext;
    var h = hdr(false); h['Content-Type'] = file.type || 'image/jpeg';
    return fetch(SUPA + '/storage/v1/object/featured-slabs/' + path, { method: 'POST', headers: h, body: file })
      .then(function (r) { if (!r.ok) return r.text().then(function (t) { throw new Error('Photo upload failed: ' + t.slice(0, 120)); }); return SUPA + '/storage/v1/object/public/featured-slabs/' + path; });
  }
  function cards() {
    if (CARDS) return Promise.resolve(CARDS);
    return fetch('/cards.json').then(function (r) { return r.json(); }).then(function (d) {
      var sets = {}; (d.sets || []).forEach(function (x) { sets[x.id] = x.name; });
      CARDS = (d.cards || []).map(function (c) { return { id: c.s + ':' + c.n, label: c.name + ' · ' + c.n + ' · ' + (sets[c.s] || 'Set ' + c.s) }; });
      return CARDS;
    });
  }

  function css() {
    if (document.getElementById('vd-css')) return;
    var st = document.createElement('style'); st.id = 'vd-css';
    st.textContent =
      '.vd-box{border:1px solid var(--edge,#3A3046);border-radius:14px;background:var(--panel,#241E2D);padding:14px 16px;margin:0 0 16px}' +
      '.vd-box h2{margin:0 0 8px;font:800 20px/1.2 "Baloo 2",sans-serif}.vd-mt{color:var(--mute,#B8AEA6);font-size:14px;margin:4px 0}' +
      '.vd-f{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;align-items:end}.vd-f .w{grid-column:span 2}.vd-f .f{grid-column:1/-1}' +
      '.vd-f label{display:grid;gap:4px;font-size:13px;color:var(--mute,#B8AEA6)}.vd-f input,.vd-f select{min-height:42px;padding:8px 10px;border-radius:10px;border:1px solid var(--line,#352C40);background:var(--deep,#17121D);color:var(--ink,#FFF4E6);font:inherit;width:100%;box-sizing:border-box}' +
      '.vd-b{min-height:42px;padding:0 16px;border-radius:10px;border:1px solid var(--acc,#F57C00);background:var(--acc,#F57C00);color:var(--onacc,#1B1622);font:700 14px Inter,sans-serif;cursor:pointer}.vd-b:disabled{opacity:.6}' +
      '.vd-b.g{background:none;color:var(--ink,#FFF4E6);border-color:var(--line,#352C40);min-height:34px;padding:0 12px;font-weight:600}' +
      '.vd-msg{min-height:1em;font-size:14px;margin:8px 0 0}.vd-msg.err{color:#ff8a80}.vd-msg.ok{color:#3FB27F}.vd-ok{color:#3FB27F;font-weight:700}' +
      '.vd-l{display:grid;gap:10px}.vd-r{display:grid;grid-template-columns:64px minmax(0,1fr) auto;gap:12px;align-items:center;border:1px solid var(--line,#352C40);border-radius:12px;padding:10px;background:var(--panel,#241E2D)}' +
      '.vd-r img{width:64px;height:104px;object-fit:contain;border-radius:6px;background:var(--deep,#17121D)}.vd-r h3{margin:0;font:800 16px/1.2 "Baloo 2",sans-serif}.vd-r h3 a{color:inherit}' +
      '.vd-r p{margin:2px 0;font-size:13px;color:var(--mute,#B8AEA6)}.vd-a{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}' +
      '.vd-s{display:inline-block;padding:2px 8px;border-radius:99px;font-size:12px;font-weight:700;background:#2E2638;color:var(--ink,#FFF4E6)}.vd-s.live{background:#1F3A1A;color:#3FB27F}.vd-s.wait{background:#3A2A10;color:#FF9A3D}' +
      '.vd-r.off{opacity:.6}@media(max-width:640px){.vd-f{grid-template-columns:1fr 1fr}.vd-f .w{grid-column:1/-1}.vd-r{grid-template-columns:56px minmax(0,1fr)}.vd-a{grid-column:1/-1;justify-content:flex-start}}';
    document.head.appendChild(st);
  }

  function state(x) {
    if (x.sold) return '<span class="vd-s">Sold' + (x.sold_price ? ' ' + money(x.sold_price) : '') + '</span>';
    if (x.status === 'pending') return '<span class="vd-s wait">Waiting for Jonin to approve</span>';
    if (x.status === 'rejected') return '<span class="vd-s">Not approved</span>' + (x.review_note ? ' ' + esc(x.review_note) : '');
    if (!x.active) return '<span class="vd-s">Removed</span>';
    if (new Date(x.expires_at) < new Date()) return '<span class="vd-s">Expired</span>';
    return '<span class="vd-s live">Live until ' + esc(day(x.expires_at)) + '</span>';
  }
  function upCount() { return (ME.slabs || []).filter(function (x) { return (x.status === 'pending' || x.status === 'live') && !x.sold && x.active && new Date(x.expires_at) > new Date(); }).length; }

  function render() {
    css();
    var up = upCount(), full = up >= ME.max_slabs, slabs = ME.slabs || [];
    var e = EDIT;
    app.innerHTML =
      '<div class="vd-box"><h2>' + esc(ME.name) + '</h2>' +
      '<p class="vd-mt">Buyers contact you at <a href="' + esc(ME.url || '#') + '" target="_blank" rel="noopener">' + esc(ME.url || ME.contact) + '</a>. Jonin isn’t part of the sale.</p>' +
      '<p class="vd-mt"><b>' + up + ' of ' + ME.max_slabs + '</b> slabs up (waiting + live). Slabs stay up 30 days; renew them from the list below.</p></div>' +
      (e ? '' : full ? '<div class="vd-box"><p class="vd-mt">You have ' + ME.max_slabs + ' slabs up, the most for now. Mark one sold or remove one to add another.</p></div>' :
      '<div class="vd-box"><h2>Feature a slab</h2><p class="vd-mt">PSA slab? Type the cert and tap Look up: we fill in the card, grade and PSA’s photo, and mark it verified. Jonin approves every slab before it goes up.</p>' +
      '<form class="vd-f" id="vd-add">' +
        '<label><span>Grader</span><select name="grader">' + GRADERS.map(function (g) { return '<option>' + g + '</option>'; }).join('') + '</select></label>' +
        '<label><span>Cert number</span><input name="cert" inputmode="numeric" autocomplete="off"></label>' +
        '<div><button type="button" class="vd-b g" id="vd-psa">Look up PSA cert</button></div><p class="vd-mt" id="vd-psam" style="margin:0;align-self:center"></p>' +
        '<label class="w"><span>Card (type a name or number)</span><input name="card" list="vd-cl" required autocomplete="off"><datalist id="vd-cl"></datalist></label>' +
        '<label><span>Grade</span><input name="grade" required placeholder="10"></label>' +
        '<label><span>Price in USD (empty = Ask)</span><input name="price" type="number" min="1" step="1"></label>' +
        '<label class="f"><span>Short note (optional)</span><input name="note" maxlength="90" placeholder="Pop 3, cleanest copy around"></label>' +
        '<label class="f"><span>Slab photo (not needed if the PSA cert was found)</span><input name="file" type="file" accept="image/*"></label>' +
        '<div class="f"><button class="vd-b">Send to Jonin for approval</button></div>' +
      '</form><p class="vd-msg" id="vd-m"></p></div>') +
      (e ? '<div class="vd-box"><h2>Edit ' + esc(e.name + ' ' + e.number) + '</h2><form class="vd-f" id="vd-ed">' +
        '<label><span>Price in USD (empty = Ask)</span><input name="price" type="number" min="1" step="1" value="' + (e.price == null ? '' : esc(e.price)) + '"></label>' +
        '<label class="w"><span>Short note</span><input name="note" maxlength="90" value="' + esc(e.note || '') + '"></label>' +
        '<div style="display:flex;gap:8px"><button class="vd-b">Save</button><button type="button" class="vd-b g" id="vd-edx">Cancel</button></div></form><p class="vd-msg" id="vd-em"></p></div>' : '') +
      '<div class="vd-box"><h2>Your slabs</h2>' + (slabs.length ? '<div class="vd-l">' + slabs.map(function (x) {
        var live = x.status === 'live' && !x.sold && x.active && new Date(x.expires_at) > new Date();
        var open = !x.sold && x.active && x.status !== 'rejected';
        return '<div class="vd-r' + (open ? '' : ' off') + '">' + (x.photo_url ? '<img src="' + esc(x.photo_url) + '" alt="" loading="lazy">' : '<span></span>') +
          '<div><h3><a href="' + cardUrl(x.card_id) + '" target="_blank">' + esc(x.name) + ' <small>' + esc(x.number) + '</small></a></h3>' +
          '<p>' + esc(x.grader + ' ' + x.grade) + (x.verified ? ' · <span class="vd-ok">✓ Verified PSA cert</span>' : '') + ' · ' + esc(money(x.price)) + (x.note ? ' · ' + esc(x.note) : '') + '</p>' +
          '<p>' + state(x) + (x.status === 'live' ? ' · ' + x.clicks + ' buyer click' + (x.clicks === 1 ? '' : 's') : '') + '</p></div>' +
          '<div class="vd-a">' + (open ? '<button class="vd-b g" data-ed="' + x.id + '">Edit</button>' : '') +
            (x.status === 'live' && !x.sold ? '<button class="vd-b g" data-rn="' + x.id + '">Renew 30 days</button><button class="vd-b g" data-sd="' + x.id + '">Mark sold</button>' : '') +
            (open ? '<button class="vd-b g" data-rm="' + x.id + '">Remove</button>' : '') + '</div></div>';
      }).join('') + '</div>' : '<p class="vd-mt">No slabs yet.</p>') + '</div>';
    wire();
  }

  function act(id, action, price, note) {
    return rpc('vendor_slab_action', { p_id: id, p_action: action, p_price: price == null ? null : price, p_note: note == null ? null : note }).then(load);
  }
  function wire() {
    var f = document.getElementById('vd-add');
    if (f) {
      cards().then(function (cs) { var dl = document.getElementById('vd-cl'); if (dl) dl.innerHTML = cs.map(function (c) { return '<option value="' + esc(c.label) + '">'; }).join(''); });
      var m = document.getElementById('vd-m'), pm = document.getElementById('vd-psam');
      function msg(t, err) { m.className = 'vd-msg ' + (err ? 'err' : 'ok'); m.textContent = t; }
      f.cert.oninput = function () { PSA = null; pm.textContent = ''; };
      document.getElementById('vd-psa').onclick = function () {
        var cert = f.cert.value.replace(/\D/g, ''), b = this;
        if (!cert) return msg('Type the PSA cert number first.', true);
        b.disabled = true; pm.textContent = 'Looking up…'; msg('');
        cards().then(function (cs) {
          var c0 = cs.filter(function (x) { return x.label === f.card.value.trim(); })[0];
          return psaLookup(cert, c0 && c0.id).then(function (p) {
            if (!p || p.status !== 'ok') {
              PSA = null;
              pm.textContent = !p ? 'Lookup failed.' : p.status === 'not_found' ? 'PSA has no slab with that cert.' : p.status === 'bad_cert' ? 'That doesn’t look like a cert number.' :
                p.error ? p.error : 'PSA lookups are busy right now. Fill in the card and grade and add a photo instead.';
              return;
            }
            var c = cs.filter(function (x) { return x.id === p.matched_card_id; })[0];
            if (c) f.card.value = c.label; f.grader.value = 'PSA'; if (p.grade) f.grade.value = p.grade;
            PSA = { cert: cert, ok: !!c, front: p.front };
            pm.innerHTML = c ? '<span class="vd-ok">✓ Found: ' + esc(p.grade_label || ('PSA ' + p.grade)) + '</span>' :
              'PSA found it (' + esc((p.subject || '') + ' ' + (p.card_number || '')) + ') but it doesn’t match a card here. Pick the card and add a photo.';
          });
        }).catch(function (er) { pm.textContent = er.message || String(er); }).then(function () { b.disabled = false; });
      };
      f.onsubmit = function (ev) {
        ev.preventDefault(); var b = f.querySelector('button.vd-b:not(.g)'); b.disabled = true; msg('');
        cards().then(function (cs) {
          var v = f.card.value.trim(), c = cs.filter(function (x) { return x.label === v || x.id.toLowerCase() === v.toLowerCase(); })[0];
          if (!c) throw new Error('Pick the card from the list (start typing its name or number).');
          var file = f.file.files[0], cert = f.cert.value.replace(/\D/g, '');
          if (!file && !(PSA && PSA.ok && PSA.cert === cert && PSA.front)) throw new Error('Add a slab photo, or look up a PSA cert that matches this card.');
          return (file ? upload(file) : Promise.resolve(null)).then(function (photo) {
            return rpc('vendor_add_slab', { p_card_id: c.id, p_grader: f.grader.value, p_grade: f.grade.value.trim(), p_cert: cert || null,
              p_price: f.price.value === '' ? null : +f.price.value, p_photo_url: photo, p_note: f.note.value.trim() || null });
          });
        }).then(function () { PSA = null; return load(); }).then(function () {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          var box = app.querySelector('.vd-box'); if (box) box.insertAdjacentHTML('beforeend', '<p class="vd-msg ok">Sent. Jonin will approve it soon; it shows on the site once it’s live.</p>');
        }).catch(function (er) { msg(er.message || String(er), true); b.disabled = false; });
      };
    }
    var ed = document.getElementById('vd-ed');
    if (ed) {
      document.getElementById('vd-edx').onclick = function () { EDIT = null; render(); };
      ed.onsubmit = function (ev) {
        ev.preventDefault(); var p = ed.price.value === '' ? null : +ed.price.value;
        act(EDIT.id, 'edit', p, ed.note.value).then(function () { EDIT = null; render(); })
          .catch(function (er) { var m = document.getElementById('vd-em'); m.className = 'vd-msg err'; m.textContent = er.message; });
      };
    }
    function byId(id) { return (ME.slabs || []).filter(function (x) { return String(x.id) === String(id); })[0]; }
    [].forEach.call(app.querySelectorAll('[data-ed]'), function (b) { b.onclick = function () { EDIT = byId(b.dataset.ed); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }; });
    [].forEach.call(app.querySelectorAll('[data-rn]'), function (b) { b.onclick = function () { act(+b.dataset.rn, 'renew').catch(function (er) { alert(er.message); }); }; });
    [].forEach.call(app.querySelectorAll('[data-rm]'), function (b) { b.onclick = function () { if (confirm('Take this slab off Jonin?')) act(+b.dataset.rm, 'remove').catch(function (er) { alert(er.message); }); }; });
    [].forEach.call(app.querySelectorAll('[data-sd]'), function (b) {
      b.onclick = function () {
        var x = byId(b.dataset.sd), v = prompt('Congrats! What did it sell for? (USD) This helps keep Jonin’s prices accurate.', x.price == null ? '' : x.price);
        if (v === null) return; var p = +String(v).replace(/[^0-9.]/g, '');
        if (!(p > 0)) return alert('Enter the sale price to mark it sold.');
        act(x.id, 'sold', p).catch(function (er) { alert(er.message); });
      };
    });
  }

  function load() {
    return rpc('vendor_me').then(function (v) {
      if (!v) {
        app.innerHTML = '<div class="vd-box"><h2>Featured slabs are invite-only</h2><p class="vd-mt">This page is for vendors Jonin works with. If you’re one, sign in with the email you gave Jonin. Interested in featuring a slab? Message <a href="https://ig.me/m/jonin.cards" target="_blank" rel="noopener">@jonin.cards</a> on Instagram.</p></div>';
        return;
      }
      ME = v; render();
    });
  }

  if (!session()) {
    css();
    app.innerHTML = '<div class="vd-box"><h2>Sign in to manage your featured slabs</h2><p class="vd-mt">Use the email you gave Jonin, then come back to this page.</p>' +
      '<p><a class="vd-b" style="display:inline-flex;align-items:center;text-decoration:none" href="/#signin">Sign in</a></p></div>';
    return;
  }
  css();
  load().catch(function (er) { app.innerHTML = '<div class="vd-box"><p class="vd-msg err">Couldn’t load: ' + esc(er.message) + '. Refresh to try again.</p></div>'; });
})();
