// Opens the app in a real Chrome (or Edge) as one person: open(srv, { key, m, show, w, h, lang, hash }) -> page. page.errs lists page errors.
const { chromium } = require('playwright-core');
let B;
async function browser() {
  if (B) return B;
  for (const o of [process.env.CHROME ? { executablePath: process.env.CHROME } : null, { channel: 'chrome' }, { channel: 'msedge' }].filter(Boolean)) try { return B = await chromium.launch(o) } catch (e) { var last = e }
  throw last;
}
async function open(srv, { key = '', m = 'org', show = '', w = 1280, h = 900, lang = 'en', hash = '', wait = true, init = {} } = {}) {
  const c = await (await browser()).newContext({ viewport: { width: w, height: h }, locale: lang === 'pt' ? 'pt-BR' : 'en-US', acceptDownloads: true, hasTouch: w < 600, permissions: ['clipboard-read', 'clipboard-write'] });
  await c.route(u => !u.href.startsWith(srv.url) && !u.href.startsWith('data:') && !u.href.startsWith('blob:'), r => r.abort());
  await c.addInitScript(([k, m, lang, init]) => {
    if (localStorage.getItem('t-init')) return; localStorage.setItem('t-init', '1'); localStorage.setItem('tr-lang', lang);
    if (k) { localStorage.setItem('wf-keys', JSON.stringify([{ k, m, ev: m === 'org' ? '' : 'ev1', org: 'Test clan', who: '', at: Date.now() }])); localStorage.setItem('wf-active', JSON.stringify(k)) }
    Object.entries(init).forEach(([a, b]) => localStorage.setItem(a, b));
  }, [show ? '' : key, m, lang, init]);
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
