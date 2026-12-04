// ==UserScript==
// @name         Jonin: 130point Best Offer check
// @namespace    https://jonin.cards
// @version      1.1
// @description  Looks up Jonin's Best Offer sales on 130point in David's own browser and saves the accepted price.
// @match        https://130point.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      cfzpayanhvvqtkuqfgof.supabase.co
// @updateURL    https://raw.githubusercontent.com/davidjoh140/jonin-site/main/tools/jonin-130point.user.js
// @downloadURL  https://raw.githubusercontent.com/davidjoh140/jonin-site/main/tools/jonin-130point.user.js
// ==/UserScript==
//
// How it works (David, Dec 4 2026; see db/085_offer_price_checks.sql):
// - Jonin's queue = Best Offer sales still at the asking price that Card Ladder doesn't have.
// - For each one the script types the sale's title into 130point's search box, finds the row with the same eBay
//   item number, and reports back:
//     "Best Offer Accepted"  -> found: Jonin replaces the asking price with the accepted price
//     "Fixed Price"          -> not_yet: 130point hasn't updated it yet; tried again after 20 hours
//     no row                 -> not_found (also tried again later, up to 7 times)
// - Nothing on 130point is clicked or changed; it only searches, the same as typing by hand.
// - The key is asked for once and kept in Tampermonkey's storage (not in this public file).
// Log in to 130point first: logged out, it stops after a limited number of searches a day.
// Start: open https://130point.com/search#jonin (starts by itself) or click "Check" in the Jonin box.

