/* test-spore-solo-20261130.mjs -- v1.5 SOLO (SPEC-spore-solo-20261130.md): the brain (soloTrend, decideSoloStep, decideSoloOpen), the
 *   keeper guard for the 3 solo calls, the selectors against the COMPILED ABIs (forge out), and the observe() decoding on the REAL R7 pools
 *   of a local Base fork (FORK_RPC, default http://127.0.0.1:8614; skipped and SAID if unreachable).
 * NE PROUVE PAS: a keeper round against a deployed v1.5 (the contracts are proven by forge-spore test/Solo.fork.t.sol). */
import { readFileSync } from 'node:fs';
import { spData, SP_SEL, soloTrend, decideSoloStep, decideSoloOpen, SOLO_MIN_BET, SOLO_MAX_HOLD, SOLO_WINDOWS, genome } from './spore.js';
import { verifierEnvoiSpore } from './spore-keeper.js';
import { selecteur } from './keccak.js';

let ok = 0, ko = 0;
const t = (name, cond) => { if (cond) ok++; else { ko++; console.log('KO', name); } };
const throws = (name, fn) => { try { fn(); ko++; console.log('KO (no throw)', name); } catch (_) { ok++; } };

/* 1. soloTrend: USDC token0 -> stock price = 1/1.0001^tick: a LOWER recent tick is a RISING stock */
const cum = (t6avg, t30avg) => { const c0 = 1000000000n; return [c0 - BigInt(t6avg * 21600), c0 - BigInt(t30avg * 1800), c0]; };
t('rising stock -> +', soloTrend(cum(1000, 980)) === 20);
t('falling stock -> -', soloTrend(cum(1000, 1015)) === -15);
t('flat -> 0', soloTrend(cum(500, 500)) === 0);
t('unread -> null', soloTrend([1n, null, 3n]) === null && soloTrend(null) === null && soloTrend([1n, 2n]) === null);

/* 2. decideSoloStep */
/* review 15: the desk's armed / holding flags drive it (the desk enforces the same rules on chain) */
const V = (o) => ({ status: 1, usdcBalance: 0n, stockBalance: 0n, nextTradeAt: 0n, nextReverseAt: 0n, armed: false, holding: false, ...o });
t('armed bet -> buy', decideSoloStep(V({ armed: true, usdcBalance: 1300000n }), 200).kind === 'buy');
t('armed bet inside the cooldown -> wait', decideSoloStep(V({ armed: true, usdcBalance: 1300000n, nextTradeAt: 3650n }), 200).kind === 'none');
t('holding before the hour -> none', decideSoloStep(V({ holding: true, stockBalance: 5n, nextReverseAt: 3700n, nextTradeAt: 3700n }), 3000).kind === 'none');
t('after the hour -> sell', decideSoloStep(V({ holding: true, stockBalance: 5n, nextReverseAt: 3700n, nextTradeAt: 3700n }), 3700).kind === 'sell');
t('sold (not armed, not holding, USDC in) -> close, never a second buy', decideSoloStep(V({ usdcBalance: 1299584n }), 9999).kind === 'close');
t('stock dust sent by anyone, not holding -> close (F4)', decideSoloStep(V({ stockBalance: 1n }), 9999).kind === 'close');
t('stopped while holding -> close', decideSoloStep(V({ status: 3, holding: true, stockBalance: 5n }), 0).kind === 'close');
t('armed but not running -> close (money back)', decideSoloStep(V({ status: 2, armed: true, usdcBalance: 1300000n }), 200).kind === 'close');
t('empty -> none', decideSoloStep(V({}), 0).kind === 'none');
t('armed dust -> close', decideSoloStep(V({ armed: true, usdcBalance: 999999n }), 200).kind === 'close');
/* review 16 M2: a holding bet the vault will not sell (e.g. a >10 % move) is closed 24 h after its buy, never before */
const H = (now) => decideSoloStep(V({ holding: true, stockBalance: 5n, boughtAt: 1000n, nextReverseAt: 99999999n, nextTradeAt: 99999999n }), now).kind;
t('holding 24 h - 1 s, unsellable -> none', H(1000 + 86400 - 1) === 'none');
t('holding 24 h, unsellable -> close', H(1000 + 86400) === 'close');

