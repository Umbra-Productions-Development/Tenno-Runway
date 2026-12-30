// The sound of an announcement: once per device, only for people who see it arrive, never on the stream overlay, and off when the person says so.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const S = await start(), x = await seed(S, {}), link = (await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: true })).key, SH = process.env.SHOTS;
  const ev = (p, s) => p.evaluate(s => window.__t ? window.__t(s) : null, s);
  const said = p => p.evaluate(() => (window.__notes || []).filter(n => n === 784).length);   // 784 Hz = the first note of the announcement
  const spy = async (p) => p.evaluate(() => { if (window.__notes) return; window.__notes = []; const o = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.__notes.push(this.frequency.value); return o.apply(this, a) } });
  const send = async (h, text, { to, pub } = {}) => { await h.click('#msgOpen'); await h.fill('#msgT', text); if (to) await h.click(`[data-msgto=${to}]`); if (pub) await h.check('#msgPub'); await h.click('#msgGo') };
  const sees = (p, text) => p.waitForFunction(s => (document.querySelector('.msgs') || {}).innerText?.includes(s), text, { timeout: 15000 });
  const touch = async p => { await p.mouse.click(2, 2); await p.waitForTimeout(300) };
  const on = async (o, tap = true) => { const p = await open(S, o); await spy(p); if (tap) await touch(p); return p };
  const settle = p => p.waitForTimeout(1200);

  await t('everyone who gets it hears it once; judges are left out when it is for contestants', async () => {
    const h = await on({ key: x.key, hash: 'run' }), c = await on({ key: CODES.p(1), m: 'p-p1' }), j = await on({ key: CODES.j1, m: 'j-j1' }), v = await on({ show: link, hash: 'board' });
    await send(h, 'First one', { pub: true }); for (const p of [h, c, j, v]) await sees(p, 'First one'); await settle(v);
    for (const p of [h, c, j, v]) assert.equal(await said(p), 1);
    await v.waitForTimeout(5000); for (const p of [h, c, j, v]) assert.equal(await said(p), 1);
    await send(h, 'Second one', { to: 'p' }); await sees(c, 'Second one'); await settle(j);
    assert.deepEqual([await said(h), await said(c), await said(j), await said(v)], [2, 2, 1, 1]);
    for (const p of [h, c, j, v]) { assert.deepEqual(p.errs, []); await p.context().close() }
  });
  await t('no sound for one that was already up: reload, a second tab, a late arrival', async () => {
    const h = await on({ key: x.key, hash: 'run' }), c = await on({ key: CODES.p(1), m: 'p-p1' });
    const c2 = await c.context().newPage(); await c2.goto(c.url()); await c2.waitForSelector('.msgs'); await spy(c2); await touch(c2);
    await send(h, 'Two tabs'); await sees(c, 'Two tabs'); await sees(c2, 'Two tabs'); await settle(c2);
    assert.equal(await said(c) + await said(c2), 1);
    await c.reload(); await spy(c); await sees(c, 'Two tabs'); await touch(c); await settle(c); assert.equal(await said(c), 0);
    const l = await on({ key: CODES.p(2), m: 'p-p2' }); await sees(l, 'Two tabs'); await settle(l); assert.equal(await said(l), 0);
    for (const p of [h, c, l]) await p.context().close();
  });
  await t('Settings turns it off and on, and My role follows', async () => {
    const h = await on({ key: x.key, hash: 'run' }), c = await on({ key: CODES.p(1), m: 'p-p1', hash: 'prefs' });
    assert.equal(await c.getAttribute('[data-snd="1"]', 'aria-pressed'), 'true');
    await c.click('[data-snd="0"]'); assert.equal(await c.getAttribute('[data-snd="0"]', 'aria-pressed'), 'true');
    await send(h, 'Quiet please'); await sees(c, 'Quiet please'); await settle(c); assert.equal(await said(c), 0);
    await c.go('role'); assert.match(await c.innerText('[data-mute]'), /Sound off/); await c.click('[data-mute]'); assert.match(await c.innerText('[data-mute]'), /Sound on/);
    await c.go('prefs'); assert.equal(await c.getAttribute('[data-snd="1"]', 'aria-pressed'), 'true'); await settle(c); assert.equal(await said(c), 0);
    for (const p of [h, c]) { assert.deepEqual(p.errs, []); await p.context().close() }
  });
  await t('a page nobody has touched offers the sound, one tap plays it once', async () => {
    const h = await on({ key: x.key, hash: 'run' });
    for (const w of [1280, 390]) for (const lang of ['en', 'pt']) {
      const v = await on({ show: link, hash: 'board', w, lang, quiet: true }, false);
      await send(h, 'Hora do show ' + w + lang, { pub: true }); await sees(v, 'Hora do show ' + w + lang); await v.waitForSelector('[data-msgsnd]', { timeout: 8000 }); assert.equal(await said(v), 0);
      if (SH) await v.screenshot({ path: `${SH}/quiet-${w}-${lang}.png` });
      assert.ok(await v.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await v.click('[data-msgsnd]'); await settle(v); assert.equal(await said(v), 1); assert.equal(await v.locator('[data-msgsnd]').count(), 0);
      if (SH) { await v.screenshot({ path: `${SH}/after-${w}-${lang}.png` }); await v.go('prefs'); await v.screenshot({ path: `${SH}/prefs-${w}-${lang}.png` }) }
      assert.deepEqual(v.errs, []); await v.context().close() }
    await h.context().close();
  });
  await t('the stream overlay stays silent', async () => {
    const h = await on({ key: x.key, hash: 'run' }), k = (await S.rpc('wf_view_key', { p_key: x.key, p_new: false })).key, o = await open(S, { wait: false });
    await o.goto(`${S.url}/?view=${k}&ev=ev1#overlay-clear`); await o.waitForTimeout(800); await spy(o); await touch(o);
    await send(h, 'Not on stream', { pub: true }); await sees(h, 'Not on stream'); await o.waitForTimeout(6000); assert.equal(await said(o), 0); assert.equal(await o.isVisible('#msgB'), false);
    for (const p of [h, o]) await p.context().close();
  });
};
