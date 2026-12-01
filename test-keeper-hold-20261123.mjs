/* test-keeper-hold-20261123.mjs — 2026-11-23 (Phil: "every agent runs 24/7 with Buy and hold, with real sells"): the 24/7 vault's SELL RULES.
 *   (A) the text the owner's wallet signs (agent-vault.js strategyMessage / parseStrategyMessage): plain, exact, strict;
 *   (B) the server's store (agent-vault-strategie.js): a signature from a non-owner is refused, a replay is refused, a text older than
 *       10 minutes is refused, a sell-loss less than 3 points under the vault's stop (read on chain) is refused (Claude 2026-11-23), the per-IP limit holds BEFORE the
 *       signature is recovered, the store only ever asks eth_call (never a chain write), a restore checks every signature again;
 *   (C) the hold decision (agent-vault.js holdFromInput -> agent-bloc.js ordreGarde), RUN: it buys once in chunks within the caps, sells
 *       everything at exactly -8 % and not at -7.9 %, at +9 % and not at +8.9 %, a sell part halved on request (shrink), the exit time, goes on selling after a sale, never buys again until a
 *       new Started; the replay (verifyTrade) says MATCH for a hold decision, MISMATCH for a forged one, and the brain's replay still works;
 *   (D) the 24/7 decider on a fake chain (keeper-agentvault.js tour()): an unsigned vault runs the earlier rule (version-1 input); a
 *       signed one buys, sells at the sell-loss, does not re-buy; a sell refused by PerTradeCap is retried with half the part, up to 3
 *       times, then halted with why; only trade() / checkStop() are ever sent;
 *   (E) the route and the panel: POST only for the rules, rate-limited, no strategy choice on screen, the honest sentence on 8 % / 9 %, the 3-point stop rule, 300 s and the exit time,
 *       no internal name on screen.
 *   Then MUTANTS of the key comparisons (amount / threshold / replay / owner / rate lines), each loaded from a temp copy (imports made
 *   absolute) and expected RED on the checks that need the line it changed.
 * DOES NOT PROVE: a trade on Base, a wallet's personal_sign in a browser, the look of the page, nor that 8 % / 9 % earn money (they are
 *   starting values, not proven to win). */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as V0 from './agent-vault.js';
import * as S0 from './agent-vault-strategie.js';
import * as K0 from './keeper-agentvault.js';
import * as D from './agent-vault-deploiement.js';
import { adresseDe, signerDigest } from './signeur-secp256k1.js';
import { digestEip191 } from './tblock-hold.js';
import { parseTx } from './fly-tx.js';
import { keccak256Hex } from './keccak.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const w = (n) => BigInt.asUintN(256, BigInt(n)).toString(16).padStart(64, '0');
const wa = (a) => a.slice(2).toLowerCase().padStart(64, '0');
const adr = (i) => '0x' + i.toString(16).padStart(40, '0');
const NOW = 1795000000000;
const STOCK = D.AGENT_VAULT_STOCKS[0];
const F = adr(0xf1), POOL = adr(0x9001);
const CLE = '0x' + '4b'.repeat(32), MOI = adresseDe(CLE).toLowerCase();           /* a TEST keeper key made here, holds nothing */
const CLE_OWNER = '0x' + 'a1'.repeat(32), OWNER = adresseDe(CLE_OWNER).toLowerCase(); /* a TEST owner key made here, holds nothing */
const CLE_AUTRE = '0x' + 'b2'.repeat(32);
const VA = V0.create2Address(F, V0.saltOf(OWNER, STOCK), '0x' + '11'.repeat(32));
const signe = (cle, m) => signerDigest(cle, digestEip191(m));
const SEL_PTC = keccak256Hex(new TextEncoder().encode('PerTradeCap(uint256)')).slice(0, 10); /* the vault's PerTradeCap(uint256) error */
const SEL_PSC = keccak256Hex(new TextEncoder().encode('PoolShareCap(uint256)')).slice(0, 10); /* the vault's PoolShareCap(uint256) error */
const etatMot = (x = {}) => {
  const s = { status: 1, perTrade: 5e6, vol: 200e6, perDay: 24, stop: 1100, /* 11 %: 3 points over the 8 % sell-loss */ slip: 100, cd: 3600, rev: 3600, keeper: MOI, base: 100e6, usdc: 100e6, stock: 0, priced: 1, value: 100e6, twap: -12481,
    last: 0, lastDir: 0, today: 0, v24: 0, next: Math.floor(NOW / 1000) - 10, count: 0, nextRev: Math.floor(NOW / 1000) - 10, longPriced: 1, long: -12481, anchored: 1, anchor: -12481, ...x };
  return '0x' + [s.status, s.perTrade, s.vol, s.perDay, s.stop, s.slip, s.cd, s.rev].map(w).join('') + wa(s.keeper) + [s.base, s.usdc, s.stock, s.priced, s.value, s.twap, s.last, s.lastDir, s.today, s.v24, s.next, s.count, s.nextRev, s.longPriced, s.long, s.anchored, s.anchor].map(w).join('');
};
const lg = (V, name, data, bn, li = 0) => ({ address: VA, topics: [V.TOPIC[name]], data: '0x' + data, blockNumber: '0x' + bn.toString(16), logIndex: '0x' + li.toString(16), transactionHash: '0x' + (bn * 100 + li).toString(16).padStart(64, '0') });
const tradeData = (buy, ain, aout) => w(buy ? 1 : 0) + w(ain) + w(aout) + w(-12481) + w(-12470) + w(-12480) + w(-12481) + w(500) + w(99e6) + '00'.repeat(32);
const started = (V, bn) => lg(V, 'Started', w(100e6) + w(-12481), bn);
const achat = (V, bn) => lg(V, 'Traded', tradeData(true, 100e6, 1e8), bn);     /* bought 1 share for $100 */
const vente = (V, bn) => lg(V, 'Traded', tradeData(false, 5e6, 4.6e6), bn);

