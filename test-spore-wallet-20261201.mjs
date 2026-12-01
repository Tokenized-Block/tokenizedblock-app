/* test-spore-wallet-20261201.mjs -- v1.7 (Phil 01/12: "the Spores manage their own wallet: if needed sell stocks for cash, help the other,
 *   buy back at the right time"). Pure rules and guards, with negative cases:
 *   (A) spore.js: potTarget / betKeep, pullRoomLeft, pullSafe, cashWant (breed help, own breed, never another person's Spore), planCash
 *       (pull first, a vault left >= 1 USDC or 0, the daily cap, then a bounded partial sale), decideBreedHelp counting its purse, the buy
 *       back in decideBody (only the surplus above the pot, never the cash held for a family need, never a stopped vault);
 *   (B) the liquidity request guard (verifierDemandeLiquidite) and the in-process board (spore-liquidity.js);
 *   (C) agent-vault.js: the LIQ-tagged decision hash, soldSinceStart ignoring a sale for cash, the replay (verifyTrade) of a liquidity sale;
 *   (D) keeper-agentvault.js on a fake chain: it honours its own Spore's request with ONE real trade(sell) within the bound, refuses a request
 *       from another body or above the bound, waits for the vault's reverse delay, marks the sale sold once included, then never buys with
 *       that USDC before the pull; spore-family.js says it in plain words.
 *   A throw-away key generated here (never a real key). NE PROUVE PAS: a real node or pool (rehearsal-spore-wallet-fork-20261201.mjs does),
 *   the page. */
import { adresseDe } from './signeur-secp256k1.js';
import * as S from './spore.js';
import * as V from './agent-vault.js';
import * as K from './keeper-agentvault.js';
import * as D from './agent-vault-deploiement.js';
import { creerTableauLiquidite, LIQ_TTL_MS, LIQ_SOLD_TTL_MS, LIQ_COOLDOWN_MS } from './spore-liquidity.js';
import { feedLine } from './spore-family.js';
import { parseTx } from './fly-tx.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 400) : '')); } };
const j = (x) => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? String(v) : v));
const A = (n) => '0x' + n.toString(16).padStart(40, '0');
const NOW_S = 1796139629, TODAY = Math.floor(NOW_S / 86400);
const PERSON = A(0x1111), STRANGER = A(0x2222), KEEP = A(0x4b4b);
const R = A(0xa1), P = A(0xb2), X = A(0xc3);
const vault = (k, o = {}) => ({ address: A(0x9000 + k), stock: A(0x7000 + k), status: 1, priced: true, usdcBalance: 0n, stockBalance: 100_000_000n, valueAtTwap: 4_000_000n, base: 4_000_000n, stopLossBps: 1786, tradeCount: 1n, ...o });
const body = (o = {}) => ({ address: R, owners: [PERSON], keeper: KEEP, dna: 7n, commitBlock: 1, pickCount: 3, grownCount: 3, picks: [1, 2, 3], temperament: 1, asleep: false, braked: false,
  principal: 13_000_000n, cash: 200_000n, breedLeft: 1, breedMaxUsdc: 6_500_000n, weightsBps: [3333, 3333, 3334], pullDay: BigInt(TODAY), pulledToday: 0n,
  vaults: [vault(0, { usdcBalance: 700_000n, valueAtTwap: 4_700_000n, base: 4_700_000n }), vault(1), vault(2, { valueAtTwap: 4_100_000n, base: 4_100_000n })], ...o });
const poor = (o = {}) => body({ address: P, principal: 3_000_000n, cash: 380_000n, breedMaxUsdc: 1_500_000n, picks: [4, 5, 6],
  vaults: [vault(10, { valueAtTwap: 1_100_000n, base: 1_100_000n }), vault(11, { usdcBalance: 900_000n, valueAtTwap: 900_000n, base: 900_000n, stockBalance: 0n }), vault(12, { valueAtTwap: 620_000n, base: 620_000n })], ...o });
const purseR = { address: A(0xee01), balance: 88_000n, familyBudget: 650_000n, fundCap: 10_650_000n, familyDay: BigInt(TODAY), familyToday: 0n };

