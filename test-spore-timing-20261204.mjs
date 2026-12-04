/* test-spore-timing-20261204.mjs — a Spore's trades are TIMED (spore-timing.js, keeper-agentvault.js `moment`, serveur-web.js momentSpore).
 * PROVES: (A) the pure gate: frozen reference = no buy and no hold sale; a buy waits for the pool at/under the reference up to the
 *   genome's wait, then buys anyway; a read failure holds nothing back. (B) the genome rule carries `timing` + `entryWaitS` and the
 *   decision input does not (replayed decisions unchanged). (C) the REAL keeper on a fake chain: held / sent as the gate says, the wait
 *   ends after its time, an owner-signed rule is never timed. (D) the server wiring. Then mutants of the key lines, each expected RED.
 * DOES NOT PROVE: a trade on Base, that a cheaper entry earns money (measured: +0.21 % vs -0.19 % over the reference on 34 buys, 2 days). */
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
import * as T0 from './spore-timing.js';
import * as SP0 from './spore.js';

const LIVE = (gapPct, fraicheur = 'A_JOUR', ageS = 30) => ({ fraicheur, gapPct, ageS });
function verifsPur(T) {
  const nowS = 1000000;
  const r = {};
  r.wait = T.entryWaitS({ patienceRounds: 0 }) === 0 && T.entryWaitS({ patienceRounds: 30 }) === 43200 && T.entryWaitS({ patienceRounds: 15 }) === 21600
    && T.entryWaitS({ patienceRounds: 99 }) === 43200 && T.entryWaitS({}) === 0;
  const g = (o) => T.sporeTimingGate({ waitS: 3600, waitingSinceS: null, nowS, ...o });
  r.unread = g({ buy: true, read: null }).go === true && g({ buy: true, read: LIVE(0.5, 'A_JOUR', 400) }).go === true && g({ buy: false, read: LIVE(0.5, 'DERNIERE_VALEUR', 400) }).go === true;
  r.frozenBuy = g({ buy: true, read: LIVE(-1, 'DERNIERE_VALEUR') }).go === false && g({ buy: true, read: LIVE(-1, 'PERIME') }).go === false && g({ buy: true, read: LIVE(-1, 'FIGE_PAUSE') }).go === false;
  r.frozenSell = g({ buy: false, read: LIVE(0, 'DERNIERE_VALEUR') }).go === false && g({ buy: false, read: LIVE(0, 'PERIME') }).go === false && /frozen/.test(g({ buy: false, read: LIVE(0, 'PERIME') }).why);
  r.openSell = g({ buy: false, read: LIVE(2) }).go === true;
  r.cheap = g({ buy: true, read: LIVE(-0.1) }).go === true && g({ buy: true, read: LIVE(0) }).go === true && g({ buy: true, read: LIVE(null) }).go === true;
  r.impatient = g({ buy: true, read: LIVE(0.3), waitS: 0 }).go === true;
  const w1 = g({ buy: true, read: LIVE(0.3) });
  r.waits = w1.go === false && w1.waitingSinceS === nowS && /cheaper entry/.test(w1.why)
    && g({ buy: true, read: LIVE(0.3), waitingSinceS: nowS - 3599 }).go === false && g({ buy: true, read: LIVE(0.3), waitingSinceS: nowS - 3599 }).waitingSinceS === nowS - 3599
    && g({ buy: true, read: LIVE(0.3), waitingSinceS: nowS - 3600 }).go === true && g({ buy: true, read: LIVE(0.3), waitingSinceS: nowS - 3600 }).waitingSinceS === null;
  return r;
}
function verifsRegle() {
  const gn = SP0.genome('0x' + '3c'.repeat(32));
  const rule = SP0.sporeHoldRuleFromGenome(gn);
  const inp = V0.holdInput({ rule, sold: false, tick: 1, owner: OWNER, stock: STOCK, row: { adr: STOCK, prix: 100, liq: 1, ch1: 0, ch24: 0, vol24: 1 }, achetable: true, st: V0.decodeState(etatMot()), cost: 0, nowSec: 1 });
  return { regle: rule.timing === true && rule.entryWaitS === T0.entryWaitS(gn) && rule.entryWaitS > 0 && !('timing' in inp) && !('entryWaitS' in inp) && !JSON.stringify(inp).includes('entryWait') };
}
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
  const SPORE = { strategy: 'hold', sellLossPct: 8, takeProfitPct: 9, at: null, message: 'spore genome', signature: null, timing: true, entryWaitS: 3600 };
  const SIGNEE = { strategy: 'hold', sellLossPct: 8, takeProfitPct: 9, at: NOW - 1000, message: 'm', signature: '0x' };
  const tenu = { etat: { usdc: 0, stock: 1e8, value: 95e6, lastDir: 1 }, logs: [started(V, 20), achat(V, 21)] };
  const keeper = ({ etat = { usdc: 100e6 }, logs = [], prix = 100, regle = SPORE, moment, horloge }) => {
    const c = chaine({ etat: etatMot(etat), logsVault: logs });
    const marche = async () => ({ lignes: [{ adr: STOCK, sym: 'AAPLc', prix, liq: 133443, ch1: 0, ch24: 1.2, vol24: 50000, agent: false }], achetables: new Set([STOCK]) });
    const k = K.creerKeeperAgentVault({ cle: CLE, factory: F, index: K.creerIndexAgentVault({ factory: F, factoryBlock: 16, pas: 999 }), rpc: c.rpc, marche, maintenant: horloge || (() => NOW), journal: () => {},
      strategie: (a) => (a === VA ? regle : null), ...(moment === undefined ? {} : { moment }) });
    return { k, c };
  };
  const once = async (o) => { const { k, c } = keeper(o); const r = await k.tour(); return { n: c.envoyes.length, why: String(r && r.pourquoi || ''), etat: k.etat() }; };
  const r = {};
  const cher = await once({ moment: () => LIVE(0.3) });
  r.kHeld = cher.n === 0 && /cheaper entry/.test(cher.why) && cher.etat.compteurs.attentesMoment === 1;
  r.kCheap = (await once({ moment: () => LIVE(-0.2) })).n === 1;
  const gel = await once({ moment: () => LIVE(-1, 'DERNIERE_VALEUR') });
  r.kFrozenBuy = gel.n === 0 && /frozen/.test(gel.why);
  r.kFrozenStop = (await once({ ...tenu, prix: 92, moment: () => LIVE(0, 'DERNIERE_VALEUR') })).n === 0 && (await once({ ...tenu, prix: 92, moment: () => LIVE(0) })).n === 1;
  r.kUnread = (await once({ moment: () => null })).n === 1 && (await once({ moment: () => { throw new Error('x'); } })).n === 1 && (await once({})).n === 1;
  r.kSigned = (await once({ regle: SIGNEE, moment: () => LIVE(-1, 'DERNIERE_VALEUR') })).n === 1;
  /* the wait ends: the same keeper asked again after its re-read delay, then after the genome's wait */
  let t = NOW; const { k, c } = keeper({ moment: () => LIVE(0.3), horloge: () => t });
  await k.tour(); const a0 = c.envoyes.length;
  t = NOW + 6 * 60000; await k.tour(); const a1 = c.envoyes.length;
  t = NOW + 3601000; await k.tour(); const a2 = c.envoyes.length;
  r.kWaitEnds = a0 === 0 && a1 === 0 && a2 === 1;
  return r;
}
function verifsServeur() {
  const s = lire('serveur-web.js');
  return { serveur: s.includes('const gazVaults = { moment: momentSpore, apresEnvoi:') && s.includes('if (r.row) GAP_FWD.dernier = r.row;')
    && s.includes("const FRAICHEUR_CODE = Object.freeze({ A: 'A_JOUR', D: 'DERNIERE_VALEUR', P: 'PERIME', F: 'FIGE_PAUSE' });")
    && /function momentSpore\(\{ stock \}\) \{[\s\S]{0,700}ageS: \(Date\.now\(\) - Number\(row\.m\) \* 60000\) \/ 1000/.test(s)
    && (s.match(/\.\.\.gazVaults/g) || []).length >= 2 };
}
const NOMS = { wait: '(A) entryWaitS: patience 0..30 -> 0..12 h, clamped, absent = 0', unread: '(A) a reference not read (null, or older than 5 min) holds nothing back',
  frozenBuy: '(A) frozen reference (weekend, stale, paused): no buy', frozenSell: '(A) frozen reference: no hold-rule sale either', openSell: '(A) market open: a sale goes',
  cheap: '(A) pool at or under the reference (or gap unread): the buy goes at once', impatient: '(A) wait 0 (impatient genome): buys at once even above the reference',
  waits: '(A) above the reference: waits, keeps when it started, buys once its wait is over', regle: '(B) the genome rule carries timing + entryWaitS, the decision input does not',
  kHeld: '(C) keeper: a Spore buy above the reference is held, counted, with its reason', kCheap: '(C) keeper: at or under the reference the buy is sent',
  kFrozenBuy: '(C) keeper: frozen reference, no buy', kFrozenStop: '(C) keeper: frozen reference holds the hold-rule stop; open market sends it',
  kUnread: '(C) keeper: no read, a throwing reader, or no reader at all: the buy is sent', kSigned: '(C) keeper: an owner-signed rule is never timed',
  kWaitEnds: '(C) keeper: held, still held after its re-read, sent once its wait is over', serveur: '(D) server: momentSpore wired into both keepers, fed by the recorder\'s last row' };
const montrer = (r) => { for (const [k, v] of Object.entries(r)) t(NOMS[k] || k, v === true); };
montrer(verifsPur(T0)); montrer(verifsRegle()); montrer(await verifsKeeper(K0)); montrer(verifsServeur());
/* mutants: each loaded from a temp copy, imports made absolute */
const dir = mkdtempSync(join(tmpdir(), 'mut-timing-'));
const charger = async (fichier, de, vers, tag) => {
  let src = lire(fichier); if (src.split(de).length !== 2) throw new Error('mutant pattern not found once: ' + tag);
  src = src.replace(de, () => vers).replace(/from '\.\/([^']+)'/g, (_, f) => "from '" + pathToFileURL(join(process.cwd(), f)).href + "'");
  const p = join(dir, tag + '.mjs'); writeFileSync(p, src); return import(pathToFileURL(p).href);
};
let tues = 0, total = 0;
const mutant = async (nom, fichier, de, vers, juge) => { total++; let rouge = false; try { const M = await charger(fichier, de, vers, 'm' + total); rouge = await juge(M); } catch (e) { rouge = true; } if (rouge) tues++; t('(M) ' + nom + ' — mutant killed', rouge); };
const pasTout = (r) => Object.values(r).some((x) => x !== true);
await mutant('frozen check dropped', 'spore-timing.js', 'if (FROZEN.includes(read.fraicheur)) {', 'if (false) {', (M) => pasTout(verifsPur(M)));
await mutant('at-the-reference becomes strictly under', 'spore-timing.js', 'if (gap <= ENTRY_MARGIN_PCT)', 'if (gap < ENTRY_MARGIN_PCT)', (M) => pasTout(verifsPur(M)));
await mutant('wait end off by one', 'spore-timing.js', 'if (Number(nowS) - since >= w)', 'if (Number(nowS) - since > w)', (M) => pasTout(verifsPur(M)));
await mutant('a stale read treated as fresh', 'spore-timing.js', 'Number(read.ageS) <= TIMING_READ_MAX_AGE_S', 'true', (M) => pasTout(verifsPur(M)));
await mutant('keeper forgets when the wait started', 'keeper-agentvault.js', 'v.attenteAchat = t.waitingSinceS;', 'v.attenteAchat = null;', async (M) => pasTout(await verifsKeeper(M)));
await mutant('keeper times every hold rule', 'keeper-agentvault.js', "if (hold && regle.timing === true && typeof moment === 'function') {", "if (hold && typeof moment === 'function') {", async (M) => pasTout(await verifsKeeper(M)));
await mutant('keeper ignores the gate', 'keeper-agentvault.js', 'if (!t.go) {', 'if (false) {', async (M) => pasTout(await verifsKeeper(M)));
console.log('      mutants killed: ' + tues + '/' + total);
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
