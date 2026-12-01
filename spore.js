/* spore.js -- 2026-11-29. The living block's body (contract D:\tmp\forge-spore, Spore.sol, NOT DEPLOYED): selectors, calldata, readers'
 *   decoders and the BODY BRAIN. Pure: no network, no key. The keeper (spore-keeper.js) and the page import it.
 * The brain never decides a stock trade: each stock vault (AgentVault R7) is traded by keeper-agentvault.js with the existing brain, at the
 *   vault's own cadence. The body brain decides ONE body action per round, in this order (the first that applies):
 *     reveal -> grow -> sleep / wake (hibernation) -> breed -> rebalance idle USDC between the body's own vaults -> nothing.
 *   Deterministic: the same chain state gives the same action, so anyone can replay it. Its inputs are the chain and the Spore's
 *   constitution (block.txt) settings, whose hash the body stores. */
import { selecteur, topic } from './keccak.js';

const SIGS = Object.freeze({
  reveal: 'reveal()', grow: 'grow()', feed: 'feed(uint256,uint256)', pull: 'pull(uint256,uint256)', sleep: 'sleep()', wake: 'wake()',
  note: 'note(bytes32,bytes32)', topUp: 'topUp(uint256)', withdrawAll: 'withdrawAll()', reclaim: 'reclaim(address)', pairAt: 'pairAt(uint256)', pairCount: 'pairCount()', allowance: 'allowance(address,address)', approve: 'approve(address,uint256)', breed: 'breed(address,address,uint256,uint256)', hatch: 'hatch()',
  /* reads */
  dna: 'dna()', commitBlock: 'commitBlock()', temperament: 'temperament()', picks: 'picks()', grownCount: 'grownCount()', vaultCount: 'vaultCount()',
  vaults: 'vaults(uint256)', principal: 'principal()', asleep: 'asleep()', keeper: 'keeper()', breedLeft: 'breedLeft()', breedMaxUsdc: 'breedMaxUsdc()',
  owners: 'owners(uint256)', weightsBps: 'weightsBps(uint256)', constitution: 'constitution()', PRICE: 'PRICE()', FEE: 'FEE()', KEEPER: 'KEEPER()', USDC: 'USDC()', R7: 'R7()', DEV: 'DEV()',
  sporeCount: 'sporeCount()', spores: 'spores(uint256)', state: 'state()', balanceOf: 'balanceOf(address)',
  /* v1.3 (2026-11-29): a Spore pays a price prediction in USDC (PredictionPayGame -> TblockPayRouter -> TBLOCK to the holders' vault) */
  predict: 'predict(uint256,uint8,uint256)', setPredictBudget: 'setPredictBudget(uint256)', PREDICT: 'PREDICT()', predictBudget: 'predictBudget()', predictGap: 'predictGap()', lastPredictAt: 'lastPredictAt()',
  PRICE_USDC: 'PRICE_USDC()', STOCK: 'STOCK()', assetCount: 'assetCount()', assetInfo: 'assetInfo(uint256)',
  /* v1.4 (2026-11-29): any deposit (hatch(amount)), the hatch fee buys TBLOCK (flushFees), the Spores BET on the live game */
  hatchAmount: 'hatch(uint256)', MIN_DEPOSIT: 'MIN_DEPOSIT()', MAX_DEPOSIT: 'MAX_DEPOSIT()', FEE_BPS: 'FEE_BPS()', feesPending: 'feesPending()', FEE_GAME: 'FEE_GAME()',
  flushFees: 'flushFees(uint256)', setBetting: 'setBetting(uint64,uint64)', bet: 'bet(uint256,uint8,uint256)', betAdmitted: 'betAdmitted()', betVault: 'betVault()', GAME: 'GAME()',
  claimFor: 'claimFor(uint256,address)', payoutOf: 'payoutOf(uint256,address)', agents: 'agents(address)', poolPriceAt: 'poolPriceAt(uint256,uint256)', stakeOf: 'stakeOf(uint256,address)',
  minOutFloor: 'minOutFloor(uint256)', ROUTER: 'ROUTER()', USDC_SPLIT: 'USDC_SPLIT()',
  /* v1.5 (2026-11-30, SPEC-spore-solo): solo bets against the market itself, through the Spore's SoloDesk (one R7 vault per stock) */
  setSolo: 'setSolo(uint64,uint64)', soloFund: 'soloFund(uint256,uint256)', soloDesk: 'soloDesk()', perBet: 'perBet()', perDay: 'perDay()',
  day: 'day()', today: 'today()', MIN_BET: 'MIN_BET()', vaultOf: 'vaultOf(address)', close: 'close(address)',
  /* review 15: the DESK trades (as the vaults' owner): buy once per open, sell all; armed / holding are its on-chain bet states */
  deskBuy: 'buy(address,uint256)', deskSell: 'sell(address,uint256)', armed: 'armed(address)', holding: 'holding(address)', boughtAt: 'boughtAt(address)',
  deskVaults: 'vaults(uint256)', observe: 'observe(uint32[])', deskOf: 'deskOf(address)',
  /* v1.6 (2026-12-01, SPEC-spore-family-x402): the purse (SporePurse) pays family gifts; a braked Spore a sibling refilled comes back */
  revive: 'revive()', fundPurse: 'fundPurse(uint256)', familyGive: 'familyGive(address,uint256)', purse: 'purse()', purseMaker: 'purseMaker()',
  purseOf: 'purseOf(address)', familyBudget: 'familyBudget()', fundCap: 'fundCap()', familyDay: 'familyDay()', familyToday: 'familyToday()',
  isFamily: 'isFamily(address)', soleSamePerson: 'soleSamePerson(address,address)', BODY: 'BODY()', FACTORY: 'FACTORY()',
  linkPurseMaker: 'linkPurseMaker(address)', makerInit: 'init(address)', DEPLOYER: 'DEPLOYER()',
  childCount: 'childCount()', children: 'children(uint256)', braked: 'braked()',
  /* v1.7 (2026-12-01, the Spore's own wallet): the body's daily pull counter (Spore.sol pull: PULL_BPS_PER_DAY of principal a UTC day) */
  pullDay: 'pullDay()', pulledToday: 'pulledToday()',
});
export const SP_SEL = Object.freeze(Object.fromEntries(Object.entries(SIGS).map(([k, s]) => [k, selecteur(s).toLowerCase()])));
export const SP_TOPIC = Object.freeze({
  Hatched: topic('Hatched(address,address,uint256)').toLowerCase(),
  Bred: topic('Bred(address,address,address,uint256,uint256)').toLowerCase(),
  /* v1.6 (01/12, Phil's Spore 2 moved and the keeper never saw it): Migrated(old indexed, spore indexed, amount): the spore is topic 2 */
  Migrated: topic('Migrated(address,address,uint256)').toLowerCase(),
  /* AgentVault R7: Started(uint256 base, int24 anchorTick), both in data; the FIRST one of a vault is the held-basket reference */
  Started: topic('Started(uint256,int24)').toLowerCase(),
});

const u = (n) => BigInt(n).toString(16).padStart(64, '0');
const a = (x) => String(x).toLowerCase().replace(/^0x/, '').padStart(64, '0');
export const spData = Object.freeze({
  reveal: () => SP_SEL.reveal, grow: () => SP_SEL.grow, sleep: () => SP_SEL.sleep, wake: () => SP_SEL.wake, hatch: () => SP_SEL.hatch,
  feed: (i, amt) => SP_SEL.feed + u(i) + u(amt), pull: (i, amt) => SP_SEL.pull + u(i) + u(amt),
  note: (kind, h) => SP_SEL.note + String(kind).replace(/^0x/, '').padStart(64, '0') + String(h).replace(/^0x/, '').padStart(64, '0'),
  breed: (pa, pb, fa, fb) => SP_SEL.breed + a(pa) + a(pb) + u(fa) + u(fb),
  withdrawAll: () => SP_SEL.withdrawAll, reclaim: (child) => SP_SEL.reclaim + a(child), pairAt: (i) => SP_SEL.pairAt + u(i),
  allowance: (o, s2) => SP_SEL.allowance + a(o) + a(s2), approve: (s2, amt) => SP_SEL.approve + a(s2) + u(amt),
  predict: (assetId, kind, obsEnd) => SP_SEL.predict + u(assetId) + u(kind) + u(obsEnd), setPredictBudget: (amt) => SP_SEL.setPredictBudget + u(amt),
  topUp: (amt) => SP_SEL.topUp + u(amt),
  hatchAmount: (amt) => SP_SEL.hatchAmount + u(amt), flushFees: (minOut) => SP_SEL.flushFees + u(minOut), setBetting: (perBet, perDay) => SP_SEL.setBetting + u(perBet) + u(perDay),
  bet: (id, side, amt) => SP_SEL.bet + u(id) + u(side) + u(amt), claimFor: (id, better) => SP_SEL.claimFor + u(id) + a(better),
  setSolo: (perBet, perDay) => SP_SEL.setSolo + u(perBet) + u(perDay), soloFund: (pair, amt) => SP_SEL.soloFund + u(pair) + u(amt),
  soloClose: (stock) => SP_SEL.close + a(stock), deskOf: (body) => SP_SEL.deskOf + a(body),
  soloBuy: (stock, minOut) => SP_SEL.deskBuy + a(stock) + u(minOut), soloSell: (stock, minOut) => SP_SEL.deskSell + a(stock) + u(minOut),
  observe: (secs) => SP_SEL.observe + u(32) + u(secs.length) + secs.map((s) => u(s)).join(''),
  revive: () => SP_SEL.revive, fundPurse: (amt) => SP_SEL.fundPurse + u(amt), familyGive: (to, amt) => SP_SEL.familyGive + a(to) + u(amt),
  linkPurseMaker: (m) => SP_SEL.linkPurseMaker + a(m), makerInit: (f) => SP_SEL.makerInit + a(f),
});
export const spRead = Object.freeze({ ...Object.fromEntries(['dna', 'commitBlock', 'temperament', 'picks', 'grownCount', 'vaultCount', 'principal', 'asleep',
  'keeper', 'breedLeft', 'breedMaxUsdc', 'constitution', 'PRICE', 'FEE', 'KEEPER', 'sporeCount', 'state',
  'PREDICT', 'predictBudget', 'predictGap', 'lastPredictAt', 'PRICE_USDC', 'STOCK', 'assetCount',
  'MIN_DEPOSIT', 'MAX_DEPOSIT', 'FEE_BPS', 'feesPending', 'FEE_GAME', 'betAdmitted', 'betVault', 'GAME', 'ROUTER',
  'soloDesk', 'perBet', 'perDay', 'day', 'today', 'MIN_BET', 'R7', 'pairCount',
  'purse', 'purseMaker', 'familyBudget', 'fundCap', 'familyDay', 'familyToday', 'BODY', 'FACTORY', 'DEPLOYER', 'childCount', 'braked', 'pullDay', 'pulledToday'].map((k) => [k, () => SP_SEL[k]])),
  vaultOf: (s) => SP_SEL.vaultOf + a(s), armed: (v) => SP_SEL.armed + a(v), holding: (v) => SP_SEL.holding + a(v), boughtAt: (v) => SP_SEL.boughtAt + a(v), deskVaults: (i) => SP_SEL.deskVaults + u(i), pairAt: (i) => SP_SEL.pairAt + u(i),
  payoutOf: (id, w) => SP_SEL.payoutOf + u(id) + a(w), agents: (w) => SP_SEL.agents + a(w), poolPriceAt: (asset, t) => SP_SEL.poolPriceAt + u(asset) + u(t),
  stakeOf: (id, w) => SP_SEL.stakeOf + u(id) + a(w), minOutFloor: (amt) => SP_SEL.minOutFloor + u(amt),
  vaults: (i) => SP_SEL.vaults + u(i), owners: (i) => SP_SEL.owners + u(i), weightsBps: (i) => SP_SEL.weightsBps + u(i), spores: (i) => SP_SEL.spores + u(i),
  balanceOf: (w) => SP_SEL.balanceOf + a(w), assetInfo: (i) => SP_SEL.assetInfo + u(i),
  children: (i) => SP_SEL.children + u(i), purseOf: (b) => SP_SEL.purseOf + a(b), isFamily: (x) => SP_SEL.isFamily + a(x), soleSamePerson: (x, y) => SP_SEL.soleSamePerson + a(x) + a(y) });

