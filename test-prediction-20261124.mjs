/* test-prediction-20261124.mjs -- the prediction game, app side: (A) the deploy page checks (prediction-deployer.js + the page's order
 *   of checks), the recorder; (B) the game page logic (prediction.js); (C) the settle trigger (prediction-keeper.js): due detection, no
 *   double send, budget, nothing without a record / key; (D) the server wiring; (E) nothing runs while the deployed record is null.
 * DOES NOT PROVE: a real deploy, a real bet or a real settle on Base (no fork run here), the look in a browser. */
import { readFileSync, existsSync } from 'node:fs';
import { PREDICTION_V1 as D } from './prediction-v1-deploiement.js';
import { PREDICTION_V1_DEPLOYE } from './prediction-v1-deploye.js';
import * as P from './prediction-deployer.js';
import * as G from './prediction.js';
import * as K from './prediction-keeper.js';
import { noteDeploy, decision, recordText, GETTERS } from './contracts/noter-deploiement-prediction-v1.mjs';
import { adresseDe } from './signeur-secp256k1.js';
import { selecteur } from './keccak.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + JSON.stringify(d, (k, v) => (typeof v === 'bigint' ? v.toString() : v)).slice(0, 300) : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
const aw = (a) => a.slice(2).padStart(64, '0');
const clone = (o) => JSON.parse(JSON.stringify(o));

