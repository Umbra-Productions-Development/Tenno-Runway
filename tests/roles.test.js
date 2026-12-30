// The roles box on top of My role: which roles this person has, and in which category.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const S = await start(), x = await seed(S, { event: { powers: { luna: ['cohost'] } } }), M = 'JDG00000092', put = (i, o) => x.put('people', i, { id: i, ev: 'ev1', created: 50, conf: true, ...o });
  await put('p8', { role: 'p', ign: 'Luna', cats: ['c1'], code: M }); await put('j8', { role: 'j', ign: 'Luna', cats: [], code: M });
  await put('p9', { role: 'p', ign: 'Nova', cats: [], code: 'CNT00000091' }); await put('p7', { role: 'p', ign: 'Mira', cats: ['c1'], wl: { c2: 1 }, code: 'CNT00000097' });
  const rows = async (key, m, o = {}) => { const p = await open(S, { key, m, hash: 'role', ...o }); await p.waitForSelector('.whob'); const r = await p.evaluate(() => [[...document.querySelectorAll('.whoh b')].map(e => e.innerText.trim()), [...document.querySelectorAll('.whob li')].map(e => e.innerText.trim().replace(/\s*\n\s*/g, ': ')), document.querySelector('#roleBody').innerText, document.documentElement.scrollWidth <= innerWidth]); assert.ok(r[3]); assert.deepEqual(p.errs, []); await p.context().close(); return r };
  await t('co-host, judge and contestant at once: one row per category, never a judge where they compete', async () => {
    for (const w of [1280, 390]) { const [h, l, all] = await rows(M, 'j-j8', { w }); assert.deepEqual(h, ['Co-host', 'Judge', 'Contestant']); assert.deepEqual(l, ['Whole event: Co-host', 'Halloween: Contestant', 'Neon cyberpunk: Judge']); assert.doesNotMatch(all, /You judge every category/) } });
  await t('one role, waiting list, no category, crew and host', async () => {
    assert.deepEqual((await rows(CODES.j1, 'j-j1'))[1], ['Every category: Judge']); assert.deepEqual((await rows('CNT00000097', 'p-p7'))[1], ['Halloween: Contestant', 'Neon cyberpunk: Waiting list']);
    assert.deepEqual((await rows('CNT00000091', 'p-p9'))[1], ['No category yet']); assert.deepEqual((await rows(CODES.ush, 'c-k2'))[1], ['Whole event: Usher']); assert.deepEqual((await rows(x.key, 'org'))[1], ['Whole event: Host']) });
  await t('Portuguese', async () => { const [h, l] = await rows(M, 'j-j8', { lang: 'pt' }); assert.deepEqual(h, ['Coanfitrião', 'Jurado', 'Participante']); assert.equal(l[0], 'Evento inteiro: Coanfitrião') });
  await S.close();
};
