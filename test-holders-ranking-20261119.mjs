/* test-holders-ranking-20261119.mjs — Wallet > Holders > Ranking (owner 2026-11-19: "un sous-onglet classement avec le block le plus aimé
 *   parmi les blocks du holders vault"). AFFIRME, by EXECUTION:
 *   - holders-ranking.js buildHoldersRanking on fixtures: eligible vs not (no lock, lock under the minimum, exit requested, date passed,
 *     team wallet, unknown creator), the creator's own hearts not counted, this week vs all time (live contract + current epoch only),
 *     ties (burned, then the earlier first heart — never the address), top 10, an index not at the head = no list ("still reading");
 *   - points.js lockActifDe = TBlockLock.activeLockedOf's rule (strict date, exit request, top-up clears it, withdraw);
 *   - the REAL route block of serveur-web.js (/api/holders-ranking), extracted and run with fake indexes / req / res: GET only, 60 / min
 *     per IP, the answer names blocks and never a creator, incomplete = complete:false; lireChaineClassement (extracted) with a fake node:
 *     values read once a minute, a failed read = null, never a typed number;
 *   - mutants on the module, points.js and the route: each must turn this test red.
 * NE PROUVE PAS: the live answer (the real indexes and Hearts.minHold on Base) — check /api/holders-ranking after a deploy. */
import { indexEol, finEol, incluEol } from './eol.mjs'; /* 2026-12-04: CRLF-proof anchors (test-tests-portables) */
import { readFileSync } from 'node:fs';