(function () {
  'use strict';
  const SUPA = 'https://cfzpayanhvvqtkuqfgof.supabase.co';
  const ANON = 'sb_publishable_ZR1zggWL9FxxwfwoIASwSg_YDV3Nvfe';   // the public site key (safe to share)
  const PAUSE_MS = 4000;      // PLACEHOLDER: wait between searches, to stay polite to 130point
  const WAIT_MS = 15000;      // how long to wait for search results

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let running = false, stopAsked = false;

  function key() {
    let k = GM_getValue('offer_check_key', '');
    if (!k) {
      k = (window.prompt('Jonin 130point check: paste the key from Claude (asked only once)') || '').trim();
      if (k) GM_setValue('offer_check_key', k);
    }
    return k;
  }

  async function rpc(fn, body) {
    try { return await rpcOnce(fn, body); }
    catch (e) { if (/bad key/.test(e.message)) throw e; await sleep(4000); return rpcOnce(fn, body); }   // one retry
  }

  function rpcOnce(fn, body) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'POST', url: `${SUPA}/rest/v1/rpc/${fn}`,
        headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: `Bearer ${ANON}` },
        data: JSON.stringify(body),
        onload: (r) => {
          if (r.status >= 200 && r.status < 300) resolve(r.responseText ? JSON.parse(r.responseText) : null);
          else {
            if (/bad key/.test(r.responseText)) GM_setValue('offer_check_key', '');
            reject(new Error(`${fn}: ${r.status} ${r.responseText.slice(0, 200)}`));
          }
        },
        onerror: () => reject(new Error(`${fn}: network error`)),
      });
    });
  }

  // ---- the little Jonin box ----
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483647;background:#1c1c1c;color:#fff;' +
    'font:13px/1.4 system-ui,sans-serif;padding:10px 12px;border-radius:10px;box-shadow:0 4px 16px #0006;' +
    'border-left:4px solid #e8572a;max-width:300px';
  box.innerHTML = '<b>Jonin</b> · Best Offer check<div id="jn-msg" style="margin:4px 0 6px">Ready.</div>' +
    '<button id="jn-go" style="background:#e8572a;color:#fff;border:0;border-radius:6px;padding:4px 10px;cursor:pointer">Check</button> ' +
    '<button id="jn-stop" style="background:#444;color:#fff;border:0;border-radius:6px;padding:4px 10px;cursor:pointer">Stop</button>';
  document.body.appendChild(box);
  const msg = (t) => { box.querySelector('#jn-msg').textContent = t; };
  box.querySelector('#jn-go').onclick = () => run();
  box.querySelector('#jn-stop').onclick = () => { stopAsked = true; msg('Stopping after this one…'); };

  // ---- 130point search ----
  function blocked() {
    return /just a moment|attention required|access denied/i.test(document.title) ||
      /verify you are human|too many requests/i.test(document.body.innerText.slice(0, 2000));
  }
  // Logged out, 130point allows a limited number of searches a day ("Daily search limit reached").
  const limited = () => !!document.querySelector('[data-search-allowance]') ||
    /daily search limit reached/i.test(document.body.innerText);

  async function search(q) {
    const input = document.querySelector('input[type=text]');
    if (!input) return { blocked: blocked(), rows: null };
    const before = document.querySelector('#search-results-html');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, q);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    const t0 = Date.now();
    while (Date.now() - t0 < WAIT_MS) {
      await sleep(500);
      if (blocked()) return { blocked: true, rows: null };
      if (limited()) return { limited: true, rows: null };
      const now = document.querySelector('#search-results-html');
      if (now && now !== before) { await sleep(300); return { blocked: false, rows: [...now.querySelectorAll('[data-sold-result]')] }; }
      if (/No results found for/i.test(document.body.innerText) && Date.now() - t0 > 2500) return { blocked: false, rows: [] };
    }
    // No new results (e.g. the same search as last time): read what's on the page.
    const cur = document.querySelector('#search-results-html');
    return { blocked: false, rows: cur ? [...cur.querySelectorAll('[data-sold-result]')] : null };
  }

  function read(row) {
    const text = row.innerText.replace(/\s+/g, ' ').trim();
    const price = parseFloat(row.dataset.itemPrice);
    const usd = (row.dataset.itemCurrency || 'USD') === 'USD';
    if (/Best Offer Accepted/i.test(text) && usd && price > 0) return { result: 'found', price, text };
    if (/Fixed Price/i.test(text)) return { result: 'not_yet', price: null, text };
    return { result: 'other', price: null, text };
  }

  async function checkOne(s) {
    for (const q of [s.query, s.query2]) {
      if (!q) continue;
      const r = await search(q);
      if (r.blocked) return { result: 'blocked', price: null, text: '130point showed a bot check' };
      if (r.limited) return { result: 'blocked', price: null, text: '130point daily search limit', limited: true };
      if (r.rows === null) return { result: 'error', price: null, text: 'no results loaded: ' + q };
      const hit = r.rows.find((e) => (e.dataset.itemId || '').includes(s.item_id));
      if (hit) return read(hit);
      await sleep(PAUSE_MS);
    }
    return { result: 'not_found', price: null, text: null };
  }

  async function run() {
    if (running) return;
    const k = key();
    if (!k) { msg('No key yet. Click Check to enter it.'); return; }
    running = true; stopAsked = false;
    const tally = { found: 0, not_yet: 0, not_found: 0, other: 0, error: 0 };
    const seen = new Set();
    let errorsInRow = 0;
    try {
      for (;;) {
        msg('Getting the list from Jonin…');
        const todo = (await rpc('offer_check_queue', { p_key: k })).filter((s) => !seen.has(s.sale_id));
        if (!todo.length) break;
        for (const [i, s] of todo.entries()) {
          if (stopAsked) throw new Error('stopped');
          seen.add(s.sale_id);
          msg(`Checking ${i + 1} of ${todo.length}… found ${tally.found} so far`);
          const r = await checkOne(s);
          await rpc('offer_check_report', { p_key: k, p_sale_id: s.sale_id, p_result: r.result,
                                            p_price: r.price, p_snippet: r.text ? r.text.slice(0, 300) : null });
          if (r.limited) { msg(`130point's daily search limit is reached. Log in to 130point (top right), then click Check again. Found ${tally.found} so far.`); return; }
          if (r.result === 'blocked') { msg('130point is showing a bot check. Solve it yourself, then click Check again.'); return; }
          tally[r.result] = (tally[r.result] || 0) + 1;
          errorsInRow = r.result === 'error' ? errorsInRow + 1 : 0;
          if (errorsInRow >= 3) { msg(`130point stopped returning results (3 in a row). Try again later. Found ${tally.found} so far.`); return; }
          await sleep(PAUSE_MS);
        }
      }
      msg(`Done. Prices found: ${tally.found} · not updated on 130point yet: ${tally.not_yet} · not on 130point: ${tally.not_found}` +
          (tally.other + tally.error ? ` · other: ${tally.other + tally.error}` : ''));
    } catch (e) {
      msg(e.message === 'stopped' ? `Stopped. Prices found: ${tally.found}.` : 'Problem: ' + e.message);
    } finally {
      running = false;
    }
  }

  if (location.hash === '#jonin') setTimeout(run, 3000);
})();
