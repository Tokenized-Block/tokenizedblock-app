// test-stock-census-20261119.mjs — THE PER-STOCK CENSUS COPY, THE DAILY CENSUS, AND THE TWO PLAN-TIME BUY GATES (owner's go, 2026-11-19).
// =====================================================================================================================================
// WHAT THIS TEST PROVES (fictive chain, every number below is an input of the case, none comes from mainnet):
//   A. the copy (stock-copy.js): supply 0 -> exactly "0 units issued on Base."; a failing best pool -> its USDC, the cost of $10, what
//      selling back loses, the verdict code; anything absent -> "not read", never a digit that is not in the record;
//   B. the census (stock-census.js) through the real coterVenueCL / coterVenueV4 / verdictVenue: SANS_POOL, a passing pool, a shallow one
//      (LIQUIDITE_SOUS_SEUIL), an unread venue (NON_MESURE, never a refusal), a display-only stock flagged newlyEligible and STILL not in
//      the registry (estDeviseConnue false: no Buy enabled);
//   C. the served envelope: NON_MESURE before the first census, `stale` past 36 h, a disk file of another shape dropped;
//   D. the plan-time gates: porteAchatNeuve refuses a drained 'aero-new' pool; planRail with a stale « passes » verdict is refused by it;
//      porteAchatV4 refuses a 3 % v4 pool (ECART) and lets a passing one through;
//   E. the display-only card: without a census, no digit (as before); with one, the census words, and never a Buy button;
//   F. the wiring: the route is served GET-only, stock-copy.js is in the static allowlist, app.html imports it, rails-api runs each
//      gate BEFORE its planner, the copy's rule words equal REGLES;
//   G. one mutant per new guard, applied to a sibling copy of the module (written next to it, imported, deleted): each must turn red;
//      app.html's guards are mutated in memory and the wiring check re-run on the mutated text;
//   H. the v4 Buy of a registry stock needs a fresh census record whose v4 venue passes (v4BuyPassesCensus); its reason otherwise.
// NOT PROVEN HERE: mainnet values (the fork bench banc-mcdc-registre-fork-20261119.mjs and the census itself read them) and the
//   browser rendering.
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import * as copyMod from './stock-copy.js';
import * as censusMod from './stock-census.js';
import * as liqMod from './liquidite-actions.js';
import * as railsMod from './rails-api.js';
import * as pairesMod from './paires.js';
import { selecteur } from './keccak.js';
import { FACTORY_AERODROME_CL } from './calldata-aerodrome.js';
import { QUOTEUR_AERODROME_CL } from './rolls-en-action.js';
import { estDeviseConnue } from './pool-sans-hook.js';

const ICI = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(ICI, f), 'utf8');
let ok = 0, ko = 0;
const cas = async (nom, fn) => { try { await fn(); ok += 1; console.log('  ok  ' + nom); } catch (e) { ko += 1; console.log('  KO  ' + nom + '\n        ' + String(e && e.message || e).slice(0, 400)); } };
const bas = (x) => String(x || '').toLowerCase();
const w = (x) => '0x' + BigInt(x).toString(16).padStart(64, '0');
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const STOCK = '0xb200000000000000000000000000000000000c01'; /* fictive: a B20-shaped address, > USDC so USDC is token0 */
const POOL_NEW = '0x0000000000000000000000000000000000000a01', POOL_OLD = '0x0000000000000000000000000000000000000b01';
const COMPTE = '0x1000000000000000000000000000000000000d0d';
const Q96 = 1n << 96n;
const SEL = { ts: selecteur('totalSupply()'), dec: selecteur('decimals()'), getPool: selecteur('getPool(address,address,int24)'), bal: selecteur('balanceOf(address)'),
  liq: selecteur('liquidity()'), slot0: selecteur('slot0()'), allow: selecteur('allowance(address,address)'), getSlot0: selecteur('getSlot0(bytes32)') };
const CODE_Q = (() => { const v = bas(FACTORY_AERODROME_CL).slice(2); return '0x' + '60'.repeat(600) + v + '5b'.repeat(40) + v + '5b'.repeat(40) + v + '00'.repeat(40); })();

/**
 * A fictive Base: one stock, sqrtP = 2^96 (mid price 1:1 raw), pools by factory. Each pool: { ts, usdc (balance), liq, quote(m) for a
 * buy, sell(m) for a sale back, depth(m) for the $10,000 sale }. `throwOn` = a factory whose getPool fails (transport, not a revert).
 */