/* ===================== (A) deploy ===================== */
console.log('(A) deploy page checks');
t('record intact, 54 ring calls, 9 assets', P.recordIntegrity(D).length === 0 && D.cardinality.calls.length === 54 && D.assets.length === 9, P.recordIntegrity(D));
t('sha256 of the creation BYTES = the frozen one (c0a147...)', (await P.sha256Bytes(D.creation)) === P.FROZEN_CREATION_SHA256 && P.FROZEN_CREATION_SHA256.startsWith('c0a147'));
t('ring selector computed = 0x32148f67 (the forge record)', P.CARDINALITY_SELECTOR === '0x32148f67');
t('owner = fee recipient = PACK_V4.deployer', D.owner === (await import('./economie-v4-pack-deploiement.js')).PACK_V4.deployer && D.feeRecipient === D.owner);
{ const x = clone(D); x.creation = x.creation.slice(0, -2) + 'ff'; t('a changed creation byte: the sha256 recomputed differs', (await P.sha256Bytes(x.creation)) !== P.FROZEN_CREATION_SHA256); }
{ const x = clone(D); x.creationSha256 = '0'.repeat(64); t('a record naming another sha256 is refused', P.recordIntegrity(x).includes('creation sha256 is not the frozen one')); }
{ const x = clone(D); [x.cardinality.calls[0], x.cardinality.calls[1]] = [x.cardinality.calls[1], x.cardinality.calls[0]]; t('ring calls out of order are refused', P.recordIntegrity(x).some((s) => /increasing order/.test(s))); }
{ const x = clone(D); x.fixture = true; t('a test copy is refused', P.recordIntegrity(x).includes('a test copy')); }
const slot0 = (card, next) => '0x' + w(1) + w(5) + w(0) + w(card) + w(next) + w(1);
t('decodeSlot0 reads words 3 and 4', JSON.stringify(P.decodeSlot0(slot0(1801, 2401))) === '{"cardinality":1801,"next":2401}' && P.decodeSlot0('0x12') === null);
const ringsAt = (f) => Object.fromEntries(D.assets.map((a, i) => [a.pool, f(a, i)]));
let R = ringsAt(() => ({ cardinality: 1801, next: 1801 }));
let n = P.nextRingCall(D, R);
t('next ring call from 1801: step 1 = ' + D.assets[0].sym + ' -> 2401', n.k === 0 && n.call.newCardinalityNext === 2401 && n.call.pool === D.assets[0].pool);
R[D.assets[0].pool] = { cardinality: 1801, next: 2401 };
n = P.nextRingCall(D, R);
t('after step 1 reads 2401: step 2 (-> 3001)', n.k === 1 && n.call.newCardinalityNext === 3001);
R[D.assets[0].pool] = { cardinality: 1801, next: 5401 };
n = P.nextRingCall(D, R);
t('a pool grown by someone else is skipped (no double step)', n.k === 6 && n.call.pool === D.assets[1].pool && P.ringProgress(D, R) === 6);
t('a ring call out of order is refused', P.ringCallChecks(D, { chainId: '0x2105', rings: R, k: 7 }).includes('not the next call in order'));
t('a ring call on another chain is refused', P.ringCallChecks(D, { chainId: '0x1', rings: R, k: 6 }).some((s) => /Base/.test(s)));
t('an already reached ring call is refused', P.ringCallChecks(D, { chainId: '0x2105', rings: R, k: 0 }).some((s) => /already/.test(s)));
t('the next ring call passes', P.ringCallChecks(D, { chainId: '0x2105', rings: R, k: 6 }).length === 0);
t('a ring not read: nothing offered', P.nextRingCall(D, { ...R, [D.assets[3].pool]: null }).unread === D.assets[3].sym);
const full = ringsAt(() => ({ cardinality: 1801, next: 5401 }));
t('every ring at 5401: done', P.nextRingCall(D, full).done === true && P.ringProgress(D, full) === 54);
const good = { chainId: '0x2105', account: D.owner, accountCode: '0x', nonceLatest: '0x17f', noncePending: '0x17f', sha: P.FROZEN_CREATION_SHA256, rings: full, predictedCode: '0x' };
let c = P.creationChecks(D, good);
t('creation checks pass on the good case; address = CREATE(owner, live nonce 383)', c.ok && c.nonce === 383n && c.predicted === P.createAddress(D.owner, 383n), c.lines.filter((l) => !l.ok));
for (const [what, patch] of [['wrong chain', { chainId: '0x1' }], ['wrong wallet', { account: '0x' + '1'.repeat(40) }], ['wallet with code', { accountCode: '0x6000' }],
  ['pending transaction (nonce)', { noncePending: '0x180' }], ['bytes sha256', { sha: 'd625fceffe1f92ee4795ccc646bcb898c6c7197e74679652444c93d6d8913a20' }],
  ['one ring at 5400', { rings: { ...full, [D.assets[8].pool]: { cardinality: 1801, next: 5400 } } }], ['predicted address has code', { predictedCode: '0x60' }], ['nonce not read', { nonceLatest: null }]]) {
  c = P.creationChecks(D, { ...good, ...patch });
  t('creation refused: ' + what, !c.ok);
}
const created = P.createAddress(D.owner, 383n);
const tx0 = { hash: '0x' + 'a'.repeat(64), from: D.owner, to: null, nonce: '0x17f', input: D.creation, blockNumber: '0x100' };
const rc0 = { transactionHash: tx0.hash, status: '0x1', contractAddress: created, blockNumber: '0x100' };
t('after the creation: the good tx passes', P.checkCreationTx(D, tx0, rc0, 383n).length === 0);
for (const [what, tx, rc] of [['other sender', { ...tx0, from: '0x' + '2'.repeat(40) }, rc0], ['a call, not a creation', { ...tx0, to: created }, rc0],
  ['other bytes', { ...tx0, input: D.creation.slice(0, -2) + '00' }, rc0], ['other nonce', { ...tx0, nonce: '0x180' }, rc0], ['reverted', tx0, { ...rc0, status: '0x0' }],
  ['address not CREATE(owner, nonce)', tx0, { ...rc0, contractAddress: '0x' + '3'.repeat(40) }]]) t('after the creation, refused: ' + what, P.checkCreationTx(D, tx, rc, 383n).length > 0);
/* the recorder */
const readsOk = { 'owner()': '0x' + aw(D.owner), 'FEE_RECIPIENT()': '0x' + aw(D.owner), 'USDC()': '0x' + aw(D.usdc), 'VAULT_FACTORY()': '0x' + aw(D.vaultFactory), 'assetCount()': '0x' + w(9) };
const view = { tx: tx0, rc: rc0, code: '0x6080', reads: readsOk };
let note = noteDeploy({ rec: D, hash: tx0.hash, views: [view, view] });
t('recorder: two agreeing nodes -> record (address, tx, block 256)', note.ok && note.record.address === created && note.record.block === 256 && /PREDICTION_V1_DEPLOYE = Object\.freeze/.test(note.text), note.why);
t('recorder: nodes disagree -> refused', !noteDeploy({ rec: D, hash: tx0.hash, views: [view, { ...view, code: '0x6081' }] }).ok);
t('recorder: owner() read back is not the record owner -> refused', !noteDeploy({ rec: D, hash: tx0.hash, views: [1, 2].map(() => ({ ...view, reads: { ...readsOk, 'owner()': '0x' + w(1) } })) }).ok);
t('recorder: assetCount() != 9 -> refused', !noteDeploy({ rec: D, hash: tx0.hash, views: [1, 2].map(() => ({ ...view, reads: { ...readsOk, 'assetCount()': '0x' + w(8) } })) }).ok);
t('recorder: one node only -> refused', !noteDeploy({ rec: D, hash: tx0.hash, views: [view] }).ok);
t('recorder: writes over the null record, unchanged on the same text, NEVER over a different record', decision(lire('prediction-v1-deploye.js'), note.text).wrote === true
  && decision(note.text, note.text).wrote === false && decision(recordText({ ...note.record, address: '0x' + '4'.repeat(40) }), note.text).wrote === false);
