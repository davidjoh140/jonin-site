/* Art spots for the raw card scanner (David, Dec 22 2026): one small file per card name that more than one card has
   ("kakashi-hatake" -> all Kakashi Hatakes), read by public/art-match.js on the phone when the number can't be read.
   Same code builds and reads them (art-match.js). No AI. Only changed files are rewritten.
     npm i sharp && node pipeline/art_spots.mjs            # writes public/art-spots/<name>.bin                      */
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), A = require('../public/art-match.js'), sharp = require('sharp');
const PUB = path.join(import.meta.dirname, '..', 'public'), OUT = path.join(PUB, 'art-spots');
export const grey = async (buf) => {
  const m = await sharp(buf).removeAlpha().toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { g: A.toGrey(m.data, m.info.width * m.info.height), w: m.info.width, h: m.info.height };
};
export const cardImage = async (c) => {
  const f = path.join(PUB, 'scans', c.s, c.n + '.webp'); if (fs.existsSync(f)) return fs.readFileSync(f);
  for (const u of [c.img, c.th]) {
    if (!/^https:/.test(u || '')) continue;
    for (let i = 0; i < 3; i++) { try { const r = await fetch(u); if (r.ok) return Buffer.from(await r.arrayBuffer()); if (r.status === 404) break; } catch { /* again */ } await new Promise((k) => setTimeout(k, 800)); }
  }
  return null;
};
export async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } })); }
export const spotsOf = async (c) => { const b = await cardImage(c); if (!b) return null; const x = await grey(b); return A.refOf(x.g, x.w, x.h); };
if (process.argv[1] === import.meta.filename) {
  const groups = {}; for (const c of JSON.parse(fs.readFileSync(path.join(PUB, 'cards.json'))).cards) (groups[A.slug(c.name)] ||= []).push(c);
  fs.mkdirSync(OUT, { recursive: true });
  const todo = Object.entries(groups).filter(([s, g]) => s && g.length > 1), missing = []; let bytes = 0, wrote = 0, cards = 0;
  await pool(todo, 10, async ([s, g]) => {
    const out = []; let failed = false;
    for (const c of g) { const f = await spotsOf(c).catch(() => null); if (f && f.n) out.push({ id: `${c.s}:${c.n}`, f }); else { missing.push(`${c.s}:${c.n}`); failed ||= !!(c.img || c.th); } }
    const file = path.join(OUT, s + '.bin'), u = Buffer.from(A.pack(out)); bytes += u.length; cards += out.length;
    if (failed && fs.existsSync(file)) return;   // an image didn't load: keep the file we have
    if (!fs.existsSync(file) || !fs.readFileSync(file).equals(u)) { fs.writeFileSync(file, u); wrote++; }
  });
  const keep = new Set(todo.map(([s]) => s + '.bin')); for (const f of fs.readdirSync(OUT)) if (!keep.has(f)) fs.unlinkSync(path.join(OUT, f));
  console.log(`${todo.length} names, ${cards} cards, ${(bytes / 1e6).toFixed(1)} MB, ${wrote} files written, no picture: ${missing.length} ${missing.slice(0, 20).join(' ')}`);
  if (cards < 1500) process.exit(1);
}
