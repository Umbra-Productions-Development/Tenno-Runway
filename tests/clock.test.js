// One clock for everyone: devices with a wrong clock show the same time left, and don't end a vote early.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const wait = ms => new Promise(r => setTimeout(r, ms));
module.exports = async function (t) {
  await t('wrong device clocks: same time left on stage, in a pause past the time, in the vote and the break', async () => {
    const S = await start(), x = await seed(S), P = await Promise.all([
      open(S, { key: x.key, hash: 'run', skew: -73500 }), open(S, { key: CODES.co, m: 'c-k3', hash: 'run', skew: 60000 }),
      open(S, { key: CODES.j1, m: 'j-j1', hash: 'judge' }), open(S, { key: CODES.p(1), m: 'p-p1', hash: 'board', skew: 3600e3 })]);
    const [H] = P, same = async (what, js) => { await wait(3800); const v = await Promise.all(P.map(p => p.evaluate(c => __t(c), js))); assert(v.every(n => typeof n === 'number')); assert(Math.max(...v) - Math.min(...v) < 1200, what + ' ' + v); return v[0] };
    try {
      await wait(1500); await H.click('#bCall'); await H.click('#bHere');
      const a = await same('on stage', 'dur()-elapsed()'); assert(a > 170e3 && a < 180e3, 'left ' + a);
      await H.evaluate(() => __t('runAct(()=>{RS.timer.acc+=185e3})')); await same('over', 'dur()-elapsed()');
      await H.click('#tRun'); assert(await same('paused past the time', 'dur()-elapsed()') < 0);
      await H.click('#bDoneOnly'); const v = await same('vote', 'RS.voting?voteLeft():null'); assert(v > 15e3, 'vote ' + v);
      await H.evaluate(() => __t('runAct(()=>{RS.voting=null;beginBrk(5)})')); await same('break', 'RS.brk.until-Date.now()');
      P.forEach(p => assert.deepEqual(p.errs, []));
    } finally { await Promise.all(P.map(p => p.context().close())); await S.close() }
  });
  for (const clock of ['fail', 'none', 'hang']) await t('the time of the website cannot be read (' + clock + '): the app opens and runs on the device clock', async () => {
    const S = await start(), x = await seed(S), t0 = Date.now(), H = await open(S, { key: x.key, hash: 'run', clock });
    try {
      assert(Date.now() - t0 < 9000, 'opened after ' + (Date.now() - t0)); assert(Math.abs(await H.evaluate(() => Date.now()) - Date.now()) < 1000);
      await H.click('#bCall'); await H.click('#bHere'); await wait(1500);
      const a = await H.evaluate(() => __t('dur()-elapsed()')); assert(a > 170e3 && a < 180e3, 'left ' + a);
      const r = (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.find(d => d.c === 'runs').d; assert.equal(r.phase, 'on'); assert.deepEqual(H.errs, []);
    } finally { await H.context().close(); await S.close() }
  });
};
