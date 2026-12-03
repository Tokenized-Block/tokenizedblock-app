/* Spore "Start it": everything a grown Spore needs to play, in ONE wallet signature (Phil 2026-11-30: "why doesn't the Spore choose
 *   itself, everything pre-set so I only have to sign").
 *   What the Spore already chooses by itself (its DNA + the keeper): which stock, YES or NO, when, solo or not. What only the owner can
 *   set, because it is the owner's money: the caps (how much a bet, how much a day) and the bet pot. This module pre-sets the caps to the
 *   recommended rows the page already offers (bets 0.10 / 0.50 a day, solo 1.30 / 3.90 a day) and the pot, and sends them as one batch
 *   (wallet_sendCalls); a wallet without batches gets the same calls one by one. Nothing is sent before the chain accepts each setter.
 *   NE PROUVE PAS: that a wallet shows the batch as one signature (EIP-5792 support varies); the topUp is not simulated before its approve
 *   is mined (it needs the allowance) — the balance is read first instead. */
import { spData, SP_SEL } from './spore.js';
import { selecteur } from './keccak.js';
import { SPORE_TOOLS } from './spore-tools.js';

export const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
export const START_BETS = Object.freeze({ perBet: 100000n, perDay: 500000n });     /* = BET_STEPS[1] on the page */
export const START_SOLO = Object.freeze({ perBet: 1300000n, perDay: 3900000n });   /* = SOLO_STEPS[1] on the page */
export const START_POT = 5000000n;                                                  /* a day of both caps (0.50 + 3.90 = 4.40), rounded up */
const ADR = /^0x[0-9a-f]{40}$/;

const SEL_SET_PAYEE_START = '0x34764f3d';   /* setPayee(address,bool): = SEL_SET_PAYEE below (cast sig), checked by the test */
const NEWS_PAYTO_WORD = 'c49b157887e51c21cb655f39cf65d6a4c2a4c337'.padStart(64, '0');   /* = NEWS_SERVICE.payTo, checked by the test */
/** the calls to sign, or why not yet; pure (tested) */
/* 2026-11-30 (Phil: "make Start it free"): no USDC by default; the Spore fills its own pot from its idle vault USDC (spore.js POT_SHARE_BPS) */
export const X402_DAY = 10000000n;  /* Phil 01/12: 1, then 10 USDC a day for its x402 tools ("be chill on the limit") */
const SEL_SET_BUDGET = '0xffe295c3';   /* setBudget(uint64) on the purse (cast sig), checked by the test */
export const SEL_PER_DAY = '0x959cf2ac';  /* perDay() */
export function planStart(sp, { potRaw = 0n, soloAvailable = false, purse = null, payeeListed = true, payeesMissing = null, purseBudget = null } = {}) {
  if (!sp || !ADR.test(String(sp.address || '').toLowerCase())) return { ok: false, why: 'this Spore is not read yet' };
  const picks = Array.isArray(sp.picks) ? sp.picks.length : 0, grown = Number(sp.grown || 0);
  if (!sp.revealed) return { ok: false, why: 'it is reading its DNA: nothing to do yet' };
  if (grown < picks) return { ok: false, why: 'it is growing its stock vaults (' + grown + ' of ' + picks + '): nothing to do yet' };
  const pot = BigInt(potRaw || 0n);
  if (pot < 0n) return { ok: false, why: 'a negative pot' };
  const calls = [], steps = [];
  if (!sp.betAdmitted) { calls.push({ to: sp.address, data: spData.setBetting(START_BETS.perBet, START_BETS.perDay) }); steps.push('bets on (0.10 a bet, 0.50 a day at most)'); }
  const soloIsOn = !!(sp.solo && BigInt(sp.solo.perDay || 0) > 0n);
  if (soloAvailable && !soloIsOn) { calls.push({ to: sp.address, data: spData.setSolo(START_SOLO.perBet, START_SOLO.perDay) }); steps.push('solo bets on (1.30 a bet, 3.90 a day at most)'); }
  if (pot > 0n) {
    calls.push({ to: USDC, data: spData.approve(sp.address, pot) });
    calls.push({ to: sp.address, data: spData.topUp(pot) });
    steps.push((Number(pot) / 1e6).toFixed(2) + ' USDC in its bet pot');
  }
  /* 01/12 (Phil: "the Spore handles its x402 tools itself"): the keeper makes a v1.6 Spore's purse on its own; the owner's ONE consent
   *   (its purse may pay the news service, within 0.10 USDC a day) rides in the same Start signature, never a separate button */
  /* v1.10 (Phil 01/12: "add other services"): every tool of spore-tools.js its purse does not list yet (payeesMissing, read on chain by
   *   the page); older callers pass payeeListed (the news only) */
  const missing = Array.isArray(payeesMissing) ? payeesMissing.map((x) => String(x).toLowerCase()).filter((x) => ADR.test(x))
    : (!payeeListed ? ['0x' + NEWS_PAYTO_WORD.slice(-40)] : []);
  if (purse && ADR.test(String(purse).toLowerCase()) && missing.length) {
    for (const p of missing) calls.push({ to: purse, data: SEL_SET_PAYEE_START + p.replace(/^0x/, '').padStart(64, '0') + '1'.padStart(64, '0') });
    const names = SPORE_TOOLS.filter((t) => missing.includes(t.payTo)).map((t) => t.name.toLowerCase() + ' ' + (Number(t.price) / 1e6) + ' USDC');
    steps.push('its x402 tools on (' + (names.length ? names.join(', ') : missing.length + ' service(s)') + ' a query)');
  }
  /* 01/12 (Phil: "raise it to 1 USDC a day"): its x402 budget, set in the same signature (the purse's default is 0.10) */
  if (purse && ADR.test(String(purse).toLowerCase()) && BigInt(purseBudget ?? X402_DAY) < X402_DAY) {
    calls.push({ to: purse, data: SEL_SET_BUDGET + X402_DAY.toString(16).padStart(64, '0') });
    steps.push('its x402 budget: ' + (Number(X402_DAY) / 1e6).toFixed(2) + ' USDC a day at most');
  }
  if (!calls.length) return { ok: false, why: 'already playing: nothing to sign' };
  return { ok: true, calls: calls.map((c) => ({ ...c, value: '0x0' })), steps, pot };
}

/** stop both kinds of bets in one signature (the pot stays; the brake takes everything back); pure */
export function planPause(sp) {
  if (!sp || !ADR.test(String(sp.address || '').toLowerCase())) return { ok: false, why: 'this Spore is not read yet' };
  const calls = [];
  if (sp.betAdmitted) calls.push({ to: sp.address, data: spData.setBetting(0n, 0n), value: '0x0' });
  if (sp.solo && BigInt(sp.solo.perDay || 0) > 0n) calls.push({ to: sp.address, data: spData.setSolo(0n, 0n), value: '0x0' });
  return calls.length ? { ok: true, calls } : { ok: false, why: 'it is not betting' };
}
/** add USDC to its bet pot: exact approve + topUp, one signature; pure */
export function planTopUp(sp, potRaw = START_POT) {
  const pot = BigInt(potRaw || 0n);
  if (!sp || !ADR.test(String(sp.address || '').toLowerCase()) || pot <= 0n) return { ok: false, why: 'nothing to add' };
  return { ok: true, pot, calls: [{ to: USDC, data: spData.approve(sp.address, pot), value: '0x0' }, { to: sp.address, data: spData.topUp(pot), value: '0x0' }] };
}
/** 2026-12-01 (Phil: "I can't hatch dozens of Spores"): bring a BRAKED Spore back to life, one signature, owner calls only (proved on a
 *   Base fork, scratch/sim-spore-revive-fork-20261201.mjs: topUp wakes nothing alone; wake then feed restarts a stopped vault).
 *   approve + topUp(X) + wake() + feed(i, 70 % / n) on each vault + setBreeding(1, X / 2): it trades again and may have a child.
 *   Bets and solo stay off (Start turns them on). Pure. */