/* 3. decideSoloOpen: a follower (weather >= 0.5) buys the strongest riser, a contrarian the strongest dip */
/* genes are read from the HIGH bits (gene i = bits 240-16i): weather is gene 9 -> bits 96..111 */
const fol = 0xffffn << 96n, con = 1n << 200n;
t('test DNAs: follower weather 1, contrarian weather 0', genome(fol).weather === 1 && genome(con).weather === 0);
const B = (dna, solo) => ({ dna, asleep: false, grownCount: 3, pickCount: 3, cash: 5000000n,
  solo: { desk: '0x' + '1'.repeat(40), perBet: SOLO_MIN_BET, perDay: 3n * SOLO_MIN_BET, day: 0n, today: 0n, busy: false, ...solo } });
const T = [{ pair: 0, move: 12 }, { pair: 1, move: 30 }, { pair: 2, move: -40 }, { pair: 3, move: 5 }, { pair: 4, move: null }];
const now = 20000 * 86400;
t('follower -> strongest riser (pair 1)', decideSoloOpen(B(fol), { nowS: now, trends: T }).pair === 1);
t('contrarian -> strongest dip (pair 2)', decideSoloOpen(B(con), { nowS: now, trends: T }).pair === 2);
t('amount = perBet', decideSoloOpen(B(fol), { nowS: now, trends: T }).amount === SOLO_MIN_BET);
t('no clear trend -> none', decideSoloOpen(B(fol), { nowS: now, trends: [{ pair: 0, move: 9 }, { pair: 1, move: -9 }] }).kind === 'none');
t('busy -> none (one bet at a time)', decideSoloOpen(B(fol, { busy: true }), { nowS: now, trends: T }).kind === 'none');
t('off -> none', decideSoloOpen(B(fol, { perDay: 0n }), { nowS: now, trends: T }).kind === 'none');
t('no desk -> none', decideSoloOpen(B(fol, { desk: '0x' + '0'.repeat(40) }), { nowS: now, trends: T }).kind === 'none');
t('day limit reached today -> none', decideSoloOpen(B(fol, { day: 20000n, today: 3n * SOLO_MIN_BET }), { nowS: now, trends: T }).kind === 'none');
t('day limit of YESTERDAY does not count', decideSoloOpen(B(fol, { day: 19999n, today: 3n * SOLO_MIN_BET }), { nowS: now, trends: T }).kind === 'soloFund');
t('bet pot too small -> none', decideSoloOpen({ ...B(fol), cash: SOLO_MIN_BET - 1n }, { nowS: now, trends: T }).kind === 'none');
t('still growing -> none', decideSoloOpen({ ...B(fol), grownCount: 2 }, { nowS: now, trends: T }).kind === 'none');
t('asleep -> none', decideSoloOpen({ ...B(fol), asleep: true }, { nowS: now, trends: T }).kind === 'none');
t('perBet under 1.30 -> none', decideSoloOpen(B(fol, { perBet: SOLO_MIN_BET - 1n }), { nowS: now, trends: T }).kind === 'none');
/* fork rehearsal 30/11: the vault refuses |30 min - 6 h| > 100 ticks; the brain picked -291 and looped open / close */
const TS = [{ pair: 7, move: -291 }, { pair: 3, move: -45 }, { pair: 5, move: 150 }, { pair: 1, move: 60 }];
t('a move past 90 ticks is never picked (contrarian: -45, not -291)', decideSoloOpen(B(con), { nowS: now, trends: TS }).pair === 3);
t('a move past 90 ticks is never picked (follower: +60, not +150)', decideSoloOpen(B(fol), { nowS: now, trends: TS }).pair === 1);
t('exactly 90 is allowed, 91 is not', decideSoloOpen(B(fol), { nowS: now, trends: [{ pair: 0, move: 91 }, { pair: 1, move: 90 }] }).pair === 1);
const seulTrop = decideSoloOpen(B(con), { nowS: now, trends: [{ pair: 7, move: -291 }] });
t('only sharp moves -> none, and it says why', seulTrop.kind === 'none' && /too sharp/.test(seulTrop.why));
t('a paused pair is skipped (the next one is taken)', decideSoloOpen(B(con), { nowS: now, trends: TS, skip: new Set([3]) }).kind === 'none'
  && decideSoloOpen(B(con), { nowS: now, trends: [...TS, { pair: 9, move: -20 }], skip: new Set([3]) }).pair === 9);

