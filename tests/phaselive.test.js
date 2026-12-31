// The phase on now follows the show (first call, last look, a phase started by hand), and hosts read how late or early each one ended.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const wait = (p, n = 800) => p.waitForTimeout(n), shot = async (p, n) => process.env.SHOTS && p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' });
  const ph = (...l) => l.map(([id, name, min]) => ({ id, name, min, note: '' })), PH = ph(['a', 'Arrival', 30], ['s', 'Contest', 120], ['c', 'Closing', 30]), ODD = ph(['a', 'Arrival', 30], ['c', 'Encerramento', 30], ['s', 'Competição', 30]);
  // ago = minutes since the planned start
  const on = (name, ago, opt, fn) => t(name, async () => { const S = await start(); try { const at = Math.floor(Date.now() / 6e4) * 6e4 - ago * 6e4; const x = await seed(S, { ...opt, event: { startAt: at, endAt: at + 180 * 6e4, phases: PH, ...opt.event }, run: typeof opt.run === 'function' ? opt.run(at) : opt.run }); const P = [];
    await fn(async (o = {}) => { const p = await open(S, { key: x.key, hash: 'run', ...o }); P.push(p); await wait(p, 300); return p }, { S, x, at }); for (const p of P) assert.deepEqual(p.errs, []) } finally { await S.close() } });
  // the rules alone: m = minutes from the planned start
  const calc = (p, o) => p.evaluate(o => __t(`(${window.__calc})(${JSON.stringify(o)})`), o); const CALC = String(o => { const e = curEv(), A = e.startAt, M = x => A + x * 6e4, ks = order(), keep = [RS, e.phases, e.done]; RS = { ...RS, st: {}, t0: 0, t1: 0, callAt: null, cur: null, final: false, revAt: 0, voting: null, phm: [] };
    if (o.ph) e.phases = o.ph; if (o.done != null) e.done = M(o.done); if (o.t0 != null) RS.t0 = M(o.t0); if (o.call != null || o.t0 != null) RS.callAt = M(o.call ?? o.t0); if (o.all) ks.forEach(k => RS.st[k] = 'done'); if (o.t1 != null) RS.t1 = M(o.t1); if (o.out != null) { RS.final = true; RS.revAt = M(o.out) } if (o.by) RS.phm = o.by.map(([p, m]) => ({ id: p + m, p, at: M(m) }));
    const v = phLive(e, M(o.now)), m = x => x == null ? null : Math.round((x - A) / 6e4); [RS, e.phases, e.done] = keep; if (e.done === undefined) delete e.done;
    return (v.pre ? 'pre' : v.over ? 'over' : v.cur.id + (v.late ? '!' : '')) + ' ' + v.L.map(p => `${p.id}:${p.s}${p.a == null ? '' : '@' + m(p.a)}${p.late == null ? '' : `(${p.late})`}`).join(' ') });

  await on('what counts as the phase on now', 10, {}, async page => { const p = await page(); await p.evaluate(c => { window.__calc = c }, CALC); const is = async (o, w, n) => { const g = await calc(p, o); assert.equal(g.replace(/@(-?\d+)/g, (a, b) => a), w, `${n || JSON.stringify(o)}: ${g}`) };
    // times that are not the plan are rounded up to 5 minutes of the clock, so the start is put on one
    await p.evaluate(() => __t('curEv().startAt=Math.floor(curEv().startAt/36e5)*36e5'));
    await is({ now: -5 }, 'pre a:next@0 s:next@30 c:next@150');
    await is({ now: 10 }, 'a a:now@0 s:next@30 c:next@150');
    await is({ now: 36 }, 'a! a:now@0 s:next c:next@160', 'waits for the first call');
    await is({ now: 40, t0: 36 }, 's a:past@0(6) s:now@36 c:next@160');
    await is({ now: 20, t0: 20 }, 's a:past@0(-10) s:now@20 c:next@140');
    await is({ now: 200, t0: 36, call: 190 }, 's! a:past@0(6) s:now@36 c:next', 'looks are still waiting');
    await is({ now: 100, t0: 30, t1: 95, all: 1 }, 'c a:past@0(0) s:past@30(-55) c:now@95');
    await is({ now: 126, t0: 30, t1: 95, all: 1 }, 'c! a:past@0(0) s:past@30(-55) c:now@95', 'the results are not out yet');
    await is({ now: 100, t0: 30, t1: 95, call: 90, out: 99 }, 'c a:past@0(0) s:past@30(-55) c:now@95', 'results out with people left');
    await is({ now: 300, t0: 30, t1: 95, all: 1, out: 140, done: 140 }, 'over a:past@0(0) s:past@30(-55) c:past@95(-40)');
    await is({ now: 300, t0: 30, t1: 95, all: 1, out: 140 }, 'over a:past@0(0) s:past@30(-55) c:past@95', 'nobody pressed finish');
    await is({ now: 100 }, 'a! a:now@0 s:next c:next@220'); await is({ now: 181 }, 'over a:past@0 s:skip c:skip', 'the show never ran here');
    await is({ now: -3, t0: -4 }, 's a:skip s:now@-4 c:next@120'); await is({ now: 10, t0: -5000 }, 'a a:now@0 s:next@30 c:next@150', 'a rehearsal days before');
    // by hand
    await is({ now: 40, by: [['s', 33]] }, 's a:past@0(3) s:now@33 c:next@155'); await is({ now: 40, by: [['s', 33]], t0: 38 }, 's a:past@0(3) s:now@33 c:next@155');
    await is({ now: 101, t0: 30, call: 60, by: [['c', 100]] }, 'c a:past@0(0) s:past@30(-50) c:now@100'); await is({ now: 106, t0: 30, call: 105, by: [['c', 100]] }, 's a:past@0(0) s:now@30 c:next@225', 'someone is called again');
    await is({ now: 20, by: [['c', 10], ['a', 12]] }, 'a a:now@0 s:next@45 c:next@165', 'went back');
    // more phases, no closing, contest first
    const W = ph(['a', 'Arrival', 20], ['w', 'Warm-up', 10], ['s', 'Contest', 60], ['b', 'Photos', 10], ['c', 'Closing', 20]); await is({ ph: W, now: 25 }, 'w a:past@0 w:now@20 s:next@30 b:next@90 c:next@100'); await is({ ph: W, now: 82, t0: 32, t1: 80, all: 1 }, 'b a:past@0 w:past@20(2) s:past@32(-10) b:now@80 c:next@90'); await is({ ph: W, now: 92, t0: 32, t1: 80, all: 1 }, 'c a:past@0 w:past@20(2) s:past@32(-10) b:past@80 c:now@90');
    const N = ph(['a', 'Arrival', 30], ['s', 'Contest', 60]); await is({ ph: N, now: 80, t0: 30, t1: 75, all: 1 }, 's a:past@0(0) s:now@30', 'the results still come'); await is({ ph: N, now: 80, t0: 30, t1: 75, all: 1, out: 78 }, 'over a:past@0(0) s:past@30(-12)');
    await is({ ph: ph(['s', 'Contest', 60], ['c', 'Closing', 30]), now: 5 }, 's s:now@0 c:next@60'); await is({ ph: ph(['x', 'One', 60]), now: 5 }, 'x x:now@0');
    // the real test event of Dec 30: closing listed before the contest, show from 6 to 24, results at 40
    await is({ ph: ODD, now: 35, t0: 6, t1: 24, all: 1 }, 'c a:past@0(-24) s:past@6(-66) c:now@24'); await is({ ph: ODD, now: 10, t0: 6 }, 's a:past@0(-24) s:now@6 c:next@40'); await is({ ph: ODD, now: 40 }, 'a a:now@0 s:next@60 c:next@90') });

  await on('the first call starts the contest: the host gets a quiet note, nobody else does', 36, {}, async (page, { S }) => {
    const h = await page(), co = await page({ key: CODES.co, m: 'c-k3', hash: 'people' }), c = await page({ key: CODES.p(1), m: 'p-p1', hash: 'role' }), j = await page({ key: CODES.j1, m: 'j-j1', hash: 'role' }), cam = await page({ key: CODES.cam, m: 'c-k1', hash: 'role' }), a = await page({ hash: 'board' });
    assert.match(await h.innerText('#rhPh .j'), /^Arrival/); assert.match(await a.innerText('#phaseBar'), /^Arrival\s/); assert.doesNotMatch(await a.innerText('#phaseBar'), /until|late|over/); await shot(a, 'audience-over'); assert.equal(await h.locator('.phn').count(), 0);
    await h.evaluate(() => __t('runAct(()=>advance())')); await wait(h); assert.match(await h.innerText('.phn'), /Arrival\s+ended [67] min after the plan/); assert.match(await h.innerText('#rhPh .j'), /^Contest/); assert.match(await h.innerText('#rhPh .past'), /Arrival\s+\+[67] min/); await shot(h, 'host');
    await co.waitForSelector('.phn', { timeout: 15000 }); await shot(co, 'cohost'); await a.waitForFunction(() => /^Contest/.test(document.querySelector('#phaseBar b')?.textContent || ''), null, { timeout: 20000 }); await wait(c, 4000);
    for (const p of [c, j, cam, a]) { assert.equal(await p.locator('.phn').count(), 0); assert.doesNotMatch(await p.evaluate(() => document.body.innerText), /after the plan|\+[67] min/) } await shot(a, 'audience');
    await co.click('[data-phnx]'); await wait(co, 2500); assert.equal(await co.locator('.phn').count(), 0); assert.equal(await h.locator('.phn').count(), 1);
    await h.evaluate(() => __t('undoRun()')); await wait(h); assert.match(await h.innerText('#rhPh .j'), /^Arrival/); assert.equal(await h.locator('.phn').count(), 0) });

  await on('a phase by hand from the list, with undo', 20, {}, async page => {
    const h = await page(); await h.click('#phsB'); assert.equal(await h.locator('.phl li').count(), 3); await shot(h, 'dialog'); await h.locator('[data-phgo=s]').click(); await wait(h); assert.match(await h.innerText('#rhPh .j'), /^Contest/); assert.match(await h.innerText('.phn'), /(9|10) min before the plan/);
    await h.evaluate(() => __t('undoRun()')); await wait(h); assert.match(await h.innerText('#rhPh .j'), /^Arrival/); assert.equal(await h.evaluate(() => __t('(RS.phm||[]).length')), 0);
    const cam = await page({ key: CODES.cam, m: 'c-k1' }); assert.equal(await cam.locator('#phsB').count(), 0) });

  await on('the note goes after 10 minutes and does not come back', 40, { run: at => ({ t0: at + 36 * 6e4, callAt: at + 36 * 6e4 }) }, async page => {
    const h = await page(); assert.equal(await h.locator('.phn').count(), 1); await h.evaluate(() => { localStorage.setItem('tr-phn', localStorage.getItem('tr-phn').split('#')[0] + '#' + (Date.now() - 11 * 6e4)); __t('msgDraw()') }); assert.equal(await h.locator('.phn').count(), 0) });

  await on('closing before the contest: said once, fixed in one tap, or kept', 5, { event: { phases: ODD } }, async (page, { S, x }) => {
    const ids = async () => (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.find(d => d.c === 'events').d.phases.map(p => p.id).join('');
    const h = await page({ hash: 'setup', lang: 'pt' }); assert.match(await h.innerText('#phOrd'), /Encerramento\s+vem antes de\s+Competição/); await shot(h, 'order-pt'); await h.click('[data-phend]'); await wait(h); assert.equal(await ids(), 'asc'); assert.ok(await h.locator('#phOrd').isHidden());
    await h.locator('#toast button, .toast button').first().click(); await wait(h); assert.equal(await ids(), 'acs'); await h.click('[data-phkeep]'); assert.ok(await h.locator('#phOrd').isHidden()); assert.equal(await ids(), 'acs');
    const cam = await page({ key: CODES.cam, m: 'c-k1', hash: 'setup' }); assert.ok(await cam.locator('#phOrd').isHidden()) });

  await on('in Portuguese, on a phone, and in How it went', 60, { event: { phases: ph(['a', 'Chegada', 30], ['s', 'Concurso', 120], ['c', 'Encerramento', 30]) }, run: at => ({ t0: at + 24 * 6e4, callAt: at + 50 * 6e4, t1: at + 52 * 6e4, st: Object.fromEntries(['p1|c1', 'p1|c2', 'p2|c1', 'p3|c1', 'p3|c2', 'p4|c1', 'p5|c2', 'p6|c2'].map(k => [k, 'done'])) }) }, async page => {
    for (const [w, th] of [[390, 'dark'], [360, 'light'], [1280, 'dark'], [1920, 'light']]) { const h = await page({ lang: 'pt', w, init: { 'tr-theme': th } }); assert.match(await h.innerText('.phn'), /Concurso\s+terminou 1 h 38 min antes do previsto/); await shot(h, 'run-pt-' + w); assert.match(await h.innerText('#rhMain'), /Encerramento até .+ \(faltam /); assert.ok(await h.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + '');
      if (w < 1920) { await h.click('#phsB'); await wait(h, 300); assert.match(await h.innerText('.phl'), /Terminou 6 min antes do previsto/); await shot(h, 'dialog-pt-' + w); await h.click('#nlX') }
      await h.evaluate(() => __t("nlOpen('how')")); await wait(h, 300); assert.match(await h.innerText('#nlIn'), /Fim previsto/i); await shot(h, 'how-pt-' + w) }
    const c = await page({ lang: 'pt', key: CODES.p(1), m: 'p-p1', hash: 'role', w: 390 }); assert.doesNotMatch(await c.evaluate(() => document.body.textContent.replace(/window\.[\s\S]*/, '')), /antes do previsto/) });

  // the database: a co-host and a crew member with only Run the show may save a phase started by hand; nobody else
  await on('who may save a phase started by hand', 20, { event: { powers: { quen: ['cohost'], camone: ['run'] } } }, async (page, { S, x }) => {
    const run = async k => (await S.rpc('wf_pull', { p_key: k, p_since: 0 })).docs.find(d => d.c === 'runs')?.d, has = async id => ((await run(x.key)).phm || []).some(y => y.id === id);
    for (const [who, key, may] of [['co-host', CODES.co, 1], ['run only', CODES.cam, 1], ['usher', CODES.ush, 0], ['judge', CODES.j1, 0], ['contestant', CODES.p(1), 0]]) { const d = await run(key); await S.rpc('wf_put', { p_key: key, p_coll: 'runs', p_id: 'ev1', p_data: { ...d, phm: [...(d.phm || []), { id: who, p: 's', at: Date.now() }] } }).catch(() => 0); assert.equal(await has(who), !!may, who) } });
};