/* (A) the pure rules */
{
  const b = body();
  t('pullRoomLeft: 50 % of principal a UTC day minus what was pulled today; a new day starts again; an unread counter is null (never guessed)',
    S.pullRoomLeft(b, NOW_S) === 6_500_000n && S.pullRoomLeft({ ...b, pulledToday: 4_613_738n }, NOW_S) === 1_886_262n
    && S.pullRoomLeft({ ...b, pullDay: BigInt(TODAY - 1), pulledToday: 6_500_000n }, NOW_S) === 6_500_000n && S.pullRoomLeft({ ...b, pulledToday: 9_000_000n }, NOW_S) === 0n
    && S.pullRoomLeft({ ...b, pullDay: undefined }, NOW_S) === null && S.pullRoomLeft(b, null) === null);
  const inLoss = vault(5, { usdcBalance: 1_000_000n, valueAtTwap: 8_200_000n, base: 10_000_000n, stopLossBps: 2000 });
  t('pullSafe: a priced pull that keeps the vault clear of its stop: yes; one that would trip its loss stop (in loss, 2-point margin): no',
    S.pullSafe(body().vaults[0], 700_000n) === true && S.pullSafe(inLoss, 1_000_000n) === false && S.pullSafe({ ...inLoss, base: 8_200_000n }, 1_000_000n) === true);
  t('pullSafe: an UNPRICED running vault (its withdraw would stop it), an unknown base / stop, more than it holds: never; a stopped vault or one left at base 0: yes',
    S.pullSafe({ ...inLoss, priced: false, base: 8_200_000n }, 1n) === false && S.pullSafe({ ...inLoss, base: undefined }, 1n) === false && S.pullSafe({ ...inLoss, stopLossBps: null }, 1n) === false
    && S.pullSafe(inLoss, 1_000_001n) === false && S.pullSafe({ ...inLoss, status: 3 }, 1_000_000n) === true
    && S.pullSafe(vault(6, { usdcBalance: 900_000n, valueAtTwap: 900_000n, base: 900_000n, stockBalance: 0n }), 900_000n) === true);
  t('potTarget / betKeep: no bets = 0; bets 0.10 = a day of 0.50 kept as target, 0.10 for the next bet; a usable solo bet raises both',
    S.potTarget(body()) === 0n && S.betKeep(body()) === 0n && S.potTarget(body({ betAdmitted: true, betPerBet: 100_000n })) === 500_000n && S.betKeep(body({ betAdmitted: true, betPerBet: 100_000n })) === 100_000n
    && S.potTarget(body({ betAdmitted: true, betPerBet: 100_000n, solo: { perBet: 1_300_000n, perDay: 2_600_000n } })) === 3_100_000n
    && S.betKeep(body({ betAdmitted: true, betPerBet: 100_000n, solo: { perBet: 1_300_000n, perDay: 2_600_000n } })) === 1_300_000n);

  /* cashWant: Phil's case (rich 13 USDC, poor 3 USDC, same person, each must give 1 USDC to breed) */
  const w = S.cashWant(body(), [poor()], { budgetLeft: 650_000n, purse: purseR, nowS: NOW_S });
  t('cashWant: the poor sibling lacks 0.62 for its child; the rich one is short of cash: it wants 0.62 for it + 1 USDC for its own part (purse 0.088 counted)',
    !!w && w.reason === 'breedHelp' && w.to === P && w.amount === 620_000n && w.needCash === 620_000n - 88_000n + 1_000_000n, j(w));
  /* review F1b (01/12): a gift its cash already allows is RETURNED too (now: true), so the keeper holds that cash and never feeds it back first */
  t('cashWant: with enough cash already, the gift is still returned (now: true) so its cash is held', (() => { const x = S.cashWant(body({ cash: 2_000_000n }), [poor()], { budgetLeft: 650_000n, purse: purseR, nowS: NOW_S });
    return !!x && x.now === true && x.reason === 'breedHelp' && x.amount === 620_000n && x.forBreed === true; })());
  t('cashWant: never for ANOTHER person\'s Spore (the same poor one owned by a stranger): null', S.cashWant(body(), [poor({ owners: [STRANGER] })], { budgetLeft: 650_000n, purse: purseR, nowS: NOW_S }) === null);
  t('cashWant: above the family budget left today: null; asleep, braked, revoked or not revealed: null',
    S.cashWant(body(), [poor()], { budgetLeft: 619_999n, purse: purseR, nowS: NOW_S }) === null && S.cashWant(body({ asleep: true }), [poor()], { budgetLeft: 650_000n, purse: purseR, nowS: NOW_S }) === null
    && S.cashWant(body({ braked: true }), [poor()], { budgetLeft: 650_000n, purse: purseR, nowS: NOW_S }) === null && S.cashWant(body({ keeper: A(0) }), [poor()], { budgetLeft: 650_000n, purse: purseR, nowS: NOW_S }) === null
    && S.cashWant(body({ dna: 0n }), [poor()], { budgetLeft: 650_000n, purse: purseR, nowS: NOW_S }) === null);
  const own = S.cashWant(body(), [poor({ cash: 1_200_000n })], { budgetLeft: 650_000n, purse: purseR, nowS: NOW_S });
  t('cashWant: its sibling holds its 1 USDC already, a partner exists if it held its own: it wants 1 USDC for its own part (to = itself, partner named)',
    !!own && own.reason === 'breed' && own.to === R && own.partner === P && own.needCash === 1_000_000n, j(own));
  t('cashWant: own breed with a STRANGER\'s Spore as the only partner: null (no sale for a child with another person)',
    S.cashWant(body(), [poor({ cash: 1_200_000n, owners: [STRANGER] })], { budgetLeft: 650_000n, purse: purseR, nowS: NOW_S }) === null);
  t('decideBreedHelp counts what its purse already holds (after its fundPurse the body holds less: the gift no longer stalls); roomless asks the gift without cash',
    S.decideBreedHelp(body({ cash: 1_050_000n }), [poor()]) === null && S.decideBreedHelp(body({ cash: 1_050_000n }), [poor()], { purseBalance: 620_000n })?.amount === 620_000n
    && S.decideBreedHelp(body({ cash: 0n }), [poor()]) === null && S.decideBreedHelp(body({ cash: 0n }), [poor()], { roomless: true })?.amount === 620_000n);

  t('cashWant: only the Spore worth MORE plans to free cash for its sibling (fork 01/12: both pulled to top the other up); the poorer one asks nothing',
    S.cashWant(poor({ cash: 0n, purse: null }), [body({ cash: 904_000n })], { budgetLeft: 150_000n, purse: { ...purseR, balance: 88_000n }, nowS: NOW_S }) === null
    && S.decideBreedHelp(poor({ cash: 0n }), [body({ cash: 904_000n })], { roomless: true }) === null && S.decideBreedHelp(body({ cash: 0n }), [poor()], { roomless: true }) !== null);
  /* planCash */
  const p1 = S.planCash(body(), 1_532_000n, { nowS: NOW_S });
  t('planCash: pulls first: the idle 0.70 of vault 0 (the vault left at 0)', p1.kind === 'pull' && p1.i === 0 && p1.amount === 700_000n, j(p1));
  const after = body({ cash: 900_000n, pulledToday: 700_000n, vaults: [vault(0), vault(1), vault(2, { valueAtTwap: 4_100_000n, base: 4_100_000n })] });
  const p2 = S.planCash(after, 1_532_000n, { nowS: NOW_S });
  t('planCash: no idle USDC left: a liquidity request on the vault holding the most stock, 1 USDC (its floor; short 0.632), cap max(need, 1) + 5 %',
    p2.kind === 'sell' && p2.i === 2 && p2.vault === A(0x9002) && p2.usdc === 1_000_000n && p2.cap === 1_050_000n, j(p2));
  const big = S.planCash({ ...after, cash: 0n, vaults: [vault(0), vault(1), vault(2, { valueAtTwap: 6_000_000n, base: 6_000_000n })] }, 3_000_000n, { nowS: NOW_S });
  t('planCash: a bigger shortfall (3.00) asks shortfall + 3 % = 3.09, cap 3.15', big.kind === 'sell' && big.usdc === 3_090_000n && big.cap === 3_150_000n, j(big));
  t('planCash: enough cash: enough; asleep / braked: none; pull counter unread: none; daily pull limit spent: none',
    S.planCash(body({ cash: 2_000_000n }), 1_532_000n, { nowS: NOW_S }).kind === 'enough' && S.planCash(body({ asleep: true }), 1_532_000n, { nowS: NOW_S }).kind === 'none'
    && S.planCash(body({ braked: true }), 1_532_000n, { nowS: NOW_S }).kind === 'none' && S.planCash(body({ pullDay: null }), 1_532_000n, { nowS: NOW_S }).kind === 'none'
    && /spent/.test(S.planCash(body({ pulledToday: 6_500_000n }), 1_532_000n, { nowS: NOW_S }).why));
  const leave = S.planCash(body({ vaults: [vault(0, { usdcBalance: 1_500_000n, valueAtTwap: 5_500_000n, base: 5_500_000n })] }), 1_200_000n, { nowS: NOW_S });
  t('planCash: a vault is left with >= 1 USDC or 0: needing 1.00 of its idle 1.50 takes all 1.50 (0.50 left could never trade)', leave.kind === 'pull' && leave.amount === 1_500_000n, j(leave));
  const keep2 = S.planCash(body({ vaults: [vault(0, { usdcBalance: 2_500_000n, valueAtTwap: 6_500_000n, base: 6_500_000n })] }), 1_200_000n, { nowS: NOW_S });
  t('planCash: needing 1.00 of an idle 2.50 takes 1.00 (1.50 left, >= 1 USDC)', keep2.kind === 'pull' && keep2.amount === 1_000_000n, j(keep2));
  t('planCash: today\'s pull room under what a sale frees: no sale (none)', S.planCash({ ...after, pulledToday: 5_500_000n }, 1_532_000n, { nowS: NOW_S }).kind === 'none');
  t('planCash: only a vault whose stock would drop under 1 USDC after the sale: none (a partial sale, never a whole position); a paused / stopped / unpriced vault: none',
    S.planCash({ ...after, vaults: [vault(0, { valueAtTwap: 2_000_000n, base: 2_000_000n })] }, 1_532_000n, { nowS: NOW_S }).kind === 'none'
    && ['status:2', 'status:3', 'priced:false'].every((k) => { const [f, v] = k.split(':'); return S.planCash({ ...after, vaults: [vault(0, { [f]: f === 'status' ? Number(v) : false })] }, 1_532_000n, { nowS: NOW_S }).kind === 'none'; }));
  t('planCash: an idle pull that would trip the vault\'s loss stop is skipped (then a sale elsewhere)',
    S.planCash({ ...after, vaults: [vault(0, { usdcBalance: 1_000_000n, valueAtTwap: 8_200_000n, base: 10_000_000n, stopLossBps: 2000 }), vault(1, { valueAtTwap: 5_000_000n })] }, 1_532_000n, { nowS: NOW_S }).kind === 'sell');

  /* (3) buy back in decideBody */
  const bb = { address: R, dna: 7n, commitBlock: 1, grownCount: 2, pickCount: 2, principal: 10_000_000n, asleep: false, cash: 5_000_000n, breedLeft: 0, breedMaxUsdc: 0n, weightsBps: [5000, 5000],
    betAdmitted: true, betPerBet: 1_000_000n,
    vaults: [{ priced: true, valueAtTwap: 1_000_000n, usdcBalance: 0n, status: 1, tradeCount: 1n, stockBalance: 1n }, { priced: true, valueAtTwap: 9_000_000n, usdcBalance: 0n, status: 1, tradeCount: 1n, stockBalance: 1n }] };
  const fb = S.decideBody(bb, 100, NOW_S);
  t('buy back: bets on, cash 5.00, pot target 3.00: the 2.00 SURPLUS goes to the underweight vault (feed, buyBack)', fb.kind === 'feed' && fb.i === 0 && fb.amount === 2_000_000n && fb.buyBack === true, j(fb));
  t('buy back: the cash held for a family need (cashHold) is never fed back; a surplus under 1 USDC: nothing', S.decideBody({ ...bb, cashHold: 1_500_000n }, 100, NOW_S).kind === 'none'
    && S.decideBody({ ...bb, cash: 3_900_000n }, 100, NOW_S).kind === 'none');
  t('buy back: a stopped vault is never fed (the keeper cannot refill it): the next underweight one is, or none; its breed reserve is kept',
    S.decideBody({ ...bb, vaults: [{ ...bb.vaults[0], status: 3 }, bb.vaults[1]] }, 100, NOW_S).kind === 'none'
    && S.decideBody({ ...bb, vaults: [{ ...bb.vaults[0], status: 3 }, { ...bb.vaults[1], valueAtTwap: 1_000_000n }] }, 100, NOW_S).i === 1
    && S.decideBody({ ...bb, vaults: bb.vaults.map((v) => ({ ...v, status: 3 })) }, 100, NOW_S).kind === 'none' && S.decideBody({ ...bb, breedLeft: 1, breedMaxUsdc: 1_500_000n }, 100, NOW_S).kind === 'none');
  t('buy back: bets off, the old rebalance also keeps cashHold (nothing pulled for a gift is fed back first)',
    S.decideBody({ ...bb, betAdmitted: false, cash: 1_500_000n }, 100, NOW_S).kind === 'feed' && S.decideBody({ ...bb, betAdmitted: false, cash: 1_500_000n, cashHold: 1_000_000n }, 100, NOW_S).kind === 'none');
}

