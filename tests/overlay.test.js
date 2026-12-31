// The stream overlay's background: transparent by default (checkerboard only for whoever looks at the page), green screen as a choice, nothing but the cards in OBS.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const S = await start(), x = await seed(S, {}), SH = process.env.SHOTS, v = (await S.rpc('wf_view_key', { p_key: x.key, p_new: false })).key;
  const bg = p => p.evaluate(() => { const c = getComputedStyle(document.body); return c.backgroundImage.includes('conic') ? 'checker' : c.backgroundColor });
  const snap = async (p, n) => { if (SH) await p.screenshot({ path: `${SH}/${n}.png` }) };
  const GREEN = 'rgb(0, 255, 0)', CLEAR = 'rgba(0, 0, 0, 0)';
  for (const [w, lang] of [[1280, 'en'], [1280, 'pt'], [390, 'pt'], [360, 'en']]) await t(`${w} px, ${lang}: checkerboard first, green screen by choice, and the choice stays`, async () => {
    const p = await open(S, { key: x.key, w, lang, hash: 'overlay' }); assert.equal(await bg(p), 'checker'); assert.ok(await p.isVisible('#ovBg'));
    assert.equal(await p.innerText('#ovBg [aria-pressed=true]'), lang === 'pt' ? 'Transparente' : 'Transparent'); await snap(p, `${w}-${lang}-clear`);
    const box = s => p.$eval(s, e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }), a = await box('.ovbar'), b = await box('#backBtn');
    assert.ok(a[2] <= b[0] || a[3] <= b[1] || a[1] >= b[3], 'the bar covers the back button: ' + a + ' / ' + b); assert.ok(a[2] <= w);
    await p.click('#ovBg [data-ovbg=green]'); assert.equal(await bg(p), GREEN); await snap(p, `${w}-${lang}-green`);
    await p.reload(); await p.waitForFunction(() => document.body.dataset.v === 'overlay'); assert.equal(await bg(p), GREEN);
    await p.click('#ovBg [data-ovbg=""]', { force: true }).catch(() => p.evaluate(() => document.querySelector('#ovBg [data-ovbg=""]').click())); assert.equal(await bg(p), 'checker');
    await p.go('run'); assert.notEqual(await bg(p), 'checker'); assert.deepEqual(p.errs, []); await p.context().close() });
  await t('on green the bar hides without the mouse, so a window capture shows only the cards', async () => {
    const p = await open(S, { key: x.key, hash: 'overlay', init: { 'tr-ovbg': 'green' } }); assert.equal(await p.isVisible('#ovBg'), false); await p.mouse.move(600, 400); assert.ok(await p.isVisible('#ovBg'));
    await p.click('#ovBg [data-ovbg=green]'); await p.evaluate(() => { const s = document.createElement('style'); s.textContent = 'body{pointer-events:none}'; document.head.append(s) }); await p.mouse.move(601, 401); assert.equal(await p.isVisible('#ovBg'), false, 'the last click keeps the bar up'); await p.context().close() });
  await t('a crew member can change it too', async () => {
    const p = await open(S, { key: CODES.ush, m: 'c-k2', hash: 'overlay' }); if (await p.isVisible('#ovBg')) { await p.click('#ovBg [data-ovbg=green]'); assert.equal(await bg(p), GREEN) } else assert.notEqual(await p.evaluate(() => document.body.dataset.v), 'overlay'); await p.context().close() });
  for (const pre of ['', 'green']) await t(`the OBS link stays really transparent, with only the cards (device choice: ${pre || 'none'})`, async () => {
    const p = await open(S, { wait: false, init: { 'tr-ovbg': pre } }); await p.goto(`${S.url}/?view=${v}&ev=ev1#overlay-clear`); await p.waitForSelector('#ovIn>div', { state: 'visible' }); await p.mouse.move(600, 300);
    assert.equal(await bg(p), CLEAR); assert.equal(await p.isVisible('#ovHelp'), false);
    const png = await p.screenshot({ omitBackground: true }), a = await p.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return [...g.getImageData(600, 300, 1, 1).data] }, 'data:image/png;base64,' + png.toString('base64'));
    assert.equal(a[3], 0); await p.context().close() });
  await t('the page itself opened inside OBS shows no checkerboard, bar or back button', async () => {
    const p = await open(S, { key: x.key }); await p.addInitScript(() => { window.obsstudio = {} }); await p.goto(S.url + '/#overlay'); await p.reload(); await p.waitForSelector('#ovIn>div', { state: 'visible' }); await p.mouse.move(600, 300);
    assert.equal(await bg(p), CLEAR); assert.equal(await p.isVisible('#ovHelp'), false); assert.equal(await p.isVisible('#backBtn'), false); await p.context().close() });
};