t('recorder reads the five getters', GETTERS.length === 5);
/* the page: the order of checks before each send */
const dh = lire('deployer-prediction-v1.html');
const ring = dh.slice(dh.indexOf("$('#ring').onclick"), dh.indexOf("$('#create').onclick")), cre = dh.slice(dh.indexOf("$('#create').onclick"));
t('page: a ring step re-reads the rings, checks, estimates, THEN sends; re-reads slot0 after', ring.indexOf('await refresh()') < ring.indexOf('ringCallChecks(') && ring.indexOf('ringCallChecks(') < ring.indexOf("'eth_estimateGas'")
  && ring.indexOf("'eth_estimateGas'") < ring.indexOf("'eth_sendTransaction'") && ring.indexOf('readRings(D, rpc))[n.call.pool]') > ring.indexOf("'eth_sendTransaction'"));
t('page: the creation re-reads chain, code, both nonces, the sha256 and the rings, runs creationChecks, THEN sends at that nonce', cre.indexOf('creationChecks(') > 0
  && cre.indexOf("'eth_getTransactionCount', [account, 'pending']") > 0 && cre.indexOf('sha256Bytes(D.creation)') > 0 && cre.indexOf('creationChecks(') < cre.indexOf("'eth_sendTransaction'")
  && /if \(!c\.ok\)[^\n]*return;/.test(cre) && /nonce: '0x' \+ c\.nonce\.toString\(16\)/.test(cre) && cre.indexOf('checkCreationTx(') > cre.indexOf("'eth_sendTransaction'"));
t('page: the create button stays disabled until every ring is done and nothing is deployed', /\$\('#create'\)\.disabled = !\(n\.done && !DONE\)/.test(dh));
t('page: not indexed, never holds a key', /noindex/.test(dh) && !/privateKey|signTx|eth_sign\b|personal_sign/.test(dh));

/* ===================== (B) game page logic ===================== */
console.log('(B) game page logic');
const outJson = 'D:/tmp/forge-prediction-v1/out/PredictionMarketV1.sol/PredictionMarketV1.json';
if (existsSync(outJson)) {
  const mi = JSON.parse(readFileSync(outJson, 'utf8')).methodIdentifiers;
  const pairs = [['market', 'market(uint256)'], ['bet', 'bet(uint256,uint8,uint256)'], ['settle', 'settle(uint256)'], ['expire', 'expire(uint256)'], ['setAgent', 'setAgent(address,address,uint64,uint64)'],
    ['acceptAgent', 'acceptAgent(address)'], ['agents', 'agents(address)'], ['spentOnDay', 'spentOnDay(address,uint256)'], ['ownerSideOf', 'ownerSideOf(uint256,address)'], ['payoutOf', 'payoutOf(uint256,address)'],
    ['claim', 'claim(uint256)'], ['marketCount', 'marketCount()'], ['assetInfo', 'assetInfo(uint256)'], ['isFactoryVault', 'isFactoryVault(address,address)'], ['setAgentStopped', 'setAgentStopped(address,bool)']];
  const bad = pairs.filter(([k, s]) => G.SEL[k] !== '0x' + mi[s]);
  t('every game selector = the compiled contract\'s (' + pairs.length + ')', bad.length === 0, bad);
} else t('compiled contract not found: selectors not cross-checked', false);
const mk = (o) => ({ id: 0, asset: 1, kind: 0, mode: 1, state: 1, outcome: 0, venues: 1, obsEnd: 1800000000, cap: 44000000n, strike: 2300000000n, price: 0n, fee: 0n, pot: [0n, 0n], paid: 0n, claimedStake: 0n, ...o });
const enc = (m) => '0x' + [m.asset, m.kind, m.mode, m.state, m.outcome, m.venues, m.obsEnd, m.cap, m.strike, m.price, m.fee, m.pot[0], m.pot[1], m.paid, m.claimedStake].map(w).join('');
const M = mk({ pot: [3000000n, 2000000n] });
t('decodeMarket: 15 words round trip; any other length refused', JSON.stringify(G.decodeMarket(enc(M), 0), (k, v) => (typeof v === 'bigint' ? v.toString() : v)) === JSON.stringify(M, (k, v) => (typeof v === 'bigint' ? v.toString() : v)) && G.decodeMarket(enc(M) + '00'.repeat(32), 0) === null);
t('dueAction = the contract: not at obsEnd, settle at +1..+1800, expire at +1801; never for a closed market',
  G.dueAction(M, M.obsEnd) === null && G.dueAction(M, M.obsEnd + 1) === 'settle' && G.dueAction(M, M.obsEnd + 1800) === 'settle' && G.dueAction(M, M.obsEnd + 1801) === 'expire' && G.dueAction({ ...M, state: 2 }, M.obsEnd + 5) === null);
