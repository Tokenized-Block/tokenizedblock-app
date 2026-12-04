/* test-spore-v14-20261129.mjs -- Spore v1.4 app side: the bet brain (decideBet), the claim brain (decideClaim), the keeper's guard for the
 *   three new sends (bet to a known Spore, claimFor to the game for a known Spore, flushFees to the factory), the wiring, and every new
 *   selector against the compiled ABIs (SporeBody / SporeFactory v1.4, PredictionMarketV2, VaultBuyGame, TblockPayRouter). Contract side:
 *   D:\tmp\forge-spore (v14.t.sol 15, V14.fork.t.sol: the Spore admitted on the LIVE game, 0.10 USDC YES on market 175; mutants 20/20).
 *   NE PROUVE PAS: a full keeper round on a node, the page, any edge of the bet rule (none is claimed). */
import { indexEol, finEol, incluEol } from './eol.mjs'; /* 2026-12-04: CRLF-proof anchors (test-tests-portables) */
import { readFileSync, existsSync } from 'node:fs';
import { decideBet, decideClaim, MIN_STAKE, BET_MIN_VALUE, genome, spData, SP_SEL } from './spore.js';
import { verifierEnvoiSpore } from './spore-keeper.js';
import { BORNES_DEFAUT } from './prediction-keeper.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const NOW = 1795981034, B = '0x' + 'b'.repeat(40), F = '0x' + 'f'.repeat(40), G = '0x2d61d09e1ea8bf9892c3ea038892348ffb6cc989', S1 = '0x' + '1'.repeat(40), S2 = '0x' + '2'.repeat(40);
/* two DNAs, one that follows the mood (weather >= 0.5) and one that goes against it, found by reading genome() itself */
let FOL = null, AGA = null; for (let i = 1n; i < 400n && (FOL === null || AGA === null); i++) { const d = i * 0x1234567890abcdef1234567890abcdefn * 977n; if (genome(d).weather >= 0.5) FOL = FOL ?? d; else AGA = AGA ?? d; }
const body = (o = {}) => ({ address: B, dna: FOL, asleep: false, grownCount: 3, pickCount: 3, cash: 6_000_000n, betAdmitted: true, betPerBet: 1_000_000n, betGame: G,
  vaults: [{ stock: S1 }, { stock: S2 }], ...o });
const assets = new Map([[S1, 0], [S2, 8]]);
const mk = (id, asset, strike, betting = true) => ({ id, asset, betting, raw: { strike: String(strike) } });
const markets = [mk(170, 3, 100e8), mk(175, 0, 300e8), mk(176, 8, 400e8)];
const prices = new Map([[0, 310e8], [3, 90e8], [8, 390e8]]);