/* (B) the guard and the board */
{
  const after = body({ cash: 900_000n, pulledToday: 700_000n, vaults: [vault(0), vault(1), vault(2, { valueAtTwap: 4_100_000n, base: 4_100_000n })] });
  const req = { body: R, vault: A(0x9002), i: 2, usdc: 1_000_000n, need: 632_000n, cap: 1_050_000n, to: P, reason: 'breedHelp' };
  const ctx = { body: after, beneficiary: poor(), spores: new Set([R, P]) };
  const g = (r, c = ctx) => { try { return S.verifierDemandeLiquidite(r, c); } catch (e) { return e.message; } };
  t('guard: its own vault, 1 USDC for a 0.632 need, for its same-person sibling: allowed', g(req) === true, g(req));
  t('guard: for its own child part (to = itself): allowed', g({ ...req, to: R }, { ...ctx, beneficiary: null }) === true);
  t('guard: for a STRANGER\'s Spore: refused', /another person/.test(g(req, { ...ctx, beneficiary: poor({ owners: [STRANGER] }) })));
  t('guard: for an unknown address: refused', /known Spore/.test(g({ ...req, to: X }, { ...ctx, beneficiary: poor({ address: X }) })));
  t('guard: ABOVE the need + 5 % (1.10 asked for a 0.632 need), or a cap that is not the rule\'s: refused', /need \+ 5/.test(g({ ...req, usdc: 1_100_000n })) && /need \+ 5/.test(g({ ...req, cap: 2_000_000n })));
  t('guard: a big need is bounded the same way: 3.09 for 3.00 ok, 3.11 refused', g({ ...req, need: 3_000_000n, usdc: 3_090_000n, cap: 3_150_000n }) === true && /need \+ 5/.test(g({ ...req, need: 3_000_000n, usdc: 3_110_000n, cap: 3_150_000n })));
  t('guard: under 1 USDC, no need, another body\'s vault, a vault index that does not match: refused', /1 USDC/.test(g({ ...req, usdc: 999_999n })) && /no need/.test(g({ ...req, need: 0n }))
    && /own vaults/.test(g({ ...req, vault: A(0x9010) })) && /own vaults/.test(g({ ...req, i: 1 })));
  t('guard: an asleep, braked or revoked Spore, or a request from a body other than the one read: refused', /asleep/.test(g(req, { ...ctx, body: { ...after, asleep: true } })) && /asleep/.test(g(req, { ...ctx, body: { ...after, braked: true } }))
    && /asleep/.test(g(req, { ...ctx, body: { ...after, keeper: A(0) } })) && /read this round/.test(g({ ...req, body: P })));

  const clock = { t: 1_000_000 };
  const bd = creerTableauLiquidite({ maintenant: () => clock.t });
  let refused = null; try { bd.poser({ ...req, to: X }, { ...ctx, beneficiary: poor({ address: X }) }); } catch (e) { refused = e.message; }
  t('board: a refused request stores nothing', !!refused && bd.etat().length === 0 && bd.pour(A(0x9002)) === null);
  const e1 = bd.poser(req, ctx);
  t('board: a request is stored once per body (re-posting the same is the same entry), found by its vault', e1.etat === 'open' && bd.poser(req, ctx).id === e1.id && bd.pour(A(0x9002)).id === e1.id && bd.deCorps(R).id === e1.id && bd.etat().length === 1);
  const e2 = bd.poser({ ...req, vault: A(0x9001), i: 1 }, ctx);
  t('board: a new vault for the same body replaces the open request (at most one vault per body)', e2.id !== e1.id && bd.pour(A(0x9002)) === null && bd.pour(A(0x9001)).id === e2.id && bd.etat().length === 1);
  t('board: sold once included (a line for the feed), then a new post for that body keeps the sold entry (no second sale before the pull)',
    bd.vendu(A(0x9001), { id: e2.id, hash: '0x' + 'ab'.repeat(32), amountIn: 1103260n, usdc: 1_015_000n }) === true && bd.pour(A(0x9001)).etat === 'sold'
    && bd.poser(req, ctx).etat === 'sold' && bd.historique()[0].kind === 'liquiditySell' && bd.historique()[0].body === R && bd.historique()[0].amount === '1015000');
  t('board: a sale in flight (sent) blocks a second one; reverted -> open again; cleared while in flight -> the sale line is still written when included, then it goes',
    (() => { const c2 = { t: 5 }; const b2 = creerTableauLiquidite({ maintenant: () => c2.t }); const e = b2.poser(req, ctx);
      const sent = b2.envoye(A(0x9002), { id: e.id, hash: '0x01' }) && b2.pour(A(0x9002)).etat === 'sent' && b2.poser({ ...req, vault: A(0x9001), i: 1 }, ctx).etat === 'sent';
      const back = b2.rouvrir(A(0x9002), { id: e.id }) && b2.pour(A(0x9002)).etat === 'open';
      b2.envoye(A(0x9002), { id: e.id, hash: '0x02' }); b2.effacer(R);
      const kept = b2.pour(A(0x9002)) !== null && b2.vendu(A(0x9002), { id: e.id, hash: '0x02' }) === true && b2.pour(A(0x9002)) === null && b2.historique().length === 1;
      return sent && back && kept; })());
  t('board: effacer clears it; a sold entry not pulled expires after 6 h, an open one after 12 h', bd.effacer(R) === true && bd.pour(A(0x9001)) === null
    && (() => { bd.poser(req, ctx); clock.t += LIQ_TTL_MS + 1; return bd.pour(A(0x9002)) === null; })()
    && (() => { const e = bd.poser(req, ctx); bd.vendu(A(0x9002), { id: e.id, hash: '0x01' }); clock.t += LIQ_SOLD_TTL_MS + 1; return bd.pour(A(0x9002)) === null; })());
}

