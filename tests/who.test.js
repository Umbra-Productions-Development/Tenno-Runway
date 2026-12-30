// The name of the person using this device sits next to the event name, with the icons of their roles. Never on what the public sees.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const S = await start(), x = await seed(S, {}), SH = process.env.SHOTS, link = (await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: true })).key;
  const long = 'TheLongestTennoNameEver_2026';
  await x.put('people', 'p2', { id: 'p2', ev: 'ev1', role: 'p', ign: long, cats: ['c1'], conf: true, created: 1, code: CODES.p(2) });
  await x.put('people', 'p7', { id: 'p7', ev: 'ev1', role: 'p', ign: 'Lady_Ordis', cats: ['c2'], conf: true, created: 9 });
  const who = [['host', { key: x.key }, 'Host', ['o']], ['contestant', { key: CODES.p(1), m: 'p-p1' }, 'Kaelith', ['p']], ['long', { key: CODES.p(2), m: 'p-p2' }, long, ['p']], ['two', { key: CODES.j1, m: 'j-j1' }, 'Lady_Ordis', ['j', 'p']], ['cohost', { key: CODES.co, m: 'c-k3' }, 'Quen', ['o', 'c']]];
  for (const [n, o, name, ic] of who) await t(`${n}: name and icons in the top bar, not on the audience screen or overlay`, () => Promise.all([[1280, 'dark'], [800, 'light'], [390, 'dark']].map(async ([w, th]) => {
    const p = await open(S, { ...o, w, init: { 'tr-theme': th } }); await p.go('role'); assert.ok(await p.isVisible('#whoNow')); assert.equal(await p.innerText('#whoNow .whn'), name);
    assert.deepEqual(await p.$$eval('#whoNow .ri', L => L.map(e => e.className.slice(-1))), ic); if (SH) await p.screenshot({ path: `${SH}/who-${n}-${w}.png`, clip: { x: 0, y: 0, width: w, height: 170 } });
    const fit = await p.evaluate(() => { const b = e => e.getBoundingClientRect(), h = b(document.querySelector('header')), a = b(document.getElementById('whoNow')), v = [...document.querySelectorAll('header .evp,header .evn1,#hMore')].filter(e => e.offsetWidth).map(b); return { in: a.top >= h.top && a.bottom <= h.bottom + 1 && a.right <= innerWidth, hit: v.some(r => r.left < a.right - 1 && r.right > a.left + 1 && r.top < a.bottom - 1 && r.bottom > a.top + 1), side: document.documentElement.scrollWidth > innerWidth } });
    assert.deepEqual(fit, { in: true, hit: false, side: false }, `${n} ${w}`);
    for (const v of ['board', 'overlay']) { await p.go(v); if (await p.evaluate(() => document.body.dataset.v) === v) assert.equal(await p.isVisible('#whoNow'), false, v) }
    assert.deepEqual(p.errs, []); await p.context().close() })));
  await t('the viewers link shows no name', async () => { const p = await open(S, { show: link }); assert.equal(await p.isVisible('#whoNow'), false); await p.context().close() });
};