/* ═══ (A) + (C): the pure half (agent-vault.js) ═══ */
function verifsPur(V) {
  const x = { vault: VA, strategy: 'hold', sellLossPct: 8, takeProfitPct: 9, at: NOW - 1000 };
  const m = V.strategyMessage(x), p = V.parseStrategyMessage(m);
  const st = (o) => V.decodeState(etatMot(o));
  /* one hold decision: the vault's state, its cost, the price read, the signed rules, sold since the Start or not */
  const entree = ({ etat = {}, cost = 0, prix = 100, sl = 8, tp = 9, sold = false, achetable = true, shrink = 0 } = {}) => V.holdInput({ tick: 1, owner: OWNER, stock: STOCK, row: { prix, liq: 100000, ch1: 0, ch24: 0, vol24: 0 }, achetable,
    st: st(etat), cost, nowSec: Math.floor(NOW / 1000), rule: { sellLossPct: sl, takeProfitPct: tp, at: NOW - 1000 }, sold, shrink });
  const ordre = (o) => { const i = entree(o), r = V.holdFromInput(i); return { r, i, args: V.tradeArgs(r, i, { nowSec: i.now }).args }; };
  const tenu = { etat: { usdc: 0, stock: 1e8, value: 95e6, lastDir: 1 }, cost: 100 };
  const vendu = (o) => { const a = ordre({ ...tenu, ...o }).args; return !!a && a.buy === false; };
  const rien = (o) => ordre({ ...tenu, ...o }).args === null;
  const b5 = ordre({ etat: { usdc: 100e6 } }), b3 = ordre({ etat: { usdc: 3e6 } });
  const rejeu = (() => {
    const { i, args } = ordre({ ...tenu, prix: 92 });
    const h = V.decisionHash(i), rec = { input: i };
    const match = V.verifyTrade({ buy: args.buy, amountIn: args.amountIn, decisionHash: h }, rec).verdict === 'MATCH';
    const faux1 = V.verifyTrade({ buy: args.buy, amountIn: args.amountIn, decisionHash: h }, { input: { ...i, sellLossPct: '5' } }).verdict === 'MISMATCH';
    const calme = entree({ ...tenu, prix: 97 });
    const faux2 = V.verifyTrade({ buy: false, amountIn: args.amountIn, decisionHash: V.decisionHash(calme) }, { input: calme }).verdict === 'MISMATCH';
    const faux3 = V.verifyTrade({ buy: false, amountIn: args.amountIn + 1n, decisionHash: h }, rec).verdict === 'MISMATCH';
    /* the brain's replay (version 1) is untouched: the row the keeper test buys on */
    const i1 = V.decisionInput({ tick: 1, owner: OWNER, stock: STOCK, row: { prix: 348.35, liq: 133443, ch1: 2.5, ch24: 1.2, vol24: 50000 }, achetable: true, st: st({}), cost: 0, nowSec: Math.floor(NOW / 1000) });
    const a1 = V.tradeArgs(V.brainFromInput(i1), i1, { nowSec: i1.now }).args;
    /* and an earlier-rule SELL the hold rule would never order (+4 % on the cost: the brain's +3 % exit; hold waits for +15 %) */
    const i2 = V.decisionInput({ tick: 1, owner: OWNER, stock: STOCK, row: { prix: 104, liq: 133443, ch1: 0, ch24: 0, vol24: 50000 }, achetable: true, st: st(tenu.etat), cost: 100, nowSec: Math.floor(NOW / 1000) });
    const a2 = V.tradeArgs(V.brainFromInput(i2), i2, { nowSec: i2.now }).args;
    const actif = !!a1 && V.verifyTrade({ buy: a1.buy, amountIn: a1.amountIn, decisionHash: V.decisionHash(i1) }, { input: i1 }).verdict === 'MATCH' && i1.v === 1 && !('strategy' in i1)
      && !!a2 && a2.buy === false && V.verifyTrade({ buy: false, amountIn: a2.amountIn, decisionHash: V.decisionHash(i2) }, { input: i2 }).verdict === 'MATCH';
    /* a hold BUY the brain would not order (no price move): replayed as hold, MATCH */
    const ib = entree({ etat: { usdc: 100e6 }, prix: 100 }), ab = V.tradeArgs(V.holdFromInput(ib), ib, { nowSec: ib.now }).args;
    const matchAchat = !!ab && V.verifyTrade({ buy: true, amountIn: ab.amountIn, decisionHash: V.decisionHash(ib) }, { input: ib }).verdict === 'MATCH';
    return { match: match && matchAchat, faux: faux1 && faux2 && faux3, actif };
  })();
  /* 2026-12-01: a Spore vault's cash reserve (keepBps of its base, here 20 % of 100 = 20 USDC) is never bought with */
  {
    const garde = (usdc, keepBps) => { const i = V.holdInput({ tick: 1, owner: OWNER, stock: STOCK, row: { prix: 100, liq: 100000, ch1: 0, ch24: 0, vol24: 0 }, achetable: true,
      st: st({ usdc }), cost: 0, nowSec: Math.floor(NOW / 1000), rule: { sellLossPct: 8, takeProfitPct: 9, at: NOW - 1000, keepBps }, sold: false, shrink: 0 });
      return { i, args: V.tradeArgs(V.holdFromInput(i), i, { nowSec: i.now }).args }; };
    const sans = garde(22e6, 0), avec = garde(22e6, 2000), auBord = garde(20.5e6, 2000);
    t('(C2) Spore cash reserve: 22 USDC, reserve 20 -> buys only 2 (not the 5 cap); without a reserve it buys 5; at 20.5 nothing (0.5 under the minimum)',
      !!sans.args && sans.args.amountIn === 5000000n && !!avec.args && avec.args.amountIn === 2000000n && auBord.args === null,
      [sans, avec, auBord].map((g) => g.args ? String(g.args.amountIn) : 'none').join(' / '));
    t('(C2) the reserve is part of the replayed input (keepBps recorded), absent from an owner-signed rule (unchanged input)', avec.i.keepBps === 2000 && !('keepBps' in sans.i));
    /* 01/12 (Phil's 3 USDC Spore: META 1.12 USDC never bought: 18 % reserve left 0.92, under the 1 USDC floor): a SMALL vault (1 to 2 USDC)
     *   spends 1 USDC, its reserve shrinks; under 1 USDC nothing; a big one keeps its reserve (20.5 above: nothing) */
    { const small = (u) => { const i = V.holdInput({ tick: 1, owner: OWNER, stock: STOCK, row: { prix: 100, liq: 100000, ch1: 0, ch24: 0, vol24: 0 }, achetable: true,
        st: { ...st({ usdc: u }), base: 1124100n }, cost: 0, nowSec: Math.floor(NOW / 1000), rule: { sellLossPct: 8, takeProfitPct: 9, at: NOW - 1000, keepBps: 1800 }, sold: false, shrink: 0 });
        return V.tradeArgs(V.holdFromInput(i), i, { nowSec: i.now }).args; };
      const a = small(1124100), b = small(900000);
      t('(C2b) a small vault (1.12 USDC, 18 % reserve) buys 1 USDC; at 0.90 it cannot (under the floor)', !!a && a.amountIn === 1000000n && b === null, (a ? String(a.amountIn) : 'none') + ' / ' + (b ? String(b.amountIn) : 'none')); }
  }
  const sess = (logs) => V.rebuildSession(logs, { vault: VA, stock: STOCK, usdc: V.USDC_VAULT });
  return {
    msgAllerRetour: !!p && p.vault === VA && p.strategy === 'hold' && p.sellLossPct === 8 && p.takeProfitPct === 9 && p.at === x.at && m.split('\n').length === 8 && m.includes('Chain: 8453') && m.includes('Vault: ' + VA)
      && V.parseStrategyMessage(V.strategyMessage({ ...x, takeProfitPct: null })).takeProfitPct === null,
    msgStrict: V.parseStrategyMessage(m + ' ') === null && V.parseStrategyMessage(m.replace('Chain: 8453', 'Chain: 1')) === null && V.parseStrategyMessage(m + '\nmore') === null
      && V.parseStrategyMessage(m.replace(new Date(x.at).toISOString(), new Date(x.at + 1).toISOString())) === null && V.parseStrategyMessage(m.replace('8 %', '8.000 %')) === null,
    stopStrict: V.checkStrategy({ strategy: 'hold', sellLossPct: 8, takeProfitPct: 9 }, 1100).ok === true && V.checkStrategy({ strategy: 'hold', sellLossPct: 8.01, takeProfitPct: 9 }, 1100).ok === false
      && V.checkStrategy({ strategy: 'hold', sellLossPct: 8, takeProfitPct: null }, 1000).ok === false && V.checkStrategy({ strategy: 'hold', sellLossPct: 7, takeProfitPct: null }, 1000).ok === true
      && V.checkStrategy({ strategy: 'hold', sellLossPct: 9, takeProfitPct: 9 }, 1100).ok === false && V.STRATEGY_BOUNDS.stopGapPts === 3
      && V.checkStrategy({ strategy: 'hold', sellLossPct: 8, takeProfitPct: 9 }, 1000).why === 'your stop (10 %) must be at least 3 points above the sell-loss (8 %), so the sale ends before the stop: raise the stop to 11 % or more, or lower the sell-loss',
    bornesSL: V.checkStrategy({ strategy: 'hold', sellLossPct: 0.5, takeProfitPct: null }, 2000).ok === false && V.checkStrategy({ strategy: 'hold', sellLossPct: 9.5, takeProfitPct: null }, 2000).ok === true
      && V.checkStrategy({ strategy: 'hold', sellLossPct: 9.6, takeProfitPct: null }, 2000).ok === false && V.checkStrategy({ strategy: 'hold', sellLossPct: null, takeProfitPct: null }, 2000).ok === false
      && V.STRATEGY_BOUNDS.sellLossMax === 9.5,
    bornesTP: V.checkStrategy({ strategy: 'hold', sellLossPct: 8, takeProfitPct: 0 }, 1100).ok === false && V.checkStrategy({ strategy: 'hold', sellLossPct: 8, takeProfitPct: 9.6 }, 1100).ok === false
      && V.checkStrategy({ strategy: 'hold', sellLossPct: 8, takeProfitPct: 9.5 }, 1100).ok === true && V.STRATEGY_BOUNDS.takeProfitMax === 9.5,
    defauts89: V.STRATEGY_DEFAULTS.sellLossPct === 8 && V.STRATEGY_DEFAULTS.takeProfitPct === 9,
    stopBaisse: vendu({ prix: 93, etat: { ...tenu.etat, stop: 1000 } }) && rien({ prix: 93.1, etat: { ...tenu.etat, stop: 1000 } }) && vendu({ prix: 92, etat: { ...tenu.etat, stop: 1100 } }) && rien({ prix: 92.1, etat: { ...tenu.etat, stop: 1100 } }),
    tranchePlusPetite: (() => { const cap = BigInt(Math.floor(20 / 92 * 0.98 * 1e8)), gros = { ...tenu, etat: { ...tenu.etat, perTrade: 20e6 }, prix: 92 };
      const a0 = ordre(gros).args, a1 = ordre({ ...gros, shrink: 1 }), a3 = ordre({ ...gros, shrink: 3 }).args, a9 = ordre({ ...gros, shrink: 9 });
      if (!a0 || !a1.args || !a3) return false;
      return a0.amountIn === cap && a1.args.amountIn === cap >> 1n && a3.amountIn === cap >> 3n && a9.i.shrink === 8 && a9.args === null && a1.i.shrink === 1
        && V.verifyTrade({ buy: false, amountIn: cap >> 1n, decisionHash: V.decisionHash(a1.i) }, { input: a1.i }).verdict === 'MATCH' && V.verifyTrade({ buy: false, amountIn: cap, decisionHash: V.decisionHash(a1.i) }, { input: a1.i }).verdict === 'MISMATCH'
        && ordre({ etat: { usdc: 100e6 }, shrink: 2 }).args.amountIn === 5000000n; })(),
    tempsDeSortie: (() => { const a = V.holdExitTime({ valueUsdc: 30, perTradeUsdc: 10, cooldown: 3600, reverseDelay: 300 }), b = V.holdExitTime({ valueUsdc: 9, perTradeUsdc: 10, cooldown: 3600, reverseDelay: 60 });
      return a.parts === 4 && a.seconds === 10800 && a.text === 'A full exit takes about 180 min: 4 sales, one every 60 min. The first sale can come 5 min after the last buy.'
        && b.parts === 1 && b.seconds === 0 && b.text === 'A full exit takes one sale. The first sale can come 60 s after the last buy.' && V.holdExitTime({ valueUsdc: 0, perTradeUsdc: 10, cooldown: 60, reverseDelay: 60 }) === null && V.HOLD_CADENCE.reverseDelay === 300; })(),
    acheteParTranches: !!b5.args && b5.args.buy === true && b5.args.amountIn === 5000000n && !!b3.args && b3.args.amountIn === 3000000n && ordre({ etat: { usdc: 5e5 } }).args === null
      && ordre({ etat: { usdc: 100e6 }, achetable: false }).args === null,
    limitesJour: ordre({ etat: { usdc: 100e6, today: 24 } }).args === null && ordre({ etat: { usdc: 100e6, v24: 200e6 } }).args === null,
    tientSinon: rien({ prix: 100 }) && rien({ prix: 108 }),
    vend8pas79: vendu({ prix: 92 }) && rien({ prix: 92.1 }) && ordre({ ...tenu, prix: 92 }).r.ordre.qte === 1,
    vend9pas89: vendu({ prix: 109 }) && rien({ prix: 108.9 }) && rien({ prix: 200, tp: null }),
    regleSigneeUtilisee: vendu({ prix: 95, sl: 5 }) && rien({ prix: 96, sl: 5 }) && vendu({ prix: 110, tp: 10 }),
    sortieContinue: vendu({ etat: { usdc: 50e6, stock: 5e7, value: 100e6, lastDir: 2 }, cost: 50, prix: 100, sold: true }),
    pasDeRachat: (() => { const o = ordre({ etat: { usdc: 99e6, stock: 0 }, sold: true }); return o.args === null && o.r.fini === true; })(),
    nouveauStart: V.soldSinceStart(sess([started(V, 2), achat(V, 3), vente(V, 5)])) === true && V.soldSinceStart(sess([started(V, 2), achat(V, 3), vente(V, 5), started(V, 7)])) === false
      && V.soldSinceStart(sess([started(V, 2), achat(V, 3)])) === false,
    inputV2: (() => { const i = entree({ sold: true }); return i.v === 2 && i.strategy === 'hold' && i.sellLossPct === '8' && i.takeProfitPct === '9' && i.ruleAt === NOW - 1000 && i.sold === true && i.shrink === 0 && V.isHoldInput(i) && !V.isHoldInput({ ...i, v: 1 }); })(),
    rejouMatch: rejeu.match, rejouFaux: rejeu.faux, rejouActif: rejeu.actif,
  };
}