/* base-anvil rehearsal (01/12): an R7 vault refuses a trade under 1 USDC (DustTrade), so each vault gets >= 1 USDC: with 3 vaults the
 *   least is 4.29 USDC (70 % / 3); 5 by default keeps 1.50 in cash, which is what its child may take */
export const REVIVE_DEFAULT = 5000000n;
export const reviveMin = (n) => (BigInt(n) * 1000000n * 10n + 6n) / 7n;
export const SEL_SET_BREEDING = '0x7af1af6c';   /* setBreeding(uint8,uint256), checked against the compiled SporeBody in the test */
export function planRevive(sp, amountRaw = REVIVE_DEFAULT) {
  const x = BigInt(amountRaw || 0n);
  if (!sp || !ADR.test(String(sp.address || '').toLowerCase())) return { ok: false, why: 'this Spore is not read yet' };
  if (!sp.revealed || BigInt(sp.principal || 0) !== 0n) return { ok: false, why: 'it is not stopped' };
  const n = BigInt((sp.vaults || []).length);
  if (n === 0n || x < reviveMin(n)) return { ok: false, why: 'at least ' + (Number(reviveMin(n || 1n)) / 1e6).toFixed(2) + ' USDC (each stock vault needs 1 USDC to trade)' };
  const each = (x * 7n) / 10n / n, hex = (v) => BigInt(v).toString(16).padStart(64, '0');
  const calls = [{ to: USDC, data: spData.approve(sp.address, x), value: '0x0' }, { to: sp.address, data: spData.topUp(x), value: '0x0' },
    { to: sp.address, data: SP_SEL.wake, value: '0x0' }];
  for (let i = 0n; i < n; i++) calls.push({ to: sp.address, data: spData.feed(i, each), value: '0x0' });
  calls.push({ to: sp.address, data: SEL_SET_BREEDING + hex(1) + hex(x - each * n), value: '0x0' });   /* its child: at most its cash */
  return { ok: true, amount: x, calls };
}
/** 2026-12-01 (Phil: "the v1.5 Spores must follow v1.6"; forge-spore 70d9893 SporeFactory.migrate(i, amount)): a v1.5 Spore's code
 *  cannot change, so its SOLE owner moves it to the v1.6 factory, same DNA, no fee, from 1.50 USDC (v1.7), once. The v1.6 factory names the old
 *  Spore by its INDEX i in the v1.5 factory's spores(i), and only i < oldCount() (the v1.5 sporeCount() snapshot taken when the factories
 *  were linked: a Spore hatched on v1.5 after that cannot move). One signature: withdrawAll() first when it is not braked yet (principal
 *  > 0: its USDC and its stocks come back to the wallet, the stocks in kind), then an EXACT approve of the amount to the v1.6 factory,
 *  then v16Factory.migrate(i, amount). The amount defaults to the USDC the owner gets back (its cash + the USDC of each vault, as
 *  /api/spores read them), at least UPGRADE_MIN, at most maxRaw (the factory's MAX_DEPOSIT). planUpgrade is pure: `index` comes from
 *  oldIndexOf() (chain reads). */
export const UPGRADE_MIN = 1000000n;                    /* the v1.8 migrate() / migrateChild() refuse under 1.00 USDC (v1.7: 1.50) */
export const UPGRADE_MAX = 1000000000n;                 /* = MAX_DEPOSIT of the kit (migrate refuses more) */
export const SEL_MIGRATE = '0x3e54bacb';                /* migrate(uint256,uint256): checked against the compiled SporeFactory in the test */
export const SEL_OLD_FACTORY = '0x1bd6dfe1';            /* oldFactory() */
export const SEL_OLD_COUNT = '0x67e87515';              /* oldCount() */
export const SEL_MIGRATED = '0x4ba0a5ee';               /* migrated(address) */
export const SEL_SPORES = '0xfc8735e5';                 /* spores(uint256), on the v1.5 factory */
const big0 = (x) => { try { return BigInt(x || 0); } catch (_) { return 0n; } };
const hex64 = (v) => BigInt(v).toString(16).padStart(64, '0');
/** the USDC the owner gets back from the brake, as /api/spores read it: its cash + the USDC of each vault (stocks come back in kind) */
export function upgradeBack(sp) { let v = big0(sp && sp.cash); for (const x of (sp && sp.vaults) || []) v += big0(x && x.usdc); return v; }
/** the amount the Upgrade field starts at: what the brake gives back (0 if already braked), at least UPGRADE_MIN, at most maxRaw */
export function upgradeDefault(sp, maxRaw = UPGRADE_MAX) {
  const back = sp && big0(sp.principal) !== 0n ? upgradeBack(sp) : 0n;
  const x = back > UPGRADE_MIN ? back : UPGRADE_MIN;
  return x > BigInt(maxRaw) ? BigInt(maxRaw) : x;
}
/* 2026-12-01 (Phil: "Upgrade needs only gas"): `sales` = readUpgradeSales() of a LIVING Spore. Then the batch is withdrawAll, for each
 *   stock coming back an exact approve to its router + exactInputSingle(stock -> USDC, minOut = fresh quote - 2 %) paid to the owner, then
 *   the exact USDC approve and migrate(i, amount), where amount = the USDC back (read on chain) + the swaps' guaranteed minimums, capped
 *   at maxRaw: the owner adds no USDC. Under UPGRADE_MIN even so: refused. A stock without a route comes back in kind (sales.kind). */