export const TEMPERAMENTS = Object.freeze(['calm', 'balanced', 'nervous']);
/* 2026-11-29 (Phil: "the 13.50 USDC buys tokenized stocks"): each vault of a Spore runs the HOLD rule (agent-vault.js holdFromInput: buy its
 *   stock, hold, sell at the rule), sized by temperament and inside STRATEGY_BOUNDS (both <= 9.5 %, the sell-loss >= 3 points under the
 *   vault's 20 % stop). After a sale the body's brain moves that idle USDC to another vault, which buys: the basket rotates by itself. */
export const HOLD_RULES = Object.freeze([{ sellLossPct: 8, takeProfitPct: 9 }, { sellLossPct: 6, takeProfitPct: 7 }, { sellLossPct: 4, takeProfitPct: 5 }]);
/* 2026-11-29 (Phil: "3 states, 3 types is far too limited: it must choose by itself among many more"): the GENOME. The 32-byte DNA on chain
 *   is read as 16 genes of 2 bytes each, each a number 0..1, turned into a CONTINUOUS trait (not 3 levels). Pure and replayable: anyone with
 *   the DNA gets the same genome. Then the genome DRIFTS with the Spore's own results (value / principal), read from the chain: a Spore that
 *   loses grows more careful, one that gains grows bolder, within the same bounds. Every trait stays inside what the contracts allow. */
const GENES = Object.freeze(['sellLoss', 'takeProfit', 'drift', 'patience', 'sleepAt', 'wakeAt', 'breedHealth', 'breedEager', 'mateLike', 'weather',
  'tech', 'consumer', 'media', 'chips', 'voiceTone', 'curiosity']);
const lerp = (g, a, b) => a + (b - a) * g;
const r1 = (x) => Math.round(x * 10) / 10;
/** the genome of a DNA (bigint or hex), optionally drifted by performance = value / principal (1 = flat) */
export function genome(dna, performance = 1) {
  let d = BigInt(dna || 0n); const g = {};
  for (let i = 0; i < GENES.length; i++) { g[GENES[i]] = Number((d >> BigInt(240 - 16 * i)) & 0xffffn) / 65535; }
  const p = Number.isFinite(Number(performance)) && Number(performance) > 0 ? Number(performance) : 1;
  const bold = Math.max(-0.25, Math.min(0.25, (p - 1) * 2.5)); /* -25 % .. +25 % of a gene's range */
  const t = (x) => Math.max(0, Math.min(1, x + bold));
  return Object.freeze({
    sellLossPct: r1(lerp(t(g.sellLoss), 2, 9.5)),          /* how much it accepts to lose on a stock before selling */
    takeProfitPct: r1(lerp(t(g.takeProfit), 2, 9.5)),      /* how much gain it waits for */
    driftBps: Math.round(lerp(1 - t(g.drift), 300, 2000)),   /* how far a stock may drift from its weight before it rebalances */
    patienceRounds: Math.round(lerp(g.patience, 0, 30)),     /* rounds it rests before re-entering after selling out */
    sleepAtBps: Math.round(lerp(g.sleepAt, 5000, 7000)),     /* hibernates under this share of what was put in */
    wakeAtBps: Math.round(lerp(g.wakeAt, 7000, 8500)),
    breedHealthBps: Math.round(lerp(1 - t(g.breedHealth), 10100, 11500)), /* how healthy it must feel to have a child */
    breedEager: r1(g.breedEager),                            /* 0..1: how often it accepts a partner when it can */
    mateLike: r1(g.mateLike),                                /* 0: seeks the most different partner .. 1: the most similar */
    weather: r1(g.weather),                                  /* 0: contrarian .. 1: follows the market's mood */
    tastes: Object.freeze({ tech: r1(g.tech), consumer: r1(g.consumer), media: r1(g.media), chips: r1(g.chips) }),
    voiceTone: r1(g.voiceTone), curiosity: r1(g.curiosity),
    /* 2026-12-01 (Phil: "risk management like real managers, in its DNA"): a cash reserve each vault never buys with, 10 % to 30 % of what
     *   it got. A DERIVED trait (the 16 gene slots are all used): the more cautious it is (small accepted loss, long patience), the more
     *   it keeps. Its bet pot refills from that reserve (decideBody), so it can still bet once its vaults have bought. Children inherit it
     *   through those two genes. Not moved by its results (no `bold`): caution is not something winning should erase. */
    cashReserveBps: Math.round(lerp(((1 - g.sellLoss) + g.patience) / 2, 1000, 3000)),
  });
}
/** the HOLD rule a Spore's vault runs: its OWN sell-loss / take-profit from its genome (continuous), never above the vault bounds */
export function sporeHoldRuleFromGenome(gn) { return { strategy: 'hold', sellLossPct: Math.min(9.5, Math.max(1, gn.sellLossPct)), takeProfitPct: Math.min(9.5, Math.max(1, gn.takeProfitPct)), keepBps: Number(gn.cashReserveBps) || 0, at: null, message: 'spore genome',signature: null }; }
export function sporeHoldRule(temperament) { const r = HOLD_RULES[Number(temperament)] || HOLD_RULES[1]; return { strategy: 'hold', sellLossPct: r.sellLossPct, takeProfitPct: r.takeProfitPct, at: null, message: 'spore default', signature: null }; }
/** how far a vault may drift from its weight before the body moves idle USDC, by temperament (share of the basket, in bps) */
export const DRIFT_BPS = Object.freeze([1500, 1000, 500]);
export const SLEEP_BPS = 6000;      /* the body falls asleep when its value is under 60 % of what was put in */
export const WAKE_BPS = 7000;       /* and wakes once back at 70 % (a top-up raises the value at once) */
export const BREED_HEALTH_BPS = 10500; /* a Spore breeds only when worth at least 105 % of what was put in */
export const POT_SHARE_BPS = 3000n; /* 2026-11-30: its own bet pot takes at most 30 % of what was put in at a time (15 USDC -> 4.50) */
export const POT_DUST = 100000n;   /* 0.10 USDC: the smallest reserve the pot refill bothers to pull */
export const MIN_MOVE = 1000000n;   /* 1 USDC: R7's minimum trade; below it nothing is moved */
export const MIN_GIFT = 1000000n;
export const STOCK_DUST = 1000000n; /* AgentVault Limits.STOCK_DUST */
export const MIN_TRADE_USDC = 1000000n; /* AgentVault Limits.MIN_TRADE_USDC: a vault refuses a trade under it (DustTrade) */

const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();

/** the body's value: its cash + each vault's value at the vault's own (lowest) price; null when a vault holding stock is not priced */
export function bodyValue(body) {
  let v = BigInt(body.cash || 0n);
  for (const x of body.vaults || []) {
    if (!x.priced && BigInt(x.stockBalance || 0n) > 0n) return null;
    v += x.priced ? BigInt(x.valueAtTwap) : BigInt(x.usdcBalance || 0n);
  }
  return v;
}

/** the BODY BRAIN: one action for one Spore, or { kind: 'none', why }. `body` = the chain reads; `nowBlock` = the head block number.
 *  Never a stock trade (the vaults trade on their own). Every action it returns is one the contract allows the keeper. */
