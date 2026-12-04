/* test-spore-20261129.mjs -- spore.js (pure): selectors = the compiled Spore ABI (D:\tmp\forge-spore\out, when present), calldata, the
 *   BODY BRAIN decideBody (one action per round, in its order), choosePartner (the blocks choose), voice. NE PROUVE PAS: the chain, the
 *   keeper's sending, the page. */
import { readFileSync, existsSync } from 'node:fs';
import * as S from './spore.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + JSON.stringify(d, (k, v) => (typeof v === 'bigint' ? v.toString() : v)).slice(0, 300) : '')); } };

/* (A) selectors against the compiled ABI */
const OUT = 'D:/tmp/forge-spore/out/Spore.sol/';
if (existsSync(OUT + 'SporeBody.json')) {
  const body = JSON.parse(readFileSync(OUT + 'SporeBody.json', 'utf8')).methodIdentifiers;
  const fac = JSON.parse(readFileSync(OUT + 'SporeFactory.json', 'utf8')).methodIdentifiers;
  /* 2026-12-04: v1.7 removed note() / constitution() from the source (Spore.sol: never called); bodies v1.0-v1.6 still carry them on chain,
   *   so they are checked as signatures, like the live v1.2 factory calls, and no longer against the current compiled ABI */
  const { selecteur: sigOf } = await import('./keccak.js');
  t('legacy body selectors (v1.0-v1.6) = their signatures: note(bytes32,bytes32), constitution()',
    S.SP_SEL.note === sigOf('note(bytes32,bytes32)').toLowerCase() && S.SP_SEL.constitution === sigOf('constitution()').toLowerCase());
  const want = { reveal: 'reveal()', grow: 'grow()', feed: 'feed(uint256,uint256)', pull: 'pull(uint256,uint256)', sleep: 'sleep()', wake: 'wake()',
    dna: 'dna()', commitBlock: 'commitBlock()', temperament: 'temperament()', picks: 'picks()', grownCount: 'grownCount()', vaultCount: 'vaultCount()', vaults: 'vaults(uint256)',
    principal: 'principal()', asleep: 'asleep()', keeper: 'keeper()', breedLeft: 'breedLeft()', breedMaxUsdc: 'breedMaxUsdc()', owners: 'owners(uint256)', weightsBps: 'weightsBps(uint256)' };
  const bad = Object.entries(want).filter(([k, sig]) => S.SP_SEL[k] !== '0x' + body[sig]);
  t('body selectors = the compiled SporeBody ABI (' + Object.keys(want).length + ')', bad.length === 0, bad);
  /* v1.4 (29/11): the compiled factory is v1.4 (hatch(uint256), MIN/MAX_DEPOSIT, FEE_BPS, fees); the LIVE v1.2 one keeps hatch() / PRICE /
   *   FEE until the switch: those are checked as signatures (the page speaks to both), the v1.4 ones against the compiled ABI */
  const fw = { breed: 'breed(address,address,uint256,uint256)', hatchAmount: 'hatch(uint256)', MIN_DEPOSIT: 'MIN_DEPOSIT()', MAX_DEPOSIT: 'MAX_DEPOSIT()', FEE_BPS: 'FEE_BPS()',
    feesPending: 'feesPending()', flushFees: 'flushFees(uint256)', FEE_GAME: 'FEE_GAME()', KEEPER: 'KEEPER()', sporeCount: 'sporeCount()', spores: 'spores(uint256)' };
  const badF = Object.entries(fw).filter(([k, sig]) => S.SP_SEL[k] !== '0x' + fac[sig]);
  t('factory selectors = the compiled SporeFactory v1.4 ABI', badF.length === 0, badF);
  const { selecteur: sel } = await import('./keccak.js');
  t('the live v1.2 factory calls stay right (hatch(), PRICE(), FEE()) until the switch', S.SP_SEL.hatch === sel('hatch()').toLowerCase() && S.SP_SEL.PRICE === sel('PRICE()').toLowerCase() && S.SP_SEL.FEE === sel('FEE()').toLowerCase());
  const bw = { setBetting: 'setBetting(uint64,uint64)', bet: 'bet(uint256,uint8,uint256)', betAdmitted: 'betAdmitted()', betVault: 'betVault()', GAME: 'GAME()' };
  const badB = Object.entries(bw).filter(([k, sig]) => S.SP_SEL[k] !== '0x' + body[sig]);
  t('v1.4 bet selectors = the compiled SporeBody ABI', badB.length === 0, badB);
  t('brake selectors = the compiled ABI: withdrawAll(), reclaim(address)', S.SP_SEL.withdrawAll === '0x' + body['withdrawAll()'] && S.SP_SEL.reclaim === '0x' + body['reclaim(address)'], [S.SP_SEL.withdrawAll, S.SP_SEL.reclaim]);
  const R7 = 'D:/tmp/forge-agentvault/out/AgentVaultFactory.sol/AgentVaultFactory.json';
  if (existsSync(R7)) t('pairAt(uint256) = the compiled AgentVault R7 factory ABI', S.SP_SEL.pairAt === '0x' + JSON.parse(readFileSync(R7, 'utf8')).methodIdentifiers['pairAt(uint256)']);
  const pg = readFileSync(new URL('./spore-page.js', import.meta.url), 'utf8');
  t('the page types no selector by hand (every call through spData)', !/'0x[0-9a-f]{8}'/.test(pg.replace(/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913/g, '')) && pg.includes('spData.withdrawAll()') && pg.includes('spData.reclaim(k.address)') && pg.includes('spData.pairAt(i)'));
} else console.log('  (skip) compiled Spore ABI not found: run base-forge build in D:\\tmp\\forge-spore');