/* ═══ (B): the server's store (agent-vault-strategie.js) on a fake chain reader ═══ */
async function verifsStore(S, V = V0) {
  const appels = [];
  const rpc = async (m, p) => {
    appels.push(m);
    if (m !== 'eth_call') throw new Error('unexpected ' + m);
    const { to, data } = p[0];
    if (to === VA && data === V.SEL.OWNER) return '0x' + wa(OWNER);
    if (to === VA && data === V.SEL.state) return etatMot({ stop: 1100 });
    throw new Error('unexpected eth_call');
  };
  const horloge = { t: NOW };
  const mk = () => S.creerStoreStrategie({ rpc, estVault: (a) => a === VA, maintenant: () => horloge.t });
  const msg = (o = {}) => V.strategyMessage({ vault: VA, strategy: 'hold', sellLossPct: 8, takeProfitPct: 9, at: NOW - 1000, ...o });
  const env = async (s, o = {}, cle = CLE_OWNER, ip = '1.1.1.1') => { const m = msg(o); return s.soumettre({ message: m, signature: signe(cle, m), ip }); };
  const s = mk();
  const r1 = await env(s);
  const proprioAccepte = r1.code === 200 && s.lire(VA).sellLossPct === 8 && s.lire(VA).takeProfitPct === 9 && s.lire(VA).owner === OWNER && s.pourKeeper(VA).strategy === 'hold';
  const sA = mk(), rA = await env(sA, {}, CLE_AUTRE);
  const nonProprioRefuse = rA.code === 401 && sA.lire(VA) === null && sA.pourKeeper(VA) === null;
  const rRe = await env(s), rVieux = await env(s, { at: NOW - 2000 }), rNeuf = await env(s, { at: NOW - 500, sellLossPct: 7 });
  const rejeuRefuse = rRe.code === 409 && rVieux.code === 409 && rNeuf.code === 200 && s.lire(VA).sellLossPct === 7;
  const sV = mk(), vieux = await env(sV, { at: NOW - 600001 }), juste = await env(sV, { at: NOW - 600000 }), futur = await env(mk(), { at: NOW + 60001 });
  const ageRefuse = vieux.code === 409 && juste.code === 200 && futur.code === 409;
  const sS = mk(), stop10 = await env(sS, { sellLossPct: 8.5 }), stop12 = await env(sS, { sellLossPct: 9 }), sous = await env(sS, { sellLossPct: 8 });
  const stopRefuse = stop10.code === 400 && stop12.code === 400 && sous.code === 200 && /at least 3 points above the sell-loss/.test(JSON.stringify(stop10.body));
  const autreVault = adr(0xbeef), mAutre = V.strategyMessage({ vault: autreVault, strategy: 'hold', sellLossPct: 8, takeProfitPct: 9, at: NOW - 1000 });
  const vaultInconnu = (await mk().soumettre({ message: mAutre, signature: signe(CLE_OWNER, mAutre), ip: 'x' })).code === 404;
  const sI = mk(); let codes = [];
  for (let i = 0; i < 11; i++) codes.push((await env(sI, { at: NOW - 5000 + i * 10 }, CLE_OWNER, '9.9.9.9')).code);
  const avantIp = appels.length, onze = codes[10];
  const douze = await env(sI, { at: NOW - 100 }, CLE_OWNER, '9.9.9.9');
  const limiteIp = codes.slice(0, 10).every((c) => c === 200) && onze === 429 && douze.code === 429 && appels.length === avantIp && (await env(sI, { at: NOW - 50 }, CLE_OWNER, '8.8.8.8')).code === 200;
  const lectureSeule = appels.length > 0 && appels.every((m) => m === 'eth_call');
  const d = s.exporter(), s2 = mk(), n2 = s2.restaurer(d);
  const triche = { v: 1, regles: d.regles.map((r) => ({ ...r, owner: adresseDe(CLE_AUTRE).toLowerCase() })) };
  const s3 = mk(), n3 = s3.restaurer(triche);
  const restaurerReverifie = n2 === 1 && s2.lire(VA).sellLossPct === 7 && n3 === 0 && s3.lire(VA) === null;
  const malForme = (await mk().soumettre({ message: msg(), signature: '0x12', ip: 'y' })).code === 400 && (await mk().soumettre({ message: msg() + ' ', signature: signe(CLE_OWNER, msg()), ip: 'y' })).code === 400;
  return { proprioAccepte, nonProprioRefuse, rejeuRefuse, ageRefuse, stopRefuse, vaultInconnu, limiteIp, lectureSeule, restaurerReverifie, malForme };
}