/* (C) agent-vault.js: the tag, the exit rule, the replay */
const STOCK = D.AGENT_VAULT_STOCKS[0];
const w64 = (n) => BigInt.asUintN(256, BigInt(n)).toString(16).padStart(64, '0');
const wa = (a) => a.slice(2).toLowerCase().padStart(64, '0');
const NOW = NOW_S * 1000;
const CLE = '0x' + '4b'.repeat(32), MOI = adresseDe(CLE).toLowerCase();   /* a TEST keeper key made here, holds nothing */
const BODY = R;
const F = A(0xf1), POOL = A(0x9001);
const VA = V.create2Address(F, V.saltOf(BODY, STOCK), '0x' + '11'.repeat(32));
const etatMot = (x = {}) => {
  const s = { status: 1, perTrade: 50e6, vol: 500e6, perDay: 37, stop: 1786, slip: 148, cd: 3600, rev: 3600, keeper: MOI, base: 4e6, usdc: 0, stock: 1e8, priced: 1, value: 4e6, twap: -12481,
    last: 0, lastDir: 1, today: 0, v24: 0, next: NOW_S - 10, count: 1, nextRev: NOW_S - 10, longPriced: 1, long: -12481, anchored: 1, anchor: -12481, ...x };
  return '0x' + [s.status, s.perTrade, s.vol, s.perDay, s.stop, s.slip, s.cd, s.rev].map(w64).join('') + wa(s.keeper) + [s.base, s.usdc, s.stock, s.priced, s.value, s.twap, s.last, s.lastDir, s.today, s.v24, s.next, s.count, s.nextRev, s.longPriced, s.long, s.anchored, s.anchor].map(w64).join('');
};
{
  const st = V.decodeState(etatMot());
  const inp = V.liquidityInput({ tick: 1, owner: BODY, stock: STOCK, row: { prix: 4, liq: 1e5, ch1: 0, ch24: 0, vol24: 0 }, achetable: false, st, cost: 4, nowSec: NOW_S, usdc: 1_000_000n, body: BODY });
  const h = V.decisionHash(inp), r = V.liquidityFromInput(inp), a = V.tradeArgs(r, inp, { nowSec: NOW_S }).args;
  t('agent-vault: a liquidity input is version 3, its decision hash starts with LIQ1 (0x4c495131); a hold / brain hash does not',
    V.isLiquidityInput(inp) && h.startsWith(V.LIQ_TAG) && V.isLiquidityHash(h) && h.length === 66 && !V.isLiquidityHash(V.decisionHash({ ...inp, v: 2, strategy: 'hold' })));
  t('agent-vault: the sale is sized at the request + 1.5 % of value (1.015 USDC at 4.00 = 0.25375 share, floored), a SELL', !!a && a.buy === false && a.amountIn === 25_374_999n, j(a));   /* float floor of 25 375 000 */
  t('agent-vault: LIQ_SELL_BPS is the same in spore.js and agent-vault.js', BigInt(V.LIQ_SELL_BPS_VAULT) === S.LIQ_SELL_BPS);
  t('agent-vault: the replay says MATCH for the liquidity sale, MISMATCH for another amount or a forged request',
    V.verifyTrade({ buy: false, amountIn: a.amountIn, decisionHash: h }, { input: inp }).verdict === 'MATCH' && V.verifyTrade({ buy: false, amountIn: a.amountIn + 1n, decisionHash: h }, { input: inp }).verdict === 'MISMATCH'
    && V.verifyTrade({ buy: false, amountIn: a.amountIn, decisionHash: h }, { input: { ...inp, liqUsdc: '2000000' } }).verdict === 'MISMATCH');
  t('agent-vault: never more than it holds', V.tradeArgs(V.liquidityFromInput({ ...inp, held: '25000000' }), { ...inp, held: '25000000' }, { nowSec: NOW_S }).args?.amountIn === 25_000_000n);
  const ses = (hs) => ({ lastStart: { blockNumber: 1, logIndex: 0 }, trades: [{ buy: true, blockNumber: 2, logIndex: 0, decisionHash: '0x' + '00'.repeat(32) }, ...hs.map((x, k) => ({ buy: false, blockNumber: 3 + k, logIndex: 0, decisionHash: x }))] });
  t('agent-vault: a sale for cash (LIQ1 hash) does NOT start the HOLD rule\'s full exit; an ordinary sale still does', V.soldSinceStart(ses([h])) === false && V.soldSinceStart(ses(['0x' + '12'.repeat(32)])) === true && V.soldSinceStart(ses([h, '0x' + '12'.repeat(32)])) === true);
}