/* (B) calldata */
t('feed(2, 1.5 USDC) / pull / breed calldata', S.spData.feed(2, 1500000n) === S.SP_SEL.feed + '2'.padStart(64, '0') + (1500000).toString(16).padStart(64, '0')
  && S.spData.breed('0x' + '1'.repeat(40), '0x' + '2'.repeat(40), 1n, 2n).length === 10 + 64 * 4);

/* (C) the body brain */
const A = '0x' + 'a'.repeat(40);
const V = (usdc, value, priced = true, stock = 1n) => ({ usdcBalance: usdc, valueAtTwap: value, priced, stockBalance: stock });
/* an all-ones DNA: every gene at 1 (drift 3 %, sleeps under 70 %, wakes at 85 %), so the cases below are exact */
const base = { address: A, dna: (1n << 256n) - 1n, commitBlock: 10, grownCount: 3, pickCount: 3, principal: 13500000n, cash: 0n, asleep: false, temperament: 1, breedLeft: 0, breedMaxUsdc: 0n,
  weightsBps: [4000, 3000, 3000], vaults: [V(0n, 5400000n), V(0n, 4050000n), V(0n, 4050000n)] };
t('no DNA, block not past -> wait; past -> reveal', S.decideBody({ ...base, dna: 0n }, 10).kind === 'none' && S.decideBody({ ...base, dna: 0n }, 11).kind === 'reveal');
t('revealed, 1 of 3 grown -> grow', S.decideBody({ ...base, grownCount: 1 }, 99).kind === 'grow');
t('balanced -> nothing', S.decideBody(base, 99).kind === 'none');
const low = { ...base, vaults: [V(0n, 3000000n), V(0n, 2000000n), V(0n, 2000000n)] }; /* 7 / 13.5 = 52 % */
t('worth < 60 % of what was put in -> sleep', S.decideBody(low, 99).kind === 'sleep');
t('asleep, healthy again: it waits its patience (30 rounds for this DNA), then wakes; asleep and weak -> nothing', S.decideBody({ ...base, asleep: true, asleepRounds: 0 }, 99).kind === 'none' && S.decideBody({ ...base, asleep: true, asleepRounds: 30 }, 99).kind === 'wake' && S.decideBody({ ...low, asleep: true, asleepRounds: 99 }, 99).kind === 'none');
t('a vault holding stock but unpriced -> nothing (never decide on a missing price)', S.decideBody({ ...base, vaults: [V(0n, 0n, false, 5n), V(0n, 4050000n), V(0n, 4050000n)] }, 99).kind === 'none');
const skew = { ...base, cash: 2000000n, vaults: [V(3000000n, 8000000n), V(0n, 2000000n), V(0n, 2000000n)] };
const d1 = S.decideBody(skew, 99);
t('cash in the body + an underweight vault -> feed it', d1.kind === 'feed' && d1.i === 1 && d1.amount >= S.MIN_MOVE, d1);
const d2 = S.decideBody({ ...skew, cash: 0n }, 99);
t('no cash, overweight vault with idle USDC -> pull from it', d2.kind === 'pull' && d2.i === 0 && d2.amount <= 3000000n, d2);
t('a breeding left keeps its gift as a reserve (no feed below it)', S.decideBody({ ...skew, breedLeft: 1, breedMaxUsdc: 2000000n }, 99).kind !== 'feed');
t('a STOPPED vault is never a feed target (only its owner refills it)', S.decideBody({ ...skew, vaults: [V(3000000n, 8000000n), { ...V(0n, 2000000n), status: 3 }, { ...V(0n, 2000000n), status: 3 }] }, 99).kind !== 'feed');
t('all vaults sold out after trading -> the Spore rests (then wakes and re-buys); fresh vaults never traded -> no rest', S.decideBody({ ...base, vaults: [{ ...V(4000000n, 4000000n, true, 0n), tradeCount: 2n }, { ...V(4000000n, 4000000n, true, 0n), tradeCount: 1n }, { ...V(5000000n, 5000000n, true, 0n), tradeCount: 3n }] }, 99).kind === 'sleep'
  && S.decideBody({ ...base, vaults: [{ ...V(4500000n, 4500000n, true, 0n), tradeCount: 0n }, { ...V(4500000n, 4500000n, true, 0n), tradeCount: 0n }, { ...V(4500000n, 4500000n, true, 0n), tradeCount: 0n }] }, 99).kind !== 'sleep');
