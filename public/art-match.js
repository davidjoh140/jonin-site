/* Art matcher for the raw card scanner (David, Dec 22 2026): tells cards with the same name apart by their picture
   ("which Kakashi is it?") when the number can't be read. Runs on the phone in a worker. No AI, no server.
   How: finds small distinctive spots (corners) in the art, describes each with 256 bits, and counts how many of a card's
   spots show up in the photo in the same arrangement. The same file builds the cards' spots (pipeline/art_spots.mjs,
   saved per card name under /art-spots/) and reads the photo, so both sides always agree.
   Changing anything in features() means rebuilding /art-spots/ (bump VER in both places it is checked). */
(function (root) {
  'use strict';
  var VER = 1, LEVELS = 8, STEP = 1.2, EDGE = 18, HALF = 15, FAST_T = 7;
  var REF_H = 500, ART_H = 0.6, REF_MAX = 320, PHOTO_MAX = 760, PHOTO_N = 1100;   // PLACEHOLDERS (tuned on listing photos)
  // 256 point pairs, fixed random (seeded), gaussian around the spot
  var PAT = (function () {
    var s = 1234567, r = function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
    var g = function () { var v; do { v = Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.283185307 * r()) * 5.6; } while (Math.abs(v) > 12); return v; };
    var a = new Float32Array(1024); for (var i = 0; i < 1024; i++) a[i] = g(); return a;
  })();
  var CIRC = [[0, -3], [1, -3], [2, -2], [3, -1], [3, 0], [3, 1], [2, 2], [1, 3], [0, 3], [-1, 3], [-2, 2], [-3, 1], [-3, 0], [-3, -1], [-2, -2], [-1, -3]];
  var UMAX = (function () { var u = []; for (var v = 0; v <= HALF; v++) u[v] = Math.floor(Math.sqrt(HALF * HALF - v * v)); return u; })();

  function resize(src, w, h, W, H) {   // area average down, bilinear up
    var out = new Uint8Array(W * H), sx = w / W, sy = h / H, x, y;
    if (sx <= 1.3 && sy <= 1.3) {
      for (y = 0; y < H; y++) {
        var fy = Math.max(0, Math.min(h - 1.001, (y + .5) * sy - .5)), y0 = fy | 0, by = fy - y0, r0 = y0 * w, r1 = Math.min(h - 1, y0 + 1) * w;
        for (x = 0; x < W; x++) {
          var fx = Math.max(0, Math.min(w - 1.001, (x + .5) * sx - .5)), x0 = fx | 0, bx = fx - x0, x1 = Math.min(w - 1, x0 + 1);
          out[y * W + x] = (src[r0 + x0] * (1 - bx) + src[r0 + x1] * bx) * (1 - by) + (src[r1 + x0] * (1 - bx) + src[r1 + x1] * bx) * by + .5;
        }
      }
      return out;
    }
    for (y = 0; y < H; y++) {
      var ya = Math.floor(y * sy), yb = Math.max(ya + 1, Math.min(h, Math.round((y + 1) * sy)));
      for (x = 0; x < W; x++) {
        var xa = Math.floor(x * sx), xb = Math.max(xa + 1, Math.min(w, Math.round((x + 1) * sx))), t = 0, n = 0;
        for (var yy = ya; yy < yb; yy++) for (var xx = xa; xx < xb; xx++) { t += src[yy * w + xx]; n++; }
        out[y * W + x] = t / n + .5;
      }
    }
    return out;
  }
  function blur(s, w, h) {   // 1 4 6 4 1 twice over (sigma ~1.4)
    var a = new Uint8Array(w * h), t = new Float32Array(w * h), x, y, i;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x; t[i] = x < 2 || x > w - 3 ? s[i] : (s[i - 2] + s[i + 2] + 4 * (s[i - 1] + s[i + 1]) + 6 * s[i]) / 16; }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x; a[i] = y < 2 || y > h - 3 ? t[i] : (t[i - 2 * w] + t[i + 2 * w] + 4 * (t[i - w] + t[i + w]) + 6 * t[i]) / 16 + .5; }
    return a;
  }
  // corners of one level: FAST-9, ranked by Harris score, best per grid cell first
  function corners(s, w, h, want) {
    var off = CIRC.map(function (c) { return c[1] * w + c[0]; }), sc = new Float32Array(w * h), list = [], x, y, i, k;
    for (y = EDGE; y < h - EDGE; y++) for (x = EDGE; x < w - EDGE; x++) {
      i = y * w + x; var p = s[i], hi = p + FAST_T, lo = p - FAST_T, a = s[i + off[0]], b = s[i + off[8]], c = s[i + off[4]], d = s[i + off[12]];
      if (!((a > hi) + (b > hi) + (c > hi) + (d > hi) >= 2 || (a < lo) + (b < lo) + (c < lo) + (d < lo) >= 2)) continue;
      var up = 0, dn = 0, ok = false;
      for (k = 0; k < 25; k++) { var q = s[i + off[k & 15]]; up = q > hi ? up + 1 : 0; dn = q < lo ? dn + 1 : 0; if (up >= 9 || dn >= 9) { ok = true; break; } }
      if (!ok) continue;
      var xx = 0, yy = 0, xy = 0;
      for (var v = -3; v <= 3; v++) for (var u = -3; u <= 3; u++) {
        var j = i + v * w + u, gx = (s[j + 1] - s[j - 1]) * 2 + s[j - w + 1] - s[j - w - 1] + s[j + w + 1] - s[j + w - 1], gy = (s[j + w] - s[j - w]) * 2 + s[j + w - 1] - s[j - w - 1] + s[j + w + 1] - s[j - w + 1];
        xx += gx * gx; yy += gy * gy; xy += gx * gy;
      }
      var R = xx * yy - xy * xy - .04 * (xx + yy) * (xx + yy); if (R > 0) { sc[i] = R; list.push(i); }
    }
    list = list.filter(function (i) { var r = sc[i]; return r >= sc[i - 1] && r > sc[i + 1] && r >= sc[i - w] && r > sc[i + w] && r >= sc[i - w - 1] && r > sc[i + w + 1] && r >= sc[i - w + 1] && r > sc[i + w - 1]; });
    list.sort(function (a, b) { return sc[b] - sc[a] || a - b; });
    // spread over the picture, so a busy or shiny patch doesn't take every spot
    var cell = Math.max(24, Math.sqrt((w - 2 * EDGE) * (h - 2 * EDGE) / Math.max(1, want) * 5)), cap = 6, cnt = {}, out = [], rest = [];
    list.forEach(function (i) { var key = ((i / w | 0) / cell | 0) * 999 + ((i % w) / cell | 0); if ((cnt[key] = (cnt[key] || 0) + 1) <= cap) out.push(i); else rest.push(i); });
    return out.concat(rest).slice(0, want);
  }
  function features(grey, w, h, max) {
    var X = [], Y = [], A = [], L = [], D = [], share = [], t = 0, l;
    for (l = 0; l < LEVELS; l++) { share[l] = Math.pow(1 / STEP, 2 * l); t += share[l]; }
    for (l = 0; l < LEVELS; l++) {
      var k = Math.pow(STEP, l), W = Math.round(w / k), H = Math.round(h / k); if (Math.min(W, H) < 2 * EDGE + 8) break;
      var s = l ? resize(grey, w, h, W, H) : grey, c = corners(s, W, H, Math.round(max * share[l] / t)), b = blur(s, W, H);
      for (var n = 0; n < c.length; n++) {
        var i = c[n], m10 = 0, m01 = 0;
        for (var v = -HALF; v <= HALF; v++) { var um = UMAX[Math.abs(v)], row = i + v * W; for (var u = -um; u <= um; u++) { var g = s[row + u]; m10 += u * g; m01 += v * g; } }
        var an = Math.atan2(m01, m10), ca = Math.cos(an), sa = Math.sin(an), d = [0, 0, 0, 0, 0, 0, 0, 0];
        for (var q = 0; q < 256; q++) {
          var a = q * 4, x1 = PAT[a], y1 = PAT[a + 1], x2 = PAT[a + 2], y2 = PAT[a + 3];
          if (b[i + Math.round(sa * x1 + ca * y1) * W + Math.round(ca * x1 - sa * y1)] < b[i + Math.round(sa * x2 + ca * y2) * W + Math.round(ca * x2 - sa * y2)]) d[q >> 5] |= 1 << (q & 31);
        }
        X.push((i % W + .5) * w / W); Y.push(((i / W | 0) + .5) * h / H); A.push(an); L.push(l); for (q = 0; q < 8; q++) D.push(d[q]);
      }
    }
    return { n: X.length, x: Float32Array.from(X), y: Float32Array.from(Y), a: Float32Array.from(A), l: Uint8Array.from(L), d: Int32Array.from(D) };
  }
  function toGrey(rgba, n) { var g = new Uint8Array(n); for (var i = 0; i < n; i++) g[i] = rgba[i * 4] * .299 + rgba[i * 4 + 1] * .587 + rgba[i * 4 + 2] * .114 + .5; return g; }
  function photo(grey, w, h) { var k = Math.min(1, PHOTO_MAX / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k); return features(k < 1 ? resize(grey, w, h, W, H) : grey, W, H, PHOTO_N); }
  function refOf(grey, w, h) { var W = Math.round(w * REF_H / h), g = resize(grey, w, h, W, REF_H), H = Math.round(REF_H * ART_H); return features(g.subarray(0, W * H), W, H, REF_MAX); }
  function pop(v) { v = v - ((v >>> 1) & 0x55555555); v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24; }
  // How many of the card's spots are in the photo, in one consistent arrangement.
  function score(r, p) {
    var m = [], i, j, k;
    for (i = 0; i < r.n; i++) {
      var b1 = 999, b2 = 999, bj = -1, o = i * 8, r0 = r.d[o], r1 = r.d[o + 1], r2 = r.d[o + 2], r3 = r.d[o + 3], r4 = r.d[o + 4], r5 = r.d[o + 5], r6 = r.d[o + 6], r7 = r.d[o + 7];
      for (j = 0; j < p.n; j++) {
        var q = j * 8, d = pop(r0 ^ p.d[q]) + pop(r1 ^ p.d[q + 1]) + pop(r2 ^ p.d[q + 2]); if (d >= b2) continue;
        d += pop(r3 ^ p.d[q + 3]) + pop(r4 ^ p.d[q + 4]); if (d >= b2) continue;
        d += pop(r5 ^ p.d[q + 5]) + pop(r6 ^ p.d[q + 6]) + pop(r7 ^ p.d[q + 7]);
        if (d < b1) { if (bj < 0 || Math.abs(p.x[j] - p.x[bj]) + Math.abs(p.y[j] - p.y[bj]) > 6) b2 = b1; b1 = d; bj = j; }
        else if (d < b2 && Math.abs(p.x[j] - p.x[bj]) + Math.abs(p.y[j] - p.y[bj]) > 6) b2 = d;
      }
      if (b1 <= 84 && b1 < .86 * b2) m.push([i, bj]);
    }
    if (m.length < 6) return 0;
    // every match proposes a placement (position, size, turn); keep the one most others agree with, then fit it properly
    var best = 0, bi = null;
    for (k = 0; k < m.length; k++) {
      var a = m[k][0], b = m[k][1], z = Math.pow(STEP, p.l[b] - r.l[a]), t = p.a[b] - r.a[a], c = z * Math.cos(t), s = z * Math.sin(t), tol = 22 * z, inl = [];
      for (i = 0; i < m.length; i++) { var dx = r.x[m[i][0]] - r.x[a], dy = r.y[m[i][0]] - r.y[a], ex = p.x[b] + c * dx - s * dy - p.x[m[i][1]], ey = p.y[b] + s * dx + c * dy - p.y[m[i][1]]; if (ex * ex + ey * ey < tol * tol) inl.push(m[i]); }
      if (inl.length > best) { best = inl.length; bi = inl; }
    }
    if (best < 5) return 0;
    for (var it = 0; it < 4; it++) {
      var F = affine(r, p, bi); if (!F) return 0;
      var det = Math.sqrt(Math.abs(F[0] * F[4] - F[1] * F[3])), tl = (it < 2 ? 14 : 8) * det, nx = [], used = {};
      if (det < .15 || det > 6 || F[0] * F[4] - F[1] * F[3] <= 0) return 0;
      for (i = 0; i < m.length; i++) { var X = r.x[m[i][0]], Y = r.y[m[i][0]], e = F[0] * X + F[1] * Y + F[2] - p.x[m[i][1]], f = F[3] * X + F[4] * Y + F[5] - p.y[m[i][1]]; if (e * e + f * f < tl * tl) { nx.push(m[i]); used[(X / 9 | 0) * 999 + (Y / 9 | 0)] = 1; } }
      if (nx.length < 5) return 0; bi = nx; best = Object.keys(used).length;   // spots on top of each other count once
    }
    return best;
  }
  function affine(r, p, m) {   // least squares
    var n = m.length, mx = 0, my = 0, ux = 0, uy = 0, i; for (i = 0; i < n; i++) { mx += r.x[m[i][0]]; my += r.y[m[i][0]]; ux += p.x[m[i][1]]; uy += p.y[m[i][1]]; } mx /= n; my /= n; ux /= n; uy /= n;
    var xx = 0, xy = 0, yy = 0, xu = 0, yu = 0, xv = 0, yv = 0;
    for (i = 0; i < n; i++) { var x = r.x[m[i][0]] - mx, y = r.y[m[i][0]] - my, u = p.x[m[i][1]] - ux, v = p.y[m[i][1]] - uy; xx += x * x; xy += x * y; yy += y * y; xu += x * u; yu += y * u; xv += x * v; yv += y * v; }
    var D = xx * yy - xy * xy; if (D < 1e3) return null;
    var a = (xu * yy - yu * xy) / D, b = (yu * xx - xu * xy) / D, c = (xv * yy - yv * xy) / D, d = (yv * xx - xv * xy) / D;
    return [a, b, ux - a * mx - b * my, c, d, uy - c * mx - d * my];
  }
  /* File per card name: "AS" + VER, count of cards (u16), then per card: id length (u8), id, spots (u16), then per spot
     x, y (u16, tenths), turn (u8), level (u8), 32 description bytes. */
  function pack(cards) {
    var enc = new TextEncoder(), ids = cards.map(function (c) { return enc.encode(c.id); }), len = 5; cards.forEach(function (c, i) { len += 3 + ids[i].length + c.f.n * 38; });
    var u = new Uint8Array(len), v = new DataView(u.buffer), o = 5; u[0] = 65; u[1] = 83; u[2] = VER; v.setUint16(3, cards.length, true);
    cards.forEach(function (c, i) {
      u[o++] = ids[i].length; u.set(ids[i], o); o += ids[i].length; v.setUint16(o, c.f.n, true); o += 2;
      for (var k = 0; k < c.f.n; k++) { v.setUint16(o, Math.round(c.f.x[k] * 10), true); v.setUint16(o + 2, Math.round(c.f.y[k] * 10), true); u[o + 4] = Math.round((c.f.a[k] + Math.PI) / (2 * Math.PI) * 255); u[o + 5] = c.f.l[k]; for (var q = 0; q < 8; q++) v.setInt32(o + 6 + q * 4, c.f.d[k * 8 + q], true); o += 38; }
    });
    return u;
  }
  function unpack(u) {
    if (u[0] !== 65 || u[1] !== 83 || u[2] !== VER) return null;
    var v = new DataView(u.buffer, u.byteOffset, u.byteLength), dec = new TextDecoder(), o = 5, out = [];
    for (var i = v.getUint16(3, true); i > 0; i--) {
      var L = u[o++], id = dec.decode(u.subarray(o, o + L)); o += L; var n = v.getUint16(o, true); o += 2;
      var f = { n: n, x: new Float32Array(n), y: new Float32Array(n), a: new Float32Array(n), l: new Uint8Array(n), d: new Int32Array(n * 8) };
      for (var k = 0; k < n; k++) { f.x[k] = v.getUint16(o, true) / 10; f.y[k] = v.getUint16(o + 2, true) / 10; f.a[k] = u[o + 4] / 255 * 2 * Math.PI - Math.PI; f.l[k] = u[o + 5]; for (var q = 0; q < 8; q++) f.d[k * 8 + q] = v.getInt32(o + 6 + q * 4, true); o += 38; }
      out.push({ id: id, f: f });
    }
    return out;
  }
  var slug = function (name) { return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
  var api = { VER: VER, features: features, photo: photo, refOf: refOf, score: score, toGrey: toGrey, pack: pack, unpack: unpack, slug: slug };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.JoninArt = api;
  /* As a worker: {id, slug, rgba, w, h} -> {id, scores: [[card id, spots], ...] best first} or {id, none: true}. */
  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    var files = {}, held = null;
    var load = function (s) { return files[s] || (files[s] = fetch('/art-spots/' + s + '.bin?v=' + VER).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (b) { return b && b.byteLength > 5 ? unpack(new Uint8Array(b)) : null; }).catch(function () { delete files[s]; return null; })); };
    root.onmessage = function (e) {
      var m = e.data; if (m.warm) { load(m.warm); return; }
      // "Is that card still there?" (slab-scan.js HOLD): remember a card's picture, then score each look against it
      if (m.hold) { held = features(toGrey(m.rgba, m.w * m.h), m.w, m.h, REF_MAX); root.postMessage({ id: m.id, n: held.n }); return; }
      if (m.still) { root.postMessage({ id: m.id, score: held ? score(held, features(toGrey(m.rgba, m.w * m.h), m.w, m.h, 700)) : 0 }); return; }
      load(m.slug).then(function (cards) {
        if (!cards) { root.postMessage({ id: m.id, none: true }); return; }
        var t = Date.now(), f = photo(toGrey(m.rgba, m.w * m.h), m.w, m.h);
        var s = cards.map(function (c) { return [c.id, score(c.f, f)]; }).sort(function (a, b) { return b[1] - a[1]; });
        root.postMessage({ id: m.id, scores: s, ms: Date.now() - t });
      });
    };
  }
})(typeof self !== 'undefined' ? self : this);