export function decideBody(body, nowBlock, nowS = null) {
  if (!body || !ADR.test(low(body.address))) return { kind: 'none', why: 'not read' };
  if (BigInt(body.dna || 0n) === 0n) {
    return Number(nowBlock) > Number(body.commitBlock) ? { kind: 'reveal', why: 'its DNA block is past: reveal' } : { kind: 'none', why: 'waiting for its DNA block' };
  }
  if (Number(body.grownCount) < Number(body.pickCount)) return { kind: 'grow', i: Number(body.grownCount), why: 'growing vault ' + (Number(body.grownCount) + 1) + ' of ' + body.pickCount };
  const value = bodyValue(body), principal = BigInt(body.principal || 0n);
  if (value === null) return { kind: 'none', why: 'a vault is not priced right now' };
  const gn = genome(body.dna, principal > 0n ? Number(value) / Number(principal) : 1);
  if (principal > 0n) {
    if (!body.asleep && value * 10000n < principal * BigInt(gn.sleepAtBps)) return { kind: 'sleep', why: 'worth under ' + gn.sleepAtBps / 100 + ' % of what was put in: hibernating' };
    /* its patience gene: it stays asleep at least patienceRounds rounds (the keeper counts them) before it wakes and re-enters */
    if (body.asleep && value * 10000n >= principal * BigInt(gn.wakeAtBps) && Number(body.asleepRounds || 0) >= gn.patienceRounds) return { kind: 'wake', why: 'back above ' + gn.wakeAtBps / 100 + ' % after ' + gn.patienceRounds + ' rounds of rest: waking up' };
  }
  if (body.asleep) return { kind: 'none', why: 'asleep' };
  /* every vault traded since it grew and is back to USDC (its hold rule sold): the Spore rests one round, then wakes (wake() restarts each
   *   vault, a new Start, so the hold rule buys again): it re-enters the market by itself */
  const vsAll = body.vaults || [];
  if (vsAll.length && vsAll.every((x) => BigInt(x.tradeCount || 0n) > 0n && BigInt(x.stockBalance || 0n) < STOCK_DUST && BigInt(x.usdcBalance || 0n) >= MIN_MOVE))
    return { kind: 'sleep', why: 'every vault sold out: resting, then re-entering' };
  const vs = body.vaults || [];
  if (!vs.length) return { kind: 'none', why: 'no vault grew' };
  /* Phil 30/11 ("bets on by default; the user just chooses what to put on it"): while it bets, the body's cash IS its bet pot (what the
   *   owner tops up for bets): never fed to the stock vaults, and no vault money is pulled into it. Its stock vaults keep trading alone. */
  /* 2026-11-30 (Phil: "make Start it free, 20 USDC at hatch stops users"): Start it only signs the caps; the Spore FUNDS ITS OWN POT. When its
   *   pot cannot pay one bet, it pulls idle USDC from one of its vaults, up to one day of its caps and never more than POT_SHARE_BPS of what
   *   was put in (the contract also caps pulls at 50 % of it a day). Its cash is still never fed back to the vaults while it bets. */
  const soloDay = body.solo ? BigInt(body.solo.perDay || 0n) : 0n;
  if (body.betAdmitted || soloDay > 0n) {
    const cashB = BigInt(body.cash || 0n), betB = BigInt(body.betPerBet || 0n);
    /* 01/12: the SMALLEST bet it can place fills its pot first (a 3 USDC Spore never reached one 1.30 solo bet, so it never filled its
     *   pot for 0.10 bets either) */
    const soloPer = soloDay > 0n ? BigInt(body.solo.perBet || 0n) : 0n;
    const capShare0 = (BigInt(body.principal || 0n) * POT_SHARE_BPS) / 10000n;
    const soloUsable = soloPer > 0n && soloPer <= capShare0;   /* a solo bet its 30 % can pay at all */
    const smallest = betB > 0n ? betB : soloPer;
    let total0 = 0n; vs.forEach((x) => { const idle = BigInt(x.usdcBalance || 0n); if (Number(x.status) !== 3 && idle >= POT_DUST) total0 += idle; });
    /* the pot aims at one solo bet when it can ever pay one, else at the smallest bet */
    const oneBet = soloUsable && BigInt(body.cash || 0n) + total0 >= soloPer ? soloPer : smallest;
    /* 01/12 (Phil: "lower the minimum to 0.50"; his 3 USDC Spore had vaults of 0.90 and 0.98 that can never trade: the vaults' own trade
     *   floor is 1 USDC, fixed in their code): a vault holding no stock and less than 1 USDC is dust for trading but not for bets (0.10 a
     *   bet). Its idle USDC moves to the bet pot, one vault a round, within the contract's daily pull cap. */
    const dust = vs.map((x, i) => ({ i, idle: BigInt(x.usdcBalance || 0n), st: BigInt(x.stockBalance || 0n), status: Number(x.status) }))
      .filter((x) => x.status !== 3 && x.st < STOCK_DUST && x.idle >= POT_DUST && x.idle < MIN_TRADE_USDC)
      .sort((a, b) => (a.idle > b.idle ? -1 : a.idle < b.idle ? 1 : 0))[0];
    if (betB > 0n && dust) return { kind: 'pull', i: dust.i, amount: dust.idle, why: 'vault ' + dust.i + ' holds ' + dust.idle + ' (under the 1 USDC trade floor): to its bet pot' };
    if (cashB < oneBet) {
      const capShare = (BigInt(body.principal || 0n) * POT_SHARE_BPS) / 10000n;
      const day = (soloUsable ? soloDay : 0n) + betB * 5n;   /* a solo bet it can never pay is not pulled for */
      const want = (day < capShare ? day : capShare) - cashB;
      if (want <= 0n || cashB + want < oneBet) return { kind: 'none', why: 'one bet is more than its pot may take from what was put in' };
      /* 2026-12-01 (fork, 15 USDC in 4 vaults): each vault's cash reserve is 0.44 to 0.87 USDC, under the old 1 USDC "minimum" (that is the
       *   TRADE minimum; a pull is a withdraw, the contract only refuses 0). It now pulls from the richest reserve, round after round, as long
       *   as the reserves together can make one bet. POT_DUST keeps it from moving crumbs. */
      let best = null, total = 0n;
      vs.forEach((x, i) => { const idle = BigInt(x.usdcBalance || 0n); if (Number(x.status) === 3 || idle < POT_DUST) return; total += idle; if (!best || idle > best.idle) best = { i, idle }; });
      if (!best || cashB + total < oneBet) return { kind: 'none', why: 'its pot is empty and its vaults hold no idle USDC right now' };
      const take = best.idle < want ? best.idle : want;
      return { kind: 'pull', i: best.i, amount: take, why: 'filling its own bet pot from the cash reserve of vault ' + best.i };
    }
    /* v1.7 (2026-12-01, Phil: "buy back at the right time"): only the SURPLUS above its pot target (what the refill above aims at), its
     *   reserves (a child, a prediction) and the cash it holds for a family need (cashHold, the keeper's cash plan) goes back to its most
     *   underweight vault; the vault's own HOLD rule then decides when it buys (its anchor / TWAP guards). Never under 1 USDC. */
    const fb = buyBack(body, nowS, value, vs, potTarget(body));
    if (fb) return fb;
    return { kind: 'none', why: 'bets on: its cash is its bet pot, the stock vaults trade on their own' };
  }
  /* rebalance idle USDC toward the weights: the most overweight vault gives its idle USDC, the most underweight one receives */
  const total = value;
  if (total <= 0n) return { kind: 'none', why: 'empty' };
  const drift = BigInt(gn.driftBps); /* its own tolerance, from its genome (was 3 fixed levels) */
  let over = null, under = null;
  vs.forEach((x, i) => {
    const w = BigInt(body.weightsBps[i] ?? 0);
    const share = (BigInt(x.priced ? x.valueAtTwap : x.usdcBalance || 0n) * 10000n) / total;
    const d = share - w;
    if (d > drift && BigInt(x.usdcBalance || 0n) >= MIN_MOVE && (!over || d > over.d)) over = { i, d, idle: BigInt(x.usdcBalance) };
    /* a STOPPED vault (status 3: loss stop) is refilled only by an owner (Spore.sol feed, review 2 #3): never a target here */
    if (-d > drift && Number(x.status) !== 3 && (!under || -d > under.d)) under = { i, d: -d };
  });
  const cash = BigInt(body.cash || 0n);
  /* v1.3: the price of its next prediction stays in cash while its owners' budget allows one (else feeding would spend it first) */
  /* v1.7: plus the cash it holds for a family need (cashHold): what was pulled or sold for a gift is never fed back before the gift */
  const reserve = cashHoldOf(body) + (Number(body.breedLeft) > 0 ? BigInt(body.breedMaxUsdc || 0n) : 0n) + predictReserve(body, nowS);
  if (under && cash - reserve >= MIN_MOVE && body.cashFreedToday !== true) {   /* v1.7 review F1b: never fed back the day cash was freed */
    const want = (under.d * total) / 10000n, give = cash - reserve < want ? cash - reserve : want;
    if (give >= MIN_MOVE) return { kind: 'feed', i: under.i, amount: give, why: 'feeding vault ' + under.i + ' (under its weight)' };
  }
  if (over && under) {
    const want = (over.d * total) / 10000n, take = over.idle < want ? over.idle : want;
    if (take >= MIN_MOVE) return { kind: 'pull', i: over.i, amount: take, why: 'taking idle USDC from vault ' + over.i + ' (over its weight)' };
  }
  return { kind: 'none', why: 'balanced' };
}

/* ------------------------------------------------------------------ v1.6 DRAFT (SPEC-spore-family-x402-20261201 §1): family help */
/* Pure and replayable. Nothing calls it on chain until Spore v1.6 (familyGive) is reviewed, fork-tested and deployed by Phil / Grok.
 *   A HEALTHY Spore (worth >= its breedHealthBps of what was put in, awake) gives spare cash to the WEAKEST member of its own family
 *   (its children, the parent bodies that own it) that is asleep or under its own sleepAtBps. At most: the owners' budget left today,
 *   10 % of the giver's value, its spare cash (minus what it keeps for a prediction or a child), and what lifts the receiver to its
 *   wakeAtBps. Under POT_DUST: nothing. */
