// The sign-up link opens from People and from Access: same dialog, same open or closed mark, only for the host and co-hosts.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const S = await start(), x = await seed(S, {}), SH = process.env.SHOTS;
  for (const [w, lang] of [[1280, 'pt'], [390, 'pt'], [1280, 'en']]) await t(`sign-up link on Access, ${w} px, ${lang}`, async () => {
    const p = await open(S, { key: x.key, hash: 'access', w, lang }), on = () => p.evaluate(() => ['suBtn', 'suBtn2'].map(i => document.getElementById(i).classList.contains('on')));
    assert.ok(await p.isVisible('#suBtn2')); const was = (await on())[1]; await p.click('#suBtn2'); await p.waitForSelector('#suOn', { state: 'attached' }); assert.ok(await p.isVisible('#sudlg'));
    if (!was) { await p.click('#suOn'); await p.waitForSelector('#suU') } await p.waitForTimeout(200); if (SH) await p.screenshot({ path: `${SH}/acc-dlg-${lang}-${w}.png` });
    await p.keyboard.press('Escape'); await p.waitForTimeout(200); assert.equal(await p.isVisible('#sudlg'), false); assert.deepEqual(await on(), [true, true]);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (SH) await p.screenshot({ path: `${SH}/acc-${lang}-${w}.png` });
    await p.go('people'); assert.ok(await p.isVisible('#suBtn')); assert.deepEqual(p.errs, []); await p.context().close() });
  await t('a judge never sees it', async () => { const p = await open(S, { key: CODES.j1, m: 'j-j1', hash: 'access' }); assert.equal(await p.isVisible('#suBtn2'), false); await p.context().close() });
};