/* (D) keeper-agentvault.js on a fake chain */
{
  const prix = 4;   /* the row price = the vault's own value / stock (4.00 a share) */
  function chaine(etat, logs = []) {
    const c = { envoyes: [], etat };
    c.rpc = async (m, p) => {
      if (m === 'eth_chainId') return '0x2105';
      if (m === 'eth_blockNumber') return '0x64';
      if (m === 'eth_getBalance') return '0x' + (10n ** 16n).toString(16);
      if (m === 'eth_getLogs') { const q = p[0]; if (q.address === F) return [{ address: F, topics: [V.TOPIC.VaultCreated, '0x' + wa(BODY), '0x' + wa(STOCK)], data: '0x' + wa(VA) + wa(POOL), blockNumber: '0x10', logIndex: '0x0', transactionHash: '0x' + '01'.repeat(32) }]; return logs; }
      if (m === 'eth_call') { const { to, data, from } = p[0]; if (to === F && data === V.SEL.KEEPER) return '0x' + wa(MOI); if (to === VA && data === V.SEL.state) return c.etat; if (from === MOI && to === VA) return '0x' + w64(1); throw new Error('unexpected eth_call'); }
      if (m === 'eth_estimateGas') return '0x30000';
      if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + NOW_S.toString(16), baseFeePerGas: '0x1000000' };
      if (m === 'eth_maxPriorityFeePerGas') return '0x1';
      if (m === 'eth_getTransactionCount') return '0x7';
      if (m === 'eth_sendRawTransaction') { c.envoyes.push(p[0]); return '0x'; }
      if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
      throw new Error('unexpected ' + m);
    };
    return c;
  }
  const ctxB = { body: body({ address: BODY, vaults: [{ ...vault(0), address: VA }] }), beneficiary: poor(), spores: new Set([BODY, P]) };
  const reqB = { body: BODY, vault: VA, i: 0, usdc: 1_000_000n, need: 632_000n, cap: 1_050_000n, to: P, reason: 'breedHelp' };
  const run = async ({ etat = {}, dem = reqB, board = null, regle = null, logs = [], prixRow = null } = {}) => {
    const c = chaine(etatMot(etat), logs);
    const bd = board || creerTableauLiquidite({ maintenant: () => NOW });
    if (dem && !board) { try { bd.poser(dem, ctxB); } catch (_) { /* the test injects raw entries below when needed */ } }
    const dits = [];
    const k = K.creerKeeperAgentVault({ cle: CLE, factory: F, index: K.creerIndexAgentVault({ factory: F, factoryBlock: 16, pas: 999 }), rpc: c.rpc, maintenant: () => NOW, journal: (x) => dits.push(x),
      marche: async () => ({ lignes: [{ adr: STOCK, sym: 'X', prix: prixRow ?? prix, liq: 1e5, ch1: 0, ch24: 0, vol24: 0, agent: false }], achetables: new Set([STOCK]) }),
      strategie: regle ? () => regle : null, liquidite: bd });
    const r1 = await k.tour();
    const tx = c.envoyes.map((raw) => parseTx(raw)), d = tx.length ? tx[0].data.toLowerCase() : '';
    const h = d ? '0x' + d.slice(266, 330) : null;
    return { k, c, bd, r1, tx, d, h, rec: h ? k.decision(h) : null, buy: d ? BigInt('0x' + d.slice(10, 74)) : null, amountIn: d ? BigInt('0x' + d.slice(74, 138)) : null, dits };
  };
  const a = await run();
  t('vault keeper: its OWN Spore\'s request -> ONE trade(sell) of 0.25375 share (1.015 USDC at 4.00), LIQ1 decision hash, a v3 record that replays MATCH',
    a.tx.length === 1 && a.tx[0].to.toLowerCase() === VA && a.buy === 0n && a.amountIn === 25_374_999n && V.isLiquidityHash(a.h) && !!a.rec && a.rec.input.v === 3
    && V.verifyTrade({ buy: false, amountIn: a.amountIn, decisionHash: a.h }, a.rec).verdict === 'MATCH' && a.k.etat().compteurs.ventesLiquidite === 1, j({ n: a.tx.length, r: a.r1, h: a.h, amt: a.amountIn }));
  await a.k.tour();
  t('vault keeper: once included the board says sold (the feed gets "sold ... to free cash")', a.bd.pour(VA).etat === 'sold' && /sold 1\.01 USDC of a stock to free cash/.test(feedLine(a.bd.historique()[0], (x) => x.slice(0, 6))), j(a.bd.etat()));
  /* a request from ANOTHER body on this vault (forged straight into a board that skips the guard): refused by the vault keeper itself */
  const raw = (o) => ({ pour: (v) => (v === VA ? { id: 9, etat: 'open', body: BODY, vault: VA, i: 0, usdc: 1_000_000n, need: 632_000n, cap: 1_050_000n, ...o } : null), vendu: () => true });
  const b = await run({ board: raw({ body: X }) });
  t('vault keeper: a request naming another body than the vault\'s owner: no trade, counted as refused', b.tx.length === 0 && b.k.etat().compteurs.liquiditeRefusee === 1, j(b.r1));
  const c2 = await run({ board: raw({ cap: 5_000_000n }) });
  t('vault keeper: an unbounded cap (5.00 for a 0.632 need): no trade', c2.tx.length === 0 && c2.k.etat().compteurs.liquiditeRefusee === 1);
  const c3 = await run({ board: raw({ usdc: 1_100_000n }) });
  t('vault keeper: a request whose sale (1.1165) is above its cap (1.05): no trade', c3.tx.length === 0 && c3.k.etat().compteurs.liquiditeRefusee === 1, j(c3.r1));
  const d1 = await run({ etat: { nextRev: NOW_S + 3600 } });
  t('vault keeper: before the vault\'s reverse delay (last trade a buy): it waits, no trade', d1.tx.length === 0 && /a sale for its Spore is allowed at/.test(d1.r1.pourquoi), j(d1.r1));
  const e1 = await run({ dem: null, board: raw({ etat: 'sold' }), etat: { usdc: 50e6, stock: 0, value: 50e6, lastDir: 2, count: 2 }, regle: { strategy: 'hold', sellLossPct: 8, takeProfitPct: 9, at: NOW - 1000, message: 'm', signature: '0x' } });
  t('vault keeper: while its USDC is held for its Spore (sold, not pulled), the HOLD rule does not buy with it', e1.tx.length === 0 && /held for its Spore/.test(e1.r1.pourquoi), j(e1.r1));
  const e2 = await run({ dem: null, etat: { usdc: 50e6, stock: 0, value: 50e6, lastDir: 2, count: 2 }, regle: { strategy: 'hold', sellLossPct: 8, takeProfitPct: 9, at: NOW - 1000, message: 'm', signature: '0x' } });
  t('vault keeper: no request: the HOLD rule runs as before (it buys)', e2.tx.length === 1 && e2.buy === 1n, j(e2.r1));

  /* ---- regressions of the independent review (scratch/review-wallet/review-wallet.test.mjs), each red on 5b196d8b ---- */
  /* F4: a market row 20x under the vault's own TWAP price would have sold the whole position: refused (> 3 % from the TWAP price) */
  const f4 = await run({ prixRow: 0.2 });
  const f4b = await run({ prixRow: 4.1 });   /* 2.5 % off: allowed */
  t('REVIEW F4: a market row 20x under the vault\'s TWAP price: no sale (refused); 2.5 % off: one bounded sale', f4.tx.length === 0 && f4.k.etat().compteurs.liquiditeRefusee === 1 && /more than 3 %/.test(f4.r1.pourquoi)
    && f4b.tx.length === 1 && f4b.buy === 0n, j({ a: f4.r1, b: f4b.r1 }));
  const f4c = await run({ etat: { stock: 0.5e8, value: 2e6, base: 2e6 } });   /* 2.00 USDC of stock: a 1.015 sale leaves 0.985 < 1 USDC */
  const f4d = await run({ board: raw({ usdc: 1_040_000n }), prixRow: 4.115 });   /* 2.9 % over the TWAP price: worth 1.0249 at TWAP (<= cap), 1.0556 at the row price (> cap) */
  t('REVIEW F4: the bound still holds at the row price too (a sale worth 1.0556 at the row, 1.026 at TWAP, cap 1.05): no trade', f4d.tx.length === 0 && /above its cap/.test(f4d.r1.pourquoi), j(f4d.r1));
  t('REVIEW F4: a sale that would leave under 1 USDC of stock (valued at the TWAP): refused', f4c.tx.length === 0 && /under 1 USDC of stock/.test(f4c.r1.pourquoi), j(f4c.r1));
  /* MEDIUM: after a restart (empty board) the vault's own last trade, a LIQ1 sale < 24 h ago, stops a HOLD buy */
  const liqH = V.LIQ_TAG + '00'.repeat(28);
  const traded = (bn, h) => ({ address: VA, topics: [V.TOPIC.Traded], data: '0x' + w64(0) + w64(25_000_000) + w64(1_000_000) + w64(-12481) + w64(-12470) + w64(-12480) + w64(-12481) + w64(500) + w64(3e6) + h.slice(2),
    blockNumber: '0x' + bn.toString(16), logIndex: '0x0', transactionHash: '0x' + bn.toString(16).padStart(64, '0') });
  const started = (bn) => ({ address: VA, topics: [V.TOPIC.Started], data: '0x' + w64(4e6) + w64(-12481), blockNumber: '0x' + bn.toString(16), logIndex: '0x0', transactionHash: '0x' + bn.toString(16).padStart(64, '0') });
  const regle = { strategy: 'hold', sellLossPct: 8, takeProfitPct: 9, at: NOW - 1000, message: 'm', signature: '0x' };
  const held = { usdc: 50e6, stock: 0, value: 50e6, lastDir: 2, count: 2, last: NOW_S - 3600 };
  const m1 = await run({ dem: null, etat: held, regle, logs: [started(20), traded(30, liqH)] });
  const m2 = await run({ dem: null, etat: { ...held, last: NOW_S - 86401 }, regle, logs: [started(20), traded(30, liqH)] });
  t('REVIEW MEDIUM: board forgotten (restart): its last trade a LIQ1 sale 1 h ago -> no HOLD buy; 24 h later -> it buys again', m1.tx.length === 0 && /no buy for 24 h/.test(m1.r1.pourquoi) && m2.tx.length === 1 && m2.buy === 1n, j({ a: m1.r1, b: m2.r1 }));
  /* LOW: a sale its simulation refuses counts; the 2nd refusal drops the request (and the vault cools down) */
  const bdL = creerTableauLiquidite({ maintenant: () => NOW });
  bdL.poser(reqB, ctxB);
  const sim = { refus: true };
  const cR = chaine(etatMot({}));
  const rpcR = async (m, p) => { if (m === 'eth_call' && p[0].from === MOI && p[0].to === VA && sim.refus) throw Object.assign(new Error('execution reverted'), { data: '0x12345678' }); return cR.rpc(m, p); };
  const mkK = () => K.creerKeeperAgentVault({ cle: CLE, factory: F, index: K.creerIndexAgentVault({ factory: F, factoryBlock: 16, pas: 999 }), rpc: rpcR, maintenant: () => NOW, journal: () => {},
    marche: async () => ({ lignes: [{ adr: STOCK, sym: 'X', prix, liq: 1e5, ch1: 0, ch24: 0, vol24: 0, agent: false }], achetables: new Set([STOCK]) }), liquidite: bdL });
  await mkK().tour(); const after1 = bdL.deCorps(BODY);
  await mkK().tour(); const after2 = bdL.deCorps(BODY);
  let cooled = null; try { bdL.poser(reqB, ctxB); } catch (e) { cooled = e.message; }
  t('REVIEW LOW: a refused sale counts; the 2nd drops the request; that body + vault then cools down (no re-post)', !!after1 && after1.essais === 1 && after2 === null && /recently/.test(String(cooled)), j({ after1, after2, cooled }));
}

