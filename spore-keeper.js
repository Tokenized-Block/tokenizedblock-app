/* spore-keeper.js -- 2026-11-29. The server's keeper of the living Spores' BODIES (contract D:\tmp\forge-spore, NOT DEPLOYED). Env-gated:
 *   without SPORE_FACTORY (or with a malformed one) it is OFF and makes ZERO RPC calls.
 * It does NOT trade stocks: each stock vault (AgentVault R7) of a body is traded by keeper-agentvault.js with the existing brain, because
 *   the body names the same gas-only key as each vault's keeper. This keeper runs the BODY BRAIN (spore.js decideBody / choosePartner):
 *   one body action per round, simulated first, then sent.
 * What it ever sends (verifierEnvoiSpore throws BEFORE the signature otherwise), value 0, chain 8453, gas / fee within the caps:
 *   - reveal() / grow() / sleep() / wake() / feed(i, amt) / pull(i, amt) to a Spore listed from the factory's own Hatched / Bred events,
 *     exactly as the brain planned it;
 *   - breed(a, b, fromA, fromB) to the factory, both listed, exactly as choosePartner planned it;
 *   - (v1.3) predict(assetId, 0, end) to a listed Spore, exactly as decidePredict planned it: the CONTRACT pays only within the budget
 *     its owners set (0 by default), once a UTC day; the game's own rules decide if the market may open (simulated first).
 *   - (v1.6, only when the factory answers a non-zero purseMaker() naming this factory) revive() to a known Spore read braked() = true;
 *     fundPurse(amt) to a known Spore whose purse is the maker's purseOf(body), within that purse's fundCap; familyGive(to, amt) only ON
 *     that body's own purse, only to another known Spore, within the day's family budget left and what the purse holds.
 *   - (v1.6, only with SPORE_X402_NEWS=1 and a linked purse maker) approvePayment(to, value, validBefore, nonce) only ON a known Spore's own
 *     purse, only to a payee the purse answered payee(to) = true this round, value <= the service budget left read on chain this round.
 *     v1.9: news is bought only before an action on a stock (bet, solo bet, cash into a stock vault) and read by spore.js newsGate().
 * Money: the contract keeps every USDC inside the Spore family (body <-> its own vaults, a child within the breeding allowance; v1.6: a
 *   gift from a Spore's purse to a Spore of the same sole person, SporePurse.familyGive refuses any other for the keeper). */
const ZERO = /^0x0{40}$/;
import { adresseDe } from './signeur-secp256k1.js';
import { selecteur } from './keccak.js';
import { signerEip1559 } from './tx-eip1559.js';
import { BORNES_DEFAUT, budgetOk } from './prediction-keeper.js';
import { TREND_LOOKBACK_S } from './prediction.js';
import { familyOf } from './spore-gas.js';
import { deskStep, deskData, deskFromEnv, DESK } from './spore-gasdesk.js';
import { decideLend, lendData, LEND_SEL, UINT_MAX } from './spore-lend.js';
import { decodeState, anchorFreeze, longFrozen, checkStart, decodeInt, SEL } from './agent-vault.js';
import { awakeGenes, paysFor } from './spore-genes.js';
import { lireInclusion } from './inclusion-tx.js';
import { simRefusee } from './simulation-lue.js';
import { SP_SEL, SP_TOPIC, spData, spRead, decideBody, decidePredict, decideBet, decideClaim, decideForwardLate, holdValue, choosePartner, genome, sporeHoldRuleFromGenome, bodyValue,
  holdRule, stakedOpen, decideSoloStep, decideSoloOpen, soloTrend, SOLO_WINDOWS, decideFamily, decideRevive, decideReviveSelf, decideBreedHelp, purseStep, purseDefaults, familyBudgetLeft, newsSignal, pullRoomLeft,
  cashWant, planCash, giftRoom, planGiftKeep, lifeStage, decideNurture, countNurture, ADULT_VALUE, decideGrownUp, SOLO_MIN_MOVE_TICKS, cushionPull, cushionHolds, cushionFeedOver } from './spore.js';
import { creerClientX402, xpData, headlinesOf } from './x402-purse-client.js';
import { KEEPER_TOOLS, toolsGate } from './spore-tools.js';
import { randomBytes as aleaNode } from 'node:crypto';

const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const msg = (e) => String((e && e.message) || e);
/* review N1 (2026-12-03): a revert = this older Spore has no such function. Anything else = not read: the Spore is left out of this round, never decided on a guess. */
const absent = (e) => { if (!/revert|execution|opcode/i.test(msg(e))) throw e; };
const w = (hex, i = 0) => { const m = low(hex).replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };
const adr = (hex, i = 0) => { const v = w(hex, i); return v === null ? null : '0x' + v.toString(16).padStart(40, '0'); };
/** a dynamic uint256[] return (picks()) */
const words = (hex) => { const n = Number(w(hex, 1) ?? 0n); const out = []; for (let i = 0; i < n && i < 16; i++) out.push(Number(w(hex, 2 + i))); return out; };

export function sporeFactoryFromEnv(v) { const x = low(v).trim(); return ADR.test(x) ? x : null; }

/** how many included transactions a keeper keeps for the page's live feed (memory only) */
export const HISTORIQUE_MAX = 200;
/** throws BEFORE any signature unless tx is exactly the planned call, to a known Spore (or the factory for breed) */
export function verifierEnvoiSpore(tx, { spores, factory, chainId, bornes = BORNES_DEFAUT, prevu, jeu = null, solo = null, purses = null, desk = null }) {
  const d = low(tx.data), to = low(tx.to);
  if (!prevu) throw new Error('spore keeper: only a planned call is ever sent');
  /* v1.6: purses.byBody = body -> { purse (the maker's purseOf(body), or null before the first fundPurse), balance, fundCap, budgetLeft },
   *   filled only from the chain and only on a v1.6 factory; empty on v1.5, so no purse call can pass there */
  const pb = purses && purses.byBody instanceof Map ? purses.byBody : new Map();
  if (prevu.kind === 'fundPurse') {
    const body = low(prevu.body), p = pb.get(body);
    if (to !== body || !spores.has(to) || !p) throw new Error('spore keeper: fundPurse only to a known Spore of a v1.6 factory');
    const amt = BigInt(prevu.amount || 0n);
    if (amt <= 0n || p.fundCap === null || p.fundCap === undefined || BigInt(p.balance || 0n) + amt > BigInt(p.fundCap)) throw new Error('spore keeper: fundPurse within the purse fundCap only');
    if (d !== spData.fundPurse(amt)) throw new Error('spore keeper: fundPurse must be exactly as planned');
  } else if (prevu.kind === 'familyGive') {
    const body = low(prevu.body), p = pb.get(body), dest = low(prevu.to);
    if (!spores.has(body) || !p || !ADR.test(low(p.purse)) || ZERO.test(low(p.purse)) || to !== low(p.purse)) throw new Error('spore keeper: familyGive only on that known Spore\'s own purse');
    if (!ADR.test(dest) || !spores.has(dest) || dest === body || dest === to) throw new Error('spore keeper: familyGive only to another known Spore');
    const amt = BigInt(prevu.amount || 0n);
    if (amt <= 0n || amt > BigInt(p.budgetLeft || 0n) || amt > BigInt(p.balance || 0n)) throw new Error('spore keeper: familyGive within the day\'s family budget and the purse balance only');
    if (d !== spData.familyGive(dest, amt)) throw new Error('spore keeper: familyGive must be exactly as planned');
  } else if (prevu.kind === 'collect') {
    /* 2026-12-03 the gas desk: take the one payment a known Spore's own purse allowed; the desk pays nobody but the keeper */
    const body = low(prevu.body), p = pb.get(body);
    if (!ADR.test(low(desk)) || to !== low(desk) || !spores.has(body) || !p || !ADR.test(low(p.purse)) || low(p.purse) !== low(prevu.purse)) throw new Error('spore keeper: collect only on the gas desk, from a known Spore\'s own purse');
    if (!/^0x[0-9a-f]{64}$/.test(low(prevu.nonce)) || d !== deskData.collect(prevu.purse, prevu.value, prevu.validBefore, prevu.nonce)) throw new Error('spore keeper: collect must be exactly as planned');
  } else if (prevu.kind === 'convert') {
    if (!ADR.test(low(desk)) || to !== low(desk) || d !== deskData.convert()) throw new Error('spore keeper: convert only on the gas desk');
  } else if (prevu.kind === 'approvePayment' || prevu.kind === 'payGas') {
    if (prevu.kind === 'payGas' && (!ADR.test(low(desk)) || low(prevu.to) !== low(desk))) throw new Error('spore keeper: network fees are paid to the gas desk only');
    if (prevu.kind === 'payGas' && BigInt(prevu.value || 0n) > DESK.max) throw new Error('spore keeper: network fees over the most one payment may be');
    /* v1.6 x402: the facts are this round's chain reads (purses.x402: body -> { purse, payees, serviceLeft }), set just before the send */
    const body = low(prevu.body), p = pb.get(body), x = purses && purses.x402 instanceof Map ? purses.x402.get(body) : null;
    if (!spores.has(body) || !p || !x || !ADR.test(low(p.purse)) || ZERO.test(low(p.purse)) || low(x.purse) !== low(p.purse) || to !== low(p.purse)) throw new Error('spore keeper: approvePayment only on that known Spore\'s own purse');
    const payee = low(prevu.to);
    if (!ADR.test(payee) || ZERO.test(payee) || !(x.payees instanceof Set) || !x.payees.has(payee)) throw new Error('spore keeper: approvePayment only to a payee the purse lists (read this round)');
    const v = BigInt(prevu.value || 0n);
    if (v <= 0n || x.serviceLeft === null || x.serviceLeft === undefined || v > BigInt(x.serviceLeft)) throw new Error('spore keeper: approvePayment within the service budget left read on chain only');
    if (!Number.isSafeInteger(Number(prevu.validBefore)) || Number(prevu.validBefore) <= 0 || !/^0x[0-9a-f]{64}$/.test(low(prevu.nonce))) throw new Error('spore keeper: approvePayment needs a window and a 32-byte nonce');
    if (d !== xpData.approvePayment(payee, v, prevu.validBefore, prevu.nonce)) throw new Error('spore keeper: approvePayment must be exactly as planned');
  } else if (prevu.kind === 'forwardLate') {
    /* contracts v1.9: the purse itself decides where (its heir(), same person, same DNA); the call carries no address and no amount */
    const body = low(prevu.body), p = pb.get(body);
    if (!spores.has(body) || !p || !ADR.test(low(p.purse)) || ZERO.test(low(p.purse)) || to !== low(p.purse)) throw new Error('spore keeper: forwardLate only on that known Spore\'s own purse');
    if (d !== spData.forwardLate()) throw new Error('spore keeper: forwardLate must be exactly as planned');
  } else if (prevu.kind === 'lend' || prevu.kind === 'unlend' || prevu.kind === 'toBody') {
    /* v1.11 (spore-lend.js): only ON that known Spore's own purse, read this round with its lending facts (a lending factory only) */
    const body = low(prevu.body), p = pb.get(body), amt = BigInt(prevu.amount || 0n);
    const bk = purses && purses.braked instanceof Set ? purses.braked : new Set();
    if (!spores.has(body) || !p || !ADR.test(low(p.purse)) || ZERO.test(low(p.purse)) || to !== low(p.purse) || p.lent === null || p.lent === undefined) throw new Error('spore keeper: ' + prevu.kind + ' only on that known Spore\'s own lending purse');
    if (amt <= 0n) throw new Error('spore keeper: ' + prevu.kind + ' of nothing');
    if (prevu.kind === 'lend') {
      if (bk.has(body)) throw new Error('spore keeper: a braked Spore never lends');
      if (p.lendRoom === null || p.lendRoom === undefined || amt > BigInt(p.lendRoom) || amt > BigInt(p.balance || 0n)) throw new Error('spore keeper: lend within its lend room and its purse balance only');
    } else if (prevu.kind === 'unlend') {
      if (bk.has(body) ? amt !== UINT_MAX : amt > BigInt(p.lent)) throw new Error('spore keeper: unlend at most what it lent (everything, on a braked Spore)');
    } else {
      if (bk.has(body)) throw new Error('spore keeper: never toBody on a braked Spore (its owners collect from the purse)');
      if (amt > BigInt(p.balance || 0n)) throw new Error('spore keeper: toBody within the purse balance only');
    }
    if (d !== lendData[prevu.kind](amt)) throw new Error('spore keeper: ' + prevu.kind + ' must be exactly as planned');
  } else if (prevu.kind === 'revive') {
    /* forge-spore 0f3be75: only a Spore read braked() = true on a v1.6 factory (never on v1.5: the set stays empty there) */
    const bk = purses && purses.braked instanceof Set ? purses.braked : new Set();
    if (to !== low(prevu.body) || !spores.has(to) || !bk.has(to)) throw new Error('spore keeper: revive only to a known Spore read braked');
    if (d !== spData.revive()) throw new Error('spore keeper: revive must be exactly as planned');
  } else if (prevu.kind === 'soloBuy' || prevu.kind === 'soloSell') {
    /* v1.5 (review 15): a trade only through a known Spore's desk (read from the chain), exactly as planned; the desk trades as owner */
    if (!solo || !solo.desks || !solo.desks.has(to) || to !== low(prevu.desk)) throw new Error('spore keeper: a solo trade only through a known desk');
    const want = prevu.kind === 'soloBuy' ? spData.soloBuy(prevu.stock, prevu.minOut) : spData.soloSell(prevu.stock, prevu.minOut);
    if (d !== want) throw new Error('spore keeper: solo trade must be exactly as planned');
  } else if (prevu.kind === 'soloClose') {
    if (!solo || !solo.desks || !solo.desks.has(to) || to !== low(prevu.desk) || d !== spData.soloClose(prevu.stock)) throw new Error('spore keeper: solo close only to a known desk, as planned');
  } else if (prevu.kind === 'grownUp') {
    /* contracts v1.7: the factory's public grownUp(child), for a Spore this keeper knows, exactly as planned */
    if (to !== low(factory) || !spores.has(low(prevu.child))) throw new Error('spore keeper: grownUp only to the factory, for a known Spore');
    if (d !== spData.grownUp(prevu.child)) throw new Error('spore keeper: grownUp must be exactly as planned');
  } else if (prevu.kind === 'breed') {
    if (to !== low(factory) || !spores.has(low(prevu.a)) || !spores.has(low(prevu.b))) throw new Error('spore keeper: breed only to the factory, for two known Spores');
    if (d !== spData.breed(prevu.a, prevu.b, prevu.fromA, prevu.fromB)) throw new Error('spore keeper: breed must be exactly as planned');
  } else if (prevu.kind === 'flush') {
    /* v1.4: the hatch fees -> TBLOCK for the holders' vault, one chunk, with the quoted minimum (the factory can pay nobody else) */
    if (to !== low(factory) || d !== spData.flushFees(prevu.minOut)) throw new Error('spore keeper: flushFees only to the factory, exactly as planned');
  } else if (prevu.kind === 'claim') {
    /* v1.4: the game's claimFor pays the better (a known Spore), never the caller */
    if (!ADR.test(low(jeu)) || to !== low(jeu) || !spores.has(low(prevu.body)) || d !== spData.claimFor(prevu.id, prevu.body)) throw new Error('spore keeper: claimFor only to the game, for a known Spore, as planned');
  } else {
    if (to !== low(prevu.body) || !spores.has(to)) throw new Error('spore keeper: a body call only to a known Spore, as planned');
    const want = { reveal: spData.reveal(), grow: spData.grow(), sleep: spData.sleep(), wake: spData.wake(),
      feed: prevu.kind === 'feed' ? spData.feed(prevu.i, prevu.amount) : null, pull: prevu.kind === 'pull' ? spData.pull(prevu.i, prevu.amount) : null,
      predict: prevu.kind === 'predict' ? spData.predict(prevu.assetId, prevu.predKind, prevu.obsEnd) : null,
      bet: prevu.kind === 'bet' ? spData.bet(prevu.id, prevu.side, prevu.amount) : null,
      soloFund: prevu.kind === 'soloFund' ? spData.soloFund(prevu.pair, prevu.amount) : null }[prevu.kind];
    if (!want || d !== want) throw new Error('spore keeper: only reveal / grow / sleep / wake / feed / pull / predict / bet / soloFund, exactly as planned');
  }
  if (BigInt(tx.value || 0) !== 0n) throw new Error('spore keeper: value must be 0');
  if (BigInt(tx.chainId) !== BigInt(chainId)) throw new Error('spore keeper: wrong chain');
  /* v1.7 (01/12, measured on a fork): a birth also admits the child to the game and makes its solo desk = 11.58 M gas; only breed may go up
   *   to gasMaxBreed (14 M, under Base's 16,777,216 per transaction), every other call keeps gasMaxParTx */
  const capGas = prevu && prevu.kind === 'breed' ? BigInt(bornes.gasMaxBreed ?? 14000000) : BigInt(bornes.gasMaxParTx);
  if (BigInt(tx.gas) > capGas) throw new Error('spore keeper: gas above the cap');
  if (BigInt(tx.maxFeePerGas) > BigInt(bornes.maxFeeWei)) throw new Error('spore keeper: fee above the cap');
  return true;
}