/* (A) the bet brain */
const d0 = decideBet(body(), { nowS: NOW, markets, prices, assets, staked: new Set() });
t('its OWN stocks first (asset 0 or 8 before asset 3), lowest id among them: market 175', d0.kind === 'bet' && d0.id === 175, JSON.stringify(d0, (k, v) => typeof v === 'bigint' ? String(v) : v));
t('follows the mood: price 310 above the line 300 -> YES (0); the minimum stake 0.10 USDC', d0.side === 0 && d0.amount === MIN_STAKE && MIN_STAKE === 100000n);
t('goes against the mood (weather < 0.5): same market -> NO (1)', decideBet(body({ dna: AGA }), { nowS: NOW, markets, prices, assets, staked: new Set() }).side === 1);
t('already staked in 175 -> its other own stock (176, price 390 under 400: follows -> NO)', (() => { const d = decideBet(body(), { nowS: NOW, markets, prices, assets, staked: new Set([175]) }); return d.id === 176 && d.side === 1; })());
t('own stocks all staked -> any asset of the game (170, TSLA-like: Phil 29/11)', decideBet(body(), { nowS: NOW, markets, prices, assets, staked: new Set([175, 176]) }).id === 170);
/* 2026-12-02: opponents and family */
{ const A1 = '0x' + '91'.repeat(20), KIN = '0x' + '92'.repeat(20), mk2 = (id, a, s, k) => ({ ...mk(id, a, s), kindIdx: k }), o = (mises, ms) => decideBet(body(), { nowS: NOW, markets: ms, prices, assets, staked: new Set(), mises, kin: new Set([KIN]) });
  const s175 = decideBet(body(), { nowS: NOW, markets: [mk2(175, 0, 300e8, 1)], prices, assets, staked: new Set() }).side, row = (id, side, agent, owner = agent) => ({ id: String(id), side, agent, owner, amount: '0.10' });
  const ms = markets.map((m) => ({ ...m, kindIdx: 1 })), d = o([row(170, decideBet(body(), { nowS: NOW, markets: ms.filter((m) => m.id === 170), prices, assets, staked: new Set() }).side ^ 1, A1)], ms);
  t('a market with an outside opponent comes first, even on another stock', d.id === 170 && /other side/.test(d.why), JSON.stringify(d, (k, v) => typeof v === 'bigint' ? String(v) : v));
  t('never against its own family, by agent or by owner', o([row(175, s175 ^ 1, KIN)], [mk2(175, 0, 300e8, 1)]).kind === 'none' && o([row(175, s175 ^ 1, A1, KIN)], [mk2(175, 0, 300e8, 1)]).kind === 'none');
  t('an Hourly with nobody in front: skipped; with an outsider in front: taken; an outsider on ITS side is no opponent', o([], [mk2(175, 0, 300e8, 0)]).kind === 'none' && o([row(175, s175 ^ 1, A1)], [mk2(175, 0, 300e8, 0)]).kind === 'bet' && o([row(175, s175, A1)], [mk2(175, 0, 300e8, 0)]).kind === 'none');
  t('an empty Daily / Weekly is still opened (there is time for somebody to come)', o([], [mk2(175, 0, 300e8, 1)]).kind === 'bet'); }
t('no price read for a market -> never bets on it', decideBet(body(), { nowS: NOW, markets: [mk(175, 0, 300e8)], prices: new Map(), assets, staked: new Set() }).kind === 'none');
t('betting closed -> none', decideBet(body(), { nowS: NOW, markets: [mk(175, 0, 300e8, false)], prices, assets, staked: new Set() }).kind === 'none');
t('not admitted / asleep / not revealed / still growing / per-bet cap under the minimum / no cash: none',
  [{ betAdmitted: false }, { asleep: true }, { dna: 0n }, { grownCount: 2 }, { betPerBet: 99_999n }, { cash: 99_999n }].every((o) => decideBet(body(o), { nowS: NOW, markets, prices, assets, staked: new Set() }).kind === 'none'));
/* 2026-12-04 (Phil: lose as little as possible; 0x4f32, 1.58 USDC, paid 0.094 of gas in a day): under 5 USDC, no bet at all */
{ const bet = (o) => decideBet(body(o), { nowS: NOW, markets, prices, assets, staked: new Set() });
  t('under 5 USDC (cash + vaults + open bets): no bet, says why; at 5: bets', BET_MIN_VALUE === 5_000_000n && bet({ cash: 4_999_999n }).kind === 'none' && /under 5 USDC/.test(bet({ cash: 4_999_999n }).why)
    && bet({ cash: 5_000_000n }).kind === 'bet' && bet({ cash: 4_400_000n, engaged: 600_000n }).kind === 'bet'
    && bet({ cash: 1_000_000n, vaults: [{ stock: S1, priced: true, valueAtTwap: 4_000_000n }] }).kind === 'bet'
    && bet({ cash: 1_000_000n, vaults: [{ stock: S1, priced: true, valueAtTwap: 3_999_999n }] }).kind === 'none');
  t('a vault holding stock with no price: its value is unknown, no bet', bet({ cash: 9_000_000n, vaults: [{ stock: S1, priced: false, stockBalance: 5n }] }).kind === 'none');
  const src = readFileSync('spore.js', 'utf8'), so = src.slice(src.indexOf('export function decideSoloOpen'), src.indexOf('export function decideSoloOpen') + 1200);
  t('solo bets follow the same 5 USDC floor', so.includes("if (tooSmallToBet(body)) return { kind: 'none', why: 'under 5 USDC it does not bet: it saves the network fees' };")); }
