/* 2026-12-08 (Phil: "the Spore must unfreeze by itself"): a vault frozen by its 6 h price is re-anchored by its Spore (sleep, then wake
 *   the next round), only when every vault it pauses is predicted to start again (restartOk, from AgentVault.sol start() guards).
 *   PROVES: the pure rule (spore.js decideBody) and the 6 h freeze test (agent-vault.js longFrozen) on hand-made states.
 *   DOES NOT PROVE: the chain. The sleep + wake re-anchor itself was rehearsed on a base-anvil fork on 07/12 (3 vaults re-anchored, no
 *   USDC moved); restartOk's prediction is checkStart(), which can be wrong if the price moves between the read and the wake. */
import * as S from './spore.js';
import { longFrozen, LIMITS } from './agent-vault.js';

let ok = 0, ko = 0;
const t = (nom, v) => { if (v) { ok++; console.log('  ok  ' + nom); } else { ko++; console.log('  KO  ' + nom); } };

/* longFrozen: only the 6 h distance, only when read, any status */
const st = (long, anchor, extra = {}) => ({ anchored: true, longPriced: true, longTwapTick: long, anchorTick: anchor, twapTick: anchor, priced: true, status: 1, ...extra });
t('6 h TWAP 1084 ticks from its anchor -> long frozen', longFrozen(st(-1084, 0)) === true);
t('exactly 1000 ticks -> not frozen (the contract reverts only ABOVE the limit)', longFrozen(st(LIMITS.MAX_ANCHOR_DRIFT_TICKS, 0)) === false);
t('6 h price unread -> not frozen (an unread tick proves nothing)', longFrozen(st(5000, 0, { longPriced: false })) === false);
t('frozen by the 30 min price alone -> NOT long frozen (a re-anchor would not lift it: no sleep loop)', longFrozen(st(0, 0, { twapTick: 2000 })) === false);
t('a paused vault keeps its old anchor -> still long frozen (so its Spore wakes it)', longFrozen(st(1500, 0, { status: 2 })) === true);

/* the body brain: all-ones DNA (sleeps under 70 %, wakes at 85 %, patience 30 rounds) */
const A = '0x' + 'a'.repeat(40);
const V = (value, extra = {}) => ({ usdcBalance: 0n, valueAtTwap: value, priced: true, stockBalance: 1n, status: 1, ...extra });
const base = { address: A, dna: (1n << 256n) - 1n, commitBlock: 10, grownCount: 3, pickCount: 3, principal: 13500000n, cash: 0n, asleep: false, temperament: 1, breedLeft: 0, breedMaxUsdc: 0n,
  weightsBps: [4000, 3000, 3000], lent: 0n, vaults: [V(5400000n), V(4050000n), V(4050000n)] };
const gelee = { ...base, vaults: [V(5400000n, { longFrozen: true, restartOk: true }), V(4050000n, { restartOk: true }), V(4050000n, { restartOk: true })] };
const d1 = S.decideBody(gelee, 99);
t('a running vault frozen, every vault would start again -> sleep (to re-anchor)', d1.kind === 'sleep' && /frozen/.test(d1.why));
t('no frozen vault -> no such sleep', S.decideBody(base, 99).kind !== 'sleep');
t('one vault would NOT start again (holds stock beyond its rootAnchor) -> no sleep (it would stay paused without its loss check)',
  S.decideBody({ ...gelee, vaults: [gelee.vaults[0], { ...gelee.vaults[1], restartOk: false }, gelee.vaults[2]] }, 99).kind !== 'sleep');
t('restart unread (null) -> no sleep (never decided on a missing read)',
  S.decideBody({ ...gelee, vaults: [{ ...gelee.vaults[0], restartOk: null }, gelee.vaults[1], gelee.vaults[2]] }, 99).kind !== 'sleep');
t('below its wake line -> no freeze sleep (it would stay asleep)',
  S.decideBody({ ...gelee, principal: 13500000n * 100n / 80n }, 99).kind !== 'sleep');
t('frozen vault already paused/stopped (a failed restart) -> no sleep again (no loop)',
  S.decideBody({ ...gelee, vaults: [{ ...gelee.vaults[0], status: 3 }, gelee.vaults[1], gelee.vaults[2]] }, 99).kind !== 'sleep');
t('lent unread -> no sleep', S.decideBody({ ...gelee, lent: null }, 99).kind !== 'sleep');

const dort = { ...gelee, asleep: true, vaults: gelee.vaults.map((v) => ({ ...v, status: 2 })) };
t('asleep 0 rounds -> waits one round', S.decideBody({ ...dort, asleepRounds: 0 }, 99).kind === 'none');
const d2 = S.decideBody({ ...dort, asleepRounds: 1 }, 99);
t('asleep 1 round, frozen vault paused, all would start -> wake right away (not after 30 rounds of patience)', d2.kind === 'wake' && /re-anchor/.test(d2.why));
t('asleep, one paused vault would not start -> no early wake (its patience rule still applies later)',
  S.decideBody({ ...dort, asleepRounds: 1, vaults: [dort.vaults[0], { ...dort.vaults[1], restartOk: false }, dort.vaults[2]] }, 99).kind === 'none');
/* live 08/12 (game927): 13 asleep Spores whose STOPPED vaults (loss limit) kept an old anchor */
const arrete = { ...gelee, asleep: true, asleepRounds: 1, vaults: gelee.vaults.map((v) => ({ ...v, status: 3, restartOk: false })) };
t('asleep, its frozen vault STOPPED (loss limit) -> no early wake (the patience rule only)', S.decideBody(arrete, 99).kind === 'none');
t('awake, its only frozen vault STOPPED -> no freeze sleep', S.decideBody({ ...arrete, asleep: false, vaults: [{ ...gelee.vaults[0], status: 3 }, gelee.vaults[1], gelee.vaults[2]] }, 99).kind !== 'sleep');
/* live 08/12 (game928): 0xebaf... has an EMPTY running vault (start() would revert ZeroAmount: restartOk false); 0x6a7d... is all empty */
const videV = { usdcBalance: 0n, valueAtTwap: 0n, priced: true, stockBalance: 0n, status: 1, restartOk: false };
t('an EMPTY running vault that cannot start does not block the unfreeze (nothing to protect; a feed starts it)',
  S.decideBody({ ...gelee, vaults: [...gelee.vaults, videV] }, 99).kind === 'sleep');
t('the frozen vault itself EMPTY -> nothing (no gas for a sleep and a wake that re-anchor nothing)',
  S.decideBody({ ...gelee, principal: 9000000n, vaults: [{ ...videV, longFrozen: true }, gelee.vaults[1], gelee.vaults[2]] }, 99).kind === 'none');
t('balances unread is never read as empty', S.decideBody({ ...gelee, vaults: [...gelee.vaults, { ...videV, usdcBalance: undefined }] }, 99).kind !== 'sleep');
t('asleep with no frozen vault -> the old patience rule only', S.decideBody({ ...base, asleep: true, asleepRounds: 1 }, 99).kind === 'none'
  && S.decideBody({ ...base, asleep: true, asleepRounds: 30 }, 99).kind === 'wake');

console.log(ok + '/' + (ok + ko));
process.exit(ko ? 1 : 0);