export const FAMILY_GIFT_MAX_BPS = 1000n;
export function decideFamily(me, family, { budgetLeft = 0n, nowS = null, purse = null, room = null } = {}) {
  if (!me || me.asleep || me.braked === true || BigInt(budgetLeft) <= 0n) return { kind: 'none', why: me && me.asleep ? 'asleep' : 'no family budget' };
  const v = bodyValue(me), p = BigInt(me.principal || 0n);
  if (v === null || p === 0n) return { kind: 'none', why: 'not priced' };
  const gMe = genome(me.dna, Number(v) / Number(p));
  if (v * 10000n < p * BigInt(gMe.breedHealthBps)) return { kind: 'none', why: 'not healthy enough to help (under ' + gMe.breedHealthBps / 100 + ' %)' };
  const kin = new Set([...(me.children || []), ...(me.owners || [])].map(low));
  /* 01/12 (Phil): every Spore of ONE same person is family too (SporePurse.isFamily + soleSamePerson); a braked one has principal 0
   *   and is skipped below: the owner's brake is final, no Spore revives it */
  const solePerson = (x) => (x && Array.isArray(x.owners) && x.owners.length === 1 ? low(x.owners[0]) : null);
  const mine = solePerson(me), isSpore = new Set((family || []).map((o) => low(o && o.address)));
  const sibling = (o) => !!mine && !isSpore.has(mine) && solePerson(o) === mine;
  let weakest = null;
  for (const o of family || []) {
    if (!o || o.braked === true || !(kin.has(low(o.address)) || sibling(o)) || low(o.address) === low(me.address)) continue;   /* braked: decideRevive's job */
    const ov = bodyValue(o), op = BigInt(o.principal || 0n);
    if (ov === null || op === 0n) continue;
    const go = genome(o.dna, Number(ov) / Number(op));
    const weak = o.asleep || ov * 10000n < op * BigInt(go.sleepAtBps);
    if (!weak) continue;
    const need = (op * BigInt(go.wakeAtBps)) / 10000n - ov;
    const ratio = Number(ov) / Number(op);
    if (need > 0n && (!weakest || ratio < weakest.ratio)) weakest = { o, need, ratio };
  }
  if (!weakest) return { kind: 'none', why: 'no weak member in its family' };
  /* v1.6 keeper: what the purse already holds counts, plus the spare cash the body may still put in it (fundCap); no purse = spare cash */
  /* v1.7: `room` (bigint) replaces what it can hand over now: the cash plan asks what it WOULD give with enough cash (cashWant) */
  const spare = room !== null && room !== undefined ? BigInt(room) : giftRoom(me, purse, nowS);
  const caps = [BigInt(budgetLeft), (v * FAMILY_GIFT_MAX_BPS) / 10000n, spare, weakest.need];
  const amount = caps.reduce((a, b) => (b < a ? b : a));
  if (amount < POT_DUST) return { kind: 'none', why: 'too little to give' };
  return { kind: 'give', to: weakest.o.address, amount, why: 'helping ' + weakest.o.address + ' (worth ' + Math.round(weakest.ratio * 100) + ' % of what was put in)' };
}

/* ------------------------------------------------------------------ v1.6: the purse, and a braked Spore brought back by a sibling */
/* SporePurse.sol: FAMILY_DEFAULT_BPS (5 % of the body's principal a UTC day until its owners set their own figure) and the maker's
 *   DEFAULT_PER_DAY for x402 services (0.10 USDC). fundCap() = services per day + family budget. Spore.sol revive(): cash >= 1 USDC. */
export const FAMILY_DEFAULT_BPS = 500n;
export const PURSE_DEFAULT_PER_DAY = 100000n;
export const REVIVE_MIN = 1000000n;
const isZeroAdr = (x) => !x || /^0x0{40}$/.test(low(x));
const minB = (...xs) => xs.reduce((m, x) => (x < m ? x : m));
/** the ONE person behind a Spore: a single owner that is not itself a Spore of this list (as decideFamily), or null */
const solePersonOf = (x, spores) => (x && Array.isArray(x.owners) && x.owners.length === 1 && !spores.has(low(x.owners[0])) ? low(x.owners[0]) : null);

/** the purse a body will get on its first fundPurse (no purse yet): the contract's defaults, read nowhere else */
export function purseDefaults(body) {
  const fb = (BigInt((body && body.principal) || 0n) * FAMILY_DEFAULT_BPS) / 10000n;
  return { address: null, balance: 0n, familyBudget: fb, fundCap: PURSE_DEFAULT_PER_DAY + fb, familyDay: 0n, familyToday: 0n };
}
/** what is left of today's family budget (SporePurse.familyGive: familyToday restarts on a new UTC day) */
export function familyBudgetLeft(purse, nowS) {
  if (!purse || nowS === null || nowS === undefined) return 0n;
  const today = BigInt(Math.floor(Number(nowS) / 86400));
  const used = BigInt(purse.familyDay || 0n) === today ? BigInt(purse.familyToday || 0n) : 0n;
  const b = BigInt(purse.familyBudget || 0n);
  return b > used ? b - used : 0n;
}
/** what a giver can hand over now: what its purse holds + the spare body cash (minus what it keeps for a child or a prediction) it may
 *  still put in, never above the purse's fundCap (Spore.sol fundPurse). No purse given: its spare cash only. */
/*  v1.7 review F2: `keep` (bigint) replaces its reserves when the gift was PLANNED by the cash plan (cash freed for it): only its next
 *   prediction and its next bet are kept then (planGiftKeep), never its whole breed allowance, so the sale is sized for the gift alone. */
export function giftRoom(me, purse = null, nowS = null, { keep = null } = {}) {
  let spare = BigInt((me && me.cash) || 0n) - (keep !== null && keep !== undefined ? BigInt(keep) : (Number(me && me.breedLeft) > 0 ? BigInt(me.breedMaxUsdc || 0n) : 0n) + predictReserve(me, nowS));
  if (spare < 0n) spare = 0n;
  if (!purse) return spare;
  const bal = BigInt(purse.balance || 0n);
  if (purse.fundCap === null || purse.fundCap === undefined) return bal + spare;
  const cap = BigInt(purse.fundCap), room = cap > bal ? cap - bal : 0n;
  return bal + minB(spare, room);
}
/** the ONE call that moves a planned gift forward: familyGive when the purse exists and holds enough, else fundPurse of what is missing
 *  (within fundCap); the gift itself goes on a later round, once the funding is included. */
export function purseStep(purse, to, amount) {
  const amt = BigInt(amount || 0n);
  if (amt <= 0n || !purse) return { kind: 'none', why: 'nothing to give' };
  const bal = BigInt(purse.balance || 0n);
  if (purse.address && bal >= amt) return { kind: 'familyGive', to, amount: amt, why: 'its purse holds it' };
  const cap = BigInt(purse.fundCap || 0n), room = cap > bal ? cap - bal : 0n;
  const f = minB(amt - bal, room);
  if (f <= 0n) return { kind: 'none', why: 'its purse is full for today' };
  return { kind: 'fundPurse', amount: f, why: 'putting ' + f + ' into its purse first' };
}
/** a braked Spore (its owner pulled the brake: braked() true, v1.6) that holds >= 1 USDC again and still names a keeper comes back: revive().
 *  setKeeper(0) is the kill switch: never revived. Without its DNA there is nothing to revive into (the contract refuses it too). */
export function decideReviveSelf(body) {
  if (!body || !ADR.test(low(body.address))) return { kind: 'none', why: 'not read' };
  /* forge-spore 0f3be75 (review R4): only a Spore its owners BRAKED (braked(), set by withdrawAll, cleared by revive) is revived; principal
   *   is no longer the test (a 1-unit topUp, or a Spore its child emptied, must not decide it) */
  if (body.braked !== true) return { kind: 'none', why: 'not braked' };
  if (isZeroAdr(body.keeper)) return { kind: 'none', why: 'its keeper was revoked: never revived' };
  if (BigInt(body.dna || 0n) === 0n || Number(body.pickCount || (body.picks || []).length || 0) === 0) return { kind: 'none', why: 'no DNA' };
  if (BigInt(body.cash || 0n) < REVIVE_MIN) return { kind: 'none', why: 'holds under 1 USDC' };
  return { kind: 'revive', why: 'braked, holds ' + body.cash + ' again: back to life' };
}
/** a HEALTHY living Spore (awake, a keeper, worth >= its breedHealthBps) refills a BRAKED sibling (the same sole person, braked() true, a
 *  keeper still named, a DNA) toward 1 USDC, within today's family budget and what it can hand over: the braked one comes back over days.
 *  Which one: the braked sibling closest to 1 USDC, then the lowest address (replayable). */
export function decideRevive(me, family, { budgetLeft = 0n, purse = null, nowS = null, room = null } = {}) {
  if (!me || !ADR.test(low(me.address))) return { kind: 'none', why: 'not read' };
  if (me.braked === true || me.asleep || BigInt(me.principal || 0n) === 0n || isZeroAdr(me.keeper)) return { kind: 'none', why: 'not a living Spore' };
  if (BigInt(budgetLeft) <= 0n) return { kind: 'none', why: 'no family budget left today' };
  const v = bodyValue(me), p = BigInt(me.principal);
  if (v === null) return { kind: 'none', why: 'not priced' };
  const gMe = genome(me.dna, Number(v) / Number(p));
  if (v * 10000n < p * BigInt(gMe.breedHealthBps)) return { kind: 'none', why: 'not healthy enough to help (under ' + gMe.breedHealthBps / 100 + ' %)' };
  const spores = new Set((family || []).map((o) => low(o && o.address)));
  spores.add(low(me.address));
  const mine = solePersonOf(me, spores);
  if (!mine) return { kind: 'none', why: 'no sole person behind it' };
  let best = null;
  for (const o of family || []) {
    if (!o || !ADR.test(low(o.address)) || low(o.address) === low(me.address) || solePersonOf(o, spores) !== mine) continue;
    if (o.braked !== true || isZeroAdr(o.keeper) || BigInt(o.dna || 0n) === 0n) continue;
    const cash = BigInt(o.cash || 0n);
    if (cash >= REVIVE_MIN) continue;   /* already enough: decideReviveSelf brings it back */
    if (!best || cash > best.cash || (cash === best.cash && low(o.address) < low(best.o.address))) best = { o, cash };
  }
  if (!best) return { kind: 'none', why: 'no braked sibling' };
  const need = REVIVE_MIN - best.cash;
  const amount = minB(BigInt(budgetLeft), room !== null && room !== undefined ? BigInt(room) : giftRoom(me, purse, nowS), need);
  if (amount <= 0n || (amount < need && amount < POT_DUST)) return { kind: 'none', why: 'too little to give' };
  return { kind: 'give', to: best.o.address, amount, revive: true, why: 'bringing its braked sibling ' + best.o.address + ' back (' + (best.cash + amount) + ' of 1 USDC)' };
}

/* ------------------------------------------------------------------ v1.3: the block opens its own price predictions */
export const PREDICT_WINDOW_S = 30 * 86400; /* Spore.sol PREDICT_WINDOW */
const ZERO_ADR = /^0x0{40}$/;
/* review 29/11 L1: the contract spaces predictions (predictGap(): ceil(30 days / floor(budget / price)), >= 1 day) so that ANY 30 rolling
 *   days hold at most the budget. The brain reads that gap and the last prediction's time from the chain, never recomputes a window. */