/* 4. the keeper guard: only the 3 solo calls, to targets read from the chain, exactly as planned */
const body = '0x' + 'a'.repeat(40), desk = '0x' + 'd'.repeat(40), vault = '0x' + 'e'.repeat(40), stock = '0x' + 'f'.repeat(40);
const base = { chainId: 8453, value: 0n, gas: 300000n, maxFeePerGas: 1000000n };
const ctx = (prevu, solo = { desks: new Set([desk]) }) => ({ spores: new Set([body]), factory: '0x' + 'c'.repeat(40), chainId: 8453, prevu, solo });
const pt = { kind: 'soloBuy', desk, stock, minOut: 1290000n };
t('guard: planned buy passes', verifierEnvoiSpore({ ...base, to: desk, data: spData.soloBuy(stock, 1290000n) }, ctx(pt)) === true);
t('guard: planned sell passes', verifierEnvoiSpore({ ...base, to: desk, data: spData.soloSell(stock, 5n) }, ctx({ kind: 'soloSell', desk, stock, minOut: 5n })) === true);
throws('guard: trade through an unknown desk', () => verifierEnvoiSpore({ ...base, to: vault, data: spData.soloBuy(stock, 1290000n) }, ctx({ ...pt, desk: vault })));
throws('guard: minOut lowered', () => verifierEnvoiSpore({ ...base, to: desk, data: spData.soloBuy(stock, 0) }, ctx(pt)));
throws('guard: buy turned into sell', () => verifierEnvoiSpore({ ...base, to: desk, data: spData.soloSell(stock, 1290000n) }, ctx(pt)));
throws('guard: other stock', () => verifierEnvoiSpore({ ...base, to: desk, data: spData.soloBuy(vault, 1290000n) }, ctx(pt)));
throws('guard: no solo sets -> refused', () => verifierEnvoiSpore({ ...base, to: desk, data: spData.soloBuy(stock, 1290000n) }, ctx(pt, null)));
const pc = { kind: 'soloClose', desk, stock };
t('guard: planned close passes', verifierEnvoiSpore({ ...base, to: desk, data: spData.soloClose(stock) }, ctx(pc)) === true);
throws('guard: close to an unknown desk', () => verifierEnvoiSpore({ ...base, to: body, data: spData.soloClose(stock) }, ctx({ ...pc, desk: body })));
const pf = { kind: 'soloFund', body, pair: 1, amount: SOLO_MIN_BET };
t('guard: planned soloFund passes', verifierEnvoiSpore({ ...base, to: body, data: spData.soloFund(1, SOLO_MIN_BET) }, ctx(pf)) === true);
throws('guard: soloFund bigger than planned', () => verifierEnvoiSpore({ ...base, to: body, data: spData.soloFund(1, 99000000n) }, ctx(pf)));
throws('guard: soloFund to a stranger body', () => verifierEnvoiSpore({ ...base, to: desk, data: spData.soloFund(1, SOLO_MIN_BET) }, ctx({ ...pf, body: desk })));
throws('guard: value attached', () => verifierEnvoiSpore({ ...base, value: 1n, to: desk, data: spData.soloClose(stock) }, ctx(pc)));

/* 5. selectors against the compiled ABIs (forge-spore / forge-agentvault out) */
const abiSel = (path, name) => { const j = JSON.parse(readFileSync(path, 'utf8')); const f = j.abi.find((x) => x.type === 'function' && x.name === name);
  return f ? selecteur(name + '(' + f.inputs.map((i) => i.type).join(',') + ')').toLowerCase() : null; };