let row = G.marketRow(M, M.obsEnd - 3601, ['GOOGL', 'AAPL']);
t('marketRow: AAPL, K 23.00, pots 3.00/2.00, side cap 22.00, betting open 1 s before close', row.sym === 'AAPL' && row.strike === '23.00' && row.potYes === '3.00' && row.potNo === '2.00' && row.sideCap === '22.00' && row.betting === true);
row = G.marketRow(M, M.obsEnd - 3600);
t('marketRow: betting closed exactly at obsEnd - 1 h', row.betting === false && row.closesIn === 'closed');
t('parseUsdc: "1.5" = 1 500 000, "0.10" = 100 000; refuses "-1", "1e3", "1.1234567", ""', G.parseUsdc('1.5') === 1500000n && G.parseUsdc('0.10') === 100000n && ['-1', '1e3', '1.1234567', ''].every((s) => G.parseUsdc(s) === null));
const ag = { owner: '0x' + '5'.repeat(40), vault: '0x' + '6'.repeat(40), perBet: 2000000n, perDay: 3000000n, stopped: false };
const base = { market: M, nowS: M.obsEnd - 7200, side: 0, amount: 1000000n, agent: ag, spentToday: 0n, ownerSide: [0n, 0n] };
t('betRefusals: a valid bet passes', G.betRefusals(base).length === 0, G.betRefusals(base));
for (const [what, patch, re] of [['betting closed', { nowS: M.obsEnd - 3600 }, /closed/], ['below 0.10', { amount: 99999n }, /minimum/], ['not admitted', { agent: { ...ag, owner: '0x' + '0'.repeat(40) } }, /not admitted/],
  ['stopped', { agent: { ...ag, stopped: true } }, /stopped/], ['per-bet cap', { amount: 2000001n }, /per-bet/], ['per-day cap', { spentToday: 2500000n }, /per-day/],
  ['side full (cap / 2)', { amount: 2000000n, market: mk({ pot: [20000001n, 0n] }) }, /side is full/], ['owner 25 % (11.000001 of 44)', { ownerSide: [10000001n, 0n] }, /25 %/], ['paused', { paused: true }, /paused/], ['not open', { market: { ...M, state: 3 } }, /not open/]]) {
  const r = G.betRefusals({ ...base, ...patch });
  t('betRefusals: ' + what, r.some((s) => re.test(s)), r);
}
t('betRefusals: exactly 25 % of the cap (11 of 44) passes, as in the contract (strict >)', G.betRefusals({ ...base, ownerSide: [10000000n, 0n] }).length === 0);
t('approve is EXACTLY the stake, and only when the allowance is short', G.approveNeeded(0n, 1000000n) === 1000000n && G.approveNeeded(999999n, 1000000n) === 1000000n && G.approveNeeded(1000000n, 1000000n) === null);
const CON = '0x' + '7'.repeat(40), USDC = D.usdc;
const tx = (to, data, o = {}) => ({ chainId: 8453n, value: 0n, to, data, ...o });
t('relay: bet / acceptAgent / claim / settle / expire to the game pass', [G.data.bet(1, 0, 100000n), G.data.acceptAgent(ag.owner), G.data.claim(1), G.data.settle(1), G.data.expire(1)].every((d) => G.relayRefusal(tx(CON, d), { contract: CON, usdc: USDC }) === null));
t('relay: USDC approve to the game passes, to anyone else refused', G.relayRefusal(tx(USDC, G.data.approve(CON, 5n)), { contract: CON, usdc: USDC }) === null && G.relayRefusal(tx(USDC, G.data.approve(ag.owner, 5n)), { contract: CON, usdc: USDC }) !== null);
t('relay: USDC transfer, setAgent, value, other chain, other contract, undeployed: all refused', [
  G.relayRefusal(tx(USDC, selecteur('transfer(address,uint256)') + aw(ag.owner) + w(1)), { contract: CON, usdc: USDC }), G.relayRefusal(tx(CON, G.data.setAgent(ag.owner, ag.vault, 1, 1)), { contract: CON, usdc: USDC }),
  G.relayRefusal(tx(CON, G.data.settle(1), { value: 1n }), { contract: CON, usdc: USDC }), G.relayRefusal(tx(CON, G.data.settle(1), { chainId: 1n }), { contract: CON, usdc: USDC }),
  G.relayRefusal(tx(ag.vault, G.data.settle(1)), { contract: CON, usdc: USDC }), G.relayRefusal(tx(CON, G.data.settle(1)), { contract: null, usdc: USDC })].every((r) => typeof r === 'string'));