/* ═══ (D): the 24/7 decider (keeper-agentvault.js) on a fake chain ═══ */
async function verifsKeeper(K, V = V0) {
  function chaine(o = {}) {
    const c = { envoyes: [], etat: etatMot(), logsVault: [], plafond: null, sims: [], ...o };
    c.rpc = async (m, p) => {
      if (m === 'eth_chainId') return '0x2105';
      if (m === 'eth_blockNumber') return '0x64';
      if (m === 'eth_getBalance') return '0x' + (10n ** 16n).toString(16);
      if (m === 'eth_getLogs') { const q = p[0]; if (q.address === F) return [{ address: F, topics: [V.TOPIC.VaultCreated, '0x' + wa(OWNER), '0x' + wa(STOCK)], data: '0x' + wa(VA) + wa(POOL), blockNumber: '0x10', logIndex: '0x0', transactionHash: '0x' + '01'.repeat(32) }]; return c.logsVault; }
      if (m === 'eth_call') { const { to, data, from } = p[0]; if (to === F && data === V.SEL.KEEPER) return '0x' + wa(MOI); if (to === VA && data === V.SEL.state) return c.etat; if (from === MOI && to === VA) { const ain = BigInt('0x' + data.slice(74, 138)); c.sims.push(ain); if (c.plafond !== null && ain > c.plafond) throw Object.assign(new Error('execution reverted'), { data: (c.refus || SEL_PTC) + w(ain) }); return '0x' + w(1); } throw new Error('unexpected eth_call'); }
      if (m === 'eth_estimateGas') return '0x30000';
      if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + Math.floor(NOW / 1000).toString(16), baseFeePerGas: '0x1000000' };
      if (m === 'eth_maxPriorityFeePerGas') return '0x1';
      if (m === 'eth_getTransactionCount') return '0x7';
      if (m === 'eth_sendRawTransaction') { c.envoyes.push(p[0]); return '0x'; }
      if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
      throw new Error('unexpected ' + m);
    };
    return c;
  }
  const regle = { strategy: 'hold', sellLossPct: 8, takeProfitPct: 9, at: NOW - 1000, message: 'm', signature: '0x' };
  const run = async ({ etat = {}, logs = [], prix = 348.35, ch1 = 2.5, signee = true, plafond = null, refus = null } = {}) => {
    const c = chaine({ etat: etatMot(etat), logsVault: logs, plafond, refus });
    const dits = [];
    const marche = async () => ({ lignes: [{ adr: STOCK, sym: 'AAPLc', prix, liq: 133443, ch1, ch24: 1.2, vol24: 50000, agent: false }], achetables: new Set([STOCK]) });
    const k = K.creerKeeperAgentVault({ cle: CLE, factory: F, index: K.creerIndexAgentVault({ factory: F, factoryBlock: 16, pas: 999 }), rpc: c.rpc, marche, maintenant: () => NOW, journal: (x) => dits.push(x),
      strategie: signee ? (a) => (a === VA ? regle : null) : null });
    await k.tour();
    const tx = c.envoyes.map((raw) => parseTx(raw)), d = tx.length ? tx[0].data.toLowerCase() : '';
    const h = d ? '0x' + d.slice(266, 330) : null, rec = h ? k.decision(h) : null;
    return { tx, d, buy: d ? BigInt('0x' + d.slice(10, 74)) : null, amountIn: d ? BigInt('0x' + d.slice(74, 138)) : null, h, rec, sims: c.sims, dits, etat: k.etat() };
  };
  const brut = await run({ signee: false });
  const nonSigneActif = brut.tx.length === 1 && !!brut.rec && brut.rec.input.v === 1 && !('strategy' in brut.rec.input) && !brut.rec.regle;
  const a = await run({ etat: { usdc: 100e6 }, prix: 100, ch1: 0 });
  const holdAchete = a.tx.length === 1 && a.buy === 1n && a.amountIn === 5000000n && !!a.rec && a.rec.input.v === 2 && a.rec.input.strategy === 'hold' && a.rec.regle && a.rec.regle.message === 'm'
    && V.verifyTrade({ buy: true, amountIn: a.amountIn, decisionHash: a.h }, a.rec).verdict === 'MATCH';
  const tenu = { etat: { usdc: 0, stock: 1e8, value: 95e6, lastDir: 1 }, logs: [started(V, 20), achat(V, 21)], ch1: 0 };
  const s8 = await run({ ...tenu, prix: 92 });
  const cap = BigInt(Math.floor(5 / 92 * 0.98 * 1e8));
  const holdVend8 = s8.tx.length === 1 && s8.buy === 0n && s8.amountIn === cap && !!s8.rec && s8.rec.input.v === 2 && V.verifyTrade({ buy: false, amountIn: s8.amountIn, decisionHash: s8.h }, s8.rec).verdict === 'MATCH';
  const holdPas79 = (await run({ ...tenu, prix: 92.1 })).tx.length === 0 && (await run({ ...tenu, prix: 108.9 })).tx.length === 0 && (await run({ ...tenu, prix: 109 })).buy === 0n;
  /* PerTradeCap on a sell: asked again at once with a part halved (a new decision, its own record), up to 3 times, then halted with why */
  const gros = { ...tenu, etat: { ...tenu.etat, perTrade: 20e6 } }, capG = BigInt(Math.floor(20 / 92 * 0.98 * 1e8));
  const r1 = await run({ ...gros, prix: 92, plafond: capG >> 1n });
  const retryTranche = r1.tx.length === 1 && r1.buy === 0n && r1.amountIn === capG >> 1n && r1.sims.length === 2 && r1.sims[0] === capG && !!r1.rec && r1.rec.input.shrink === 1
    && V.verifyTrade({ buy: false, amountIn: r1.amountIn, decisionHash: r1.h }, r1.rec).verdict === 'MATCH' && r1.dits.some((x) => /sell refused by PerTradeCap: asked again with a part 2 times smaller/.test(x)) && r1.etat.compteurs.retraitsTranche === 1;
  const r2 = await run({ ...gros, prix: 92, plafond: 0n });
  /* $19.6 part: 1/2, 1/4, 1/8, 1/16 ($1.22) tried; 1/32 is under the $1 minimum (DustTrade): halted there, with why */
  const retryArret = r2.tx.length === 0 && r2.sims.length === 5 && r2.sims[4] === capG >> 4n && r2.etat.compteurs.ventesArretees === 1 && r2.etat.compteurs.retraitsTranche === 5 && r2.dits.some((x) => x.includes(V.COPY.holdCapHalt));
  /* a $1000 cap on a big holding: 1/256 of its part is still over $1, so it stops at the 8th halving (shrinkMax), with why */
  const r5 = await run({ ...tenu, etat: { ...tenu.etat, stock: 1e11, value: 92000e6, perTrade: 1000e6 }, prix: 92, plafond: 0n });
  const retryArretMax = r5.tx.length === 0 && r5.sims.length === 9 && r5.etat.compteurs.retraitsTranche === 8 && r5.etat.compteurs.ventesArretees === 1 && r5.dits.some((x) => x.endsWith(VA + ': ' + V.COPY.holdCapHalt));
  const r4 = await run({ ...gros, prix: 92, plafond: capG >> 2n, refus: SEL_PSC });
  const retryPoolShare = r4.tx.length === 1 && r4.buy === 0n && r4.amountIn === capG >> 2n && r4.sims.length === 3 && !!r4.rec && r4.rec.input.shrink === 2
    && V.verifyTrade({ buy: false, amountIn: r4.amountIn, decisionHash: r4.h }, r4.rec).verdict === 'MATCH' && r4.dits.some((x) => /sell refused by PoolShareCap: asked again with a part 4 times smaller/.test(x));
  const r3 = await run({ etat: { usdc: 100e6 }, prix: 100, ch1: 0, plafond: 0n });
  const retryPasAchat = r3.tx.length === 0 && r3.sims.length === 1;
  const suite = await run({ etat: { usdc: 5e6, stock: 9.5e7, value: 100e6, lastDir: 2 }, logs: [started(V, 20), achat(V, 21), vente(V, 22)], prix: 100, ch1: 0 });
  const holdSortieContinue = suite.tx.length === 1 && suite.buy === 0n;
  const fini = await run({ etat: { usdc: 99e6, stock: 0 }, logs: [started(V, 20), achat(V, 21), vente(V, 22)], prix: 100, ch1: 0 });
  const relance = await run({ etat: { usdc: 99e6, stock: 0 }, logs: [started(V, 20), achat(V, 21), vente(V, 22), started(V, 30)], prix: 100, ch1: 0 });
  const holdPasDeRachat = fini.tx.length === 0 && relance.tx.length === 1 && relance.buy === 1n;
  const tous = [brut, a, s8, suite, relance].flatMap((x) => x.tx.map((y) => y.data.toLowerCase().slice(0, 10)));
  const seulementTrade = tous.length === 5 && tous.every((s) => s === V.SEL.trade);
  return { nonSigneActif, holdAchete, holdVend8, holdPas79, holdSortieContinue, holdPasDeRachat, seulementTrade, retryTranche, retryArret, retryArretMax, retryPoolShare, retryPasAchat };
}