function fakeChain({ supply = 0n, decimals = 8, aeroOld = [], aeroNew = [], throwOn = null, supplyThrows = false, v4 = null } = {}) {
  const pools = new Map();
  for (const [f, list, base] of [[bas(FACTORY_AERODROME_CL), aeroOld, POOL_OLD], [liqMod.FACTORY_AERO_NOUVELLE, aeroNew, POOL_NEW]]) {
    list.forEach((p, i) => pools.set(f + '|' + p.ts, { ...p, adr: '0x' + (BigInt(base) + BigInt(i)).toString(16).padStart(40, '0'), factory: f }));
  }
  const byAdr = new Map([...pools.values()].map((p) => [p.adr, p]));
  const appel = async (to, data, override) => {
    const t = bas(to);
    if (t === STOCK && data === SEL.ts) { if (supplyThrows) throw new Error('timeout'); return w(supply); }
    if (t === STOCK && data === SEL.dec) return w(decimals);
    if ((t === bas(FACTORY_AERODROME_CL) || t === liqMod.FACTORY_AERO_NOUVELLE) && data.startsWith(SEL.getPool)) {
      if (throwOn === t) throw new Error('rate limited');
      const ts = Number(BigInt.asIntN(24, BigInt('0x' + data.slice(10 + 128, 10 + 192))));
      const p = pools.get(t + '|' + ts);
      return w(p ? BigInt(p.adr) : 0n);
    }
    /* 2026-11-19: the two more CL-shaped venues (Uniswap v3, the older Aerodrome CL factory): no pool here unless a case adds one */
    if ((t === bas(liqMod.VENUES['uniswap-v3'].factory) || t === bas(liqMod.VENUES['aero-cl2'].factory)) && (data.startsWith(SEL.getPool) || data.startsWith(selecteur('getPool(address,address,uint24)')))) {
      if (throwOn === t) throw new Error('rate limited');
      return w(0n);
    }
    if (t === USDC && data.startsWith(SEL.bal)) { const who = '0x' + data.slice(-40); const p = byAdr.get(bas(who)); return w(p ? p.usdc : 10n ** 12n); }
    if (data.startsWith(SEL.bal)) return w(10n ** 12n);
    if (data.startsWith(SEL.allow)) return w(10n ** 12n);
    if (byAdr.has(t) && data === SEL.liq) return w(byAdr.get(t).liq ?? 10n ** 18n);
    if (byAdr.has(t) && data === SEL.slot0) return w(Q96) + '0'.repeat(64 * 6);
    if (t === QUOTEUR_AERODROME_CL) {
      const tin = bas('0x' + data.slice(10 + 24, 10 + 64)), m = BigInt('0x' + data.slice(10 + 128, 10 + 192));
      const ts = Number(BigInt.asIntN(24, BigInt('0x' + data.slice(10 + 192, 10 + 256))));
      const f = override ? liqMod.FACTORY_AERO_NOUVELLE : bas(FACTORY_AERODROME_CL);
      const p = pools.get(f + '|' + ts);
      if (!p) throw new Error('execution reverted');
      if (tin === USDC) return w(p.quote(m));
      return w(m >= 1_000_000_000n ? p.depth(m) : p.sell(m));
    }
    if (v4 && t === bas(liqMod.STATE_VIEW_BASE) && data.startsWith(SEL.getSlot0)) return w(Q96) + '0'.repeat(64 * 3);
    if (v4 && t === bas(liqMod.QUOTEUR_V4_BASE)) {
      const m = BigInt('0x' + data.slice(10 + 64 * 7, 10 + 64 * 8));
      return w((m * BigInt(10000 - v4.feeBps)) / 10000n) + '0'.repeat(64);
    }
    throw new Error('execution reverted');
  };
  const rpc = async (methode, params) => {
    if (methode === 'eth_getCode') return CODE_Q;
    if (methode !== 'eth_call') throw new Error('unexpected ' + methode);
    const { to, data, from } = params[0];
    if (from && bas(to) === liqMod.ROUTEUR_AERO_NOUVEAU) return '0x';
    return appel(to, data, params[2] && params[2][QUOTEUR_AERODROME_CL] ? params[2] : null);
  };
  const appelDevis = (to, data) => appel(to, data, bas(to) === QUOTEUR_AERODROME_CL ? { patched: true } : null);
  return { appel, appelDevis, rpc };
}
/* pool shapes: deep (10 bps, 9 990 of 10 000 back), shallow (10 bps at $10 but 311 back of 10 000), thin and costly (RBLXc-like) */
const deep = (ts = 10) => ({ ts, usdc: 105_205_000_000n, quote: (m) => (m * 999n) / 1000n, sell: (m) => (m * 999n) / 1000n, depth: (m) => (m * 999n) / 1000n });
const shallow = (ts = 10) => ({ ts, usdc: 311_410_000n, quote: (m) => (m * 9994n) / 10000n, sell: (m) => (m * 9990n) / 10000n, depth: () => 311_000_000n });
const costly = (ts = 10) => ({ ts, usdc: 25_281_685n, quote: (m) => (m * 9765n) / 10000n, sell: (m) => (m * 265n) / 10000n, depth: () => 272_325n });
const target = (o = {}) => ({ adr: STOCK, symbol: 'TESTc', inRegistry: false, displayOnly: true, ...o });

