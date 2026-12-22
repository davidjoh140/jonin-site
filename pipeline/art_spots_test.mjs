/* Accuracy check for the scanner's art matching: listing photos vs every card with the same name. Prints a report.
     node pipeline/art_spots_test.mjs photos.json          # [[card id, photo url], ...]                              */
import fs from 'node:fs'; import { createRequire } from 'node:module'; import { grey, spotsOf, pool } from './art_spots.mjs';
const require = createRequire(import.meta.url), A = require('../public/art-match.js'), sharp = require('sharp');
const cards = JSON.parse(fs.readFileSync(new URL('../public/cards.json', import.meta.url))).cards, by = {}, C = {};
for (const c of cards) { C[`${c.s}:${c.n}`] = c; (by[A.slug(c.name)] ||= []).push(c); }
const P = JSON.parse(fs.readFileSync(process.argv[2])).filter((p) => C[p[0]]), need = new Set(P.map((p) => A.slug(C[p[0]].name))), R = {};
await pool([...need].flatMap((s) => by[s]), 10, async (c) => { const f = await spotsOf(c); if (f) R[`${c.s}:${c.n}`] = f; });
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const out = [];
await pool(P, 8, async ([id, url]) => {
  let b; try { const r = await fetch(url); if (!r.ok) return; b = Buffer.from(await r.arrayBuffer()); } catch { return; }
  b = await sharp(b).rotate().resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).removeAlpha().jpeg({ quality: 88 }).toBuffer();
  const m = await sharp(b).metadata(), W = m.width, H = m.height;
  const el = Array.from({ length: 3 }, () => `<ellipse cx="${(.2 + .6 * rnd()) * W}" cy="${(.2 + .6 * rnd()) * H}" rx="${.1 * W}" ry="${.3 * H}" transform="rotate(${rnd() * 180} ${W / 2} ${H / 2})"/>`).join('');
  const gl = await sharp(b).composite([{ input: await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><g fill="#fff" fill-opacity=".92">${el}</g></svg>`)).blur(W * .03).png().toBuffer() }]).blur(1.2).jpeg().toBuffer();
  const ar = Math.min(W, H) / Math.max(W, H), stock = ar >= .68 && ar <= .74;
  for (const [mode, buf] of [['as is', b], ['glare', gl]]) {
    const x = await grey(buf), t = Date.now(), f = A.photo(x.g, x.w, x.h), t1 = Date.now(), g = by[A.slug(C[id].name)].map((c) => `${c.s}:${c.n}`).filter((k) => R[k]);
    const s = g.map((k) => [k, A.score(R[k], f)]).sort((p, q) => q[1] - p[1]); if (!R[id]) return;
    out.push({ id, url, mode, stock, n: g.length, top: s[0][0], a: s[0][1], b: s[1]?.[1] || 0, rank: s.findIndex((y) => y[0] === id), own: s.find((y) => y[0] === id)[1], fms: t1 - t, ms: Date.now() - t1 });
  }
});
const pc = (a, b) => `${a}/${b} (${Math.round(100 * a / Math.max(1, b))}%)`;
for (const mode of ['as is', 'glare']) for (const stock of [false, true]) {
  const L = out.filter((o) => o.mode === mode && o.stock === stock); if (!L.length) continue;
  console.log(`\n${mode}, ${stock ? 'card-shaped' : 'real'} photos: first ${pc(L.filter((o) => !o.rank).length, L.length)}, top 3 ${pc(L.filter((o) => o.rank < 3 && o.own).length, L.length)}`);
  for (const n of [10, 14, 20, 28]) console.log(`   spots >= ${n}: ` + [1.3, 1.6, 2, 2.5].map((k) => { const K = L.filter((o) => o.a >= n && o.a >= k * o.b); return `${k}x locks ${pc(K.length, L.length)} wrong ${K.filter((o) => o.rank).length}`; }).join(' | '));
  for (const o of L.filter((o) => o.rank && o.a >= 10 && o.a >= 1.3 * o.b)) console.log('   wrong:', JSON.stringify([o.id, o.top, o.a, o.b, o.own, o.url]));
}
const med = (k) => out.map((o) => o[k]).sort((a, b) => a - b)[out.length >> 1]; console.log('\nmedian ms: photo', med('fms'), 'compare', med('ms'), 'cards per name', med('n'));