const OUT = 'D:/tmp/forge-spore/out/Spore.sol/';
t('setSolo selector = ABI', abiSel(OUT + 'SporeBody.json', 'setSolo') === SP_SEL.setSolo);
t('soloFund selector = ABI', abiSel(OUT + 'SporeBody.json', 'soloFund') === SP_SEL.soloFund);
t('soloDesk selector = ABI', abiSel(OUT + 'SporeBody.json', 'soloDesk') === SP_SEL.soloDesk);
t('MAX_HOLD in the JS = the contract constant source', /MAX_HOLD = 1 days/.test(readFileSync('D:/tmp/forge-spore/contracts/Spore.sol', 'utf8')) && SOLO_MAX_HOLD === 86400);
for (const k of ['perBet', 'perDay', 'day', 'today', 'MIN_BET', 'vaultOf', 'armed', 'holding', 'boughtAt', 'close']) t(k + ' selector = desk ABI', abiSel(OUT + 'SporeSoloDesk.json', k) === SP_SEL[k]);
t('desk vaults(i) selector = desk ABI', abiSel(OUT + 'SporeSoloDesk.json', 'vaults') === SP_SEL.deskVaults);
t('desk buy selector = ABI', abiSel(OUT + 'SporeSoloDesk.json', 'buy') === SP_SEL.deskBuy);
t('desk sell selector = ABI', abiSel(OUT + 'SporeSoloDesk.json', 'sell') === SP_SEL.deskSell);
t('deskOf selector = factory ABI', abiSel(OUT + 'SporeFactory.json', 'deskOf') === SP_SEL.deskOf);
/* 2026-12-04: v1.7 lowered the source MIN_BET to 650_000 while desks built from v1.5-v1.6 keep 1_300_000. The JS floor must never be UNDER
 *   a deployed desk's minimum (a bet under it reverts), so it stays at the highest one: 1.30 >= the current source. */
{ const m = /MIN_BET = ([\d_]+);/.exec(readFileSync('D:/tmp/forge-spore/contracts/Spore.sol', 'utf8'));
  t('MIN_BET in the JS >= the contract constant source (and = the v1.5 desks: 1.30)', !!m && SOLO_MIN_BET >= BigInt(m[1].replace(/_/g, '')) && SOLO_MIN_BET === 1300000n); }

/* 6. observe() decoding on the REAL R7 pools (fork): every pair gives a finite trend or null, never a thrown keeper */
const RPC = process.env.FORK_RPC || 'http://127.0.0.1:8614';
const R7 = '0x443c4486340d2025bdf4d00cf9866ae259126daa';   /* r7-cl2-deploye.js */
const call = async (to, data) => { const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }) }); const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result; };
const word = (h, i) => BigInt('0x' + h.replace(/^0x/, '').slice(64 * i, 64 * i + 64));
let forkOk = false;
try {
  const n = Number(word(await call(R7, SP_SEL.pairCount), 0));
  const moves = [];
  for (let i = 0; i < n; i++) {
    const p = await call(R7, spData.pairAt(i));
    const pool = '0x' + word(p, 1).toString(16).padStart(40, '0');
    const o = await call(pool, spData.observe(SOLO_WINDOWS));
    const off = Number(word(o, 0)) / 32, len = Number(word(o, off));
    const cums = [1, 2, 3].map((k) => { const x = word(o, off + k); return x >= (1n << 255n) ? x - (1n << 256n) : x; });
    const m = len === 3 ? soloTrend(cums) : null;
    moves.push(m);
  }
  forkOk = true;
  t('fork: 11 R7 pairs read', n === 11);
  t('fork: every pool gives a finite trend (|move| < 2000 bp)', moves.every((m) => Number.isInteger(m) && Math.abs(m) < 2000));
  console.log('fork trends (bp, 30 min vs 6 h):', moves.join(' '));
} catch (e) { console.log('FORK NOT MEASURED (' + String(e.message || e).slice(0, 60) + '): section 6 skipped'); }

console.log(ok + '/' + (ok + ko) + ' ok' + (forkOk ? '' : ' (fork section skipped)'));
process.exitCode = ko ? 1 : 0;   /* not process.exit(): on Windows it aborts (libuv UV_HANDLE_CLOSING) with fetch sockets open -> exit 127 */