/* leaderboard: market 0 settled YES (pots 3 / 2 USDC, fee 3 % of 5 = 0.15), market 1 refunded DEAD_BAND, market 2 open */
const A1 = '0x' + 'a1'.repeat(20), A2 = '0x' + 'a2'.repeat(20), O = ag.owner;
const mkts = [mk({ id: 0, state: 2, outcome: 1, pot: [3000000n, 2000000n], fee: 150000n, price: 2400000000n }), mk({ id: 1, state: 3, pot: [1000000n, 1000000n] }), mk({ id: 2, state: 1, pot: [500000n, 0n] })];
const bets = [{ id: 0, agent: A1, owner: O, side: 0, amount: 3000000n }, { id: 0, agent: A2, owner: O, side: 1, amount: 2000000n }, { id: 1, agent: A1, owner: O, side: 0, amount: 1000000n }, { id: 1, agent: A2, owner: O, side: 1, amount: 1000000n }, { id: 2, agent: A2, owner: O, side: 0, amount: 500000n }];
const lb = G.leaderboard(bets, mkts);
const a1 = lb.find((x) => x.agent === A1), a2 = lb.find((x) => x.agent === A2);
t('leaderboard: winner +1.85 (payout 4.85 - 3), loser -2.00, refund counts 0, hit rates 100 % / 0 %, open bets counted apart', lb[0].agent === A1 && a1.pnl === 1850000n && a2.pnl === -2000000n && a1.hitRate === 100 && a2.hitRate === 0 && a2.open === 1 && a1.bets === 2 && a2.bets === 3, lb);
const hist = G.historyRows(mkts, { 1: 'DEAD_BAND' }, ['GOOGL', 'AAPL']);
t('history: settled says who won and the price; refunded gives the reason in words', hist.length === 2 && hist.some((h) => h.result === 'YES won' && /24\.00/.test(h.detail)) && hist.some((h) => h.reason === 'DEAD_BAND' && /too close to K/.test(h.detail)));
t('every refund reason of the contract has words (9)', G.WHY.slice(1).every((x) => typeof G.WHY_TEXT[x] === 'string'));
const topicAddr = (x) => '0x' + aw(x);
const lBet = { address: CON, topics: [G.TOPIC.BetPlaced, '0x' + w(4), topicAddr(A1), topicAddr(O)], data: '0x' + w(1) + w(250000), transactionHash: '0x' + 'b'.repeat(64), logIndex: '0x0', blockNumber: '0x10' };
const lRef = { address: CON, topics: [G.TOPIC.Refunded, '0x' + w(5)], data: '0x' + w(8), transactionHash: '0x' + 'c'.repeat(64), logIndex: '0x1', blockNumber: '0x11' };
const e1 = G.decodeLog(lBet), e2 = G.decodeLog(lRef);
t('decodeLog: BetPlaced (id, agent, owner, side, amount) and Refunded (DEAD_BAND)', e1.type === 'bet' && e1.id === 4 && e1.agent === A1 && e1.owner === O && e1.side === 1 && e1.amount === 250000n && e2.why === 'DEAD_BAND' && G.decodeLog({ topics: ['0x' + '0'.repeat(64)] }) === null);
/* the reader */
let calls0 = 0;
const rNull = G.createReader({ address: null, rpc: async () => { calls0++; return null; } });
const vNull = await rNull.read();
t('reader without an address: "not deployed", ZERO RPC calls', vNull.deployed === false && calls0 === 0);
const stubChain = ({ markets, logs, head = 1000 }) => {
  const seen = { n: 0, methods: [] };
  const rpc = async (m, p) => {
    seen.n++; seen.methods.push(m);
    if (m === 'eth_blockNumber') return '0x' + head.toString(16);
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + (M.obsEnd + 100).toString(16), number: '0x' + head.toString(16), baseFeePerGas: '0x1' };
    if (m === 'eth_getLogs') return logs.filter((l) => parseInt(l.blockNumber, 16) >= parseInt(p[0].fromBlock, 16) && parseInt(l.blockNumber, 16) <= parseInt(p[0].toBlock, 16));
    if (m === 'eth_call') {
      const d = p[0].data;
      if (d === G.SEL.marketCount) return '0x' + w(markets.length);
      if (d === G.SEL.paused) return '0x' + w(0);
      if (d.startsWith(G.SEL.market)) return enc(markets[Number(BigInt('0x' + d.slice(10)))]);
    }
    throw new Error('unexpected ' + m);
  };
  return { rpc, seen };
};
{
  const mm = [mk({ id: 0, state: 2, outcome: 1, pot: [3000000n, 2000000n], fee: 150000n }), mk({ id: 1, state: 1, pot: [1000000n, 1000000n] })];
  const lg = [{ ...lBet, topics: [G.TOPIC.BetPlaced, '0x' + w(0), topicAddr(A1), topicAddr(O)], data: '0x' + w(0) + w(3000000) }, { ...lBet, transactionHash: '0x' + 'd'.repeat(64), topics: [G.TOPIC.BetPlaced, '0x' + w(0), topicAddr(A2), topicAddr(O)], data: '0x' + w(1) + w(2000000) }];
  const s = stubChain({ markets: mm, logs: lg });
  let clock = 0;
  const rd = G.createReader({ address: CON, fromBlock: 1, rpc: s.rpc, syms: ['GOOGL', 'AAPL'], now: () => clock, logWindow: 400, windowsPerCall: 10 });
  const v = await rd.read();
  t('reader: open = 1, history = 1, leaderboard A1 +1.85, market 1 due "settle", logs read to the head', v.deployed && v.open.length === 1 && v.history.length === 1 && v.leaderboard[0].pnl === '1.85' && v.due.length === 1 && v.due[0].action === 'settle' && v.complete === true, v);
  const n1 = s.seen.n; await rd.read();
  t('reader: a second read within 30 s costs no RPC call (cache)', s.seen.n === n1);
  clock = 31000; await rd.read();
  t('reader: after 30 s, the settled market is NOT re-read (final), the open one is', s.seen.methods.slice(n1).filter((m) => m === 'eth_call').length === 3);
  const s2 = stubChain({ markets: mm, logs: lg, head: 100000 });
  const rd2 = G.createReader({ address: CON, fromBlock: 1, rpc: s2.rpc, logWindow: 100, windowsPerCall: 1000, budget: 20 });
  const v2 = await rd2.read();
  t('reader: the read budget caps one refresh (20 calls), says "incomplete"', s2.seen.n === 20 && v2.complete === false);
}