export function planUpgrade(sp, { v16Factory = null, amountRaw = null, index = null, maxRaw = UPGRADE_MAX, sales = null } = {}) {
  const f = String(v16Factory || '').toLowerCase(), old = String((sp && sp.address) || '').toLowerCase();
  if (!sp || !ADR.test(old)) return { ok: false, why: 'this Spore is not read yet' };
  if (!ADR.test(f) || f === old) return { ok: false, why: 'the new Spore factory is not open yet' };
  if ((sp.owners || []).length !== 1) return { ok: false, why: 'only a Spore with one owner can move' };
  if (!sp.revealed || !/^0x[0-9a-f]{64}$/i.test(String(sp.dna || '')) || /^0x0+$/i.test(String(sp.dna))) return { ok: false, why: 'it is reading its DNA: nothing to move yet' };
  let i = null; try { i = index == null || index === '' ? null : BigInt(index); } catch (_) { i = null; }
  if (i === null || i < 0n) return { ok: false, why: 'its place in the old factory is not read yet' };
  const braked = big0(sp.principal) === 0n, selling = !braked && !!sales;
  const sold = selling ? (sales.sales || []) : [];
  for (const q of sold) if (!(big0(q.minOut) > 0n) || !Array.isArray(q.calls) || q.calls.length !== 2 || !q.calls.every((c) => ADR.test(String(c.to || '').toLowerCase()) && /^0x[0-9a-f]+$/i.test(String(c.data || '')))) return { ok: false, why: 'a stock sale is not planned right' };
  const guaranteed = sold.reduce((a, q) => a + big0(q.minOut), 0n);
  const back = braked ? 0n : selling ? big0(sales.back) : upgradeBack(sp);
  const all = back + guaranteed;
  if (selling && amountRaw == null && all < UPGRADE_MIN) return { ok: false, why: 'it would start with only ' + (Number(all) / 1e6).toFixed(2) + ' USDC (the brake + its stocks sold), at least ' + (Number(UPGRADE_MIN) / 1e6).toFixed(2) + ' USDC' };
  const x = amountRaw == null ? (selling ? (all > BigInt(maxRaw) ? BigInt(maxRaw) : all) : upgradeDefault(sp, maxRaw)) : big0(amountRaw);
  if (x < UPGRADE_MIN) return { ok: false, why: 'at least ' + (Number(UPGRADE_MIN) / 1e6).toFixed(2) + ' USDC' };
  if (x > BigInt(maxRaw)) return { ok: false, why: 'at most ' + (Number(maxRaw) / 1e6).toFixed(2) + ' USDC' };
  const calls = [];
  if (!braked) calls.push({ to: old, data: spData.withdrawAll(), value: '0x0' });
  for (const q of sold) for (const c of q.calls) calls.push({ to: String(c.to).toLowerCase(), data: c.data, value: '0x0' });
  calls.push({ to: USDC, data: spData.approve(f, x), value: '0x0' });
  calls.push({ to: f, data: SEL_MIGRATE + hex64(i) + hex64(x), value: '0x0' });
  return { ok: true, amount: x, index: i, braked, back, calls, guaranteed, sold: sold.map((q) => ({ token: q.token, units: q.units, minOut: q.minOut, venue: q.venue })), inKind: selling ? (sales.kind || []) : [] };
}
/** the old Spore's index i for migrate(i, amount): read on chain (eth = (method, params) of the page). oldCount() of the v1.6 factory
 *  first (only i < oldCount() can move), then spores(j) of the v1.5 factory for j < oldCount() until it is the old Spore. Returns
 *  { index } (a BigInt), or { index: null, why } when the chain could not be read or the Spore is not in the snapshot. Read only. */
export async function oldIndexOf({ eth, v16Factory, oldFactory, old, max = 5000 }) {
  const w = (h) => { const m = String(h || '').replace(/^0x/, '').slice(0, 64); return m.length === 64 ? BigInt('0x' + m) : null; };
  const rd = (to, data) => eth('eth_call', [{ to, data }, 'latest']).then(w, () => null);
  const n = await rd(String(v16Factory).toLowerCase(), SEL_OLD_COUNT);
  if (n === null) return { index: null, why: 'the new Spore factory could not be read' };
  const target = BigInt(String(old).toLowerCase());
  for (let j = 0n; j < n && j < BigInt(max); j++) {
    const a = await rd(String(oldFactory).toLowerCase(), SEL_SPORES + hex64(j));
    if (a === null) return { index: null, why: 'the old Spore factory could not be read' };
    if (a === target) return { index: j };
  }
  return { index: null, why: 'this Spore was hatched after the new factory opened, so it cannot move' };
}
/** 2026-12-01 (Phil: "Upgrade needs only gas"): what the brake of a LIVING Spore brings back to its one owner, read on chain BEFORE the
 *  batch, and the sale of each stock to USDC. Read: the USDC and every known() stock held by the body, its vaults, its solo desk and the
 *  desk's vaults (withdrawAll sends all of it to the owner). The route of a stock is the pool its OWN vault trades on (POOL(), on
 *  CL_FACTORY()), re-checked as getPool(USDC, stock, tickSpacing()) of that factory, through that factory's router (the app's
 *  liquidite-actions.js / calldata-aerodrome.js: newer factory 0x9cb2… -> router 0x9ee3…d418, quoter 0x514c… with its factory word
 *  patched by stateOverride; the app's own factory 0xf8f2… -> router 0x698c…a92f, plain quoter). Quoted NOW for the exact units; a quote
 *  above the pool's own mid price is refused (the node ignored the override). minOut = quote x (1 - SALE_SLIPPAGE_BPS). No app fee.
 *  A stock with no route, no quote or no minimum comes back in kind (kind[], with why). Any unread state THROWS: never a guessed number.
 *  rpc(method, params) must accept eth_call's 3rd param (stateOverride): the page passes the public Base node, not the wallet.
 *  NE PROUVE PAS: that a vault's withdrawAll succeeds (the body try/catches it): if one does not, its stock does not come back, the
 *  sale reverts and the whole batch with it (nothing moves); one by one (no batch), the brake would pass alone. */
export const SALE_SLIPPAGE_BPS = 200n;
export const SALE_DEADLINE_S = 1200;
const SELX = Object.freeze({ vaultCount: selecteur('vaultCount()'), vaults: selecteur('vaults(uint256)'), soloDesk: selecteur('soloDesk()'), knownCount: selecteur('knownCount()'),
  known: selecteur('known(uint256)'), STOCK: selecteur('STOCK()'), POOL: selecteur('POOL()'), CL_FACTORY: selecteur('CL_FACTORY()'), tickSpacing: selecteur('tickSpacing()'),
  getPool: selecteur('getPool(address,address,int24)'), slot0: selecteur('slot0()'), balanceOf: selecteur('balanceOf(address)') });
/* 01/12 (EOA, step by step): `amounts` = { token: units } sells exactly those units (the deltas the brake returned, already in the
 *   owner's wallet) through the same route / quoter / calldata, without reading the body's balances; `tokens` = every stock token of the
 *   Spore (known() + its vaults' STOCK()), USDC excluded: the list the step-by-step Upgrade measures in the wallet before and after. */