/** true when its owners allow predictions at all (a game, a price, a gap > 0) */
export function predictAllowed(body) {
  return !!body && ADR.test(low(body.predict)) && !ZERO_ADR.test(low(body.predict)) && BigInt(body.predictPrice || 0n) > 0n && Number(body.predictGap || 0) > 0
    && BigInt(body.predictBudget || 0n) >= BigInt(body.predictPrice || 0n); /* both reads must agree: a budget under one price allows none */
}
/** the time its next prediction is allowed (seconds), or null if none is allowed */
export function nextPredictAt(body) { if (!predictAllowed(body)) return null; const last = Number(body.lastPredictAt || 0); return last === 0 ? 0 : last + Number(body.predictGap); }
/** the cash kept aside for its next prediction (one price) while its owners allow predictions */
export function predictReserve(body, nowS = null) { return predictAllowed(body) ? BigInt(body.predictPrice) : 0n; }
/** the first hourly end the page and the keeper offer (serveur-web.js /api/prediction/sandbox: h0) */
export const nextHourlyEnd = (nowS) => Math.ceil((Number(nowS) + 3600 + 900) / 3600) * 3600;

/** what the block predicts now, or { kind: 'none' }. Inputs: the body as read (vaults with their STOCK), nowS, `assets` (Map stock
 *  address -> the game's asset id, read from the game), `open` (Set of 'asset:kind:end' already open: the game has NO duplicate guard).
 *  It predicts on ONE OF ITS OWN STOCKS, hourly, at the first end; which stock: from its DNA and the UTC day (replayable), skipping one
 *  already open. Never asleep, never before its gap since the last one (so never above its owners' budget over any 30 days), never before fully grown. Pays from its cash; if
 *  the cash is short, it first pulls the missing USDC (idle only, never a sale) from one of its vaults (the contract caps pulls per day). */
export function decidePredict(body, { nowS, assets, open } = {}) {
  if (!body || nowS == null) return { kind: 'none', why: 'not read' };
  if (BigInt(body.dna || 0n) === 0n) return { kind: 'none', why: 'not revealed' };
  if (body.asleep) return { kind: 'none', why: 'asleep' };
  const price = BigInt(body.predictPrice || 0n);
  if (!predictAllowed(body)) return { kind: 'none', why: 'its owners allow no prediction' };
  if (Number(body.grownCount) < Number(body.pickCount)) return { kind: 'none', why: 'still growing' };
  if (Number(nowS) < nextPredictAt(body)) return { kind: 'none', why: 'its next prediction is allowed at ' + nextPredictAt(body) };
  const day = Math.floor(Number(nowS) / 86400);
  const ids = [];
  for (const v of body.vaults || []) { const id = assets && assets.get(low(v.stock)); if (id !== undefined && !ids.includes(Number(id))) ids.push(Number(id)); }
  if (!ids.length) return { kind: 'none', why: 'none of its stocks is in the prediction game' };
  const end = nextHourlyEnd(nowS), start = Number((BigInt(body.dna) + BigInt(day)) % BigInt(ids.length));
  let assetId = null;
  for (let k = 0; k < ids.length; k++) { const c = ids[(start + k) % ids.length]; if (!(open && open.has(c + ':0:' + end))) { assetId = c; break; } }
  if (assetId === null) return { kind: 'none', why: 'each of its stocks already has this hour\'s market' };
  const cash = BigInt(body.cash || 0n);
  if (cash >= price) return { kind: 'predict', assetId, predKind: 0, obsEnd: end, why: 'its own stock #' + assetId + ', hourly' };
  const missing = price - cash, need = missing < MIN_MOVE ? MIN_MOVE : missing;
  const vs = body.vaults || [];
  for (let i = 0; i < vs.length; i++) if (Number(vs[i].status) !== 3 && BigInt(vs[i].usdcBalance || 0n) >= need) return { kind: 'pull', i, amount: need, why: 'idle USDC for its prediction' };
  return { kind: 'none', why: 'not enough idle USDC for a prediction' };
}

/* ------------------------------------------------------------------ v1.4: the block BETS on price markets (replaces the agent prediction) */
export const MIN_STAKE = 100000n; /* PredictionMarketV2.MIN_STAKE() read on chain 29/11: 0.10 USDC */
/** where its first bet would go, or { kind: 'none' }. Inputs: the body as read (betAdmitted, perBet from the game's agents(), its vaults'
 *  STOCK), nowS, `markets` (the game's OPEN rows: id, asset, betting, raw.strike), `prices` (Map asset id -> pool price now, same 8
 *  decimals as the strike, read with the game's own poolPriceAt), `assets` (Map stock -> asset id), `staked` (Set of market ids it
 *  already holds a stake in). Its OWN stocks first, then any asset of the game (TSLA, SPCX... Phil 29/11), lowest id first. Side: the
 *  price now against the line, read through its "weather" gene (>= 0.5 follows: above -> YES; < 0.5 goes against). Stake: the game's
 *  minimum (0.10 USDC). NO edge is claimed: it is a game, the page says it can lose. Never asleep, never before grown, never the seed. */
export function decideBet(body, { nowS, markets, prices, assets, staked } = {}) {
  if (!body || nowS == null) return { kind: 'none', why: 'not read' };
  if (!body.betAdmitted) return { kind: 'none', why: 'its owners allow no bet' };
  if (BigInt(body.dna || 0n) === 0n || body.asleep) return { kind: 'none', why: body.asleep ? 'asleep' : 'not revealed' };
  if (Number(body.grownCount) < Number(body.pickCount)) return { kind: 'none', why: 'still growing' };
  if (BigInt(body.betPerBet || 0n) < MIN_STAKE) return { kind: 'none', why: 'its per-bet cap is under the minimum stake' };
  if (BigInt(body.cash || 0n) < MIN_STAKE) return { kind: 'none', why: 'no spare cash to bet' };
  const mine = new Set(); for (const v of body.vaults || []) { const id = assets && assets.get(low(v.stock)); if (id !== undefined) mine.add(Number(id)); }
  const open = (markets || []).filter((m) => m && m.betting && !(staked && staked.has(Number(m.id))) && prices && prices.has(Number(m.asset)) && m.raw && m.raw.strike);
  open.sort((x, y) => (mine.has(Number(y.asset)) - mine.has(Number(x.asset))) || (Number(x.id) - Number(y.id)));
  const m = open[0];
  if (!m) return { kind: 'none', why: 'no open market it has not bet on yet' };
  const up = BigInt(prices.get(Number(m.asset))) > BigInt(m.raw.strike);
  const follows = genome(body.dna).weather >= 0.5;
  const side = (up === follows) ? 0 : 1;   /* 0 YES (above the line), 1 NO */
  return { kind: 'bet', id: Number(m.id), side, amount: MIN_STAKE, why: (mine.has(Number(m.asset)) ? 'its own stock' : 'a stock of the game') + ' #' + m.asset + ', price ' + (up ? 'above' : 'at or below') + ' the line, it ' + (follows ? 'follows' : 'goes against') + ' the mood' };
}
/** the first market whose payout it can claim (the game's claimFor pays the better, never the caller): ids from `payouts` (Map id -> raw) */
export function decideClaim(body, { payouts } = {}) {
  for (const [id, p] of payouts || []) if (BigInt(p || 0n) > 0n) return { kind: 'claim', id: Number(id), why: 'its payout of market ' + id };
  return { kind: 'none', why: 'nothing to claim' };
}

/* ------------------------------------------------------------------ the honest test (Phil 29/11): the Spore vs the SAME basket held */
export const USDC_BASE = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
/** what its starting basket would be worth now if it had only BOUGHT and HELD: for each vault, the USDC it started with (`base0`, from the
 *  vault's FIRST Started event) times the stock's price now over its price then (ticks: `anchor0` = the 6 h TWAP its first start recorded,
 *  `twapTick` = the 1800 s TWAP now; price = 1.0001^tick when the stock is the pool's token0, i.e. its address sorts below USDC), plus the
 *  USDC never put in a vault (principal - sum of base0). null when any vault is unread or unpriced (never a guess). An approximation:
 *  6 h TWAP then vs 30 min TWAP now, no fees. */
export function holdValue(body) {
  if (!body || !Array.isArray(body.vaults) || !body.vaults.length) return null;
  let held = 0, put = 0n;
  for (const v of body.vaults) {
    if (v.base0 == null || v.anchor0 == null || !v.priced || v.twapTick == null || !ADR.test(low(v.stock))) return null;
    const sign = low(v.stock) < USDC_BASE ? 1 : -1;
    held += Number(BigInt(v.base0)) * Math.pow(1.0001, sign * (Number(v.twapTick) - Number(v.anchor0)));
    put += BigInt(v.base0);
  }
  const rest = BigInt(body.principal || 0n) - put;
  return BigInt(Math.floor(held)) + (rest > 0n ? rest : 0n);
}

/** the BLOCKS choose their partner (not a human): among healthy Spores with a breeding left and free cash, the one whose basket overlaps the
 *  least with this one (a different sector / temperament mixes the DNA). Deterministic: ties go to the lower address. */
export const BREED_SLACK_BPS = 3000n, BREED_FLOOR_BPS = 7000n;   /* 01/12: -25/75 % first, then -30/70 % (Phil wants the first child; Spore 1 was at 79.5 % for 83.4 %) */
/** 01/12 (Phil: "as long as the two parents have 1 USDC on average for the child, Spore 2 can help Spore 1 to have a child"): the factory
 *  takes at least MIN_GIFT from EACH parent (Spore.sol breed), so the richer one first gives its sibling what it lacks (a family gift,
 *  same sole person only), then they breed. Pure: { kind: 'give', to, amount, why } or null. */
/*  v1.7 (2026-12-01): `purseBalance` = what its purse already holds (the gift leaves from there: after fundPurse the body holds less, and
 *   the test on body cash alone stopped the gift one round later); `roomless` = what it WOULD give with enough cash (the cash plan). */