/* ---- regressions of the independent review, pure half ---- */
{
  const big = (k, o = {}) => vault(k, { valueAtTwap: 15_000_000n, base: 15_000_000n, ...o });
  const meF = (o = {}) => ({ address: R, owners: [PERSON], keeper: KEEP, dna: 7n, commitBlock: 1, pickCount: 3, grownCount: 3, picks: [1, 2, 3], temperament: 1, asleep: false, braked: false,
    principal: 40_000_000n, cash: 7_500_000n, breedLeft: 1, breedMaxUsdc: 7_500_000n, weightsBps: [3333, 3333, 3334], pullDay: BigInt(TODAY), pulledToday: 0n,
    vaults: [big(0, { usdcBalance: 4_000_000n }), big(1), big(2)], ...o });
  const sibF = { address: P, owners: [PERSON], keeper: KEEP, dna: 9n, asleep: true, braked: false, principal: 10_000_000n, cash: 0n, breedLeft: 0, breedMaxUsdc: 0n, picks: [4], vaults: [vault(10, { valueAtTwap: 3_000_000n, base: 3_000_000n })] };
  /* F1b: the keeper's own order (cashWant -> cashHold, decideBody, gifts with the planned room, cash plan), 12 rounds, bets on */
  let b = meF({ betAdmitted: true, betPerBet: 100_000n }), sib = { ...sibF }, pu = { address: A(0xee01), balance: 0n, familyBudget: 10_000_000n, fundCap: 10_100_000n, familyDay: BigInt(TODAY), familyToday: 0n };
  let pulled = 0n, fed = 0n, given = 0n, freed = false; const log = [];
  const applyV = (me, d) => { const vs = me.vaults.map((x) => ({ ...x })); if (d.kind === 'pull') { vs[d.i].usdcBalance -= d.amount; vs[d.i].valueAtTwap -= d.amount; vs[d.i].base -= d.amount; return { ...me, cash: me.cash + d.amount, pulledToday: me.pulledToday + d.amount, vaults: vs }; }
    if (d.kind === 'feed') { vs[d.i].usdcBalance += d.amount; vs[d.i].valueAtTwap += d.amount; vs[d.i].base += d.amount; return { ...me, cash: me.cash - d.amount, vaults: vs }; } return me; };
  for (let k = 0; k < 12; k++) {
    const bl = S.familyBudgetLeft(pu, NOW_S);
    const want = S.cashWant(b, [sib], { budgetLeft: bl, purse: pu, nowS: NOW_S });
    const e = { ...b, cashHold: want ? want.needCash : undefined, cashHoldForBreed: !!(want && want.forBreed), cashFreedToday: freed };
    let d = S.decideBody(e, 10 ** 9, NOW_S), step = '1';
    if (d.kind === 'none') { const room = want && want.planned && want.reason === 'family' ? S.giftRoom(e, pu, NOW_S, { keep: S.planGiftKeep(e, NOW_S) }) : null; d = S.decideFamily(e, [sib], { budgetLeft: bl, purse: pu, nowS: NOW_S, room }); step = '1b'; }
    if (d.kind === 'none' && want) { d = S.planCash(e, want.needCash, { nowS: NOW_S }); step = '1c'; if (d.kind === 'pull') freed = true; }
    log.push(step + ':' + d.kind + (d.amount !== undefined ? '(' + d.amount + ')' : ''));
    if (d.kind === 'pull') pulled += d.amount; if (d.kind === 'feed') fed += d.amount;
    if (d.kind === 'give') { given += d.amount; b = { ...b, cash: b.cash - d.amount }; sib = { ...sib, cash: sib.cash + d.amount }; pu = { ...pu, familyToday: pu.familyToday + d.amount }; } else b = applyV(b, d);
  }
  t('REVIEW F1b: no pull / feed churn: the freed cash is given, nothing is fed back the day it was freed (12 rounds, the keeper\'s order)', fed === 0n && given > 0n && pulled <= given + 1_000_000n,
    'pulled ' + pulled + ' fed ' + fed + ' given ' + given + ' | ' + log.join(' '));
  t('REVIEW F1b: decideBody never feeds nor buys back the day its cash was freed (cashFreedToday)', S.decideBody({ ...meF({ betAdmitted: true, betPerBet: 100_000n, breedLeft: 0, cash: 9_000_000n }) }, 10 ** 9, NOW_S).kind === 'feed'
    && S.decideBody({ ...meF({ betAdmitted: true, betPerBet: 100_000n, breedLeft: 0, cash: 9_000_000n }), cashFreedToday: true }, 10 ** 9, NOW_S).kind === 'none'
    && S.decideBody({ ...meF({ breedLeft: 0, cash: 9_000_000n }), cashFreedToday: true }, 10 ** 9, NOW_S).kind !== 'feed');
  t('REVIEW F1b: a FAMILY gift its cash allows now is returned (now: true): its cash is held, never fed back before the gift',
    (() => { const x = S.cashWant(meF({ breedLeft: 0, cash: 7_500_000n }), [sibF], { budgetLeft: 2_000_000n, purse: { address: A(0xee01), balance: 0n, familyBudget: 2_000_000n, fundCap: 2_100_000n, familyDay: BigInt(TODAY), familyToday: 0n }, nowS: NOW_S });
      return !!x && x.now === true && x.reason === 'family' && x.needCash >= x.amount; })());
  /* F2: the sale is sized for the gift's shortfall (+ its next bet / prediction), not the 7.5 breed allowance */
  const pf = { address: A(0xee01), balance: 0n, familyBudget: 2_000_000n, fundCap: 2_100_000n, familyDay: BigInt(TODAY), familyToday: 0n };
  const w2 = S.cashWant(meF({ cash: 0n, vaults: [big(0), big(1), big(2)] }), [sibF], { budgetLeft: 2_000_000n, purse: pf, nowS: NOW_S });
  const pl2 = w2 && S.planCash(meF({ cash: 0n, vaults: [big(0), big(1), big(2)] }), w2.needCash, { nowS: NOW_S });
  t('REVIEW F2: a 2.00 gift asks a sale of 2.06 (shortfall + 3 %), not 9.785 (the breed allowance is not sold for)', !!w2 && w2.planned === true && w2.needCash === 2_000_000n && pl2.kind === 'sell' && pl2.usdc === 2_060_000n, j({ w2, pl2 }));
  t('REVIEW F2: with that cash the gift goes (the planned room keeps only its next bet / prediction)', S.decideFamily(meF({ cash: 2_000_000n }), [sibF], { budgetLeft: 2_000_000n, purse: pf, nowS: NOW_S,
    room: S.giftRoom(meF({ cash: 2_000_000n }), pf, NOW_S, { keep: S.planGiftKeep(meF({ cash: 2_000_000n }), NOW_S) }) }).kind === 'give'
    && S.decideFamily(meF({ cash: 2_000_000n }), [sibF], { budgetLeft: 2_000_000n, purse: pf, nowS: NOW_S }).kind === 'none');
  /* F2b: cash freed today never funds a child with another person's Spore; the cash held for a gift is not a breed gift */
  const stranger = { ...sibF, address: A(0xc3), owners: [A(0x2222)], asleep: false, breedLeft: 1, breedMaxUsdc: 1_000_000n, cash: 1_000_000n, principal: 2_000_000n, dna: 7n, vaults: [vault(20, { valueAtTwap: 2_300_000n })] };
  const kin = { ...stranger, address: A(0xc4), owners: [PERSON] };
  t('REVIEW F2b: cash freed today: no child with a stranger\'s Spore, a child with its own person\'s still possible', S.choosePartner({ ...meF({ cash: 9_500_000n }), cashFreedToday: true }, [stranger]) === null
    && !!S.choosePartner({ ...meF({ cash: 9_500_000n }), cashFreedToday: true }, [kin]) && !!S.choosePartner(meF({ cash: 9_500_000n }), [stranger]));
  t('REVIEW F2b: the cash held for a family gift (cashHold) is not given to a child; a breed\'s own hold is', S.choosePartner({ ...meF({ cash: 1_500_000n }), cashHold: 1_000_000n }, [kin]) === null
    && !!S.choosePartner({ ...meF({ cash: 1_500_000n }), cashHold: 1_000_000n, cashHoldForBreed: true }, [kin]));
  /* F3: never sell from a vault whose proceeds could not be pulled (near its loss stop); the board cools a body + vault down after a sale */
  const near = vault(0, { valueAtTwap: 12_400_000n, base: 15_000_000n, stopLossBps: 2000 });
  const pn = S.planCash({ ...meF({ cash: 0n }), vaults: [near] }, 2_000_000n, { nowS: NOW_S });
  t('REVIEW F3: a vault 2.7 points above its stop is not sold from (its proceeds could not be pulled)', pn.kind === 'none', j(pn));
  const clock = { t: 1_000_000 };
  const bd = creerTableauLiquidite({ maintenant: () => clock.t, verifier: () => true });
  const rq = { body: R, vault: A(0x9000), i: 0, usdc: 2_060_000n, need: 2_000_000n, cap: 2_100_000n, to: R };
  const r1 = bd.poser(rq, {}); bd.envoye(A(0x9000), { id: r1.id, hash: '0x01' }); bd.vendu(A(0x9000), { id: r1.id, hash: '0x01' });
  bd.annuler(R);
  const keptSold = bd.pour(A(0x9000));
  clock.t += LIQ_SOLD_TTL_MS + 1;
  let again = null; try { bd.poser(rq, {}); } catch (e) { again = e.message; }
  clock.t += LIQ_COOLDOWN_MS + 1;
  const later = bd.poser(rq, {});
  t('REVIEW F3b / MEDIUM: a need gone keeps a SOLD entry (annuler drops only open ones); after it expires, no new sale on that vault for 24 h; then allowed',
    !!keptSold && keptSold.etat === 'sold' && /recently/.test(String(again)) && later.etat === 'open' && later.id !== r1.id, j({ keptSold, again, later }));
  const id1 = bd.poser({ ...rq, vault: A(0x9001), i: 1 }, {}).id, id2 = bd.poser({ ...rq, vault: A(0x9001), i: 1, usdc: 2_100_000n, need: 2_040_000n, cap: 2_142_000n }, {});
  t('REVIEW LOW: a request whose amount changes keeps its id (the vault keeper is not re-armed every round)', id2.id === id1 && id2.usdc === 2_100_000n);
  /* F5 */
  const st = V.decodeState(etatMot({ stock: 1e7, value: 20e6 }));
  const inp = V.liquidityInput({ tick: 1, owner: R, stock: STOCK, row: { prix: 200 }, achetable: false, st, cost: 20, nowSec: NOW_S, usdc: 1_030_000n, body: R });
  const a5 = V.tradeArgs(V.liquidityFromInput(inp), inp, { nowSec: NOW_S }).args, h5 = V.decisionHash(inp);
  t('REVIEW F5: the replay of a liquidity sale also checks its minimum received when the trade carries it', V.verifyTrade({ decisionHash: h5, buy: false, amountIn: a5.amountIn, keeperMinOut: 1n }, { input: inp }).verdict === 'MISMATCH'
    && V.verifyTrade({ decisionHash: h5, buy: false, amountIn: a5.amountIn, keeperMinOut: a5.keeperMinOut }, { input: inp }).verdict === 'MATCH'
    && V.verifyTrade({ decisionHash: h5, buy: false, amountIn: a5.amountIn }, { input: inp }).verdict === 'MATCH');
}

