// ==UserScript==
// @name         Jonin: Card Ladder sales
// @namespace    https://jonin.cards
// @version      1.2
// @description  Once a day, reads new Naruto sales from Card Ladder in David's own browser and sends them to Jonin.
// @match        https://app.cardladder.com/*
// @match        https://www.cardladder.com/*
// @match        https://jonin.cards/*
// @match        https://130point.com/*
// @match        https://www.ebay.com/*
// @noframes
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_openInTab
// @grant        window.close
// @connect      cfzpayanhvvqtkuqfgof.supabase.co
// @updateURL    https://raw.githubusercontent.com/davidjoh140/jonin-site/main/tools/jonin-cardladder.user.js
// @downloadURL  https://raw.githubusercontent.com/davidjoh140/jonin-site/main/tools/jonin-cardladder.user.js
// ==/UserScript==
//
// How it works (David, Jan 1 2027):
// - On jonin.cards, 130point and eBay it does one thing: if the last good pull is over 20 hours old, it opens Card Ladder
//   in a background tab. Nothing on those pages is read or changed.
// - In that tab it runs the SEARCHES below (newest sales first), scrolls until it reaches sales it already covered, and
//   sends each row to cardladder_raw (db/071, db/072). Then the tab closes itself.
// - import_cardladder.py (hourly) does the rest: duplicates, lots, and asking eBay whether eBay sales really sold.
// - It never jumps to the front. Logged out, page changed, or list cut short: the tab stays open with a warning sign in
//   its name, and the day is not marked done, so the
//   next pull starts from the last GOOD one. No gaps.
// - The key is asked for once and kept in Tampermonkey's storage (not in this public file).

