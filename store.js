/* Tenno Runway: hosted store.
   Stands in for the Claude artifact runtime (window.claude.use('db' | 'downloads')) so the same app page
   runs on any static host. Data lives in Supabase, one space per organization; an organization holds any number of events.
   No accounts: organizers get in with their organization name + password, everyone else with an access code
   (JDG-/STF-/CNT- plus 8 random characters). The key is kept on the device, never in the link. Screens poll every few seconds.
   Unsent changes are kept on the device, so they survive a reload. A record changed by two people at once is joined by the app (wfMerge).
   The app itself is unchanged; only this file and config.js are added to the page. */
(() => {
  'use strict';
  const CFG = window.TENNO_RUNWAY_CONFIG || window.WARDROBE_CONFIG || {}; // old name still accepted
  let POLL = 3000; const POLL_HIDDEN = 15000, FULL_EVERY = 10; // full resync every 10th poll (~30 s)
  const TTL_DAYS = 30;
  const configured = !!(CFG.url && CFG.key) && !/YOUR[-_]/i.test(CFG.url + CFG.key);

  // ---------- small helpers
  const LS = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v } catch (e) { return d } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} },
    raw(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch (e) {} }
  };
  const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') n.textContent = v; else if (k === 'on') Object.entries(v).forEach(([e, f]) => n.addEventListener(e, f));
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(c => c != null && n.append(c));
    return n;
  };
  const T = t => window.TR && window.TR.t ? window.TR.t(t) : t;   // Portuguese when the EN | PT switch says so (alerts and confirms aren't on the page)
  const toast = t => typeof window.toast === 'function' ? window.toast(t) : alert(T(t));
  const fmtDay = iso => { try { return new Date(iso).toLocaleDateString(window.TR && window.TR.lang === 'pt' ? 'pt-BR' : undefined, { day: 'numeric', month: 'short' }) } catch (e) { return '' } };
  // Codes: ignore case, spaces and dashes; O means 0 and I/L mean 1 after the 3-letter role label. Shown as JDG-7K2M-Q9XR.
  const normCode = v => { v = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return v.length === 11 ? v.slice(0, 3) + v.slice(3).replace(/O/g, '0').replace(/[IL]/g, '1') : v };
  const fmtCode = c => c && c.length === 11 ? c.slice(0, 3) + '-' + c.slice(3, 7) + '-' + c.slice(7) : c;
  const ROLE = m => m === 'org' ? 'Host' : /^j-/.test(m) ? 'Judge' : /^c-/.test(m) ? 'Crew' : /^p-/.test(m) ? 'Contestant' : '';
  // One code can hold several roles (same in-game name in one event) plus extra powers: "Co-host · Judge + Camera".
  const KN = { j: 'Judge', p: 'Contestant', cam: 'Camera', que: 'Queue helper', ush: 'Usher', c: 'Crew' };
  const roleLabel = x => {
    const a = x && x.acc, ks = a && Array.isArray(a.kinds) ? a.kinds.filter(k => KN[k]) : [];
    if (!ks.length) return ROLE(x && x.m);
    return [a.powers && a.powers.includes('cohost') ? 'Co-host' : '', [...new Set(ks.map(k => KN[k]))].join(' + ')].filter(Boolean).join(' \u00b7 ');
  };
  const isCoKey = x => !!x && (x.m === 'org' || !!(x.acc && x.acc.powers && x.acc.powers.includes('cohost')));
  const homeOf = m => m === 'org' ? 'setup' : /^j-/.test(m) ? 'judge' : 'role';

  // ---------- keys on this device: [{k, m, ev, org, who, ev_name, at}], one active
  const keys = () => LS.get('wf-keys', []);
  const setKeys = l => LS.set('wf-keys', l.slice(0, 20));
  const activeK = () => LS.get('wf-active', '');
  function upsert(entry) { const l = keys().filter(x => x.k !== entry.k); const old = keys().find(x => x.k === entry.k) || {}; l.unshift({ ...old, ...entry, at: Date.now() }); setKeys(l) }
  function dropKey(k) { try { Object.keys(localStorage).filter(x => x.startsWith('wf-out|' + k + '|')).forEach(x => localStorage.removeItem(x)) } catch (e) {} setKeys(keys().filter(x => x.k !== k)); if (activeK() === k) LS.set('wf-active', '') }

  // Earlier versions kept an organizer secret per event link: those become organizer keys here.
  (() => {
    const old = LS.get('wf-owner', null);
    if (old) { Object.values(old).forEach(o => o && !keys().some(x => x.k === o) && upsert({ k: o, m: 'org', org: '' })); LS.raw('wf-owner', null); LS.raw('wf-recent', null) }
    if (/[?&]e=/.test(location.search) && !/[?&]view=/.test(location.search)) { try { history.replaceState(null, '', location.pathname + location.hash) } catch (e) {} }
  })();

  // An OBS Browser Source opens the overlay with a read-only key in the link (?view=...&ev=...): nothing is saved on that device.
  const QS = new URLSearchParams(location.search);
  // A viewers' link (?show=...) is the same idea for the audience screen; its key belongs to one event and the host can turn it off.
  const SHOW = /^[a-f0-9]{32}$/.test(QS.get('show') || '') ? QS.get('show') : '';
  const VIEW = SHOW || (/^[a-f0-9]{48}$/.test(QS.get('view') || '') ? QS.get('view') : '');
  if (SHOW) { POLL = 10000; try { if (location.hash !== '#board') history.replaceState(null, '', location.pathname + location.search + '#board') } catch (e) {} }
  if (VIEW) {
    LS.raw('fcw-role', ''); LS.raw('fcw-ev', QS.get('ev') || '');
    if (!/^#(overlay|overlay-clear|board)$/.test(location.hash)) { try { history.replaceState(null, '', location.pathname + location.search + '#overlay-clear') } catch (e) {} }
  }
  const me = VIEW ? null : keys().find(x => x.k === activeK()) || null;
  const KEY = VIEW || (me ? me.k : '');
  // Tell the app who this device is before it starts (it reads these once at load).
  if (me) {
    LS.raw('fcw-role', me.m || '');
    if (/^j-/.test(me.m)) LS.raw('fcw-judge', me.m.slice(2));
    if (me.ev) LS.raw('fcw-ev', me.ev);
  }

  // ---------- Supabase calls (plain fetch, no library)
  const MSG = {
    bad_key: 'That code doesn\u2019t work. Check it, or ask the host for a new one.',
    slow_down: 'Too many wrong tries from this connection. Wait 10 minutes and try again.',
    wrong_sign_in: 'The organization name or password is not right.',
    name_taken: 'That name is already taken. Pick another one.',
    bad_name: 'Use 3 to 40 characters for the organization name.',
    short_password: 'Use at least 8 characters for the password.',
    site_full: 'This site is full right now (200 organizations). Try again in a few days.',
    not_organizer: 'Only the host can do that.',
    no_access: 'Your role can\u2019t change that. Ask the host for the extra power if you need it.',
    locked: 'This category was locked before your score arrived, so it isn\u2019t counted. Ask the host to unlock it.',
    results_out: 'The final results are out, so notes can\u2019t change now.',
    wrong_recovery: 'The organization name or recovery code is not right.',
    own_category: 'You compete in this category, so you can\u2019t judge it.',
    read_only: 'This link can only show the event.',
    too_big: 'This change is too large to save.',
    event_full: 'This organization is full (30,000 records).',
    bad_collection: 'The app tried to save something unknown.',
    bad_id: 'The app tried to save something without a name.'
  };
  async function rpc(fn, args) {
    const h = { 'Content-Type': 'application/json', apikey: CFG.key };
    if (/^eyJ/.test(CFG.key)) h.Authorization = 'Bearer ' + CFG.key; // legacy anon keys are JWTs
    let r;
    try { r = await fetch(CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(args) }) }
    catch (e) { throw Object.assign(new Error('Could not reach the server. Check your connection and try again.'), { retry: true }) }
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null } catch (e) {}
    if (!r.ok) {
      const code = j && j.message || 'HTTP ' + r.status;
      const known = /Could not find the function/i.test(code) ? 'The database is on an older version. Run supabase-setup.sql again in Supabase.' : MSG[code];
      throw Object.assign(new Error(known || code), { code, retry: r.status >= 500 || r.status === 429 });
    }
    if (j && j.error) throw Object.assign(new Error(MSG[j.error] || j.error), { code: j.error, retry: j.error === 'slow_down' });
    return j;
  }

  // ---------- the store
  const cache = {};            // collection -> Map(id -> data)
  const revOf = {};            // "coll/id" -> last revision applied
  const pending = new Map();   // "coll/id" -> {coll,id,data,base} not yet confirmed by the server; also kept on the device (OUT)
  const srvd = {};             // "coll/id" -> {d,r}: the last copy the server had, for the records two people may change at once
  const JOIN = new Set(['events', 'people', 'categories', 'runs']);
  const inflight = new Map();  // "coll/id" -> promise of the running send
  const subs = {};             // collection -> Set({cb,err})
  let since = 0, again = false, lastPull = 0, loaded = false, polls = 0, timer = 0, gone = false, offline = false, expires = '', orgName = '', forceFull = false, lostTry = 0, acc = null, dbV = 1, hasRec = null, seeSig = '';
  let resolveDb;
  const dbReady = new Promise(r => { resolveDb = r });

  const coll = c => cache[c] || (cache[c] = new Map());
  const snap = c => { const docs = [...coll(c)].map(([id, d]) => ({ id, exists: true, data: () => clone(d) })); return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) } };
  const OUT = 'wf-out|' + KEY + '|';
  const isBeat = k => /^ready\/.*__hb__/.test(k);   // "this device is running the show" marks: only worth something right now
  function keep(k, op) { pending.set(k, op); if (!VIEW && !isBeat(k)) LS.set(OUT + k, op) }
  function done(k) { pending.delete(k); LS.raw(OUT + k, null); sync() }
  function sync() { try { dispatchEvent(new Event('wf-sync')) } catch (e) {} }
  if (KEY && !VIEW) try { Object.keys(localStorage).filter(x => x.startsWith(OUT)).forEach(x => { const op = LS.get(x, null); if (op && op.coll && op.id) pending.set(x.slice(OUT.length), op) }) } catch (e) {}
  // Someone else saved this record while a change of ours was on its way: put ours on top of theirs. The app knows how (wfMerge).
  function rejoin(k, theirs, r) {
    const op = pending.get(k), c = op.coll, m = coll(c);
    if (op.data == null) { op.base = { d: theirs, r }; return }
    if (theirs == null) { done(k); m.delete(op.id); emit(c); return }
    const j = typeof window.wfMerge === 'function' ? window.wfMerge(c, op.base && op.base.d || {}, op.data, theirs) : { doc: op.data };
    if (JSON.stringify(j.doc) === JSON.stringify(theirs)) done(k); else keep(k, { ...op, data: j.doc, base: { d: theirs, r } });
    m.set(op.id, clone(j.doc)); emit(c);
    if (j.msg) toast(j.msg);
  }

  function emit(c) { (subs[c] || []).forEach(s => { try { s.cb(snap(c)) } catch (e) { console.error(e) } }) }

  function apply(c, id, d, r) {
    const k = c + '/' + id;
    if ((revOf[k] || 0) > r) return false;
    if (JOIN.has(c)) srvd[k] = { d, r };
    if (pending.has(k)) { const b = pending.get(k).base; if (b && r > b.r) rejoin(k, clone(d), r); return false }
    revOf[k] = r;
    const m = coll(c);
    if (d == null) return m.delete(id);
    if (m.has(id) && JSON.stringify(m.get(id)) === JSON.stringify(d)) return false;
    m.set(id, d); return true;
  }

  // Name this key in the list on this device (organization, role, person, event).
  function describe(meRes) {
    const m = meRes.m, ev = meRes.ev;
    let who = meRes.acc && meRes.acc.ign ? String(meRes.acc.ign).trim() : '';
    if (who) {} else if (/^[jp]-/.test(m)) who = coll('people').get(m.slice(2))?.ign || '';
    else if (/^c-/.test(m)) { for (const r of coll('runs').values()) { const c = (r.crew || []).find(x => 'c-' + x.id === m); if (c) { who = c.ign || ''; break } } }
    upsert({ k: KEY, m, ev, org: orgName, who, acc: meRes.acc || null, evName: ev ? coll('events').get(ev)?.name || '' : '' });
    LS.set('wf-active', KEY);
  }

  async function pull(full) {
    const res = await rpc('wf_pull', { p_key: KEY, p_since: full ? 0 : since });
    if (res.sums) res.docs = res.docs.concat(res.sums.map(x => ({ ...x, c: 'sums' })));
    dbV = res.v || 1; hasRec = res.rec == null ? null : res.rec;
    // The host gave this code another role: say so, then reopen the app in the new role.
    if (!VIEW && me && me.m && res.me && res.me.m && res.me.m !== me.m) { changed_(me.m, res.me); return }
    const changed = new Set();
    if (full) {
      const there = new Set(res.docs.map(x => x.c + '/' + x.i));
      for (const c in cache) for (const id of [...cache[c].keys()]) {
        const k = c + '/' + id;
        if (!there.has(k) && !pending.has(k)) { cache[c].delete(id); delete srvd[k]; changed.add(c) }
      }
    }
    res.docs.forEach(x => { if (apply(x.c, x.i, x.d, x.r)) changed.add(x.c) });
    since = Math.max(since, res.rev || 0); expires = res.expires; orgName = res.org || ''; document.documentElement.dataset.wfOrg = orgName; lostTry = 0;
    const accNow = JSON.stringify(res.me && res.me.acc || null), accWas = JSON.stringify(acc);
    if (res.me) acc = res.me.acc || null;
    if (loaded && accNow !== accWas) forceFull = true;  // new roles or powers can show more (codes for a co-host): fetch everything again
    if (!VIEW && (!loaded || accNow !== accWas || changed.has('people') || changed.has('events') || changed.has('runs'))) describe(res.me || {});
    // What this role may see changed (a category locked, results out, scores hidden): fetch everything again right away
    const sig = JSON.stringify([[...coll('runs')].map(([i, x]) => [i, x.locks || 0, !!x.final, !!x.hide, !!(x.reveal && x.reveal.on)]), [...coll('events')].map(([i, x]) => [i, !!x.openScores, x.cats || 0])]);
    if (loaded && sig !== seeSig && !isCoKey({ m: res.me.m, acc })) { forceFull = true; again = true }
    seeSig = sig;
    if (!loaded) {
      loaded = true;
      for (const op of pending.values()) { const m = coll(op.coll); op.data == null ? m.delete(op.id) : m.set(op.id, clone(op.data)) }   // changes this device never got to send
      resolveDb(db); if (!VIEW) { addObs(); addChk() }
      if (dbV < 2 && isCoKey({ m: res.me && res.me.m, acc })) setTimeout(() => toast('The database is on an older version. Run supabase-setup.sql again in Supabase.'), 2500);
    } else changed.forEach(emit);
    mine.update();
    setTimeout(() => obsShow(), 50);
  }

  function setOffline(on) {
    if (offline === on) return; offline = on; sync();
    const s = document.getElementById('status');
    if (s) s.textContent = on ? 'Offline: your changes stay on this screen and are sent when the connection is back' : 'Saved automatically';
  }

  async function send(k) {
    let n = 0;
    while (pending.has(k)) {
      const op = pending.get(k), base = op.base && dbV > 1 ? { p_base: op.base.r } : {};
      const res = await rpc('wf_put', { p_key: KEY, p_coll: op.coll, p_id: op.id, p_data: op.data, ...base });
      if (res.conflict) {
        if (++n > 8) throw Object.assign(new Error('Too many people are changing this at once. Try again.'), { code: 'busy' });
        if (pending.has(k)) rejoin(k, res.d, res.rev);
        continue;
      }
      if (JOIN.has(op.coll) && res.rev > ((srvd[k] || {}).r || 0)) srvd[k] = { d: clone(op.data), r: res.rev };
      const nx = pending.get(k);
      if (nx === op) { done(k); revOf[k] = Math.max(revOf[k] || 0, res.rev) }
      else if (nx && nx.base && res.rev > nx.base.r) keep(k, { ...nx, base: { d: clone(op.data), r: res.rev } });
    }
  }
  function start(k) {
    if (inflight.has(k)) return inflight.get(k);
    const p = send(k).then(() => setOffline(false), e => {
      if (e.code === 'bad_key') { lost(); return }
      if (e.retry) { if (isBeat(k)) pending.delete(k); setOffline(true); return } // stays pending, retried on the next poll
      done(k); forceFull = true;      // refused: the next poll fetches everything and puts the server copy back
      toast(e.message); throw e;
    }).finally(() => inflight.delete(k));
    inflight.set(k, p); return p;
  }
  function write(c, id, data) {
    if (gone) return Promise.reject(new Error(MSG.bad_key));
    const k = c + '/' + id, m = coll(c);
    if (data == null) m.delete(id); else m.set(id, clone(data));
    emit(c);
    if (VIEW) return Promise.resolve();  // the overlay link is read-only
    const was = pending.get(k), base = JOIN.has(c) ? (was && was.base) || clone(srvd[k]) || { d: null, r: 0 } : null;
    keep(k, { coll: c, id, data: data == null ? null : clone(data), ...(base ? { base } : {}) });
    return inflight.has(k) ? Promise.resolve() : start(k);
  }

  async function loop() {
    clearTimeout(timer);
    if (gone) return;
    if (loaded) for (const k of pending.keys()) if (!inflight.has(k)) start(k);   // the first read comes first, so old changes land on the newest copy
    try { polls++; const f = forceFull || polls % FULL_EVERY === 1; forceFull = false; again = false; await pull(f); lastPull = Date.now(); dispatchEvent(new Event('wf-pull')); if (!pending.size) setOffline(false) }
    catch (e) {
      if (e.code === 'bad_key') { lost(); return }
      if (!loaded && !e.retry) { gate('error', e.message); return }
      setOffline(true);
    }
    timer = setTimeout(loop, again || (loaded && pending.size && polls === 1) ? 150 : document.hidden ? POLL_HIDDEN : POLL);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && KEY && !gone) loop() });
  addEventListener('online', () => { if (KEY && !gone) loop() });
  addEventListener('beforeunload', e => { if (pending.size) { e.preventDefault(); e.returnValue = '' } });

  const db = {
    collection: c => ({
      onSnapshot(cb, err) {
        const s = { cb, err }; (subs[c] || (subs[c] = new Set())).add(s);
        if (loaded) setTimeout(() => subs[c].has(s) && cb(snap(c)));
        return () => subs[c].delete(s);
      },
      doc: id => db.doc(c + '/' + id)
    }),
    doc: path => {
      const i = path.indexOf('/'), c = path.slice(0, i), id = path.slice(i + 1);
      return {
        set: d => write(c, id, d),
        delete: () => write(c, id, null),
        get: async () => { const d = coll(c).get(id); return { id, exists: !!d, data: () => clone(d) } }
      };
    }
  };

  const downloads = {
    async save({ filename, data, mimeType }) {
      const type = mimeType || (/\.csv$/i.test(filename) ? 'text/csv' : /\.json$/i.test(filename) ? 'application/json' : 'text/plain');
      const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: type + ';charset=utf-8' }));
      const a = el('a', { href: url, download: filename || 'download.txt' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
  };

  // Extra things only the hosted app has.
  window.WF = {
    show: !!SHOW, view: !!VIEW,
    get v() { return dbV }, get offline() { return offline }, get lastPull() { return lastPull }, get expires() { return expires }, get hasRec() { return hasRec },
    waiting: path => offline && pending.has(path),                                             // saved here, not sent yet
    link: async (ev, on) => { const r = await rpc('wf_link', { p_key: KEY, p_ev: ev, p_on: on }); return { on: r.on, url: r.key ? location.origin + location.pathname + '?show=' + r.key : '' } }
  };

  // The app asks for these exactly like it does inside Claude.
  window.claude = {
    hosted: true,
    use(cap) {
      if (cap === 'db') return configured && KEY ? dbReady : new Promise(() => {});
      if (cap === 'downloads') return Promise.resolve(downloads);
      return Promise.reject(Object.assign(new Error('Not available on this site'), { code: 'unavailable' }));
    }
  };

  // ---------- switching keys: always a fresh page, so nothing from the last organization stays on screen
  function useKey(k, m) { LS.set('wf-active', k); setHash('#' + homeOf(m)); location.reload() }

  // ---------- the start page has its own address, #welcome (GitHub Pages serves one file, so a hash stands in for /welcome).
  // Opening it from the app adds a history entry, so the browser's Back (and "Back to the app") return to the same page.
  // That entry is marked in history.state, which survives the reload of the EN | PT switch.
  const WELCOME = '#welcome';
  const setHash = (h, push) => { try { history[push ? 'pushState' : 'replaceState'](push ? { wfFromApp: 1 } : null, '', location.pathname + location.search + h) } catch (e) {} };
  const startOpen = () => document.getElementById('wfGate')?.dataset.kind === 'start';
  function openStart(push) {
    if (location.hash !== WELCOME) setHash(WELCOME, push && !!KEY && !gone);
    if (!startOpen()) gate('start');
  }
  function backToApp() {
    if (history.state && history.state.wfFromApp) { history.back(); return }  // the hashchange below closes the start page
    document.getElementById('wfGate')?.remove();
    location.replace('#' + homeOf(me && me.m));                                // opened straight on #welcome: go to this role's first page
  }
  addEventListener('hashchange', () => {
    if (VIEW) return;
    if (location.hash === WELCOME) { if (!startOpen()) gate('start'); return }
    if (!KEY || gone) { if (document.getElementById('wfGate')) setTimeout(() => setHash(WELCOME)); return }  // no way into the app yet: stay on the start page (after the app's own hash handling)
    if (startOpen()) document.getElementById('wfGate').remove();
  });
  // EN | PT reloads the page to swap every word: remember where the person was scrolled to and put them back there.
  if (window.TR && window.TR.set) {
    const set = window.TR.set;
    window.TR.set = l => {
      const gEl = document.getElementById('wfGate');
      try { sessionStorage.setItem('wf-y', JSON.stringify({ h: location.hash, y: gEl ? gEl.scrollTop : scrollY, g: !!gEl })) } catch (e) {}
      set(l);
    };
    let y = null; try { y = JSON.parse(sessionStorage.getItem('wf-y')); sessionStorage.removeItem('wf-y') } catch (e) {}
    if (y && y.h === location.hash && y.y > 0) {
      let n = 0;
      const tryY = () => {                                                     // the app draws after its data arrives: wait until the page is tall enough
        const box = y.g ? document.getElementById('wfGate') : document.scrollingElement;
        if (box && box.scrollHeight - box.clientHeight >= y.y - 4) { box.scrollTop = y.y; return }
        if (++n < 40) setTimeout(tryY, 100); else if (box) box.scrollTop = y.y;
      };
      addEventListener('load', () => setTimeout(tryY, 50));
    }
  }
  async function joinCode(raw) {
    const k = normCode(raw);
    if (k.length !== 11) throw new Error('Codes look like JDG-7K2M-Q9XR: 3 letters and 8 more characters.');
    const r = await rpc('wf_who', { p_key: k });
    upsert({ k, m: r.m, ev: r.ev, org: r.org || '' });
    useKey(k, r.m);
  }
  function lost() {
    if (gone) return;
    if (!VIEW && lostTry < 1) { lostTry++; clearTimeout(timer); timer = setTimeout(loop, 4000); return }  // a code moving to another of the person's roles can be missing for a moment
    gone = true; clearTimeout(timer);
    if (VIEW) { addCss(); document.body.append(el('div', { id: 'wfGate' }, el('div', { class: 'in' }, el('h1', { text: SHOW ? 'This link is off' : 'This overlay link no longer works' }), el('p', { text: SHOW ? 'The host turned off the viewers\u2019 link of this event.' : 'Copy the new link from Stream setup in Tenno Runway.' })))); return }
    const was = keys().find(x => x.k === KEY) || me;
    dropKey(KEY); gate('lost', was);
  }
  function changed_(from, to) {
    gone = true; clearTimeout(timer);
    upsert({ k: KEY, m: to.m, ev: to.ev || me.ev, acc: to.acc || null });
    gate('changed', { from, to: to.m, label: roleLabel({ m: to.m, acc: to.acc }) });
  }

  // ---------- screens (styled with the app's own tokens, see DESIGN.md)
  const ICON = {
    x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    eye: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>'
  };
  const css = `
#wfGate{position:fixed;inset:0;z-index:50;background:var(--bg);overflow:auto;display:grid;place-items:start center;padding:var(--sp6) var(--sp4)}
#wfGate .in{width:min(520px,100%);display:grid;gap:var(--sp4)}
#wfGate h1{font:700 36px/1.1 Rajdhani,sans-serif;margin:0;color:var(--ink)}
#wfGate h2{font:700 20px/1.2 Rajdhani,sans-serif;margin:0;color:var(--ink)}
#wfGate p{margin:0;color:var(--dim);font-size:15px}
#wfGate .box{background:var(--panel);border:1px solid var(--line);border-radius:var(--r3);padding:var(--sp4);display:grid;gap:var(--sp3)}
#wfGate label{font-size:13px;color:var(--dim);font-weight:600;display:grid;gap:var(--sp1)}
#wfGate .row{display:flex;gap:var(--sp2)}
#wfGate input{flex:1;min-width:0;height:var(--h);width:100%;box-sizing:border-box}
#wfGate #wfCode{text-transform:uppercase;letter-spacing:.08em}
#wfGate button{height:var(--h);padding:0 var(--sp4);white-space:nowrap}
#wfGate button.wfPri{background:var(--pri);color:var(--onpri);border-color:var(--pri);font-weight:600}
#wfGate .pw{position:relative;display:flex}
#wfGate .pw input{padding-right:var(--h)}
#wfGate .pw button{position:absolute;right:0;top:0;width:var(--h);padding:0;display:inline-flex;align-items:center;justify-content:center;background:transparent;border-color:transparent;color:var(--dim)}
#wfGate .pw button[aria-pressed=true]{color:var(--cyan)}
#wfGate .hint{font-size:13px}
#wfGate .err{color:var(--bad);font-size:13px}
#wfGate .err:empty{display:none}
#wfGate .wfFields{display:grid;gap:var(--sp3)}
#wfGate button.info{height:var(--hs);width:var(--hs);padding:0}
#wfGate .wfFields[hidden]{display:none}
#wfGate label.wfPwL{display:flex;align-items:center;gap:var(--sp1)}
#wfGate .wfSeg button{height:var(--h);line-height:var(--h);font-size:15px}
#wfGate .back{justify-self:start;height:var(--hs);padding:0 var(--sp3)}
#wfGate .wfTop{display:flex;justify-content:space-between;align-items:center;gap:var(--sp2)}
#wfGate .lsw button{height:var(--hs);padding:0 var(--sp2)}
.wfSeg{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--line2);border-radius:var(--r1);overflow:hidden}
.wfSeg button{all:unset;box-sizing:border-box;text-align:center;height:var(--hs);line-height:var(--hs);font-size:13px;color:var(--ink2);cursor:pointer;border-left:1px solid var(--line2)}
.wfSeg button:first-child{border-left:0}
.wfSeg button:focus-visible{outline:2px solid var(--cyan);outline-offset:-2px}
.wfSeg button[aria-pressed=true]{background:var(--cyan);color:var(--oncyan);font-weight:600}
.wfKeys{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp2)}
.wfKeys li{display:flex;gap:var(--sp2);align-items:stretch}
.wfKeys .go{all:unset;box-sizing:border-box;flex:1;min-width:0;display:grid;gap:2px;padding:var(--sp2) var(--sp3);border:1px solid var(--line);border-radius:var(--r1);cursor:pointer;color:var(--ink)}
.wfKeys .go:hover,.wfKeys .go:focus-visible{border-color:var(--cyan)}
.wfKeys .go[aria-current=true]{border-color:var(--cyan);background:color-mix(in srgb,var(--cyan) 12%,transparent);cursor:default}
.wfKeys .go b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wfKeys .go small{font-size:13px;color:var(--dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wfKeys .rm{width:var(--h);min-width:var(--h);padding:0;display:inline-flex;align-items:center;justify-content:center;color:var(--dim);background:transparent}
#wfGate .wfKeys .rm{width:auto;height:auto;padding:0}
#wfGate .wfKeys .go{height:auto;padding:var(--sp2) var(--sp3)}
#wfMine{display:grid;gap:var(--sp3);margin-bottom:var(--sp4);max-width:520px}
#wfMine .lbl{font-size:13px;color:var(--dim);font-weight:600}
.wfKeys .rm.del:hover,.wfKeys .rm.del:focus-visible{color:var(--bad);border-color:var(--bad)}
body.hosted header .brand[data-wf]{cursor:pointer;border-radius:var(--r1)}
body.hosted header .brand[data-wf]:hover{color:var(--cyan)}
body.hosted header .brand[data-wf]:focus-visible{outline:2px solid var(--cyan);outline-offset:4px}
#wfGate button.wfLink,#wfMine button.wfLink{all:unset;box-sizing:border-box;cursor:pointer;color:var(--cyan);font-size:13px;min-height:var(--h);display:inline-flex;align-items:center;justify-self:start}
#wfGate button.wfLink:focus-visible{outline:2px solid var(--cyan);outline-offset:2px;border-radius:var(--r1)}
.wfRec{font:600 20px/1.4 ui-monospace,Consolas,monospace;letter-spacing:.06em;padding:var(--sp3);border:1px solid var(--line2);border-radius:var(--r1);overflow-wrap:anywhere;user-select:all}
.wfPwC{display:grid;gap:var(--sp3);max-width:520px}
.wfPwC .row{display:flex;gap:var(--sp2);flex-wrap:wrap}
.wfPwC .pw{position:relative;display:flex}.wfPwC .pw input{flex:1;min-width:0;height:var(--h);padding-right:var(--h)}
.wfPwC .pw button{position:absolute;right:0;top:0;width:var(--h);height:var(--h);padding:0;display:inline-flex;align-items:center;justify-content:center;background:transparent;border-color:transparent;color:var(--dim)}
.wfPwC .err{margin:0;color:var(--bad);font-size:13px}.wfPwC .err:empty{display:none}.wfPwC p{margin:0}
#wfAddL{display:block;font-size:13px;color:var(--dim);font-weight:600;margin-bottom:var(--sp1)}
#wfObs,#wfChk{display:grid;gap:var(--sp1);margin:var(--sp2) 0 var(--sp3);max-width:720px}
#wfObs .wfObsL{font-size:13px;color:var(--dim);font-weight:600}
#wfObs .wfObsR{display:flex;gap:var(--sp2);flex-wrap:wrap}
#wfObs input{flex:1 1 280px;min-width:0;height:var(--h);font-size:13px}
#wfObs button{height:var(--h)}
body.hosted #codeF[hidden]{display:flex!important}
body.hosted #roleOut,body.hosted #roleAlt,body.hosted #roleWho,body.hosted [data-roleout]{display:none!important}
`;
  const addCss = () => { if (!document.getElementById('wfCss')) document.head.append(el('style', { id: 'wfCss', text: css })) };

  const keyLine = x => {
    const role = roleLabel(x), name = x.m === 'org' ? '' : x.who;
    return [x.org || 'Organization', [role, name, x.evName].filter(Boolean).join(' \u00b7 ')];
  };
  // Delete an organization for everyone (the X on a host row). Same confirmation as before.
  function endOrg(x, redraw) {
    const name = x.org || 'the organization';
    const here = !gone && KEY && (x.k === KEY || (x.org && x.org === orgName));
    const onGate = !!document.getElementById('wfGate');
    const doIt = async () => {
      try {
        await rpc('wf_end_room', { p_key: x.k });
        keys().filter(y => y.k === x.k || (x.org && y.org === x.org)).forEach(y => dropKey(y.k));
        if (here) { gone = true; clearTimeout(timer); gate('closed') } else { redraw(); onGate ? null : toast(name + ' was deleted') }
      } catch (e) { onGate ? alert(T(e.message)) : toast(e.message) }
    };
    const msg = 'This deletes ' + name + ' with all its events, people, codes and scores, for everyone, for good. Download the CSV on Results first if you want a record.';
    typeof window.ask === 'function' && !onGate ? window.ask('Delete this organization?', msg, '', doIt, false) : (confirm(T('Delete this organization?') + ' ' + T(msg)) && doIt());
  }

  function keyList(onPick) {
    const list = keys();
    if (!list.length) return null;
    const ul = el('ul', { class: 'wfKeys' });
    const draw = () => {
      ul.replaceChildren(...keys().map(x => {
        const [a, b] = keyLine(x), cur = KEY && x.k === KEY && !gone;
        const go = el('button', { type: 'button', class: 'go', 'aria-current': cur ? 'true' : false, title: cur ? 'You are using this one' : 'Switch to this', on: { click: () => { if (!cur) onPick(x) } } },
          el('b', { text: a }), el('small', { text: b }));
        const host = x.m === 'org';
        const rm = el('button', { type: 'button', class: host ? 'rm del' : 'rm', title: host ? 'Delete this organization' : 'Remove from this device',
          'aria-label': host ? 'Delete ' + a : 'Remove ' + a + ' from this device', on: { click: () => {
          if (host) return endOrg(x, () => { draw(); if (!keys().length) ul.closest('.box,#wfMine')?.remove() });
          const msg = x.m === 'org' ? 'You will need the organization name and password to get back in.' : 'You will need the code again to get back in.';
          const doIt = () => { dropKey(x.k); if (cur) location.reload(); else { draw(); if (!keys().length) ul.closest('.box,#wfMine')?.remove() } };
          typeof window.ask === 'function' && !document.getElementById('wfGate') ? window.ask('Remove from this device?', msg, '', doIt, false) : (confirm(T('Remove from this device?') + ' ' + T(msg)) && doIt());
        } } });
        rm.innerHTML = ICON.x;
        return el('li', {}, go, rm);
      }));
    };
    draw();
    return ul;
  }

  function pwField(id, auto) {
    const inp = el('input', { type: 'password', id, autocomplete: auto, minlength: 8, required: true });
    const eye = el('button', { type: 'button', title: 'Show password', 'aria-label': 'Show password', 'aria-pressed': 'false', on: { click: () => {
      const on = inp.type === 'password'; inp.type = on ? 'text' : 'password'; eye.setAttribute('aria-pressed', on); inp.focus();
    } } });
    eye.innerHTML = ICON.eye;
    return el('span', { class: 'pw' }, inp, eye);
  }

  // The recovery code is shown once: copy it, download it, then go on.
  const fmtRec = c => 'REC-' + String(c).match(/.{4}/g).join('-');
  function recBox(code, org, go, h) {
    const t = fmtRec(code), H = h || 'h2';
    return el('div', { class: 'box' }, el(H, { text: 'Your recovery code' }),
      el('p', { class: 'hint', text: 'If you forget the password, this code lets you set a new one. It is shown only now and works once. Keep it private.' }),
      el('div', { class: 'wfRec', 'data-notr': true, text: t }),
      el('div', { class: 'row' },
        el('button', { type: 'button', text: 'Copy', on: { click: async e => { try { await navigator.clipboard.writeText(t); e.target.textContent = 'Copied' } catch (x) { e.target.textContent = 'Select it and copy' } } } }),
        el('button', { type: 'button', text: 'Download', on: { click: () => downloads.save({ filename: 'tenno-runway-recovery-code.txt', data: 'Tenno Runway\n' + org + '\n' + t + '\n' }) } }),
        go ? el('button', { type: 'button', class: 'wfPri', text: 'I saved it, continue', on: { click: go } }) : null));
  }
  // A signed-in host: new password and recovery code (bottom of My role).
  function pwCard() {
    const box = el('div', { class: 'wfPwC' });
    const closed = () => box.replaceChildren(
      ...(hasRec === false ? [el('p', { class: 'muted', text: 'This organization has no recovery code yet. Make one, so a forgotten password never locks you out.' })] : []),
      el('div', { class: 'row' }, el('button', { type: 'button', text: 'Change password', on: { click: () => open(true) } }), el('button', { type: 'button', text: 'Make a recovery code', on: { click: () => hasRec ? ask1() : open(false) } })));
    const ask1 = () => window.ask ? window.ask('Make a new recovery code?', 'The old one stops working.', '', () => save(null, false), false) : save(null, false);
    const err = el('p', { class: 'err', role: 'alert' });
    const save = async (pw, out) => {
      try {
        const r = await rpc('wf_set_password', { p_key: KEY, p_password: pw, p_out: out }); hasRec = true;
        const go = () => { if (r.key !== KEY) useKey(r.key, 'org'); else closed() };
        if (r.key !== KEY) { const old = KEY; upsert({ k: r.key, m: 'org', org: orgName, ev: '' }); setKeys(keys().filter(x => x.k !== old)); LS.set('wf-active', r.key); gone = true; clearTimeout(timer) }
        toast(pw ? 'Password changed' : 'Recovery code ready');
        box.replaceChildren(recBox(r.rec, orgName, go, 'h3'));
      } catch (e) { err.textContent = e.message; if (!err.isConnected) toast(e.message) }
    };
    const open = pwToo => {
      if (!pwToo) return save(null, false);
      const pw = pwField('wfPw2', 'new-password'), inp = pw.querySelector('input'), out = el('input', { type: 'checkbox', role: 'switch' }); err.textContent = '';
      box.replaceChildren(el('form', { class: 'wfPwC', on: { submit: e => { e.preventDefault(); save(inp.value, out.checked) } } },
        el('label', { for: 'wfPw2', text: 'New password' }), pw, el('label', { class: 'ck' }, out, el('span', { text: 'Sign out my other devices' })), err,
        el('div', { class: 'row' }, el('button', { type: 'submit', class: 'pri', text: 'Save' }), el('button', { type: 'button', text: 'Cancel', on: { click: closed } }))));
      inp.focus();
    };
    closed(); return box;
  }

  function joinBox() {
    const inp = el('input', { id: 'wfCode', 'aria-label': 'Access code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'JDG-7K2M-Q9XR', required: true });
    const err = el('p', { class: 'err', role: 'alert' });
    const go = el('button', { type: 'submit', class: 'wfPri', text: 'Join' });
    return el('form', { class: 'box', on: { submit: async e => {
      e.preventDefault(); err.textContent = ''; go.disabled = true;
      try { await joinCode(inp.value) } catch (x) { err.textContent = x.message; go.disabled = false }
    } } },
      el('h2', { text: 'Join with your code' }),
      el('p', { class: 'hint', text: 'Judges, crew and contestants: the host sends you a code on Discord.' }),
      el('div', { class: 'row' }, inp, go), err);
  }

  // W1: two buttons first; the name and password open under the one you press. W2: one-line password help, the full warning in an (i).
  const INFO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
  function orgBox() {
    let mode = null;
    const name = el('input', { id: 'wfOrg', autocomplete: 'organization', maxlength: 40, required: true, placeholder: 'Your clan or community' });
    const pw = pwField('wfPw', 'new-password');
    const hint = el('p', { class: 'hint' });
    const err = el('p', { class: 'err', role: 'alert' });
    const go = el('button', { type: 'submit', class: 'wfPri' });
    const seg = el('div', { class: 'wfSeg', role: 'group', 'aria-label': 'Hosts' });
    const opts = [['new', 'Start an organization'], ['in', 'Sign in']].map(([v, t]) => el('button', { type: 'button', 'aria-pressed': 'false', text: t, on: { click: () => set(v) } }));
    seg.append(...opts);
    const tip = el('button', { type: 'button', class: 'info', 'aria-label': 'About the password', 'aria-expanded': 'false', 'data-tip': 'You become its host. Use at least 8 characters, and keep the password safe: anyone who has it is a host. You also get a recovery code, in case you forget it.' });
    tip.innerHTML = INFO;
    const rec = el('input', { id: 'wfRecIn', autocomplete: 'off', spellcheck: 'false', placeholder: 'REC-7K2M-Q9XR-4T8W-B3NA', hidden: true }), recL = el('label', { for: 'wfRecIn', text: 'Recovery code', hidden: true });
    const pwT = el('span', { text: 'Password' }), forgot = el('button', { type: 'button', class: 'wfLink', text: 'Forgot the password?', hidden: true, on: { click: () => set('rec') } });
    const fields = el('div', { class: 'wfFields', hidden: true },
      el('label', { for: 'wfOrg', text: 'Organization name' }), name,
      recL, rec, el('label', { class: 'wfPwL', for: 'wfPw' }, pwT, tip), pw, hint,
      el('div', { class: 'row' }, go), forgot, err);
    function set(v) {
      mode = v; err.textContent = ''; fields.hidden = false;
      opts.forEach((b, i) => b.setAttribute('aria-pressed', (i === 0) === (v === 'new')));
      go.textContent = v === 'new' ? 'Create' : v === 'rec' ? 'Set the new password' : 'Sign in';
      rec.hidden = recL.hidden = v !== 'rec'; rec.required = v === 'rec'; forgot.hidden = v !== 'in'; pwT.textContent = v === 'rec' ? 'New password' : 'Password';
      pw.querySelector('input').setAttribute('autocomplete', v === 'in' ? 'current-password' : 'new-password');
      tip.hidden = v !== 'new';
      hint.textContent = v === 'new'
        ? 'At least 8 characters.'
        : v === 'rec' ? 'At least 8 characters. The recovery code is the one you saved when you started the organization or changed the password.'
        : 'Use the organization name and password you chose when you started it.';
      (v === 'rec' && name.value ? rec : name).focus();
    }
    return el('form', { class: 'box', on: { submit: async e => {
      e.preventDefault(); if (!mode) return; err.textContent = ''; go.disabled = true;
      try {
        const r = await rpc(mode === 'new' ? 'wf_new_org' : mode === 'rec' ? 'wf_recover' : 'wf_sign_in', { p_name: name.value, p_password: pw.querySelector('input').value, ...(mode === 'rec' ? { p_code: rec.value } : {}) });
        upsert({ k: r.key, m: 'org', org: r.org, ev: '' });
        if (!r.rec) return useKey(r.key, 'org');
        const box = recBox(r.rec, r.org, () => useKey(r.key, 'org')); e.target.closest('.in')?.querySelectorAll('.box').forEach(b => { if (b !== e.target) b.remove() }); e.target.replaceWith(box); box.querySelector('button')?.focus();
      } catch (x) { err.textContent = x.message; go.disabled = false }
    } } },
      el('h2', { text: 'Hosts' }), seg, fields);
  }

  function gate(kind, detail) {
    addCss();
    document.getElementById('wfGate')?.remove();
    const w = kind === 'lost' && detail || {}, org = w.org || 'the organization';
    const role = roleLabel(w), whoEv = [w.who, w.evName && 'in ' + w.evName].filter(Boolean).join(' ');
    const head = {
      start: ['Tenno Runway', 'Run Warframe fashion contests: events, categories, judges and the presentation queue. No accounts needed.'],
      lost: w.m === 'org'
        ? ['Organization deleted', 'A host deleted ' + org + ', or it was removed after ' + TTL_DAYS + ' days without changes. Start a new one below.']
        : w.m ? ['Your role was removed', 'The host of ' + org + ' removed your ' + role.toLowerCase() + ' role' + (whoEv ? ' (' + whoEv + ')' : '') + ', or made you a new code. This code no longer works. If that\u2019s a mistake, ask the host for a new code.']
        : ['That access no longer works', 'The host removed this code, or the organization was deleted after ' + TTL_DAYS + ' days without changes. Ask the host for a new code.'],
      changed: ['Your access changed', 'The host changed your roles' + (detail && detail.label ? '. You are now: ' + detail.label : '') + '. Continue to open the app with them.'],
      closed: ['Organization deleted', 'Everything in it was deleted. Thanks for running the show!'],
      error: ['Can\u2019t open this', detail || 'Something went wrong.'],
      setup: ['Almost ready', 'This copy of the app isn\u2019t connected to a database yet.']
    }[kind];
    let body;
    if (kind === 'start' || kind === 'lost' || kind === 'closed') { if (location.hash !== WELCOME) setHash(WELCOME) }
    if (kind === 'changed') body = [el('div', { class: 'row' }, el('button', { type: 'button', class: 'wfPri', text: 'Continue', on: { click: () => useKey(KEY, detail.to) } }))];
    else if (kind === 'setup') body = [el('div', { class: 'box' }, el('p', { text: 'Open config.js and paste your Supabase project URL and publishable key, then reload.' }), el('code', { text: "window.TENNO_RUNWAY_CONFIG = { url: 'https://\u2026.supabase.co', key: 'sb_publishable_\u2026' };" }))];
    else {
      const list = keyList(x => useKey(x.k, x.m));
      body = [list && el('div', { class: 'box' }, el('h2', { text: 'On this device' }), list), joinBox(), orgBox()];
    }
    const back = KEY && !gone && kind === 'start' ? el('button', { type: 'button', class: 'back', text: 'Back to the app', on: { click: backToApp } }) : null;
    const lsw = window.TR && window.TR.sw ? window.TR.sw() : null;
    const g = el('div', { id: 'wfGate', role: 'dialog', 'aria-modal': 'true', 'aria-label': head[0] },
      el('div', { class: 'in' }, (back || lsw) ? el('div', { class: 'wfTop' }, back || el('span'), lsw) : null, el('h1', { text: head[0] }), el('p', { text: head[1] }), body));
    g.dataset.kind = kind;
    if (back) g.addEventListener('keydown', e => { if (e.key === 'Escape') backToApp() });
    document.body.append(g);
    if (!keys().length) g.querySelector('#wfCode')?.focus(); else (back || g.querySelector('.go,button'))?.focus();
  }

  // ---------- inside the app: the keys on this device sit at the bottom of My role
  const mine = { update() {} };
  function addMine() {
    const sec = document.querySelector('[data-view="role"] section'), form = document.getElementById('codeF');
    if (!sec || !form || document.getElementById('wfMine')) return;
    addCss();
    const box = el('div', { id: 'wfMine' }); let pwc = null, pwHas = null;
    const draw = () => {
      const list = keyList(x => useKey(x.k, x.m)), host = me && me.m === 'org' && loaded && dbV > 1;
      if (host && (!pwc || (pwHas !== hasRec && !pwc.querySelector('form,.box')))) { pwc = pwCard(); pwHas = hasRec }
      box.replaceChildren(el('span', { class: 'lbl', text: 'On this device' }), list || el('span', {}), ...(host ? [el('span', { class: 'lbl', text: 'Password' }), pwc] : []));
    };
    // M3 (Dec 21): "On this device" and "Got another code?" sit at the bottom of My role
    form.before(box, el('label', { id: 'wfAddL', for: 'codeIn', text: 'Got another code? Add it here' }));
    // The app's code box asks the server instead of looking codes up on this screen.
    document.addEventListener('submit', async e => {
      if (e.target.id !== 'codeF') return;
      e.preventDefault(); e.stopImmediatePropagation();
      const inp = document.getElementById('codeIn');
      try { await joinCode(inp.value) } catch (x) { toast(x.message) }
    }, true);
    let last = '';
    mine.update = () => { const j = JSON.stringify([keys(), hasRec, loaded, dbV]); if (j === last || document.activeElement?.closest?.('#wfMine')) return; last = j; draw() };
    mine.update();
  }

  // ---------- Stream setup: the OBS Browser Source link (hosts and co-hosts; the page has an empty #wfObs slot)
  let obsShow = () => {};
  function addObs() {
    const slot = document.getElementById('wfObs');
    if (!slot || slot.dataset.wf) return; slot.dataset.wf = '1';
    if (!me || !isCoKey({ m: me.m, acc })) { slot.append(el('p', { class: 'muted', text: 'Ask the host for the overlay link.' })); return }
    let vk = '';
    const inp = el('input', { readonly: true, 'aria-label': 'Overlay link for OBS', on: { focus: e => e.target.select() } });
    const link = () => { const ev = document.getElementById('evpick')?.value || '', f = document.getElementById('ovForS')?.value || ''; return location.origin + location.pathname + '?view=' + vk + (ev ? '&ev=' + encodeURIComponent(ev) : '') + (f ? '&for=' + encodeURIComponent(f) : '') + (window.TR ? '&lang=' + window.TR.lang : '') + '#overlay-clear' };
    const show = () => { inp.value = vk ? link() : 'Loading\u2026' };
    const cp = el('button', { type: 'button', class: 'pri', text: 'Copy', on: { click: async () => {
      if (!vk) return; try { await navigator.clipboard.writeText(link()); toast('Overlay link copied: paste it in an OBS Browser Source') } catch (e) { inp.select(); toast('Copy blocked, select the link instead') }
    } } });
    const nw = el('button', { type: 'button', text: 'New link', title: 'Make a new link; the old one stops working', on: { click: () => {
      const doIt = async () => { try { vk = (await rpc('wf_view_key', { p_key: KEY, p_new: true })).key; show(); toast('New overlay link ready. Update it in OBS.') } catch (e) { toast(e.message) } };
      typeof window.ask === 'function' ? window.ask('Make a new overlay link?', 'The old link stops working, so OBS needs the new one.', '', doIt, false) : (confirm(T('Make a new overlay link?') + ' ' + T('The old link stops working, so OBS needs the new one.')) && doIt());
    } } });
    slot.append(el('label', { class: 'wfObsL', text: 'Overlay link for OBS (read-only, keep it private)' }), el('div', { class: 'row wfObsR' }, inp, cp, nw));
    document.getElementById('evpick')?.addEventListener('change', show); document.getElementById('ovForS')?.addEventListener('change', show);
    obsShow = show;  inp.addEventListener('focus', show);
    show();
    rpc('wf_view_key', { p_key: KEY, p_new: false }).then(r => { vk = r.key; show() }, e => { inp.value = e.message });
  }

  // ---------- Stream setup: the check-in code for Streamer.bot (!here / !checkin in Twitch chat). Hosts and co-hosts; empty #wfChk slot.
  function addChk() {
    const slot = document.getElementById('wfChk');
    if (!slot || slot.dataset.wf) return; slot.dataset.wf = '1';
    if (!me || !isCoKey({ m: me.m, acc })) { slot.replaceChildren(el('p', { class: 'muted', text: 'Ask the host for the check-in code.' })); return }
    let ck = '';
    const q = s => JSON.stringify(String(s));
    const code = () => {
      const ev = document.getElementById('evpick')?.value || '';
      return [
        'using System;', 'using System.Net.Http;', 'using System.Text;', '',
        '// Tenno Runway check-in for !here and !checkin Name. Keep it private: the key lets anyone check people in.',
        'public class CPHInline', '{', '    public bool Execute()', '    {',
        '        string url = ' + q(CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/wf_checkin') + ';',
        '        string apiKey = ' + q(CFG.key) + ';',
        '        string key = ' + q(ck) + ';',
        '        string ev = ' + q(ev) + ';',
        '        CPH.TryGetArg("user", out string user);',
        '        CPH.TryGetArg("userName", out string login);  // the Twitch login: always plain letters, even when the display name is not',
        '        CPH.TryGetArg("command", out string cmd);',
        '        CPH.TryGetArg("rawInput", out string raw);',
        '        bool other = (cmd ?? "").Trim().Equals("!checkin", StringComparison.OrdinalIgnoreCase);',
        '        if (other && string.IsNullOrWhiteSpace(raw)) { CPH.SendMessage("Type the in-game name too: !checkin Name"); return true; }',
        '        string name = other ? raw.Trim().TrimStart(\'@\') : (string.IsNullOrEmpty(login) ? user : login);',
        '        string body = "{\\"p_key\\":" + J(key) + ",\\"p_ev\\":" + J(ev) + ",\\"p_name\\":" + J(name) + ",\\"p_by\\":" + J(user) + "}";',
        '        string res;',
        '        try',
        '        {',
        '            using (var http = new HttpClient())',
        '            {',
        '                var req = new HttpRequestMessage(HttpMethod.Post, url);',
        '                req.Headers.Add("apikey", apiKey);',
        '                if (apiKey.StartsWith("eyJ")) req.Headers.Add("Authorization", "Bearer " + apiKey);',
        '                req.Content = new StringContent(body, Encoding.UTF8, "application/json");',
        '                res = http.SendAsync(req).Result.Content.ReadAsStringAsync().Result;',
        '            }',
        '        }',
        '        catch (Exception e) { res = e.GetBaseException().Message; }',
        '        string who = other ? name : user;',
        '        if (res.Contains("\\"already\\"")) CPH.SendMessage(who + " is already checked in.");',
        '        else if (res.Contains("\\"ok\\"")) CPH.SendMessage(who + " is checked in. See you on the runway!");',
        '        else if (res.Contains("not_found")) CPH.SendMessage("@" + user + " " + who + " is not on the contest list. Ask a mod.");',
        '        else',
        '        {',
        '            CPH.LogWarn("Tenno Runway check-in failed: " + res);',
        '            CPH.SendMessage("@" + user + (res.Contains("slow_down") ? " too many check-ins right now, try again in a minute." : " check-in did not work. Ask a mod."));',
        '        }',
        '        return true;',
        '    }',
        '    static string J(string s) { return "\\"" + (s ?? "").Replace("\\\\", "\\\\\\\\").Replace("\\"", "\\\\\\"") + "\\""; }',
        '}'].join('\n');
    };
    const cp = el('button', { type: 'button', class: 'pri', text: 'Copy check-in code', on: { click: async () => {
      if (!ck) return; try { await navigator.clipboard.writeText(code()); toast('Check-in code copied: paste it in Execute C# Code') } catch (e) { toast('Copy blocked, select the text instead') }
    } } });
    const nw = el('button', { type: 'button', text: 'New key', title: 'Make a new check-in key; the old code stops working', on: { click: () => {
      const doIt = async () => { try { ck = (await rpc('wf_checkin_key', { p_key: KEY, p_new: true })).key; toast('New check-in key ready. Copy the code into Streamer.bot again.') } catch (e) { toast(e.message) } };
      typeof window.ask === 'function' ? window.ask('Make a new check-in key?', 'The old code stops working, so Streamer.bot needs the new one.', '', doIt, false) : (confirm(T('Make a new check-in key?') + ' ' + T('The old code stops working, so Streamer.bot needs the new one.')) && doIt());
    } } });
    slot.replaceChildren(el('label', { class: 'wfObsL', text: 'Check-in code for Streamer.bot (private: it holds the event\'s check-in key)' }), el('div', { class: 'row wfObsR' }, cp, nw),
      el('span', { class: 't', text: 'The code is for the event picked at the top. Copy it again for another event.' }));
    rpc('wf_checkin_key', { p_key: KEY, p_new: false }).then(r => { ck = r.key }, e => toast(e.message));
  }

  // The Tenno Runway name in the top bar opens the start page (join with another code, switch or start an organization).
  function addBrand() {
    const b = document.querySelector('header .brand');
    if (!b || b.dataset.wf) return;
    b.dataset.wf = '1';
    Object.assign(b, { tabIndex: 0, title: 'Start page' }); b.setAttribute('role', 'link');
    const open = () => openStart(true);
    b.addEventListener('click', open);
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } });
  }

  function boot() {
    document.body.classList.add('hosted');
    if (!configured) return gate('setup');
    if (!KEY) return openStart(false);
    if (!VIEW) { addMine(); addBrand(); if (location.hash === WELCOME) gate('start') }  // the app still loads behind it, for "Back to the app"
    loop();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
})();