export async function readUpgradeSales({ rpc, sp, owner, now = Math.floor(Date.now() / 1000), slippageBps = SALE_SLIPPAGE_BPS, amounts = null }) {
  const L = await import('./liquidite-actions.js'), A = await import('./calldata-aerodrome.js'), R = await import('./rolls-en-action.js');
  const lo = (x) => String(x || '').toLowerCase(), body = lo(sp && sp.address), me = lo(owner);
  if (!ADR.test(body) || !ADR.test(me)) throw new Error('this Spore or your wallet is not read yet');
  const word = (h) => { const m = String(h || '').replace(/^0x/, '').slice(0, 64); if (m.length !== 64) throw new Error('the chain gave a short answer'); return BigInt('0x' + m); };
  const adr = (h) => '0x' + (word(h) & ((1n << 160n) - 1n)).toString(16).padStart(40, '0');
  const isRevert = (e) => /revert/i.test(String((e && e.message) || e));
  const rd = async (to, data) => { try { return await rpc('eth_call', [{ to, data }, 'latest']); } catch (e) { throw new Error('the chain could not be read'); } };
  const opt = async (to, data) => { try { return await rpc('eth_call', [{ to, data }, 'latest']); } catch (e) { if (isRevert(e)) return null; throw new Error('the chain could not be read'); } };
  const bal = async (t, who) => word(await rd(t, SELX.balanceOf + hex64(BigInt(who))));
  const list = async (c) => { const n = word(await rd(c, SELX.vaultCount)); const out = []; for (let i = 0n; i < n && i < 64n; i++) out.push(adr(await rd(c, SELX.vaults + hex64(i)))); return out; };
  const vaults = await list(body);
  const deskW = await opt(body, SELX.soloDesk), desk = deskW ? adr(deskW) : null;
  const holders = [body, ...vaults];
  if (desk && !/^0x0{40}$/.test(desk)) { holders.push(desk); for (const v of await list(desk)) { holders.push(v); vaults.push(v); } }
  /* the route of each stock: the pool its own vault is pinned to */
  const route = new Map();
  for (const v of vaults) {
    const st = adr(await rd(v, SELX.STOCK)), pool = adr(await rd(v, SELX.POOL)), fac = adr(await rd(v, SELX.CL_FACTORY));
    if (!route.has(st)) route.set(st, { pool, factory: fac });
  }
  const kc = await opt(body, SELX.knownCount), tokens = [];
  if (kc !== null) { const n = word(kc); for (let i = 0n; i < n && i < 64n; i++) tokens.push(adr(await rd(body, SELX.known + hex64(i)))); }
  tokens.push(...route.keys());
  const given = amounts ? new Map(Object.entries(amounts).map(([k, v]) => [lo(k), big0(v)])) : null;
  let back = 0n; if (!given) for (const h of holders) back += await bal(USDC, h);
  const venues = { [lo(L.FACTORY_AERO_NOUVELLE)]: { venue: 'aero-new', router: lo(L.ROUTEUR_AERO_NOUVEAU), patched: true },
    [lo(A.FACTORY_AERODROME_CL)]: { venue: 'aero-old', router: lo(A.ROUTEUR_AERODROME_CL), patched: false } };
  let code = null; const sales = [], kind = [], all = [...new Set(tokens.map(lo))].filter((t) => t !== USDC);
  for (const t of all) {
    let units = 0n;
    if (given) units = given.get(t) || 0n; else for (const h of holders) units += await bal(t, h);
    if (units === 0n) continue;
    const r = route.get(t), V = r && venues[lo(r.factory)];
    if (!V) { kind.push({ token: t, units, why: 'no sale route in this app' }); continue; }
    const ts = BigInt.asIntN(24, word(await rd(r.pool, SELX.tickSpacing)));
    const tsW = BigInt.asUintN(256, ts).toString(16).padStart(64, '0');
    if (adr(await rd(r.factory, SELX.getPool + hex64(BigInt(USDC)) + hex64(BigInt(t)) + tsW)) !== lo(r.pool)) { kind.push({ token: t, units, why: 'its pool is not its factory’s' }); continue; }
    if (V.patched && !code) { code = L.codeQuoteurNouvelle(await rpc('eth_getCode', [R.QUOTEUR_AERODROME_CL, 'latest'])); if (!code) throw new Error('the quoter could not be read'); }
    let quoted = 0n;
    try {
      const qd = L.dataDevisCL({ tokenIn: t, tokenOut: USDC, montant: units, tickSpacing: ts });
      quoted = word(await rpc('eth_call', V.patched ? [{ to: R.QUOTEUR_AERODROME_CL, data: qd }, 'latest', L.overrideQuoteur(code)] : [{ to: R.QUOTEUR_AERODROME_CL, data: qd }, 'latest']));
    } catch (e) { if (isRevert(e)) { kind.push({ token: t, units, why: 'no quote for this amount' }); continue; } throw new Error('the chain could not be read'); }
    const mid = L.sortieMoyenne({ montant: units, sqrtP: word(await rd(r.pool, SELX.slot0)), entreeEst0: BigInt(t) < BigInt(USDC) });
    if (quoted * 10000n > mid * 10010n) { kind.push({ token: t, units, why: 'its quote is above its own pool price' }); continue; }
    const minOut = (quoted * (10000n - BigInt(slippageBps))) / 10000n;
    if (!(minOut > 0n)) { kind.push({ token: t, units, why: 'too little to sell' }); continue; }
    const deadline = BigInt(now) + BigInt(SALE_DEADLINE_S);
    const ap = A.calldataApprove({ token: t, montant: units, beneficiaire: V.router });
    const sw = V.venue === 'aero-new'
      ? L.calldataEchangeNouvelle({ tokenIn: t, tokenOut: USDC, tickSpacing: ts, recipient: me, amountIn: units, amountOutMinimum: minOut, deadline, maintenant: now, fraisBps: 0 })
      : A.calldataExactInputSingleCL({ tokenIn: t, tokenOut: USDC, tickSpacing: ts, recipient: me, deadline, amountIn: units, amountOutMinimum: minOut, maintenant: now });
    if (ap.etat !== 'PRET' || sw.etat !== 'PRET' || lo(sw.to) !== V.router) { kind.push({ token: t, units, why: 'its sale could not be built' }); continue; }
    sales.push({ token: t, units, venue: V.venue, router: V.router, pool: lo(r.pool), tickSpacing: Number(ts), quoted, minOut,
      calls: [{ to: lo(ap.to), data: ap.data, value: '0x0' }, { to: lo(sw.to), data: sw.data, value: '0x0' }] });
  }
  return { back, sales, kind, tokens: all };
}

/** 2026-12-02 (Phil: "the USDC must go on working, the user must not have to put it back"): what came back to the EARLIER bodies of this wallet goes
 *  to the family in the same batch. Only the owner can empty an earlier body (withdrawAll), so one signature stays. Where: a living child of the
 *  family first (its cash goes into its stocks; an adult's cash is its bet pot), else the smallest living Spore of this wallet.
 *  Pure. old = [{ sp, v }] (v = its USDC read on chain). -> { calls, total, target, child } or null (nothing to bring, nobody to bring it to) */
export function planBringBack({ owner, old, spores, usdc = USDC }) {
  const lo = (x) => String(x || '').toLowerCase(), me = lo(owner), big = (x) => BigInt(x || 0), solo = (s) => (s.owners || []).length === 1 && lo(s.owners[0]) === me;
  const src = (old || []).filter((o) => o.sp.movedTo && solo(o.sp) && big(o.v) >= 10000n); if (!src.length) return null;
  const living = (spores || []).filter((s) => !s.movedTo && s.revealed && !s.asleep && big(s.principal) > 0n), mine = living.filter(solo), ids = new Set(mine.map((s) => lo(s.address)));
  const worth = (s) => (s.vaults || []).reduce((t, v) => t + big(v.priced ? v.value : v.usdc), big(s.cash)), least = (l) => [...l].sort((a, b) => (worth(a) < worth(b) ? -1 : worth(a) > worth(b) ? 1 : 0))[0] || null;
  const kid = least(living.filter((s) => (s.owners || []).length > 0 && s.owners.every((o) => ids.has(lo(o))))), to = kid || least(mine); if (!to) return null;
  const total = src.reduce((t, o) => t + big(o.v), 0n), h = (x) => x.toString(16).padStart(64, '0');
  return { calls: [...src.map((o) => ({ to: o.sp.address, data: '0x' + selecteur('withdrawAll()').replace(/^0x/, '').slice(0, 8), value: '0x0' })), { to: usdc, data: '0xa9059cbb' + lo(to.address).slice(2).padStart(64, '0') + h(total), value: '0x0' }], total, target: to.address, child: !!kid };
}