const NOMS = {
  msgAllerRetour: '(A) the signed text names the vault, chain 8453, the strategy, the two numbers and the time, and reads back to the same fields (take-profit "none" too)',
  msgStrict: '(A) a text that is not EXACTLY one the page writes is refused (a space more, another chain, a line more, another date, 8.000 for 8)',
  stopStrict: '(B) Claude 2026-11-23: the vault\'s stop must be at least 3 points over the sell-loss (8 % needs 11 %: 8.01 and 9 refused under 11 %; 7 accepted and 8 refused under 10 %), and the refusal says how to fix it',
  bornesSL: '(B) sell-loss 1..9.5 % only (0.5 and 9.6 refused, empty refused, 9.5 under a 20 % stop accepted): past ~10 % the vault\'s AnchorDrift blocks the sale',
  defauts89: '(B) the starting values are 8 % (sell-loss) and 9 % (take-profit)',
  stopBaisse: '(C) a stop lowered after the signature: the sell-loss used stays 3 points under it (10 % stop: sells at -7 %, not at -6.9 %)',
  tranchePlusPetite: '(C) a sell part halved `shrink` times (1/2, 1/8; at most 8 halvings, and under $1 = nothing), recorded in the input and replayed MATCH (the full part is then MISMATCH); a buy is never shrunk',
  tempsDeSortie: '(C) the full exit time: $30 in $10 parts at one an hour = 4 sales, about 180 min; one sale when it fits; the first 5 min after the last buy (Buy and hold\'s 300 s)',
  bornesTP: '(B) take-profit 1..9.5 % or none (0 and 9.6 refused, 9.5 accepted)',
  acheteParTranches: '(C) hold buys ONCE in chunks of at most the per-trade cap ($5 of $100; $3 left = $3; under $1 = nothing; a pool the Market cannot buy = nothing)',
  limitesJour: '(C) hold buys nothing when the trades-a-day or the 24 h volume cap is reached (the contract enforces both too)',
  tientSinon: '(C) between the two exits it holds (no order at $100 or $108 on a $100 cost)',
  vend8pas79: '(C) it SELLS the whole position at exactly -8 % ($92 on $100) and NOT at -7.9 % ($92.10)',
  vend9pas89: '(C) it sells at +9 % ($109) and NOT at +8.9 %; with no take-profit, nothing at +100 %',
  regleSigneeUtilisee: '(C) the SIGNED numbers are the ones used (5 % sells at $95 not $96; a 10 % take-profit sells at $110)',
  sortieContinue: '(C) after a sale it goes on selling what is left, even when the price came back (the per-trade cap splits the exit)',
  pasDeRachat: '(C) after a sale, sold out: NO re-buy with $99 in the vault, and it says it is done',
  nouveauStart: '(C) "sold since the Start" is read from the vault\'s own events: a new Started event begins a new run',
  inputV2: '(C) the hold decision input is version 2: the rules used (sell-loss, take-profit, their time) and the sold flag; version 1 is never taken for it',
  rejouMatch: '(C) verifyTrade replays a hold decision: MATCH',
  rejouFaux: '(C) verifyTrade: a forged record (other sell-loss), a trade the hold rule did not order, another amount: MISMATCH',
  rejouActif: '(C) verifyTrade still replays the earlier rule (version 1, the brain): MATCH',
  proprioAccepte: '(B) the vault OWNER\'s signature is accepted, stored and served (owner read on chain, never from the request)',
  nonProprioRefuse: '(B) a signature from a NON-owner is refused (401) and nothing is stored',
  rejeuRefuse: '(B) a replay (same text again, or an older time) is refused (409); a newer text replaces the rules',
  ageRefuse: '(B) a text older than 10 minutes, or more than 1 minute ahead, is refused; exactly 10 minutes is accepted',
  stopRefuse: '(B) the route refuses a sell-loss less than 3 points under the stop READ ON CHAIN (stop 11 %: 8.5 and 9 refused, 8 accepted), and says why',
  vaultInconnu: '(B) a vault not listed from the factory\'s events is refused (404)',
  limiteIp: '(B) the route is rate-limited per IP (10 a minute): the 11th is refused BEFORE any recovery or chain read; another IP still passes',
  lectureSeule: '(B) the store only ever asks eth_call: it never makes a chain write',
  restaurerReverifie: '(B) a restore checks every signature again: a record naming another owner is dropped',
  malForme: '(B) a short signature or an altered text is refused (400)',
  nonSigneActif: '(D) an UNSIGNED vault keeps the earlier rule: the decider hashes a version-1 input (the brain), as before',
  holdAchete: '(D) a signed hold vault: ONE buy of the per-trade cap ($5), its record is version 2 with the signed text, and the replay says MATCH',
  holdVend8: '(D) at -8 %: ONE sell, of at most the per-trade cap valued at the price (2 % margin), replay MATCH',
  holdPas79: '(D) at -7.9 % or +8.9 %: nothing sent; at +9 %: a sell',
  retryTranche: '(D) a sell refused by PerTradeCap is asked again at once with HALF the part: one sell sent, its record says shrink 1, replay MATCH, and the log says so',
  retryArret: '(D) still refused down to 1/16 of the part ($20 cap, $1.22): nothing sent after 5 tries, 1/32 is under the $1 minimum, the sale is halted with the plain reason (raise the max per trade, or Withdraw stock)',
  retryArretMax: '(D) a $1000 cap on a big holding: 9 tries down to 1/256 of the part (still over $1), then halted at the most halvings allowed, with the plain reason',
  retryPoolShare: '(D) a sell refused by PoolShareCap (the pool\'s depth) is asked again halved too: sent at 1/4 of the part, shrink 2 recorded, replay MATCH, and the log names PoolShareCap',
  retryPasAchat: '(D) a BUY refused by PerTradeCap is not retried smaller (one try)',
  holdSortieContinue: '(D) after a first sell chunk, the next decision sells again (exit in progress)',
  holdPasDeRachat: '(D) sold out after a sale: nothing sent; after a NEW Started event: it buys again',
  seulementTrade: '(D) every call the decider sent is trade() to the vault (nothing else, ever)',
};
const montrer = (r) => { for (const [k, v] of Object.entries(r)) t(NOMS[k] || k, v === true); };
montrer(verifsPur(V0));
montrer(await verifsStore(S0));
montrer(await verifsKeeper(K0));