t('replayable: same inputs, same bet', JSON.stringify(decideBet(body(), { nowS: NOW, markets, prices, assets, staked: new Set() }), (k, v) => typeof v === 'bigint' ? String(v) : v) === JSON.stringify(d0, (k, v) => typeof v === 'bigint' ? String(v) : v));

/* (B) claims */
t('claims the first positive payout, none when all are 0', decideClaim(body(), { payouts: new Map([[170, 0n], [175, 230000n]]) }).id === 175 && decideClaim(body(), { payouts: new Map([[170, 0n]]) }).kind === 'none');

/* (B2) the honest test: the same starting basket, only held */
const { holdValue } = await import('./spore.js');
const LO = '0x0000000000000000000000000000000000000001', HI = '0xffffffffffffffffffffffffffffffffffffffff'; /* stock below / above USDC: token0 / token1 */
const hb = (vs, principal = 20_000_000n) => ({ principal, vaults: vs });
const up = 6931; /* 1.0001^6931 ~ 2.0 */
t('stock = token0 (address below USDC): tick up 6931 doubles its price -> 10 USDC held become ~20',
  Math.abs(Number(holdValue(hb([{ stock: LO, base0: 10_000_000n, anchor0: 0, twapTick: up, priced: true }], 10_000_000n))) - 20_000_000) < 2_000);
t('stock = token1 (address above USDC): the SAME tick move halves its price -> ~5', Math.abs(Number(holdValue(hb([{ stock: HI, base0: 10_000_000n, anchor0: 0, twapTick: up, priced: true }], 10_000_000n))) - 5_000_000) < 1_000);
t('USDC never put in a vault counts at par (principal 20, vaults started with 10, unchanged price -> 20)', holdValue(hb([{ stock: LO, base0: 10_000_000n, anchor0: 5, twapTick: 5, priced: true }])) === 20_000_000n);
t('one vault unpriced or its first start unread -> null (never a guess)', holdValue(hb([{ stock: LO, base0: 10_000_000n, anchor0: 0, twapTick: 0, priced: false }])) === null
  && holdValue(hb([{ stock: LO, base0: null, anchor0: null, twapTick: 0, priced: true }])) === null && holdValue(hb([])) === null);
const kp2 = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8');
t('the keeper reads each vault\'s FIRST Started (base0, anchor0 signed int24) from the body\'s birth block, and publishes held next to the value',
  kp2.includes("topics: [SP_TOPIC.Started]") && kp2.includes("BigInt.asIntN(24, BigInt('0x' + hex.slice(64, 128)))") && kp2.includes('held: (() => { const h = holdValue(e); return h === null ? null : String(h); })()')
  && kp2.includes('nes.set(low(s), Number(BigInt(l.blockNumber)))'));
const { SP_TOPIC } = await import('./spore.js');
const { topic } = await import('./keccak.js');
const avSrc = readFileSync('D:/tmp/forge-spore/contracts/AgentVault.sol', 'utf8');
t('Started topic = the AgentVault R7 source event Started(uint256 base, int24 anchorTick)', avSrc.includes('event Started(uint256 base, int24 anchorTick);') && SP_TOPIC.Started === topic('Started(uint256,int24)').toLowerCase());

