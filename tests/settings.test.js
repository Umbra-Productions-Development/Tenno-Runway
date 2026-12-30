// Settings (language and theme of this device): every role and the viewers' link reach it, the choice stays, and the top bar only speaks up when saving fails.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const S = await start(), x = await seed(S, {}), link = (await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: true })).key, SH = process.env.SHOTS;
  const theme = p => p.evaluate(() => [document.documentElement.dataset.theme || '', getComputedStyle(document.body).backgroundColor]);
  for (const [n, o] of [['host', { key: x.key }], ['judge', { key: CODES.j1, m: 'j-j1' }], ['usher', { key: CODES.ush, m: 'c-k2' }], ['contestant', { key: CODES.p(1), m: 'p-p1' }], ['viewer', { show: link }]])
    for (const w of [1280, 390]) await t(`${n}, ${w} px: opens Settings, changes theme and language, both stay`, async () => {
      const p = await open(S, { ...o, w }), snap = async s => { if (SH) await p.screenshot({ path: `${SH}/${n}-${w}-${s}.png` }) };
      assert.equal(await p.isVisible('header .lsw'), false); assert.equal(await p.isVisible('#status'), false); await snap('top');
      if (n === 'viewer') await p.click('#prGear'); else if (w === 390) { await p.click('#hMore>summary'); await snap('menu'); await p.click('#hmPrefs') } else await p.click('.shell>nav a[data-nav=prefs]');
      await p.waitForSelector('#pfTheme', { state: 'visible' }); assert.equal(await p.getAttribute('#pfTheme [data-t=""]', 'aria-pressed'), 'true');
      await p.click('#pfTheme [data-t=dark]'); assert.deepEqual(await theme(p), ['dark', 'rgb(11, 31, 34)']); await snap('dark');
      await p.click('#pfTheme [data-t=light]'); assert.deepEqual(await theme(p), ['light', 'rgb(243, 239, 228)']);
      await Promise.all([p.waitForNavigation(), p.click('#pfLang [data-l=pt]')]); await p.waitForSelector('h1:text-is("Configurações")', { state: 'visible' });
      assert.deepEqual(await theme(p), ['light', 'rgb(243, 239, 228)']); assert.equal(await p.getAttribute('#pfLang [data-l=pt]', 'aria-pressed'), 'true'); await p.waitForTimeout(500); await snap('pt');
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.click('#pfTheme [data-t=""]'); assert.equal((await theme(p))[0], '');
      if (n === 'viewer') { await p.click('#pfBack'); assert.ok(await p.isVisible('#stageIn')) }
      assert.deepEqual(p.errs, []); await p.context().close();
    });
  await t('the top bar shows words when saving fails, and nothing once it works', async () => {
    for (const w of [1280, 800, 390]) { const p = await open(S, { key: x.key, w });
      await p.evaluate(() => { document.getElementById('status').textContent = 'Could not save: the connection dropped' }); await p.waitForTimeout(100);
      if (w > 640) assert.ok(await p.isVisible('#status')); else { await p.click('#hMore>summary'); assert.match(await p.innerText('#hmStW'), /Could not save/); }
      if (SH) await p.screenshot({ path: `${SH}/fail-${w}.png` });
      await p.evaluate(() => { document.getElementById('status').textContent = 'Saved automatically' }); await p.waitForTimeout(100);
      assert.equal(await p.isVisible('#status'), false); assert.equal(await p.isVisible('#hmStW'), false); await p.context().close() }
  });
  await t('an overlay link ignores the theme picked on this device', async () => {
    const v = (await S.rpc('wf_view_key', { p_key: x.key, p_new: false })).key, p = await open(S, { wait: false, init: { 'tr-theme': 'light' } });
    await p.goto(`${S.url}/?view=${v}&ev=ev1#overlay-clear`); await p.waitForTimeout(800); assert.equal((await theme(p))[0], '');
  });
};