t('hold rules by temperament stay inside the vault bounds (<= 9.5 %, sell-loss >= 3 points under the 20 % stop)', S.HOLD_RULES.every((r) => r.takeProfitPct <= 9.5 && r.sellLossPct <= 17 && r.sellLossPct >= 1) && S.sporeHoldRule(2).strategy === 'hold' && S.sporeHoldRule(2).sellLossPct === 4);
t('a nervous Spore rebalances at a smaller drift than a calm one', S.DRIFT_BPS[2] < S.DRIFT_BPS[0]);
t('no vault grew but the cash is there -> nothing (never a throw); worth nothing at all -> sleep', S.decideBody({ ...base, vaults: [], cash: 13500000n }, 99).kind === 'none' && S.decideBody({ ...base, vaults: [] }, 99).kind === 'sleep');

/* (D) the blocks choose their partner */
const rich = (addr, picks, temp) => ({ ...base, address: addr, picks, temperament: temp, breedLeft: 1, breedMaxUsdc: 3000000n, cash: 3000000n,
  vaults: [V(0n, 6000000n), V(0n, 4000000n), V(0n, 4000000n)] }); /* 17 >= 105 % of 13.5 */
const me = rich(A, [0, 1, 2], 1);
const p1 = rich('0x' + 'b'.repeat(40), [0, 1, 3], 2), p2 = rich('0x' + 'c'.repeat(40), [5, 6, 7], 1), poor = { ...rich('0x' + 'd'.repeat(40), [4, 5, 6], 0), vaults: [V(0n, 1000000n)] };
const c = S.choosePartner(me, [p1, p2, poor]);
t('its own taste decides: mateLike 1 (all-ones DNA) picks the SIMILAR basket (2 shared)', c && c.partner === p1.address && c.fromMe === 3000000n, c);
const cd = S.choosePartner({ ...me, dna: 1n }, [p1, p2, { ...p1, dna: 1n }, { ...p2, dna: 1n }].map((x, i) => ({ ...x, address: x.address.slice(0, 41) + String(i) })));
const differents = [1, 3].map((i) => p2.address.slice(0, 41) + String(i));
t('mateLike 0 (a near-zero DNA) picks a most DIFFERENT basket (none shared: one of the p2 copies)', !!cd && differents.includes(cd.partner) && cd.why.includes('different'), cd);
t('a sick or asleep Spore never breeds', S.choosePartner({ ...me, asleep: true }, [p2]) === null && S.choosePartner(me, [poor]) === null);
t('no breeding left -> no partner', S.choosePartner({ ...me, breedLeft: 0 }, [p2]) === null);
/* 01/12 (Phil: "relax the rule for children"): DNA threshold - 25 points, never under 75 %: 85 % now breeds, 70 % still does not */
{ const at = (pct) => ({ vaults: [V(0n, BigInt(Math.round(13_500_000 * pct / 100)) - 3_000_000n)] });   /* its 3 USDC cash counts in its value */
  t('relaxed: both parents at 85 % of what was put in can breed; at 70 % (under the 75 % floor) they cannot',
    !!S.choosePartner({ ...me, ...at(85) }, [{ ...p2, ...at(85) }]) && S.choosePartner({ ...me, ...at(70) }, [{ ...p2, ...at(85) }]) === null && S.BREED_FLOOR_BPS === 7000n && S.BREED_SLACK_BPS === 3000n); }

/* 01/12 (Phil): the richer sibling tops up the poorer one to the 1 USDC each parent must give, then they breed */
{ const P = '0x' + '11'.repeat(20), Q = '0x' + '22'.repeat(20);
  const s2 = { ...rich(A, [0, 1, 2], 1), owners: [P], cash: 2_150_000n }, s1 = { ...rich('0x' + 'e'.repeat(40), [5, 6, 7], 1), owners: [P], cash: 980_000n };
  const h = S.decideBreedHelp(s2, [s1]);
  t('breed help: Spore 2 (2.15 cash) gives Spore 1 (0.98) the 0.02 it lacks, same person', h && h.kind === 'give' && h.to === s1.address && h.amount === 20_000n, h);
  t('breed help: never to another person, never when the pair has under 2 USDC together, never when the giver would fall under 1',
    S.decideBreedHelp(s2, [{ ...s1, owners: [Q] }]) === null && S.decideBreedHelp({ ...s2, cash: 1_000_000n }, [s1]) === null && S.decideBreedHelp({ ...s2, cash: 1_010_000n }, [s1]) === null
    && S.decideBreedHelp(s2, [{ ...s1, cash: 1_000_000n }]) === null && S.decideBreedHelp(s2, [{ ...s1, breedLeft: 0 }]) === null); }

/* (E) voice */
t('each temperament speaks its own line', S.voice(0, 'sleep') !== S.voice(2, 'sleep') && S.voice(1, 'grow', 'NVDA').includes('NVDA'));

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