/* (C) the guard */
const base = { chainId: 8453, value: 0n, gas: 900000n, maxFeePerGas: 1000000n };
const g = (tx, prevu, jeu = G) => { try { verifierEnvoiSpore({ ...base, ...tx }, { spores: new Set([B]), factory: F, chainId: 8453, bornes: { ...BORNES_DEFAUT, gasMaxParTx: 8000000 }, prevu, jeu }); return null; } catch (e) { return e.message; } };
t('bet exactly as planned to a known Spore: allowed; another side / amount / market: refused',
  g({ to: B, data: spData.bet(175, 0, 100000n) }, { kind: 'bet', body: B, id: 175, side: 0, amount: 100000n }) === null
  && g({ to: B, data: spData.bet(175, 1, 100000n) }, { kind: 'bet', body: B, id: 175, side: 0, amount: 100000n }) !== null
  && g({ to: B, data: spData.bet(175, 0, 900000n) }, { kind: 'bet', body: B, id: 175, side: 0, amount: 100000n }) !== null
  && g({ to: B, data: spData.bet(176, 0, 100000n) }, { kind: 'bet', body: B, id: 175, side: 0, amount: 100000n }) !== null);
t('claimFor only to the game, for a known Spore, as planned (never another better, never another contract)',
  g({ to: G, data: spData.claimFor(175, B) }, { kind: 'claim', body: B, id: 175 }) === null
  && g({ to: G, data: spData.claimFor(175, F) }, { kind: 'claim', body: F, id: 175 }) !== null
  && g({ to: F, data: spData.claimFor(175, B) }, { kind: 'claim', body: B, id: 175 }) !== null
  && g({ to: G, data: spData.claimFor(176, B) }, { kind: 'claim', body: B, id: 175 }) !== null
  && g({ to: G, data: spData.claimFor(175, B) }, { kind: 'claim', body: B, id: 175 }, null) !== null);
t('flushFees only to the factory with the planned minimum', g({ to: F, data: spData.flushFees(123n) }, { kind: 'flush', minOut: 123n }) === null
  && g({ to: F, data: spData.flushFees(1n) }, { kind: 'flush', minOut: 123n }) !== null && g({ to: B, data: spData.flushFees(123n) }, { kind: 'flush', minOut: 123n }) !== null);
t('setBetting is never the keeper\'s (only the owners enable or raise bets)', g({ to: B, data: spData.setBetting(1n, 1n) }, { kind: 'setBetting', body: B }) !== null
  && g({ to: B, data: spData.setBetting(1n, 1n) }, { kind: 'bet', body: B, id: 175, side: 0, amount: 100000n }) !== null);

/* (D) wiring */
const kp = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8'), srv = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('the keeper: an admitted bettor is read from the GAME (agents(body): owner = body, not stopped); flush minOut = simulated x 0.99, never under the router floor',
  kp.includes("if (adr(ag, 0) === low(b) && w(ag, 4) !== 1n) paris = { betAdmitted: true, betPerBet: w(ag, 2) ?? 0n, betGame: g, claimGame: g };") && kp.includes("if (adr(ag, 0) === low(b)) paris.claimGame = g;") && kp.includes("const reclameurs = etats.filter((e) => e.claimGame") && kp.includes('const minOut = (q * 99n) / 100n;') && kp.includes('if (minOut > 0n && minOut >= floor) {'));
t('the keeper bets only with a price read from the game itself (poolPriceAt ok word), and a stake read failure counts as "already staked"',
  kp.includes('if (w(r, 0) === 1n) prices.set(aId, w(r, 1));') && kp.includes('} catch (_) { staked.add(Number(m.id)); }'));
t('the server gives the keeper the game\'s BetPlaced list for claims', srv.includes('misesConnues: async () => { const s = await lecteurPrediction.read(); return s && s.ok && Array.isArray(s.bets) ? s.bets : null; } })'));

/* (D2) the page */
const pg = readFileSync(new URL('./spore-page.js', import.meta.url), 'utf8'), ht = readFileSync(new URL('./spore.html', import.meta.url), 'utf8');
t('page: v1.4 detected from the factory (MIN_DEPOSIT read; a v1.2 factory keeps the fixed price), the amount checked against ITS bounds, approve = exactly the amount, hatch(amount)',
  pg.includes('MIN = word(await call(FACTORY, SP_SEL.MIN_DEPOSIT));') && pg.includes('if (amt === null || (V14 && (amt < MIN || amt > MAX))) throw') && pg.includes("spData.approve(FACTORY, amt), 'Allow exactly '")
  && pg.includes('V14 ? spData.hatchAmount(amt) : spData.hatch()'));