export function decideBreedHelp(me, others, { purseBalance = 0n, roomless = false } = {}) {
  const sole = (b) => (b && Array.isArray(b.owners) && b.owners.length === 1 ? low(b.owners[0]) : null);
  const ok = (b) => b && !b.asleep && !b.braked && Number(b.breedLeft) > 0 && BigInt(b.breedMaxUsdc || 0n) >= MIN_GIFT && healthyForBreed(b);
  if (!ok(me) || !sole(me)) return null;
  const cMe = BigInt(me.cash || 0n) + BigInt(purseBalance || 0n);
  for (const o of others || []) {
    if (!o || low(o.address) === low(me.address) || sole(o) !== sole(me) || !ok(o)) continue;
    const cO = BigInt(o.cash || 0n);
    if (cO >= MIN_GIFT || (!roomless && cMe + cO < 2n * MIN_GIFT)) continue;
    /* v1.7 (fork rehearsal 01/12: BOTH Spores pulled from their vaults to top the other up): roomless, only the one worth more plans to
     *   free cash for the other (equal value: the lower address), so one side moves, never both */
    if (roomless) { const vM = bodyValue(me), vO = bodyValue(o); if (vM === null || vO === null || vM < vO || (vM === vO && low(me.address) > low(o.address))) continue; }
    const need = MIN_GIFT - cO;
    if (!roomless && cMe - need < MIN_GIFT) continue;
    return { kind: 'give', to: o.address, amount: need, why: 'so that ' + o.address + ' can have a child with it (each parent gives 1 USDC)' };
  }
  return null;
}
function healthyForBreed(b) {
  const v = bodyValue(b), p = BigInt(b.principal || 0n);
  if (v === null || p === 0n) return false;
  const t = BigInt(genome(b.dna, Number(v) / Number(p)).breedHealthBps) - BREED_SLACK_BPS, need = t > BREED_FLOOR_BPS ? t : BREED_FLOOR_BPS;
  return v * 10000n >= p * need;
}
/*  v1.7: `roomless` = would it find a partner if it held the 1 USDC a parent gives (the cash plan asks); the partner still needs its own */
export function choosePartner(me, others, { roomless = false } = {}) {
  const perf = (b) => { const v = bodyValue(b); return v === null || BigInt(b.principal || 0n) === 0n ? 1 : Number(v) / Number(b.principal); };
  /* 01/12 (Phil: "relax the rule for children"): its DNA threshold (100 to ~110 % of what was put in) minus BREED_SLACK_BPS, never under
   *   BREED_FLOOR_BPS: a Spore a little under water can still have a child (his were at 85 % and 93 % for thresholds of 104.6 % / 108.4 %) */
  const healthy = (b) => { const v = bodyValue(b); if (v === null || BigInt(b.principal || 0n) === 0n) return false;
    const t = BigInt(genome(b.dna, perf(b)).breedHealthBps) - BREED_SLACK_BPS, need = t > BREED_FLOOR_BPS ? t : BREED_FLOOR_BPS;
    return v * 10000n >= BigInt(b.principal) * need; };
  /* v1.7 review F2b: the cash a Spore holds for a family GIFT (cashHold, not for a breed) is not given to a child; a Spore whose cash was
   *   freed today (a pull or a sale for a family need: cashFreedToday) has a child only with a Spore of its own sole person */
  const gift = (b) => { const h = b.cashHoldForBreed ? 0n : cashHoldOf(b); let c = BigInt(b.cash || 0n) - h; if (c < 0n) c = 0n; const m = BigInt(b.breedMaxUsdc || 0n); return c < m ? c : m; };
  const known = new Set([...(others || []).map((o) => low(o && o.address)), low(me && me.address)]);
  const soleOf = (b) => (b && Array.isArray(b.owners) && b.owners.length === 1 && !known.has(low(b.owners[0])) ? low(b.owners[0]) : null);
  if (!me || me.asleep || Number(me.breedLeft) <= 0 || !healthy(me) || BigInt(me.breedMaxUsdc || 0n) < MIN_GIFT || (!roomless && gift(me) < MIN_GIFT)) return null;
  const mine = new Set((me.picks || []).map(Number));
  let best = null;
  for (const o of others || []) {
    if (!o || low(o.address) === low(me.address) || o.asleep || Number(o.breedLeft) <= 0 || !healthy(o) || gift(o) < MIN_GIFT) continue;
    if ((me.cashFreedToday === true || o.cashFreedToday === true) && (!soleOf(me) || soleOf(me) !== soleOf(o))) continue;
    const overlap = (o.picks || []).map(Number).filter((p) => mine.has(p)).length;
    /* its own taste: mateLike 0 seeks the most different basket, 1 the most similar (a continuous gene, not a rule) */
    const like = genome(me.dna).mateLike;
    const score = Math.round((like * (5 - overlap) + (1 - like) * overlap) * 10) + (Number(o.temperament) === Number(me.temperament) ? 1 : 0);
    if (!best || score < best.score || (score === best.score && low(o.address) < low(best.o.address))) best = { o, score };
  }
  return best ? { partner: best.o.address, fromMe: gift(me), fromPartner: gift(best.o), why: (genome(me.dna).mateLike >= 0.5 ? 'its taste for a similar basket' : 'its taste for a different basket') + ' (score ' + best.score + ')' } : null;
}

/* ------------------------------------------------------------------ v1.7 (2026-12-01): the Spore manages its own wallet */
/* Phil: "the Spores manage their own wallet: if needed sell stocks for cash, help the other, buy back at the right time". Pure, replayable.
 *   1. cashWant: what its family rules (revive, family, breed help, its own breed) WOULD do with enough cash, and the body cash that needs.
 *   2. planCash: ONE step toward that cash: pull idle USDC from one of its vaults (within the contract's daily pull cap, leaving that vault
 *      >= 1 USDC or 0, never a pull that would trip its loss stop, never from an unpriced vault), else a bounded LIQUIDITY REQUEST: the vault
 *      keeper sells part of ONE vault's stock (>= 1 USDC, at most max(need, 1 USDC) + 5 %), the body pulls it on a later round.
 *   3. buyBack (decideBody): only the surplus above its pot target and its reserves is fed back; the vault's HOLD rule then buys at its own
 *      time (its anchor / TWAP guards). No market-timing signal is invented here.
 *   Never asleep, never braked, never for another person's Spore (the family rules and the keeper's purse check keep the same sole person). */
export const LIQ_ASK_BPS = 10300n;   /* the request asks the shortfall + 3 % (the sale's pool fee and price move), never under 1 USDC */
export const LIQ_SELL_BPS = 10150n;  /* the vault keeper sizes the sale at the request + 1.5 % of value at its price (so the proceeds cover it) */
export const LIQ_MAX_BPS = 10500n;   /* hard bound, checked by the board AND the vault keeper: sale value <= max(need, 1 USDC) + 5 % */
export const PULL_STOP_MARGIN_BPS = 200n; /* a pull never leaves a running vault within 2 points of its loss stop (AgentVault _cutBase) */
const PULL_BPS_PER_DAY = 5000n;      /* Spore.sol PULL_BPS_PER_DAY */
const maxB = (...xs) => xs.reduce((m, x) => (x > m ? x : m));
const ceilDiv = (a, b) => (a + b - 1n) / b;
/** the cash it holds for a family need (set by the keeper from cashWant each round); 0 when none */
export function cashHoldOf(body) { const h = BigInt((body && body.cashHold) || 0n); return h > 0n ? h : 0n; }
/** the bet pot's target: what decideBody's refill aims at (one day of its bet caps, at most POT_SHARE_BPS of principal); 0 when it does not bet */
export function potTarget(body) {
  const soloDay = body && body.solo ? BigInt(body.solo.perDay || 0n) : 0n;
  if (!body || !(body.betAdmitted || soloDay > 0n)) return 0n;
  const betB = BigInt(body.betPerBet || 0n), soloPer = soloDay > 0n ? BigInt(body.solo.perBet || 0n) : 0n;
  const capShare = (BigInt(body.principal || 0n) * POT_SHARE_BPS) / 10000n;
  const day = (soloPer > 0n && soloPer <= capShare ? soloDay : 0n) + betB * 5n;
  return day < capShare ? day : capShare;
}
/** what a betting Spore keeps in cash for its NEXT bet (the larger of one solo bet it can pay and one game bet); 0 when it does not bet */
export function betKeep(body) {
  const soloDay = body && body.solo ? BigInt(body.solo.perDay || 0n) : 0n;
  if (!body || !(body.betAdmitted || soloDay > 0n)) return 0n;
  const betB = body.betAdmitted ? BigInt(body.betPerBet || 0n) : 0n, soloPer = soloDay > 0n ? BigInt(body.solo.perBet || 0n) : 0n;
  const capShare = (BigInt(body.principal || 0n) * POT_SHARE_BPS) / 10000n;
  const s = soloPer > 0n && soloPer <= capShare ? soloPer : 0n;
  return s > betB ? s : betB;
}
/** 3. the buy back (decideBody, bets on): the surplus above potTarget + its reserves + cashHold, to its most underweight vault (by its DNA
 *  weights; a STOPPED vault is never fed by the keeper), at most what lifts that vault to its weight. null under 1 USDC. */
function buyBack(body, nowS, value, vs, target) {
  const cash = BigInt(body.cash || 0n);
  const keep = target + (Number(body.breedLeft) > 0 ? BigInt(body.breedMaxUsdc || 0n) : 0n) + predictReserve(body, nowS) + cashHoldOf(body);
  const surplus = cash - keep;
  if (surplus < MIN_MOVE || value === null || value <= 0n || body.cashFreedToday === true) return null;   /* review F1b: not the day cash was freed */
  let under = null;
  vs.forEach((x, i) => {
    if (Number(x.status) === 3) return;
    const have = BigInt(x.priced ? x.valueAtTwap || 0n : x.usdcBalance || 0n);
    const want = (BigInt((body.weightsBps || [])[i] ?? 0) * value) / 10000n - have;
    if (want >= MIN_MOVE && (!under || want > under.want)) under = { i, want };
  });
  if (!under) return null;
  const amount = surplus < under.want ? surplus : under.want;
  return { kind: 'feed', i: under.i, amount, buyBack: true, why: 'buying back: ' + amount + ' above its bet pot and reserves goes back to vault ' + under.i + ' (under its weight); its own rule decides when it buys' };
}
/** what it may still pull today (Spore.sol pull: PULL_BPS_PER_DAY of principal a UTC day); null when the counter was not read (never guessed) */
export function pullRoomLeft(body, nowS) {
  if (!body || nowS === null || nowS === undefined || body.pullDay === undefined || body.pullDay === null) return null;
  const cap = (BigInt(body.principal || 0n) * PULL_BPS_PER_DAY) / 10000n;
  const used = BigInt(body.pullDay) === BigInt(Math.floor(Number(nowS) / 86400)) ? BigInt(body.pulledToday || 0n) : 0n;
  return cap > used ? cap - used : 0n;
}
/** would pulling `amount` USDC from this vault keep it safe? AgentVault.withdraw: an UNPRICED withdraw stops a running vault; a priced one
 *  cuts base by min(proportional share, amount) and stops a running vault left in loss. Unknown base / stop: not safe (never guessed). */