/** one batch (or one by one, each receipt read); resolves once the wallet accepted / every receipt is status 1 */
export async function sendPlan({ eth, owner, calls, say = () => {}, sleep = (ms) => new Promise((o) => setTimeout(o, ms)), atomicOnly = false }) {
  /* 01/12: atomicOnly (Upgrade of a living Spore: brake + sales + move): ONLY an atomic batch; a wallet that cannot is refused before
   *   anything is sent, so a brake never goes through without its sales and its move */
  const tries = [{ version: '2.0.0', chainId: '0x2105', from: owner, atomicRequired: true, calls }];
  if (!atomicOnly) tries.push({ version: '1.0', chainId: '0x2105', from: owner, calls });
  for (const params of tries) {
    try { await eth('wallet_sendCalls', [params]); say('Sent in one signature: waiting for the chain…'); await sleep(6000); return { batched: true }; } catch (e) { if (!unsupported(e)) throw e; }
  }
  if (atomicOnly) { const e = new Error('Your wallet cannot send these steps as one all-or-nothing batch (try the Coinbase / Base wallet): nothing was sent.'); e.code = 'NO_ATOMIC'; throw e; }
  for (const c of calls) await sendOne({ eth, owner, call: c, sleep });
  return { batched: false };
}
/** one transaction, its receipt read until status 1 (throws otherwise: 'failed on chain' / 'no receipt yet'); returns the receipt */
export async function sendOne({ eth, owner, call, sleep = (ms) => new Promise((o) => setTimeout(o, ms)) }) {
  const h = await eth('eth_sendTransaction', [{ from: owner, ...call }]);
  let r = null; for (let i = 0; i < 90 && !r; i++) { r = await eth('eth_getTransactionReceipt', [h]).catch(() => null); if (!r) await sleep(2000); }
  if (!r || r.status !== '0x1') { const e = new Error('a call ' + (r ? 'failed on chain' : 'has no receipt yet') + ': stopped there, check your wallet'); e.receipt = r; throw e; }
  return r;
}

/* 01/12 (x402, first measurable service): the owner lets a v1.6 Spore's purse pay ONE service. The purse is made by the body's first
 *   fundPurse (owner or keeper); then the owner lists the service's payTo (setPayee). Two signatures at most, one at a time (the purse
 *   address is only known once made). The service and its payTo come from the x402 Bazaar listing probed on 01/12 (unpaid 402, saved in
 *   scratch/x402-news-402.json): 0.003 USDC per call on Base, "calls with no articles are not charged". */
export const NEWS_SERVICE = Object.freeze({ name: 'News search', price: '0.003 USDC a query', url: 'https://api.agentsearchhq.com/x402/v1/news',
  payTo: '0xc49b157887e51c21cb655f39cf65d6a4c2a4c337' });
export const SEL_PURSE = '0x' + selecteur('purse()').replace(/^0x/, '').slice(0, 8);
export const SEL_FUND_PURSE = '0x' + selecteur('fundPurse(uint256)').replace(/^0x/, '').slice(0, 8);
export const SEL_SET_PAYEE = '0x' + selecteur('setPayee(address,bool)').replace(/^0x/, '').slice(0, 8);
export const SEL_PAYEE = '0x' + selecteur('payee(address)').replace(/^0x/, '').slice(0, 8);
const w64 = (v) => BigInt(v).toString(16).padStart(64, '0'), a64 = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');
/** sends what is missing so the purse of `sp` may pay NEWS_SERVICE: fundPurse(0.10) if it has no purse yet, then setPayee(payTo, true).
 *  Resolves { purse, steps } once payee(payTo) reads true on chain. Each send is one signature, receipt read. */
export async function allowService({ eth, owner, sp, service = NEWS_SERVICE, read, say = () => {}, sleep }) {
  const rd = read || ((to, data) => eth('eth_call', [{ to, data }, 'latest']));
  const adr = async () => { const h = String(await rd(sp.address, SEL_PURSE)); return '0x' + h.slice(-40).toLowerCase(); };
  const ZERO = '0x' + '0'.repeat(40), steps = [];
  let purse = await adr();
  if (purse === ZERO) {
    say('Making its purse (it moves 0.10 USDC of its own cash into it): confirm in your wallet…');
    await sendOne({ eth, owner, call: { to: sp.address, data: SEL_FUND_PURSE + w64(100000n), value: '0x0' }, sleep });
    steps.push('purse made');
    for (let i = 0; i < 10 && purse === ZERO; i++) { purse = await adr(); if (purse === ZERO && sleep) await sleep(1500); }
    if (purse === ZERO) throw new Error('its purse is not readable yet: press again in a minute (nothing more was sent)');
  }
  if (BigInt(String(await rd(purse, SEL_PAYEE + a64(service.payTo))) || '0x0') !== 1n) {
    say('Allow ' + service.name + ' (' + service.price + ', up to 10 USDC a day): confirm in your wallet…');
    await sendOne({ eth, owner, call: { to: purse, data: SEL_SET_PAYEE + a64(service.payTo) + w64(1), value: '0x0' }, sleep });
    steps.push('service allowed');
  }
  if (BigInt(String(await rd(purse, SEL_PAYEE + a64(service.payTo))) || '0x0') !== 1n) throw new Error('the purse does not list the service yet: check your wallet');
  return { purse, steps };
}

/* EIP-5792: 5700 unsupported capability (atomicRequired), 5750 atomic upgrade refused, 5760 atomicity not supported */
const unsupported = (e) => e && (e.code === 4200 || e.code === -32601 || e.code === -32602 || e.code === 5700 || e.code === 5750 || e.code === 5760 || /not supported|does not exist|unsupported|version/i.test(String(e.message)));

/* 2026-12-01 (Phil's wallet is a plain EOA: "Your wallet cannot send these steps as one all-or-nothing batch"; most users have EOAs):
 *   Upgrade of a LIVING Spore, ONE STEP AT A TIME, RESUMABLE, never selling anything the Spore did not just return.
 *   1. the owner's wallet balance of USDC and of every stock token of the Spore (readUpgradeSales().tokens) is read BEFORE; a record
 *      { step: 'brake', before, held } is saved (localStorage) before anything is signed;
 *   2. withdrawAll alone, its receipt (status 1);
 *   3. the same balances AFTER, at the receipt's block, against the block before it (the pre-send reads if that block cannot be read):
 *      the deltas are exactly what the brake returned. Saved { step: 'sell', deltas };
 *   4. each stock delta > 0, at most what the wallet holds now: a fresh quote (readUpgradeSales({ amounts }), same pool / router / quoter),
 *      exact approve, exactIn swap with minOut = quote - 2 %, each with its receipt; the USDC it brought is MEASURED (balance at the swap's
 *      block minus the block before). A failed sale stops there: the stock stays in the wallet, the record says where to go on from;
 *   5. exact USDC approve + migrate(i, amount), amount = USDC delta + USDC measured from the sales, at most what the wallet holds now and
 *      at most maxRaw; under UPGRADE_MIN: refused in one sentence, the record cleared (everything is in the wallet; the braked path, a
 *      typed amount, stays). Done: the record is cleared.
 *   Resume: a BRAKED Spore with a record for it and this owner goes on from the recorded step with ONLY the recorded deltas. A record still
 *   at 'brake' (the receipt was never seen) measures now against the recorded BEFORE, capped at what the Spore held when read.
 *   NE PROUVE PAS: a stock sent to the wallet by someone else in the very block of the brake is counted in its delta (only that block). */
