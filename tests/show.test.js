// The show itself, in real browsers: two hosts, a judge without signal, a host that goes quiet, holds, breaks, the reveal.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const wait = ms => new Promise(r => setTimeout(r, ms));
module.exports = async function (t) {
  const errs = [], parts = [];
  const part = (name, opt, fn) => parts.push(t(name, async () => {
    const S = await start(opt.start || {}), x = await seed(S, opt), pages = [];
    const on = async o => { const p = await open(S, o); pages.push(p); return p };
    const run = async () => (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.find(d => d.c === 'runs').d;
    try { await fn({ S, x, on, run }); pages.forEach(p => assert.deepEqual(p.errs, [])) } finally { await Promise.all(pages.map(p => p.context().close())) }
  }));
  const ids = o => Object.keys(o || {}).sort();

  part('two hosts: both changes stay, and a late press on an old screen does nothing', {}, async ({ S, x, on, run }) => {
    const [A, B] = await Promise.all([on({ key: x.key, hash: 'run' }), on({ key: CODES.co, m: 'c-k3', hash: 'run' })]);
    await Promise.all([A.click('#bCall'), B.evaluate(() => __t("runAct(()=>{RS.where='New hall'})"))]); await wait(900);
    let r = await run(); assert.equal(r.cur, 'p1|c1'); assert.equal(r.where, 'New hall');
    await wait(3500); await A.click('#bHere'); await wait(400);
    await B.evaluate(() => document.querySelector('#bAgain')?.click()); await wait(900);   // B still shows "being called"
    r = await run(); assert.equal(r.phase, 'on'); assert.equal(r.calls['p1|c1'], 1);
  });
  part('a judge\'s score given without signal survives a reload and is sent later', {}, async ({ S, x, on, run }) => {
    const H = await on({ key: x.key, hash: 'run' }); await H.click('#bCall'); await H.click('#bHere'); await wait(600);
    const J = await on({ key: CODES.j1, m: 'j-j1', hash: 'judge', w: 390, h: 844 }); S.down = true; await J.click('.jnow [data-score="7"]'); await J.waitForSelector('.nsent', { timeout: 9000 }); await J.waitForSelector('#offl:not([hidden])');
    await wait(300); S.down = false; await J.reload(); await wait(4500);
    const s = (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.filter(d => d.c === 'scores' && d.d); assert.equal(s.length, 1); assert.equal(s[0].d.v, 7); assert.equal(await J.$('.nsent'), null);
  });
  part('the host goes quiet in automatic mode: the co-host carries on, a judge does not', {}, async ({ S, x, on, run }) => {
    const A = await on({ key: x.key, hash: 'run' }); await A.evaluate(() => __t("runAct(()=>{RS.mode='auto'})")); await A.click('#bPlay'); await wait(700);
    const d0 = (await run()).driver; const [B] = await Promise.all([on({ key: CODES.co, m: 'c-k3', hash: 'role' }), on({ key: CODES.j1, m: 'j-j1', hash: 'judge' })]); await wait(6000);
    assert.equal((await run()).driver, d0, 'no takeover while the host is there'); await A.context().close(); await B.waitForFunction(d => __t('RS.driver') !== d, d0, { timeout: 40000 }); await wait(500);
    const r = await run(); assert.notEqual(r.driver, d0); assert.equal(r.driver, await B.evaluate(() => __t('DEV'))); assert.equal(r.running, true); assert.equal(r.cur, 'p1|c1');
  });
  part('a hold reaches the host, and Carry on clears it', {}, async ({ x, on }) => {
    const [H, U] = await Promise.all([on({ key: x.key, hash: 'run' }), on({ key: CODES.ush, m: 'c-k2', hash: 'role', w: 390, h: 844 })]);
    await U.click('#roleBody [data-hold="1"]'); await U.fill('#dlgi', 'Lights are off'); await U.click('#dlgok'); await H.waitForSelector('.hld', { timeout: 8000 }); assert.match(await H.textContent('.hld'), /DoorBee asks to hold.*Lights are off/);
    await H.click('[data-unhold]'); await U.waitForSelector('#roleBody [data-hold="1"]', { timeout: 8000 });
  });
  part('a break shows the return time to everyone and ends by itself', {}, async ({ x, on, run }) => {
    const [H, C] = await Promise.all([on({ key: x.key, hash: 'run' }), on({ key: CODES.p(1), m: 'p-p1', hash: 'role' })]);
    await H.click('.brkm summary'); await H.click('[data-brk="5"]'); await H.waitForSelector('.now.brk'); await H.click('[data-brkadd]'); await wait(300); const r = await run(); assert.ok(r.brk.until - Date.now() > 9 * 6e4);
    await C.waitForFunction(() => /Short break/.test(document.querySelector('#roleBody').textContent), null, { timeout: 8000 });
    await H.evaluate(() => __t('runAct(()=>{RS.brk={...RS.brk,until:Date.now()+400}})')); await wait(1500); assert.equal(await H.$('.now.brk'), null); assert.ok(await H.$('#bCall'));
  });
  part('contestant: answers, gets called, says "on my way"', { event: { startAt: Date.now() + 5 * 36e5, endAt: Date.now() + 8 * 36e5 }, person: { conf: false, here: false } }, async ({ x, on, S }) => {
    const C = await on({ key: CODES.p(1), m: 'p-p1', hash: 'role', w: 390, h: 844 }); assert.match(await C.textContent('#roleBody'), /Check-in opens at/); assert.ok(await C.$('text=Your looks'));
    await C.click('[data-rsvp="0"]'); await wait(700); const me = async () => (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.find(d => d.i === 'p1').d; assert.equal((await me()).no, true); assert.ok(await C.$('text=Your looks'));
    await C.click('[data-rsvp="1"]'); await wait(700); const p = await me(); assert.equal(p.conf, true); assert.ok(!p.no);
    const H = await on({ key: x.key, hash: 'people' }); assert.match(await H.textContent('#pfil'), /Not answered/); await H.go('run'); await H.click('#bCall'); await C.waitForSelector('#turn:not([hidden])', { timeout: 8000 }); await C.click('#turn [data-omw]'); await H.waitForSelector('.omw', { timeout: 8000 });
  });
  part('reveal: bottom place first, only revealed names are saved, then the results and notes', { event: { revN: 3 }, run: { st: { 'p1|c1': 'done', 'p2|c1': 'done', 'p3|c1': 'done', 'p4|c1': 'done', 'p1|c2': 'done', 'p3|c2': 'done', 'p5|c2': 'done', 'p6|c2': 'done' } } }, async ({ S, x, on, run }) => {
    let v = 5; for (const k of ['p1 c1', 'p2 c1', 'p3 c1', 'p4 c1', 'p1 c2', 'p3 c2', 'p5 c2', 'p6 c2']) { const [p, c] = k.split(' '); v = v > 9 ? 5 : v + .5; for (const j of ['j1', 'j2']) { await x.score(p, c, j, v); if (c === 'c2') await x.score(p, c, j, v, 'perf') } }
    for (const j of ['j1', 'j2']) await x.put('scores', `ev1__p1__c1__${j}__note`, { id: `ev1__p1__c1__${j}__note`, ev: 'ev1', p: 'p1', c: 'c1', j, cr: 'note', note: 'Nice ' + j, at: 1 });
    const link = await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: true });
    const [H, C, V] = await Promise.all([on({ key: x.key, hash: 'run' }), on({ key: CODES.p(1), m: 'p-p1', hash: 'role' }), on({ show: link.key })]);
    await H.click('[data-wrev]'); await H.click('#dlgok'); await H.waitForSelector('#revNext'); assert.match(await H.textContent('#revNext'), /Open Halloween/); await H.click('#revNext'); assert.match(await H.textContent('#revNext'), /3rd place/); await H.click('#revNext'); await wait(500);
    let r = await run(); assert.equal(r.reveal.shown.length, 2); assert.equal(r.reveal.shown[1].place, 3); assert.ok(r.locks.c1 && r.locks.c2);
    await V.waitForFunction(() => /3rd place/.test(document.querySelector('#stageIn').textContent), null, { timeout: 14000 }); assert.ok(!/1st place/.test(await V.textContent('#stageIn')));
    assert.equal(await C.$('.resc'), null); while (await H.$('#revNext')) await H.click('#revNext'); await H.click('#revEnd'); await C.waitForSelector('.resc', { timeout: 8000 });
    assert.match(await C.textContent('.ntc'), /Judges' notes.*Nice/); assert.ok(!/Lady_Ordis|Cephalon/.test(await C.textContent('.ntc')));
    await H.go('run'); await H.click('[data-hand]', { force: true }); await wait(400); r = await run(); assert.equal(ids(r.handed).length, 1);
  });
  part('Check my event plays the whole show and changes nothing', { run: { half: true } }, async ({ x, on, S }) => {
    const H = await on({ key: x.key, hash: 'setup' }), a = JSON.stringify(await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })), n = S.calls.filter(c => c[0] === 'wf_put').length, s0 = await H.evaluate(() => __t('JSON.stringify([RS,people,scores])'));
    await H.click('#evCheck'); for (let i = 0; i < 5; i++) { await H.click('#ckRun'); assert.equal(await H.$('.ckr.no'), null, await H.textContent('#ckRep')) } assert.match(await H.textContent('#ckRep'), /No-show handled/);
    await wait(500); assert.equal(await H.evaluate(() => __t('JSON.stringify([RS,people,scores])')), s0); assert.equal(S.calls.filter(c => c[0] === 'wf_put').length, n); assert.equal(JSON.stringify(await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).replace(/"expires":"[^"]*"/, ''), a.replace(/"expires":"[^"]*"/, ''));
  });
  await Promise.all(parts);
};