const SRV = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); /* 2026-12-04: CRLF checkout (Phil's box) */
const MOD = readFileSync(new URL('./holders-ranking.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); /* 2026-12-04: CRLF checkout (Phil's box) */
const PTS = readFileSync(new URL('./points.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); /* 2026-12-04: CRLF checkout (Phil's box) */
const dataUrl = (src) => 'data:text/javascript;base64,' + Buffer.from(src).toString('base64');

const A = (n) => '0x' + n.toString(16).padStart(40, '0');
const LIVE = A(0xbeef), OLD = A(0xdead);
const C1 = A(0xc1), C2 = A(0xc2), C3 = A(0xc3), C4 = A(0xc4), C5 = A(0xc5), TEAM = A(0x7ea), FAN = A(0xf1), FAN2 = A(0xf2);
const B = Object.fromEntries(['b1', 'b2', 'b3', 'b4', 'b5', 'bt', 'bx', 'b1b'].map((k, i) => [k, A(0xb000 + i)]));
const CREATOR = new Map([[B.b1, C1], [B.b1b, C1], [B.b2, C2], [B.b3, C3], [B.b4, C4], [B.b5, C5], [B.bt, TEAM]]); /* bx: creator unknown */
const E18 = 10n ** 18n, MIN = 1000n * E18, NOW = 1_800_000_000;
let n = 0;
const heart = (bloc, liker, likes, burned, { epoch = 7, contrat = LIVE, blockNumber = 100 + n } = {}) => ({ bloc, liker, likes: BigInt(likes), burned: BigInt(burned) * E18, epoch, contrat, blockNumber, index: n++, tx: '0x' + n });
const lockEv = (holder, type, extra, blockNumber, i = 0) => ({ holder, type, blockNumber, i, ...extra });
const LOCKS = [
  lockEv(C1, 'Locked', { total: String(5000n * E18), unlockAt: NOW + 86400 }, 10),
  lockEv(C2, 'Locked', { total: String(MIN), unlockAt: NOW + 86400 }, 11),              /* exactly the minimum: eligible */
  lockEv(C3, 'Locked', { total: String(MIN - 1n), unlockAt: NOW + 86400 }, 12),         /* 1 wei under: not eligible */
  lockEv(C4, 'Locked', { total: String(9000n * E18), unlockAt: NOW + 86400 }, 13),
  lockEv(C4, 'WithdrawRequested', { withdrawableAt: NOW + 99 }, 14),                    /* exit requested: not eligible */
  lockEv(C5, 'Locked', { total: String(9000n * E18), unlockAt: NOW }, 15),              /* date = now: not active (strict <) */
  lockEv(TEAM, 'Locked', { total: String(9e9) + '000000000000000000', unlockAt: NOW + 86400 }, 16), /* the team: never counted */
];

function fixtures() {
  n = 0;
  return [
    heart(B.b1, FAN, 3, 300),                                                               /* b1: 3 received (own hearts now count: tested apart) */
    heart(B.b2, FAN, 2, 200), heart(B.b2, FAN2, 1, 100),                                   /* b2: 3 received, same burned as b1 -> b1 first (earlier) */
    heart(B.b1b, FAN, 3, 400, { epoch: 6 }),                                               /* C1's 2nd block: 3, more burned, last week only */
    heart(B.b3, FAN, 40, 4000), heart(B.b4, FAN, 40, 4000), heart(B.b5, FAN, 40, 4000), heart(B.bt, FAN, 40, 4000),
    heart(B.bx, FAN, 40, 4000),                                                            /* creator unknown */
    heart(B.b2, FAN, 5, 500, { contrat: OLD, epoch: 7 }),                                  /* the first hearts contract: all time only */
  ];
}

let ok = 0, ko = 0;
const t = (m, c) => { if (c) ok++; else { ko++; console.log('KO', m); } };

async function verifier(mod, pts, srv) {
  const out = []; out.checks = 0;
  const T = (m, c) => { out.checks++; if (!c) out.push(m); };
  const HR = await import(dataUrl(mod));
  const P = await import(dataUrl(pts));
  const byHolder = new Map(); for (const e of LOCKS) { const l = byHolder.get(e.holder) || []; l.push(e); byHolder.set(e.holder, l); }
  const activeLockOf = (h) => P.lockActifDe(byHolder.get(h) || [], NOW);
  const base = { creatorOf: (b) => CREATOR.get(b) || null, activeLockOf, minHold: MIN, currentEpoch: 7, liveHearts: LIVE, privateWallets: new Set([TEAM]), heartsComplete: true, lockComplete: true };

  /* lockActifDe = activeLockedOf */
  T('lock: active amount', P.lockActifDe(byHolder.get(C1), NOW) === 5000n * E18);
  T('lock: exit requested = 0', P.lockActifDe(byHolder.get(C4), NOW) === 0n);
  T('lock: date reached = 0 (strict)', P.lockActifDe(byHolder.get(C5), NOW) === 0n && P.lockActifDe(byHolder.get(C5), NOW - 1) === 9000n * E18);
  T('lock: a top-up clears an exit request', P.lockActifDe([...byHolder.get(C4), lockEv(C4, 'Locked', { added: '1', total: String(9001n * E18), unlockAt: NOW + 50 }, 20)], NOW) === 9001n * E18);
  T('lock: withdrawn = 0', P.lockActifDe([...byHolder.get(C1), lockEv(C1, 'WithdrawRequested', {}, 30), lockEv(C1, 'Withdrawn', { amount: '1' }, 31)], NOW) === 0n);
  T('lock: order by block then log index, not array order', P.lockActifDe([lockEv(C1, 'WithdrawRequested', {}, 30, 1), lockEv(C1, 'Locked', { total: '5', unlockAt: NOW + 9 }, 30, 0)], NOW) === 0n);
  T('lock: no event = 0', P.lockActifDe([], NOW) === 0n);

  const r = HR.buildHoldersRanking({ ...base, hearts: fixtures() });
  const all = (r.allTime || []).map((e) => e.block), week = (r.week || []).map((e) => e.block);
  T('complete when both indexes are at the head and the minimum is read', r.complete === true && r.minHold === MIN && r.epoch === 7);
  T('all time: only eligible creators (C1 x2, C2), ranked', all.join() === [B.b2, B.b1b, B.b1].join());
  T('all time: b2 = 3 live + 5 on the first contract = 8 hearts, 800 TBLOCK', r.allTime[0].hearts === 8n && r.allTime[0].burned === 800n * E18 && r.allTime[0].rank === 1);
  T('tie on hearts: more TBLOCK burned first (b1b 400 before b1 300)', r.allTime[1].block === B.b1b && r.allTime[2].block === B.b1 && r.allTime[2].hearts === 3n);
  /* 2026-11-19 (owner, same rule as the contest): a creator's own hearts COUNT */
  { const r2 = HR.buildHoldersRanking({ ...base, hearts: [...fixtures(), heart(B.b1, C1, 50, 5000)] });
    T('the creator\'s own hearts count (b1 = 3 + 50 = 53, first)', r2.allTime.find((e) => e.block === B.b1).hearts === 53n && r2.allTime[0].block === B.b1); }
  T('lock under the minimum / exit requested / date passed / team: not ranked', ![B.b3, B.b4, B.b5, B.bt].some((b) => all.includes(b) || week.includes(b)));
  T('unknown creator: not ranked, counted', !all.includes(B.bx) && r.unindexedBlocks === 1);
  T('this week: live contract, current epoch only (b1b last week, b2 old contract out)', week.join() === [B.b1, B.b2].join() && r.week[1].hearts === 3n);
  T('tie on hearts AND burned: the earlier first heart wins (b1 before b2), never the address', r.week[0].block === B.b1 && r.week[0].burned === r.week[1].burned);
  {
    const swapped = HR.buildHoldersRanking({ ...base, hearts: fixtures().reverse().map((h, i) => ({ ...h })) });
    T('tie order does not depend on the array order', swapped.week.map((e) => e.block).join() === week.join());
  }
  { const s = JSON.stringify(r, (k, v) => (typeof v === 'bigint' ? String(v) : v)).toLowerCase();
    T('the answer names blocks, never a creator', s.includes(B.b2) && ![C1, C2, C3, C4, C5, TEAM].some((w) => s.includes(w))); }
  {
    n = 0; const many = Array.from({ length: 14 }, (_, i) => heart(A(0xa000 + i), FAN, i + 1, i + 1));
    const r2 = HR.buildHoldersRanking({ ...base, creatorOf: () => C1, hearts: many });
    T('top 10 at most, best first', r2.allTime.length === 10 && r2.allTime[0].hearts === 14n && r2.allTime[9].rank === 10);
  }
  for (const [k, v] of [['heartsComplete', false], ['lockComplete', false], ['minHold', null]]) {
    const r3 = HR.buildHoldersRanking({ ...base, hearts: fixtures(), [k]: v });
    T('incomplete (' + k + '): no list, never a fake 0', r3.complete === false && r3.allTime === null && r3.week === null);
    T('incomplete (' + k + '): the page says still reading', HR.rankingLines({ ok: true, ...r3 }, 'allTime', String)[0].v.startsWith('still reading'));
  }
  {
    const r4 = HR.buildHoldersRanking({ ...base, hearts: fixtures(), currentEpoch: null });
    T('week not read: no week list, all time still served', r4.week === null && r4.allTime.length === 3);
    T('week not read: said', HR.rankingLines({ ok: true, ...r4 }, 'week', String)[0].v === 'the week was not read just now');
  }
  {
    const r5 = HR.buildHoldersRanking({ ...base, hearts: fixtures(), minHold: 0n, activeLockOf: () => 0n });
    T('minimum 0: still needs a lock above 0', r5.complete === true && r5.allTime.length === 0);
    T('complete and empty: says so', HR.rankingLines({ ok: true, ...r5 }, 'week', String)[0].v === 'no heart on a holder’s block this week yet');
  }
  {
    const j = JSON.parse(JSON.stringify({ ok: true, ...r }, (k, v) => (typeof v === 'bigint' ? String(v) : v)));
    const l = HR.rankingLines(j, 'allTime', (b) => (b === B.b2 ? 'FOO' : 'X'));
    T('page lines: name, hearts, burned, the block to open', l[0].k === '#1 FOO' && l[0].v === '8 hearts · 800 TBLOCK burned' && l[0].bloc === B.b2);
    T('page lines: unindexed blocks said under all time', l[l.length - 1].k === 'Not ranked yet' && /^1 hearted block/.test(l[l.length - 1].v));
    T('page lines: not read', HR.rankingLines(null, 'week', String)[0].v === 'not read just now');
    T('rule says the minimum read', HR.rankingRule(j) === 'Blocks whose creator has at least 1,000 TBLOCK locked right now, ranked by hearts received.');
  }

  /* the REAL route block, executed */
  const debut = srv.indexOf("  if (chemin === '/api/holders-ranking') {"), fin = srv.indexOf("  if (chemin === '/api/rpc') {", debut);
  T('route block found', debut > 0 && fin > debut);
  const lireDeb = srv.indexOf('const CLASSEMENT_HOLDERS = '), lireFin = indexEol(srv, '\nlet faitsDepuis = null;', lireDeb);
  T('chain reader found', lireDeb > 0 && lireFin > lireDeb);
  if (debut > 0 && fin > debut && lireDeb > 0) {
    const coeur = srv.slice(debut, fin), lecteur = srv.slice(lireDeb, lireFin);
    const fab = new Function('ctx', 'const { EP_PACK, rpcCoeurs } = ctx;\n' + lecteur + '\nreturn { CLASSEMENT_HOLDERS, lireChaineClassement };');
    const route = new Function('ctx', 'const { chemin, req, res, ipClient, resoudreCreateursCoeurs, CLASSEMENT_HOLDERS, lireChaineClassement, COEURS, POINTS, EP_PACK, buildHoldersRanking, createurParBlock, lockActifDe, WALLETS_PRIVES, lignesNomsTrending, faitsCreation } = ctx;\nreturn (() => {\n' + coeur + '\n})();');
    const word = (hex) => BigInt(hex);
    let appels = 0, panne = false;
    const EP_PACK = { HEARTS: LIVE, word, VIEW: { minHold: () => ({ to: LIVE, data: '0xmin' }), currentEpoch: () => ({ to: LIVE, data: '0xep' }) } };
    const rpcCoeurs = async (m, [call]) => { appels++; if (panne) throw new Error('429'); return call.data === '0xmin' ? '0x' + MIN.toString(16) : '0x7'; };
    const lc = fab({ EP_PACK, rpcCoeurs });
    const idx = (complet, etat) => ({ complet: () => complet, etat });
    let ctxKicks = 0;
    const ctxDe = (over = {}) => ({ chemin: '/api/holders-ranking', req: { method: 'GET', url: '/api/holders-ranking' }, ipClient: () => over.ip || '1.1.1.1', ...lc, EP_PACK,
      COEURS: { index: { ...idx(true, { prochain: 501 }), coeurs: fixtures } }, POINTS: { index: { ...idx(true, { prochain: 401 }), recs: () => LOCKS } },
      resoudreCreateursCoeurs: async () => { ctxKicks++; return 0; }, buildHoldersRanking: HR.buildHoldersRanking, createurParBlock: CREATOR, lockActifDe: (evs) => P.lockActifDe(evs, NOW), WALLETS_PRIVES: new Set([TEAM]),
      lignesNomsTrending: { lignes: [{ adr: B.b2, sym: 'FOO' }] }, faitsCreation: new Map([[B.b1, { symbole: 'BAR' }]]), ...over });
    const appeler = (over) => new Promise((ok) => { const res = { code: 0, h: null, writeHead(c, h) { this.code = c; this.h = h; }, end(b) { ok({ code: this.code, h: this.h, corps: JSON.parse(b) }); } }; route({ ...ctxDe(over), res }); });
    const a = await appeler();
    T('route: 200, ok, complete, no-store', a.code === 200 && a.corps.ok === true && a.corps.complete === true && a.h['cache-control'] === 'no-store');
    T('route: all time = b2, b1b, b1 with symbols read', a.corps.allTime.map((e) => e.block).join() === [B.b2, B.b1b, B.b1].join() && a.corps.symboles[B.b2] === 'FOO' && a.corps.symboles[B.b1] === 'BAR');
    T('route: amounts as decimal strings', a.corps.allTime[0].hearts === '8' && a.corps.allTime[0].burned === String(800n * E18) && a.corps.minHold === String(MIN));
    T('route: this week read from currentEpoch (7)', a.corps.epoch === 7 && a.corps.week.map((e) => e.block).join() === [B.b1, B.b2].join());
    T('route: says how far each index read', a.corps.lusJusqua.hearts === 500 && a.corps.lusJusqua.lock === 400);
    T('route: never a creator wallet in the answer', ![C1, C2, C3, C4, C5, TEAM].some((w) => JSON.stringify(a.corps).toLowerCase().includes(w.slice(2))));
    const avant = appels; await appeler(); await appeler();
    T('route: the chain values are read once a minute, not per call', appels === avant);
    T('route: each call kicks the creator resolution of unresolved hearted blocks (ranking v2)', ctxKicks >= 3);
    const b = await appeler({ POINTS: { index: { ...idx(false, { prochain: 50 }), recs: () => [] } } });
    T('route: lock index not at the head = complete:false, no list', b.corps.ok === true && b.corps.complete === false && b.corps.allTime === null && b.corps.reading.lock === true);
    const c = await appeler({ COEURS: { index: { ...idx(false, { prochain: 50 }), coeurs: () => [] } } });
    T('route: hearts index not at the head = complete:false', c.corps.complete === false && c.corps.reading.hearts === true);
    const d = await appeler({ req: { method: 'POST', url: '/api/holders-ranking' } });
    T('route: GET only', d.code === 405);
    const e = await appeler({ COEURS: { index: null } });
    T('route: no hearts index = not ok, no list', e.corps.ok === false && !('allTime' in e.corps));
    let dernier = null; for (let k = 0; k < 61; k++) dernier = await appeler({ ip: '9.9.9.9' });
    T('route: 60 / min per IP, then 429', dernier.code === 429);
    /* a node that fails: null, never a typed number */
    const lc2 = fab({ EP_PACK, rpcCoeurs: async () => { throw new Error('429'); } });
    const ch = await lc2.lireChaineClassement();
    T('chain reader: a failed read = null minimum and week', ch.minHold === null && ch.epoch === null);
    const f = await appeler({ ...lc2 });
    T('route: minimum not read = complete:false, "still reading"', f.corps.complete === false && f.corps.reading.minHold === true && HR.rankingLines(f.corps, 'allTime', String)[0].v.startsWith('still reading'));
  }
  return out;
}

const base = await verifier(MOD, PTS, SRV);
for (const m of base) t(m, false);
if (!base.length) ok += base.checks;

const MUT = [
  ['mod', 'l > 0n && l >= need', 'l >= need'],
  ['mod', 'l > 0n && l >= need', 'l > need'],
  ['mod', "privateWallets.has(c) ? 0n : big(activeLockOf(c))", 'big(activeLockOf(c))'],
  /* 2026-11-19: own hearts now count — the witness puts the old self-exclusion back and must turn red */
  ['mod', '    if (!creator || !eligible(low(creator))) continue;', '    if (!creator || !eligible(low(creator)) || low(h.liker) === low(creator)) continue;'],
  ['mod', "low(h.contrat) === live && Number(h.epoch) === ep", 'Number(h.epoch) === ep'],
  ['mod', "low(h.contrat) === live && Number(h.epoch) === ep", 'low(h.contrat) === live'],
  ['mod', '|| (b.burned > a.burned ? 1 : b.burned < a.burned ? -1 : 0)', ''],
  ['mod', '|| a.first[0] - b.first[0] || a.first[1] - b.first[1])', '|| (a.block < b.block ? 1 : -1))'],
  ['mod', 'if (reading.hearts || reading.lock || reading.minHold) return', 'if (reading.hearts) return'],
  ['mod', '.slice(0, max)', '.slice(0, max + 1)'],
  ['mod', 'if (!creatorOf(low(h.bloc))) unindexed.add', 'if (false) unindexed.add'],
  ['pts', "return !s.requested && Number(maintenant) < s.unlockAt ? s.amount : 0n;", 'return Number(maintenant) < s.unlockAt ? s.amount : 0n;'],
  ['pts', "return !s.requested && Number(maintenant) < s.unlockAt ? s.amount : 0n;", 'return !s.requested && Number(maintenant) <= s.unlockAt ? s.amount : 0n;'],
  ['pts', "[...evs].sort((a, b) => a.blockNumber - b.blockNumber || a.i - b.i)", '[...evs]'],
  ['srv', 'heartsComplete: COEURS.index.complet(), lockComplete: POINTS.index.complet()', 'heartsComplete: true, lockComplete: true'],
  ['srv', 'privateWallets: WALLETS_PRIVES,', 'privateWallets: new Set(),'],
  ['srv', 'if (nR > 60) {', 'if (nR > 600) {'],
  ['srv', "if (req.method !== 'GET') { rendreR(405, { ok: false, pourquoi: 'GET only' }); return; }\n    const ipR", "if (false) { rendreR(405, { ok: false, pourquoi: 'GET only' }); return; }\n    const ipR"],
  ['srv', 'currentEpoch: ch.epoch,', 'currentEpoch: null,'],
  ['srv', '(c.minHold !== null && c.epoch !== null && age < 60000) || age < 15000', 'true'],
  ['srv', "minHold: m.status === 'fulfilled' ? m.value : null", 'minHold: m.status === \'fulfilled\' ? m.value : 0n'],
];
let tues = 0;
for (const [f, a, b] of MUT) {
  const src = { mod: MOD, pts: PTS, srv: SRV }[f];
  if (src.split(a).length !== 2) { console.log('KO mutant anchor missing or not unique', f, a.slice(0, 60)); ko++; continue; }
  const m = src.replace(a, b);
  let r; try { r = await verifier(f === 'mod' ? m : MOD, f === 'pts' ? m : PTS, f === 'srv' ? m : SRV); } catch (e) { r = ['threw ' + e.message]; }
  if (r.length) tues++; else { ko++; console.log('KO mutant survives', f, a.slice(0, 60)); }
}
t('wiring: the module is served to the page', /'coeurs-fil\.js', 'holders-ranking\.js', 'lock\.js',/.test(SRV));
t('wiring: the route uses the REAL indexes and creator map', SRV.includes('hearts: COEURS.index.coeurs(), creatorOf: (b) => createurParBlock.get(b) || null,'));
console.log(ok + '/' + (ok + ko) + ' — ' + tues + '/' + MUT.length + ' mutants killed' + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