export const UPGRADE_KEY = (a) => 'spore-upgrade:' + String(a || '').toLowerCase();
/** localStorage, every access in try/catch (a private window, blocked storage: get answers null, set answers false) */
export function upgradeStore(ls = null) {
  const S = () => { if (ls) return ls; try { return globalThis.localStorage || null; } catch (_) { return null; } };
  return { get(k) { try { const s = S() && S().getItem(k); return s ? JSON.parse(s) : null; } catch (_) { return null; } },
    set(k, v) { try { const x = S(); if (!x) return false; x.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } },
    del(k) { try { const x = S(); if (x) x.removeItem(k); } catch (_) { /* nothing to clear */ } } };
}
/** the pending step-by-step Upgrade of this Spore by this owner, or null; pure over the store */
export function pendingUpgrade(store, sp, owner) {
  const lo = (x) => String(x || '').toLowerCase(), r = store && sp ? store.get(UPGRADE_KEY(sp.address)) : null;
  if (!r || r.v !== 1 || lo(r.spore) !== lo(sp.address) || !owner || lo(r.owner) !== lo(owner) || !['brake', 'sell', 'move'].includes(r.step)) return null;
  return r;
}
/* EACH parent reclaims (fork rehearsal 02/12: 0.33 of 3.86 USDC was left behind): a body hands out only the stocks it knows, and it learns the
 *   child's on its own reclaim; the second one finds the child empty and only learns */
export const childBrake = (c, body) => [c.oldA, c.oldB].flatMap((o) => [{ to: o, data: spData.reclaim(body), value: '0x0' }, { to: o, data: spData.withdrawAll(), value: '0x0' }]);
/** the signatures still to give for a record (2 per stock still to sell, 2 for the move) */
export function upgradeStepsLeft(rec) {
  if (!rec) return 0;
  if (rec.step === 'move') return 2;
  const d = (rec.deltas && rec.deltas.stocks) || rec.held && rec.held.stocks || {}, done = rec.done || {};
  return 2 * Object.keys(d).filter((t) => big0(d[t]) > 0n && !done[t]).length + 2;
}
const shortT = (a) => String(a).slice(0, 6) + '…' + String(a).slice(-4);
const usd6 = (raw) => (Number(raw) / 1e6).toFixed(2);
/* v1.8 (2026-12-02, Phil: "the child must follow the update too"): a CHILD moves with migrateChild(child, newA, newB, amount) once both its
 *   parents are on the new factory. Its money comes back through its parents' OLD bodies (reclaim then withdrawAll on each), so the
 *   brake is four transactions. child = { oldA, oldB, newA, newB }. Only what the child itself held when read (held) is sold and moved: an
 *   old body may hand over something else (a refunded bet), which stays in the wallet. */
export const SEL_MIGRATE_CHILD = '0x' + selecteur('migrateChild(address,address,address,uint256)').replace(/^0x/, '').slice(0, 8);
const adrW = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');
/** pure: { oldA, oldB, newA, newB } when this child can follow: two owners, both moved, their newest bodies on `factory`, all the caller's alone */
export function childMoveOf(sp, spores, owner, factory) {
  const lo = (x) => String(x || '').toLowerCase(), by = new Map((spores || []).map((s) => [lo(s.address), s])), me = lo(owner), os = ((sp && sp.owners) || []).map(lo);
  if (os.length !== 2 || !me || !sp.revealed || lo(sp.factory) === lo(factory) || sp.movedTo) return null;
  const heir = (a) => { let x = a; for (let i = 0; i < 8 && by.has(x) && by.get(x).movedTo; i++) x = lo(by.get(x).movedTo); return x; };
  const sole = (a) => { const s = by.get(a); return !!s && (s.owners || []).length === 1 && lo(s.owners[0]) === me; };
  const n = os.map(heir);
  if (!os.every(sole) || !n.every(sole) || n[0] === n[1] || !n.every((a, i) => a !== os[i] && lo(by.get(a).factory) === lo(factory) && by.get(a).revealed)) return null;
  return { oldA: os[0], oldB: os[1], newA: n[0], newB: n[1] };
}
/* 2026-12-03 (contracts v1.9): after a move, the person names the new factory on the earlier body's purse (setHeirFactory), so USDC paid late to
 *   that body goes on to the new one, pushed by the keeper. Review F2: ONLY once the body AND every child it has were moved (read on chain
 *   here, never from the server), otherwise a child's share collected on the way could be sent to the new parent. Anything unread or not
 *   moved = no call for that body. A purse older than v1.9 does not answer heirFactory(): no call. -> [{ to, data, value }] */