export function pullSafe(v, amount) {
  const amt = BigInt(amount || 0n);
  if (!v || amt <= 0n || amt > BigInt(v.usdcBalance || 0n)) return false;
  if (Number(v.status) !== 1) return true;
  if (!v.priced || v.base === undefined || v.base === null || v.stopLossBps === undefined || v.stopLossBps === null) return false;
  const vB = BigInt(v.valueAtTwap || 0n), base = BigInt(v.base);
  if (vB <= 0n) return false;
  const share = (base * amt) / vB, base2 = base - (share < amt ? share : amt), vA = vB - amt;
  if (base2 === 0n) return true;
  return vA * 10000n > base2 * (10000n - BigInt(v.stopLossBps) + PULL_STOP_MARGIN_BPS);
}
/** the ONE sole person behind a Spore (one owner that is not itself a Spore of `spores`), or null */
const solePersonIn = (x, spores) => (x && Array.isArray(x.owners) && x.owners.length === 1 && !spores.has(low(x.owners[0])) ? low(x.owners[0]) : null);
const BIG_ROOM = 10n ** 18n;
/** review F2: what a Spore keeps in cash around a PLANNED gift (one the cash plan freed cash for): its next prediction and its next bet */
export function planGiftKeep(me, nowS = null) { return predictReserve(me, nowS) + betKeep(me); }
/** 1. what its family rules would do with enough cash, in their order: revive a braked sibling, help the weakest, top up a sibling for a
 *  child, its own child. Only when the rule is blocked by its CASH alone (with enough cash already: null, the gift path does it). ->
 *  { reason, to, amount, needCash, why } | null. needCash = the body cash at which that rule goes through, plus its next bet (a gift never
 *  takes its bet pot). Own breed / breed help keep 1 USDC for its own part; the breed itself then gives min(cash, breedMaxUsdc) (unchanged). */
export function cashWant(me, family, { budgetLeft = 0n, purse = null, nowS = null } = {}) {
  if (!me || !ADR.test(low(me.address)) || me.asleep || me.braked === true || isZeroAdr(me.keeper) || BigInt(me.dna || 0n) === 0n) return null;
  const fam = (family || []).filter((o) => o && ADR.test(low(o.address)) && low(o.address) !== low(me.address));
  const spores = new Set([...fam.map((o) => low(o.address)), low(me.address)]);
  const mine = solePersonIn(me, spores);
  if (!mine) return null;
  const same = (to) => { const o = fam.find((x) => low(x.address) === low(to)); return !!o && solePersonIn(o, spores) === mine; };
  const bal = purse ? BigInt(purse.balance || 0n) : 0n;
  const reserves = (Number(me.breedLeft) > 0 ? BigInt(me.breedMaxUsdc || 0n) : 0n) + predictReserve(me, nowS);
  const keepP = planGiftKeep(me, nowS);
  const roomOk = (amt) => !purse || purse.fundCap === null || purse.fundCap === undefined || (amt > bal ? amt - bal : 0n) + bal <= BigInt(purse.fundCap);
  const ctx = { budgetLeft, purse, nowS };
  for (const [reason, decide] of [['revive', decideRevive], ['family', decideFamily]]) {
    /* review F1b: its cash is enough and the gift path gives: still returned (now: true), so the keeper holds that cash (cashHold) and the
     *   body brain never feeds it back before the gift is sent */
    const d0 = decide(me, fam, ctx);
    if (d0.kind === 'give') { if (!same(d0.to)) return null; const A0 = BigInt(d0.amount); return { reason, to: low(d0.to), amount: A0, needCash: (A0 > bal ? A0 - bal : 0n) + reserves, now: true, why: d0.why }; }
    /* review F2: a PLANNED gift asks only its shortfall (+ its next prediction and next bet); the gift path then uses that same reserve
     *   (giftRoom keep = planGiftKeep), never the whole breed allowance */
    const d = decide(me, fam, { ...ctx, room: BIG_ROOM });
    if (d.kind !== 'give' || !same(d.to) || !roomOk(BigInt(d.amount))) continue;
    const A = BigInt(d.amount);
    return { reason, to: low(d.to), amount: A, needCash: (A > bal ? A - bal : 0n) + keepP, planned: true, why: d.why };
  }
  const left = BigInt(budgetLeft || 0n);
  const now = decideBreedHelp(me, fam, { purseBalance: bal });
  if (now && BigInt(now.amount) <= left) return same(now.to) ? { reason: 'breedHelp', to: low(now.to), amount: BigInt(now.amount), needCash: (BigInt(now.amount) > bal ? BigInt(now.amount) - bal : 0n) + MIN_GIFT, now: true, forBreed: true, why: now.why } : null;
  const bh = decideBreedHelp(me, fam, { purseBalance: bal, roomless: true });
  if (bh && BigInt(bh.amount) <= left && same(bh.to) && roomOk(BigInt(bh.amount))) {
    const A = BigInt(bh.amount);
    return { reason: 'breedHelp', to: low(bh.to), amount: A, needCash: (A > bal ? A - bal : 0n) + MIN_GIFT, forBreed: true, why: bh.why };
  }
  const pNow = choosePartner(me, fam);
  if (pNow) return same(pNow.partner) ? { reason: 'breed', to: low(me.address), amount: MIN_GIFT, needCash: MIN_GIFT, partner: low(pNow.partner), now: true, forBreed: true, why: 'its own part of a child with ' + low(pNow.partner) } : null;
  const p = choosePartner(me, fam, { roomless: true });
  if (p && same(p.partner)) return { reason: 'breed', to: low(me.address), amount: MIN_GIFT, needCash: MIN_GIFT, partner: low(p.partner), forBreed: true, why: 'its own part of a child with ' + low(p.partner) };
  return null;
}
/** 2. ONE step toward `needCash` in its body: { kind: 'enough' } | { kind: 'pull', i, amount } | { kind: 'sell', i, vault, usdc, cap } |
 *  { kind: 'none', why }. Pull first (the richest pullable idle USDC); a sale only when no idle USDC can be pulled, from the vault holding
 *  the most stock, only if that vault keeps >= 1 USDC of stock after it and today's pull room can take what the sale frees. */
export function planCash(me, needCash, { nowS = null } = {}) {
  if (!me || me.asleep || me.braked === true || isZeroAdr(me.keeper)) return { kind: 'none', why: me && me.asleep ? 'asleep' : 'not a living Spore' };
  const short = BigInt(needCash || 0n) - BigInt(me.cash || 0n);
  if (short <= 0n) return { kind: 'enough' };
  const room = pullRoomLeft(me, nowS);
  if (room === null) return { kind: 'none', why: 'its daily pull counter was not read' };
  if (room <= 0n) return { kind: 'none', why: 'its daily pull limit is spent' };
  const vs = me.vaults || [];
  let best = null;
  vs.forEach((x, i) => {
    const idle = BigInt(x.usdcBalance || 0n);
    if (idle < POT_DUST) return;
    let amt = minB(short, idle, room);
    const rest = idle - amt;
    if (rest > 0n && rest < MIN_TRADE_USDC) { if (idle <= room) amt = idle; else return; }   /* a vault is left with >= 1 USDC or 0 */
    if (amt < POT_DUST && amt < short) return;
    if (!pullSafe(x, amt)) return;
    if (!best || amt > best.amount) best = { i, amount: amt };
  });
  if (best) return { kind: 'pull', i: best.i, amount: best.amount, why: 'freeing cash: ' + best.amount + ' of idle USDC from vault ' + best.i };
  const usdc = maxB(MIN_TRADE_USDC, ceilDiv(short * LIQ_ASK_BPS, 10000n));
  const cap = (maxB(short, MIN_TRADE_USDC) * LIQ_MAX_BPS) / 10000n;
  if (room < cap) return { kind: 'none', why: 'today\'s pull room (' + room + ') cannot take what a sale would free' };
  const sale = (usdc * LIQ_SELL_BPS) / 10000n;
  let pick = null;
  vs.forEach((x, i) => {
    if (Number(x.status) !== 1 || !x.priced || BigInt(x.stockBalance || 0n) < STOCK_DUST || !ADR.test(low(x.address))) return;
    const sv = BigInt(x.valueAtTwap || 0n) - BigInt(x.usdcBalance || 0n);
    if (sv < sale + MIN_TRADE_USDC) return;   /* the vault keeps >= 1 USDC of stock: a partial sale, never its whole position */
    /* review F3: never sell where the proceeds could not be pulled (a vault near its loss stop): the same value, its idle + the sale */
    if (!pullSafe({ ...x, usdcBalance: BigInt(x.usdcBalance || 0n) + sale }, BigInt(x.usdcBalance || 0n) + sale)) return;
    if (!pick || sv > pick.sv) pick = { i, sv };
  });
  if (!pick) return { kind: 'none', why: 'no idle USDC and no vault holds enough stock for a partial sale' };
  return { kind: 'sell', i: pick.i, vault: low(vs[pick.i].address), usdc, cap, why: 'selling about ' + usdc + ' of vault ' + pick.i + '\'s stock to free cash' };
}
/** the guard of a LIQUIDITY REQUEST (the board and the vault keeper both run it): throws unless the request is bounded, from a living Spore,
 *  on one of ITS vaults, for itself or a Spore of the SAME sole person. ctx: body (as read this round), beneficiary (as read; the body
 *  itself for its own child), spores (Set of known Spore addresses). */
export function verifierDemandeLiquidite(req, { body, beneficiary, spores } = {}) {
  if (!req || !body || !ADR.test(low(req.body)) || low(req.body) !== low(body.address)) throw new Error('liquidity: the request must come from the Spore read this round');
  if (body.asleep || body.braked === true || isZeroAdr(body.keeper)) throw new Error('liquidity: never for an asleep, braked or revoked Spore');
  const i = Number(req.i), v = (body.vaults || [])[i];
  if (!Number.isInteger(i) || !v || low(v.address) !== low(req.vault)) throw new Error('liquidity: only one of its own vaults');
  const need = BigInt(req.need || 0n), usdc = BigInt(req.usdc || 0n);
  if (need <= 0n) throw new Error('liquidity: no need');
  if (usdc < MIN_TRADE_USDC) throw new Error('liquidity: under the vault\'s 1 USDC minimum trade');
  const cap = (maxB(need, MIN_TRADE_USDC) * LIQ_MAX_BPS) / 10000n;
  if ((usdc * LIQ_SELL_BPS) / 10000n > cap || BigInt(req.cap || 0n) !== cap) throw new Error('liquidity: above the need + 5 %');
  const known = spores instanceof Set ? spores : new Set();
  const to = low(req.to);
  if (to !== low(body.address)) {
    if (!beneficiary || low(beneficiary.address) !== to || !known.has(to)) throw new Error('liquidity: the beneficiary must be a known Spore');
    const all = new Set([...known, low(body.address)]);
    const a = solePersonIn(body, all), b = solePersonIn(beneficiary, all);
    if (!a || a !== b) throw new Error('liquidity: never for another person\'s Spore');
  }
  return true;
}

