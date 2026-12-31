// Pictures to keep on the final results (Dec 30): a card with the real pictures, for each kind of viewer, and result rows that line up.
const assert = require('assert'), { start } = require('./server'), { seed, CODES } = require('./seed'), { open } = require('./browser');
const SH = process.env.SHOTS, wait = ms => new Promise(r => setTimeout(r, ms)), T = (p, x) => p.evaluate(x => __t(x), x), txt = p => p.innerText('.kpc');
module.exports = async function (t) {
  const order = ['p1|c1', 'p2|c1', 'p3|c2', 'p5|c2', 'p6|c2'], S = await start(), x = await seed(S, { event: { aud: { on: true }, audK: { n: 3, k: { 'p1|c1': { a: 10, n: 3, f: 2 } } } }, run: { order, st: Object.fromEntries(order.map(k => [k, 'done'])), final: true, locks: { c1: 1, c2: 1 } } });
  for (const [p, c, n] of [['p1', 'c1', 9], ['p2', 'c1', 8], ['p3', 'c2', 8], ['p5', 'c2', 7], ['p6', 'c2', 5]]) for (const j of ['j1', 'j2']) { await x.score(p, c, j, n); if (c === 'c2') await x.score(p, c, j, n, 'perf') }
  const ready = async (p, n) => { await p.waitForFunction(() => { const i = [...document.querySelectorAll('.kpv img')]; return i.length === 2 && i.every(x => x.naturalWidth === 360) }, null, { timeout: 12000 }); await wait(250); if (SH) await p.screenshot({ path: `${SH}/keep-${n}.png` }) };
  const fits = async p => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), done = async p => { assert.deepEqual(p.errs, []); await p.context().close() };
  await t('host: no QR code while the viewers\' link is off, and the card never turns it on', async () => { const h = await open(S, { key: x.key, hash: 'board' }); await ready(h, 'host-off'); await wait(500); assert.equal(await h.locator('.kpq').count(), 0); assert.equal((await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: null })).on, false); await done(h) });
  const link = (await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: true })).key;
  for (const [w, lang] of [[1600, 'pt'], [1000, 'en']]) await t(`host on the big screen, ${w} px: QR code for the people who can't press`, async () => {
    const h = await open(S, { key: x.key, hash: 'board', w, lang }); await ready(h, 'host-' + w); await h.waitForSelector('.kpq img'); if (SH) await h.screenshot({ path: `${SH}/keep-host-${w}.png` }); await fits(h); await done(h) });
  for (const [w, lang] of [[1280, 'en'], [390, 'pt'], [360, 'pt']]) await t(`viewer, ${w} px: podium first, one press to the pictures, no QR code`, async () => {
    const v = await open(S, { show: link, hash: 'board', w, h: w < 600 ? 844 : 900, lang }); await ready(v, 'viewer-' + w); assert.equal(await v.locator('.kpq').count(), 0); await fits(v);
    await v.click('.kpc .pri'); await v.waitForSelector('#kpC', { state: 'visible' }); assert.equal(await v.getAttribute('#kpC', 'data-k'), 'pod'); await done(v) });
  await t('contestant: their own result comes first', async () => {
    const p = await open(S, { key: CODES.p(1), m: 'p-p1', hash: 'board', w: 390, h: 844, lang: 'pt' }); await ready(p, 'contestant'); assert.match(await txt(p), /Seu resultado e o pódio final/); await p.click('.kpv'); await p.waitForSelector('#kpC', { state: 'visible' }); assert.equal(await p.getAttribute('#kpC', 'data-k'), 'me'); await done(p) });
  await t('nothing is redrawn while nothing changes; a new name on the podium draws the pictures again', async () => {
    const v = await open(S, { show: link, hash: 'board' }); await ready(v, 'same'); await v.focus('.kpc .pri'); await v.evaluate(() => { window._c = document.querySelector('.kpc') }); await T(v, 'renderRun()'); await T(v, 'render()'); assert.ok(await v.evaluate(() => _c === document.querySelector('.kpc') && _c.contains(document.activeElement)));
    const was = await v.evaluate(() => document.querySelector('.kpv img:last-child').src); await T(v, `people.find(p=>p.id==='p1').ign='SomeoneNew',renderRun()`); await v.waitForFunction(w => { const i = document.querySelector('.kpv img:last-child'); return i && i.src !== w }, was, { timeout: 9000 }); assert.ok(await v.evaluate(() => !!document.activeElement.closest('.kpc'))); await done(v) });
  await t('result cards: the first row starts at the same height in every card', async () => {
    const h = await open(S, { key: x.key, hash: 'board', w: 1600 }); await ready(h, 'rows'); const y = await h.evaluate(() => [...document.querySelectorAll('.lb>.card')].map(c => Math.round(c.querySelector('li').getBoundingClientRect().top))); assert.equal(y.length, 4); assert.equal(new Set(y).size, 1, y.join()); await done(h) });
  await S.close();
};
