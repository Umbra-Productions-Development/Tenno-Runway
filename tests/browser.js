// Opens the app in a real Chrome (or Edge) as one person: open(srv, { key, m, show, w, h, lang, hash }) -> page. page.errs lists page errors.
const { chromium } = require('playwright-core');
let B;
async function browser() {
  if (B) return B;
  for (const o of [process.env.CHROME ? { executablePath: process.env.CHROME } : null, { channel: 'chrome' }, { channel: 'msedge' }].filter(Boolean)) try { return B = await chromium.launch(o) } catch (e) { var last = e }
  throw last;
}
async function open(srv, { key = '', m = 'org', show = '', w = 1280, h = 900, lang = 'en', hash = '', wait = true, init = {}, quiet = false, skew = 0, clock = '' } = {}) {
  const c = await (await browser()).newContext({ viewport: { width: w, height: h }, locale: lang === 'pt' ? 'pt-BR' : 'en-US', acceptDownloads: true, hasTouch: w < 600, permissions: ['clipboard-read', 'clipboard-write'] });
  await c.route(u => !u.href.startsWith(srv.url) && !u.href.startsWith('data:') && !u.href.startsWith('blob:'), r => r.abort());
  await c.addInitScript(([k, m, lang, init]) => {
    if (localStorage.getItem('t-init')) return; localStorage.setItem('t-init', '1'); localStorage.setItem('tr-lang', lang);
    if (k) { localStorage.setItem('wf-keys', JSON.stringify([{ k, m, ev: m === 'org' ? '' : 'ev1', org: 'Test clan', who: '', at: Date.now() }])); localStorage.setItem('wf-active', JSON.stringify(k)) }
    Object.entries(init).forEach(([a, b]) => localStorage.setItem(a, b));
  }, [show ? '' : key, m, lang, init]);
  // quiet: sound stays blocked until a real tap or key, as in a normal browser (page.evaluate counts as a tap for Chrome, so the block is played here)
  if (quiet) await c.addInitScript(() => { let ok = false; ['pointerup', 'keydown'].forEach(t => addEventListener(t, e => { if (e.isTrusted) ok = true }, true));
    const A = AudioContext.prototype, st = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state'), re = A.resume; Object.defineProperty(A, 'state', { get() { return ok ? st.get.call(this) : 'suspended' } }); A.resume = function () { return ok ? re.call(this) : new Promise(() => {}) } });
  // clock: the website's time can't be read: 'fail' = no answer, 'hang' = never answers, 'none' = an answer without a time
  if (clock) await c.route(u => u.search.startsWith('?clock='), r => clock === 'fail' ? r.abort() : clock === 'none' ? r.fulfill({ status: 200, headers: {}, body: '' }) : new Promise(() => {}));
  // skew: this person's device clock is wrong by so many ms
  if (skew) await c.addInitScript(n => { const D = Date; window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + n) } static now() { return D.now() + n } } }, skew);
  if (process.env.TXT) { // writes every English text the app shows to a file, to find the ones without a translation
    await c.exposeFunction('__tx', a => require('fs').appendFileSync(process.env.TXT, a.map(x => JSON.stringify(x)).join('\n') + '\n'));
    await c.addInitScript(() => { const S = new Set(), A = ['title', 'aria-label', 'placeholder', 'data-tip', 'alt']; let q = [], tm;
      const add = x => { x = (x || '').replace(/\s+/g, ' ').trim(); if (x && /[a-z]{2}/i.test(x) && !S.has(x)) { S.add(x); q.push(x); tm = tm || setTimeout(() => { tm = 0; window.__tx(q); q = [] }, 150) } };
      const see = n => { if (n.nodeType === 3) { if (n.parentElement && !n.parentElement.closest('[data-notr],script,style,textarea')) add(n.data); return } if (n.nodeType !== 1 || n.closest('[data-notr],script,style')) return; A.forEach(a => add(n.getAttribute(a))); n.childNodes.forEach(see) };
      new MutationObserver(l => l.forEach(m => m.type === 'childList' ? m.addedNodes.forEach(see) : see(m.target))).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: A }) });
  }
  const p = await c.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(String(e.stack || e).split('\n').slice(0, 3).join(' | ')));
  await p.goto(srv.url + '/' + (show ? '?show=' + show : '') + (hash ? '#' + hash : ''));
  if (wait) await p.waitForFunction(() => window.WF && WF.lastPull > 0 && document.body.dataset.v, null, { timeout: 15000 });
  await p.waitForTimeout(150);
  p.go = async v => { await p.evaluate(v => { location.hash = '#' + v }, v); await p.waitForTimeout(120) };
  return p;
}
const close = async () => { if (B) await B.close(); B = null };
module.exports = { open, close };