/* ===================== (C) settle trigger ===================== */
console.log('(C) settle trigger');
const KEY = '0x' + '42'.repeat(32), KADR = adresseDe(KEY).toLowerCase();
let rpcCalls = 0;
const countRpc = async () => { rpcCalls++; return null; };
t('OFF while the record is null (no contract), zero RPC calls', K.creerKeeperPrediction({ cle: KEY, contrat: null, keeperAttendu: KADR, rpc: countRpc, lireMarches: async () => [] }).etat().etat === 'OFF' && rpcCalls === 0);
t('OFF without a key', /no keeper key/.test(K.creerKeeperPrediction({ cle: null, contrat: CON, keeperAttendu: KADR, rpc: countRpc, lireMarches: async () => [] }).etat().pourquoi));
const offOther = K.creerKeeperPrediction({ cle: KEY, contrat: CON, keeperAttendu: '0x' + '9'.repeat(40), rpc: countRpc, lireMarches: async () => [] }).etat();
t('OFF with a key that is not the named gas-only keeper; the state never carries the key', offOther.etat === 'OFF' && !JSON.stringify(offOther).includes(KEY.slice(2)) && rpcCalls === 0);
t('OFF in trial mode', K.creerKeeperPrediction({ desactive: 'trial' }).etat().etat === 'OFF');
const due = K.deciderPrediction({ markets: [mk({ id: 3, obsEnd: 100 }), mk({ id: 1, obsEnd: 50 }), mk({ id: 2, obsEnd: 500 }), mk({ id: 4, obsEnd: 10, state: 2 }), mk({ id: 5, obsEnd: 2000 })], nowS: 2000 });
t('due detection: oldest first, expire after obsEnd + 30 min, settle before, a market at its obsEnd and a closed one skipped', JSON.stringify(due) === JSON.stringify([{ id: 1, action: 'expire' }, { id: 3, action: 'expire' }, { id: 2, action: 'settle' }]), due);
t('due detection: an id already sent for that action is skipped', K.deciderPrediction({ markets: [mk({ id: 1, obsEnd: 50 })], nowS: 100, envoyes: new Set(['1:settle']) }).length === 0);
const okTx = { to: CON, data: G.data.settle(1), value: 0n, chainId: 8453, gas: 100000n, maxFeePerGas: 1000n };
const thr = (o) => { try { K.verifierEnvoi({ ...okTx, ...o }, { contrat: CON, chainId: 8453 }); return false; } catch (_) { return true; } };
t('verifierEnvoi: settle / expire pass; bet, claim, other destination, value, chain, gas cap, fee cap refused',
  !thr({}) && !thr({ data: G.data.expire(1) }) && thr({ data: G.data.bet(1, 0, 1) }) && thr({ data: G.data.claim(1) }) && thr({ to: USDC }) && thr({ value: 1n }) && thr({ chainId: 1 }) && thr({ gas: 900001n }) && thr({ maxFeePerGas: 2000000001n }));