t('page: the fee split is computed from FEE_BPS read on chain and said before signing', pg.includes("const fee = okA ? (a * FEEBPS) / 10000n : 0n;") && pg.includes("buys TBLOCK for the holders\\' vault, ' + usd(a - fee) + ' USDC becomes your Spore.'"));
t('page: bets box only on a v1.4 factory, steps signed by the owner (setBetting), honest copy (no edge, can lose, Off stops at once)',
  /* 2026-11-30: no menus; playBox (Start it / add 5 / pause) carries the same risk sentences (betBox(sp, true) returns them) */
  pg.includes('if (V14) c.append(playBox(sp));') && pg.includes('const risks = [...betBox(sp, true)') && pg.includes('if (risksOnly) return why;') /* 2026-12-01: product copy (Phil); the essentials must stay: experiment, can lose, pause, brake */
  && pg.includes('This is an experiment, not a proven strategy: you can lose the money it bets.') && pg.includes('Pause it anytime, or pull the brake to get everything back.'));
t('page: the held-basket comparison is shown only when the keeper read it (never a guess), with its approximation said', pg.includes('if (sp.held != null && !stopped(sp)) {') && pg.includes('approximate: prices as 30-min and 6-h averages, fees left out'));
/* 2026-12-01: Phil's braked Spore read "1 alive, 1 asleep" and "−100 % against the held basket": an emptied Spore is STOPPED */
{ const i0 = pg.indexOf('function stopped('), src = pg.slice(i0, indexEol(pg, '}\n', i0) + 1);
  const value = (sp) => { let v = BigInt(sp.cash || 0); for (const x of sp.vaults || []) v += BigInt(x.priced ? x.value : x.usdc || 0); return v; };
  const stopped = new Function('value', src + '; return stopped;')(value);
  const braked = { revealed: true, principal: '0', cash: '0', vaults: [{ priced: true, value: '0' }, { priced: true, value: '0' }] };
  t('page: a braked Spore (nothing in it nor its vaults) is stopped; one with any value, an egg, or principal left is not',
    stopped(braked) && !stopped({ ...braked, vaults: [{ priced: true, value: '1' }] }) && !stopped({ ...braked, revealed: false }) && !stopped({ ...braked, principal: '15000000' }) && !stopped({ ...braked, cash: '1' }));
  t('page: the colony line counts stopped Spores apart, and the card says Stopped instead of $0',
    pg.includes("(off ? ', ' + off + ' stopped' : '')") && pg.includes("stopped(sp) ? 'Stopped · empty'")); }
t('page: the bets rule is hidden unless the factory is v1.4; predictions are per 7 days in every word', ht.includes('<li id="ruleBets" hidden>') && pg.includes("$('#ruleBets').hidden = !V14;") && !/30 days/.test(pg.slice(pg.indexOf('function predictBox'), pg.indexOf('async function brakeFlow'))));

/* (D3) Phil 30/11: bets on by default, the owner chooses what to put in: while it bets, its cash is its bet pot */
const { decideBody } = await import('./spore.js');
const bb = { address: B, dna: 7n, commitBlock: 1, grownCount: 2, pickCount: 2, principal: 10_000_000n, asleep: false, cash: 5_000_000n, breedLeft: 0, breedMaxUsdc: 0n, weightsBps: [5000, 5000],
  vaults: [{ priced: true, valueAtTwap: 1_000_000n, usdcBalance: 2_000_000n, status: 1, tradeCount: 0n, stockBalance: 0n }, { priced: true, valueAtTwap: 9_000_000n, usdcBalance: 0n, status: 1, tradeCount: 0n, stockBalance: 0n }] };
