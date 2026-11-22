/* test-agents-local-20261122.mjs — agents-local.js (what this browser knows about its agents), on a FAKE storage.
 * CHECKS: (1) one agent per block is found, corrupt records skipped; (2) NOTHING returned carries a stored key (3 keys, with and without
 *   0x); (3) the four statuses, with a fresh / stale / absent page mark; (4) trades today restart on a new UTC day; (5) the log: one
 *   decision per hour (upsert), one trade per hash, caps 48 / 48 / 40, sanitised on read; (6) a storage that refuses to write answers
 *   false and removes nothing; (7) the module never writes or removes a wallet record; (8) it imports nothing.
 * MUTANTS (run by hand in a temp copy, results in the report): spreading the record in listLocalAgents, dropping the upsert, dropping a cap.
 *   `node test-agents-local-20261122.mjs <path to another agents-local.js>` runs this bench on a mutant.
 * DOES NOT PROVE: a browser's localStorage, the agent page that writes these records (test-agent-page). */
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const ICI = dirname(fileURLToPath(import.meta.url));
const cible = process.argv[2] ? resolve(process.argv[2]) : join(ICI, 'agents-local.js');
const L = await import(pathToFileURL(cible).href);

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const adr = (i) => '0x' + i.toString(16).padStart(40, '0');
const h64 = (i) => '0x' + i.toString(16).padStart(64, '0');
function fauxStockage(plein = () => false) {
  const m = new Map(), appels = [];
  return { m, appels, get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null),
    removeItem: (k) => { appels.push(['removeItem', k]); m.delete(k); },
    setItem: (k, v) => { appels.push(['setItem', k]); if (plein()) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } m.set(k, String(v)); } };
}
const NOW = Date.UTC(2026, 10, 22, 12, 0, 0), JOUR = '2026-11-22';
const CLES = [h64(0xa11ce), '0x' + 'b7'.repeat(32), '0x' + 'c0ffee'.repeat(10) + 'abcd'];
const B = [adr(0x101), adr(0x102), adr(0x103), adr(0x104)];
const W = [adr(0xa1), adr(0xa2), adr(0xa3), adr(0xa4)], OWNER = adr(0xfeed);
const fiche = (i, x = {}) => ({ v: 1, block: B[i], key: CLES[i % 3], address: W[i], owner: OWNER, running: false, day: JOUR, today: 2, traded: [adr(0x777)], couts: {}, caps: { parTrade: 5, tradesParJour: 4, volume24h: 20, stopPertePct: 15 }, created: NOW - 1000 * (i + 1), baseUsd: 3, ...x });
const poser = (s, i, x) => s.m.set(L.KEY_PREFIX + B[i], JSON.stringify(fiche(i, x)));