const sel8 = (s) => '0x' + selecteur(s).replace(/^0x/, '').slice(0, 8);
export const SEL_SET_HEIR = sel8('setHeirFactory(address)');
export async function heirCalls({ read, factory, bodies, tries = 8, sleep = (ms) => new Promise((o) => setTimeout(o, ms)) }) {
  const lo = (x) => String(x || '').toLowerCase(), F = lo(factory), ZERO40 = '0x' + '0'.repeat(40);
  const get = async (to, data) => { const h = lo(await read('eth_call', [{ to, data }, 'latest'])).replace(/^0x/, ''); if (h.length < 64) throw new Error('unread'); return h.slice(0, 64); };
  const addr = async (to, data) => '0x' + (await get(to, data)).slice(24);
  const moved = async (b) => (await addr(F, sel8('movedTo(address)') + adrW(b))) !== ZERO40;
  const calls = [];
  for (const body of [...new Set((bodies || []).map(lo))]) {
    try {
      let purse, named; try { purse = await addr(body, sel8('purse()')); if (purse === ZERO40) continue; named = await addr(purse, sel8('heirFactory()')); } catch (_) { continue; }
      if (named === F) continue;
      let there = false; for (let i = 0; i < tries && !there; i++) { there = await moved(body).catch(() => false); if (!there && i + 1 < tries) await sleep(1500); }   /* the node may be a block behind the move */
      if (!there) continue;
      const n = Number(BigInt('0x' + (await get(body, sel8('childCount()')))));
      let all = true; for (let i = 0; i < n && all; i++) all = await moved(await addr(body, sel8('children(uint256)') + hex64(BigInt(i))));
      if (all) calls.push({ to: purse, data: SEL_SET_HEIR + adrW(F), value: '0x0' });
    } catch (_) { /* unread: no call for this body */ }
  }
  return calls;
}
/** the last step of an Upgrade; never throws: the move is done, and the "Bring … back" button stays for whoever skips this */
export async function nameHeirs({ eth, read, owner, factory, bodies, say = () => {}, sleep }) {
  try {
    const calls = await heirCalls({ read, factory, bodies, ...(sleep ? { sleep } : {}) });
    if (!calls.length) return 0;
    say('It moved. Last step: money its earlier body still gets will follow it by itself (' + calls.length + (calls.length > 1 ? ' signatures' : ' signature') + ' at most)…');
    await sendPlan({ eth, owner, calls, say, ...(sleep ? { sleep } : {}) });
    return calls.length;
  } catch (_) { return 0; }
}
export async function upgradeStepByStep({ eth, read = null, owner, sp, v16Factory, index, readSales, child = null, pre = null, store = upgradeStore(), resume = null, say = () => {},
  sleep = (ms) => new Promise((o) => setTimeout(o, ms)), now = () => Math.floor(Date.now() / 1000), maxRaw = UPGRADE_MAX }) {
  const lo = (x) => String(x || '').toLowerCase(), me = lo(owner), body = lo(sp && sp.address), key = UPGRADE_KEY(body), rd = read || eth;
  if (!ADR.test(me) || !ADR.test(body)) throw new Error('this Spore or your wallet is not read yet');
  const word = (h) => { const m = String(h || '').replace(/^0x/, '').slice(0, 64); if (m.length !== 64) throw new Error('short'); return BigInt('0x' + m); };
  /* a balance at a block tag; a node that has not seen that block yet is asked again (8 x 1.5 s) */
  const bal = async (t, tag = 'latest') => { let last = null;
    for (let i = 0; i < 8; i++) { try { return word(await rd('eth_call', [{ to: t, data: SP_SEL.balanceOf + hex64(BigInt(me)) }, tag])); } catch (e) { last = e; await sleep(1500); } }
    throw new Error('your wallet balance could not be read (' + String((last && last.message) || last).slice(0, 60) + ')'); };
  const tags = (r) => { const b = r && r.blockNumber ? BigInt(r.blockNumber) : null; return { at: b === null ? 'latest' : '0x' + b.toString(16), before: b === null || b === 0n ? null : '0x' + (b - 1n).toString(16) }; };
  /* what one tx brought to the wallet: at its block minus the block before (fallback: the read taken before sending) */
  const gained = async (t, r, fallback) => { const g = tags(r), a = await bal(t, g.at); let b = fallback;
    if (g.before) { try { b = await bal(t, g.before); } catch (_) { /* the pre-send read stands */ } } return a > b ? a - b : 0n; };
  const S = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
  /* resume: a record handed in by the page (2026-12-04, live: a wallet's in-app browser kept no localStorage, the record written just before was
   *   not read back, "no upgrade of this Spore was stopped halfway"). Only one of THIS Spore and THIS wallet. */
  let rec = (resume && resume.v === 1 && lo(resume.spore) === body && lo(resume.owner) === me && ['brake', 'sell', 'move'].includes(resume.step) ? resume : null)
    || pendingUpgrade(store, sp, me);
  const save = () => store.set(key, rec);
  const braked = big0(sp.principal) === 0n;
  const capH = (d, h) => (d > h ? h : d);
  if (child && rec && rec.step === 'brake') {
    /* a child stopped in the middle of its four brake calls: each is harmless to send again; what came back = now - before, at most held */
    const cs = childBrake(child, body);
    for (let i = Math.min(Number(rec.bi) || 0, cs.length); i < cs.length; i++) { say('Its money comes back through its parents (' + (i + 1) + ' of 4). Confirm in your wallet…'); await sendOne({ eth, owner: me, call: cs[i], sleep }); rec.bi = i + 1; save(); }
    const dl = (a, b, h) => capH(a > b ? a - b : 0n, h), deltas = { usdc: dl(await bal(USDC), big0(rec.before.usdc), big0(rec.held.usdc)), stocks: {} };
    for (const t of rec.tokens || []) deltas.stocks[t] = dl(await bal(t), big0(rec.before.stocks[t]), big0(rec.held.stocks[t]));
    rec.deltas = { usdc: String(deltas.usdc), stocks: S(deltas.stocks) }; rec.step = 'sell'; save();
  } else if (!braked) {
    /* a fresh start (a record left by a brake that never went through is replaced) */
    if (!pre) pre = await readSales({ sp, owner: me });
    const tokens = (pre.tokens || [...(pre.sales || []), ...(pre.kind || [])].map((q) => q.token)).map(lo).filter((t) => t !== USDC);
    const held = { usdc: big0(pre.back), stocks: {} };
    for (const q of [...(pre.sales || []), ...(pre.kind || [])]) held.stocks[lo(q.token)] = (held.stocks[lo(q.token)] || 0n) + big0(q.units);
    const before = { usdc: await bal(USDC), stocks: {} };
    for (const t of tokens) before.stocks[t] = await bal(t);
    rec = { v: 1, spore: body, owner: me, step: 'brake', tokens, before: { usdc: String(before.usdc), stocks: S(before.stocks) }, held: { usdc: String(held.usdc), stocks: S(held.stocks) }, deltas: null, done: {} };
    const kept = save();
    const brakes = child ? childBrake(child, body) : [{ to: body, data: spData.withdrawAll(), value: '0x0' }];
    const n = brakes.length + 2 * (pre.sales || []).length + 2;
    say('Your wallet signs one step at a time: ' + n + ' signatures. Stopping halfway is safe: what came back stays in your wallet, and pressing Upgrade again goes on from there.'
      + (kept ? '' : ' (This browser cannot keep notes: if you stop, the stocks stay in your wallet unsold.)'));
    say('The brake: everything comes back to your wallet. Confirm in your wallet (' + n + ' signatures left)…');
    const deltas = { usdc: 0n, stocks: {} }; for (const t of tokens) deltas.stocks[t] = 0n;
    for (let i = 0; i < brakes.length; i++) {
      const r = await sendOne({ eth, owner: me, call: brakes[i], sleep });
      if (!child || i > 0) { deltas.usdc += await gained(USDC, r, before.usdc + deltas.usdc); for (const t of tokens) deltas.stocks[t] += await gained(t, r, before.stocks[t] + deltas.stocks[t]); }
      if (child) { rec.bi = i + 1; save(); }
    }
    if (child) { deltas.usdc = capH(deltas.usdc, held.usdc); for (const t of tokens) deltas.stocks[t] = capH(deltas.stocks[t], held.stocks[t] || 0n); }
    rec.deltas = { usdc: String(deltas.usdc), stocks: S(deltas.stocks) }; rec.step = 'sell'; save();
  } else {
    if (!rec) throw new Error('no upgrade of this Spore was stopped halfway');
    if (rec.step === 'brake') {
      /* braked, but its receipt was never seen here: what came back = now - before, at most what the Spore held when read */
      const cap = (a, b, h) => { const d = a > b ? a - b : 0n; return d > h ? h : d; };
      const deltas = { usdc: cap(await bal(USDC), big0(rec.before.usdc), big0(rec.held.usdc)), stocks: {} };
      for (const t of rec.tokens || []) deltas.stocks[t] = cap(await bal(t), big0(rec.before.stocks[t]), big0(rec.held.stocks[t]));
      rec.deltas = { usdc: String(deltas.usdc), stocks: S(deltas.stocks) }; rec.step = 'sell'; save();
    }
  }
  rec.done = rec.done || {};
  let left = upgradeStepsLeft(rec);
  if (rec.step === 'sell') {
    for (const t of Object.keys(rec.deltas.stocks)) {
      if (rec.done[t]) continue;
      const d = big0(rec.deltas.stocks[t]);
      if (d === 0n) continue;
      const have = await bal(t), units = d < have ? d : have;   /* never more than the brake returned, never more than the wallet holds */
      if (units === 0n) { rec.done[t] = { received: '0', none: true }; save(); left -= 2; continue; }
      let q = null;
      try { q = await readSales({ sp, owner: me, amounts: { [t]: units }, now: now() }); }
      catch (e) { throw new Error('The price of ' + shortT(t) + ' could not be read: it stays in your wallet. Press Upgrade again to go on from there.'); }
      const s = (q.sales || []).find((x) => lo(x.token) === t);
      if (!s || big0(s.units) !== units || !(big0(s.minOut) > 0n)) {
        const why = ((q.kind || []).find((x) => lo(x.token) === t) || {}).why || 'no sale for this amount';
        rec.done[t] = { received: '0', kind: why }; save(); left -= 2;
        say(shortT(t) + ' cannot be sold here (' + why + '): it stays in your wallet.'); continue;
      }
      try {
        say('Sell ' + shortT(t) + ' for at least ' + usd6(s.minOut) + ' USDC: approve. Confirm in your wallet (' + left + ' signatures left)…');
        await sendOne({ eth, owner: me, call: s.calls[0], sleep }); left--;
        const u0 = await bal(USDC);
        say('Sell ' + shortT(t) + ': the swap. Confirm in your wallet (' + left + ' signatures left)…');
        const r = await sendOne({ eth, owner: me, call: s.calls[1], sleep }); left--;
        rec.done[t] = { received: String(await gained(USDC, r, u0)), units: String(units) }; save();
      } catch (e) {
        throw new Error('Selling ' + shortT(t) + ' did not go through (' + String((e && e.message) || e).slice(0, 80) + '): it stays in your wallet. Press Upgrade again to go on from there.');
      }
    }
    rec.step = 'move'; save();
  }
  /* the move: the USDC the brake returned + the USDC the sales brought, never more than the wallet holds now */
  let amount = big0(rec.deltas.usdc);
  for (const t of Object.keys(rec.done)) amount += big0(rec.done[t].received);
  const have = await bal(USDC);
  if (amount > have) amount = have;
  if (amount > BigInt(maxRaw)) amount = BigInt(maxRaw);
  if (amount < UPGRADE_MIN) {
    store.del(key);
    throw new Error('Only ' + usd6(amount) + ' USDC came back from the brake and the sales, and the new Spore needs at least ' + usd6(UPGRADE_MIN) + '. Everything is in your wallet: type an amount and press Upgrade to add the rest from it.');
  }
  const plan = child ? { ok: true, calls: [{ to: USDC, data: spData.approve(lo(v16Factory), amount), value: '0x0' },
    { to: lo(v16Factory), data: SEL_MIGRATE_CHILD + adrW(body) + adrW(child.newA) + adrW(child.newB) + hex64(amount), value: '0x0' }] }
    : planUpgrade({ ...sp, principal: '0' }, { v16Factory, index, amountRaw: amount, maxRaw });
  if (!plan.ok) throw new Error('Not moved: ' + plan.why + '. What came back is in your wallet; press Upgrade again to go on.');
  say('Upgrade with ' + usd6(amount) + ' USDC: approve. Confirm in your wallet (2 signatures left)…');
  await sendOne({ eth, owner: me, call: plan.calls[0], sleep });
  say('Upgrade: the move. Confirm in your wallet (last signature)…');
  await sendOne({ eth, owner: me, call: plan.calls[1], sleep });
  store.del(key);
  const sold = Object.values(rec.done).filter((x) => big0(x.received) > 0n).length, inKind = Object.values(rec.done).filter((x) => x.kind).length;
  return { amount, sold, inKind, batched: false, deltas: rec.deltas, done: rec.done };
}