/* ── the cases, parameterized by the modules so the mutants re-run them ── */
const C = {
  async zeroSupply(m) {
    const c = fakeChain({ supply: 0n });
    const r = await m.census.censusStock({ appel: c.appel, appelDevis: c.appelDevis, target: target() });
    assert.equal(r.supply, '0'); assert.equal(r.code, 'SANS_POOL'); assert.equal(r.newlyEligible, false);
    assert.equal(m.copy.stockCensusSentence(r), '0 units issued on Base.');
  },
  async costlyCopy(m) {
    const c = fakeChain({ supply: 7_340_046_308n, aeroOld: [costly(10)] });
    const r = await m.census.censusStock({ appel: c.appel, appelDevis: c.appelDevis, target: target({ inRegistry: true, displayOnly: false }) });
    assert.equal(r.code, 'ECART'); assert.equal(r.passes, false); assert.equal(r.best.venue, 'aero-old');
    assert.equal(m.copy.stockCensusSentence(r), '73.4 units issued on Base. Best pool ≈ $25 of USDC; a $10 buy costs 2.4 % and cannot be sold back here (selling it back loses 97.4 %). No buy (ECART).');
  },
  async notRead(m) {
    const s = m.copy.stockCensusSentence({ supply: null, decimals: null, code: 'ECART', passes: false, best: { venue: 'aero-old', code: 'ECART', usdcPool: null, ecartBps: null, perteBps: null } });
    assert.match(s, /^Units on Base: not read\. Best pool ≈ \(not read\) of USDC; the cost of a \$10 buy: not read\. No buy \(ECART\)\.$/);
    assert.ok(!/\d/.test(s.replace('$10', '')), 'a digit not in the record: ' + s);
    assert.equal(m.copy.stockCensusSentence(null), 'Census: not read.');
  },
  async newlyEligible(m) {
    const c = fakeChain({ supply: 50_000_000_000n, aeroNew: [deep(10)] });
    const r = await m.census.censusStock({ appel: c.appel, appelDevis: c.appelDevis, target: target() });
    assert.equal(r.passes, true); assert.equal(r.best.venue, 'aero-new'); assert.equal(r.newlyEligible, true);
    const s = m.census.censusSummary([r]);
    assert.deepEqual(s.newlyEligible, ['TESTc']);
    assert.match(r.sentence, /It passes this app’s liquidity rules\.$/);
    /* failing pool, units issued: never flagged */
    const c2 = fakeChain({ supply: 50_000_000_000n, aeroNew: [shallow(10)] });
    const r2 = await m.census.censusStock({ appel: c2.appel, appelDevis: c2.appelDevis, target: target() });
    assert.equal(r2.code, 'LIQUIDITE_SOUS_SEUIL'); assert.equal(r2.newlyEligible, false);
    assert.match(r2.sentence, /selling \$10,000 worth here returns ≈ \$311 \(this app requires \$9,800\)\. No buy \(LIQUIDITE_SOUS_SEUIL\)\.$/);
    assert.deepEqual(m.census.censusSummary([{ ...r2, inRegistry: true }]).registryFailsToday, ['TESTc']);
  },
  async unreadVenue(m) {
    const c = fakeChain({ supply: 10n ** 9n, aeroOld: [costly(10)], throwOn: liqMod.FACTORY_AERO_NOUVELLE });
    const r = await m.census.censusStock({ appel: c.appel, appelDevis: c.appelDevis, target: target({ inRegistry: true, displayOnly: false }) });
    assert.equal(r.code, 'NON_MESURE', 'an unread venue forbids the refusal: ' + r.code);
    assert.equal(r.best, null);
    assert.match(r.sentence, /Pools: not read\.$/);
    const c2 = fakeChain({ supplyThrows: true });
    const r2 = await m.census.censusStock({ appel: c2.appel, appelDevis: c2.appelDevis, target: target() });
    assert.equal(r2.supply, null); assert.match(r2.sentence, /^Units on Base: not read\. No USDC pool found/);
  },
  async served(m) {
    assert.equal(m.census.censusServed(null).etat, 'NON_MESURE');
    const now = Date.UTC(2026, 10, 19);
    assert.equal(m.census.censusServed({ v: 1, t: now - 35 * 3600e3, records: [] }, now).stale, false);
    assert.equal(m.census.censusServed({ v: 1, t: now - 37 * 3600e3, records: [] }, now).stale, true);
    assert.equal(m.census.censusFromDisk({ v: 1, t: 1, records: [{ adr: STOCK, supply: '12' }] }) !== null, true);
    assert.equal(m.census.censusFromDisk({ v: 1, t: 1, records: [{ adr: STOCK, supply: 12 }] }), null, 'a number supply is not the written shape');
    assert.equal(m.census.censusFromDisk({ v: 2, t: 1, records: [] }), null);
  },
  async gateNew(m) {
    const v = { pool: POOL_NEW, tickSpacing: 10, passe: true, achat: '9990000' };
    const okC = fakeChain({ supply: 1n, aeroNew: [deep(10)] });
    assert.equal((await m.liq.porteAchatNeuve({ rpc: okC.rpc, action: STOCK, verdict: v })).etat, 'OK');
    const dr = fakeChain({ supply: 1n, aeroNew: [shallow(10)] });
    const g = await m.liq.porteAchatNeuve({ rpc: dr.rpc, action: STOCK, verdict: v });
    assert.equal(g.etat, 'REFUSE'); assert.equal(g.code, 'LIQUIDITE_SOUS_SEUIL');
    assert.match(g.pourquoi, /holds \$311\.41 of USDC, selling \$10,000 worth would return \$311/);
    const gone = fakeChain({ supply: 1n, aeroNew: [] });
    assert.equal((await m.liq.porteAchatNeuve({ rpc: gone.rpc, action: STOCK, verdict: v })).etat, 'NON_MESURE', 'the served pool no longer found: not measured, never a plan');
  },
  async railsStale(m) {
    /* planRail on a REGISTRY stock (MCDc's address: the registry is real; the chain is fictive) with a served verdict that still says
     *   « passes », on a chain where the pool is drained: refused by the gate, before any plan */
    const MCD = pairesMod.ACTIONS_COINBASE.find((s) => s.symbole === 'MCDc').adr;
    const ch = fakeChainFor(MCD, shallow(10));
    const v = { venue: 'aero-new', passe: true, pool: POOL_NEW, tickSpacing: 10, achat: '9990000' };
    const p = await m.rails.planRail({ de: USDC, vers: MCD, montant: '10000000', compte: COMPTE }, { rpc: ch.rpc, chaine: 8453, maintenant: 1_000_000_000, venueAction: () => ({ achetable: false, meilleure: 'aero-new', venues: { 'aero-new': v } }) });
    assert.equal(p.via, 'porteAchatNeuve', 'via ' + p.via + ' ' + p.etat);
    assert.equal(p.etat, 'REFUSE'); assert.equal(p.codePorte, 'LIQUIDITE_SOUS_SEUIL'); assert.equal(p.aSigner.length, 0);
    const ch2 = fakeChainFor(MCD, deep(10));
    const p2 = await m.rails.planRail({ de: USDC, vers: MCD, montant: '10000000', compte: COMPTE }, { rpc: ch2.rpc, chaine: 8453, maintenant: 1_000_000_000, venueAction: () => ({ achetable: false, meilleure: 'aero-new', venues: { 'aero-new': v } }) });
    assert.equal(p2.via, 'planVenueNeuve'); assert.equal(p2.etat, 'PRET', p2.pourquoi);
  },
  async gateV4(m) {
    const cle = { currency0: USDC, currency1: STOCK, fee: 30000, tickSpacing: 60, hooks: '0x0000000000000000000000000000000000000000' };
    const c3 = fakeChain({ v4: { feeBps: 300 } });
    const g = await m.rails.porteAchatV4({ rpc: c3.rpc, action: STOCK, cle });
    assert.equal(g.etat, 'REFUSE'); assert.equal(g.code, 'ECART');
    assert.match(g.pourquoi, /^not offered on its Uniswap v4 pool: Best pool ≈ \(not read\) of USDC; a \$10 buy costs 3\.0 %.*No buy \(ECART\)\.$/);
    const c0 = fakeChain({ v4: { feeBps: 5 } });
    assert.equal((await m.rails.porteAchatV4({ rpc: c0.rpc, action: STOCK, cle })).etat, 'OK');
  },
  async card(m) {
    const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const short = () => 'ADR';
    const sans = m.paires.displayOnlyStocksHtml({ escape: esc, short });
    /* 2026-11-19 (Phil: plain copy): one line per row, « SYM Name — state »; without a census the state is « not checked yet » */
    const faits = [...sans.matchAll(/ — ([^<]*)<\/p>/g)].map((x) => x[1]);
    assert.equal(faits.length, pairesMod.DISPLAY_ONLY_STOCKS.length);
    assert.ok(faits.every((t) => t === 'not checked yet'), 'no census: every row says not checked yet, no number');
    const first = pairesMod.DISPLAY_ONLY_STOCKS[0], second = pairesMod.DISPLAY_ONLY_STOCKS[1];
    const census = new Map([[first.adr, { adr: first.adr, supply: '0', decimals: 8, code: 'SANS_POOL', passes: false, best: null, t: Date.UTC(2026, 10, 19, 3) }],
      [second.adr, { adr: second.adr, supply: '50000000000', decimals: 8, code: null, passes: true, best: { venue: 'aero-new', passe: true, usdcPool: '105205000000', ecartBps: 6, perteBps: 12 }, t: Date.UTC(2026, 10, 19, 3) }]]);
    const avec = m.paires.displayOnlyStocksHtml({ escape: esc, short, census });
    const li = (adr) => avec.split('<li').find((x) => x.includes('data-display-only="' + adr + '"')) || '';
    assert.match(li(first.adr), / — not issued on Base yet<\/p>/);
    assert.match(li(first.adr), /title="[^"]*checked 2026-11-19 03:00 UTC"/);
    assert.match(li(second.adr), / — [^<]*It passes this app’s liquidity rules\./);
    assert.ok(!/<button/i.test(avec), 'the card never carries a button');
    assert.equal(estDeviseConnue(second.adr), false, 'a passing display-only stock is still not a known currency: no Buy enabled');
  },
  /* J. the v4 key discovery (owner: « a newly listed stock gets its key automatically »): a fictive node with windows that fail */
  async discovery(m) {
    const PMG = '0x498581ff718922c3f8e6a244956af099b2652b2b', T = '0x' + 'dd'.repeat(32);
    const log = (b, i) => ({ blockNumber: '0x' + b.toString(16), transactionHash: '0x' + String(b).padStart(64, '0'), logIndex: '0x' + i.toString(16) });
    const calls = [];
    const fails = new Set([1_030_000]);
    const rpc = async (meth, [f]) => { const from = parseInt(f.fromBlock, 16); calls.push(from); if (fails.has(from)) throw new Error('rate limited'); return f.topics.length === 3 ? [log(from + 5, 0)] : []; };
    /* backlog 500..519 999 read first, then forward from 1 000 000; the window at 1 030 000 fails: the pass stops just before it */
    const r = await m.census.v4DiscoveryPass({ rpc, poolManager: PMG, topicInit: T, stocks: [STOCK], baselineTo: 999_999, backlog: [{ from: 500_000, to: 519_999 }], head: 1_100_000, maxBlocks: 100_000, window: 10_000 });
    assert.deepEqual(r.state.backlog, [], 'a backlog read is removed');
    assert.equal(r.state.to, 1_029_999, 'the forward scan stops before its first unread window: ' + r.state.to);
    assert.ok(r.unread.length >= 1);
    assert.ok(r.state.logs.some((l) => parseInt(l.blockNumber, 16) === 500_005), 'the backlog log is kept');
    assert.ok(!r.state.logs.some((l) => parseInt(l.blockNumber, 16) > 1_029_999), 'no log beyond the stop is kept (it is read again next pass)');
    /* the next pass resumes AT the unread window */
    fails.clear(); calls.length = 0;
    const r2 = await m.census.v4DiscoveryPass({ rpc, poolManager: PMG, topicInit: T, stocks: [STOCK], state: r.state, baselineTo: 999_999, head: 1_100_000, maxBlocks: 100_000, window: 10_000 });
    assert.equal(calls[0], 1_030_000, 'resumes at the unread window, not after it');
    assert.equal(r2.state.to, 1_100_000);
    /* keys: only stock vs USDC or native ETH */
    const k = m.census.v4KeysByStock([]);
    assert.equal(k.size, 0);
  },
  /* I. the « Stocks you can't buy here yet » list (owner, 2026-11-19): plain words, the venue's real name, the measured number */
  async plainList(m) {
    const rec = (best, o = {}) => ({ supply: '7340046308', decimals: 8, code: best.code, passes: false, best, ...o });
    assert.equal(m.copy.noBuyLine({ sym: 'RBLXc', rec: rec({ venue: 'aero-old', code: 'LIQUIDITE_SOUS_SEUIL', usdcPool: '25281685', usdcUtilisable: '272325' }) }),
      'RBLXc — only $25 of USDC in its best pool (Aerodrome) · 73.4 units issued on Base');
    assert.equal(m.copy.noBuyLine({ sym: 'SONYc', rec: rec({ venue: 'aero-new', code: 'ECART', usdcPool: '25382000000', ecartBps: 180 }, { supply: null }) }),
      'SONYc — a $10 buy would cost 1.8 % on Aerodrome (we allow 1 %)');
    assert.equal(m.copy.noBuyLine({ sym: 'NVAXc', rec: rec({ venue: 'uniswap-v4', code: 'LIQUIDITE_SOUS_SEUIL', usdcPool: null, usdcUtilisable: '448000000' }, { supply: null }) }),
      'NVAXc — best pool is on Uniswap v4: selling $10,000 worth returns only $448');
    assert.equal(m.copy.noBuyLine({ sym: 'DOCNc', rec: rec({ venue: null, code: null }, { supply: '0', code: 'SANS_POOL' }) }), 'DOCNc — 0 units issued on Base');
    assert.equal(m.copy.noBuyLine({ sym: 'X', rec: rec({ venue: 'aero-old', code: 'POOL_VIDE' }, { supply: null }) }), 'X — no active liquidity yet (Aerodrome)');
    /* no census record: the server's measured phrase, its number kept; a supply not read is never mentioned */
    assert.equal(m.copy.noBuyLine({ sym: 'BUDc', code: 'ECART', phrase: 'No buy: on the pool this app\'s router can reach, 10 USDC buys 1.77% less than at its mid price (over the 1% this app accepts).' }),
      'BUDc — a $10 buy would cost 1.8 % (we allow 1 %)');
    const l = m.copy.noBuyLine({ sym: 'RIVNc', code: 'SANS_POOL_ROUTEUR', phrase: 'No buy here: no USDC pool of the pool factory this app\'s router uses (only other factories or Uniswap v4).' });
    assert.ok(/^RIVNc — /.test(l) && !/not read|Supply/i.test(l), l);
  },
  /* H. the v4 Buy needs a FRESH census record whose v4 venue PASSES; everything else (none, failing, stale, undated) = no such Buy */
  async v4Buy(m) {
    const now = Date.UTC(2026, 10, 19, 12);
    /* a tiny supply is said, never rounded to « 0 units » (found by this case: 100 raw at 8 decimals rendered « 0 units ») */
    assert.equal(m.copy.unitsText('100', 8), '0.000001 units issued on Base');
    const rec = (passe, t = now - 3600e3) => ({ adr: STOCK, t, supply: '10000000000', decimals: 8, passes: false, code: passe ? null : 'ECART',
      venues: { 'uniswap-v4': { venue: 'uniswap-v4', passe, code: passe ? null : 'ECART', usdcPool: null, ecartBps: passe ? 40 : 520, perteBps: passe ? 90 : 1040 } },
      best: passe ? null : { venue: 'uniswap-v4', passe: false, code: 'ECART', usdcPool: null, ecartBps: 520, perteBps: 1040 } });
    assert.equal(m.copy.v4BuyPassesCensus(rec(true), now), true, 'a fresh passing v4 venue keeps the Buy');
    assert.equal(m.copy.v4BuyPassesCensus(rec(false), now), false, 'a failing v4 venue: no Buy');
    assert.equal(m.copy.v4BuyPassesCensus(rec(true, now - 37 * 3600e3), now), false, 'a stale record: no Buy');
    assert.equal(m.copy.v4BuyPassesCensus({ ...rec(true), t: undefined }, now), false, 'an undated record: no Buy');
    assert.equal(m.copy.v4BuyPassesCensus(null, now), false, 'no census: no Buy');
    assert.equal(m.copy.v4BuyPassesCensus({ ...rec(true), venues: {} }, now), false, 'no v4 venue: no Buy');
    assert.match(m.copy.v4NoBuyReason(null, now), /^No buy: the depth of its Uniswap v4 pool is not read \(daily census\)/);
    assert.equal(m.copy.v4NoBuyReason(rec(false), now), 'No buy. Daily census (2026-11-19 11:00 UTC): 100 units issued on Base. Best pool ≈ (not read) of USDC; a $10 buy costs 5.2 % and selling it back loses 10.4 %. No buy (ECART).');
    assert.match(m.copy.v4NoBuyReason(rec(false, now - 40 * 3600e3), now), /is older than 36 h/);
    /* the census dates each record (the copy and this gate read it) */
    const c = fakeChain({ supply: 0n });
    const r = await m.census.censusStock({ appel: c.appel, appelDevis: c.appelDevis, target: target(), maintenant: now });
    assert.equal(r.t, now);
  },
};
/** a fictive chain for a given stock address (planRail needs a registry stock) */
function fakeChainFor(adr, poolShape) {
  const c = fakeChain({ supply: 1n, aeroNew: [poolShape] });
  const swap = (x) => (x && bas(x) === bas(adr) ? STOCK : x);
  const rpc = async (methode, params) => {
    if (methode === 'eth_call') {
      const p0 = { ...params[0] };
      p0.to = swap(p0.to);
      if (typeof p0.data === 'string') p0.data = p0.data.split(bas(adr).slice(2)).join(STOCK.slice(2));
      return c.rpc(methode, [p0, ...params.slice(1)]);
    }
    return c.rpc(methode, params);
  };
  return { rpc };
}
const REAL = { copy: copyMod, census: censusMod, liq: liqMod, rails: railsMod, paires: pairesMod };

