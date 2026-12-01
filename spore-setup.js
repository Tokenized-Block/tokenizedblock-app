/* Spore "Start it": everything a grown Spore needs to play, in ONE wallet signature (Phil 2026-11-30: "why doesn't the Spore choose
 *   itself, everything pre-set so I only have to sign").
 *   What the Spore already chooses by itself (its DNA + the keeper): which stock, YES or NO, when, solo or not. What only the owner can
 *   set, because it is the owner's money: the caps (how much a bet, how much a day) and the bet pot. This module pre-sets the caps to the
 *   recommended rows the page already offers (bets 0.10 / 0.50 a day, solo 1.30 / 3.90 a day) and the pot, and sends them as one batch
 *   (wallet_sendCalls); a wallet without batches gets the same calls one by one. Nothing is sent before the chain accepts each setter.
 *   NE PROUVE PAS: that a wallet shows the batch as one signature (EIP-5792 support varies); the topUp is not simulated before its approve
 *   is mined (it needs the allowance) — the balance is read first instead. */
import { spData, SP_SEL } from './spore.js';

export const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
export const START_BETS = Object.freeze({ perBet: 100000n, perDay: 500000n });     /* = BET_STEPS[1] on the page */
export const START_SOLO = Object.freeze({ perBet: 1300000n, perDay: 3900000n });   /* = SOLO_STEPS[1] on the page */
export const START_POT = 5000000n;                                                  /* a day of both caps (0.50 + 3.90 = 4.40), rounded up */
const ADR = /^0x[0-9a-f]{40}$/;

/** the calls to sign, or why not yet; pure (tested) */
/* 2026-11-30 (Phil: "make Start it free"): no USDC by default; the Spore fills its own pot from its idle vault USDC (spore.js POT_SHARE_BPS) */
export function planStart(sp, { potRaw = 0n, soloAvailable = false } = {}) {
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
 *  cannot change, so its SOLE owner moves it to the v1.6 factory, same DNA, no fee, from 10 USDC, once. The v1.6 factory names the old
 *  Spore by its INDEX i in the v1.5 factory's spores(i), and only i < oldCount() (the v1.5 sporeCount() snapshot taken when the factories
 *  were linked: a Spore hatched on v1.5 after that cannot move). One signature: withdrawAll() first when it is not braked yet (principal
 *  > 0: its USDC and its stocks come back to the wallet, the stocks in kind), then an EXACT approve of the amount to the v1.6 factory,
 *  then v16Factory.migrate(i, amount). The amount defaults to the USDC the owner gets back (its cash + the USDC of each vault, as
 *  /api/spores read them), at least UPGRADE_MIN, at most maxRaw (the factory's MAX_DEPOSIT). planUpgrade is pure: `index` comes from
 *  oldIndexOf() (chain reads). */
export const UPGRADE_MIN = 10000000n;                   /* migrate() refuses under 10 USDC (70d9893, review L) */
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
export function planUpgrade(sp, { v16Factory = null, amountRaw = null, index = null, maxRaw = UPGRADE_MAX } = {}) {
  const f = String(v16Factory || '').toLowerCase(), old = String((sp && sp.address) || '').toLowerCase();
  if (!sp || !ADR.test(old)) return { ok: false, why: 'this Spore is not read yet' };
  if (!ADR.test(f) || f === old) return { ok: false, why: 'the new Spore factory is not open yet' };
  if ((sp.owners || []).length !== 1) return { ok: false, why: 'only a Spore with one owner can move' };
  if (!sp.revealed || !/^0x[0-9a-f]{64}$/i.test(String(sp.dna || '')) || /^0x0+$/i.test(String(sp.dna))) return { ok: false, why: 'it is reading its DNA: nothing to move yet' };
  let i = null; try { i = index == null || index === '' ? null : BigInt(index); } catch (_) { i = null; }
  if (i === null || i < 0n) return { ok: false, why: 'its place in the old factory is not read yet' };
  const braked = big0(sp.principal) === 0n, back = braked ? 0n : upgradeBack(sp);
  const x = amountRaw == null ? upgradeDefault(sp, maxRaw) : big0(amountRaw);
  if (x < UPGRADE_MIN) return { ok: false, why: 'at least ' + (Number(UPGRADE_MIN) / 1e6).toFixed(2) + ' USDC' };
  if (x > BigInt(maxRaw)) return { ok: false, why: 'at most ' + (Number(maxRaw) / 1e6).toFixed(2) + ' USDC' };
  const calls = [];
  if (!braked) calls.push({ to: old, data: spData.withdrawAll(), value: '0x0' });
  calls.push({ to: USDC, data: spData.approve(f, x), value: '0x0' });
  calls.push({ to: f, data: SEL_MIGRATE + hex64(i) + hex64(x), value: '0x0' });
  return { ok: true, amount: x, index: i, braked, back, calls };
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
/** one batch (or one by one, each receipt read); resolves once the wallet accepted / every receipt is status 1 */
export async function sendPlan({ eth, owner, calls, say = () => {}, sleep = (ms) => new Promise((o) => setTimeout(o, ms)) }) {
  for (const params of [{ version: '2.0.0', chainId: '0x2105', from: owner, atomicRequired: true, calls }, { version: '1.0', chainId: '0x2105', from: owner, calls }]) {
    try { await eth('wallet_sendCalls', [params]); say('Sent in one signature: waiting for the chain…'); await sleep(6000); return { batched: true }; } catch (e) { if (!unsupported(e)) throw e; }
  }
  for (const c of calls) {
    const h = await eth('eth_sendTransaction', [{ from: owner, ...c }]);
    let r = null; for (let i = 0; i < 90 && !r; i++) { r = await eth('eth_getTransactionReceipt', [h]).catch(() => null); if (!r) await sleep(2000); }
    if (!r || r.status !== '0x1') throw new Error('a call ' + (r ? 'failed on chain' : 'has no receipt yet') + ': stopped there, check your wallet');
  }
  return { batched: false };
}

const unsupported = (e) => e && (e.code === 4200 || e.code === -32601 || e.code === -32602 || /not supported|does not exist|unsupported|version/i.test(String(e.message)));

/** sends the plan: simulate the setters, read the balance, one batch (or one by one), wait for the chain to show the bets on */
export async function startSpore({ eth, owner, sp, potRaw = 0n, soloAvailable = false, say = () => {}, sleep = (ms) => new Promise((o) => setTimeout(o, ms)) }) {
  const p = planStart(sp, { potRaw, soloAvailable });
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
