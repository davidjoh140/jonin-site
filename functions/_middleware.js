// jonin.cards/@handle collection pages (David, Dec 17 2026).
//
// Only runs for /@* (public/_routes.json), so the rest of the site stays plain static files.
//   /@handle            -> the homepage app (index.html) opened on that member's profile, with the member's own
//                          title, description and share image in the page head, so Instagram / iMessage / Discord
//                          previews show "<handle>'s collection" instead of the Jonin homepage.
//   /@handle/card.png   -> the member's 1200x630 link-preview image (drawn by pipeline/profile_cards.py into R2)
//   /@handle/story.png  -> the member's 1080x1920 Story image (same job). Same-origin so the Share panel can download it.
// Renamed members: the old @ keeps forwarding for 30 days (handle_history, db/126). Private or unknown profiles get the
// normal page with a "private, or the link is wrong" message, and no member details.
const SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co';
const KEY = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';   // public key, same one the site's own scripts use
const IMG = 'https://img.jonin.cards/';
const HANDLE = /^[A-Za-z0-9_.-]{1,40}$/;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ver = k => (k && (k.match(/-([0-9a-f]{8})\.png$/) || [])[1]) || '';

async function lookup(handle) {
  const r = await fetch(SUPA + '/rest/v1/rpc/profile_page', {
    method: 'POST',
    headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ h: handle }),
    cf: { cacheTtl: 0 },
  });
  if (!r.ok) throw new Error('profile_page ' + r.status);
  const rows = await r.json();
  return rows && rows[0];
}

function setMeta(html, p, handle, origin) {
  const ok = p && p.status === 'ok';
  const who = ok ? p.handle : handle;
  const title = ok ? `${who}'s Naruto CCG collection${p.title ? ' · ' + p.title : ''} | Jonin` : 'Collector profile | Jonin';
  const bits = ok ? [p.cards ? p.cards.toLocaleString('en-US') + ' different cards' : '', p.slabs ? p.slabs + ' slabs' : ''].filter(Boolean).join(' · ') : '';
  const desc = ok ? `See ${who}'s Naruto CCG collection on Jonin${bits ? ': ' + bits : ''}.` : 'A Naruto CCG collection on Jonin, the Bandai Naruto CCG card database.';
  const url = origin + '/@' + who;
  const img = ok && p.og_key ? `${url}/card.png?v=${ver(p.og_key)}` : origin + '/og.png';
  const rep = [
    [/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`],
    [/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${esc(url)}"><meta name="robots" content="noindex">`],
    [/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(desc)}">`],
    [/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(title.replace(/ \| Jonin$/, ''))}">`],
    [/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${esc(desc)}">`],
    [/<meta property="og:image"[^>]*>/, `<meta property="og:image" content="${esc(img)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`],
    [/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${esc(url)}"><meta property="og:type" content="profile">`],
  ];
  for (const [re, to] of rep) html = html.replace(re, to);
  // Relative links (symbols/, cards.json) resolve from the site root; JONIN_PROFILE opens the profile view in home.js.
  const boot = `<base href="/"><script>window.JONIN_PROFILE=${JSON.stringify({ slug: ok ? p.slug : '', handle: who }).replace(/</g, '\\u003c')};document.documentElement.classList.add('nossr')</script>`;
  return html.replace(/<head>/, '<head>' + boot);
}

export async function onRequest(ctx) {
  const { request, env, next } = ctx;
  const u = new URL(request.url);
  const m = u.pathname.match(/^\/@([^/]+)(\/(card|story)\.png)?(\/)?$/);
  if (!m) return next();
  let handle;
  try { handle = decodeURIComponent(m[1]); } catch (_) { return next(); }
  if (!HANDLE.test(handle)) return next();
  if (m[4] && !m[2]) return Response.redirect(u.origin + '/@' + handle + u.search, 301);   // /@x/ -> /@x

  let p = null;
  try { p = await lookup(handle); } catch (_) { p = null; }

  if (p && p.status === 'moved' && p.redirect_to) {
    return Response.redirect(u.origin + '/@' + encodeURIComponent(p.redirect_to) + (m[2] || '') + u.search, 301);
  }
  // Exact capitalization in the address bar (jonin.cards/@adsil_cs -> /@Adsil_cs).
  if (p && p.status === 'ok' && p.handle !== handle) {
    return Response.redirect(u.origin + '/@' + encodeURIComponent(p.handle) + (m[2] || '') + u.search, 301);
  }

  if (m[2]) {   // share images
    const key = p && p.status === 'ok' ? (m[3] === 'card' ? p.og_key : p.story_key) : null;
    if (!key) {
      if (m[3] === 'card') return env.ASSETS.fetch(new Request(u.origin + '/og.png'));
      return new Response('Not ready yet', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    const img = await fetch(IMG + key, { cf: { cacheEverything: true, cacheTtl: 86400 } });
    if (!img.ok) return new Response('Not found', { status: 404 });
    const h = new Headers({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=900' });
    if (m[3] === 'story') h.set('Content-Disposition', `attachment; filename="${p.handle}-jonin-collection.png"`);
    return new Response(img.body, { headers: h });
  }

  const page = await env.ASSETS.fetch(new Request(u.origin + '/'));
  const html = setMeta(await page.text(), p, handle, u.origin);
  const status = !p || p.status === 'missing' ? 404 : 200;
  return new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' },
  });
}
