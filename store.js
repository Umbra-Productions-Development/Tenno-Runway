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

  // ---------- one clock for everyone
  // Timers are saved as times of day, so a phone or PC whose clock is wrong showed another time left (12/30: 73 s off, a vote of 30 s ended at once).
  // The website says what time it is with every answer (the Date header, whole seconds): each answer narrows how far off this device can be.
  // Date.now() then gives the website's time in the whole app. A device that is right, or that can't ask, keeps its own clock.
  const clock = { off: 0, n: 0 }, own = Date.now.bind(Date);
  Date.now = () => own() + clock.off;
  async function setClock() {
    let lo = -Infinity, hi = Infinity;
    for (let i = 0; i < 4; i++) {
      if (i) await new Promise(r => setTimeout(r, 330));
      const ab = new AbortController(), tm = setTimeout(() => ab.abort(), 4000), a = own(), m = performance.now();
      try {
        const d = Date.parse((await fetch(location.pathname + '?clock=' + a + i, { method: 'HEAD', cache: 'no-store', signal: ab.signal })).headers.get('date'));
        const b = own();
        if (!(d > 0) || Math.abs(b - a - (performance.now() - m)) > 500) continue;   // no time in the answer, or the device's clock moved meanwhile
        const l = Math.max(lo, d - b), h = Math.min(hi, d + 1000 - a);
        if (l > h) { lo = d - b; hi = d + 1000 - a } else { lo = l; hi = h }
        if (clock.off < lo || clock.off > hi) clock.off = Math.round((lo + hi) / 2);
        if (!clock.n++) first();
      } catch (e) {} finally { clearTimeout(tm) }
    }
  }
  let first; const clockSet = Promise.race([new Promise(r => { first = r }), new Promise(r => setTimeout(r, 2500))]);   // the first read waits for it, but never long
  if (location.protocol !== 'file:') { setClock(); setInterval(setClock, 3e5); document.addEventListener('visibilitychange', () => { if (!document.hidden) setClock() }) }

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
  // Each browser tab has its own active access (wf-tab in sessionStorage: it survives a reload, other tabs never see it).
  // wf-active is the access chosen last on this device: a new tab on the plain address opens with it.
  const SS = {
    get(k) { try { return sessionStorage.getItem(k) } catch (e) { return null } },
    set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v) } catch (e) {} }
  };
  const setActive = k => { SS.set('wf-tab', k); LS.set('wf-active', k) };
  function upsert(entry) { const l = keys().filter(x => x.k !== entry.k); const old = keys().find(x => x.k === entry.k) || {}; l.unshift({ ...old, ...entry, at: Date.now() }); setKeys(l) }
  function dropKey(k) { try { Object.keys(localStorage).filter(x => x.startsWith('wf-out|' + k + '|') || x.endsWith('|' + k)).forEach(x => localStorage.removeItem(x)) } catch (e) {} setKeys(keys().filter(x => x.k !== k)); if (LS.get('wf-active', '') === k) LS.set('wf-active', ''); if (SS.get('wf-tab') === k) SS.set('wf-tab', '') }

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
  // A sign-up link (?join=...) opens a page of its own (joinPage); whatever else this device is signed in to stays out of it.
  const SIGN = !VIEW && /^[a-f0-9]{32}$/.test(QS.get('join') || '') ? QS.get('join') : '';
  // The app keeps what belongs to one tab (role, judge, event) or to one access (own votes, notices already read) here instead of localStorage.
  // Tab values are also written to localStorage, only as the starting point of the next new tab.
  const perKey = k => me && /^(wf-myv|tr-cx|tr-rules|wf-mv)\|/.test(k) ? k + '|' + KEY : '';
  const TAB = window.wfTab = {
    getItem(k) { const p = perKey(k), v = p ? null : SS.get(k); return v != null ? v : localStorage.getItem(p || k) },
    setItem(k, v) { const p = perKey(k); if (!p) SS.set(k, v); LS.raw(p || k, v) },
    removeItem(k) { const p = perKey(k); if (!p) SS.set(k, null); LS.raw(p || k, null) }
  };
  // A duplicated tab starts with a copy of the first tab's sessionStorage. wf-open is only there while a page is open, so finding it means this is a copy:
  // it keeps the access, but gets its own id (fcw-dev), or both tabs would think they run the show.
  const COPY = SS.get('wf-open') === '1';
  SS.set('wf-open', '1');
  addEventListener('pagehide', () => SS.set('wf-open', null)); addEventListener('pageshow', () => SS.set('wf-open', '1'));
  if (COPY) SS.set('fcw-dev', null);
  // A page link opened in a new tab keeps the access of the tab it came from.
  const NEXT = 'wf-next', hand = e => { if (KEY && !VIEW && e.target.closest?.('a[href^="#"]') && (e.type !== 'click' || e.ctrlKey || e.metaKey || e.shiftKey)) LS.set(NEXT, { k: KEY, at: Date.now() }) };
  ['click', 'auxclick', 'contextmenu'].forEach(t => document.addEventListener(t, hand, true));
  function tabKey() {
    const start = location.hash === '#welcome', next = LS.get(NEXT, null);
    let k = COPY && start ? null : SS.get('wf-tab');
    if (k == null) {
      if (start) { SS.set('wf-tab', null); return '' }                          // a new tab on the start page has no access until one is picked there
      k = next && Date.now() - next.at < 12e4 && document.referrer.split('#')[0] === location.href.split('#')[0] ? next.k : LS.get('wf-active', '');
      if (next) LS.raw(NEXT, null);
    }
    const x = keys().find(x => x.k === k) || (k && keys().find(x => x.was === k));   // was: the key before a password change
    if (x) SS.set('wf-tab', x.k);
    return x ? x.k : '';
  }
  if (SHOW) { POLL = 10000; try { if (location.hash !== '#board' && location.hash !== '#prefs') history.replaceState(null, '', location.pathname + location.search + '#board') } catch (e) {} }
  if (VIEW) {
    SS.set('fcw-role', ''); SS.set('fcw-ev', QS.get('ev') || '');
    if (!(SHOW && location.hash === '#prefs') && !/^#(overlay|overlay-clear|board)$/.test(location.hash)) { try { history.replaceState(null, '', location.pathname + location.search + '#overlay-clear') } catch (e) {} }
  }
  const TABK = VIEW || SIGN ? '' : tabKey(), me = TABK ? keys().find(x => x.k === TABK) || null : null;
  let meNow = me;   // the same, kept up to date (describe)
  const KEY = VIEW || (me ? me.k : '');
  // Tell the app who this device is before it starts (it reads these once at load).
  if (me) {
    TAB.setItem('fcw-role', me.m || '');
    if (/^j-/.test(me.m)) TAB.setItem('fcw-judge', me.m.slice(2));
    if (me.ev) TAB.setItem('fcw-ev', me.ev);
    ['fcw-judge', 'fcw-ev'].forEach(k => { const v = TAB.getItem(k); if (v != null) SS.set(k, v) });   // from here on, what other tabs pick stays out of this one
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
    bad_id: 'The app tried to save something without a name.',
    too_many: 'Too many sign-ups from this connection. Try again in an hour.',
    bad_ign: 'Type your in-game name: 2 to 40 characters.',
    bad_join: 'This sign-up link no longer works. Ask the host for the new one.',
    join_off: 'Sign-ups are closed right now.',
    join_time: 'Sign-ups are closed: the time to join is over.',
    join_started: 'Sign-ups are closed: the show has started.',
    join_in: 'You are already in this event.',
    no_cats: 'Pick at least one category.',
    ev_done: 'This event is finished, so it can\u2019t change. The host can open it again.',
    vote_guest: 'There is no vote on this look.',
    vote_off: 'The audience votes are off.',
    vote_over: 'The audience votes are closed.',
    vote_wait: 'Voting opens with the first look on stage.',
    vote_code: 'There is no look with that code.',
    vote_early: 'That look has not been on stage yet.',
    vote_self: 'You can\u2019t vote on your own look.',
    vote_num: 'Votes go from 0 to 10, in half steps.',
    vote_judge: 'Judges don\u2019t vote with the audience.',
    vote_chat: 'Votes for this event are only in the chat.',
    vote_many: 'Too many devices voted from this connection.',
    slow_votes: 'Too many votes at once from this connection. Try again in a minute.'
  };
  async function rpc(fn, args) {
    const h = { 'Content-Type': 'application/json', apikey: CFG.key };
    if (/^eyJ/.test(CFG.key)) h.Authorization = 'Bearer ' + CFG.key; // legacy anon keys are JWTs
    let r;
    const ab = new AbortController(), tm = setTimeout(() => ab.abort(), 20000);   // a dead connection can hang for minutes: give up and try again
    try { r = await fetch(CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(args), signal: ab.signal }) }
    catch (e) { throw Object.assign(new Error('Could not reach the server. Check your connection and try again.'), { retry: true }) }
    finally { clearTimeout(tm) }
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null } catch (e) {}
    if (!r.ok) {
      const code = j && j.message || 'HTTP ' + r.status;
      const known = /Could not find the function/i.test(code) ? 'The database is on an older version. Run supabase-setup.sql again in Supabase.' : MSG[code];
      throw Object.assign(new Error(known || code), { code, retry: r.status >= 500 || r.status === 429, ours: r.status >= 500 });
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
    if (!onDevice()) return;
    meNow = { ...meNow, k: KEY, m, ev, org: orgName, who, acc: meRes.acc || null, evName: ev ? coll('events').get(ev)?.name || '' : '' };
    upsert(meNow);
  }

  // Another tab may have removed this access from the device, or changed the organization's password: this tab follows.
  function onDevice() {
    if (VIEW || !KEY || gone) return true;
    const l = keys(), nx = l.find(x => x.was === KEY);
    if (l.some(x => x.k === KEY)) return true;
    if (nx) { gone = true; clearTimeout(timer); SS.set('wf-tab', nx.k); location.reload(); return false }
    if (l.length >= 20) { upsert(meNow); return true }                            // pushed out by newer ones, not removed
    signedOut(); return false;
  }
  async function signedOut() {
    gone = true; clearTimeout(timer); SS.set('wf-tab', '');
    let dead = false; try { await rpc('wf_who', { p_key: KEY }) } catch (e) { dead = e.code === 'bad_key' }
    gate(dead ? 'lost' : 'off', meNow);
  }
  addEventListener('storage', e => { if (e.key === 'wf-keys' || e.key === null) onDevice() });

  async function pull(full) {
    const res = await rpc('wf_pull', { p_key: KEY, p_since: full ? 0 : since });
    if (res.sums) res.docs = res.docs.concat(res.sums.map(x => ({ ...x, c: 'sums' })));
    if (res.aud) res.docs = res.docs.concat(res.aud);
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
      resolveDb(db); if (!VIEW) { addObs(); addChk(); addVote() }
      if (dbV < 7 && isCoKey({ m: res.me && res.me.m, acc })) setTimeout(() => toast('The database is on an older version. Run supabase-setup.sql again in Supabase.'), 2500);
    } else changed.forEach(emit);
    mine.update();
    setTimeout(() => obsShow(), 50);
  }

  // Whose fault is it? 'us' = the server failed, or this site still answers while the database doesn't. 'you' = this device has no internet.
  let fault = '';
  async function blame(e) {
    let f = 'you';
    if (e.ours) f = 'us';
    else if (navigator.onLine !== false) try { f = (await fetch(location.pathname + '?up=' + Date.now(), { method: 'HEAD', cache: 'no-store' })).ok ? 'us' : '' } catch (x) {}
    if (f !== fault) { fault = f; sync() }
  }
  // Audience votes made without a connection wait here and go out when it is back. The database still decides: closed votes are refused.
  const VQ = 'wf-vq|' + KEY, vq = new Map(Object.entries(KEY && LS.get(VQ, null) || {})), vSlot = (kind, k) => kind === 'f' ? 'f' : 'v|' + k;
  const vKeep = () => { if (vq.size) LS.set(VQ, Object.fromEntries(vq)); else LS.raw(VQ, null) };
  const vSend = (kind, k, v) => rpc('wf_vote', { p_key: KEY, p_dev: device(), p_kind: kind, p_k: k, p_v: v });
  let vBusy = false;
  async function vote(kind, k, v) {
    const s = vSlot(kind, k), op = { kind, k, v };
    if (vq.has(s)) { vq.set(s, op); vKeep(); vFlush(); return { queued: true } }
    try { await vSend(kind, k, v) }
    catch (e) { if (!e.retry || e.code === 'slow_votes') throw e; if (!vq.has(s)) vq.set(s, op); vKeep(); sync(); return { queued: true } }
    forceFull = true; clearTimeout(timer); timer = setTimeout(loop, 400);
  }
  async function vFlush() {
    if (vBusy || !vq.size) return; vBusy = true; let n = 0;
    try {
      while (vq.size) {
        const [s, op] = vq.entries().next().value;
        try { await vSend(op.kind, op.k, op.v); n++ }
        catch (e) { if (e.retry || e.code === 'slow_votes') break; if (vq.get(s) === op) dispatchEvent(new CustomEvent('wf-vote-no', { detail: { kind: op.kind, k: op.k, message: e.message } })) }
        if (vq.get(s) === op) vq.delete(s); vKeep();
      }
    } finally { vBusy = false; sync() }
    if (n) { forceFull = true; clearTimeout(timer); timer = setTimeout(loop, 400) }
  }

  function setOffline(on) {
    if (!on) fault = '';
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
      console.warn('Not saved:', k, e.code || e.message);   // for a problem report: no keys or codes in it
      if (k.startsWith('log/')) return;                     // a line of the history, not the person's change: nothing for them to do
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
    if (!loaded) await clockSet;
    if (gone || !onDevice()) return;
    if (loaded) for (const k of pending.keys()) if (!inflight.has(k)) start(k);   // the first read comes first, so old changes land on the newest copy
    try { polls++; const f = forceFull || polls % FULL_EVERY === 1; forceFull = false; again = false; await pull(f); lastPull = Date.now(); dispatchEvent(new Event('wf-pull')); if (!pending.size) setOffline(false); vFlush() }
    catch (e) {
      if (e.code === 'bad_key') { lost(); return }
      if (!loaded && !e.retry) { gate('error', e.message); return }
      setOffline(true); blame(e);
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

  const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
  // One random id per device, so a viewer's vote replaces their last one. It says nothing about the person.
  function device() { let d = LS.get('wf-dev', ''); if (!/^[a-f0-9]{32}$/.test(d)) { d = hex(16); LS.set('wf-dev', d) } return d }
  // Home screen: Chrome and Edge offer an install prompt; on an iPhone the person uses Share in Safari.
  const alone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, ua = navigator.userAgent;
  const inst = { kind: !alone && !VIEW && (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) ? 'ios' : '', go() {} };
  const instShow = () => { try { if (document.body.dataset.v === 'role') window.renderRole() } catch (e) {} };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); if (alone || VIEW) return; inst.kind = 'prompt'; inst.go = async () => { inst.kind = ''; await e.prompt(); await e.userChoice; instShow() }; instShow() });
  addEventListener('appinstalled', () => { inst.kind = ''; instShow() });

  // Extra things only the hosted app has.
  window.WF = {
    show: !!SHOW, view: !!VIEW,
    get v() { return dbV }, get offline() { return offline }, get lastPull() { return lastPull }, get fault() { return offline ? fault : '' }, voteWaits: (kind, k) => vq.has(vSlot(kind, k)), get expires() { return expires }, get hasRec() { return hasRec },
    waiting: path => offline && pending.has(path),                                             // saved here, not sent yet
    link: async (ev, on) => { const r = await rpc('wf_link', { p_key: KEY, p_ev: ev, p_on: on }); return { on: r.on, code: r.code ? r.code.slice(0, 3) + '-' + r.code.slice(3) : '', url: r.key ? location.origin + location.pathname + '?show=' + r.key : '' } },
    joinKey: async (ev, nw) => location.origin + location.pathname + '?join=' + (await rpc('wf_join_key', { p_key: KEY, p_ev: ev, p_new: nw })).key,
    vote,
    code: KEY.length === 11 ? fmtCode(KEY) : '', inst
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
  function useKey(k, m) { setActive(k); setHash('#' + homeOf(m)); location.reload() }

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
    if (VIEW || SIGN) return;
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
    const k = normCode(raw), w = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    // the short code of the viewers' link, read off the stream: RUN-4K2M
    if (/^RUN.{4}$/.test(w)) { const r = await rpc('wf_watch', { p_code: w }); location.href = location.pathname + '?show=' + r.key; return }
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
    const was = keys().find(x => x.k === KEY) || meNow;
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
#wfGate .wfCat .wfGst{border-top:1px solid var(--line);margin-top:var(--sp2);padding-top:var(--sp2)}#wfGate .wfGst[hidden]{display:none!important}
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
#wfGate .wfKeys .go[aria-current=true]{cursor:pointer}
#wfGate .wfKeys .go{height:auto;padding:var(--sp2) var(--sp3)}
#wfMine{display:grid;gap:var(--sp3);margin-bottom:var(--sp4);max-width:520px}
#wfMine .lbl{font-size:13px;color:var(--dim);font-weight:600}
.wfKeys .rm.del:hover,.wfKeys .rm.del:focus-visible{color:var(--bad);border-color:var(--bad)}
body.hosted header .brand[data-wf]{cursor:pointer;text-decoration:none;border-radius:var(--r1)}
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
#wfObs,#wfChk,#wfVote{display:grid;gap:var(--sp1);margin:var(--sp2) 0 var(--sp3);max-width:720px}
#wfObs .wfObsL{font-size:13px;color:var(--dim);font-weight:600}
#wfObs .wfObsR{display:flex;gap:var(--sp2);flex-wrap:wrap}
#wfObs input{flex:1 1 280px;min-width:0;height:var(--h);font-size:13px}
#wfObs button{height:var(--h)}
#wfGate .wfLb{font-size:13px;color:var(--dim);font-weight:600}
#wfGate .wfCats{display:grid;gap:var(--sp2)}
#wfGate .wfCat{border:1px solid var(--line2);border-radius:var(--r1);background:var(--bg)}
#wfGate .wfCat:has(>label input:checked){border-color:var(--cyan)}
#wfGate .wfCat>label{margin:0;display:flex;gap:var(--sp3);align-items:center;padding:var(--sp3);cursor:pointer;color:var(--ink);font-size:15px;font-weight:400}
#wfGate .wfCat>label input{width:22px;height:22px;min-height:0;flex:none;margin:0;accent-color:var(--cyan)}
#wfGate .wfCat>label>span{display:grid;gap:2px;min-width:0}
#wfGate .wfCat small{color:var(--dim);font-size:13px}#wfGate .wfCat small.full{color:var(--unk)}
#wfGate .wfCat summary{cursor:pointer;padding:0 var(--sp3) var(--sp3);font-size:14px;color:var(--cyan)}
#wfGate .wfAb{display:grid;gap:var(--sp3);border:1px solid var(--line);border-radius:var(--r1);padding:var(--sp3) var(--sp4)}#wfGate .wfAb h3{margin:0 0 var(--sp1);font-size:16px}#wfGate .wfAb ul{margin:0;padding-left:1.2em;display:grid;gap:var(--sp1);overflow-wrap:anywhere}
#wfGate .wfWear{padding:0 var(--sp3) var(--sp3);display:grid;gap:var(--sp2)}
#wfGate .box.ok_{border-color:var(--ok)}#wfGate .wfTop .hint{color:var(--dim);font-weight:600}
#wfGate a{color:var(--cyan)}#wfGate a.btn{color:var(--ink);justify-content:space-between}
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
        const go = el('button', { type: 'button', class: 'go', 'aria-current': cur ? 'true' : false, title: cur ? 'You are using this one' : 'Switch to this', on: { click: () => { if (!cur) onPick(x); else if (startOpen()) backToApp() } } },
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
        if (r.key !== KEY) { const old = KEY; gone = true; clearTimeout(timer); upsert({ k: r.key, m: 'org', org: orgName, ev: '', was: old }); setKeys(keys().filter(x => x.k !== old)); setActive(r.key) }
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
      el('div', { class: 'row' }, inp, go), el('p', { class: 'hint', text: 'Only watching? Type the short code you see on the stream, like RUN-4K2M.' }), err);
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
      off: ['This access was removed', 'It was removed from this device in another tab. Pick another access or type a code to go on.'],
      closed: ['Organization deleted', 'Everything in it was deleted. Thanks for running the show!'],
      error: ['Can\u2019t open this', detail || 'Something went wrong.'],
      setup: ['Almost ready', 'This copy of the app isn\u2019t connected to a database yet.']
    }[kind];
    let body;
    if (['start', 'lost', 'off', 'closed'].includes(kind)) { if (location.hash !== WELCOME) setHash(WELCOME) }
    if (kind === 'changed') body = [el('div', { class: 'row' }, el('button', { type: 'button', class: 'wfPri', text: 'Continue', on: { click: () => useKey(KEY, detail.to) } }))];
    else if (kind === 'setup') body = [el('div', { class: 'box' }, el('p', { text: 'Open config.js and paste your Supabase project URL and publishable key, then reload.' }), el('code', { text: "window.TENNO_RUNWAY_CONFIG = { url: 'https://\u2026.supabase.co', key: 'sb_publishable_\u2026' };" }))];
    else {
      const list = keyList(x => useKey(x.k, x.m));
      body = [...joinsLeft(), list && el('div', { class: 'box' }, el('h2', { text: 'On this device' }), list), joinBox(), orgBox()];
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

  // ---------- the sign-up page (?join=...): in-game name, categories, send; then it waits for the host's answer and opens the app by itself
  const joins = () => LS.get('wf-join', {});
  const setJoin = (k, v) => { const j = joins(); if (v) j[k] = { ...j[k], ...v }; else delete j[k]; LS.set('wf-join', j) };
  // On the start page: requests from this device that are still waiting
  const joinsLeft = () => { const L = Object.entries(joins()).filter(([, x]) => x.sent && Date.now() - x.sent < 30 * 864e5); return L.length ? [el('div', { class: 'box' }, el('h2', { text: 'Your sign-ups' }), ...L.map(([k, x]) => el('a', { class: 'btn', href: location.pathname + '?join=' + k }, el('span', { 'data-notr': true, text: x.name || 'Event' }), el('small', { text: 'See the answer' }))))] : [] };
  function joinPage() {
    addCss(); document.body.classList.add('hosted');
    const tok = joins()[SIGN]?.tok || hex(24); setJoin(SIGN, { tok });
    let info = null, edit = false, sig = '', t = 0, gone_ = 0, pick = new Set(joins()[SIGN].draft?.c || []), gst = new Set(joins()[SIGN].draft?.g || []), nm = joins()[SIGN].draft?.n || '';
    const wrap = el('div', { class: 'in' }), lsw = window.TR && window.TR.sw ? window.TR.sw() : null;
    const g = el('div', { id: 'wfGate' }, wrap); g.dataset.kind = 'join'; document.body.append(g);
    const draft = () => setJoin(SIGN, { draft: { n: nm, c: [...pick], g: [...gst] } });
    const show = (h, ...body) => wrap.replaceChildren(el('div', { class: 'wfTop' }, el('span', { class: 'hint', 'data-notr': true, text: 'Tenno Runway' }), lsw), h, ...body.flat().filter(Boolean));
    const evHead = () => { const e = info.event || {}, when = e.startAt ? new Date(e.startAt).toLocaleString(window.TR && window.TR.lang === 'pt' ? 'pt-BR' : undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : '';
      return [el('h1', { 'data-notr': true, text: e.name || '' }), el('p', { 'data-notr': true, text: [info.org, when].filter(Boolean).join(' \u00b7 ') })] };
    const catsOf = ids => info.cats.filter(c => ids.includes(c.d.id)).map(c => c.d);
    const tag = d => (window.wfCat ? window.wfCat(d) : { n: d.name });
    function form() {
      const inp = el('input', { id: 'wfJn', maxlength: 40, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', required: true, on: { input: e => { nm = e.target.value; draft() } } }); inp.value = nm;
      const err = el('p', { class: 'err', role: 'alert' }), max = info.event.signup?.max || {};
      // prizes and event rules come before the button; signing up is agreeing to them
      const ab = window.wfJoin ? window.wfJoin(info.event, info.cats.map(c => c.d)) : { prizes: [], rules: [], own: [] };
      const li = (t, own) => el('li', own ? { 'data-notr': true, text: t } : { text: t });
      const about = ab.prizes.length || ab.rules.length ? el('div', { class: 'wfAb' }, ab.prizes.length ? el('div', {}, el('h3', { text: 'Prizes' }), el('ul', {}, ab.prizes.map(x => li(x)))) : null, ab.rules.length ? el('div', {}, el('h3', { text: 'Event rules' }), el('ul', {}, ab.rules.map(x => li(x, ab.own.includes(x))))) : null) : null;
      const go = el('button', { type: 'submit', class: 'wfPri', text: ab.rules.length ? (edit ? 'Agree and send again' : 'Agree and send') : edit ? 'Send again' : 'Send' });
      // a surprise category that everyone walks in together needs no sign-up, unless it is the only one
      const together = info.cats.filter(c => c.d.group), list = together.length < info.cats.length ? info.cats.filter(c => !c.d.group) : info.cats;
      const tiles = list.map(({ d, taken }) => {
        const x = tag(d), left = max[d.id] ? Math.max(0, max[d.id] - taken) : null, cb = el('input', { type: 'checkbox', on: { change: e => { e.target.checked ? pick.add(d.id) : pick.delete(d.id); gl && (gl.hidden = !e.target.checked); draft() } } }); cb.checked = pick.has(d.id);
        const gb = info.event.guest && info.event.guest.ask && !(info.event.fun && info.event.fun[d.id]) ? el('input', { type: 'checkbox', on: { change: e => { e.target.checked ? gst.add(d.id) : gst.delete(d.id); draft() } } }) : null; if (gb) gb.checked = gst.has(d.id);
        const gl = gb && el('label', { class: 'wfGst' }, gb, el('span', {}, el('b', { text: 'Only as a guest' }), el('small', { text: 'You show your look, without a score or a prize.' }))); if (gl) gl.hidden = !pick.has(d.id);
        const wear = el('div', { class: 'wfWear' }); if (x.html) wear.innerHTML = x.html;
        return el('div', { class: 'wfCat' }, el('label', {}, cb, el('span', {}, el('b', { text: x.n }), el('small', { text: x.t || '' }), left == null ? null : el('small', { class: left ? '' : 'full', text: left ? left + (left === 1 ? ' place left' : ' places left') : 'Full: you go on the waiting list' }))),
          gl, x.html ? el('details', {}, el('summary', { text: 'See what you can wear' }), wear) : null);
      });
      show(...evHead(), el('form', { class: 'box', on: { submit: async e => {
        e.preventDefault(); err.textContent = ''; const c = info.cats.map(x => x.d.id).filter(x => pick.has(x)); if (!c.length) { err.textContent = MSG.no_cats; return }
        go.disabled = true;
        try { await rpc('wf_join', { p_join: SIGN, p_tok: tok, p_name: inp.value, p_cats: c, ...(c.some(x => gst.has(x)) ? { p_guest: c.filter(x => gst.has(x)) } : {}) }); setJoin(SIGN, { sent: Date.now(), name: info.event.name }); edit = false; sig = ''; await load() } catch (x) { err.textContent = x.message; go.disabled = false }
      } } }, el('h2', { text: 'Sign up' }), el('label', { for: 'wfJn', text: 'Your in-game name' }), inp, el('p', { class: 'hint', text: 'Exactly as it shows in Warframe, so the host can invite you.' }),
        el('div', { class: 'wfCats', role: 'group', 'aria-label': 'Categories you want to enter' }, el('span', { class: 'wfLb', text: 'Categories you want to enter' }), tiles, together.length && list.length < info.cats.length ? el('p', { class: 'hint', text: 'There is also a surprise theme. Everyone can join it, so there is nothing to pick.' }) : null), about, err, el('div', { class: 'row' }, go, edit ? el('button', { type: 'button', text: 'Cancel', on: { click: () => { edit = false; sig = ''; draw() } } }) : null), el('p', { class: 'hint', text: 'Only the host sees this until you are accepted.' })),
        el('p', { class: 'hint' }, el('a', { href: location.pathname + WELCOME, text: 'I have an access code' })));
    }
    function draw() {
      const m = info.me, st = m && m.state, s = JSON.stringify([m, info.shut, edit, info.event.name, info.event.startAt, !m || edit ? [info.cats, info.event.guest, info.event.fun, info.event.rules, info.event.prizes, info.event.awards, info.event.tie] : 0]); if (s === sig) return;
      if (sig && (!m || edit) && document.activeElement?.closest?.('#wfGate form')) return;   // never redraw under someone's fingers
      sig = s;
      const mine_ = m && el('p', {}, el('b', { 'data-notr': true, text: m.ign }), ' \u00b7 ' + catsOf(m.cats || []).map(d => T(tag(d).n)).join(', '));
      if (st === 'in' && m.code) { clearTimeout(t); const k = normCode(m.code);
        const enter = async () => { clearTimeout(t); try { const w = await rpc('wf_who', { p_key: k }); setJoin(SIGN, null); upsert({ k, m: w.m, ev: w.ev, org: w.org || '', who: m.ign, evName: info.event.name }); setActive(k); location.replace(location.pathname + '#role') } catch (e) { toast(e.message); t = setTimeout(enter, 5000) } };
        show(...evHead(), el('div', { class: 'box ok_' }, el('h2', { text: 'You\u2019re in!' }), mine_, el('p', { text: 'Your access code, for another device:' }), el('div', { class: 'wfRec', 'data-notr': true, text: fmtCode(k) }), el('div', { class: 'row' }, el('button', { type: 'button', class: 'wfPri', text: 'Open my page', on: { click: enter } }))));
        t = setTimeout(enter, 6000); return }
      if (st === 'in' || (st === 'gone' && gone_ < 4)) return show(...evHead(), el('div', { class: 'box' }, el('h2', { text: 'Getting you in\u2026' })));
      if (m && !edit && (st === 'new' || st === 'no')) {
        const open = !info.shut;
        return show(...evHead(), el('div', { class: 'box' }, el('h2', { text: st === 'new' ? 'Sent. Now the host answers' : 'The host said no this time' }), mine_, el('p', { text: st === 'new' ? 'This page opens the app by itself when you are accepted. You can close it and come back with the same link on this device.' : 'You can ask them on Discord, or change your sign-up and send it again.' }),
          open ? el('div', { class: 'row' }, el('button', { type: 'button', text: 'Change my sign-up', on: { click: () => { edit = true; nm = m.ign; pick = new Set(m.cats); gst = new Set(Object.keys(m.guest || {})); sig = ''; draw() } } })) : null));
      }
      if (info.shut) return show(...evHead(), el('div', { class: 'box' }, el('h2', { text: MSG['join_' + info.shut] }), el('p', { text: st === 'gone' ? 'You are no longer on the list. Ask the host.' : 'If the host gave you a code, use it on the start page.' }), el('div', { class: 'row' }, el('button', { type: 'button', text: 'I have an access code', on: { click: () => { location.href = location.pathname + WELCOME } } }))));
      form();
    }
    async function load() {
      clearTimeout(t); t = 0;
      try { info = await rpc('wf_join_info', { p_join: SIGN, p_tok: tok }); gone_ = info.me && info.me.state === 'gone' ? gone_ + 1 : 0; if (info.me && info.me.state !== 'gone') setJoin(SIGN, { sent: joins()[SIGN]?.sent || Date.now(), name: info.event.name }); draw() }
      catch (e) {
        if (!info) show(el('h1', { text: 'Sign-up link' }), el('div', { class: 'box' }, el('p', { text: e.code === 'bad_key' || e.code === 'bad_join' ? MSG.bad_join : e.message }), e.retry ? null : el('div', { class: 'row' }, el('button', { type: 'button', text: 'I have an access code', on: { click: () => { location.href = location.pathname + WELCOME } } }))));
        if (!e.retry) { if (!info) setJoin(SIGN, null); return }
      }
      if (!t) t = setTimeout(load, document.hidden ? POLL_HIDDEN : info && info.me && !edit ? 5000 : 15000);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && info && !(info.me && info.me.state === 'in')) load() });
    show(el('h1', { text: 'Sign-up link' }), el('p', { text: 'Loading\u2026' })); load();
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

  // ---------- Stream setup: audience votes from the Twitch chat (!vote, !favourite). Same private key as check-in; empty #wfVote slot.
  function addVote() {
    const slot = document.getElementById('wfVote');
    if (!slot || slot.dataset.wf) return; slot.dataset.wf = '1';
    if (!me || !isCoKey({ m: me.m, acc })) { slot.replaceChildren(el('p', { class: 'muted', text: 'Ask the host for the vote code.' })); return }
    const q = s => JSON.stringify(String(s)), say = (c, m) => '        ' + c + ' CPH.SendMessage("@" + user + " " + ' + q(T(m)) + ');';
    const code = ck => [
      'using System;', 'using System.Net.Http;', 'using System.Text;', '',
      '// Tenno Runway audience votes for !vote and !favourite. Keep it private: the key lets anyone vote and check people in.',
      'public class CPHInline', '{', '    static readonly HttpClient http = new HttpClient();', '    public bool Execute()', '    {',
      '        string url = ' + q(CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/wf_vote_chat') + ';',
      '        string apiKey = ' + q(CFG.key) + ';', '        string key = ' + q(ck) + ';', '        string ev = ' + q(document.getElementById('evpick')?.value || '') + ';',
      '        CPH.TryGetArg("user", out string user);', '        CPH.TryGetArg("userName", out string login);', '        CPH.TryGetArg("userId", out string id);',
      '        CPH.TryGetArg("commandSource", out string source);', '        CPH.TryGetArg("command", out string cmd);', '        CPH.TryGetArg("rawInput", out string raw);',
      '        string body = "{\\"p_key\\":" + J(key) + ",\\"p_ev\\":" + J(ev) + ",\\"p_cmd\\":" + J(cmd) + ",\\"p_text\\":" + J(raw) + ",\\"p_user\\":" + J(source + ":" + (string.IsNullOrEmpty(id) ? login : id)) + ",\\"p_name\\":" + J(string.IsNullOrEmpty(login) ? user : login) + "}";',
      '        string res;', '        try', '        {',
      '            var req = new HttpRequestMessage(HttpMethod.Post, url);', '            req.Headers.Add("apikey", apiKey);',
      '            if (apiKey.StartsWith("eyJ")) req.Headers.Add("Authorization", "Bearer " + apiKey);',
      '            req.Content = new StringContent(body, Encoding.UTF8, "application/json");',
      '            res = http.SendAsync(req).Result.Content.ReadAsStringAsync().Result;', '        }',
      '        catch (Exception e) { res = e.GetBaseException().Message; }',
      '        // a vote that counted gets no answer, so the chat stays readable',
      '        if (res.Contains("\\"ok\\"")) return true;',
      say('if (res.Contains("vote_num"))', 'type a score from 0 to 10, like !vote 8.5'),
      say('else if (res.Contains("vote_code"))', 'no look has that code. The code is on the stream, like A3.'),
      say('else if (res.Contains("vote_early"))', 'that look has not been on stage yet.'),
      say('else if (res.Contains("vote_wait"))', 'voting opens with the first look.'),
      say('else if (res.Contains("vote_self"))', 'you can\'t vote on your own look.'),
      say('else if (res.Contains("vote_over") || res.Contains("vote_off"))', 'the audience votes are closed.'),
      '        else CPH.LogWarn("Tenno Runway vote failed: " + res);', '        return true;', '    }',
      '    static string J(string s) { return "\\"" + (s ?? "").Replace("\\\\", "\\\\\\\\").Replace("\\"", "\\\\\\"") + "\\""; }', '}'].join('\n');
    slot.replaceChildren(el('label', { class: 'wfObsL', text: 'Vote code for Streamer.bot (private: it holds the event\'s check-in key)' }), el('div', { class: 'row wfObsR' },
      el('button', { type: 'button', class: 'pri', text: 'Copy vote code', on: { click: async () => {
        try { const k = (await rpc('wf_checkin_key', { p_key: KEY, p_new: false })).key; try { await navigator.clipboard.writeText(code(k)); toast('Vote code copied: paste it in Execute C# Code') } catch (e) { toast('Copy blocked, select the text instead') } } catch (e) { toast(e.message) }
      } } })), el('span', { class: 't', text: 'The code is for the event picked at the top. Copy it again for another event, or after a new check-in key.' }));
  }

  // The Tenno Runway name in the top bar opens the start page (join with another code, switch or start an organization).
  function addBrand() {
    const was = document.querySelector('header .brand');
    if (!was || was.dataset.wf) return;
    // A real link, so Ctrl + click, the middle button and "Open in new tab" work: that tab can use another access.
    const b = el('a', { class: 'brand', 'data-wf': '1', href: location.pathname + WELCOME, title: 'Start page', text: was.textContent });
    b.addEventListener('click', e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; e.preventDefault(); openStart(true) });
    was.replaceWith(b);
  }

  function boot() {
    document.body.classList.add('hosted');
    if (!configured) return gate('setup');
    if (SIGN) return joinPage();
    if (!KEY) return openStart(false);
    if (!VIEW) { addMine(); addBrand(); if (location.hash === WELCOME) gate('start') }  // the app still loads behind it, for "Back to the app"
    loop();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
})();
