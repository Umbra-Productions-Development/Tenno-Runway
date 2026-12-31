// Palettes (Settings > Colors): every one is readable in light and dark, choosing is instant and stays on this device, nothing flashes, and what others see doesn't change.
const assert = require('assert'), fs = require('fs'), path = require('path'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, Y = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
const cr = (a, b) => { const [x, y] = [Y(a), Y(b)].sort((p, q) => q - p); return (x + .05) / (y + .05) }, mix = (a, b, t) => a.map((x, i) => x * t + b[i] * (1 - t));
const lab = c => { const [r, g, b] = c.map(lin), q = [.4122214708 * r + .5363325363 * g + .0514459809 * b, .2119034982 * r + .6806995451 * g + .1073969566 * b, .0883024619 * r + .2817188376 * g + .6299787005 * b].map(Math.cbrt);
  return [.2104542553 * q[0] + .793617785 * q[1] - .0040720468 * q[2], 1.9779984951 * q[0] - 2.428592205 * q[1] + .4505937099 * q[2], .0259040371 * q[0] + .7827717662 * q[1] - .808675766 * q[2]] };
const far = (a, b) => Math.hypot(...lab(a).map((x, i) => x - lab(b)[i])), hue = c => { const [, a, b] = lab(c); return (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 };
module.exports = async function (t) {
  const S = await start(), x = await seed(S, {}), link = (await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: true })).key, SH = process.env.SHOTS;
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.html'), 'utf8');
  const p = await open(S, { key: x.key }); await p.go('prefs');
  const ids = await p.$$eval('#pfPal button', l => l.map(b => b.dataset.p));
  const vars = q => p.evaluate(q => { const g = getComputedStyle(q ? document.querySelector(q) : document.documentElement), o = {}; for (const k of ['bg', 'top', 'panel', 'line', 'line2', 'ink', 'ink2', 'dim', 'pri', 'gold', 'onpri', 'cyan', 'oncyan', 'ok', 'bad', 'unk', 'badbg', 'badink']) { let h = g.getPropertyValue('--' + k).trim(); if (h.length === 4) h = '#' + [...h.slice(1)].map(c => c + c).join(''); o[k] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) } return o }, q);
  await t('Original plus ten palettes, each with a card in its own colours', async () => {
    assert.equal(ids.length, 11); assert.equal(ids[0], ''); assert.equal(await p.getAttribute('#pfPal [data-p=""]', 'aria-pressed'), 'true');
    for (const m of ['light', 'dark']) { await p.click(`#pfTheme [data-t=${m}]`); await p.click('#pfPal [data-p=""]'); const card = {}; for (const id of ids) card[id] = await vars(`.pv[data-pv="${id}"]`);
      for (const id of ids) { await p.click(`#pfPal [data-p="${id}"]`); assert.deepEqual(await vars(''), card[id], `${id} ${m}`) } }
  });
  for (const id of ids.filter(Boolean)) for (const m of ['dark', 'light']) await t(`${id}, ${m}: readable, and errors, warnings and done stay apart`, async () => {
    await p.click(`#pfTheme [data-t=${m}]`); await p.click(`#pfPal [data-p="${id}"]`); const c = await vars(''), need = id === 'contrast' ? 7 : 4.5, low = [], chk = (n, r, w) => { if (r < w) low.push(`${n} ${r.toFixed(2)} < ${w}`) };
    for (const f of ['ink', 'ink2', 'dim', 'pri', 'gold', 'cyan', 'ok', 'bad', 'unk']) for (const b of ['bg', 'top', 'panel']) chk(`${f} on ${b}`, cr(c[f], c[b]), need);
    for (const [f, b] of [['onpri', 'pri'], ['oncyan', 'cyan'], ['panel', 'ok'], ['panel', 'bad'], ['badink', 'badbg']]) chk(`${f} on ${b}`, cr(c[f], c[b]), need);
    for (const f of ['ink', 'dim', 'cyan']) for (const [k, b] of [[.16, 'top'], [.12, 'panel'], [.14, 'panel']]) chk(`${f} on ${b} with ${k} of the selected colour`, cr(c[f], mix(c.cyan, c[b], k)), f === 'cyan' ? 4 : 4.5);
    chk('border on card', cr(c.line2, c.panel), 1.9);
    for (const [a, b] of [['cyan', 'ok'], ['cyan', 'bad'], ['cyan', 'unk'], ['pri', 'bad'], ['pri', 'cyan'], ['ok', 'bad'], ['unk', 'bad'], ['ok', 'unk']]) if (far(c[a], c[b]) < .07) low.push(`${a} looks like ${b}`);
    const h = [hue(c.bad), hue(c.ok), hue(c.unk)]; if (!(h[0] < 45 || h[0] > 345)) low.push('bad is not red'); if (!(h[1] > 135 && h[1] < 180)) low.push('ok is not green'); if (!(h[2] > 60 && h[2] < 100)) low.push('warning is not amber');
    assert.deepEqual(low, []);
  });
  await t('the choice stays after a reload, is there before the page is drawn, and reaches the other tabs', async () => {
    await p.click('#pfTheme [data-t=dark]'); await p.click('#pfPal [data-p=wine]'); const want = await p.evaluate(() => getComputedStyle(document.body).backgroundColor), q = await p.context().newPage();
    await q.addInitScript(() => { const n = new MutationObserver(() => { if (document.body && !window.first) { window.first = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); n.disconnect() } }); n.observe(document, { childList: true, subtree: true }) });
    await q.goto(S.url + '/#prefs'); await q.waitForSelector('#pfPal', { state: 'visible' }); assert.equal(await q.evaluate(() => getComputedStyle(document.body).backgroundColor), want);
    assert.equal(await q.evaluate(() => window.first), await q.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()));
    assert.equal(await q.getAttribute('meta[name=theme-color]', 'content'), await q.evaluate(() => window.first));
    await p.click('#pfPal [data-p=ocean]'); await q.waitForFunction(() => document.documentElement.dataset.pal === 'ocean'); assert.equal(await q.getAttribute('#pfPal [data-p=ocean]', 'aria-pressed'), 'true');
    await p.click('#pfPal [data-p=""]'); assert.equal(await p.evaluate(() => localStorage.getItem('tr-palette')), null); assert.equal(await p.evaluate(() => document.documentElement.dataset.pal), undefined); await q.close();
  });
  await t('Same as device: the palette changes version with the device', async () => {
    await p.click('#pfTheme [data-t=""]'); await p.click('#pfPal [data-p=forest]'); const see = async c => { await p.emulateMedia({ colorScheme: c }); await p.waitForTimeout(60); return [await p.evaluate(() => document.documentElement.dataset.mode), await p.getAttribute('.pv[data-pv=ocean]', 'data-m'), Y((await vars('')).bg) > .5] };
    assert.deepEqual(await see('light'), ['light', 'light', true]); assert.deepEqual(await see('dark'), ['dark', 'dark', false]);
  });
  await t('contestants, judges and viewers can choose too, on phones and in Portuguese, without sideways scrolling', async () => {
    for (const o of [{ key: CODES.j1, m: 'j-j1' }, { key: CODES.p(1), m: 'p-p1' }, { show: link }]) for (const w of [360, 390, 800, 1280, 1600, 1920]) { const q = await open(S, { ...o, w, lang: 'pt', hash: 'prefs' }); await q.click('#pfPal [data-p=cherry]');
      assert.equal(await q.innerText('#pfPal [data-p=cherry]>span:last-child'), 'Cerejeira'); assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${w}`);
      assert.ok(await q.$$eval('#pfPal button', l => l.every(b => b.offsetHeight >= 40 && b.lastElementChild.scrollWidth <= b.lastElementChild.clientWidth))); if (SH && o.m === 'p-p1') await q.screenshot({ path: `${SH}/prefs-${w}.png`, fullPage: true }); assert.deepEqual(q.errs, []); await q.context().close() }
  });
  await t('the stream overlay looks the same whatever palette its device uses, by link or in its own window', async () => {
    const v = (await S.rpc('wf_view_key', { p_key: x.key, p_new: false })).key, shot = async (pal, own) => { const q = await open(S, { key: own ? x.key : '', wait: false, init: { 'tr-palette': pal, 'tr-theme': pal ? 'light' : 'dark' } }); await q.goto(own ? `${S.url}/#overlay-clear` : `${S.url}/?view=${v}&ev=ev1#overlay-clear`); await q.waitForSelector('#ovIn>div', { state: 'visible' }); await q.waitForTimeout(500); const b = await q.locator('#ovIn').screenshot({ omitBackground: true, animations: 'disabled' }), c = await q.evaluate(() => [...document.querySelectorAll('#ovIn,#ovIn *')].map(e => { const g = getComputedStyle(e); return [g.color, g.backgroundColor, g.borderTopColor].join() }).join('|')); if (SH) fs.writeFileSync(`${SH}/ov-${own ? 'own' : 'link'}-${pal || 'original'}.png`, b); await q.context().close(); return c };
    for (const own of [false, true]) assert.equal(await shot('neon', own), await shot('', own));
  });
  await t('no style in the app writes its own colour instead of a palette name', () => {
    const css = [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[0]).filter(s => !s.includes('id="pal"')).join('\n').replace(/url\("[^"]*"\)/g, ''), odd = [];
    for (const m of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) { if (/^\s*(\/\*.*?\*\/\s*)*(@media[^{]*)?:root/s.test(m[1]) || /#ovIn|data-v=overlay/.test(m[1])) continue;
      for (const c of m[2].matchAll(/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|(?:rgb|hsl)a?\([^)]*\)/gi)) if (!/^#000[0-9a-f]?$/i.test(c[0])) odd.push(`${m[1].trim().slice(-60)}: ${c[0]}`) }
    // neutral grey for "role default", the picture card's own ground, and a fallback
    assert.deepEqual(odd.filter(o => !/pow3 button\[data-pv=def\]|\.kpv>\*|hmst\[data-st=warn\]/.test(o)), []);
  });
  await p.context().close();
};