/* ═══ (E) the route and the panel (source) ═══ */
{
  const srv = lire('serveur-web.js'), html = lire('agent.html'), js = lire('agent-page.js'), pg = lire('agent-vault-page.js'), st = lire('agent-vault-strategie.js'), av = lire('agent-vault.js');
  const bloc = srv.slice(srv.indexOf("if (AGENT_VAULT_FACTORY && chemin.startsWith('/api/agent-vault/')) {"), srv.indexOf("send(404, { ok: false, why: 'unknown agent-vault route' });"));
  t('(E) the route: POST only for /api/agent-vault/strategy (every other agent-vault route stays GET only), counted in the per-IP minute budget BEFORE the store, body at most 4 KB',
    bloc.includes("if (req.method !== 'GET' && !(req.method === 'POST' && chemin === '/api/agent-vault/strategy')) { send(405, { ok: false, why: 'GET only' }); return; }")
    && bloc.indexOf('if (n > 30) { send(429') < bloc.indexOf("if (chemin === '/api/agent-vault/strategy') {") && bloc.includes('lireCorpsMouche(req, 4096)') && bloc.includes('strategiesAgentVault.soumettre({ message: b && b.message, signature: b && b.signature, ip: k })')
    && bloc.includes('send(200, { ok: true, rules: strategiesAgentVault.lire(vault) });'));
  t('(E) the server hands the stored rules to the decider and keeps them on its volume (a restore re-checks the signatures)',
    srv.includes("strategie: (a) => (strategiesAgentVault && strategiesAgentVault.pourKeeper(a)) || (typeof keeperSpore !== 'undefined' && keeperSpore && keeperSpore.regleVault ? keeperSpore.regleVault(a) : null) }) : null;") && srv.includes("'agent-vault-strategies.json'") && srv.includes('strategiesAgentVault.restaurer(JSON.parse(readFileSync(FICHIER_AGENT_VAULT_REGLES'));
  t('(E) the store module holds no signing and no sending code (only recovery and eth_call)', !/eth_sendRawTransaction|eth_sendTransaction|signerEip1559|signerDigest|process\.env/.test(st) && /recupererAdresse/.test(st));
  /* 2026-11-23 (mission UX #5): the three limits are step 3 ("Your limits"); "How it trades" and the read-back line are under Details; the
   *   button that signs the rules is under More */
  const zone = html.slice(html.indexOf('<div class="etape" id="etape3"'), html.indexOf('</section>', html.indexOf('<div class="etape" id="etape3"')));
  const det = html.slice(html.indexOf('<details class="carte" id="details">'), html.indexOf('<details class="carte" id="commentCaMarche">'));
  const plusH = html.slice(html.indexOf('<details id="plus">'), html.indexOf('</details>', html.indexOf('<details id="plus">')));
  t('(E) the panel: no strategy choice (no radio), the sell-loss and take-profit fields with 8 and 9 (step 3), the button that signs them (More), the read-back line (Details)',
    !/type="radio"/.test(html) && /id="sellLoss"[^>]*value="8"/.test(zone) && /id="gain"[^>]*value="9"/.test(zone) && plusH.includes('<button type="button" id="vRegleSauver" hidden>Save sell rules</button>') && det.includes('<p class="note" id="stratVault" hidden></p>'));
  t('(E) Phil 2026-11-23: the panel says 8 % / 9 % are starting values, not proven to win, to change to fit you (the panel AND the 24/7 line), and the 3-point stop rule (the stop field, the live line)',
    /8 % and 9 % are starting values, not proven to win: change them to fit you\./.test(zone) && /At least 3 points more than “Sell if it drops”/.test(zone) && /<p class="regle" id="regleLigne" aria-live="polite"><\/p>/.test(zone) && V0.COPY.holdDefaults === 'Starting values, not proven to win: change them to fit you.' && pg.includes('COPY.holdDefaults'));
  t('(E) the page asks the wallet for personal_sign of the exact text, posts it, and reads the stored rules back (never assumed)',
    pg.includes("await eth().request({ method: 'personal_sign', params: [hex, compte()] })") && pg.includes("fetch('/api/agent-vault/strategy', { method: 'POST'") && pg.includes("fetch('/api/agent-vault/strategy?vault=' + st.p4.vault")
    && pg.includes('const c = checkStrategy(r, st.s.caps.stopLossBps);') && pg.includes('await lireRegle();'));
  t('(E) "24/7 uses the Active rule" is gone; the 24/7 line says the real state from the server (signed rules, or not signed yet)', !html.includes('24/7 uses the Active rule') && !js.includes('Active rule')
    && /holdRules: 'Running 24\/7 with Buy and hold/.test(av) && /holdUnsigned: 'Your wallet has not signed sell rules/.test(av));
  t('(E) Claude 2026-11-23: Buy and hold\'s 300 s between a buy and a sell is the panel\'s default, and the panel paints the full exit time and the stop rule (vSortie)',
    /id="vcInverse" min="60" max="604800" step="1" value="300"/.test(html) && html.includes('<p class="note" id="vSortie"></p>') && pg.includes("say('vSortie', (ex ? ex.text : '') + (g.ok ? '' : ' ' + COPY.holdStopGap + ' Now: ' + g.why + '.'));") && pg.includes('holdExitTime({ valueUsdc: val'));
  const ecran = zone.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ') + ' ' + ['holdRules', 'holdGain', 'holdUnsigned', 'holdUnread', 'holdSign', 'holdDefaults', 'holdStopGap', 'holdCapHalt'].map((k) => V0.COPY[k]).join(' ')
    + ' ' + [...pg.matchAll(/new Error\('([^']*)'/g)].map((x) => x[1]).join(' ') + ' Buy and hold, 24/7: your wallet signs your sell rules when the vault starts. Sell rules saved';
  const interdit = /\bkeeper\b|\bV7\b|\bv7\b|\bv2\b|\bV2\b|\breal\b|\bTWAP\b|\btwap\b/;
  t('(E) no internal name on screen ("keeper", "V7", "v2", "real", "TWAP") in the panel zone, the new 24/7 sentences or the page\'s refusals', !interdit.test(ecran) && ecran.length > 600, (interdit.exec(ecran) || []).join(''));
}

/* ═══ MUTANTS ═══ */
if (!process.argv[2]) {
  const ici = new URL('./', import.meta.url), dir = mkdtempSync(join(tmpdir(), 'keeper-hold-mut-'));
  const absolu = (s) => s.replace(/(from\s+|import\()'\.\/([^']+)'/g, (_, a, f) => a + "'" + new URL('./' + f, ici).href + "'");
  let n = 0, tues = 0, total = 0;
  const lot = async (fichier, verifs, mutants, etiquette) => {
    const src = absolu(lire(fichier));
    for (const [nom, de, vers, attendus] of mutants) {
      const mute = src.replace(de, vers), f = join(dir, 'm' + (n++) + '.mjs');
      let rouges = null, charge = true;
      if (mute !== src) { writeFileSync(f, mute); try { const M = await import(pathToFileURL(f).href); rouges = Object.entries(await verifs(M)).filter(([, v]) => v !== true).map(([k]) => k); } catch (e) { charge = false; rouges = ['(the mutant did not load: ' + String(e.message).slice(0, 80) + ')']; } }
      console.log('      mutant "' + nom + '": ' + (mute === src ? 'NOT APPLIED' : !charge ? rouges[0] : rouges.length ? 'RED on ' + rouges.join(', ') : 'SURVIVED'));
      const tue = mute !== src && charge && attendus.every((k) => rouges.includes(k));
      total += 1; if (tue) tues += 1;
      t('(M) ' + etiquette + ' — mutant killed by its own checks — ' + nom, tue, 'red on: ' + (rouges || []).join(', '));
    }
  };
  await lot('agent-vault.js', (M) => verifsPur(M), [
    ['the 3-point gap is dropped (sell-loss only under the stop)', 'if (!(Math.round(sl * 100) + B.stopGapPts * 100 <= stop))', 'if (!(Math.round(sl * 100) < stop))', ['stopStrict']],
    ['the lowered stop is not followed', 'const slEff = slSigne + STRATEGY_BOUNDS.stopGapPts <= stopPct + 1e-9 ? slSigne :', 'const slEff = true ? slSigne :', ['stopBaisse']],
    ['the smaller part is not applied', 'if (k > 0 && amountIn > (capRaw >> BigInt(k))) amountIn = capRaw >> BigInt(k);', '', ['tranchePlusPetite']],
    /* 2026-12-01: the line now ends with the optional keepBps (Spore cash reserve): same mutants, new anchor */
    ['the smaller part is not recorded in the input', 'sold: !!sold, shrink: k, ...(keep', 'sold: !!sold, shrink: 0, ...(keep', ['tranchePlusPetite']],
    ['the part shrinks without a floor', 'Math.max(0, Math.min(STRATEGY_BOUNDS.shrinkMax, Math.floor(Number(shrink)) || 0))', 'Math.max(0, Math.floor(Number(shrink)) || 0)', ['tranchePlusPetite']],
    ['the exit time forgets the first wait', "' The first sale can come ' + d(r) + ' after the last buy.'", "''", ['tempsDeSortie']],
    ['the sell-loss bounds are dropped', 'if (sellLossPct === null || !Number.isFinite(sl) || sl < B.sellLossMin || sl > B.sellLossMax)', 'if (sellLossPct === null || !Number.isFinite(sl))', ['bornesSL']],
    ['the take-profit ceiling is dropped', 'if (!Number.isFinite(tp) || tp < B.takeProfitMin || tp > B.takeProfitMax)', 'if (!Number.isFinite(tp) || tp < B.takeProfitMin)', ['bornesTP']],
    ['the signed text is not checked to be exact', 'return again === text ? x : null;', 'return x;', ['msgStrict']],
    ['an exit begun stops when the price comes back', 'if (x.sold && tient) {', 'if (false) {', ['sortieContinue']],
    ['it buys again after a sale', 'finis: x.sold ? [x.stock] : [], sortie: null', 'finis: [], sortie: null', ['pasDeRachat']],
    ['the sold flag is not recorded in the input', 'sold: !!sold, shrink: k, ...(keep', 'sold: false, shrink: k, ...(keep', ['pasDeRachat', 'inputV2']],
    ['a new Start does not begin a new run', '(!s || k(t) > k(s))', 'true', ['nouveauStart']],
    ['the signed sell-loss is ignored (8 % always)', 'sellLossPct: slEff, gainPct:', 'sellLossPct: 8, gainPct:', ['regleSigneeUtilisee']],
    ['an emptied take-profit becomes the 9 % default', 'gainPct: x.takeProfitPct === null ? null : Number(x.takeProfitPct)', 'gainPct: x.takeProfitPct === null ? undefined : Number(x.takeProfitPct)', ['vend9pas89']],
    ['a hold decision is replayed with the brain', 'const r = isHoldInput(record.input) ? holdFromInput(record.input) : brainFromInput(record.input);', 'const r = brainFromInput(record.input);', ['rejouMatch']],
    ['every replay is taken as a hold one', 'const r = isHoldInput(record.input) ? holdFromInput(record.input) : brainFromInput(record.input);', 'const r = holdFromInput(record.input);', ['rejouActif']],
    ['the replay does not compare the amount', 'if (args.buy !== trade.buy || args.amountIn !== trade.amountIn)', 'if (args.buy !== trade.buy)', ['rejouFaux']],
  ], 'pure');
  await lot('agent-vault-strategie.js', (M) => verifsStore(M), [
    ['the owner check is skipped', "if (signer !== owner) return refuse(401, 'the signature is not the vault owner\\'s');", '', ['nonProprioRefuse']],
    ['a replay is accepted (both checks gone)', /if \((avant|encore) && !\(x\.at > (avant|encore)\.at\)\) return refuse\(409, 'not newer than the rules already saved \(a replay\)'\);/g, '', ['rejeuRefuse']],
    ['an old text is accepted', 'if (!(now - x.at <= STRATEGY_BOUNDS.maxAgeMs))', 'if (false)', ['ageRefuse']],
    ['the stop read on chain is ignored', 'const c = checkStrategy(x, s.caps.stopLossBps);', 'const c = checkStrategy(x, 10000);', ['stopRefuse']],
    ['the per-IP limit is gone', 'if (n > L.perIpPerMin) return refuse(429', 'if (false) return refuse(429', ['limiteIp']],
    ['the per-IP limit is counted after the chain read', "    if (n > L.perIpPerMin) return refuse(429, 'too many requests this minute', { retryAfter: 60 - Math.floor((now % 60000) / 1000) });\n    parIp.n.set(k, n);\n", "    parIp.n.set(k, n);\n    await lireAppel(x.vault, SEL.OWNER).catch(() => null);\n    if (n > L.perIpPerMin) return refuse(429, 'too many requests this minute');\n", ['limiteIp']],
    ['a vault not from the factory is accepted', "if (estVault && !estVault(x.vault)) return refuse(404", "if (false) return refuse(404", ['vaultInconnu']],
    ['a restore trusts the stored owner', 'if (signer !== bas(r.owner)) continue;', '', ['restaurerReverifie']],
  ], 'store');
  await lot('keeper-agentvault.js', (M) => verifsKeeper(M), [
    ['the signed rules are never used', "const hold = !!regle && regle.strategy === 'hold';", 'const hold = false;', ['holdAchete', 'holdVend8']],
    ['a vault with no signed rules is run as hold', "const hold = !!regle && regle.strategy === 'hold';", "const hold = !regle || regle.strategy === 'hold';", ['nonSigneActif']],
    ['the decider is not told it already sold', 'rule: regle, sold: soldSinceStart(session) }) : decisionInput(champs);', 'rule: regle, sold: false }) : decisionInput(champs);', ['holdPasDeRachat', 'holdSortieContinue']],
    ['a PerTradeCap sell is not retried', "if (res || !(hold && !args.buy && (v.dernierRefus === 'PerTradeCap' || v.dernierRefus === 'PoolShareCap'))) break;", 'break;', ['retryTranche', 'retryArret']],
    ['a PoolShareCap sell is not retried', "|| v.dernierRefus === 'PoolShareCap'))) break;", '))) break;', ['retryPoolShare']],
    ['the smallest part has no $1 floor check', "if (!a2.args) { st.compteurs.ventesArretees += 1;", "if (false) { st.compteurs.ventesArretees += 1;", ['retryArret']],
    ['a buy is retried smaller too', "if (res || !(hold && !args.buy && (v.dernierRefus === 'PerTradeCap' || v.dernierRefus === 'PoolShareCap'))) break;", "if (res || !(hold && (v.dernierRefus === 'PerTradeCap' || v.dernierRefus === 'PoolShareCap'))) break;", ['retryPasAchat']],
    ['the halt says nothing', 'log(V.vault + \': \' + COPY.holdCapHalt); raisons.push', 'raisons.push', ['retryArretMax']],
    ['the halt under $1 says nothing', "log(V.vault + ': ' + COPY.holdCapHalt + ' (' + a2.why + ')'); raisons.push", 'raisons.push', ['retryArret']],
    ['the part is halved without end', 'if (k >= STRATEGY_BOUNDS.shrinkMax) {', 'if (k >= 99) {', ['retryArretMax']],
    ['the refusal name is not kept', 'pv(vault).dernierRefus = g.nom;', '', ['retryTranche']],
  ], 'decider');
  console.log('      mutants killed: ' + tues + '/' + total);
}

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