console.log('A-E. cases on the real modules');
for (const [k, f] of Object.entries(C)) await cas(k, () => f(REAL));

console.log('F. wiring');
await cas('the census route is served, GET only, and stock-copy.js is in the static allowlist', () => {
  const srv = read('serveur-web.js');
  const i = srv.indexOf("if (chemin === '/api/actions/recensement') {");
  assert.ok(i > 0, 'route not found');
  const bloc = srv.slice(i, i + 700);
  assert.match(bloc, /req\.method !== 'GET' && req\.method !== 'HEAD'/);
  assert.match(bloc, /censusServed\(recensementActions\)/);
  assert.match(srv, /\n  'stock-copy\.js',\n/);
  /* 2026-11-19 (rewritten): the census is judged every CENSUS_CHECK_MS (censusRerunReason: missing / older code / a day old / a stock
   *   missed) instead of a fixed 24 h timer — tested in test-census-route-375-20261119.mjs */
  assert.match(srv, /setInterval\(\(\) => \{ verifierRecensement\(\); \}, CENSUS_CHECK_MS\)/);
  assert.match(srv, /const why = censusRerunReason\(recensementActions, ciblesRecensement\(\), \{ now \}\);/);
  /* 2026-11-19: + the proven targets, the discovered v4 keys (baseline + backlog + incremental scan) and a READ ETH price */
  assert.match(srv, /runStockCensus\(\{ appel, appelDevis, targets, v4Keys, cachePools: poolsActionsCache, bloc, pause: 150, ethUsdMicro \}\)/);
  assert.match(srv, /return censusTargets\(\{ proven \}\);/);
  assert.match(srv, /const targets = Array\.isArray\(seulement\) && seulement\.length \? seulement : ciblesRecensement\(\);/);
  assert.match(srv, /v4DiscoveryPass\(\{ rpc: rpcServeur, poolManager: POOL_MANAGER_V4_CENSUS, topicInit: T_INIT_V4_CENSUS, stocks: targets\.map\(\(t\) => t\.adr\),\s+state: decouverteV4, baselineTo: V4_DECOUVERTS_JUSQUA, backlog: V4_DECOUVERTS_NON_LUS, head: bloc, pause: 150 \}\)/);
  assert.match(srv, /v4KeysByStock\(\[\.\.\.LOGS_V4_ACTIONS_MESURES, \.\.\.LOGS_V4_DECOUVERTS, \.\.\.\(\(decouverteV4 && decouverteV4\.logs\) \|\| \[\]\)\]\)/);
});
/* 2026-11-21: a stock that changed list (display-only -> registry, ANTc) is re-measured at once, not at the next daily pass */
await cas('a record whose registry / display-only status changed is re-measured (COVERAGE), an unchanged one is not', () => {
  const now = Date.now(), A = '0x' + 'a'.repeat(40), B = '0x' + 'b'.repeat(40);
  const c = { code: censusMod.CENSUS_CODE, t: now, records: [{ adr: A, inRegistry: false, displayOnly: true }, { adr: B, inRegistry: true, displayOnly: false }] };
  const r = censusMod.censusRerunReason(c, [{ adr: A, symbol: 'ANTc', inRegistry: true, displayOnly: false }, { adr: B, symbol: 'X', inRegistry: true, displayOnly: false }], { now });
  assert.ok(r && r.reason === 'COVERAGE' && r.missing.length === 1 && r.missing[0].symbol === 'ANTc', JSON.stringify(r));
  assert.equal(censusMod.censusRerunReason(c, [{ adr: B, symbol: 'X', inRegistry: true, displayOnly: false }], { now }), null);
});
await cas('app.html imports stock-copy.js and reads the census read-only', () => {
  const app = read('app.html');
  assert.match(app, /import \{ stockCensusSentence, censusReadAt, v4BuyPassesCensus, v4NoBuyReason, noBuyLine, NO_BUY_LIST_TITLE \} from '\.\/stock-copy\.js';/);
  assert.match(app, /fetch\('\/api\/actions\/recensement', \{ cache: 'no-store' \}\)/);
  assert.match(app, /displayOnlyStocksHtml\(\{ escape: enTexte, short: displayShort, census: recensementLu \}\)/);
});
/** the three places a registry stock's v4 Buy is decided, each gated by the census (run on the real text, and on each mutant's text) */
function v4BuyWiring(app) {
  assert.match(app, /if \(liqOk && \(vR\.achetableEnEth \|\| vR\.achetableEnUsdc \|\| \(vR\.achetableIci && actionRegistre && typeof achatV4Recense === 'function' && achatV4Recense\(l\.adr\)\)\)\) \{/, 'Market row');
  assert.match(app, /if \(assezLiquide && \(v\.achetableEnEth \|\| v\.achetableEnUsdc \|\| \(v\.achetableIci && registre && typeof achatV4Recense === 'function' && achatV4Recense\(l\.adr\)\)\)\) return 'fiche';/, 'achatMarcheDe');
  assert.match(app, /if \(aBuy\) aBuy\.hidden = !vRoutage\.achetableIci \|\| \(ACTIONS_PAR_ADR\.has\(String\(adr \|\| ''\)\.toLowerCase\(\)\) && !achatV4Recense\(adr\)\);/, 'profile Buy');
  assert.match(app, /function achatV4Recense\(adr\) \{\n  return v4BuyPassesCensus\(recensementLu \? recensementLu\.get\(String\(adr \|\| ''\)\.toLowerCase\(\)\) \|\| null : null\);\n\}/, 'helper');
  assert.match(app, /const raisonV4 = liqOk && !l\.achatRefus && vR\.achetableIci && actionRegistre && typeof raisonV4Recensement === 'function' \? raisonV4Recensement\(l\.adr\) : null;/, 'reason');
  assert.match(app, /'<p class="note trRaison">' \+ enTexte\(raisonV4 \|\| raisonSb\.phrase\) \+ '<\/p>'/, 'the reason is shown');
  /* no other unguarded v4 registry Buy left */
  assert.equal((app.match(/achetableIci && (actionRegistre|registre)\)/g) || []).length, 0, 'an unguarded `achetableIci && registre` remains');
}
await cas('app.html: every v4 Buy of a registry stock is gated by the census, with the census reason', () => v4BuyWiring(read('app.html')));
await cas('rails-api runs each gate BEFORE its planner', () => {
  const r = read('rails-api.js');
  const g = r.indexOf('const porte = await porteAchatNeuve({ rpc, action: vers, verdict: vNeuve.v });');
  const p = r.indexOf("return normaliser(route, await planVenueNeuve({ rpc, sens: 'ACHAT'");
  assert.ok(g > 0 && p > g, 'porteAchatNeuve before planVenueNeuve ACHAT');
  const g4 = r.indexOf('const porteV4e = await porteAchatV4(');
  const m4 = r.indexOf('planEchangeMultiSauts({ rpc, chaine, compte, sauts: b.sauts, entree: ETH, sortie: vers');
  assert.ok(g4 > 0 && m4 > g4, 'porteAchatV4 before the ETH v4 plan');
});
await cas('the copy names the same thresholds as REGLES', () => {
  const R = liqMod.REGLES, W = copyMod.RULE_WORDS;
  assert.equal(W.ecartMaxBps, R.ecartMaxBps); assert.equal(W.perteMaxBps, R.perteMaxBps);
  assert.equal(BigInt(W.usdcMin) * 1_000_000n, R.usdcMin);
  assert.equal(BigInt(W.usdcMinReturn) * 1_000_000n, liqMod.seuilUtilisable(R));
});
await cas('MCDc is in the registry, the census targets it, and the display-only list is 35 (29 + the 7 of 2026-11-19 - ANTc 2026-11-21)', () => {
  const t = censusMod.censusTargets();
  assert.ok(t.some((x) => x.symbol === 'MCDc' && x.inRegistry));
  assert.ok(t.some((x) => x.symbol === 'ANTc' && x.inRegistry && !x.displayOnly), 'ANTc is a registry target now');
  assert.equal(pairesMod.DISPLAY_ONLY_STOCKS.length, 35);
  assert.equal(t.filter((x) => x.displayOnly).length, 35);
  assert.equal(t.length, pairesMod.ACTIONS_COINBASE.length + 35);
});