/* (E) plain words for the family feed */
t('feed: "took ... out of a stock to free cash", "put ... back into a stock to buy back"', feedLine({ kind: 'cashPull', body: R, amount: '700000' }) === 'Spore ' + R + ' took 0.70 USDC out of a stock to free cash'
  && feedLine({ kind: 'buyBack', body: R, amount: '2000000' }) === 'Spore ' + R + ' put 2.00 USDC back into a stock to buy back');

/* (Z) 01/12 live: Spore 0x6df7 (principal 2.00, 0.9792 already pulled today) retried a 0.8967 dust pull every 2 min: PullCap(20800) */
{
  const live = (o = {}) => body({ principal: 2_000_000n, cash: 0n, breedMaxUsdc: 0n, pulledToday: 979_200n, betAdmitted: true, betPerBet: 100_000n,
    vaults: [vault(0, { usdcBalance: 896_700n, stockBalance: 0n, valueAtTwap: 896_700n, base: 896_700n }), vault(1, { valueAtTwap: 500_000n, base: 500_000n }), vault(2, { valueAtTwap: 500_000n, base: 500_000n })], ...o });
  const d0 = S.decideBody(live(), 100, NOW_S), d1 = S.decideBody(live({ pulledToday: 900_000n }), 100, NOW_S), d2 = S.decideBody(live({ pulledToday: 0n }), 100, NOW_S);
  t('pull cap: 0.0208 left today -> NO pull (it waits for tomorrow, said why)', d0.kind === 'none' && /pull cap/.test(d0.why), j(d0));
  t('pull cap: 0.10 left -> the pull is cut to 0.10', d1.kind === 'pull' && d1.amount === 100_000n && /pull cap/.test(d1.why), j(d1));
  t('pull cap: a new day (nothing pulled) -> the whole 0.8967', d2.kind === 'pull' && d2.amount === 896_700n, j(d2));
  t('pull cap: no pull decideBody returns is ever over the room left', [0n, 500_000n, 979_200n, 1_000_000n].every((pt) => { const d = S.decideBody(live({ pulledToday: pt }), 100, NOW_S); return d.kind !== 'pull' || d.amount <= S.pullRoomLeft(live({ pulledToday: pt }), NOW_S); }));
}