/** the voice of a Spore in the feed: a short line from an event, in the tone of its temperament */
export function voice(temperament, kind, detail = '') {
  const t = Number(temperament);
  const lines = {
    reveal: ['I am awake. Quietly.', 'Here I am.', 'Born. Let us move!'],
    grow: ['A new limb, slowly: ' + detail + '.', 'I grow ' + detail + '.', 'New limb: ' + detail + ', fast!'],
    sleep: ['Too cold. I will sleep.', 'I am resting until things improve.', 'Hibernating. Wake me with food.'],
    wake: ['I wake, carefully.', 'Back on my feet.', 'Awake again!'],
    breed: ['A child, with ' + detail + '.', 'We made a child: ' + detail + '.', 'New blood with ' + detail + '!'],
    feed: ['Feeding ' + detail + ', gently.', 'Feeding ' + detail + '.', 'More for ' + detail + '!'],
    pull: ['Taking back from ' + detail + '.', 'Rebalancing away from ' + detail + '.', 'Pulling out of ' + detail + '.'],
    predict: ['A quiet question on ' + detail + '.', 'I opened a question on ' + detail + '.', 'Who bets on ' + detail + '? I opened it!'],
  };
  const l = lines[kind];
  return l ? l[t] ?? l[1] : '';
}

/* ------------------------------------------------------------------ v1.5 SOLO (Phil 30/11): bet against the market itself */
/* A lone Spore bets UP on a stock: the SoloDesk opens a bet (bet-pot USDC into its R7 vault on that stock), the keeper buys, sells back once
 *   the vault allows it (1 h: cooldown = reverseDelay = 3600), then closes (everything back to the body). Deterministic and replayable. */
export const SOLO_MIN_BET = 1300000n;          /* SporeSoloDesk.MIN_BET: a 1 USDC buy sells back under the vault's 1 USDC minimum trade */
export const SOLO_MAX_HOLD = 86400;            /* SporeSoloDesk.MAX_HOLD: past it the keeper may close a bet it could not sell */
export const SOLO_TRADE_MIN = 1000000n;        /* AgentVault R7 Limits.MIN_TRADE_USDC */
export const SOLO_WINDOWS = Object.freeze([21600, 1800, 0]);   /* observe(): 6 h ago, 30 min ago, now */
export const SOLO_MIN_MOVE_TICKS = 10;         /* ~0.10 %: a smaller 30 min vs 6 h gap is no trend: no bet (more than the 0.03-0.13 % round trip) */
/* 2026-11-30 (fork rehearsal of the deployed factory): the R7 vault REFUSES any trade while |TWAP 30 min - TWAP 6 h| > 100 ticks
 *   (AgentVault MAX_TWAP_DIVERGENCE_TICKS). The brain picked the strongest move (-291 bp): every buy failed, the stake came back, and the
 *   next round opened it again (open / close loop, the daily limit spent for nothing). A move past 90 ticks (10 under the vault's line:
 *   the price keeps moving between the decision and the buy) is not a bet the vault can take. */
export const SOLO_MAX_MOVE_TICKS = 90;

/** the trend of a stock, in ticks (~bp), from its pool's tick cumulatives at SOLO_WINDOWS. USDC is token0 (R7 rule): the STOCK price is
 *  1/1.0001^tick, so a LOWER recent average tick = the stock went UP. > 0 = rising over the last 30 min vs the last 6 h. null = unread. */
export function soloTrend(cums) {
  if (!Array.isArray(cums) || cums.length !== 3 || cums.some((c) => c == null)) return null;
  const [c6, c30, c0] = cums.map((c) => BigInt(c));
  const t6 = Number(c0 - c6) / 21600, t30 = Number(c0 - c30) / 1800;
  if (!Number.isFinite(t6) || !Number.isFinite(t30)) return null;
  return Math.round(t6 - t30);
}

/** one desk vault, as read (the desk's armed / holding flags, and the vault's status, usdcBalance, stockBalance, nextTradeAt,
 *  nextReverseAt): what the keeper does with it now: 'sell' | 'buy' | 'close' | 'none'. The DESK enforces the same rules on chain
 *  (review 15): buy only an armed bet (once per open), sell only a holding one, the keeper closes only a bet that is not holding (or a
 *  stopped vault). Never a new bet here: fresh money only comes from the body through soloFund (counted in the desk's perDay). */
export function decideSoloStep(v, nowS) {
  if (!v || nowS == null) return { kind: 'none', why: 'not read' };
  const st = BigInt(v.stockBalance || 0n), us = BigInt(v.usdcBalance || 0n), now = BigInt(nowS);
  const ready = (x) => now >= BigInt(x || 0n);
  if (v.holding) {
    if (v.status === 3) return { kind: 'close', why: 'its loss stop stopped the vault: the stock goes back to the body' };
    /* review 16 M2: the desk lets the keeper end a bet it could not sell 24 h after the buy (SporeSoloDesk.MAX_HOLD) */
    if (BigInt(v.boughtAt || 0n) > 0n && now >= BigInt(v.boughtAt) + BigInt(SOLO_MAX_HOLD)) return { kind: 'close', why: 'held 24 h without a sale: the stock goes back to the body' };
    if (v.status === 1 && ready(v.nextReverseAt) && ready(v.nextTradeAt)) return { kind: 'sell', why: 'the hour is over: sell it all back' };
    return { kind: 'none', why: 'holding until the hour is over' };
  }
  if (v.armed) {
    if (v.status !== 1) return { kind: 'close', why: 'the vault is not running: the money goes back to the body' };
    if (us < SOLO_TRADE_MIN) return { kind: 'close', why: 'too little to trade: back to the body' };
    if (!ready(v.nextTradeAt)) return { kind: 'none', why: 'waiting for the vault cooldown' };
    return { kind: 'buy', why: 'a fresh bet: buy' };
  }
  if (us > 0n || st > 0n) return { kind: 'close', why: 'bet over: everything back to the body' };
  return { kind: 'none', why: 'empty' };
}

/** whether the body opens a new solo bet now, and on which stock. body: dna, asleep, grownCount, pickCount, cash, solo { desk, perBet,
 *  perDay, day, today, busy } (busy = a desk vault still holds USDC or stock). trends: [{ pair, stock, move }] (soloTrend). One bet at a
 *  time. Its weather gene decides the style: a follower buys the strongest RISING stock, a contrarian buys the strongest FALLING one
 *  (the dip). No trend of at least SOLO_MIN_MOVE_TICKS: no bet (a valid, frequent answer). */
export function decideSoloOpen(body, { nowS, trends, skip = null } = {}) {
  const s = body && body.solo;
  if (!s || !ADR.test(low(s.desk)) || /^0x0{40}$/.test(low(s.desk))) return { kind: 'none', why: 'solo is not set up' };
  if (BigInt(s.perDay || 0n) === 0n) return { kind: 'none', why: 'its owners turned solo off' };
  if (BigInt(body.dna || 0n) === 0n || body.asleep) return { kind: 'none', why: body.asleep ? 'asleep' : 'not revealed' };
  if (Number(body.grownCount) < Number(body.pickCount)) return { kind: 'none', why: 'still growing' };
  if (s.busy) return { kind: 'none', why: 'a solo bet is still open' };
  const perBet = BigInt(s.perBet || 0n);
  if (perBet < SOLO_MIN_BET) return { kind: 'none', why: 'its per-bet limit is under the 1.30 USDC minimum' };
  if (BigInt(body.cash || 0n) < perBet) return { kind: 'none', why: 'not enough in the bet pot' };
  const used = BigInt(s.day || 0n) === BigInt(Math.floor(Number(nowS) / 86400)) ? BigInt(s.today || 0n) : 0n;
  if (used + perBet > BigInt(s.perDay)) return { kind: 'none', why: 'its daily solo limit is reached' };
  const follows = genome(body.dna).weather >= 0.5;
  /* skip: pairs whose buy just failed for THIS body (the keeper pauses them an hour) */
  const ok = (trends || []).filter((t) => t && Number.isInteger(t.move) && Math.abs(t.move) <= SOLO_MAX_MOVE_TICKS && !(skip && skip.has(Number(t.pair)))
    && (follows ? t.move >= SOLO_MIN_MOVE_TICKS : t.move <= -SOLO_MIN_MOVE_TICKS));
  ok.sort((x, y) => (Math.abs(y.move) - Math.abs(x.move)) || (Number(x.pair) - Number(y.pair)));
  const t = ok[0];
  if (!t) {
    const tropFort = (trends || []).some((x) => x && Number.isInteger(x.move) && Math.abs(x.move) > SOLO_MAX_MOVE_TICKS && (follows ? x.move > 0 : x.move < 0));
    return { kind: 'none', why: tropFort ? 'the only clear moves are too sharp for its vault to trade (over 0.9 % in 30 min)' : follows ? 'no stock is clearly rising' : 'no stock clearly dipped' };
  }
  return { kind: 'soloFund', pair: Number(t.pair), amount: perBet, why: (follows ? 'it follows the trend: ' : 'it buys the dip: ') + 'pair #' + t.pair + ' moved ' + (t.move > 0 ? '+' : '') + t.move + ' bp (30 min vs 6 h)' };
}

/* ------------------------------------------------------------------ v1.6: x402 news, MEASUREMENT ONLY (2026-12-01) */
/* The keeper may buy one news query per Spore per hour (SPORE_X402_NEWS=1) and LOGS what it would have known. No decision reads it:
 *   there is no scoring yet, and none is faked. It returns null until a rule is written, tested against the logged headlines and the
 *   outcomes that followed (misses published next to hits). */
export function newsSignal(headlines) { void headlines; return null; }
