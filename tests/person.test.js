// The person dialog: attendance, one block per role with its settings inside, then the code and the permissions.
const assert = require('assert'); const { start } = require('./server'); const { seed } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const S = await start(), M = 'JDG00000092', x = await seed(S, { event: { powers: { quen: ['cohost'], luna: ['time', '-people'] } } }), put = (i, o) => x.put('people', i, { id: i, ev: 'ev1', created: 50, ...o });
  const doc = async (c, i) => (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.find(d => d.c === c && d.i === i)?.d, shot = async (p, n) => process.env.SHOTS && p.locator('#pdIn').screenshot({ path: process.env.SHOTS + '/' + n + '.png' });
  const reset = async () => { await put('p8', { role: 'p', ign: 'Luna', cats: ['c1', 'c2'], guest: { c1: 1 }, src: 'Twitch', conf: true, code: M }); await put('j8', { role: 'j', ign: 'Luna', cats: ['c1'], conf: true, code: M }) };
  await reset(); await put('p9', { role: 'p', ign: 'Nova', cats: ['c1'], code: 'CNT00000091' });
  const ped = async (ign, o = {}) => { const p = await open(S, { key: x.key, hash: 'people', ...o }); await p.evaluate(n => __t(`pedOpen(${JSON.stringify(n)})`), ign); await p.waitForSelector('.pdr'); return p };
  const end = async p => { assert.deepEqual(p.errs, []); await p.context().close() }, on = (p, q) => p.getAttribute(q, 'aria-pressed'), wait = p => p.waitForTimeout(600);
  await t('one choice per category: out, competes, guest', async () => {
    const p = await ped('Nova'); await p.click('[data-pdc="c2|guest"]'); await wait(p); let d = await doc('people', 'p9'); assert.deepEqual([d.cats, d.guest], [['c1', 'c2'], { c2: 1 }]); assert.equal(await on(p, '[data-pdc="c2|guest"]'), 'true');
    await p.click('[data-pdc="c2|in"]'); await wait(p); d = await doc('people', 'p9'); assert.deepEqual([d.cats, d.guest], [['c1', 'c2'], undefined]); await p.click('[data-pdc="c1|out"]'); await wait(p); assert.deepEqual((await doc('people', 'p9')).cats, ['c2']);
    await p.click('[data-pdc="c1|in"]'); await p.click('[data-pdc="c1|in"]'); await wait(p); assert.deepEqual((await doc('people', 'p9')).cats, ['c2', 'c1']); await end(p) });
  await t('nobody competes where they judge, from either side', async () => {
    const p = await ped('Luna'); assert.equal(await on(p, '[data-pdc="c1|guest"]'), 'true'); assert.equal(await p.getAttribute('[data-pdc="c1|in"]', 'aria-disabled'), 'true'); await p.click('[data-pdc="c1|in"]', { force: true }); await p.click('[data-pdj="c2"]', { force: true }); await wait(p);
    assert.deepEqual((await doc('people', 'p8')).guest, { c1: 1 }); assert.deepEqual((await doc('people', 'j8')).cats, ['c1']); await end(p) });
  await t('a judge: all or only some, with a way back', async () => {
    const p = await ped('Luna'); assert.equal(await on(p, '[data-pdall="0"]'), 'true'); await p.click('[data-pdj="c1"]'); await wait(p); assert.equal(await on(p, '[data-pdall="0"]'), 'true'); assert.match(await p.innerText('#pdIn'), /Pick at least one/); await p.click('[data-pdj="c1"]'); await wait(p); assert.deepEqual((await doc('people', 'j8')).cats, ['c1']);
    await p.click('[data-pdall="1"]'); await wait(p); assert.deepEqual((await doc('people', 'j8')).cats, []); assert.equal(await p.locator('[data-pdj]').count(), 0); assert.match(await p.innerText('#pdIn'), /Except where they compete: Neon cyberpunk/); await p.click('#undo'); await wait(p); assert.deepEqual((await doc('people', 'j8')).cats, ['c1']); await end(p) });
  await t('role switches: the last one stays, crew comes with its job, taking one off works', async () => {
    const p = await ped('Nova'); await p.click('[data-prole="p"]', { force: true }); assert.equal(await p.isChecked('[data-prole="p"]'), true); assert.match(await p.innerText('#toast'), /only role/); await p.click('[data-prole="c"]'); await wait(p); assert.ok(await p.isChecked('[data-prole="c"]')); assert.equal(await p.evaluate(() => document.activeElement.dataset.prole), 'c');
    await p.evaluate(() => { const s = document.querySelector('#pdKind'); s.value = 'ush'; s.dispatchEvent(new Event('change', { bubbles: true })) }); await wait(p); assert.equal((await doc('runs', 'ev1')).crew.find(c => c.ign === 'Nova').kind, 'ush'); await p.click('[data-prole="c"]'); await wait(p); assert.equal(await p.isChecked('[data-prole="c"]'), false); assert.ok(!(await doc('runs', 'ev1')).crew.some(c => c.ign === 'Nova')); await end(p) });
  await t('a judge with scores: the switch waits for the answer', async () => {
    await x.score('p1', 'c1', 'j1', 8); const p = await ped('Lady_Ordis'); await p.click('[data-prole="c"]'); await wait(p); await p.click('[data-prole="j"]'); await p.waitForSelector('#dlg.on'); assert.ok(await p.isChecked('[data-prole="j"]')); await p.click('#dlgno'); await wait(p); assert.equal((await doc('people', 'j1')).ign, 'Lady_Ordis');
    await p.click('[data-prole="j"]'); await p.click('#dlgok'); await wait(p); assert.equal(await p.isChecked('[data-prole="j"]'), false); assert.ok(!(await doc('people', 'j1'))?.ign); await end(p) });
  await t('attendance on top, for contestants and crew', async () => {
    const p = await ped('Nova'); await p.click('[data-pdf="conf"]'); await wait(p); assert.equal((await doc('people', 'p9')).conf, true); await p.evaluate(() => __t("(pedClose(),pedOpen('CamOne'),1)")); await p.click('[data-pdf="here"]'); await wait(p); assert.ok(await p.isChecked('[data-pdf="here"]')); await end(p) });
  await t('permissions folded: the line says what is set, and it stays open while you change it', async () => {
    const p = await ped('Luna'); assert.equal(await p.innerText('#pdPowS small'), 'Always allowed: Times and phases · Never allowed: People'); assert.equal(await p.locator('.pow').first().isVisible(), false); await p.click('#pdPowS');
    await p.click('[data-pow="run|yes"]'); await wait(p); assert.ok(await p.locator('.pow').first().isVisible()); assert.match(await p.innerText('#pdPowS small'), /Run the show/); await p.click('[data-pow="run|def"]'); await wait(p); await end(p) });
  await t('fits at 360 to 1280, in Portuguese and English, dark and light', async () => {
    await reset(); await Promise.all([[1280, 'pt', 'dark'], [390, 'pt', 'dark'], [360, 'pt', 'light'], [390, 'en', 'light'], [800, 'en', 'dark']].map(async ([w, lang, th]) => { for (const n of ['Luna', 'Nova', 'Quen']) { const p = await ped(n, { w, h: w < 600 ? 844 : 900, lang, init: { 'tr-theme': th } });
      assert.deepEqual(await p.evaluate(() => { const d = document.querySelector('#pdIn'); return [d.scrollWidth <= d.clientWidth, [...d.querySelectorAll('button,small,b,p')].filter(e => e.offsetParent && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1).map(e => e.outerHTML.slice(0, 90))] }), [true, []], n + w);
      if (lang === 'pt') assert.doesNotMatch(await p.innerText('#pdIn'), /Judg|Only|Until|Competes|compete:|Guest|Attend|allowed|Pick|Except/);
      await p.evaluate(() => { const d = document.querySelector('#pdIn'); d.style.maxHeight = d.style.height = 'none'; document.querySelector('#pdlg').style.position = 'absolute' }); await shot(p, `${n}-${w}-${lang}-${th}`); await end(p) } })) });
  await S.close();
};