/* (Y) 01/12 live: the child's NVDA vault (0xe74c) after its first buy: 718,022 units (8 decimals) = 1.124 USDC + 0.193 cash */
{
  const nv = vault(2, { usdcBalance: 193_186n, stockBalance: 718_022n, valueAtTwap: 1_317_555n, base: 1_323_186n, tradeCount: 1n });
  t('holdsStock: 718,022 units worth 1.12 USDC hold stock (under the vault raw STOCK_DUST 1e6)', S.holdsStock(nv) && 718_022n < S.STOCK_DUST);
  t('holdsStock: no unit -> no; stock worth under 0.10 -> no; unpriced with any unit -> yes (never assumed empty)', !S.holdsStock(vault(0, { stockBalance: 0n }))
    && !S.holdsStock(vault(0, { stockBalance: 30_000n, usdcBalance: 1_000_000n, valueAtTwap: 1_050_000n })) && S.holdsStock(vault(0, { stockBalance: 1n, priced: false })));
  const small = body({ principal: 2_000_000n, cash: 0n, breedMaxUsdc: 0n, betAdmitted: false, betPerBet: 0n,
    vaults: [vault(0, { usdcBalance: 1_000_000n, stockBalance: 718_022n, valueAtTwap: 2_124_369n, base: 2_124_369n }), vault(1, { usdcBalance: 1_000_000n, stockBalance: 0n, valueAtTwap: 1_000_000n, base: 1_000_000n })] });
  const d = S.decideBody(small, 100, NOW_S);
  t('an adult whose holding is under 0.01 share is NOT "sold out" (no sleep): it holds 1.12 USDC of stock', d.kind !== 'sleep', j(d));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
