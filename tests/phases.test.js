// Drag a phase to a new place on the Event page: mouse, touch layout, arrow keys, who may do it, and what follows the order.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const wait = (p, n = 700) => p.waitForTimeout(n), shot = async (p, n) => process.env.SHOTS && p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' });
  const PH = [['a', 'Arrival', 30, 'Everyone enters the dojo and takes their place'], ['c', 'Closing', 30, 'Thanks, results, prizes'], ['s', 'Competição', 30, 'Show']].map(([id, name, min, note]) => ({ id, name, min, note }));
  const on = (name, fn, ev = {}) => t(name, async () => { const S = await start(); try { const at = new Date(); at.setHours(20, 5, 0, 0); const x = await seed(S, { event: { startAt: +at, endAt: +at + 90 * 6e4, phases: PH, ...ev } });
    const ids = async () => (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.find(d => d.c === 'events').d.phases.map(p => p.id).join('');
    await fn(S, x, ids, async (o = {}) => { const p = await open(S, { key: x.key, hash: 'setup', ...o }); await p.evaluate(() => { document.getElementById('phaseBox').open = true }); await wait(p, 200); return p }) } finally { await S.close() } });
  const names = p => p.$$eval('#phT [data-f=name]', l => l.map(e => e.value).join()), times = p => p.$$eval('#phT td.t', l => l.map(e => e.textContent)), H = id => `#phT .hdl[data-k="${id}"]`;
  const done = async (...L) => { for (const p of L) { assert.deepEqual(p.errs, []); await p.context().close() } };
  const mid = async (p, q) => { const b = await p.locator(q).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] };
  const drag = async (p, a, b, before) => { await p.locator(H(a)).scrollIntoViewIfNeeded(); await p.mouse.move(...await mid(p, H(a))); await p.mouse.down(); await p.mouse.move(...await mid(p, H(b)), { steps: 6 }); if (before) await before(); await p.mouse.up(); await wait(p) };
  await on('the dropped phase takes that place, times follow, everything else stays', async (S, x, ids, page) => {
    const p = await page(), t0 = await times(p); await drag(p, 's', 'c', async () => { assert.equal(await p.locator('#phT tr.over').getAttribute('data-dp'), 'c'); await shot(p, 'dragging') });
    assert.equal(await names(p), 'Arrival,Competição,Closing'); assert.deepEqual(await times(p), t0); assert.equal(await ids(), 'asc'); assert.match(await p.innerText('#phaseSum'), /Arrival 30 min · Competição 30 min · Closing/); assert.match(await p.innerText('#fitLn'), /Competição/);
    await drag(p, 'a', 'c'); assert.equal(await ids(), 'sca'); assert.match(await p.innerText('#fitLn'), /Competição/); await drag(p, 'a', 'a'); assert.equal(await ids(), 'sca');
    await p.mouse.move(...await mid(p, H('s'))); await p.mouse.down(); await p.mouse.move(5, 5); await p.mouse.up(); await wait(p); assert.equal(await ids(), 'sca'); await done(p) });
  await on('different lengths: each time is worked out again', async (S, x, ids, page) => {
    const p = await page(); await drag(p, 's', 'a'); assert.equal(await ids(), 'sac'); const m = (await times(p)).map(s => s.replace(/\s/g, ' ')); assert.deepEqual(m, ['8:05 PM to 10:05 PM', '10:05 PM to 10:35 PM', '10:35 PM to 11:05 PM']); await done(p) }, { phases: PH.map(p => p.id === 's' ? { ...p, min: 120 } : p) });
  await on('arrow keys move it, keep the focus and stop at the ends', async (S, x, ids, page) => {
    const p = await page(); await p.focus(H('s')); await p.keyboard.press('ArrowUp'); await wait(p); assert.equal(await ids(), 'asc'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await wait(p); assert.equal(await ids(), 'sac');
    assert.equal(await p.evaluate(() => document.activeElement.dataset.k), 's'); await p.keyboard.press('ArrowDown'); await wait(p); assert.equal(await ids(), 'asc'); await done(p) });
  await on('text being typed is kept when a drag starts, and a change from elsewhere does not break the drag', async (S, x, ids, page) => {
    const p = await page(); await p.fill('#phT [data-ph="0"][data-f=note]', 'Doors open'); await drag(p, 's', 'a', async () => { const e = (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.find(d => d.c === 'events').d; await x.put('events', 'ev1', { ...e, name: 'Renamed' }); await wait(p, 5000); assert.equal(await p.locator('#phT tr.dragging').count(), 1) });
    assert.equal(await ids(), 'sac'); assert.equal(await p.inputValue('#phT [data-ph="1"][data-f=note]'), 'Doors open'); await done(p) });
  await on('a phone: touch drag, with the page scrolling at the edge', async (S, x, ids, page) => {
    const p = await page({ w: 390, h: 700, lang: 'pt', init: { 'tr-theme': 'light' } }); await p.locator(H('a')).scrollIntoViewIfNeeded(); await p.evaluate(q => document.querySelector(q).scrollIntoView({ block: 'center' }), H('a')); await shot(p, 'phone');
    const c = await p.context().newCDPSession(p), T = (type, q) => c.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [{ x: q[0], y: q[1] }] : [] }), s = await mid(p, H('a')), y0 = await p.evaluate(() => scrollY);
    await T('touchStart', s); await T('touchMove', [s[0], 400]); await T('touchMove', [s[0], 660]); await p.waitForFunction(() => document.querySelector('#phT tr.over')?.dataset.dp === 's', null, { timeout: 5000 }); await shot(p, 'phone-drag'); assert.ok(await p.evaluate(() => scrollY) > y0); await T('touchEnd'); await wait(p); assert.equal(await ids(), 'csa'); await done(p) });
  await on('the running order still drags the same way', async (S, x, ids, page) => {
    const p = await open(S, { key: x.key, hash: 'run' }), o = () => p.$$eval('#qList li[data-dk]', l => l.map(e => e.dataset.dk)); await p.evaluate(() => { const l = document.getElementById('qList'); for (let e = l; e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true });
    const tab = p.locator('label,button,[role=tab]').filter({ hasText: /^Running order$/ }).first(); if (!(await p.locator('#qList li[data-dk]').first().isVisible())) await tab.click(); const a = await o(), q = k => `#qList .hdl[data-k="${k}"]`; await p.locator(q(a[1])).scrollIntoViewIfNeeded();
    await p.mouse.move(...await mid(p, q(a[1]))); await p.mouse.down(); const b = await p.locator(`#qList li[data-dk="${a[0]}"]`).boundingBox(); await p.mouse.move(b.x + 40, b.y + 5, { steps: 5 }); await p.mouse.up(); await wait(p); const n = await o(); assert.deepEqual(n.slice(0, 2), [a[1], a[0]]); await done(p) });
  await on('only who may change phases gets the handle', async (S, x, ids, page) => {
    const a = await page({ key: CODES.co, m: 'c-k3' }); assert.equal(await a.locator('#phT .hdl').count(), 3);
    const b = await page({ key: CODES.ush, m: 'c-k2' }); assert.equal(await b.locator('#phT .hdl').count(), 3); await drag(b, 's', 'c'); assert.equal(await ids(), 'asc');
    const c = await page({ key: CODES.cam, m: 'c-k1' }); assert.equal(await c.locator('#phT .hdl').count(), 0); await done(a, b, c) }, { powers: { quen: ['cohost'], doorbee: ['time'], camone: ['cats'] } });
  await on('a finished event has no handle', async (S, x, ids, page) => { const p = await page(); assert.equal(await p.locator('#phT .hdl').count(), 0); await done(p) }, { done: Date.now() });
  await on('one phase alone has no handle', async (S, x, ids, page) => { const p = await page(); assert.equal(await p.locator('#phT .hdl').count(), 0); assert.equal(await p.locator('#phT th').count(), 5); await done(p) }, { phases: PH.slice(0, 1) });
  await on('fits at 360 to 1920, in Portuguese and English, dark and light', async (S, x, ids, page) => {
    for (const [w, lang, th] of [[1920, 'en', 'dark'], [1280, 'pt', 'dark'], [800, 'en', 'light'], [390, 'pt', 'dark'], [360, 'pt', 'light']]) { const p = await page({ w, h: 900, lang, init: { 'tr-theme': th } }); await p.locator('#phT').scrollIntoViewIfNeeded(); await shot(p, `fit-${w}`);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ''); assert.ok(await p.evaluate(() => { const s = document.querySelector('#phaseBox .scroll'); return s.scrollWidth <= s.clientWidth + 1 }), 'table ' + w); if (lang === 'pt') assert.match(await p.getAttribute(H('a'), 'aria-label'), /^Arraste Chegada para outro lugar/); await done(p) } });
};