/* 2026-12-01 (v1.7, Phil: "buy back at the right time"): bets on, the cash up to its pot target stays (bet pot); only the SURPLUS above it
 *   (here: 1.00 a bet -> a day of 5.00, capped at 30 % of 10 = 3.00) goes back to an underweight vault. Was: bets on, never fed at all. */
t('bets off: its spare cash is fed to an underweight vault; bets on: the cash up to its pot target stays, only the surplus is fed', decideBody(bb, 100, NOW).kind === 'feed'
  && decideBody({ ...bb, betAdmitted: true, betPerBet: 1_000_000n, cash: 3_000_000n }, 100, NOW).kind === 'none'
  && (() => { const d = decideBody({ ...bb, betAdmitted: true, betPerBet: 1_000_000n }, 100, NOW); return d.kind === 'feed' && d.amount === 2_000_000n && d.buyBack === true; })());
t('bets on: it still hibernates and grows (only the rebalance is off)', decideBody({ ...bb, betAdmitted: true, grownCount: 1 }, 100, NOW).kind === 'grow');
/* (D5) 2026-12-01: the cash-reserve trait (derived from sellLoss + patience), 10 % to 30 %, handed to the vault's HOLD rule */
{
  const { genome, sporeHoldRuleFromGenome } = await import('./spore.js');
  const allOnes = (1n << 256n) - 1n, cautious = (0n << 240n) | (0xffffn << 192n); /* sellLoss 0, patience 1 */
  const gs = [genome(1n), genome(allOnes), genome(cautious), genome(7n ** 90n)];
  t('cashReserveBps is always 1000..3000; the most cautious genome keeps 3000, sellLoss 1 + patience 0 keeps the least', gs.every((g) => g.cashReserveBps >= 1000 && g.cashReserveBps <= 3000)
    && genome(cautious).cashReserveBps === 3000, gs.map((g) => g.cashReserveBps).join(','));
  t('the vault rule carries it as keepBps', sporeHoldRuleFromGenome(genome(cautious)).keepBps === 3000);
}
/* (D4) 2026-11-30 (Phil: Start it free): an empty pot is filled from the Spore's OWN idle vault USDC, within POT_SHARE_BPS of what was put in */
{
  const play = { ...bb, cash: 0n, principal: 13_500_000n, betAdmitted: true, betPerBet: 100_000n, solo: { perBet: 1_300_000n, perDay: 3_900_000n },
    vaults: [{ priced: true, valueAtTwap: 4_000_000n, usdcBalance: 4_000_000n, status: 1, tradeCount: 0n, stockBalance: 0n }, { priced: true, valueAtTwap: 9_500_000n, usdcBalance: 9_500_000n, status: 1, tradeCount: 1n, stockBalance: 0n }] };
  /* 2026-12-02: the same two vaults before their first buy: only the genome's reserve (10 to 30 %) of the richest may be pulled */
  { const d0 = decideBody({ ...play, vaults: play.vaults.map((v) => ({ ...v, tradeCount: 0n })) }, 100, NOW);
    const w0 = (play.weightsBps || [])[1], keep = BigInt(genome(play.dna, 1).cashReserveBps), first = (i) => (play.principal * BigInt((play.weightsBps || [])[i] ?? 0) * (10000n - keep)) / 100000000n;
    t('vaults that never bought: the refill takes only what one holds above its planned first buy', d0.kind !== 'pull' || d0.amount <= play.vaults[d0.i].usdcBalance - first(d0.i), String(d0.amount) + ' ' + w0);
    const plan = [first(0), first(1)], at = decideBody({ ...play, vaults: play.vaults.map((v, i) => ({ ...v, tradeCount: 0n, usdcBalance: plan[i], valueAtTwap: plan[i] })) }, 100, NOW);
    t('taken once: a vault holding exactly its planned first buy gives nothing, round after round', plan.every((x) => x >= 1_000_000n) && at.kind !== 'pull', String(at.kind) + ' ' + String(at.amount)); }
  const d = decideBody(play, 100, NOW);
  t('empty pot, bets + solo on: pulls from the vault with the most idle USDC, 30 % of 13.50 = 4.05 (under a day of caps 4.40)', d.kind === 'pull' && d.i === 1 && d.amount === 4_050_000n, JSON.stringify(d, (k, v) => typeof v === 'bigint' ? String(v) : v));
  t('a pot that pays one bet: nothing pulled', decideBody({ ...play, cash: 1_300_000n }, 100, NOW).kind === 'none');
  t('only a stopped vault holds USDC: nothing pulled (an owner refills a stopped vault)', decideBody({ ...play, vaults: [{ ...play.vaults[0], usdcBalance: 0n }, { ...play.vaults[1], status: 3 }] }, 100, NOW).kind === 'none');
  t('vaults all in stock: none, says so', /no idle USDC/.test(decideBody({ ...play, vaults: play.vaults.map((v) => ({ ...v, usdcBalance: 0n })) }, 100, NOW).why));
  /* 01/12 (Phil's 3 USDC Spore stood still): its 30 % cannot pay one solo bet, but its 0.10 bets can still be paid: it pulls a day of
   *   those (0.50), never for the solo bet it can never reach; with no 0.10 bets on, nothing */
  t('a small Spore whose 30 % cannot pay one solo bet: pulls a day of its 0.10 bets (0.50), not for the solo; solo only: nothing',
    (() => { const d = decideBody({ ...play, principal: 3_000_000n }, 100, NOW); return d.kind === 'pull' && d.amount === 500_000n; })()
    && decideBody({ ...play, principal: 3_000_000n, betAdmitted: false, betPerBet: 0n }, 100, NOW).kind === 'none');
  /* 01/12: a vault with no stock and under the 1 USDC trade floor can never trade: its USDC goes to the bet pot (0.10 bets) */
  { const dv = (u) => ({ priced: true, valueAtTwap: u, usdcBalance: u, status: 1, tradeCount: 0n, stockBalance: 0n });
    const dust = (cash) => decideBody({ ...play, principal: 3_000_000n, cash, vaults: [dv(1_120_000n), dv(900_000n), dv(980_000n)] }, 100, NOW), d = dust(600_000n), full = dust(2_000_000n);
    t('dust vaults (0.90, 0.98, no stock): the richest dust goes to the bet pot when no surplus can fill a vault; with a surplus (2.00, pot target 0.50) a vault is FED instead (2026-12-02); a vault holding stock is not dust',
      d.kind === 'pull' && d.i === 2 && d.amount === 980_000n && full.kind === 'feed' && full.amount >= 1_000_000n
      /* v1.7: that cash (2.00) is above its pot target (0.50): the surplus may be fed back (buy back), but nothing is PULLED from it */
      && decideBody({ ...play, principal: 3_000_000n, cash: 2_000_000n, vaults: [dv(1_120_000n), { ...dv(900_000n), stockBalance: 5_000_000n, valueAtTwap: 8_400_000n }] }, 100, NOW).kind !== 'pull'); }
  t('bets only (0.10 a bet): pulls a day of bets, 0.50 (a pull is a withdraw: no 1 USDC trade minimum)', decideBody({ ...play, solo: null }, 100, NOW).amount === 500_000n);
  /* the real case on the fork (2026-12-01): 15 USDC in 4 vaults, reserves 0.73 / 0.60 / 0.45 / 0.87 USDC, each under 1 USDC */
  const small = { ...play, vaults: [731_400n, 601_800n, 445_850n, 870_950n].map((u) => ({ priced: true, valueAtTwap: 3_000_000n, usdcBalance: u, status: 1, tradeCount: 1n, stockBalance: 5_000_000n })) };
  const d1 = decideBody(small, 100, NOW);
  t('small reserves (each < 1 USDC): pulls the richest one (0.87 from vault 3), the reserves together pay one 1.30 bet', d1.kind === 'pull' && d1.i === 3 && d1.amount === 870_950n, JSON.stringify(d1, (k, v) => typeof v === 'bigint' ? String(v) : v));
  t('next round, 0.87 in the pot: pulls the next reserve (0.73 from vault 0)', (() => { const d2 = decideBody({ ...small, cash: 870_950n, vaults: small.vaults.map((v, i) => i === 3 ? { ...v, usdcBalance: 0n } : v) }, 100, NOW); return d2.kind === 'pull' && d2.i === 0; })());
  t('crumbs only (under 0.10 each): nothing pulled', decideBody({ ...small, vaults: small.vaults.map((v) => ({ ...v, usdcBalance: 90_000n })) }, 100, NOW).kind === 'none');
}
t('page: the recommended bet step is preselected when off; the bet pot shown and filled by the owner (exact approve, topUp)',
  pg.includes("if (sp.betAdmitted ? b === per : i === 1) o.selected = true;") && pg.includes("spData.approve(sp.address, raw), 'Allow exactly '") && pg.includes('spData.topUp(raw)')
  /* 2026-11-30: the pot refills from its own vaults; the copy must say it (and must no longer claim the vaults are never used) */
  && pg.includes('your Spore refills it from its own funds, never more than 30 % of what you put in at a time') && !pg.includes('Its stock vaults are never used for bets')
  && ht.includes('It pays from a small pot it refills by itself, never more than 30 % of what you put in at a time.'));