t('budget: refuses the 61st send of a day and a fee above 0.002 ETH a day', K.budgetOk({ envois: 60, wei: 0n }, 1n) !== null && K.budgetOk({ envois: 0, wei: 1999999999999999n }, 2n) !== null && K.budgetOk({ envois: 0, wei: 0n }, 1n) === null);
{
  let chainState = 1, sent = [], receipt = null;
  const now = M.obsEnd + 60;
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + now.toString(16), baseFeePerGas: '0x3b9aca0', number: '0x10' };
    if (m === 'eth_call' && p[0].data.startsWith(G.SEL.market)) return enc(mk({ id: 7, state: chainState }));
    if (m === 'eth_call') return '0x';
    if (m === 'eth_estimateGas') return '0x30d40';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x5';
    if (m === 'eth_sendRawTransaction') { sent.push(p[0]); return '0x' + 'e'.repeat(64); }
    if (m === 'eth_getTransactionReceipt') return receipt;
    throw new Error('unexpected ' + m);
  };
  const stale = [mk({ id: 7 })]; /* the cache keeps saying OPEN */
  const kp = K.creerKeeperPrediction({ cle: KEY, contrat: CON, keeperAttendu: KADR, rpc, lireMarches: async () => stale });
  const r1 = await kp.tour();
  t('tour 1: settle(7) sent once, signed by the keeper, to the game', r1.fait === true && sent.length === 1 && /settle market 7/.test(r1.quoi), r1);
  const r2 = await kp.tour();
  t('tour 2 (tx in flight): nothing sent', r2.fait === false && sent.length === 1);
  receipt = { status: '0x1' };
  const r3 = await kp.tour();
  t('tour 3 (mined; the cache still says OPEN and the chain too): NO double send', r3.fait === false && sent.length === 1, r3);
  chainState = 2;
  const kp2 = K.creerKeeperPrediction({ cle: KEY, contrat: CON, keeperAttendu: KADR, rpc, lireMarches: async () => stale });
  receipt = null; sent = [];
  const r4 = await kp2.tour();
  t('a market the chain already settled (stale cache): nothing sent', r4.fait === false && sent.length === 0);
  const st = kp.etat();
  t('the published state: address and counters, never the key', st.adresse === KADR && st.compteurs.envois === 1 && st.compteurs.inclus === 1 && !JSON.stringify(st).includes(KEY.slice(2)));
}