/** sends the plan: simulate the setters, read the balance, one batch (or one by one), wait for the chain to show the bets on */
export async function startSpore({ eth, owner, sp, potRaw = 0n, soloAvailable = false, purse = null, payeeListed = true, payeesMissing = null, purseBudget = null, say = () => {}, sleep = (ms) => new Promise((o) => setTimeout(o, ms)) }) {
  const p = planStart(sp, { potRaw, soloAvailable, purse, payeeListed, payeesMissing, purseBudget });
  if (!p.ok) throw new Error(p.why);
  const word = (h) => { const m = String(h || '').replace(/^0x/, '').slice(0, 64); return m.length === 64 ? BigInt('0x' + m) : null; };
  if (p.pot > 0n) {
    const bal = word(await eth('eth_call', [{ to: USDC, data: SP_SEL.balanceOf + owner.replace(/^0x/, '').toLowerCase().padStart(64, '0') }, 'latest']));
    if (bal === null) throw new Error('your USDC balance could not be read: nothing was sent');
    if (bal < p.pot) throw new Error('Your wallet holds ' + (Number(bal) / 1e6).toFixed(2) + ' USDC on Base and this needs ' + (Number(p.pot) / 1e6).toFixed(2) + ': nothing was sent.');
  }
  for (const c of p.calls) if (c.to === sp.address && !c.data.startsWith(SP_SEL.topUp)) await eth('eth_call', [{ from: owner, to: c.to, data: c.data }, 'latest']); /* the chain refuses = never signed */
  say('Start: ' + p.steps.join(', ') + '. Confirm in your wallet…');
  let batched = false;
  for (const params of [{ version: '2.0.0', chainId: '0x2105', from: owner, atomicRequired: true, calls: p.calls }, { version: '1.0', chainId: '0x2105', from: owner, calls: p.calls }]) {
    if (batched) break;
    try { await eth('wallet_sendCalls', [params]); batched = true; } catch (e) { if (!unsupported(e)) throw e; }
  }
  if (!batched) {
    say('Your wallet signs one call at a time: ' + p.calls.length + ' confirmations.');
    for (const c of p.calls) {
      const h = await eth('eth_sendTransaction', [{ from: owner, ...c }]);
      let r = null; for (let i = 0; i < 90 && !r; i++) { r = await eth('eth_getTransactionReceipt', [h]).catch(() => null); if (!r) await sleep(2000); }
      if (!r || r.status !== '0x1') throw new Error('a call ' + (r ? 'failed on chain' : 'has no receipt yet') + ': stopped there, check your wallet');
    }
    return { batched: false, steps: p.steps };
  }
  say('Sent in one signature: waiting for the chain…');
  const wantBets = p.calls.some((c) => c.data.startsWith(SP_SEL.setBetting));
  for (let i = 0; i < 60; i++) {
    await sleep(2000);
    const ok = wantBets ? word(await eth('eth_call', [{ to: sp.address, data: SP_SEL.betAdmitted }, 'latest']).catch(() => null)) === 1n : true;
    if (ok) return { batched: true, steps: p.steps };
  }
  throw new Error('not seen on chain after 2 minutes: check your wallet before pressing again');
}