{ const BD = JSON.parse(readFileSync('D:/tmp/forge-spore/out/Spore.sol/SporeBody.json', 'utf8')).methodIdentifiers; t('topUp(uint256) = the compiled SporeBody ABI', SP_SEL.topUp === '0x' + BD['topUp(uint256)']); }

/* (E) selectors */
const J = (p) => existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')).methodIdentifiers : null;
const GM = J('D:/tmp/forge-prediction-v2/out/PredictionMarketV2.sol/PredictionMarketV2.json'), VB = J('D:/tmp/forge-payrouter/out/VaultBuyGame.sol/VaultBuyGame.json'), RT = J('D:/tmp/forge-payrouter/out/TblockPayRouter.sol/TblockPayRouter.json');
t('game selectors = the compiled PredictionMarketV2 (agents, payoutOf, stakeOf, poolPriceAt, claimFor)', !!GM && ['agents(address)', 'payoutOf(uint256,address)', 'stakeOf(uint256,address)', 'poolPriceAt(uint256,uint256)', 'claimFor(uint256,address)']
  .every((s) => Object.values(SP_SEL).includes('0x' + GM[s])));
t('fee game / router selectors = the compiled VaultBuyGame and TblockPayRouter (PRICE_USDC, ROUTER, USDC_SPLIT, minOutFloor)', !!VB && !!RT && SP_SEL.PRICE_USDC === '0x' + VB['PRICE_USDC()'] && SP_SEL.ROUTER === '0x' + VB['ROUTER()']
  && SP_SEL.USDC_SPLIT === '0x' + VB['USDC_SPLIT()'] && SP_SEL.minOutFloor === '0x' + RT['minOutFloor(uint256)']);

/* 2026-12-01 (Phil: "New limb: , fast!", "Pulling out of ."): a line never has an empty stock */
{ const sv = readFileSync('serveur-web.js', 'utf8'), kp = readFileSync('spore-keeper.js', 'utf8');
  const { voice } = await import('./spore.js'); const { decideBody: db } = await import('./spore.js');
  t('voice: the server line always names what it acts on, the keeper keeps which vault, and grow says which',
    /voixSpore\(qui\.temperament, d\.kind, Number\.isInteger\(d\.i\)/.test(sv) && kp.includes('kind: prevu.kind, i: Number.isInteger(prevu.i)') && kp.includes('kind: v.kind, i: v.i ?? null')
    && !/ [,.]$|: ,/.test(voice(2, 'pull', 'its stock 2')) && pg.includes("s.replace('its stock ' + (i + 1), await nameOf(picks[i]))")); }

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