/* ===================== (D) server wiring ===================== */
console.log('(D) server wiring');
const srv = lire('serveur-web.js');
t('server imports the deployed record, the reader, the relay rule and the keeper', /import \{ PREDICTION_V1_DEPLOYE \} from '\.\/prediction-v1-deploye\.js';/.test(srv) && /creerKeeperPrediction/.test(srv) && /refusRelaisPrediction/.test(srv));
t('keeper: the existing gas-only key from env, the named keeper, the shared lock; trial mode off', /creerKeeperPrediction\(\{ cle: process\.env\.BUYBACK_KEEPER_KEY \|\| null, contrat: PREDICTION_ADR/.test(srv)
  && /keeperAttendu: BUYBACK_VAULT_DEPLOIEMENT\.parametres && BUYBACK_VAULT_DEPLOIEMENT\.parametres\.keeper,\s*lireMarches/.test(srv) && /exclusif: verrouCleKeeper \}\);\nif \(keeperPrediction\.demarrer\(\)\)/.test(srv)
  && /ESSAI_SRV\.actif\s*\? creerKeeperPrediction\(\{ desactive/.test(srv));
t('the key value is never logged', !srv.split('\n').some((l) => /console\.(log|error)/.test(l) && /BUYBACK_KEEPER_KEY/.test(l)));
t('served: the deploy page, the records, the modules, the game page', ['deployer-prediction-v1.html', 'prediction-deployer.js', 'prediction-v1-deploiement.js', 'prediction-v1-deploye.js', 'prediction.html', 'prediction.js'].every((f) => srv.includes("'" + f + "'")));
t('the deploy page is not indexed (robots)', srv.includes("'Disallow: /deployer-prediction-v1.html'"));
const route = srv.slice(srv.indexOf("if (chemin === '/api/prediction/markets'"), srv.indexOf("if (chemin.startsWith('/api/fly/account/')"));
t('/api/prediction/markets: GET, rate limited, the reader only (read-only)', /req\.method !== \(relay \? 'POST' : 'GET'\)/.test(route) && /budgetMouche\(req/.test(route) && /lecteurPrediction\.read\(\)/.test(route) && !/eth_sendRawTransaction[\s\S]*lecteurPrediction\.read/.test(route.slice(0, route.indexOf('lecteurPrediction.read'))));
t('/api/prediction/relay: refused while not deployed, then the game-only rule BEFORE any send', route.indexOf("if (!PREDICTION_ADR) { send(403") > 0 && route.indexOf('refusRelaisPrediction(') < route.indexOf("'eth_sendRawTransaction'"));
t('/sante publishes the keeper state', /predictionKeeper: keeperPrediction\.etat\(\),/.test(srv));

/* ===================== (E) null record = inert ===================== */
console.log('(E) nothing runs while the record is null');
t('the deployed record is null in this tree', PREDICTION_V1_DEPLOYE === null);
const ph = lire('prediction.html');
const inert = ph.slice(ph.indexOf('if (!ADDR) {'), ph.indexOf('} else {', ph.indexOf('if (!ADDR) {')));
const before = ph.slice(0, ph.indexOf('if (!ADDR) {'));
t('page: the inert branch shows "Not deployed yet" and makes no request, touches no wallet', /Not deployed yet/.test(inert) && /COPY\.notDeployed/.test(inert) && !/fetch\(|ethereum|setInterval|localStorage/.test(inert));
t('page: nothing before the branch requests or touches a wallet', !/fetch\(|window\.ethereum|setInterval/.test(before.slice(before.indexOf('<script type="module">'))));
t('page: honest copy, plain English', /not a prediction you can count on/.test(G.COPY.honest) && /can lose/.test(G.COPY.honest));
t('page: no internal names on screen', !/PredictionMarketV1|keeper|V1\b/.test(ph.replace(/<!--[\s\S]*?-->/g, '').replace(/<script type="module">[\s\S]*<\/script>/, '')));
t('page: every server value goes through textContent (no innerHTML)', !/innerHTML/.test(ph));
t('page: the agent key never leaves the browser (only signed bytes are posted)', !ph.split('\n').some((l) => /fetch\(/.test(l) && /k\.key|\.key\b/.test(l)) && /signTx\(\{[^}]*\}, k\.key\)/.test(ph));
t('page: USDC approve is the exact stake (approveNeeded), before the bet', ph.indexOf('approveNeeded(allow, amount)') > 0 && ph.indexOf('approveNeeded(allow, amount)') < ph.indexOf('data.bet(id, side, amount)'));

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
