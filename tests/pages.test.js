// Every page, for every role, in both languages and five screen sizes: no script errors, nothing wider than the screen.
const assert = require('assert'); const { execSync } = require('child_process'); const path = require('path'), fs = require('fs'), os = require('os');
const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const wait = ms => new Promise(r => setTimeout(r, ms));
const VIEWS = ['setup', 'people', 'cats', 'access', 'check', 'run', 'judge', 'results', 'audit', 'role', 'board', 'overlay', 'stream', 'prefs'];
module.exports = async function (t) {
  const S = await start(), done = { 'p1|c1': 'done', 'p2|c1': 'done', 'p3|c1': 'out' };
  const x = await seed(S, { event: { aud: { on: true }, audPz: { fav: 'A glyph' }, ovr: { mode: 'min', min: 5, bonus: { at: 8, add: .5, per: true } }, signup: { on: true, max: { c1: 3 } } }, run: { vk: 'p2|c1', inv: 'GateKeeper', sUrl: 'twitch.tv/clan', st: done, half: true, voting: null, brk: { until: Date.now() + 5 * 6e4, at: Date.now(), min: 5 } } });
  await x.score('p1', 'c1', 'j1', 8.5); await x.score('p1', 'c1', 'j2', 9); await x.score('p2', 'c1', 'j1', 7);
  await x.put('categories', 'c2', { ...(await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.find(d => d.i === 'c2').d, crit: { on: 'each', l: [{ id: 'k1', n: 'Theme' }, { id: 'k2', n: 'Colours' }, { id: 'k3', n: 'Creativity' }] } });
  await S.rpc('wf_join', { p_join: (await S.rpc('wf_join_key', { p_key: x.key, p_ev: 'ev1', p_new: false })).key, p_tok: 'b'.repeat(48), p_name: 'A_Very_Long_Tenno_Name_For_Checks', p_cats: ['c1', 'c2'] }).catch(() => {});
  const link = (await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: true })).key;
  const who = [['host', { key: x.key }], ['co-host', { key: CODES.co, m: 'c-k3' }], ['judge', { key: CODES.j1, m: 'j-j1' }], ['camera', { key: CODES.cam, m: 'c-k1' }], ['usher', { key: CODES.ush, m: 'c-k2' }], ['contestant', { key: CODES.p(1), m: 'p-p1' }], ['viewer', { show: link }]];
  await Promise.all(who.map(([n, o], i) => t(`${n}: every page, English and Portuguese, 390 to 1920 px`, async () => {
    for (const lang of ['en', 'pt']) {
      const p = await open(S, { ...o, lang }), bad = [];
      for (const w of [390, 800, 1280, 1600, 1920]) { await p.setViewportSize({ width: w, height: 900 });
        for (const v of n === 'viewer' ? ['board', 'prefs'] : VIEWS) { await p.go(v); await p.evaluate(() => document.querySelectorAll('#ovrBox,#audBox').forEach(d => { d.open = true })); const r = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.body.dataset.v]); if (r[0] > 1) bad.push(`${lang} ${w} ${r[1]}: ${r[0]}px too wide`) } }
      const e = p.errs; await p.context().close(); assert.deepEqual([...new Set(bad)], []); assert.deepEqual(e, []);
    } })));
  await t('forgot the password: the recovery code sets a new one', async () => {
    const p = await open(S, { wait: false }); await p.waitForSelector('text=Sign in'); await p.click('button:text-is("Sign in")'); await p.click('text=Forgot the password?');
    const ins = p.locator('form:visible input:visible'); const n = await ins.count(); for (let i = 0; i < n; i++) { const id = await ins.nth(i).evaluate(e => e.id + '|' + e.type + '|' + (e.closest('form') ? '1' : '')); if (/wfRecIn/.test(id)) await ins.nth(i).fill(x.rec); else if (/password/.test(id)) await ins.nth(i).fill('brandnew9'); else if (!/ode/.test(id)) await ins.nth(i).fill('Test clan') }
    await p.click('button:text-is("Set the new password")'); await p.waitForSelector('text=Your recovery code'); await p.click('text=I saved it, continue'); await p.waitForFunction(() => window.WF && WF.lastPull > 0); assert.deepEqual(p.errs, []); assert.ok((await S.rpc('wf_sign_in', { p_name: 'Test clan', p_password: 'brandnew9' })).key);
  });
  await t('the viewers\' link: made, copied and turned off from the Audience screen', async () => {
    const key = (await S.rpc('wf_sign_in', { p_name: 'Test clan', p_password: 'brandnew9' })).key, H = await open(S, { key, hash: 'board' }); await H.click('#shareB'); await H.waitForSelector('#shU'); const u = await H.inputValue('#shU'); assert.match(u, /\?show=[0-9a-f]{32}$/);
    const V = await open(S, { show: u.split('=')[1] }); assert.ok(await V.isVisible('#stageIn')); await H.click('#shOn', { force: true }); await V.waitForSelector('text=This link is off', { timeout: 25000 });
  });
  // The website can be updated before the database: everything old still has to work.
  const old = process.env.OLD_SQL; if (old) await t('works on the database from before this version', async () => {
    const O = await start({ sql: old }), y = await seed(O), [H, J] = await Promise.all([open(O, { key: y.key, hash: 'run' }), open(O, { key: CODES.j1, m: 'j-j1', hash: 'judge' })]);
    await H.click('#bCall'); await wait(300); await H.click('#bHere'); await J.waitForSelector('.jnow [data-score="9"]', { timeout: 8000 }); await wait(3200); await J.click('.jnow [data-score="9"]'); await wait(3800);
    await H.go('results'); await H.click('[data-tab="c1"]'); assert.match(await H.textContent('#stTable'), /Kaelith/); assert.equal(await H.inputValue('#stTable [data-j="j1"]'), '9'); for (const v of VIEWS) { await H.go(v); await J.go(v) } assert.deepEqual([...H.errs, ...J.errs], []);
  });
};
