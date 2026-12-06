/* Photo scan for jonin.cards/report-sale/ (David, 2026-12-06).
   A member adds a photo of the slab; this reads it in their browser and the form fills itself in.
   1. Label read: Tesseract.js (free, runs in the browser, no Claude/API, no PSA cert lookups) reads the slab label.
      parseLabel() pulls out the card number, set ("SERIES 20", "TOURNAMENT PACK 3", tin names), grader, grade,
      cert, 1st Edition and foil words. The number is looked up in Jonin's cards.
   2. Art match (only when the label gives no card): the photo is compared with tiny fingerprints of every card scan
      (art-sigs.json, built by pipeline/art_sigs.py) and the closest cards come back as picks. If the label named a
      character, only that character's cards are compared.
   Everything it fills in can be changed before sending. PLACEHOLDERS for David: how many picks (PICKS), how much of
   the photo counts as "the label" (LABEL_PART), the photo size kept (MAX_SIDE). */
(function (root) {
  var TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  var PICKS = 3, LABEL_PART = 0.42, MAX_SIDE = 1600;

  var TINS = { 'FIERCE AMBITIONS': 'T1', 'UNTOUCHABLES': 'T2', 'ULTIMATE BATTLE': 'T3', 'REBIRTH': 'T4',
    'UNSTOPPABLE FORCE': 'T5', 'GUARDIAN OF THE VILLAGE': 'T6', 'UNBOUND POWER': 'T7', 'ULTIMATE NINJA WAY': 'T8' };
  var FOILS = [['FULL ART', 'full art'], ['BLACK & GOLD', 'black & gold'], ['BLACK AND GOLD', 'black & gold'],
    ['PLATINUM', 'platinum'], ['PRISM', 'prism'], ['DIAMOND', 'diamond'], ['WAVY', 'wavy'], ['SPIRAL', 'spiral'],
    ['RAINBOW', 'rainbow'], ['SUPER RARE', 'super rare'], ['FLAT FOIL', 'flat foil']];
  var STOP = /^(NARUTO|CCG|COLLECTIBLE|CARD|GAME|SERIES|SER|EDITION|ED|FOIL|HOLO|PSA|BGS|CGC|SGC|TAG|BECKETT|GEM|MINT|MT|NM|EX|VG|GOOD|FAIR|POOR|PRISTINE|AUTHENTIC|THE|OF|AND|TOURNAMENT|PACK|PROMO|SUPER|RARE|FULL|ART|FIRST|UNLIMITED|CERT|BANDAI|ENGLISH|TIN|SHONEN|JUMP)$/;

  // ---------------------------------------------------------------- label text -> fields
  function digits(s) { return s.replace(/[OoQD]/g, '0').replace(/[gG]/g, '9').replace(/[Il|!]/g, '1').replace(/[Ss]/g, '5').replace(/B/g, '8') }
  function pad(d) { d = String(+d); return d.length < 3 ? ('00' + d).slice(-3) : d }

  // every spelling a card number could have in Jonin (N-019, N-US-019, PR019, PR-019, PRUS019, N-019b ...)
  function numberVariants(pre, us, d, tail) {
    var p = pad(d), out = [];
    tail = (tail || '').toLowerCase();
    if (pre === 'PR' || pre === 'PS' || pre === 'EX') {
      if (us) out.push(pre + 'US' + p);
      else out.push(pre + p, pre + '-' + p, pre + p + 'B', pre + p + 'R');
    } else if (us) out.push(pre + '-US-' + p, pre + '-US-' + p + 'b');
    else out.push(pre + '-' + p, pre + '-' + p + 'b', pre + '-' + p + '-ALT', pre + p);
    if (tail === 'b') out = out.filter(function (x) { return /b$/i.test(x) }).concat(out);
    return out;
  }

  function parseLabel(text) {
    var up = ' ' + String(text || '').toUpperCase().replace(/[‐-―]/g, '-').replace(/\s+/g, ' ') + ' ', f = { nums: [] };
    // card numbers: "#N1071", "N-019", "#PR071", "N-US 101", "PRUS005" (OCR may read 0 as O and 1 as I)
    var re = /(#\s*)?\b(N|J|M|C|PR|PS|EX)\s*[-.]?\s*(US|C(?=\s*[-.]?\s*\d))?\s*[-.]?\s*([0-9OIlQDG]{2,4})(B|ALT)?\b/g, m, seen = {};
    while ((m = re.exec(up))) {
      var d = digits(m[4]);
      if (!/^\d+$/.test(d) || +d === 0 || +d > 1700) continue;
      if (!m[1] && !/[-.\s]/.test(m[0].slice(1)) && m[2].length === 1 && d.length < 3) continue;   // too loose
      var key = m[2] + (m[3] || '') + (+d);
      if (seen[key]) continue; seen[key] = 1;
      f.nums.push({ hash: !!m[1], variants: m[3] === 'C' ? [m[2] + '-C-' + pad(d)] : numberVariants(m[2], !!m[3], d, m[5]) });
    }
    f.nums.sort(function (a, b) { return b.hash - a.hash });
    var s = up.match(/SERIES\s*#?\s*(\d{1,2})\b/) || up.match(/\bSER\.?\s*(\d{1,2})\b/);
    if (s && +s[1] >= 1 && +s[1] <= 28) f.set = String(+s[1]);
    if (!f.set) { s = up.match(/CCG\s*S(\d{1,2})\b/); if (s && +s[1] >= 1 && +s[1] <= 28) f.set = String(+s[1]) }
    var tp = up.match(/TOURNAMENT\s*PACK\s*(\d)/); if (tp) f.set = 'TP' + tp[1];
    Object.keys(TINS).forEach(function (k) { if (up.indexOf(k) > -1) f.set = TINS[k] });
    if (!f.set && /\bPROMO/.test(up)) f.set = 'P';
    if (/\bPSA\b/.test(up)) f.grader = 'PSA';
    else if (/BECKETT|\bBGS\b/.test(up)) f.grader = 'BGS';
    else if (/\bCGC\b/.test(up)) f.grader = 'CGC';
    else if (/\bSGC\b/.test(up)) f.grader = 'SGC';
    else if (/\bTAG\b/.test(up)) f.grader = 'TAG';
    var g = up.match(/\b(?:GEM\s*-?\s*M(?:IN)?T|PRISTINE|MINT|NM\s*-?\s*MT|NEAR\s*MINT|NM|EX\s*-?\s*MT|EX|VG\s*-?\s*EX|VG|GOOD|FAIR|POOR)\s*\+?\s*(10|[1-9](?:\.5)?)(?![\d.])/) ||
      up.match(/\b(?:PSA|BGS|CGC|SGC|TAG)\s*(10|[1-9](?:\.5)?)(?![\d.])/);
    if (!g) g = up.match(/(?:^|\s)(10|[1-9](?:\.5)?)\s*(?:GEM\s*MINT|PRISTINE|MINT|NM|NEAR\s*MINT)\b/);
    if (g) f.grade = g[1];
    // PSA prints the grade's name next to it, but the number often reads in a different order: the name decides
    var pn = up.match(/\b(G?EM\s*-?\s*M(?:IN)?T|NM\s*-?\s*MT|EX\s*-?\s*MT|VG\s*-?\s*EX|MINT|NM|EX|VG|GOOD)\s*(\+)?(?=\s|$)/);
    if (pn && (f.grader === 'PSA' || !f.grader)) {
      var base = { GEM: 10, NMMT: 8, EXMT: 6, VGEX: 4, MINT: 9, NM: 7, EX: 5, VG: 3, GOOD: 2 }[pn[1].replace(/[\s-]/g, '').replace(/^G?EMM.*/, 'GEM')];
      if (base && base !== 10 && pn[2]) base += 0.5;
      if (base && (!f.grade || Math.floor(+f.grade) !== Math.floor(base))) f.grade = String(base);
    }
    else if (/AUTHENTIC/.test(up)) f.grade = 'Authentic';
    var c = up.match(/\b(\d{7,10})\b/g);
    if (c) f.cert = c[0];
    // PSA labels often read without the word "PSA" (it's a logo): a PSA-style grade line plus an 8-9 digit cert is PSA
    if (!f.grader && f.cert && /^\d{8,9}$/.test(f.cert) && /\b(GEM\s*-?\s*MT|NM\s*-?\s*MT|EX\s*-?\s*MT|VG\s*-?\s*EX)\b/.test(up)) f.grader = 'PSA';
    if (/\b1ST\s*-?\s*ED|FIRST\s*EDITION|\b1ST\b/.test(up)) f.edition = '1st Edition';
    else if (/UNLIMITED/.test(up)) f.edition = 'Unlimited';
    f.foil = FOILS.filter(function (x) { return up.indexOf(x[0]) > -1 }).map(function (x) { return x[1] });
    if (!f.foil.length && /\bFOIL|\bHOLO/.test(up)) f.foil = ['foil'];
    f.words = (up.match(/[A-Z']{3,}/g) || []).filter(function (w) { return !STOP.test(w) }).slice(0, 12);
    return f;
  }

  // pick the printing the label names, only when it's clear
  function pickPrinting(card, f) {
    var pv = card.printings || [];
    if (pv.length === 1) return pv[0];
    for (var i = 0; i < f.foil.length; i++) {
      var k = f.foil[i], hit = pv.filter(function (p) { return p.toLowerCase().indexOf(k) > -1 });
      if (k === 'foil') hit = pv.filter(function (p) { return !/^normal$/i.test(p) });
      if (hit.length === 1) return hit[0];
    }
    return '';
  }
  function pickEdition(card, f) { var ev = card.editions || []; return ev.length === 1 ? ev[0] : (f.edition && ev.indexOf(f.edition) > -1 ? f.edition : '') }

  // several cards share a number (tins reprint main-set cards): the label's set, then its words, decide
  function chooseCard(list, f) {
    if (list.length <= 1) return list[0] || null;
    if (f.set) { var s = list.filter(function (c) { return c.set_id === f.set }); if (s.length === 1) return s[0] }
    var best = null, bs = -1, tie = false;
    list.forEach(function (c) {
      var n = String(c.name || '').toUpperCase(), sc = f.words.filter(function (w) { return n.indexOf(w) > -1 }).length;
      if (sc > bs) { best = c; bs = sc; tie = false } else if (sc === bs) tie = true;
    });
    return tie ? null : best;
  }

  // ---------------------------------------------------------------- images
  function loadImage(file) {
    return new Promise(function (ok, bad) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () { ok(im) }; im.onerror = function () { bad(new Error('That file isn\'t a photo we can open.')) };
      im.src = u;
    });
  }
  function canvasOf(im, maxSide, crop) {
    crop = crop || [0, 0, im.naturalWidth || im.width, im.naturalHeight || im.height];
    var k = Math.min(1, maxSide / Math.max(crop[2], crop[3])), c = document.createElement('canvas');
    c.width = Math.round(crop[2] * k); c.height = Math.round(crop[3] * k);
    c.getContext('2d').drawImage(im, crop[0], crop[1], crop[2], crop[3], 0, 0, c.width, c.height);
    return c;
  }
  // grey + stretched contrast + made big enough for small label print
  function forOcr(im, part) {
    var w = im.naturalWidth, h = im.naturalHeight, c = canvasOf(im, 2400, [0, 0, w, Math.round(h * part)]);
    if (c.width < 1400) { var k = 1400 / c.width, d = document.createElement('canvas'); d.width = 1400; d.height = Math.round(c.height * k);
      d.getContext('2d').drawImage(c, 0, 0, d.width, d.height); c = d }
    var x = c.getContext('2d'), id = x.getImageData(0, 0, c.width, c.height), p = id.data, lo = 255, hi = 0, i, v;
    for (i = 0; i < p.length; i += 4) { v = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000; p[i] = v; if (v < lo) lo = v; if (v > hi) hi = v }
    var r = Math.max(1, hi - lo);
    for (i = 0; i < p.length; i += 4) { v = (p[i] - lo) * 255 / r; p[i] = p[i + 1] = p[i + 2] = v }
    x.putImageData(id, 0, 0);
    return c;
  }
  function toJpeg(im) {
    var c = canvasOf(im, MAX_SIDE);
    return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.86) });
  }

  var tessP = null, worker = null;
  function tesseract() {
    if (!tessP) tessP = new Promise(function (ok, bad) {
      if (root.Tesseract) return ok(root.Tesseract);
      var s = document.createElement('script'); s.src = TESS; s.onload = function () { ok(root.Tesseract) };
      s.onerror = function () { tessP = null; bad(new Error('Couldn\'t load the label reader.')) }; document.head.appendChild(s);
    }).then(function (T) { return worker || T.createWorker('eng').then(function (w) { worker = w; return w }) });
    return tessP;
  }
  function ocr(canvas) { return tesseract().then(function (w) { return w.recognize(canvas) }).then(function (r) { return r.data.text || '' }) }

  // ---------------------------------------------------------------- art match
  var sigsP = null;
  function sigs() {
    if (!sigsP) sigsP = fetch('/art-sigs.json', { cache: 'force-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json() }).then(function (j) {
      var b = atob(j.sig), a = new Int8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = (b.charCodeAt(i) << 24) >> 24;
      j.v = a; j.n = j.w * j.h; return j;
    }).catch(function () { sigsP = null; return null });
    return sigsP;
  }
  // slide card-shaped windows over the photo; each window -> same W x H grey cells as art_sigs.py
  function windows(im, W, H) {
    var c = canvasOf(im, 260), w = c.width, h = c.height, p = c.getContext('2d').getImageData(0, 0, w, h).data;
    var I = new Float64Array((w + 1) * (h + 1)), x, y;
    for (y = 1; y <= h; y++) { var row = 0; for (x = 1; x <= w; x++) { var q = ((y - 1) * w + x - 1) * 4; row += p[q] * .299 + p[q + 1] * .587 + p[q + 2] * .114; I[y * (w + 1) + x] = I[(y - 1) * (w + 1) + x] + row } }
    function box(x0, y0, x1, y1) { var s = w + 1; return I[y1 * s + x1] - I[y0 * s + x1] - I[y1 * s + x0] + I[y0 * s + x0] }
    var out = [], AR = 63 / 88;
    for (var f = 0.38; f <= 0.98; f += 0.06) {
      var wh = h * f, ww = wh * AR;
      if (ww > w) { ww = w * 0.98; wh = ww / AR }
      for (var yy = 0; yy + wh <= h + 0.5; yy += Math.max(2, (h - wh) / 8)) for (var xx = 0; xx + ww <= w + 0.5; xx += Math.max(2, (w - ww) / 6)) {
        var v = new Float32Array(W * H), m = 0, j = 0, cw = ww / W, ch = wh / H;
        for (var r = 0; r < H; r++) for (var k = 0; k < W; k++) {
          var x0 = Math.floor(xx + k * cw), y0 = Math.floor(yy + r * ch), x1 = Math.max(x0 + 1, Math.floor(xx + (k + 1) * cw)), y1 = Math.max(y0 + 1, Math.floor(yy + (r + 1) * ch));
          x1 = Math.min(x1, w); y1 = Math.min(y1, h); v[j] = box(x0, y0, x1, y1) / Math.max(1, (x1 - x0) * (y1 - y0)); m += v[j++];
        }
        m /= v.length; var n = 0; for (j = 0; j < v.length; j++) { v[j] -= m; n += v[j] * v[j] }
        n = Math.sqrt(n); if (n < 1e-3) continue; for (j = 0; j < v.length; j++) v[j] /= n;
        out.push(v);
      }
    }
    return out;
  }
  // best score per card over all windows; only cards in `only` (ids) when given
  function artMatch(im, only) {
    return sigs().then(function (S) {
      if (!S) return [];
      var wins = windows(im, S.w, S.h), n = S.n, best = [], allow = only ? {} : null;
      if (only) only.forEach(function (id) { allow[id] = 1 });
      for (var i = 0; i < S.ids.length; i++) {
        if (allow && !allow[S.ids[i]]) continue;
        var o = i * n, top = -2;
        for (var k = 0; k < wins.length; k++) { var v = wins[k], d = 0; for (var j = 0; j < n; j++) d += v[j] * S.v[o + j]; if (d > top) top = d }
        best.push([S.ids[i], top / 127]);
      }
      best.sort(function (a, b) { return b[1] - a[1] });
      return best.slice(0, PICKS).map(function (x) { return { id: x[0], score: Math.round(x[1] * 100) / 100 } });
    });
  }

  // ---------------------------------------------------------------- the whole scan
  // lookup(variants) -> Promise<cards>, byName(words) -> Promise<cards>, status(text) for the progress line
  function scan(file, api) {
    var status = api.status || function () {}, res = { fields: {}, picks: [], text: '', how: 'none' };
    return loadImage(file).then(function (im) {
      res.photo = toJpeg(im);
      status('Reading the label…');
      return ocr(forOcr(im, LABEL_PART)).then(function (t) {
        res.text = t; var f = parseLabel(t);
        if (f.nums.length) return f;
        status('Reading the whole photo…');
        return ocr(forOcr(im, 1)).then(function (t2) { res.text = (t + '\n' + t2).trim(); return parseLabel(res.text) });
      }).catch(function () { return parseLabel('') }).then(function (f) {
        res.label = f;
        ['grader', 'grade', 'cert'].forEach(function (k) { if (f[k]) res.fields[k] = f[k] });
        var tries = f.nums.slice(0, 4);
        function next() {
          if (!tries.length) return Promise.resolve(null);
          var t = tries.shift();
          return api.lookup(t.variants).then(function (list) {
            var c = chooseCard(list || [], f);
            // a number with no "#" in text that doesn't look like a label could be noise: offer it, don't fill it in
            if (c && !t.hash && !/NARUTO|CCG|SERIES/i.test(res.text)) return { many: [c] };
            return c || ((list || []).length > 1 ? { many: list } : next());
          });
        }
        return next().then(function (card) {
          if (card && card.many) { res.picks = card.many.slice(0, 6); res.how = 'label'; return res }
          if (card) {
            res.how = 'label'; res.card = card;
            var p = pickPrinting(card, f), e = pickEdition(card, f);
            if (p) res.fields.printing = p; if (e) res.fields.edition = e;
            return res;
          }
          status('Comparing the card art…');
          var named = f.words.length ? api.byName(f.words) : Promise.resolve([]);
          return named.then(function (list) {
            var ids = (list || []).map(function (c) { return c.id });
            return artMatch(im, ids.length && ids.length <= 400 ? ids : null);
          }).then(function (m) {
            if (!m.length) return res;
            res.how = 'art';
            return api.byIds(m.map(function (x) { return x.id })).then(function (cs) {
              var by = {}; (cs || []).forEach(function (c) { by[c.id] = c });
              res.picks = m.map(function (x) { return by[x.id] }).filter(Boolean);
              return res;
            });
          });
        });
      });
    }).then(function (r) { return Promise.resolve(r.photo).then(function (b) { r.photo = b; return r }) });
  }

  root.JoninScan = { scan: scan, parseLabel: parseLabel, numberVariants: numberVariants, chooseCard: chooseCard,
    pickPrinting: pickPrinting, pickEdition: pickEdition, _artMatch: artMatch, _forOcr: forOcr };
})(typeof window !== 'undefined' ? window : globalThis);