/* (1) (2) (3) */
{
  const s = fauxStockage();
  poser(s, 0, { running: true });                    /* running, page open */
  poser(s, 1, { running: true });                    /* running, page closed */
  poser(s, 2, { running: false, stopPerte: { at: 1, valeur: 2 } }); /* stopped by its loss limit */
  poser(s, 3, { owner: null, running: false });      /* never funded */
  s.m.set(L.BEAT_PREFIX + B[0], String(NOW - 20000));
  s.m.set(L.BEAT_PREFIX + B[1], String(NOW - L.TAB_OPEN_MS - 1));
  /* corrupt or foreign records, all skipped */
  s.m.set(L.KEY_PREFIX + adr(0x201), '{not json');
  s.m.set(L.KEY_PREFIX + adr(0x202), JSON.stringify({ key: 'nope', address: adr(1) }));
  s.m.set(L.KEY_PREFIX + adr(0x203), JSON.stringify({ key: CLES[0], address: '0xZZ' }));
  s.m.set(L.KEY_PREFIX + 'not-an-address', JSON.stringify(fiche(0)));
  s.m.set('tb-reglages', '{}');
  L.recordDecision(s, B[0], W[0], { tick: 10, at: NOW - 5000, action: 'buy', token: adr(0x777), sym: 'NVDAc', why: 'buys NVDAc', outcome: 'traded', tx: h64(0xbeef) });
  const avant = s.appels.length;
  const l = L.listLocalAgents(s, NOW);
  t('(1) 4 agents on 4 blocks are found; the corrupt and foreign records are skipped', l.length === 4 && l.every((x, i) => B.includes(x.block)) && new Set(l.map((x) => x.block)).size === 4, JSON.stringify(l.map((x) => x.block)));
  const tout = JSON.stringify(l).toLowerCase();
  const fuites = CLES.filter((k) => tout.includes(k) || tout.includes(k.slice(2)));
  t('(2) nothing returned carries a stored key — 3 keys, with or without 0x', fuites.length === 0 && !l.some((x) => 'key' in x), fuites.join(' '));
  t('(2) each agent is a NEW object with exactly the contract\'s fields', l.every((x) => Object.keys(x).sort().join() === ['address', 'baseUsd', 'block', 'caps', 'created', 'decisions', 'events', 'funded', 'lastDecision', 'owner', 'running', 'status', 'stoppedByLoss', 'tabOpen', 'tradesToday', 'traded', 'trades'].sort().join()));
  const par = Object.fromEntries(l.map((x) => [x.block, x]));
  t('(3) trading = running with a page mark younger than 150 s; paused = running with a stale mark; stopped; not funded',
    par[B[0]].status === 'trading' && par[B[0]].tabOpen === true && par[B[1]].status === 'paused' && par[B[1]].tabOpen === false && par[B[2]].status === 'stopped' && par[B[2]].stoppedByLoss === true && par[B[3]].status === 'not funded' && par[B[3]].funded === false,
    JSON.stringify(l.map((x) => x.status)));
  t('(3) the order: trading, paused, stopped, not funded', l.map((x) => x.status).join() === 'trading,paused,stopped,not funded');
  s.m.delete(L.BEAT_PREFIX + B[0]);
  t('(3) no page mark at all: running is "paused" (its page is closed)', L.listLocalAgents(s, NOW).find((x) => x.block === B[0]).status === 'paused');
  t('(1) the last decision and the saved log come with the agent', par[B[0]].lastDecision && par[B[0]].lastDecision.tx === h64(0xbeef) && par[B[0]].decisions.length === 1 && par[B[1]].lastDecision === null);
  t('(7) listing writes nothing and removes nothing', s.appels.length === avant);
  /* (4) */
  t('(4) trades today: 2 today, 0 on the next UTC day', par[B[0]].tradesToday === 2 && L.listLocalAgents(s, NOW + 86400000)[0].tradesToday === 0);
  /* same status: the most recently created first */
  const s2 = fauxStockage(); poser(s2, 0, { created: 100 }); poser(s2, 1, { created: 900 }); poser(s2, 2, { created: 500 });
  t('(1) inside a status: created most recently first', L.listLocalAgents(s2, NOW).map((x) => x.created).join() === '900,500,100');
  /* another wallet's log left on the same block is not shown under this agent */
  const s3 = fauxStockage(); poser(s3, 0); L.recordDecision(s3, B[0], adr(0xdead), { tick: 3, at: NOW, action: 'hold', token: null, why: 'x', outcome: 'no order', tx: null });
  t('(1) a log written by another wallet on the same block is not attributed to this agent', L.listLocalAgents(s3, NOW)[0].decisions.length === 0 && L.readLog(s3, B[0]).agent === adr(0xdead));
}
/* (5) the log */
{
  const s = fauxStockage(), b = B[0], a = W[0];
  const d = (tick, x = {}) => ({ tick, at: NOW + tick, action: 'hold', token: null, sym: null, why: 'waits', outcome: 'no order', tx: null, ...x });
  t('(5) an empty or absent log reads as empty arrays, never a throw', JSON.stringify(L.readLog(s, b)) === JSON.stringify({ v: 1, agent: null, decisions: [], trades: [], events: [] }) && L.readLog({ getItem() { throw new Error('x'); } }, b).decisions.length === 0 && L.readLog(s, 'nope').trades.length === 0);
  L.recordDecision(s, b, a, d(5, { why: 'first' }));
  L.recordDecision(s, b, a, d(5, { why: 'second', outcome: 'traded', tx: h64(1) }));
  const u = L.readLog(s, b);
  t('(5) one decision per hour: the second write of the same tick REPLACES the first', u.decisions.length === 1 && u.decisions[0].why === 'second' && u.decisions[0].outcome === 'traded' && u.agent === a, JSON.stringify(u.decisions));
  for (let k = 100; k < 160; k++) L.recordDecision(s, b, a, d(k));
  const c = L.readLog(s, b).decisions;
  t('(5) decisions are capped at 48, the oldest dropped, oldest first', c.length === 48 && c[0].tick === 112 && c[47].tick === 159, c.length + ' kept, first ' + (c[0] && c[0].tick));
  const tr = (i, x = {}) => ({ tx: h64(1000 + i), at: NOW + i, tick: 7, side: 'buy', token: adr(0x777), sym: 'NVDAc', usdc: 1, ...x });
  t('(5) a trade is kept once per transaction hash', L.recordTrade(s, b, a, tr(1)) === true && L.recordTrade(s, b, a, tr(1, { usdc: 99 })) === false && L.readLog(s, b).trades.length === 1 && L.readLog(s, b).trades[0].usdc === 1);
  for (let i = 2; i < 70; i++) L.recordTrade(s, b, a, tr(i));
  const tt = L.readLog(s, b).trades;
  t('(5) trades are capped at 48', tt.length === 48 && tt[47].tx === h64(1069), String(tt.length));
  t('(5) …in what is STORED too, right after the write', JSON.parse(s.m.get(L.LOG_PREFIX + b)).trades.length === 48, String(JSON.parse(s.m.get(L.LOG_PREFIX + b)).trades.length));
  for (let i = 0; i < 55; i++) L.recordEvent(s, b, a, { at: NOW + i, kind: 'started', text: 'e' + i, tx: null });
  const ev = L.readLog(s, b).events;
  t('(5) events are capped at 40', ev.length === 40 && ev[39].text === 'e54', String(ev.length));
  /* the caps hold in what is STORED (the reason for them: this site's storage is shared and can fill), not only in what is read back */
  const brut = JSON.parse(s.m.get(L.LOG_PREFIX + b));
  t('(5) the stored record itself never grows past 48 / 48 / 40', brut.decisions.length === 48 && brut.trades.length === 48 && brut.events.length === 40, [brut.decisions.length, brut.trades.length, brut.events.length].join(' / '));
  t('(5) the caps are the contract\'s', L.LOG_MAX.decisions === 48 && L.LOG_MAX.trades === 48 && L.LOG_MAX.events === 40 && L.TAB_OPEN_MS === 150000 && L.KEY_PREFIX === 'block-agent-v1-' && L.LOG_PREFIX === 'block-agent-log-v1-' && L.BEAT_PREFIX === 'block-agent-beat-v1-');
  /* refused entries */
  t('(5) a malformed entry is refused (bad tick, unknown outcome, bad hash, unknown side or kind, bad agent)',
    !L.recordDecision(s, b, a, d(1.5)) && !L.recordDecision(s, b, a, d(2, { outcome: 'won' })) && !L.recordTrade(s, b, a, tr(900, { tx: '0x12' })) && !L.recordTrade(s, b, a, tr(901, { side: 'swap' }))
    && !L.recordEvent(s, b, a, { at: NOW, kind: 'hacked', text: 'x' }) && !L.recordDecision(s, b, 'nobody', d(3)) && !L.recordDecision(s, 'nope', a, d(3)));
  /* sanitised on read: a hand-edited log */
  const s2 = fauxStockage();
  s2.m.set(L.LOG_PREFIX + b, JSON.stringify({ v: 1, agent: a, key: CLES[0], decisions: [d(1, { why: 'x'.repeat(500), sym: 'S'.repeat(40), action: 'A'.repeat(60), token: 'javascript:alert(1)', tx: 'http://evil', extra: CLES[1] }), 'junk', null, d(2, { why: 'line\nbreak\u0007' })],
    trades: { not: 'an array' }, events: [{ at: NOW, kind: 'started', text: 't'.repeat(999), tx: h64(5).toUpperCase().replace('0X', '0x') }] }));
  const r = L.readLog(s2, b);
  t('(5) read back sanitised: strings cut (why 200, sym 16, action 20), a non-address token and a non-hash tx become null, junk dropped, unknown fields dropped',
    r.decisions.length === 2 && r.decisions[0].why.length === 200 && r.decisions[0].sym.length === 16 && r.decisions[0].action.length === 20 && r.decisions[0].token === null && r.decisions[0].tx === null
    && !('extra' in r.decisions[0]) && !('key' in r) && r.decisions[1].why === 'line break ' && r.trades.length === 0 && r.events[0].text.length === 200 && r.events[0].tx === h64(5), JSON.stringify(r).slice(0, 300));
  t('(5) the page mark is the time given, as text', L.writeBeat(s, b, NOW) === true && s.m.get(L.BEAT_PREFIX + b) === String(NOW) && L.writeBeat(s, 'nope', NOW) === false && L.writeBeat(s, b, NaN) === false);
}
/* (6) (7) a storage that refuses to write */
{
  let plein = false; const s = fauxStockage(() => plein); poser(s, 0);
  L.recordDecision(s, B[0], W[0], { tick: 1, at: NOW, action: 'hold', token: null, why: 'kept', outcome: 'no order', tx: null });
  const cles = [...s.m.keys()].sort().join(), fiche0 = s.m.get(L.KEY_PREFIX + B[0]);
  plein = true;
  const r = [L.recordDecision(s, B[0], W[0], { tick: 2, at: NOW, action: 'hold', token: null, why: 'lost', outcome: 'no order', tx: null }),
    L.recordTrade(s, B[0], W[0], { tx: h64(9), at: NOW, tick: 2, side: 'sell', token: adr(0x777), sym: null, usdc: null }),
    L.recordEvent(s, B[0], W[0], { at: NOW, kind: 'stopped', text: 'stopped', tx: null }), L.writeBeat(s, B[0], NOW)];
  t('(6) a full storage: every write answers false, nothing is thrown', r.every((x) => x === false), JSON.stringify(r));
  t('(6) …and nothing is removed: the same keys, the wallet record byte for byte, the earlier log intact', [...s.m.keys()].sort().join() === cles && s.m.get(L.KEY_PREFIX + B[0]) === fiche0 && L.readLog(s, B[0]).decisions[0].why === 'kept' && !s.appels.some((x) => x[0] === 'removeItem'));
  const surFiche = s.appels.filter(([, k]) => /^block-agent-v1-/.test(k));
  t('(7) the module never calls setItem / removeItem on a wallet record (block-agent-v1-…)', surFiche.length === 0 && s.appels.length > 0, JSON.stringify(surFiche));
}
/* (9) 2026-11-22 — THE OWNER'S PACE (one decision every 1 to 60 minutes): the decision's key is the MINUTE its slot began (agent-bloc.js
 *   creneau, the function the agent page uses), so the log keeps one decision per slot at every pace, in time order, and the newest
 *   stays the last one when the owner slows the pace down. Then a MUTANT of agents-local.js (the upsert dropped), shown red. */
{
  const { creneau } = await import(pathToFileURL(join(ICI, 'agent-bloc.js')).href);
  const T0 = Date.UTC(2026, 10, 22, 16, 0, 0);
  const pace = (M) => {
    const s = fauxStockage(), b = B[0], a = W[0]; poser(s, 0, { running: true });
    const dec = (ms, pas, x = {}) => ({ tick: creneau(ms, pas).tick, at: ms, action: 'hold', token: null, sym: null, why: 'waits', outcome: 'no order', tx: null, ...x });
    /* yesterday's page: two decisions keyed by the HOUR number */
    M.recordDecision(s, b, a, { ...dec(T0 - 7200000, 60), tick: Math.floor((T0 - 7200000) / 3600000), why: 'old hour key 1' });
    M.recordDecision(s, b, a, { ...dec(T0 - 3600000, 60), tick: Math.floor((T0 - 3600000) / 3600000), why: 'old hour key 2' });
    /* a 1-minute pace: 10 decisions, one a minute; the 4th is written twice (its outcome comes later) */
    for (let k = 0; k < 10; k++) M.recordDecision(s, b, a, dec(T0 + k * 60000 + 5000, 1, { why: 'minute ' + k }));
    M.recordDecision(s, b, a, dec(T0 + 3 * 60000 + 40000, 1, { why: 'minute 3 done', outcome: 'traded', tx: h64(0x33) }));
    const d1 = M.readLog(s, b).decisions;
    /* the owner slows down to 15 minutes, then to an hour */
    M.recordDecision(s, b, a, dec(T0 + 16 * 60000, 15, { why: 'quarter' }));
    M.recordDecision(s, b, a, dec(T0 + 61 * 60000, 60, { why: 'hour' }));
    const d2 = M.readLog(s, b).decisions, liste = M.listLocalAgents(s, T0 + 62 * 60000)[0];
    /* 60 more minutes at a 1-minute pace: the cap holds, the newest are the ones kept */
    for (let k = 0; k < 60; k++) M.recordDecision(s, b, a, dec(T0 + (120 + k) * 60000, 1, { why: 'late ' + k }));
    const d3 = M.readLog(s, b).decisions;
    return {
      uneParMinute: d1.length === 12 && d1.filter((x) => /^minute/.test(x.why)).length === 10 && new Set(d1.map((x) => x.tick)).size === 12,
      memeCreneauRemplace: d1.filter((x) => x.tick === creneau(T0 + 3 * 60000, 1).tick).length === 1 && d1.find((x) => x.tick === creneau(T0 + 3 * 60000, 1).tick).why === 'minute 3 done' && d1.find((x) => x.tick === creneau(T0 + 3 * 60000, 1).tick).outcome === 'traded',
      ordreDuTemps: d2.every((x, i) => i === 0 || (x.at > d2[i - 1].at && x.tick > d2[i - 1].tick)) && d2[0].why === 'old hour key 1' && d2[d2.length - 1].why === 'hour' && d2[d2.length - 2].why === 'quarter',
      laPlusRecenteResteLaDerniere: liste.lastDecision.why === 'hour' && liste.decisions.length === 14,
      plafondGardeLesNeuves: d3.length === M.LOG_MAX.decisions && d3[d3.length - 1].why === 'late 59' && d3[0].why === 'late 12' && !d3.some((x) => /old hour|minute|quarter|^hour$/.test(x.why)),
    };
  };
  const v0 = pace(L);
  for (const [k, v] of Object.entries(v0)) t('(9) ' + k, v === true, JSON.stringify(v0));
  if (!process.argv[2]) {
    const { writeFileSync, mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const src = readFileSync(cible, 'utf8'), dir = mkdtempSync(join(tmpdir(), 'agents-local-mut-'));
    const mutants = [
      ['the upsert is dropped (a slot written twice is kept twice)', 'const autres = o.log.decisions.filter((x) => x.tick !== d.tick);', 'const autres = o.log.decisions;', ['uneParMinute', 'memeCreneauRemplace']],
      ['the decisions are not kept in key order', '[...autres, d].sort((p, q) => p.tick - q.tick)', '[d, ...autres]', ['ordreDuTemps', 'laPlusRecenteResteLaDerniere', 'plafondGardeLesNeuves']],
      ['the cap keeps the OLDEST decisions', 'const last = (list, max) => (list.length > max ? list.slice(list.length - max) : list);', 'const last = (list, max) => (list.length > max ? list.slice(0, max) : list);', ['plafondGardeLesNeuves']],
    ];
    let n = 0;
    for (const [nom, de, vers, attendus] of mutants) {
      const mute = src.replace(de, vers), f = join(dir, 'm' + (n++) + '.mjs');
      let rouges = [], charge = true;
      if (mute !== src) { writeFileSync(f, mute); try { rouges = Object.entries(pace(await import(pathToFileURL(f).href))).filter(([, v]) => v !== true).map(([k]) => k); } catch (e) { charge = false; rouges = ['(did not run: ' + String(e.message).slice(0, 80) + ')']; } }
      console.log('      mutant "' + nom + '": ' + (mute === src ? 'NOT APPLIED' : !charge ? rouges[0] : rouges.length ? 'RED on ' + rouges.join(', ') : 'SURVIVED'));
      t('(9) mutant killed by its own checks — ' + nom, mute !== src && charge && attendus.every((k) => rouges.includes(k)), 'red on: ' + rouges.join(', '));
    }
  }
}
/* (8) */
{
  const src = readFileSync(cible, 'utf8');
  t('(8) the module imports nothing and touches no global storage, DOM or network', !/^\s*import\b/m.test(src) && !/\bimport\(/.test(src) && !/\b(localStorage|sessionStorage|document|window|fetch)\b/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')));
  /* 2026-11-23: a THIRD write, the v2 shadow ledger's, under its own prefix (SHADOW_PREFIX) — still none under the wallet prefix */
  t('(8) no removeItem and no write under the wallet prefix in its source', !/removeItem/.test(src) && (src.match(/setItem\(/g) || []).length === 3 && /setItem\(LOG_PREFIX \+ b,/.test(src) && /setItem\(BEAT_PREFIX \+ b,/.test(src)
    && /setItem\(SHADOW_PREFIX \+ b,/.test(src) && !/setItem\(KEY_PREFIX/.test(src) && /SHADOW_PREFIX = 'block-agent-shadow-v2-'/.test(src));
}
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