export function creerKeeperSpore({ factory = null, factoryBlock = null, usdc = null, cle = null, keeperAttendu = null, chaine = 8453, rpc = null, rpcEnvoi = null,
  journal = () => {}, bornes: bIn = {}, maintenant = () => Date.now(), exclusif = (fn) => fn(), desactive = null, jeuPrediction = null, marchesOuverts = null, misesConnues = null,
  gasDesk = null /* 2026-12-03: the gas desk the purses of this factory pay network fees to (spore-gasdesk.js); null = nobody is billed */,
  lends = false /* 2026-12-05 v1.11: its purses may lend to a savings vault: lent() is read and counts in a Spore's value */,
  lendRule = false /* 2026-12-05 (SPORE_LEND=on): the keeper lends idle USDC (spore-lend.js); off = it only brings a braked Spore's savings home */,
  cushion = false /* 2026-12-06 (P1): in hold mode, CUSHION_BPS of what was put in is pulled out of its cash-only vaults before they buy (spore.js cushionPull) */,
  deskAtBirth = false /* game832: v1.10, the desk is on this factory's tools list from creation: a Spore is billed before its purse exists */,
  gaz = null /* 2026-12-03: the gas ledger every Spore keeper shares (spore-gas.js); null = no pace */,
  factoryList = false /* game829: also read the Spores from the factory's own list (the newest factory only: a moved body is known by its log) */,
  memoireGenes = null /* { lire, ecrire }: the shadow count across a restart */,
  memoireDecouverte = null /* game926 { lire, ecrire }: the history already read (cursor, Spores, births, moves), checked on chain at load */,
  memoireAncres = null /* game925 { lire, ecrire }: each vault's FIRST Started (base0, anchor0), a fact that never changes, kept across a restart */,
  genes = 'off' /* 2026-12-03 (spore-genes.js): 'on' = the dormant genes decide; 'shadow' = as before, and what they would have changed is noted; 'off' */,
  holdUsdc = false /* 2026-12-05 (GB-24 round 2, Phil t1064u): hold-USDC mode: no new risk (no solo bet, no cash into a stock vault, no bet without an outsider already on the other side, no re-buy after an exit); what is held is untouched */,
  lateBets = false /* 2026-12-05 evening: in hold mode, the late-leader bet (spore-late.js) only when this is on; off by default (it would win only against outside players, through the late-bet hole) */,
  pasLogs = 9000, fenetresParTour = 10, corpsParTour = 12, maxSpores = 5000, x402News = null, liquidite = null,
  deplace = () => false /* 2026-12-02: has this body moved to a newer factory? (never revived, never refilled) */, plusDeParis = () => false /* a newer factory is open: no new market bet, so the Spore can move once its bets are settled */, minTrade = null /* 2026-12-02: the trade floor of this factory's stock vaults (v1.7: 500000); null = 1 USDC */ } = {}) {
  /* a body grow() deploys one R7 vault (~3-4 M gas measured on the fork): the gas cap of THIS keeper is raised for that call only */
  const bornes = { ...BORNES_DEFAUT, gasMaxParTx: 8000000, ...bIn };
  const off = (pourquoi) => ({ etat: () => ({ etat: 'OFF', pourquoi, adresse: null }), tour: async () => ({ fait: false, pourquoi }), demarrer: () => false, arreter: () => {}, corps: () => [] });
  if (desactive) return off(String(desactive));
  const FAC = sporeFactoryFromEnv(factory);
  if (!FAC) return off('SPORE_FACTORY is not set: the Spore keeper is off (no-op)');
  if (!Number.isInteger(Number(factoryBlock)) || Number(factoryBlock) <= 0) return off('SPORE_FACTORY_BLOCK is not set: Hatched is never read from block 0');
  if (!ADR.test(low(usdc))) return off('no USDC address');
  if (!cle) return off('no keeper key is set: no Spore is tended');
  if (!ADR.test(low(keeperAttendu))) return off('no gas-only keeper address is named');
  if (typeof rpc !== 'function') return off('no RPC reader');
  let moi;
  try { moi = low(adresseDe(cle)); } catch (_) { return off('the keeper key is malformed (its value is never shown)'); }
  if (moi !== low(keeperAttendu)) return off('the keeper key is not the gas-only keeper ' + low(keeperAttendu));
  const envoi = typeof rpcEnvoi === 'function' ? rpcEnvoi : rpc;
  const chainId = Number(chaine), BUREAU = gaz ? deskFromEnv(gasDesk, Infinity) : null;
  /* 2026-12-03: the Spores whose purse accepts the desk NOW, read on chain each round (its owner allowed it, or the tools list does): only they are billed, only from then on */
  const accepte = new Set(), doit = (b) => !!BUREAU && accepte.has(low(b));
  const spores = new Set();
  /* what the awake genes would have changed, once an hour per Spore and kind (memory only) */
  const adn = { mode: genes, seen: 0, ecarts: {}, derniers: [], vus: new Set() }, GON = genes === 'on', GSH = genes === 'shadow';
  let adnEcrit = 0; try { const m = memoireGenes && genes === 'shadow' ? memoireGenes.lire() : null; if (m && Number.isSafeInteger(m.seen) && m.ecarts && Array.isArray(m.derniers)) { adn.seen = m.seen; adn.ecarts = { ...m.ecarts }; adn.derniers = m.derniers.slice(0, 12); } } catch (_) { /* starts at zero */ }
  const adnGarder = (ts) => { if (!memoireGenes || ts - adnEcrit < 60) return; adnEcrit = ts; try { memoireGenes.ecrire({ seen: adn.seen, ecarts: adn.ecarts, derniers: adn.derniers }); } catch (_) { /* next time */ } };
  const eveille = (e, ts) => ({ ...e, genes: { day: Math.floor(ts / 86400) } });
  const ecart = (kind, e, ts, before, after) => { const k = kind + '|' + low(e.address) + '|' + Math.floor(ts / 3600); adn.seen += 1;
    if (before === after || adn.vus.has(k)) { adnGarder(ts); return; } if (adn.vus.size > 2000) adn.vus.clear(); adn.vus.add(k);
    adn.ecarts[kind] = (adn.ecarts[kind] || 0) + 1; adn.derniers = [{ at: new Date(ts * 1000).toISOString(), kind, spore: low(e.address), before, after }, ...adn.derniers].slice(0, 12); adnGarder(ts); };
  const deplaces = new Map();   /* v1.6 Migrated: old body -> new body */
  const lus = new Map(); /* body -> last read (for the page / feed) */
  /* the honest test (Phil 29/11: "vs keeping the basket"): each vault's FIRST Started (base0 USDC, anchor0 tick), read once from the
   *   body's birth block (Hatched / Bred log), a few log windows at most; null until found (the page then shows no comparison) */
  const nes = new Map(), ancres = new Map(), ancresEssais = new Map();
  /* game925 (prod 07/12: /sante archive.refusParQui 'spore-keeper.js:ancre' 72 in the 7 min after a deploy; the archive node's 10,000 calls a
   *   day ran out and the keepers stopped reading births): the first Started of a vault never changes, but the Map above lived in memory only,
   *   so every deploy re-read it for every vault, up to 6 old log windows x 3 tries each, from the archive node. It is now kept on the volume:
   *   read once per vault, ever. A malformed line is skipped (read again from the chain), never trusted. */
  try {
    const m = memoireAncres ? memoireAncres.lire() : null;
    if (m && typeof m === 'object') for (const [k, x] of Object.entries(m)) {
      if (/^0x[0-9a-f]{40}$/.test(k) && x && /^\d{1,30}$/.test(String(x.base0)) && Number.isInteger(x.anchor0) && Math.abs(x.anchor0) <= 887272) ancres.set(k, { base0: BigInt(x.base0), anchor0: x.anchor0 });
    }
  } catch (_) { /* starts empty: read from the chain as before */ }
  const garderAncres = () => { if (!memoireAncres) return; try { memoireAncres.ecrire(Object.fromEntries([...ancres].map(([k, x]) => [k, { base0: String(x.base0), anchor0: x.anchor0 }]))); } catch (_) { /* next find */ } };
  async function ancre(v, depuis) {
    v = low(v);
    if (ancres.has(v)) return ancres.get(v);
    if (!Number.isInteger(depuis) || (ancresEssais.get(v) || 0) >= 3) return null;
    ancresEssais.set(v, (ancresEssais.get(v) || 0) + 1);
    try {
      for (let k = 0, from = depuis; k < 6; k++, from += pasLogs) {
        const logs = await rpc('eth_getLogs', [{ address: v, topics: [SP_TOPIC.Started], fromBlock: '0x' + from.toString(16), toBlock: '0x' + (from + pasLogs - 1).toString(16) }]);
        const l = Array.isArray(logs) ? logs.find((x) => low(x.address) === low(v)) : null;
        if (l) { const hex = low(l.data).replace(/^0x/, ''); const a0 = BigInt.asIntN(24, BigInt('0x' + hex.slice(64, 128)));
          const r = { base0: BigInt('0x' + hex.slice(0, 64)), anchor0: Number(a0) }; ancres.set(v, r); garderAncres(); return r; }
      }
    } catch (_) { /* tried again later, 3 times at most */ }
    return null;
  }
  const st = { hold: { feed: 0, solo: 0, bet: 0, predict: 0, last: null }, etat: 'ON', adresse: moi, factory: FAC, curseur: Number(factoryBlock), chaineVue: false, enVol: null, echecsSuite: 0, arret: null, rr: 0,
    jour: { jour: null, envois: 0, wei: 0n }, attente: null, dernier: null, historique: [], erreurs: [], quarantaine: new Map(),
    compteurs: { tours: 0, envois: 0, inclus: 0, reverts: 0, refusSimulation: 0, lecturesRatees: 0, envoisRefuses: 0, nonInclus: 0, budget: 0 } };
  let minuteur = null, enCours = false;
  /* 2026-11-30 (first live Spore): blockhash() only reaches 256 blocks back = ~51 s on Base at 0.2 s a block, and the keeper's round is
   *   120 s: every reveal landed after the window and re-committed (twice, the cap), so the DNA came from the cap's fallback, never from
   *   the committed block. After a reveal is sent, the keeper takes short rounds (every vite.ms, at most vite.n) so the follow-up reveal
   *   lands a few blocks after the new commit block. */
  const vite = { ms: Number(bIn && bIn.reveleMs) || 4000, n: 10, reste: 0, armee: false };
  function relancer() {
    if (!minuteur || vite.armee || vite.reste <= 0) return;
    vite.armee = true;
    const t = setTimeout(() => { vite.armee = false; vite.reste -= 1; tour().catch(() => {}).finally(relancer); }, vite.ms);
    if (t.unref) t.unref();
  }
  /* solo: body|pair -> chain time until which that pair is not opened again (its buy could not go through); the last trends read */
  const soloPause = new Map(); let tendDernieres = null;
  const bureauPause = new Map();   /* a Spore whose network fee payment did not arrive: asked again in a day */
  const refusPause = new Map();   /* 01/12: action key -> ms until it may be simulated again (envoyerUn) */
  /* v1.7 review F1b: body -> the UTC day it last freed cash (a free-cash pull, or a sale asked): no feed / buy back that day (memory; the
   *   board's live entry says the same after a restart while a sale is pending) */
  const liberes = new Map();
  /* v1.8 (a child grows up): the UTC day's nurture gifts (giver -> raw, child -> raw), counted when sent (memory: a restart forgets them;
   *   each parent's purse still caps its family gifts a day on chain); and the birth time of each child (its Bred block's timestamp) */
  let nourris = null; const naissances = new Map();
  async function neLe(b) {
    if (naissances.has(b)) return naissances.get(b);
    const n = nes.get(low(b)); if (!Number.isInteger(n)) return null;
    try { const bl = await rpc('eth_getBlockByNumber', ['0x' + n.toString(16), false]); const t = bl && bl.timestamp ? Number(BigInt(bl.timestamp)) : null; if (t !== null) naissances.set(b, t); return t; } catch (_) { return null; }
  }
  const erreur = (t) => { st.erreurs.push({ a: new Date(maintenant()).toISOString(), t }); if (st.erreurs.length > 20) st.erreurs.shift(); journal('[spore-keeper] ' + t); };
  const echec = (t) => { st.echecsSuite += 1; erreur(t); if (st.echecsSuite >= (bornes.echecsMax || 5)) { st.etat = 'ARRETE'; st.arret = { a: new Date(maintenant()).toISOString(), pourquoi: st.echecsSuite + ' failures in a row: stopped until a restart' }; erreur(st.arret.pourquoi); } };
  const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
  const gazDe = (corps, prevu, quoi, wei) => { const b = low(corps || ''), e = lus.get(b); return { body: b, family: b ? familyOf(b, lus) : 'platform', value: e ? bodyValue(e) : null, kind: prevu.kind, quoi, wei, ...(prevu.kind === 'breed' ? { sharers: familyOf(prevu.a, lus) + '+' + familyOf(prevu.b, lus) } : {}), ...(prevu.kind === 'breed' ? (BUREAU ? { bill: [prevu.a, prevu.b].map((x) => (doit(x) ? low(x) : null)) } : {}) : doit(b) ? { bill: true } : {}) }; };
  /* v1.3: the prediction game's assets (stock -> asset id), read from the game itself (assetInfo(i) word 0), re-read every 6 h */
  const JEU = ADR.test(low(jeuPrediction)) ? low(jeuPrediction) : null;
  const HOLD = !!holdUsdc, holdLog = new Map(), holdNote = (cle, texte) => { st.hold[cle] += 1; st.hold.last = texte; const t0 = maintenant(), q = cle + texte.slice(0, 40); if (!(holdLog.get(q) > t0 - 6 * 3600 * 1000)) { holdLog.set(q, t0); journal('[spore-keeper] hold USDC: ' + texte); } };
  let actifs = null, actifsLu = 0; const prix = new Map(); /* PredictionPayGame -> PRICE_USDC */
  async function lireActifs() {
    if (!JEU) return null;
    if (actifs && maintenant() - actifsLu < 6 * 3600 * 1000) return actifs;
    const n = Number(w(await call(JEU, spRead.assetCount())) ?? 0n), m = new Map();
    for (let i = 0; i < n && i < 64; i++) { const s = adr(await call(JEU, spRead.assetInfo(i)), 0); if (s && !/^0x0{40}$/.test(s)) m.set(low(s), i); }
    actifs = m; actifsLu = maintenant(); return m;
  }
  async function ouverts() {
    const out = new Set();
    /* a list NOT read is never "nothing open": null stops every prediction this round (the game itself has no duplicate guard) */
    if (typeof marchesOuverts !== 'function') return null;
    let l; try { l = await marchesOuverts(); } catch (_) { return null; }
    if (!Array.isArray(l)) return null;
    for (const o of l) out.add(Number(o.asset) + ':' + Number(o.kindIdx) + ':' + Number(o.obsEnd));
    return out;
  }

  async function suivre() {
    const v = st.enVol;
    /* 2026-12-06 (tx 0xef2210ec... mined status 1, read as "not included"): inclusion-tx.js decides */
    const li = await lireInclusion([rpc, envoi], v.hash, maintenant() - v.a, bornes.inclusionMaxMs);
    if (li.mine) { st.enVol = null; journal('[spore-keeper] mined, receipt not read: ' + v.hash + ' (' + v.quoi + ')'); return; }
    const recu = li.recu || null;
    if (!recu) { if (li.nonInclus) { if (NEWS && NEWS.enCours && NEWS.enCours.hash === v.hash) { const n = NEWS.enCours; NEWS.enCours = null; newsLog({ key: n.key, tool: n.tool, spore: n.spore, stock: n.stock, symbol: n.symbol, query: n.query, ok: false, why: 'approvePayment not included', headlines: 0, titles: [], cost: '0', approved: '0', payTo: n.plan.to, tx: null, approveTx: v.hash, signal: null, use: n.use }); } st.enVol = null; st.compteurs.nonInclus += 1; echec('tx ' + v.hash + ' not included (' + v.quoi + ')'); } return; }
    st.enVol = null;
    /* the real cost (L2 + L1 fee), mined or reverted, replaces the estimate counted at the send */
    if (gaz && v.gaz) { try { const reel = BigInt(recu.gasUsed) * BigInt(recu.effectiveGasPrice) + BigInt(recu.l1Fee || 0); gaz.spend({ ...v.gaz, wei: reel - v.gaz.wei, at: v.a }); } catch (_) { /* the estimate stays */ } }
    if (NEWS && NEWS.enCours && NEWS.enCours.hash === v.hash) { if (String(recu.status) === '0x1') NEWS.enCours.inclus = true; else { const n = NEWS.enCours; NEWS.enCours = null; newsLog({ key: n.key, tool: n.tool, spore: n.spore, stock: n.stock, symbol: n.symbol, query: n.query, ok: false, why: 'approvePayment reverted', headlines: 0, titles: [], cost: '0', approved: '0', payTo: n.plan.to, tx: null, approveTx: v.hash, signal: null, use: n.use }); } }
    if (String(recu.status) === '0x1') { st.compteurs.inclus += 1; st.echecsSuite = 0; st.dernier = { a: new Date(maintenant()).toISOString(), hash: v.hash, quoi: v.quoi, corps: v.corps, kind: v.kind, i: v.i ?? null };
      /* 2026-12-01 (Phil: "see the transactions between them live"): every included tx is kept, the last HISTORIQUE_MAX, in memory only
       *   (a restart empties it; the page says "since the last restart"). to = the other Spore of a family gift or of a breed (the payee
       *   of an approvePayment); amount = raw USDC when the planned call carries one. */
      st.historique.push({ at: st.dernier.a, hash: v.hash, kind: v.kind === 'familyGive' && /^nurture /.test(String(v.quoi)) ? 'nurture' : v.kind === 'feed' && /^grow up /.test(String(v.quoi)) ? 'growFeed' : v.kind === 'pull' && /^grow up /.test(String(v.quoi)) ? 'growPull' : v.kind === 'fundPurse' && /^make purse /.test(String(v.quoi)) ? 'makePurse' : v.kind === 'pull' && /^free cash /.test(String(v.quoi)) ? 'cashPull'
        : v.kind === 'feed' && /^buy back /.test(String(v.quoi)) ? 'buyBack' : v.kind, body: v.corps || null, to: v.to || null, amount: v.amount ?? null, i: v.i ?? null, why: v.why || null });
      if (st.historique.length > HISTORIQUE_MAX) st.historique.splice(0, st.historique.length - HISTORIQUE_MAX);
      journal('[spore-keeper] done ' + v.quoi + ', tx ' + v.hash); }
    /* a body that reverts after our simulation (its owner withdrew / revoked) waits a UTC day; it never stops the keeper for everyone */
    /* review K1: anyone may take an allowed payment first, so a desk transaction that reverts never puts its Spore aside */
    else { st.compteurs.reverts += 1; if (v.corps && !['payGas', 'collect', 'convert'].includes(v.kind)) st.quarantaine.set(v.corps, st.jour.jour); erreur('tx ' + v.hash + ' reverted (' + v.quoi + ')'); }
  }

  function cleRefusDe(prevu, corps) { return prevu && prevu.kind ? prevu.kind + '|' + low(corps || prevu.body || '') + '|' + (prevu.kind === 'bet' ? '' : String(prevu.i ?? prevu.pair ?? prevu.stock ?? '')) : null; }
  function noterRefus(cleRefus, prevu, texte) {
    if (cleRefus) { refusPause.set(cleRefus, maintenant() + (prevu.kind === 'bet' ? 3600000 : prevu.kind === 'collect' ? 20000 /* review K2: the approval lives 9 minutes */ : 600000)); if (refusPause.size > 500) refusPause.delete(refusPause.keys().next().value); }
    st.compteurs.refusSimulation += 1; st.attente = texte;
    /* 01/12: the reason was overwritten by "at rest" the same round (6 refusals, no reason seen): kept in the log and in the last 5 errors */
    st.derniersRefus = [...(st.derniersRefus || []), { a: new Date(maintenant()).toISOString(), t: st.attente }].slice(-5);
    journal('[spore-keeper] ' + st.attente);
  }
  async function envoyerUn({ to, data, quoi, base, prevu, corps }) {
    /* 01/12 (live: Spore 0x1423 re-tried a bet the game refused, PerDayCap, every 2 min all evening): an action the chain refused is not
     *   tried again before REFUS_PAUSE_MS (a bet: any bet of that Spore, 1 h; anything else: that same action, 10 min) */
    const cleRefus = cleRefusDe(prevu, corps);
    if (cleRefus && (refusPause.get(cleRefus) || 0) > maintenant()) return null;
    let estime;
    try { await rpc('eth_call', [{ from: moi, to, data }, 'latest']); estime = BigInt(await rpc('eth_estimateGas', [{ from: moi, to, data }])); }
    catch (e) {
      /* 06/12 (live: an estimate with no result paused a fundPurse 10 min as "refused"): a read failure is retried next round */
      if (!simRefusee(e)) { st.compteurs.lecturesRatees += 1; st.attente = quoi.slice(0, 70) + ': simulation not run (node): ' + msg(e).slice(0, 60); return null; }
      noterRefus(cleRefus, prevu, quoi + ': simulation refused: ' + msg(e).slice(0, 80));
      return null;
    }
    let prio = 0n;
    try { prio = BigInt(await rpc('eth_maxPriorityFeePerGas', [])); } catch (_) { prio = 0n; }
    if (prio > BigInt(bornes.prioWeiMax)) prio = BigInt(bornes.prioWeiMax);
    if (base + prio > BigInt(bornes.maxFeeWei)) return { fait: false, pourquoi: 'gas price above the cap' };
    const maxFee = 2n * base + prio > BigInt(bornes.maxFeeWei) ? BigInt(bornes.maxFeeWei) : 2n * base + prio;
    const gas = (estime * 12n) / 10n;
    const b = budgetOk(st.jour, gas * maxFee, bornes);
    if (b) { st.compteurs.budget += 1; st.attente = b; return { fait: false, pourquoi: b }; }
    const g = gaz ? gazDe(corps, prevu, quoi, estime * (base + prio)) : null;
    if (g) {
      let balance = null; try { balance = BigInt(await rpc('eth_getBalance', [moi, 'latest'])); } catch (_) { balance = null; }
      const non = gaz.check({ ...g, balance });
      if (non) { st.compteurs.rythme = (st.compteurs.rythme || 0) + 1; st.attente = quoi.slice(0, 70) + ': ' + non; return null; }   /* this Spore waits, the next one goes */
    }
    return await exclusif(async () => {
      const nonce = BigInt(await rpc('eth_getTransactionCount', [moi, 'pending']));
      const tx = { chainId, nonce, maxPriorityFeePerGas: prio, maxFeePerGas: maxFee, gas, to, value: 0n, data };
      verifierEnvoiSpore(tx, { spores, factory: FAC, chainId, bornes, prevu, jeu: JEU, solo: soloSets, purses: purseSets, desk: BUREAU });
      const signe = signerEip1559(tx, cle);
      if (low(signe.de) !== moi) throw new Error('spore keeper: the signature does not recover the keeper address');
      try { await envoi('eth_sendRawTransaction', [signe.brut]); }
      catch (e) { if (!/already known|known transaction/i.test(msg(e))) { st.compteurs.envoisRefuses += 1; echec('send refused: ' + msg(e)); return { fait: false, pourquoi: 'send refused' }; } }
      st.jour.envois += 1; st.jour.wei += gas * maxFee;
      if (g) gaz.spend(g);
      st.enVol = { hash: signe.hash, quoi, a: maintenant(), gaz: g, corps, kind: prevu.kind, i: Number.isInteger(prevu.i) ? prevu.i : null,
        /* v1.9: what a news purchase was for ("META, before a bet up"), shown in the family feed */
        why: prevu.kind === 'approvePayment' && typeof prevu.why === 'string' ? prevu.why.slice(0, 80) : null,
        to: ADR.test(low(prevu.to)) ? low(prevu.to) : prevu.kind === 'breed' && ADR.test(low(prevu.b)) ? low(prevu.b) : null,
        /* for the page's feed only (never read back by a decision): a value that is not a whole number is left out, it never throws here */
        amount: /^\d+$/.test(String(prevu.amount ?? '')) ? String(prevu.amount) : prevu.kind === 'approvePayment' && /^\d+$/.test(String(prevu.value ?? '')) ? String(prevu.value) : null,
        why: (/^[^(]*\((.*)\)\s*$/.exec(String(quoi)) || [])[1] || null };
      st.compteurs.envois += 1;
      if (prevu.kind === 'reveal') { vite.reste = vite.n; relancer(); }
      return { fait: true, hash: signe.hash, quoi };
    });
  }

  /* 2026-11-30 (game735 deploy): a restart re-reads Hatched from the factory block, 10 windows a 120 s round; Base makes ~432,000 blocks a
   *   day, so the page said "No Spore yet" for minutes after each deploy (and longer every day). The FIRST catch-up runs to the head in
   *   one round (at most 500 windows = 4.5 M blocks); later rounds keep the small per-round budget. */
  let rattrape = false;
  /* game926 (prod 07/12 23:29 UTC: after a deploy with the archive node's day spent, every Spore keeper read 0 Spore - /api/spores empty -
   *   until the next UTC day): what the history said (the cursor, the Spores, their birth block, the moves) is kept on the volume, so a
   *   restart reads only the blocks since. All or nothing: the file is used only if it names this factory, its cursor is past the factory
   *   block and EVERY Spore in it answers isSpore = true on the factory now (the set is the keeper's send allowlist: nothing enters it on
   *   the word of a file). Anything else: the file is ignored and the history is read from the factory block, as before. */
  let decouverteChargee = false, decouverteEcrite = 0;
  const SEL_IS_SPORE = selecteur('isSpore(address)');
  async function chargerDecouverte() {
    decouverteChargee = true;
    let m = null; try { m = memoireDecouverte ? memoireDecouverte.lire() : null; } catch (_) { return; }
    if (!m || low(m.factory) !== low(FAC) || !Number.isSafeInteger(m.curseur) || m.curseur <= Number(factoryBlock) || !Array.isArray(m.spores) || m.spores.length > maxSpores) return;
    const ss = m.spores.map(low), ns = m.nes && typeof m.nes === 'object' ? m.nes : {}, dp = m.deplaces && typeof m.deplaces === 'object' ? m.deplaces : {};
    if (!ss.every((s) => ADR.test(s)) || !Object.entries(dp).every(([a, b]) => ADR.test(low(a)) && ADR.test(low(b))) || !Object.values(ns).every((x) => Number.isSafeInteger(x) && x > 0)) return;
    for (const s of ss) { let r = null; try { r = await call(FAC, SEL_IS_SPORE + s.slice(2).padStart(64, '0')); } catch (_) { return; } if (w(r) !== 1n) return; }
    for (const s of ss) spores.add(s);
    for (const [s, b] of Object.entries(ns)) if (spores.has(low(s))) nes.set(low(s), b);
    for (const [a, b] of Object.entries(dp)) deplaces.set(low(a), low(b));
    st.curseur = m.curseur; st.compteurs.reprisDuDisque = ss.length;
  }
  function garderDecouverte(force) {
    if (!memoireDecouverte || (!force && maintenant() - decouverteEcrite < 60000)) return;
    decouverteEcrite = maintenant();
    try { memoireDecouverte.ecrire({ factory: low(FAC), curseur: st.curseur, spores: [...spores], nes: Object.fromEntries([...nes].filter(([s]) => spores.has(s))), deplaces: Object.fromEntries(deplaces) }); } catch (_) { /* next round */ }
  }
  async function decouvrir(head) {
    if (!decouverteChargee) await chargerDecouverte();
    const avant = st.curseur, etaitRattrape = rattrape;
    try { await decouvrirFenetres(head); } finally { if (st.curseur > avant) garderDecouverte(!etaitRattrape && rattrape); }
  }
  async function decouvrirFenetres(head) {
    const max = rattrape ? fenetresParTour : 500;
    for (let n = 0; n < max && st.curseur <= head; n++) {
      const to = Math.min(head, st.curseur + pasLogs - 1);
      const logs = await rpc('eth_getLogs', [{ address: FAC, topics: [[SP_TOPIC.Hatched, SP_TOPIC.Bred, SP_TOPIC.Migrated]], fromBlock: '0x' + st.curseur.toString(16), toBlock: '0x' + to.toString(16) }]);
      /* 01/12 (Phil: "why did it crash", hotfix cf9b3533 merged): an unread window (not an array) was skipped as if empty, the cursor moved
       *   on and the births/moves in it were lost. Unread = stop here, retry next round. */
      if (!Array.isArray(logs)) throw new Error('logs ' + st.curseur + '..' + to + ' not read');
      for (const l of logs) {
        const t0 = low(l.topics && l.topics[0]);
        /* Hatched(owner indexed, spore, paid): the spore is data word 0. Bred(a indexed, b indexed, child, fromA, fromB): child is data word 0.
         *   v1.6 Migrated(old indexed, spore indexed, amount): the spore is topic 2 (01/12: Phil's moved Spore was never seen) */
        const s = t0 === SP_TOPIC.Migrated ? (l.topics && l.topics[2] ? '0x' + low(l.topics[2]).slice(26) : null) : adr(l.data, 0);
        if (t0 === SP_TOPIC.Migrated && s && l.topics[1]) deplaces.set('0x' + low(l.topics[1]).slice(26), s);   /* old v1.5 body -> its new body */
        if ((t0 === SP_TOPIC.Hatched || t0 === SP_TOPIC.Bred || t0 === SP_TOPIC.Migrated) && s && ADR.test(s) && spores.size < maxSpores) { spores.add(s); if (l.blockNumber) nes.set(low(s), Number(BigInt(l.blockNumber))); }
      }
      st.curseur = to + 1;
    }
    if (st.curseur > head) rattrape = true;
  }

  /* game829 (after a restart the node can refuse the old logs for a while: a family just hatched was not seen): the factory's own list, read at the
   *   head. A log still gives the birth block; a body that is not read stays for the next round. */
  async function fromFactoryList() {
    const n = Number(w(await call(FAC, spRead.sporeCount())) ?? 0n);
    for (let i = n - 1, k = 0; i >= 0 && k < 200 && spores.size < Math.min(n, maxSpores); i--) {
      const b = low(adr(await call(FAC, spRead.spores(i)))); if (!ADR.test(b) || ZERO.test(b) || spores.has(b)) continue;
      spores.add(b); k++; st.compteurs.fromList = (st.compteurs.fromList || 0) + 1;
    }
  }

  /* v1.5: the desks read from the chain (a known body's soloDesk()): the only solo target the guard accepts (the desk trades its vaults) */
  const soloSets = { desks: new Set() };
  /* v1.6: body -> its purse as read from the chain (the guard's only source for fundPurse / familyGive); stays empty on a v1.5 factory */
  const purseSets = { byBody: new Map(), braked: new Set(), x402: new Map() };
  /* the guard's facts for one body's purse; v1.11: what it lent and its lend room (null = unread: no lending call passes) */
  const entreePurse = (e, ts) => {
    const p = e.purse, lent = p.lent === undefined ? null : p.lent, lim = p.lendLimit === undefined ? null : p.lendLimit;
    return { purse: p.address, balance: p.balance, fundCap: p.fundCap, budgetLeft: familyBudgetLeft(p, ts), lent, lendRoom: lent === null || lim === null ? null : (lim > lent ? lim - lent : 0n) };
  };
  const pretsJour = new Map();   /* v1.11: body -> { lend, unlend }: the UTC day of its last lend / unlend (at most one of each a day) */

  /* v1.10 x402 TOOLS (2026-12-01; news since v1.9, analyst ratings and earnings added: spore-tools.js): off unless the server passes
   *   x402News (env SPORE_X402_NEWS=1). A tool is bought ONLY before an action on a stock (toolsGate 'fetch'), one query at a time, in a
   *   round that sends nothing else. Two phases: this round the unpaid request + chain reads + approvePayment; once INCLUDED, the purse
   *   vouches for the digest, then the paid retry. Every read (or failure) is logged; its signal can only make an action wait. */
  const NEWS = x402News && typeof x402News.fetch === 'function' ? {
    nom: typeof x402News.nomAction === 'function' ? x402News.nomAction : () => null,
    ticker: typeof x402News.tickerAction === 'function' ? x402News.tickerAction : () => null,
    journal: x402News.journal && typeof x402News.journal.ajouter === 'function' ? x402News.journal : { ajouter: () => 0, lignes: () => [] },
    /* one client per tool: each refuses any amount above that tool's own listed price */
    clients: new Map(KEEPER_TOOLS.map((t) => [t.id, creerClientX402({ fetch: x402News.fetch, call: (to, data) => call(to, data), randomBytes: x402News.randomBytes || aleaNode, maxAmount: t.price })])),
    enCours: null, compte: { essais: 0, payes: 0, refus: 0, gratuits: 0, attentes: 0, feuVert: 0 } } : null;
  /* lu = 'tool|stock' -> { at (s), signal | null }, shared by the colony; besoin = 'tool|stock' -> { spore, at, use, tool, stock };
   *   listes = 'purse|tool' -> { at (s), ok } (payee(payTo) read on chain, 10 min); choix = the last decisions (memory, for the page) */
  const newsLu = x402News && x402News.lu instanceof Map ? x402News.lu : new Map(), newsBesoin = new Map(), newsChoix = [], listes = new Map();
  const outil = (id) => KEEPER_TOOLS.find((t) => t.id === id);
  /* 2026-12-02 (live: one Spore paid the same GOOGL news 4 times in an hour, once after each server restart): what the journal on the
   *   volume says was read and paid is known again at boot; a failed read is not (it is asked again) */
  if (NEWS) for (const row of NEWS.journal.lignes()) {
    const at = Math.floor(Date.parse(row && row.at) / 1000), k = row && (row.key || (ADR.test(low(row.stock)) ? row.tool + '|' + low(row.stock) : null));
    if (row && row.ok && k && Number.isFinite(at) && !((newsLu.get(k) || {}).at >= at)) newsLu.set(k, { at, signal: row.signal || null });
  }
  const quoiDe = (s) => ({ name: NEWS.nom(s), ticker: NEWS.ticker(s), market: true });
  /* a market-wide tool (macro calendar) is read once for every stock */
  const cleDe = (t, s) => t.id + '|' + (t.scope === 'market' ? 'market' : low(s));
  const utilisable = (t, s) => !!quoiDe(s)[t.needs];
  function newsLog(row) {
    const r = { at: new Date(maintenant()).toISOString(), tool: row.tool || 'news', ...row }; try { NEWS.journal.ajouter(r); } catch (_) { /* logged in memory only */ }
    /* every end of a read (an answer, or a failure) is what the waiting action decides on: a failure lets it act on prices alone */
    if (r.key || ADR.test(low(r.stock))) { const k = r.key || r.tool + '|' + low(r.stock); newsLu.set(k, { at: Math.floor(maintenant() / 1000), signal: r.ok ? r.signal || null : null }); newsBesoin.delete(k); }
    journal('[spore-keeper] x402 ' + r.tool + ' ' + r.spore + ' ' + (r.symbol || r.stock) + (r.use ? ' (' + r.use + ')' : '') + ': ' + (r.ok ? (r.signal ? r.signal.verdict + ' (' + (r.signal.why || '') + ')' : 'answer not understood (keys ' + (r.keys || []).join(',') + ')') + ', cost ' + r.cost : r.why));
  }
  /** is this tool's payTo listed on that purse? read on chain, kept 10 min; unread: not listed (never assumed) */
  async function liste(purse, t, ts) {
    const k = low(purse) + '|' + t.id, c = listes.get(k);
    if (c && ts - c.at < 600) return c.ok;
    let ok = false; try { ok = BigInt(String(await call(low(purse), xpData.payee(t.payTo))) || '0x0') === 1n; } catch (_) { ok = false; }
    /* contracts v1.7: a live tool of the tools list is payable without being in payee[] (a v1.6 purse has no payable_: it reverts) */
    if (!ok) { try { ok = BigInt(String(await call(low(purse), xpData.payable_(t.payTo))) || '0x0') === 1n; } catch (_) { ok = false; } }
    listes.set(k, { at: ts, ok }); return ok;
  }
  /** may this Spore act on this stock now? 'fetch' = it asks a tool first (the action waits one read), 'wait' = a tool is against it
   *  (logged), 'go' = act. Without tools (env off, no purse maker, no purse, nothing listed or usable): always 'go'. */
  async function porteNews(e, stock, bullish, use, ts, acte = null) {
    /* 2026-12-02 (live: both Spores had used their 5 bets of the day and still paid for news before a 6th the game refuses): the action is
     *   simulated first; refused, the Spore pays nothing and the refusal pauses it as any refused send */
    /* 2026-12-03: an action its gas allowance would hold back buys no tool either */
    if (acte && gaz && (gaz.waitOf(e.address) || {}).kind === 'life') return { kind: 'refused', why: 'it saves gas' };
    if (acte && NEWS) {
      const k = cleRefusDe(acte.prevu, e.address);
      if (k && (refusPause.get(k) || 0) > maintenant()) return { kind: 'refused', why: 'the chain refused it a moment ago' };
      try { await rpc('eth_call', [{ from: moi, to: acte.to, data: acte.data }, 'latest']); }
      catch (x) {
        if (/revert/i.test(msg(x))) { noterRefus(k, acte.prevu, acte.quoi + ': simulation refused: ' + msg(x).slice(0, 80)); return { kind: 'refused', why: 'the chain refuses it now' }; }
        return { kind: 'unread', why: 'the simulation could not be run' };
      }
    }
    const s = low(stock);
    if (!NEWS || !st.maker || !ADR.test(s)) return { kind: 'go', why: 'no tools' };
    const purse = e.purse && e.purse.address && ADR.test(low(e.purse.address)) ? low(e.purse.address) : null;
    const listed = new Set(), usable = new Set();
    for (const t of KEEPER_TOOLS) { if (utilisable(t, s)) usable.add(t.id); if (purse && usable.has(t.id) && await liste(purse, t, ts)) listed.add(t.id); }
    const reads = new Map(KEEPER_TOOLS.map((t) => [t.id, newsLu.get(cleDe(t, s))]).filter(([, v]) => v));
    const canPay = !!(purse && !e.braked && BigInt(e.purse.balance || 0n) >= 3000n);
    const gnTools = genome(e.dna), tg = (on) => toolsGate(reads, ts, { bullish, canPay, listed, usable, amount: acte ? acte.amount : null, ...(on ? { pays: (id) => paysFor(gnTools, id) } : {}) });
    const g = tg(GON);
    if (GSH) { const h = tg(true), q = (x) => x.kind + (x.tool ? ' ' + x.tool : ''); ecart('tools', e, ts, q(g), q(h)); }
    if (g.kind === 'fetch') {
      const k = cleDe(outil(g.tool), s), q = quoiDe(s);
      if (!newsBesoin.has(k)) newsBesoin.set(k, { key: k, spore: low(e.address), at: ts, tool: g.tool, stock: s, use: (q.ticker || q.name) + ', before ' + use });
      return g;
    }
    if ([...reads.values()].some((r) => r && r.signal)) {
      const k = low(e.address) + '|' + s + '|' + use + '|' + [...reads.values()].map((r) => r.at).join(',');
      if (!newsChoix.some((c) => c.k === k)) {
        if (g.kind === 'wait') NEWS.compte.attentes += 1; else NEWS.compte.feuVert += 1;
        /* 2026-12-02: each decision is measured later (spore-measure.js): what the tools said, and where the price went */
        if (x402News && typeof x402News.onChoix === 'function') { try { x402News.onChoix({ at: ts, spore: low(e.address), stock: s, symbol: quoiDe(s).ticker || quoiDe(s).name, bullish, use, decision: g.kind,
          tools: KEEPER_TOOLS.filter((t) => reads.has(t.id)).map((t) => ({ id: t.id, verdict: (reads.get(t.id).signal || {}).verdict || null, ...(t.shadow ? { shadow: true } : {}) })) }); } catch (_) { /* a measure never stops a Spore */ } }
        newsChoix.push({ k, at: new Date(maintenant()).toISOString(), spore: low(e.address), symbol: quoiDe(s).ticker || quoiDe(s).name, use, decision: g.kind, why: g.why });
        if (newsChoix.length > 50) newsChoix.splice(0, newsChoix.length - 50);
        if (g.kind === 'wait') journal('[spore-keeper] tools ' + e.address + ' ' + (quoiDe(s).ticker || s) + ': ' + g.why);
      }
    }
    return g;
  }
  /** phase 2: the approval is included -> the purse vouches -> the paid retry -> the log */
  async function newsFinir(ts) {
    const n = NEWS.enCours;
    if (!n || !n.inclus) return;
    NEWS.enCours = null;
    const t = outil(n.tool);
    let fin;
    try { fin = await NEWS.clients.get(t.id).finish(n.req, n.quote, n.plan, { purse: n.purse, nowS: ts }); } catch (e) { fin = { ok: false, paid: false, why: 'paid request failed: ' + msg(e).slice(0, 120) }; }
    if (fin.paid) NEWS.compte.payes += 1;
    let sig = null; try { sig = fin.ok ? t.signal(fin.json, ts) : null; } catch (_) { sig = null; }
    const hl = fin.ok && t.id === 'news' ? headlinesOf(fin.json) : [];
    newsLog({ key: n.key, tool: t.id, spore: n.spore, stock: n.stock, symbol: n.symbol, query: n.req.url, ok: !!fin.ok, why: fin.ok ? null : fin.why, headlines: hl.length, titles: hl.slice(0, 5).map((h) => h.title),
      keys: fin.ok && fin.json && typeof fin.json === 'object' ? Object.keys(fin.json).slice(0, 12) : [],
      cost: String(fin.cost || 0n), approved: String(n.plan.value), payTo: n.plan.to, tx: fin.tx || null, approveTx: n.hash, signal: sig, use: n.use });
  }

  /** v1.6: a body's purse: null when unread or untrusted; the contract defaults before the first fundPurse; else the purse's own reads.
   *  The purse address is trusted only when the factory's maker answers the same one for that body (purseOf). */
  async function lirePurse(b, principal, braked = false) {
    const pa = adr(await call(b, spRead.purse()));
    if (!pa) return null;
    /* 06/12: a v1.11 purse's fundCap is perDay + familyBudget + lendRoom (SporePurse.fundCap); a fresh one lends nothing yet and its
     *   default lend limit is its body's principal (LEND_DEFAULT_BPS 10000), so its first fundPurse may carry that much */
    if (ZERO.test(pa)) { const d = purseDefaults({ principal }); return lends ? { ...d, fundCap: d.fundCap + BigInt(principal || 0n), lent: 0n, lendLimit: BigInt(principal || 0n), maxRedeem: null } : d; }
    if (low(adr(await call(st.maker, spRead.purseOf(b)))) !== low(pa)) { erreur('purse of ' + b + ' is not the maker\'s purseOf: ignored'); return null; }
    const [fb, fc, fd, ft, bal] = await Promise.all([call(pa, spRead.familyBudget()), call(pa, spRead.fundCap()), call(pa, spRead.familyDay()), call(pa, spRead.familyToday()), call(usdc, spRead.balanceOf(pa))]);
    /* v1.11: what it lent; unread = null (its value is not known this round: it does not sleep on it), never guessed 0 */
    let lent = 0n, lendLimit = null, maxRedeem = null;
    if (lends) {
      try { lent = w(await call(pa, spRead.lent())); } catch (_) { lent = null; } if (lent === undefined) lent = null;
      try { lendLimit = w(await call(pa, LEND_SEL.lendLimit)); } catch (_) { lendLimit = null; }
      /* a braked Spore that still holds shares: how much its vault lets out now (null = unread: nothing is sent on it) */
      if (braked && lent !== null && lent > 0n) {
        try { const sv = adr(await call(pa, LEND_SEL.SAVINGS)); maxRedeem = sv && !ZERO.test(sv) ? w(await call(sv, lendData.maxRedeem(pa))) : null; } catch (_) { maxRedeem = null; }
      }
    }
    return { address: low(pa), balance: w(bal) ?? 0n, familyBudget: w(fb) ?? 0n, fundCap: w(fc) ?? 0n, familyDay: w(fd) ?? 0n, familyToday: w(ft) ?? 0n, lent, lendLimit, maxRedeem };
  }
  /** v1.6: the people behind a Spore as last read (owners that are known Spores are looked through, 3 levels), or null if unknown */
  function racinesLues(x, depth = 0) {
    const out = new Set();
    for (const o of (x && x.owners) || []) {
      const lo = low(o);
      if (!spores.has(lo)) { out.add(lo); continue; }
      const p = lus.get(lo);
      if (depth >= 3 || !p) return null;
      const r = racinesLues(p, depth + 1);
      if (!r) return null;
      for (const v of r) out.add(v);
    }
    return out.size ? out : null;
  }
  /** v1.6: may the keeper give from `e` to `to`? The purse answers (isFamily and soleSamePerson, as familyGive checks them for the keeper);
   *  before the purse exists, the last reads must show ONE same person behind both (else nothing is put in a purse for a gift that reverts) */
  async function donPossible(e, to) {
    if (e.purse && e.purse.address) {
      const [f, s] = await Promise.all([call(e.purse.address, spRead.isFamily(to)), call(e.purse.address, spRead.soleSamePerson(e.address, to))]);
      return w(f) === 1n && w(s) === 1n;
    }
    const a = racinesLues(e), b = racinesLues(lus.get(low(to)));
    return !!a && !!b && a.size === 1 && b.size === 1 && [...a][0] === [...b][0];
  }

  /** v1.5 solo fields of one body (a v1.4 body has no soloDesk(): the read reverts and it never bets solo) */
  async function lireSolo(b) {
    let desk = null;
    try { desk = adr(await call(b, spRead.soloDesk())); } catch (e) { absent(e); return null; }
    if (!desk || /^0x0{40}$/.test(desk)) return null;
    const [pb, pd, dy, td, vc] = await Promise.all([call(desk, spRead.perBet()), call(desk, spRead.perDay()), call(desk, spRead.day()), call(desk, spRead.today()), call(desk, spRead.vaultCount())]);
    const vaults = [];
    for (let i = 0; i < Number(w(vc) ?? 0n) && i < 11; i++) {
      const v = adr(await call(desk, spRead.deskVaults(i)));
      const s = decodeState(await call(v, '0x' + SP_SEL.state.replace(/^0x/, '')));
      const stock = adr(await call(v, spRead.STOCK()));
      const [ar, ho, ba] = await Promise.all([call(desk, spRead.armed(v)), call(desk, spRead.holding(v)), call(desk, spRead.boughtAt(v))]);
      vaults.push({ address: v, stock, ...s, armed: w(ar) === 1n, holding: w(ho) === 1n, boughtAt: w(ba) ?? 0n });
    }
    soloSets.desks.add(low(desk));
    const busy = vaults.some((v) => BigInt(v.usdcBalance || 0n) > 0n || BigInt(v.stockBalance || 0n) > 0n);
    return { desk, perBet: w(pb) ?? 0n, perDay: w(pd) ?? 0n, day: w(dy) ?? 0n, today: w(td) ?? 0n, vaults, busy };
  }

  /** v1.5: the trend of every R7 pair (pool observe at 6 h / 30 min / now), once a round, shared by every Spore */
  async function lireTendances(r7) {
    const out = [];
    const n = Number(w(await call(r7, spRead.pairCount())) ?? 0n);
    for (let i = 0; i < n && i < 16; i++) {
      try {
        const p = await call(r7, spRead.pairAt(i));
        const stock = adr(p, 0), pool = adr(p, 1);
        const o = await call(pool, spData.observe(SOLO_WINDOWS));
        /* (int56[] tickCumulatives, uint160[]): word 0 = offset of the first array (bytes); its length, then 3 signed values */
        const off = Number(w(o, 0)) / 32, len = Number(w(o, off));
        const cums = len === 3 ? [1, 2, 3].map((k) => { const x = w(o, off + k); return x >= (1n << 255n) ? x - (1n << 256n) : x; }) : null;
        out.push({ pair: i, stock, move: soloTrend(cums) });
      } catch (_) { out.push({ pair: i, stock: null, move: null }); }
    }
    return out;
  }

  /** every read the body brain needs, for one Spore */
  async function lireCorps(b) {
    const [dna, cb, tp, pk, gc, vc, pr, sl, kp, bl, bm, cash] = await Promise.all([call(b, spRead.dna()), call(b, spRead.commitBlock()), call(b, spRead.temperament()),
      call(b, spRead.picks()), call(b, spRead.grownCount()), call(b, spRead.vaultCount()), call(b, spRead.principal()), call(b, spRead.asleep()), call(b, spRead.keeper()),
      call(b, spRead.breedLeft()), call(b, spRead.breedMaxUsdc()), call(usdc, spRead.balanceOf(b))]);
    const [o0, o1] = await Promise.all([call(b, spRead.owners(0)), call(b, spRead.owners(1))]);
    const picks = words(pk), n = Number(w(vc) ?? 0n);
    const vaults = [], weightsBps = [];
    for (let i = 0; i < n && i < 5; i++) {
      const v = adr(await call(b, spRead.vaults(i)));
      const s = decodeState(await call(v, '0x' + SP_SEL.state.replace(/^0x/, '')));
      let stock = null; try { stock = adr(await call(v, spRead.STOCK())); } catch (_) { stock = null; }
      const an = await ancre(v, nes.get(low(b)));
      vaults.push({ address: v, stock, status: s.status, usdcBalance: s.usdcBalance, stockBalance: s.stockBalance, priced: s.priced, valueAtTwap: s.valueAtTwap, tradeCount: s.tradeCount,
        twapTick: s.twapTick, base0: an ? an.base0 : null, anchor0: an ? an.anchor0 : null, base: s.base, stopLossBps: s.caps.stopLossBps, freeze: anchorFreeze(s),
        longFrozen: longFrozen(s), st: s });
    }
    /* 2026-12-08 (Phil: "the Spore must unfreeze by itself"): only when one of its vaults is frozen by its 6 h price, each vault's start()
     *   guards are predicted from rootAnchor() (read only then: 3 of 79 vaults today), so decideBody re-anchors it (sleep, then wake)
     *   only when every vault would start again. Unread = null: nothing is decided on it. */
    /* 08/12: and for an AWAKE Spore's paused vault holding money (its failed start is retried: spore.js retryF) */
    const endormie = w(sl) === 1n, plein = (x) => !(BigInt(x.usdcBalance || 0n) === 0n && BigInt(x.stockBalance || 0n) === 0n);
    if (vaults.some((x) => (x.longFrozen && (x.status === 1 || x.status === 2)) || (x.status === 2 && !endormie && plein(x)))) {   /* a stopped vault (3) never: live 08/12, 13 Spores read for nothing */
      for (const x of vaults) {
        try { x.restartOk = checkStart({ ...x.st, status: 2 }, decodeInt(await call(x.address, '0x' + SEL.rootAnchor.replace(/^0x/, '')))).ok; } catch (_) { x.restartOk = null; }
      }
    }
    for (const x of vaults) delete x.st;
    for (let i = 0; i < picks.length && i < 5; i++) weightsBps.push(Number(w(await call(b, spRead.weightsBps(i))) ?? 0n));
    /* v1.3 fields: a v1.2 body has none of them (the read reverts): it never predicts */
    let pred = { predict: null, predictPrice: 0n, predictBudget: 0n, predictGap: 0, lastPredictAt: 0 };
    try {
      const [pg, pb, pgap, pat] = await Promise.all([call(b, spRead.PREDICT()), call(b, spRead.predictBudget()), call(b, spRead.predictGap()), call(b, spRead.lastPredictAt())]);
      const g = adr(pg);
      if (g && !/^0x0{40}$/.test(g)) { if (!prix.has(g)) prix.set(g, w(await call(g, spRead.PRICE_USDC())) ?? 0n);
        pred = { predict: g, predictPrice: prix.get(g), predictBudget: w(pb) ?? 0n, predictGap: Number(w(pgap) ?? 0n), lastPredictAt: Number(w(pat) ?? 0n) }; }
    } catch (e) { absent(e); /* v1.2 body */ }
    /* v1.4 fields: is it an admitted bettor, and its per-bet cap as the GAME stores it (agents(body) word 2); a v1.3 body reverts here */
    let paris = { betAdmitted: false, betPerBet: 0n, betGame: null };
    try {
      if (w(await call(b, spRead.betAdmitted())) === 1n) {
        const g = adr(await call(b, spRead.GAME()));
        const ag = await call(g, spRead.agents(b));
        /* 2026-12-02: a stopped or upgraded Spore bets no more, but the bets it had open are still claimed for it */
        if (adr(ag, 0) === low(b)) paris.claimGame = g;
        if (adr(ag, 0) === low(b) && w(ag, 4) !== 1n) paris = { betAdmitted: true, betPerBet: w(ag, 2) ?? 0n, betGame: g, claimGame: g };
      }
    } catch (e) { absent(e); /* v1.2 / v1.3 body */ }
    let solo = null;
    try { solo = await lireSolo(b); if (solo) solo.r7 = adr(await call(b, spRead.R7())); } catch (e) { absent(e); solo = null; }
    /* v1.6 (only on a factory with a linked purse maker; a v1.5 factory gets no read here): its purse and its children */
    /* v1.7: the body's daily pull counter (spore.js pullRoomLeft); unread = null: no cash plan from it this round (never guessed) */
    let pullDay = null, pulledToday = null;
    try { const [pd, pt] = await Promise.all([call(b, spRead.pullDay()), call(b, spRead.pulledToday())]); pullDay = w(pd); pulledToday = w(pt) ?? 0n; } catch (_) { pullDay = null; }
    let purse = null, children = [], braked = false;
    if (st.maker) {
      /* forge-spore 0f3be75: braked() (set by withdrawAll, cleared by revive) is the revive test; unread = not braked (nothing revived) */
      try { braked = w(await call(b, spRead.braked())) === 1n; } catch (e) { absent(e); braked = false; }
      try { purse = await lirePurse(b, w(pr) ?? 0n, braked); } catch (_) { purse = null; /* unread: no gift from it this round */ }
      /* game832 (fork rehearsal v1.10): a Spore cannot fund its purse before it has grown (SeedReserved: its seed is kept for its vaults), and
       *   with no starter credit it could not grow: stuck. On a factory whose tools list lets every purse pay the desk FROM BIRTH (deskAtBirth,
       *   read on chain), what it costs before its purse exists is billed to it (owed, at most owedMax), and its purse pays it back later. */
      if (BUREAU && deskAtBirth && st.deskNaissance === true && purse && !purse.address) accepte.add(low(b));
      else if (BUREAU && purse && purse.address && !ZERO.test(low(purse.address))) { try { if (w(await call(purse.address, xpData.payable_(BUREAU))) === 1n) accepte.add(low(b)); else accepte.delete(low(b)); } catch (_) { /* not read: as it was */ } }
      try { const n2 = Number(w(await call(b, spRead.childCount())) ?? 0n); for (let i = 0; i < n2 && i < 8; i++) { const c = adr(await call(b, spRead.children(i))); if (c) children.push(low(c)); } } catch (_) { children = []; }
    }
    /* a lending factory: no purse made yet = nothing lent; a purse not read = unknown (null) */
    const lent = !lends || !st.maker ? 0n : !purse ? null : !purse.address ? 0n : (purse.lent ?? null);
    /* v1.11: cash moved into its purse to be lent is still its own (else a Spore looked poor between fundPurse and lend, and slept) */
    const purseCash = lends && st.maker && purse && purse.address ? BigInt(purse.balance || 0n) : 0n;
    return { ...(minTrade ? { minTrade: BigInt(minTrade) } : {}), purse, children, braked, lent, purseCash, pullDay, pulledToday, address: b, owners: [adr(o0), adr(o1)].filter((x) => x && !/^0x0{40}$/.test(x)), dna: w(dna) ?? 0n, commitBlock: Number(w(cb) ?? 0n), temperament: Number(w(tp) ?? 1n), picks, pickCount: picks.length, grownCount: Number(w(gc) ?? 0n),
      principal: w(pr) ?? 0n, asleep: w(sl) === 1n, keeper: adr(kp), breedLeft: Number(w(bl) ?? 0n), breedMaxUsdc: w(bm) ?? 0n, cash: w(cash) ?? 0n, vaults, weightsBps, ...pred, ...paris, solo };
  }

  async function tour() {
    if (st.etat !== 'ON') return { fait: false, pourquoi: st.arret ? st.arret.pourquoi : st.etat };
    if (enCours) return { fait: false, pourquoi: 'a round is running' };
    enCours = true; st.compteurs.tours += 1;
    try {
      /* 2026-11-30: what THIS factory can do, read once (immutables), for the page of a visitor without a wallet (it cannot read the chain):
       *   deposit bounds + fee (v1.4), a prediction game (PREDICT != 0), solo desks (deskOf answers; an older factory reverts) */
      if (st.features === undefined) {
        /* a revert = the factory has no such function (an older version); a transport failure = unknown: nothing cached, read again
         *   next round (a passing RPC hiccup must never hide solo for the life of the process) */
        const lire = async (data) => { try { return { v: await call(FAC, data) }; } catch (e) { return /revert|execution/i.test(String(e && e.message)) ? { v: null } : null; } };
        const mn = await lire(spRead.MIN_DEPOSIT()), mx = await lire(spRead.MAX_DEPOSIT()), fb = await lire(spRead.FEE_BPS()), pr = await lire(spRead.PREDICT()), dk = await lire(SP_SEL.deskOf + '0'.repeat(64));
        if (mn && mx && fb && pr && dk) {
          const g = pr.v ? adr(pr.v) : null, n = (x) => { const v = x.v ? w(x.v) : null; return v === null ? null : String(v); };
          st.features = { minDeposit: n(mn), maxDeposit: n(mx), feeBps: n(fb), predict: !!g && !/^0x0{40}$/.test(g), solo: !!dk.v && w(dk.v) !== null, holdUsdc: HOLD };
          st.features.bets = st.features.minDeposit !== null;
        }
      }
      if (!st.chaineVue) {
        const id = await rpc('eth_chainId', []);
        if (BigInt(id) !== BigInt(chainId)) { st.etat = 'ARRETE'; st.arret = { a: new Date(maintenant()).toISOString(), pourquoi: 'the node serves chain ' + BigInt(id) + ', expected ' + chainId + ': stopped' }; erreur(st.arret.pourquoi); return { fait: false, pourquoi: st.arret.pourquoi }; }
        const k = adr(await call(FAC, '0x' + SP_SEL.KEEPER.replace(/^0x/, '')));
        if (k !== moi) { st.etat = 'ARRETE'; st.arret = { a: new Date(maintenant()).toISOString(), pourquoi: 'the factory KEEPER is ' + k + ', not this key: stopped' }; erreur(st.arret.pourquoi); return { fait: false, pourquoi: st.arret.pourquoi }; }
        st.chaineVue = true;
      }
      /* v1.6 feature detection: purseMaker() reverts on a v1.5 factory (cached: never read again, no purse read ever); 0 = a v1.6 factory
       *   not linked yet (read again next round); a transport failure = unknown (read again). The maker must name THIS factory. */
      if (st.maker === undefined || (st.maker === null && !st.sansPurse)) {
        try {
          const m = adr(await call(FAC, spRead.purseMaker()));
          if (m && !ZERO.test(m)) {
            const f = adr(await call(m, spRead.FACTORY()));
            if (low(f) === FAC) st.maker = low(m); else { st.maker = null; st.sansPurse = true; erreur('purseMaker ' + m + ' names another factory: no purse is used'); }
          } else st.maker = null;
        } catch (e) { if (/revert|execution/i.test(msg(e))) { st.maker = null; st.sansPurse = true; } }
      }
      /* game832: does the tools list every purse of this factory reads let the desk be paid NOW (v1.10: listed at creation)? Read once an hour */
      if (deskAtBirth && BUREAU && st.maker && (st.deskNaissance !== true || maintenant() - (st.deskLu || 0) > 3600000)) {
        try {
          const tl = adr(await call(st.maker, '0x' + low(selecteur('TOOLS()')).replace(/^0x/, '').slice(0, 8)));
          const u = tl && !ZERO.test(tl) ? w(await call(tl, '0x' + low(selecteur('usable(address,uint256)')).replace(/^0x/, '').slice(0, 8) + low(BUREAU).slice(2).padStart(64, '0') + BigInt(DESK.max).toString(16).padStart(64, '0'))) : 0n;
          st.deskNaissance = u === 1n; st.deskLu = maintenant();
        } catch (_) { /* unread: as it was (never billed on a guess) */ }
      }
      if (st.enVol) { await suivre(); if (st.enVol || st.etat !== 'ON') return { fait: false, pourquoi: st.enVol ? 'waiting for the transaction in flight' : st.etat }; }
      const bloc = await rpc('eth_getBlockByNumber', ['latest', false]);
      const base = bloc && bloc.baseFeePerGas ? BigInt(bloc.baseFeePerGas) : null, head = bloc && bloc.number ? Number(BigInt(bloc.number)) : null, ts = bloc && bloc.timestamp ? Number(BigInt(bloc.timestamp)) : null;
      if (base === null || head === null || ts === null) { st.compteurs.lecturesRatees += 1; return { fait: false, pourquoi: 'head not read' }; }
      const jour = Math.floor(ts / 86400);
      if (st.jour.jour !== jour) st.jour = { jour, envois: 0, wei: 0n };
      if (NEWS && NEWS.enCours && NEWS.enCours.inclus) await newsFinir(ts);
      try { await decouvrir(head); } catch (e) { st.compteurs.lecturesRatees += 1; erreur('Hatched / Bred not read: ' + msg(e).slice(0, 80)); }
      if (factoryList) { try { await fromFactoryList(); } catch (e) { st.compteurs.lecturesRatees += 1; erreur('factory list not read: ' + msg(e).slice(0, 80)); } }
      if (!spores.size) { st.attente = rattrape ? 'no Spore hatched yet' : 'reading the Spores'; return { fait: false, pourquoi: st.attente }; }
      if (st.attente === 'no Spore hatched yet' || st.attente === 'reading the Spores') st.attente = null;   /* 2026-11-30: it stayed on the page after the first hatch */
      /* round-robin: at most corpsParTour bodies read per round */
      const liste = [...spores], lot = [];
      for (let k = 0; k < Math.min(corpsParTour, liste.length); k++) lot.push(liste[(st.rr + k) % liste.length]);
      st.rr = (st.rr + lot.length) % liste.length;
      const etats = [];
      /* 2026-12-03: read together (multicall-reader.js groups their reads), kept in the order of the round */
      const vus = await Promise.all(lot.map(async (b) => {
        if (st.quarantaine.get(b) === st.jour.jour) return null;
        try { const e = await lireCorps(b); const prev = lus.get(b); if (GON) e.genes = { day: Math.floor(ts / 86400) }; e.moved = !!deplace(low(b));
          /* v1.8: a child (its owners are Spores) has a stage: baby / young until adult (spore.js lifeStage); a hatched one is adult */
          e.isChild = e.owners.some((o) => spores.has(low(o))); e.bornAt = e.isChild ? await neLe(b) : null; e.stage = lifeStage(e, ts).stage; e.asleepRounds = e.asleep ? ((prev && prev.asleep ? prev.asleepRounds || 0 : 0) + 1) : 0; lus.set(b, { ...e, lu: ts }); return e.keeper === moi ? e : null; } catch (e) { st.compteurs.lecturesRatees += 1; return null; }
      }));
      etats.push(...vus.filter(Boolean));
      /* 2026-12-02: what each Spore has in bets still open (market stakes + its solo desk), so a bet never counts as a loss; unread: 0, and it is not put to sleep this round */
      { let mi = null, op = null;
        if (etats.some((e) => e.betAdmitted || e.claimGame)) { try { mi = typeof misesConnues === 'function' ? await misesConnues() : null; op = typeof marchesOuverts === 'function' ? await marchesOuverts() : null; } catch (_) { mi = null; } }
        for (const e of etats) {
          const solo = e.solo ? e.solo.vaults.reduce((s, v) => s + (v.priced ? BigInt(v.valueAtTwap || 0n) : BigInt(v.usdcBalance || 0n)), 0n) : 0n;
          const read = Array.isArray(mi) && Array.isArray(op), staked = read ? stakedOpen(e.address, mi, op) : 0n;
          e.engaged = solo + staked; e.stakesUnread = !!e.claimGame && !read; e.betsOpen = e.claimGame ? (read ? staked : null) : 0n;   /* market bets alone (null: unread): an Upgrade waits for them */
          lus.set(low(e.address), { ...e, lu: ts });
        } }
      /* the family as last read (this keeper's Spores); a braked member's cash, principal and braked() are read again now (a stale 0 would
       *   over-give). v1.7: read BEFORE the body actions, so the cash a Spore holds for a family need is known to its own brain (cashHold). */
      const fam = [];
      const wants = new Map();
      if (st.maker) {
        let relus = 0;
        for (const x of lus.values()) {
          if (x.keeper !== moi) continue;
          if (!x.braked || x.lu === ts) { fam.push(x); continue; }
          if (relus++ >= 20) continue;   /* a braked member not re-read this round is left out (never decided on a stale balance) */
          try { const [c, p, bk] = await Promise.all([call(usdc, spRead.balanceOf(x.address)), call(x.address, spRead.principal()), call(x.address, spRead.braked())]); fam.push({ ...x, cash: w(c) ?? 0n, principal: w(p) ?? 0n, braked: w(bk) === 1n }); } catch (_) { /* left out */ }
        }
        /* v1.7 (Phil: "the Spores manage their own wallet"): what each Spore's family rules would do with enough cash (spore.js cashWant),
         *   kept only when its purse vouches for the gift (the same sole person); that cash is held (cashHold) and never fed back first */
        for (const e of etats) {
          let surBoard = null; try { surBoard = liquidite ? liquidite.deCorps(e.address) : null; } catch (_) { surBoard = null; }
          e.cashFreedToday = liberes.get(low(e.address)) === jour || !!surBoard;
        }
        for (const e of etats) {
          if (!e.purse) continue;
          const want = cashWant(e, fam, { budgetLeft: familyBudgetLeft(e.purse, ts), purse: e.purse, nowS: ts, nurtured: nourris });
          if (!want) continue;
          if (want.to !== low(e.address)) { let ok2 = false; try { ok2 = spores.has(want.to) && await donPossible(e, want.to); } catch (_) { ok2 = false; } if (!ok2) continue; }
          else if (!want.partner || !spores.has(want.partner)) continue;
          wants.set(low(e.address), want);
          /* review F1b: held whether the gift goes now or is planned (never fed back before the gift); a breed's own cash is not held from it */
          e.cashHold = want.needCash; e.cashHoldForBreed = !!want.forBreed;
        }
      }
      const porteBureau = async () => {
        if (!BUREAU || !st.maker) return null;
        for (const e of etats) if (e.purse) purseSets.byBody.set(low(e.address), entreePurse(e, ts));
        let s = null;
        try { s = await deskStep({ desk: BUREAU, keeper: moi, ledger: gaz, bodies: etats, call, logs: (f) => rpc('eth_getLogs', [f]), receipt: (h) => rpc('eth_getTransactionReceipt', [h]), spores, pause: bureauPause, block: head, nowS: ts, nonce: '0x' + aleaNode(32).toString('hex') }); } catch (_) { st.compteurs.lecturesRatees += 1; }
        if (s) {
          if (s.kind === 'collect' && !purseSets.byBody.has(s.body)) return null;   /* not read since the start: the next rounds read it */
          let r = null;
          /* a desk call that throws (the guard refused it) never counts as a failed round: five of those stop every trade and loss stop */
          try {
          if (s.kind === 'fundPurse') r = await envoyerUn({ to: s.body, data: spData.fundPurse(s.amount), quoi: 'fund purse ' + s.body + ' (for its network fees)', base, corps: s.body, prevu: s });
          else if (s.kind === 'convert') r = await envoyerUn({ to: BUREAU, data: deskData.convert(), quoi: 'convert network fees', base, corps: null, prevu: s });
          else if (s.kind === 'collect') r = await envoyerUn({ to: BUREAU, data: deskData.collect(s.purse, s.value, s.validBefore, s.nonce), quoi: 'network fees ' + s.body, base, corps: s.body, prevu: { ...s, amount: s.value } });
          else {
            purseSets.x402.set(s.body, { purse: s.purse, payees: new Set([BUREAU]), serviceLeft: s.left });
            gaz.payment({ desk: BUREAU, body: s.body, purse: s.purse, value: String(s.value), validBefore: s.validBefore, nonce: s.nonce, block: s.block, wei: String(s.wei) });   /* written BEFORE the send: a restart never forgets it */
            try { r = await envoyerUn({ to: s.purse, data: xpData.approvePayment(BUREAU, s.value, s.validBefore, s.nonce), quoi: 'allow network fees ' + s.body, base, corps: s.body, prevu: { ...s, to: BUREAU, amount: s.value } }); }
            finally { purseSets.x402.delete(s.body); }
            if (!r || (!r.fait && r.pourquoi !== 'send refused')) gaz.payment(null);   /* nothing was sent; a send refused may still land: kept until it expires */
          }
          } catch (e) { erreur('gas desk ' + s.kind + ': ' + msg(e).slice(0, 120)); r = null; }
          if (!r && s.body && s.kind !== 'collect') bureauPause.set(s.body, ts + 3600);   /* review K3: refused now: the next Spore is tried, this one in an hour */
          return r || null;
        }
        return null;
      };
      /* a payment in progress lives 9 minutes: it goes before everything else */
      if (gaz && gaz.payment && gaz.payment()) { const r = await porteBureau(); if (r) return r; }
      /* 1. each body's own action (reveal, grow, sleep / wake, rebalance; v1.7: buy back the surplus above its pot) */
      /* 2026-12-02 (live: a moved Spore waited behind its sibling's pot refills): births first (reveal, then grow), one action a round */
      const enfance = (e) => (BigInt(e.dna || 0n) === 0n ? 0 : Number(e.grownCount) < Number(e.pickCount) ? 1 : 2);
      for (const e of [...etats].sort((x, y) => enfance(x) - enfance(y))) {
        const d = decideBody(e, head, ts);
        if (d.kind === 'none') continue;
        /* hold mode: no cash goes into a stock vault (it would buy a stock); a child's first growth (concentrate) is its hatch and stays */
        if (HOLD && d.kind === 'feed' && !d.concentrate) { holdNote('feed', 'no cash into a stock vault of ' + e.address + ' (' + d.why + ')'); continue; }
        /* P1: a growing-up feed never puts the cushion back (else cushionPull takes it out again: a pull / feed loop paid in gas) */
        if (HOLD && cushion && d.kind === 'feed' && cushionFeedOver(e, d.i, d.amount)) { holdNote('feed', 'no feed into vault ' + d.i + ' of ' + e.address + ' above its market share (the USDC cushion stays out)'); continue; }
        /* v1.9: cash put into a stock vault buys that stock: the Spore reads the news on it first (porteNews) */
        if (d.kind === 'feed') { const v = (e.vaults || [])[d.i]; if (v && (await porteNews(e, v.stock, true, d.buyBack ? 'buying it back' : 'buying it', ts, { to: e.address, data: spData.feed(d.i, d.amount), amount: d.amount, quoi: 'feed ' + e.address, prevu: { kind: 'feed', body: e.address, i: d.i } })).kind !== 'go') continue; }
        const data = d.kind === 'feed' ? spData.feed(d.i, d.amount) : d.kind === 'pull' ? spData.pull(d.i, d.amount) : spData[d.kind]();
        /* v1.7 (fork rehearsal 01/12: its pot refill pulled the proceeds of a sale for cash first): a pull from the vault whose sale for
         *   its Spore is done says so in the feed (cashPull) and clears the board */
        let vendu = null; try { vendu = d.kind === 'pull' && liquidite ? liquidite.deCorps(e.address) : null; } catch (_) { vendu = null; }
        const libre = !!vendu && (vendu.etat === 'sold' || vendu.etat === 'sent') && vendu.i === d.i;
        const r = await envoyerUn({ to: e.address, data, quoi: (d.buyBack ? 'buy back' : d.concentrate ? 'grow up' : libre ? 'free cash' : d.kind) + ' ' + e.address + ' (' + d.why + ')', base, corps: e.address, prevu: { kind: d.kind, body: e.address, i: d.i, amount: d.amount } });
        if (r && r.fait && libre) { liberes.set(low(e.address), jour); try { liquidite.effacer(e.address); } catch (_) { /* memory only */ } }
        if (r) return r;
      }
      /* 1b. (v1.6, a factory with a linked purse maker only) revive first, then family gifts */
      if (st.maker) {
        for (const e of etats) { if (e.braked) purseSets.braked.add(low(e.address)); else purseSets.braked.delete(low(e.address)); }
        for (const e of etats) if (e.purse) purseSets.byBody.set(low(e.address), entreePurse(e, ts));
        /* (a0) 01/12 (Phil: "the Spore handles its x402 tools itself"): a grown, awake Spore with no purse yet makes it by itself (0.10 of
         *   its own cash moves into it), so its owner's one consent (the service listed) is all that is ever needed */
        for (const e of etats) {
          if (!e.purse || e.purse.address || e.braked || e.asleep || BigInt(e.dna || 0n) === 0n || Number(e.grownCount) < Number(e.pickCount)) continue;
          if (BigInt(e.cash || 0n) < 100000n) continue;
          if (e.stage && e.stage !== 'adult') continue;   /* v1.8: a growing child keeps its cash for its own vaults (it gives and buys nothing yet) */
          const r = await envoyerUn({ to: e.address, data: spData.fundPurse(100000n), quoi: 'make purse ' + e.address + ' (0.10 of its cash)', base, corps: e.address,
            prevu: { kind: 'fundPurse', body: e.address, amount: 100000n } });
          if (r) return r;
        }
        /* (a) a braked Spore holding >= 1 USDC again, its keeper still this key: revive() (setKeeper(0) = never) */
        for (const e of etats) {
          const d = decideReviveSelf(e);
          if (d.kind !== 'revive') continue;
          const r = await envoyerUn({ to: e.address, data: spData.revive(), quoi: 'revive ' + e.address + ' (' + d.why + ')', base, corps: e.address, prevu: { kind: 'revive', body: e.address } });
          if (r) return r;
        }
        /* (b) a living sibling refills a braked one toward 1 USDC; (c) a healthy member helps the weakest awake-but-weak one */
        /* 01/12 (Phil): 'breed' = the richer sibling tops up the poorer to the 1 USDC each parent gives (decideBreedHelp), within its family budget */
        /* v1.8: 'nurture' = a healthy parent feeds its growing child (2 % of its value a day at most, the same person only) */
        for (const regle of ['revive', 'family', 'nurture', 'breed']) {
          for (const e of etats) {
            if (!e.purse) continue;
            const budgetLeft = familyBudgetLeft(e.purse, ts);
            /* v1.7: what its purse already holds counts toward the gift (else the gift stalled after its fundPurse) */
            const bh = regle === 'breed' ? decideBreedHelp(e, fam, { purseBalance: e.purse.address ? BigInt(e.purse.balance || 0n) : 0n }) : null;
            /* review F2: a gift the cash plan freed cash for keeps only its next prediction and bet (the same reserve its sale was sized with) */
            const wq = wants.get(low(e.address));
            const room = wq && wq.planned && wq.reason === regle ? giftRoom(e, e.purse, ts, { keep: planGiftKeep(e, ts) }) : null;
            const d = regle === 'revive' ? decideRevive(e, fam, { budgetLeft, purse: e.purse, nowS: ts, room })
              : regle === 'family' ? decideFamily(e, fam, { budgetLeft, purse: e.purse, nowS: ts, room })
              : regle === 'nurture' ? decideNurture(e, fam, { budgetLeft, purse: e.purse, nowS: ts, room, nurtured: nourris })
              : bh && BigInt(bh.amount) <= budgetLeft ? bh : { kind: 'none' };
            if (d.kind !== 'give' || !spores.has(low(d.to)) || low(d.to) === low(e.address)) continue;
            let okDon = false; try { okDon = await donPossible(e, low(d.to)); } catch (_) { okDon = false; }
            if (!okDon) continue;
            const s = purseStep(e.purse, low(d.to), d.amount);
            let r = null;
            if (s.kind === 'familyGive') {
              r = await envoyerUn({ to: e.purse.address, data: spData.familyGive(s.to, s.amount), quoi: (regle === 'nurture' ? 'nurture ' : 'family gift ') + e.address + ' -> ' + s.to + ' ' + s.amount + ' (' + d.why + ')', base, corps: e.address,
                prevu: { kind: 'familyGive', body: e.address, to: s.to, amount: s.amount } });
              if (r && r.fait && regle === 'nurture') nourris = countNurture(nourris, { nowS: ts, from: e.address, to: s.to, amount: s.amount });
            } else if (s.kind === 'fundPurse') {
              r = await envoyerUn({ to: e.address, data: spData.fundPurse(s.amount), quoi: 'fund purse ' + e.address + ' ' + s.amount + ' (for: ' + d.why + ')', base, corps: e.address,
                prevu: { kind: 'fundPurse', body: e.address, amount: s.amount } });
            }
            if (r) return r;
          }
        }
      }
      /* 1c. (v1.7, a v1.6 factory) the cash plan: a Spore whose family rule is blocked by its cash alone frees cash, ONE step a round: it pulls
       *   idle USDC from one of its vaults (spore.js planCash), else posts a bounded liquidity request the vault keeper honours by selling part
       *   of ONE vault's stock (in process, the board checks it: spore.js verifierDemandeLiquidite); the body pulls the proceeds a later round */
      if (st.maker) {
        for (const e of etats) {
          const want = wants.get(low(e.address));
          /* review (MEDIUM): a need gone only drops a request NOT yet sold; a sold one stays until its proceeds are pulled (or its TTL) */
          if (!want) { if (liquidite) { try { liquidite.annuler(e.address); } catch (_) { /* memory only */ } } continue; }
          const pl = planCash(e, want.needCash, { nowS: ts });
          if (pl.kind === 'enough') { if (liquidite) { try { const x = liquidite.deCorps(e.address); if (x && x.etat === 'open') liquidite.effacer(e.address); } catch (_) { /* memory only */ } } continue; }
          if (pl.kind === 'pull') {
            const r = await envoyerUn({ to: e.address, data: spData.pull(pl.i, pl.amount), quoi: 'free cash ' + e.address + ' (' + pl.why + ', for ' + want.reason + ')', base, corps: e.address,
              prevu: { kind: 'pull', body: e.address, i: pl.i, amount: pl.amount } });
            if (r && r.fait) liberes.set(low(e.address), jour);
            if (r && r.fait && liquidite) { try { const x = liquidite.deCorps(e.address); if (x && (x.etat === 'sold' || x.etat === 'sent') && x.i === pl.i) liquidite.effacer(e.address); } catch (_) { /* memory only */ } }
            if (r) return r;
            continue;
          }
          /* v1.8: a parent never sells stock to nurture a child (noSale): it waits for idle USDC */
          if (pl.kind === 'sell' && liquidite && !want.noSale) {
            const ben = want.to === low(e.address) ? e : fam.find((x) => low(x.address) === want.to) || null;
            try {
              const x = liquidite.poser({ body: e.address, vault: pl.vault, i: pl.i, usdc: pl.usdc, need: BigInt(want.needCash) - BigInt(e.cash || 0n), cap: pl.cap, to: want.to, reason: want.reason },
                { body: e, beneficiary: ben, spores });
              st.attente = 'liquidity request ' + x.id + ' (' + x.etat + '): ' + e.address + ' asks ' + x.usdc + ' from vault ' + x.i;
              liberes.set(low(e.address), jour);
            } catch (err) { erreur('liquidity request refused: ' + msg(err).slice(0, 120)); }
          }
        }
      }
      /* 2. the blocks choose a partner (no human): the first body of the round that finds one breeds */
      for (const e of etats) {
        const p = choosePartner(e, etats);
        if (GSH && p) { const h = choosePartner(eveille(e, ts), etats.map((x) => eveille(x, ts))); ecart('child', e, ts, p.partner, h ? h.partner : 'not today'); }
        if (!p) continue;
        const prevu = { kind: 'breed', a: e.address, b: p.partner, fromA: p.fromMe, fromB: p.fromPartner };
        const r = await envoyerUn({ to: FAC, data: spData.breed(e.address, p.partner, p.fromMe, p.fromPartner), quoi: 'breed ' + e.address + ' x ' + p.partner + ' (' + p.why + ')', base, corps: e.address, prevu });
        if (r) return r;
      }
      /* 3. (v1.3) the blocks open their own price predictions, within their owners' budget (decidePredict) */
      let act = null, ouv = null;
      if (HOLD && JEU && etats.some((e) => e.predict && BigInt(e.predictBudget || 0n) > 0n)) holdNote('predict', 'no paid market opened by a Spore (its prediction price is spent for no edge)');
      if (!HOLD && JEU && etats.some((e) => e.predict && BigInt(e.predictBudget || 0n) > 0n)) {
        try { act = await lireActifs(); ouv = await ouverts(); } catch (e) { st.compteurs.lecturesRatees += 1; act = null; }
      }
      if (act && ouv) for (const e of etats) {
        const d = decidePredict(e, { nowS: ts, assets: act, open: ouv });
        if (d.kind === 'none') continue;
        const prevu = d.kind === 'predict' ? { kind: 'predict', body: e.address, assetId: d.assetId, predKind: d.predKind, obsEnd: d.obsEnd } : { kind: 'pull', body: e.address, i: d.i, amount: d.amount };
        const data = d.kind === 'predict' ? spData.predict(d.assetId, d.predKind, d.obsEnd) : spData.pull(d.i, d.amount);
        const r = await envoyerUn({ to: e.address, data, quoi: d.kind + ' ' + e.address + ' (' + d.why + ')', base, corps: e.address, prevu });
        if (r) return r;
      }
      /* 4. (v1.4) claims: a Spore's payout of a settled / refunded market comes back to it (the game's claimFor pays the better) */
      const parieurs = etats.filter((e) => e.betAdmitted && e.betGame && low(e.betGame) === JEU);
      const reclameurs = etats.filter((e) => e.claimGame && low(e.claimGame) === JEU);
      if (JEU && reclameurs.length && typeof misesConnues === 'function') {
        let mises = null; try { mises = await misesConnues(); } catch (_) { mises = null; }
        for (const e of Array.isArray(mises) ? reclameurs : []) {
          const ids = [...new Set(mises.filter((m) => low(m.agent) === low(e.address)).map((m) => Number(m.id)))].slice(-20);
          const payouts = new Map();
          for (const id of ids) { try { payouts.set(id, w(await call(JEU, spRead.payoutOf(id, e.address))) ?? 0n); } catch (_) { /* read later */ } }
          /* settled but not back yet: an Upgrade waits for it too */
          { let due = 0n; for (const v of payouts.values()) due += BigInt(v || 0n); if (due > 0n && e.betsOpen !== null) { e.betsOpen = BigInt(e.betsOpen || 0n) + due; lus.set(low(e.address), { ...e, lu: ts }); } }
          const c = decideClaim(e, { payouts });
          if (c.kind !== 'claim') continue;
          const r = await envoyerUn({ to: JEU, data: spData.claimFor(c.id, e.address), quoi: 'claim ' + e.address + ' (' + c.why + ')', base, corps: e.address, prevu: { kind: 'claim', body: e.address, id: c.id } });
          if (r) return r;
        }
      }
      /* 4a. contracts v1.9: USDC paid late to a moved body goes on to its new body, once its person named the new factory (heir() on the
       *   purse; a v1.8 purse has no heir() and is skipped) */
      for (const e of etats) {
        const d = decideForwardLate(e);
        if (d.kind !== 'forwardLate') continue;
        let h = null; try { h = adr(await call(d.purse, spRead.heir())); } catch (_) { continue; }
        if (!h || ZERO.test(h)) continue;
        const r = await envoyerUn({ to: d.purse, data: spData.forwardLate(), quoi: 'forward late ' + e.address + ' -> ' + h + ' (' + d.why + ')', base, corps: e.address, prevu: { kind: 'forwardLate', body: e.address } });
        if (r) return r;
      }
      /* 4b. contracts v1.7: a child adult ON CHAIN gets its parents' lower caps through the factory's public grownUp(child). Only on a
       *   factory that has it (ADULT_AGE() read once: a v1.6 factory reverts, the step stays off); each child read, the call simulated. */
      if (st.v17 === undefined) { try { const r = w(await call(FAC, spRead.ADULT_AGE())); st.v17 = r !== null ? { age: r, principal: w(await call(FAC, spRead.ADULT_PRINCIPAL())) } : null; } catch (_) { st.v17 = null; } }
      if (st.v17) {
        for (const e of etats) {
          if (!(e.owners || []).some((o) => spores.has(low(o)))) continue;   /* only children (their owners are Spores) */
          let bornAt = null, started = null;
          try { bornAt = w(await call(FAC, spRead.bornAt(e.address))); started = w(await call(FAC, spRead.started(e.address))); } catch (_) { continue; }
          const d = decideGrownUp({ bornAt, started, principal: e.principal, nowS: ts, adultPrincipal: st.v17.principal, adultAge: st.v17.age });
          if (d.kind !== 'grownUp') continue;
          const r = await envoyerUn({ to: FAC, data: spData.grownUp(e.address), quoi: 'grown up ' + e.address + ' (' + d.why + ')', base, corps: e.address, prevu: { kind: 'grownUp', child: e.address } });
          if (r) return r;
        }
      }
      /* 5. (v1.4) bets: the blocks bet on open markets, within their owners' caps (the game enforces them) */
      if (JEU && parieurs.length && !plusDeParis()) {
        let rows = null; try { rows = typeof marchesOuverts === 'function' ? await marchesOuverts() : null; } catch (_) { rows = null; }
        if (Array.isArray(rows)) {
          let mises = null; try { mises = typeof misesConnues === 'function' ? await misesConnues() : null; } catch (_) { mises = null; }
          if (!Array.isArray(mises)) mises = null;
          /* 2026-12-05: the markets closing soonest first, so the late-leader bet (spore-late.js) never loses its market to the 16 cut */
          const vis = rows.filter((m) => m && m.betting && !(mises && Number(m.kindIdx) === 0 && !mises.some((x) => Number(x.id) === Number(m.id))))
            .sort((x, y) => (Number(x.closesAt) || Infinity) - (Number(y.closesAt) || Infinity)).slice(0, 16);
          /* the family of one person: the person, its Spores here, and their old bodies (Migrated) */
          const kinDe = (e) => { const p = (e.owners || []).length === 1 ? low(e.owners[0]) : null, k = new Set([low(e.address)]); if (!p) return k; k.add(p);
            for (const o of lus.values()) if ((o.owners || []).length === 1 && low(o.owners[0]) === p) k.add(low(o.address));
            for (let i = 0; i < 4; i++) for (const [a, b] of deplaces) if (k.has(low(b))) k.add(low(a)); return k; };
          const prices = new Map();
          for (const aId of new Set(vis.map((m) => Number(m.asset)))) {
            try { const r = await call(JEU, spRead.poolPriceAt(aId, ts)); if (w(r, 0) === 1n) prices.set(aId, w(r, 1)); } catch (_) { /* no price: no bet on it */ }
          }
          /* V3: a line not read yet (strike 0) is bet on the last hour's trend: the same pool price TREND_LOOKBACK_S ago, only for those assets */
          const pasts = new Map();
          for (const aId of new Set(vis.filter((m) => m.raw && String(m.raw.strike) === '0').map((m) => Number(m.asset)))) {
            try { const r = await call(JEU, spRead.poolPriceAt(aId, ts - TREND_LOOKBACK_S)); if (w(r, 0) === 1n) pasts.set(aId, w(r, 1)); } catch (_) { /* no past price: no trend, no bet */ }
          }
          let act2 = null; try { act2 = await lireActifs(); } catch (_) { act2 = null; }
          for (const e of parieurs) {
            const staked = new Set();
            for (const m of vis) { try { const s = await call(JEU, spRead.stakeOf(m.id, e.address)); if ((w(s, 0) ?? 0n) + (w(s, 1) ?? 0n) > 0n) staked.add(Number(m.id)); } catch (_) { staked.add(Number(m.id)); } }
            const d = decideBet(e, { nowS: ts, markets: vis, prices, assets: act2 || new Map(), staked, mises, kin: kinDe(e), strict: HOLD, lateBets: !!lateBets, pasts });
            if (HOLD && d.kind !== 'bet') { if (staked.size < vis.length) holdNote('bet', 'no bet for ' + e.address + ' (' + d.why + ')'); continue; }
            if (d.kind !== 'bet') continue;
            { const m = vis.find((x) => Number(x.id) === d.id), st0 = m && act2 ? [...act2].find(([, a]) => Number(a) === Number(m.asset)) : null;
              if (st0 && (await porteNews(e, st0[0], d.side === 0, d.side === 0 ? 'a bet up' : 'a bet down', ts, { to: e.address, data: spData.bet(d.id, d.side, d.amount), amount: d.amount, quoi: 'bet ' + e.address, prevu: { kind: 'bet', body: e.address } })).kind !== 'go') continue; }
            const r = await envoyerUn({ to: e.address, data: spData.bet(d.id, d.side, d.amount), quoi: 'bet ' + e.address + ' (' + d.why + ')', base, corps: e.address, prevu: { kind: 'bet', body: e.address, id: d.id, side: d.side, amount: d.amount } });
            if (r) return r;
          }
        }
      }
      /* 5b. (v1.5) solo bets against the market: first finish what is open (sell after the hour, close), then maybe open one */
      const solos = etats.filter((e) => e.solo);
      if (solos.length) {
        for (const e of solos) {
          for (const v of e.solo.vaults) {
            const d = decideSoloStep(v, ts);
            if (d.kind === 'none') continue;
            let r = null;
            if (d.kind === 'close') {
              r = await envoyerUn({ to: e.solo.desk, data: spData.soloClose(v.stock), quoi: 'solo close ' + e.address + ' (' + d.why + ')', base, corps: e.address, prevu: { kind: 'soloClose', desk: e.solo.desk, stock: v.stock } });
            } else {
              /* review 15 F6: minOut = what the desk call returns when simulated now, minus 0.5 % (the vault's own floor still applies under
               *   it). An unreadable quote: no trade this round (never minOut 0). */
              const buy = d.kind === 'buy';
              const sim = buy ? spData.soloBuy(v.stock, 0) : spData.soloSell(v.stock, 0);
              let q = null; try { q = w(await rpc('eth_call', [{ from: moi, to: e.solo.desk, data: sim }, 'latest'])); } catch (_) { q = null; }
              /* review 16: a buy that cannot go through (stale or thin pool, ...) gives the stake back (L1); a sell that returns 0 means the
               *   vault's loss stop is met: close records it (the desk calls checkStop) and brings the stock back (M3). A sell that reverts
               *   (before the hour, a >10 % move the vault refuses) waits; past 24 h the brain closes it (M2). */
              if ((buy && (q === null || q === 0n)) || (!buy && q === 0n)) {
                /* 2026-11-30 (fork rehearsal): that stock is paused an hour for this body, or the next round would open it again */
                if (buy) { const t = (tendDernieres || []).find((x) => x && low(x.stock) === low(v.stock)); if (t) soloPause.set(low(e.address) + '|' + t.pair, ts + 3600); }
                r = await envoyerUn({ to: e.solo.desk, data: spData.soloClose(v.stock), quoi: 'solo close ' + e.address + ' (' + (buy ? 'the buy cannot go through: stake back' : 'its loss stop is met') + ')', base, corps: e.address, prevu: { kind: 'soloClose', desk: e.solo.desk, stock: v.stock } });
                if (r) return r;
                continue;
              }
              if (q === null) continue;
              const minOut = (q * 995n) / 1000n;
              const kind = buy ? 'soloBuy' : 'soloSell';
              r = await envoyerUn({ to: e.solo.desk, data: buy ? spData.soloBuy(v.stock, minOut) : spData.soloSell(v.stock, minOut), quoi: 'solo ' + d.kind + ' ' + e.address + ' (' + d.why + ')', base, corps: e.address,
                prevu: { kind, desk: e.solo.desk, stock: v.stock, minOut } });
            }
            if (r) return r;
          }
        }
        const ouvrables = HOLD ? [] : solos.filter((e) => !e.solo.busy && BigInt(e.solo.perDay || 0n) > 0n && ADR.test(low(e.solo.r7)));
        if (HOLD && solos.some((e) => !e.solo.busy && BigInt(e.solo.perDay || 0n) > 0n)) holdNote('solo', 'no solo bet opened (a Spore with a solo allowance)');
        if (ouvrables.length) {
          let tend = null; try { tend = await lireTendances(ouvrables[0].solo.r7); } catch (_) { tend = null; }
          if (tend && NEWS) tend = tend.map((t) => (t && t.stock ? { ...t, ticker: NEWS.ticker(low(t.stock)) } : t));
          if (tend) tendDernieres = tend;
          for (const e of tend ? ouvrables : []) {
            const skip = new Set();
            for (const [cle, fin] of soloPause) { if (fin <= ts) { soloPause.delete(cle); continue; } const [b, p] = cle.split('|'); if (b === low(e.address)) skip.add(Number(p)); }
            const d = decideSoloOpen(e, { nowS: ts, trends: tend, skip });
            if (GSH) { const h = decideSoloOpen(eveille(e, ts), { nowS: ts, trends: tend, skip }), q = (x) => (x.kind === 'soloFund' ? 'pair ' + x.pair : 'none'); ecart('solo', e, ts, q(d), q(h)); }
            if (d.kind !== 'soloFund') continue;
            { const t = (tend || []).find((x) => x && Number(x.pair) === Number(d.pair));
              if (t && (await porteNews(e, t.stock, true, 'a solo bet', ts, { to: e.address, data: spData.soloFund(d.pair, d.amount), amount: d.amount, quoi: 'solo bet ' + e.address, prevu: { kind: 'soloFund', body: e.address, pair: d.pair } })).kind !== 'go') continue; }
            const r = await envoyerUn({ to: e.address, data: spData.soloFund(d.pair, d.amount), quoi: 'solo bet ' + e.address + ' (' + d.why + ')', base, corps: e.address, prevu: { kind: 'soloFund', body: e.address, pair: d.pair, amount: d.amount } });
            if (r) return r;
          }
        }
      }
      /* 6. (v1.4) the hatch fees -> TBLOCK for the holders' vault, one chunk a round, minOut = the simulated output x 0.99 */
      try {
        if (st.feeGame === undefined) { try { const g = adr(await call(FAC, spRead.FEE_GAME())); st.feeGame = g && !/^0x0{40}$/.test(g) ? g : null; } catch (_) { st.feeGame = null; } }
        if (st.feeGame) {
          const chunk = w(await call(st.feeGame, spRead.PRICE_USDC())) ?? 0n, pend = w(await call(FAC, spRead.feesPending())) ?? 0n;
          if (chunk > 0n && pend >= chunk) {
            const split = await call(st.feeGame, '0x' + SP_SEL.USDC_SPLIT.replace(/^0x/, ''));
            const spend = chunk - (chunk * (w(split, 1) ?? 0n)) / 10000n;
            const router = adr(await call(st.feeGame, spRead.ROUTER()));
            const floor = w(await call(router, spRead.minOutFloor(spend))) ?? 0n;
            const q = w(await rpc('eth_call', [{ from: moi, to: FAC, data: spData.flushFees(floor) }, 'latest'])) ?? 0n;
            const minOut = (q * 99n) / 100n;
            if (minOut > 0n && minOut >= floor) {
              const r = await envoyerUn({ to: FAC, data: spData.flushFees(minOut), quoi: 'flush fees -> TBLOCK for the holders vault (' + chunk + ' USDC)', base, corps: null, prevu: { kind: 'flush', minOut } });
              if (r) return r;
            }
          }
        }
      } catch (e) { st.compteurs.lecturesRatees += 1; }
      /* 6b. 2026-12-03: the network fees already paid for a Spore, given back by its purse through the gas desk (one step a round, last) */
      { const r = await porteBureau(); if (r) return r; }
      /* 7. (v1.10, SPORE_X402_NEWS=1 only) a tool is bought ONLY for an action that asked for it (porteNews -> toolsGate 'fetch'): one
       *   query at a time, the oldest need first; a need its Spore cannot serve any more ends as "not read" (the action goes ahead).
       *   Before v1.9 the news was bought every 15 min per Spore and nothing read it (Phil 01/12: "x402 as a tool, not just a test"). */
      if (NEWS && st.maker && !NEWS.enCours) {
        for (const [, need] of [...newsBesoin].sort((x, y) => x[1].at - y[1].at)) {
          const t = outil(need.tool), stock = need.stock, e = etats.find((x) => low(x.address) === need.spore), b = need.spore, use = need.use, q0 = quoiDe(stock);
          const symbol = t.scope === 'market' ? 'market' : q0.ticker || q0.name, req = t.req(q0), key = need.key;
          const refus = (why) => { NEWS.compte.refus += 1; newsLog({ key, tool: t.id, spore: b, stock, symbol, query: req.url, ok: false, why, headlines: 0, titles: [], cost: '0', approved: '0', payTo: null, tx: null, approveTx: null, signal: null, use }); };
          if (ts - need.at > 1800) { refus('asked over 30 min ago: dropped'); continue; }
          if (!e || !e.purse || !e.purse.address || e.braked) { refus('its Spore cannot pay for it now'); continue; }
          NEWS.compte.essais += 1;
          const client = NEWS.clients.get(t.id);
          let q;
          try { q = await client.quote(req); } catch (x) { refus('unpaid request failed: ' + msg(x).slice(0, 120)); break; }
          if (q.ok && q.free) { NEWS.compte.gratuits += 1; let sig = null; try { sig = t.signal(q.json, ts); } catch (_) { sig = null; }
            newsLog({ key, tool: t.id, spore: b, stock, symbol, query: req.url, ok: true, why: null, headlines: 0, titles: [], keys: q.json && typeof q.json === 'object' ? Object.keys(q.json).slice(0, 12) : [], cost: '0', approved: '0', payTo: null, tx: null, approveTx: null, signal: sig, use }); break; }
          if (!q.ok) { refus(q.why); break; }
          /* the seller's 402 must name the payTo this tool was chosen with (spore-tools.js): a changed payee is refused, never followed */
          if (low(q.option && q.option.payTo) !== low(t.payTo)) { refus('the 402 names another payee (' + low(q.option && q.option.payTo) + ') than the one listed for ' + t.id); break; }
          let plan;
          try { plan = await client.check(q, { purse: e.purse.address, nowS: ts }); } catch (x) { refus('purse not read: ' + msg(x).slice(0, 120)); break; }
          if (!plan.ok) { refus(plan.why); break; }
          purseSets.x402.set(b, { purse: low(e.purse.address), payees: new Set([plan.to]), serviceLeft: plan.budgetLeft });
          let r;
          try {
            r = await envoyerUn({ to: low(e.purse.address), data: xpData.approvePayment(plan.to, plan.value, plan.validBefore, plan.nonce), quoi: 'x402 approve ' + b + ' ' + plan.value + ' -> ' + plan.to + ' (' + t.id + ': ' + use + ')', base, corps: b,
              prevu: { kind: 'approvePayment', body: b, to: plan.to, value: plan.value, validBefore: plan.validBefore, nonce: plan.nonce, why: t.name + ' · ' + use } });
          } finally { purseSets.x402.delete(b); }
          if (r && r.fait) { NEWS.enCours = { key, tool: t.id, req, spore: b, stock, symbol, quote: q, plan, purse: low(e.purse.address), hash: r.hash, inclus: false, use }; return r; }
          refus('approvePayment not sent: ' + ((r && r.pourquoi) || st.attente || 'simulation refused'));
          if (r) return r;
          break;
        }
      }
      /* 7c. (P1, hold mode + cushion on) the USDC cushion: what a cash-only vault holds above its market share comes back to the body */
      if (HOLD && cushion) {
        for (const e of etats) {
          if (deplace(e.address)) continue;
          const d = cushionPull(e, ts);
          if (!d) continue;
          const r = await envoyerUn({ to: e.address, data: spData.pull(d.i, d.amount), quoi: 'cushion ' + e.address + ' (' + d.why + ')', base, corps: e.address,
            prevu: { kind: 'pull', body: e.address, i: d.i, amount: d.amount } });
          if (r && r.fait) st.compteurs.coussin = (st.compteurs.coussin || 0) + 1;
          if (r) return r;
        }
      }
      /* 8. (v1.11, a lending factory only) a braked Spore's savings come home to its purse; with SPORE_LEND=on, idle USDC is lent (spore-lend.js) */
      if (lends && st.maker) {
        for (const e of etats) { if (e.braked) purseSets.braked.add(low(e.address)); else purseSets.braked.delete(low(e.address)); }
        for (const e of etats) {
          /* 06/12 (Phil): with the cushion rule on, a body with no purse yet (a growing child) funds one to lend its cushion */
          if (!e.purse || (!e.purse.address && !(HOLD && cushion))) continue;
          const corps = low(e.address), budgetLeft = familyBudgetLeft(e.purse, ts), done = pretsJour.get(corps) || {};
          const d = decideLend(e, { rule: lendRule, keep: planGiftKeep(e, ts), budgetLeft, nowS: ts, done, cushion: HOLD && cushion });
          if (d.kind === 'none') continue;
          if (d.kind !== 'fundPurse' && !e.purse.address) continue;
          purseSets.byBody.set(corps, entreePurse(e, ts));
          const pa = e.purse.address ? low(e.purse.address) : null, jour2 = Math.floor(ts / 86400);
          const r = d.kind === 'fundPurse'
            ? await envoyerUn({ to: corps, data: spData.fundPurse(d.amount), quoi: 'fund purse ' + corps + ' ' + d.amount + ' (' + d.why + ')', base, corps, prevu: { kind: 'fundPurse', body: corps, amount: d.amount } })
            : await envoyerUn({ to: pa, data: lendData[d.kind](d.amount), quoi: d.kind + ' ' + corps + ' ' + (d.amount === UINT_MAX ? 'max' : d.amount) + ' (' + d.why + ')', base, corps, prevu: { kind: d.kind, body: corps, amount: d.amount } });
          if (r && r.fait && (d.kind === 'lend' || d.kind === 'unlend') && !e.braked) pretsJour.set(corps, { ...done, [d.kind]: jour2 });
          if (r) return r;
        }
      }
      st.attente = 'every Spore read this round is at rest';
      return { fait: false, pourquoi: st.attente };
    } catch (e) {
      echec('round failed: ' + msg(e).slice(0, 120));
      return { fait: false, pourquoi: 'round failed' };
    } finally { enCours = false; }
  }

  return {
    /** v1.6: old v1.5 body -> the body it moved to (from this factory's Migrated logs) */
    deplaces: () => Object.fromEntries(deplaces),
    /** the included transactions of this keeper since it started, newest first (HISTORIQUE_MAX at most; memory only, never on disk) */
    historique: () => st.historique.map((h) => ({ ...h })).reverse(),
    etat: () => ({ etat: st.etat, adresse: moi, factory: FAC, spores: spores.size, curseur: st.curseur, enVol: st.enVol ? { hash: st.enVol.hash, quoi: st.enVol.quoi } : null,
      arret: st.arret, echecsSuite: st.echecsSuite, attente: st.attente, dernier: st.dernier, jour: { jour: st.jour.jour, envois: st.jour.envois, wei: String(st.jour.wei) },
      genes: { mode: adn.mode, seen: adn.seen, differences: { ...adn.ecarts }, last: adn.derniers },
      compteurs: { ...st.compteurs }, hold: HOLD ? { on: true, ...st.hold } : null, erreurs: st.erreurs.slice(-5), refus: st.derniersRefus || [], features: st.features ? { ...st.features, purse: !!st.maker } : null,
      news: NEWS ? { ...NEWS.compte, enCours: NEWS.enCours ? { spore: NEWS.enCours.spore, symbol: NEWS.enCours.symbol, inclus: NEWS.enCours.inclus } : null, derniers: NEWS.journal.lignes(5), besoins: newsBesoin.size, choix: newsChoix.slice(-10).reverse().map(({ k, ...c }) => c) } : null }),
    /** the HOLD rule of a vault grown by a Spore (by its temperament), or null for any other vault: keeper-agentvault.js uses it when its
     *  owner signed no rule (a Spore body cannot sign a message) */
    /** the Spore a vault belongs to, with its family (the gas of that vault's trades is counted to it) */
    /** P1: null, or why a BUY of this vault waits for its Spore's USDC cushion (hold mode + cushion on; a body not read = null, nothing held) */
    coussinAttend: (vault) => { if (!HOLD || !cushion) return null; const v = low(vault); for (const e of lus.values()) if ((e.vaults || []).some((x) => low(x.address) === v)) return deplace(e.address) ? null : cushionHolds(e, v); return null; },
    sporeDeVault: (vault) => { const v = low(vault); for (const e of lus.values()) if ((e.vaults || []).some((x) => low(x.address) === v)) return { body: low(e.address), family: familyOf(e.address, lus), ...(doit(e.address) ? { bill: true } : {}) }; return null; },
    regleVault: (vault) => { const v = low(vault); for (const e of lus.values()) if ((e.vaults || []).some((x) => low(x.address) === v)) { const val = bodyValue(e), p = BigInt(e.principal || 0n); return { ...(HOLD ? holdRule : (r) => r)(sporeHoldRuleFromGenome(genome(e.dna, val !== null && p > 0n ? Number(val) / Number(p) : 1), GON)), ...(e.minTrade ? { minTrade: Number(e.minTrade) } : {}) }; } return null; },
    /** the bodies as last read (for the page and the feed; strings, no key) */
    corps: () => [...lus.values()].map((e) => ({ paysGas: doit(e.address), gasWait: gaz ? gaz.waitOf(e.address) : null, address: e.address, owners: e.owners, revealed: BigInt(e.dna || 0n) !== 0n, temperament: e.temperament,
      dna: BigInt(e.dna || 0n) !== 0n ? '0x' + BigInt(e.dna).toString(16).padStart(64, '0') : null,   /* public on chain; the page draws its strip from it */
      genome: BigInt(e.dna || 0n) !== 0n ? (() => { const v = bodyValue(e), p = BigInt(e.principal || 0n); const gn = genome(e.dna, v !== null && p > 0n ? Number(v) / Number(p) : 1); return GON ? { ...gn, awake: awakeGenes(gn, SOLO_MIN_MOVE_TICKS) } : gn; })() : null, picks: e.picks, grown: e.grownCount, asleep: e.asleep, engaged: String(e.engaged || 0n), betsOpen: e.betsOpen === null || e.betsOpen === undefined ? null : String(e.betsOpen), principal: String(e.principal),
      cash: String(e.cash), breedLeft: e.breedLeft, predict: e.predict || null, predictBudget: String(e.predictBudget || 0n), predictGap: e.predictGap || 0, lastPredictAt: e.lastPredictAt || 0, predictPrice: String(e.predictPrice || 0n), vaults: e.vaults.map((v) => ({ address: v.address, status: v.status, priced: v.priced, value: String(v.valueAtTwap), usdc: String(v.usdcBalance), frozen: !!(v.freeze && v.freeze.frozen), driftTicks: v.freeze ? v.freeze.ticks : null, longFrozen: !!v.longFrozen, ...(v.restartOk === undefined ? {} : { restartOk: v.restartOk }) })), lu: e.lu,
      /* v1.4: bets (as the game stores them) and the honest test: what the same starting basket, only held, would be worth now */
      betAdmitted: !!e.betAdmitted, betPerBet: String(e.betPerBet || 0n), held: (() => { const h = holdValue(e); return h === null ? null : String(h); })(),
      /* 01/12 (Phil: a card spun on "fills its bet pot" all evening): what it may still move out of its vaults today (null: unread) */
      pullLeft: (() => { const r = pullRoomLeft(e, Math.floor(maintenant() / 1000)); return r === null ? null : String(r); })(),
      /* v1.5: solo (null on a v1.4 body or before the first setSolo); inBet = what an open solo bet holds now (USDC + stock at the vault's value) */
      solo: e.solo ? { desk: e.solo.desk, perBet: String(e.solo.perBet), perDay: String(e.solo.perDay), busy: !!e.solo.busy,
        today: String(BigInt(e.solo.day || 0n) === BigInt(Math.floor(maintenant() / 86400000)) ? e.solo.today : 0n),
        vaults: e.solo.vaults.map((v) => v.address),
        inBet: String(e.solo.vaults.reduce((s, v) => s + (v.priced ? BigInt(v.valueAtTwap || 0n) : BigInt(v.usdcBalance || 0n)), 0n)),
        stocks: e.solo.vaults.filter((v) => BigInt(v.stockBalance || 0n) > 0n || BigInt(v.usdcBalance || 0n) > 0n).map((v) => v.stock) } : null,
      /* v1.6: its purse (null on a v1.5 factory or unread); address null = not made yet (the contract defaults are shown) */
      purse: e.purse ? { address: e.purse.address, balance: String(e.purse.balance), familyBudget: String(e.purse.familyBudget), budgetLeft: String(familyBudgetLeft(e.purse, e.lu)), ...(lends ? { lent: e.lent === null || e.lent === undefined ? null : String(e.lent), lendLimit: e.purse.lendLimit === null || e.purse.lendLimit === undefined ? null : String(e.purse.lendLimit) } : {}) } : null,
      /* v1.8: its life stage (egg / baby / young / adult; a hatched Spore is adult), and how far a child is from adult (15 USDC) */
      stage: e.stage || null, isChild: !!e.isChild, bornAt: e.bornAt ?? null, adultAt: String(ADULT_VALUE) })),
    tour,
    demarrer: () => { if (minuteur) return true; minuteur = setInterval(() => { tour().catch(() => {}); }, bornes.intervalleMs); if (minuteur.unref) minuteur.unref();
      /* 2026-11-30 (game736 deploy): the first round waited the whole 120 s, the page showed no Spore for ~2 min after each deploy; now a few s */
      const p = setTimeout(() => { if (minuteur) tour().catch(() => {}); }, Number(bIn && bIn.premierMs) || 5000); if (p.unref) p.unref();
      return true; },
    arreter: () => { if (minuteur) clearInterval(minuteur); minuteur = null; },
  };
}