(function () {
  'use strict';
  const SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co';
  const ANON = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';   // the public site key (safe to share)
  const SEARCHES = ['naruto ccg psa', 'naruto bandai psa', 'naruto ccg'];   // slabs first; the 2nd finds titles without "CCG"
  const LAST_HAND_PULL = Date.UTC(2027, 0, 1, 12);   // the first run carries on from here
  const EVERY_H = 20;               // PLACEHOLDER: one pull a day
  const RETRY_H = 6;                // PLACEHOLDER: after a failed pull, wait this long before opening a tab again
  const OVERLAP_DAYS = [7, 7, 3];   // PLACEHOLDER, per search: re-read this far back, for sales Card Ladder adds late
  const LIST_MAX = 1000;            // Card Ladder stops loading a list somewhere past this (1,120 on Jan 1 2027)
  const PAGE = 20;                  // Card Ladder loads 20 sales at a time
  // Japanese/Chinese cards and other Naruto card lines that aren't the English CCG
  const SKIP = /\b(kayou|japan|japanese|jpn?|carddass|chinese|korean|narutimate|ultimate cross|chakra card|boruto|hologram)\b/i;

  const H = 36e5;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const host = location.hostname;
  const ready = new Promise((r) => (document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', r, { once: true }) : r()));
  const age = (name) => (Date.now() - GM_getValue(name, 0)) / H;
  const url = (q) => 'https://app.cardladder.com/sales-history?q=' + encodeURIComponent(q);

  function openTab() {
    GM_setValue('last_try', Date.now());          // first, so a second page can't open another one
    GM_openInTab(url(SEARCHES[0]) + '#jonin', { active: false, insert: true, setParent: true });
  }

  // ---- other sites: open Card Ladder when a pull is due ----
  if (host !== 'app.cardladder.com' && host !== 'www.cardladder.com') {
    if (GM_getValue('stage_key', '') && age('last_ok') > EVERY_H && age('last_try') > RETRY_H) openTab();
    return;
  }

  // ---- the little Jonin box ----
  let msgEl = null;
  function showBox() {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483647;background:#1c1c1c;color:#fff;' +
      'font:13px/1.4 system-ui,sans-serif;padding:10px 12px;border-radius:10px;box-shadow:0 4px 16px #0006;' +
      'border-left:4px solid #e8572a;max-width:320px';
    box.innerHTML = '<b>Jonin</b> · Card Ladder sales<div id="jcl-msg" style="margin:4px 0 6px"></div>' +
      '<button id="jcl-go" style="background:#e8572a;color:#fff;border:0;border-radius:6px;padding:4px 10px;cursor:pointer">Pull now</button>';
    document.body.appendChild(box);
    msgEl = box.querySelector('#jcl-msg');
    box.querySelector('#jcl-go').onclick = () => {
      if (!GM_getValue('stage_key', '')) {
        const k = (window.prompt('Jonin Card Ladder: paste the key from Claude (asked only once)') || '').trim();
        if (!k) return;
        GM_setValue('stage_key', k);
      }
      start();
    };
    const ok = GM_getValue('last_ok', 0);
    msg(!GM_getValue('stage_key', '') ? 'Click Pull now and paste the key to finish setup.'
      : ok ? 'Last pull: ' + new Date(ok).toLocaleString() : 'Ready.');
  }
  const msg = (t) => { if (msgEl) msgEl.textContent = t; };

  // ---- one pull = one page load per search; the job lives in this tab only ----
  const getJob = () => JSON.parse(sessionStorage.getItem('jonin_job') || 'null');
  const setJob = (j) => (j ? sessionStorage.setItem('jonin_job', JSON.stringify(j)) : sessionStorage.removeItem('jonin_job'));

  function start(auto) {
    const from = GM_getValue('last_ok', 0) || LAST_HAND_PULL;
    GM_setValue('last_try', Date.now());
    setJob({ i: 0, auto: !!auto, read: 0, fresh: 0, started: Date.now(),
             since: OVERLAP_DAYS.map((d) => new Date(from - d * 24 * H).toISOString().slice(0, 10)) });
    if (auto) return;
    location.assign(url(SEARCHES[0]) + '&t=' + Date.now());
  }

  function stage(rows) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'POST', url: `${SUPA}/rest/v1/rpc/cardladder_stage`,
        headers: { 'Content-Type': 'application/json', apikey: ANON },
        data: JSON.stringify({ p_key: GM_getValue('stage_key', ''), p_rows: rows }),
        onload: (r) => {
          if (r.status >= 200 && r.status < 300) return resolve(Number(r.responseText) || 0);
          if (/bad key/.test(r.responseText)) GM_setValue('stage_key', '');
          reject(new Error(/bad key/.test(r.responseText) ? 'the key is wrong. Click Pull now and paste it again.'
            : `Jonin didn't take the sales (${r.status}).`));
        },
        onerror: () => reject(new Error("couldn't reach Jonin.")),
      });
    });
  }

  // Same id as the Dec 1 pull, so nothing comes in twice.
  const hash = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };

  function read(a, q) {
    const t = a.innerText.split('\n').map((s) => s.trim()).filter(Boolean);
    const iDate = t.indexOf('Date Sold'), iType = t.indexOf('Type'), iPrice = t.indexOf('Price');
    if (iDate < 2 || iPrice < 0) return null;
    const d = new Date(t[iDate + 1] + ' 12:00 UTC'), price = parseFloat((t[iPrice + 1] || '').replace(/[$,]/g, ''));
    if (isNaN(d) || !(price > 0)) return null;
    const title = t.slice(1, iDate).join(' '), m = a.href.match(/ebay\.com\/itm\/(\d+)/), el = a.querySelector('img');
    const img = (el && (el.getAttribute('data-src') || el.getAttribute('src'))) || '';
    return { item_id: m ? m[1] : 'other:' + t[0].toLowerCase() + ':' + hash(title + d.toISOString() + price), title,
             sold_on: d.toISOString().slice(0, 10), sale_type: iType >= 0 ? t[iType + 1] : null, price, source: t[0],
             query: q, image_url: /^https:/.test(img) ? img : null };
  }

  const items = () => [...document.querySelectorAll('div.results a.list-item')];

  async function waitFor(test, ms) {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(250)) if (test()) return true;
    return false;
  }

  // Card Ladder loads more when it hears a scroll, and Chrome sends none to a hidden tab, so the script sends it itself.
  // 'instant' matters: Card Ladder's page scrolls with an animation, and a hidden tab never plays it, so the page stayed
  // at the top and the list "stopped loading" (v1.1).
  function loadMore() {
    document.querySelector('div.results').lastElementChild.scrollIntoView({ behavior: 'instant', block: 'end' });
    window.dispatchEvent(new Event('scroll'));
  }

  async function collect(job) {
    const q = SEARCHES[job.i], since = job.since[job.i], done = new WeakSet();
    if (!await waitFor(() => items().length, 40000)) throw new Error('no sales showed up. Are you logged in to Card Ladder Pro?');
    let oldest = '9999', bad = 0;
    for (;;) {
      const batch = [];
      for (const a of items()) {
        if (done.has(a)) continue;
        done.add(a);
        const r = read(a, q);
        if (!r) { bad++; continue; }
        if (r.sold_on > oldest) throw new Error('the list isn\'t newest first. Set the sort to Date Sold, newest first.');
        oldest = r.sold_on;
        if (r.sold_on >= since && !SKIP.test(r.title)) batch.push(r);
      }
      const n = items().length;
      if (bad > n / 4) throw new Error('Card Ladder changed its page, so the script can\'t read it. Tell Claude.');
      if (batch.length) { job.read += batch.length; job.fresh += await stage(batch); setJob(job); }
      msg(`Working, search ${job.i + 1} of ${SEARCHES.length}: back to ${oldest}. New: ${job.fresh}`);
      if (oldest < since) return;
      let more = false;
      for (let tries = 0; tries < 3 && !more; tries++) { loadMore(); more = await waitFor(() => items().length > n, 8000); }
      if (!more) {
        if (n >= LIST_MAX) { job.note = `Card Ladder's list ended at ${oldest}, older raw sales were not read.`; return; }
        if (n % PAGE === 0) throw new Error(`the list stopped loading at ${oldest}. Click Pull now to try again.`);
        return;                                  // a part-filled last page = the real end of the list
      }
      await sleep(800);                          // stay polite
    }
  }

  async function run(job) {
    const go = document.querySelector('#jcl-go');
    go.style.display = 'none';                   // a second click would start over
    msg(`Working, search ${job.i + 1} of ${SEARCHES.length}. You can use other tabs.`);
    try {
      await collect(job);
      job.i++;
      if (job.i < SEARCHES.length) { setJob(job); location.assign(url(SEARCHES[job.i])); return; }
      setJob(null);
      GM_setValue('last_ok', job.started);
      msg(`Done. ${job.read} sales read, ${job.fresh} new to Jonin. ${job.note || ''}`);
      if (job.auto) { await sleep(3000); window.close(); }
    } catch (e) {
      setJob(null);
      msg('Stopped: ' + e.message);
      document.title = '⚠ Jonin: Card Ladder';
    }
    go.style.display = '';
  }

  // ---- logged out: Card Ladder sends the tab to its public site ----
  if (host === 'www.cardladder.com') {
    if (location.pathname.includes('/sales-history') && age('last_try') < 0.1 && age('last_ok') > age('last_try')) {
      ready.then(() => {
        showBox();
        msg('Card Ladder is logged out. Click Login (top right). The pull starts once you are in.');
        document.title = '⚠ Jonin: log in';
        GM_setValue('needs_login', true);
      });
    }
    return;
  }

  // ---- app.cardladder.com ----
  if (location.hash === '#jonin') start(true);
  ready.then(() => {
    showBox();
    const job = getJob();
    if (job && location.pathname === '/sales-history') {
      // Logged out, the page leaves for www.cardladder.com before the list loads, and the job ends there.
      run(job).then(() => { if (age('last_ok') < 1) GM_setValue('needs_login', false); });
    } else if (GM_getValue('needs_login', false) && GM_getValue('stage_key', '')) {
      GM_setValue('needs_login', false);
      openTab();                                 // just logged back in
    }
  });
})();
