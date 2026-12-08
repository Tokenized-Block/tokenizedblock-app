/* 2026-12-08 (Phil: "make the keeper able to restart it, and above all it must not block the Spore"): an AWAKE Spore whose vault stayed
 *   PAUSED with money in it (its start() failed at a wake: AnchorMoved, LossLimit, unpriced) had no rule that ever restarted it: wake()
 *   was only sent to an asleep Spore. It now wakes (wake() = start() on each non-running vault) as soon as restartOk says the contract's own
 *   start() guards pass. wake() would also start a STOPPED vault (loss stop) whose guards pass, which Spore.sol feed() keeps for an owner
 *   only: the rule never wakes while a stopped vault holding money could restart (or is unread).
 *   PROVES: the pure rule (spore.js decideBody) and the keeper's read gate (text). DOES NOT PROVE: the chain; restartOk is checkStart(),
 *   which can be wrong if the price moves between the read and the wake (then start() reverts inside wake's try: gas only). */
import { readFileSync } from 'node:fs';
import * as S from './spore.js';

let ok = 0, ko = 0;
const t = (nom, v) => { if (v) { ok++; console.log('  ok  ' + nom); } else { ko++; console.log('  KO  ' + nom); } };

/* all-ones DNA: sleeps under 70 %, wakes at 85 % (test-spore-degel-20261208.mjs) */
const A = '0x' + 'a'.repeat(40);
const V = (value, extra = {}) => ({ usdcBalance: 0n, valueAtTwap: value, priced: true, stockBalance: 1n, status: 1, ...extra });
const base = { address: A, dna: (1n << 256n) - 1n, commitBlock: 10, grownCount: 3, pickCount: 3, principal: 13500000n, cash: 0n, asleep: false, temperament: 1, breedLeft: 0, breedMaxUsdc: 0n,
  weightsBps: [4000, 3000, 3000], lent: 0n };
const body = (v0, more = {}) => ({ ...base, vaults: [V(5400000n, v0), V(4050000n, { restartOk: true }), V(4050000n, { restartOk: true })], ...more });

const d = S.decideBody(body({ status: 2, restartOk: true }), 99);
t('awake, a paused vault holding stock can start again -> wake', d.kind === 'wake' && /paused/.test(d.why));
t('awake, the paused vault cannot start yet (restartOk false) -> no wake', S.decideBody(body({ status: 2, restartOk: false }), 99).kind !== 'wake');
t('awake, restart unread (null) -> no wake', S.decideBody(body({ status: 2, restartOk: null }), 99).kind !== 'wake');
t('awake, the paused vault is EMPTY -> no wake (nothing to restart, ZeroAmount)', S.decideBody(body({ status: 2, restartOk: false, usdcBalance: 0n, stockBalance: 0n, valueAtTwap: 0n }), 99).kind !== 'wake');
t('no paused vault -> no such wake', S.decideBody(body({}), 99).kind !== 'wake');
t('ASLEEP Spore with a restartable paused vault -> not this rule (its patience decides)',
  S.decideBody({ ...body({ status: 2, restartOk: true }), asleep: true, asleepRounds: 0, vaults: body({ status: 2, restartOk: true }).vaults.map((v) => ({ ...v, status: 2 })) }, 99).kind !== 'wake');
/* the stopped-vault guard */
const stopped = (x) => ({ ...base, vaults: [V(5400000n, { status: 2, restartOk: true }), V(4050000n, { status: 3, ...x }), V(4050000n, { restartOk: true })] });
t('a STOPPED vault holding money that wake would restart -> no wake (an owner restarts a loss stop)', S.decideBody(stopped({ restartOk: true }), 99).kind !== 'wake');
t('a stopped vault with restart unread -> no wake', S.decideBody(stopped({ restartOk: null }), 99).kind !== 'wake');
t('a stopped vault that would NOT restart -> wake', S.decideBody(stopped({ restartOk: false }), 99).kind === 'wake');
t('an EMPTY stopped vault -> wake (start() refuses it: ZeroAmount)', S.decideBody(stopped({ restartOk: null, usdcBalance: 0n, stockBalance: 0n, valueAtTwap: 0n }), 99).kind === 'wake');
/* the unfreeze wake keeps the same guard */
const dort = { ...base, asleep: true, asleepRounds: 1, vaults: [V(5400000n, { status: 2, longFrozen: true, restartOk: true }), V(4050000n, { status: 3, restartOk: true }), V(4050000n, { status: 2, restartOk: true })] };
t('unfreeze wake: blocked too by a stopped vault holding money that would restart', S.decideBody(dort, 99).kind !== 'wake');
t('unfreeze wake: passes when that stopped vault would not restart', S.decideBody({ ...dort, vaults: dort.vaults.map((v, i) => (i === 1 ? { ...v, restartOk: false } : v)) }, 99).kind === 'wake');

/* the keeper reads restartOk for an awake Spore's paused vault holding money, not only for a frozen one */
const K = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8');
t('keeper: the rootAnchor read also runs for a paused vault of an awake Spore', /x\.status === 2 && !endormie/.test(K));

console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