console.log('G. mutants (one per new guard; each must turn a case red)');
const MUTANTS = [
  ['stock-copy.js', "  if (u === '0 units issued on Base') return u + '.';\n", '', 'copy', 'zeroSupply'],
  ['stock-copy.js', "(depth === null ? '(' + NOT_READ + ')' : usd(depth))", "(depth === null ? '$0' : usd(depth))", 'copy', 'notRead'],
  ['stock-census.js', 'rec.newlyEligible = rec.displayOnly && rec.passes &&', 'rec.newlyEligible = rec.displayOnly &&', 'census', 'newlyEligible'],
  ['stock-census.js', "} else if (verdicts.some((v) => v.etat !== 'OK')) {", '} else if (false) {', 'census', 'unreadVenue'],
  ['stock-census.js', 'stale: now - Number(census.t) > CENSUS_STALE_MS', 'stale: false', 'census', 'served'],
  ['liquidite-actions.js', "  if (j.passe) return { etat: 'OK', pool: bas(p.pool)", "  if (true) return { etat: 'OK', pool: bas(p.pool)", 'liq', 'gateNew'],
  ['rails-api.js', "if (porte.etat !== 'OK') return normaliser(route, { etat: porte.etat, pourquoi: porte.pourquoi }, { via: 'porteAchatNeuve'",
    "if (false) return normaliser(route, { etat: porte.etat, pourquoi: porte.pourquoi }, { via: 'porteAchatNeuve'", 'rails', 'railsStale'],
  ['rails-api.js', "  if (v.passe) return { etat: 'OK' };\n  if (v.etat !== 'OK') return { etat: 'NON_MESURE', pourquoi: 'its v4 pool", "  if (true) return { etat: 'OK' };\n  if (v.etat !== 'OK') return { etat: 'NON_MESURE', pourquoi: 'its v4 pool", 'rails', 'gateV4'],
  ['paires.js', "const rec = census && typeof census.get === 'function' ? census.get(s.adr) || null : null;", 'const rec = null;', 'paires', 'card'],
  /* 2026-11-19, the census gate of the v4 Buy */
  ['stock-copy.js', "  if (!v || v.passe !== true) return false;\n", "  if (!v) return false;\n", 'copy', 'v4Buy'],
  ['stock-copy.js', 'return Number.isFinite(t) && t > 0 && now - t <= maxAgeMs && t <= now + 60000;', 'return true;', 'copy', 'v4Buy'],
  /* 2026-11-19: the panel (bcMarcheOuvert) replays the same chain — the anchor names the Market row's own line (ends with ") {") */
  ['app.html', "(vR.achetableIci && actionRegistre && typeof achatV4Recense === 'function' && achatV4Recense(l.adr)))) {", '(vR.achetableIci && actionRegistre))) {', 'app', 'wiring'],
  ['app.html', "(v.achetableIci && registre && typeof achatV4Recense === 'function' && achatV4Recense(l.adr))", '(v.achetableIci && registre)', 'app', 'wiring'],
  ['app.html', "aBuy.hidden = !vRoutage.achetableIci || (ACTIONS_PAR_ADR.has(String(adr || '').toLowerCase()) && !achatV4Recense(adr));", 'aBuy.hidden = !vRoutage.achetableIci;', 'app', 'wiring'],
  ['app.html', 'enTexte(raisonV4 || raisonSb.phrase)', 'enTexte(raisonSb.phrase)', 'app', 'wiringReason'],
  /* 2026-11-19, the plain list: the venue's real name, and the census's supply only when read */
  ['stock-copy.js', "  const at = where ? ' (' + where + ')' : '', on = where ? ' on ' + where : '';", "  const at = '', on = '';", 'copy', 'plainList'],
  ['stock-copy.js', "  const units = u && u !== '0 units issued on Base' ? ' · ' + u : '';", "  const units = ' · ' + (u || 'Supply not read yet');", 'copy', 'plainList'],
  /* the discovery pass: an unread window must stop the forward scan (else « no pool » for a window never read) */
  ['stock-census.js', "    const stop = r.unread.length ? Math.min(...r.unread.map((u) => u.from)) - 1 : to;\n    ajouter(r.logs, stop);\n    unread.push(...r.unread);\n    toFwd", "    const stop = to;\n    ajouter(r.logs, stop);\n    unread.push(...r.unread);\n    toFwd", 'census', 'discovery'],
];
let tues = 0;
for (const [file, from, to, key, caseName] of MUTANTS) {
  const src = read(file);
  const n = src.split(from).length - 1;
  if (n !== 1) { ko += 1; console.log('  KO  mutant anchor for ' + file + ' found ' + n + ' times: ' + from.slice(0, 60)); continue; }
  if (key === 'app') { /* app.html is not a module: the wiring check runs on the mutated text */
    let rouge = false;
    const txt = src.replace(from, () => to);
    try { v4BuyWiring(txt); } catch (_) { rouge = true; }
    if (rouge) { tues += 1; ok += 1; console.log('  ok  mutant killed: app.html -> ' + caseName + ' (' + to.slice(0, 50) + ')'); }
    else { ko += 1; console.log('  KO  mutant SURVIVED: app.html -> ' + caseName + ' (' + to.slice(0, 50) + ')'); }
    continue;
  }
  const name = '__mutant-' + file;
  const path = join(ICI, name);
  writeFileSync(path, src.replace(from, () => to));
  try {
    const mod = await import(pathToFileURL(path).href + '?m=' + Date.now());
    let rouge = false;
    try { await C[caseName]({ ...REAL, [key]: mod }); } catch (_) { rouge = true; }
    if (rouge) { tues += 1; console.log('  ok  mutant killed: ' + file + ' -> ' + caseName); ok += 1; }
    else { ko += 1; console.log('  KO  mutant SURVIVED: ' + file + ' -> ' + caseName); }
  } finally { if (existsSync(path)) unlinkSync(path); }
}
console.log(ok + ' ok, ' + ko + ' KO · mutants ' + tues + '/' + MUTANTS.length + ' killed');
console.log('   NOT PROVEN HERE: mainnet values (fork bench, census) and the browser rendering.');
if (ko) process.exitCode = 1;
