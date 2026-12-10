/* test-prediction-20261124.mjs -- the prediction game, app side: (A) the deploy page checks (prediction-deployer.js + the page's order
 *   of checks), the recorder; (B) the game page logic (prediction.js); (C) the settle trigger (prediction-keeper.js): due detection, no
 *   double send, budget, nothing without a record / key; (D) the server wiring; (E) nothing runs while the deployed record is null.
 * DOES NOT PROVE: a real deploy, a real bet or a real settle on Base (no fork run here), the look in a browser. */
import { indexEol, finEol, incluEol } from './eol.mjs'; /* 2026-12-04: CRLF-proof anchors (test-tests-portables) */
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
/* 2026-11-27 (UX cleanup, Phil): the old browser-key SETUP (step 0 vault, create key, fund, admit / accept, top up, caps, pause) is removed from
 *   prediction.html; only the rescue (claim, withdraw, export, import) stays. Those checks are retired, listed, and NOT counted as ok;
 *   test-ux-batch1-20261127.mjs proves the removal (no element, no handler left). */
const retired = []; const tRetired = (m) => { retired.push(m); console.log('  --  retired: ' + String(m).slice(0, 90)); };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n'); /* 2026-12-04: CRLF checkout (Phil's box) */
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
t('recorder: writes over the null record, unchanged on the same text, NEVER over a different record', /* 2026-11-24: the tree's record is now the LIVE one (deployed by the owner): the null-record case is the record as it was before */
  decision('/* prediction-v1-deploye.js - GENERATED */\nexport const PREDICTION_V1_DEPLOYE = null;\n', note.text).wrote === true
  && decision(lire('prediction-v1-deploye.js'), note.text).wrote === false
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
{ const J = (x) => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? v.toString() : v));
  t('decodeMarket: 15 words (V1/V2) round trip with strikeAt null; 16 words (V3) carry strikeAt; any other length refused (2026-12-05)', J(G.decodeMarket(enc(M), 0)) === J({ ...M, strikeAt: null })
    && G.decodeMarket(enc(M) + (1796317200).toString(16).padStart(64, '0'), 0).strikeAt === 1796317200 && G.decodeMarket(enc(M) + '00'.repeat(64), 0) === null && G.decodeMarket(enc(M).slice(0, -64), 0) === null); }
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
      /* 2026-11-24 (UX): assetInfo(i) -> (stock, feed, capOff, capSession, capLong); the stock = 0xb2..0i */
      if (d.startsWith(G.SEL.assetInfo)) { const i = Number(BigInt('0x' + d.slice(10))); return '0x' + aw('0xb2' + '0'.repeat(36) + String(i).padStart(2, '0')) + w(0) + w(1) + w(2) + w(3); }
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
  const o0 = v.open[0];
  t('reader (UX): the open row carries the stock READ by assetInfo(1), the raw pots / cap / K as decimal strings, obsEnd, mode and kind indexes',
    o0.stock === '0xb2' + '0'.repeat(36) + '01' && o0.raw.potYes === '1000000' && o0.raw.potNo === '1000000' && o0.raw.cap === '44000000' && o0.raw.strike === '2300000000'
    && o0.obsEnd === M.obsEnd && o0.closesAt === M.obsEnd - 3600 && o0.modeIdx === 1 && o0.kindIdx === 0 && s.seen.methods.filter((m) => m === 'eth_call').length === 5 /* marketCount, paused, market 0, market 1, assetInfo 1 */, o0);
  const n1 = s.seen.n; await rd.read();
  t('reader: a second read within 30 s costs no RPC call (cache)', s.seen.n === n1);
  clock = 31000; await rd.read();
  t('reader: after 30 s, the settled market is NOT re-read (final), the open one is', s.seen.methods.slice(n1).filter((m) => m === 'eth_call').length === 3);
  const s2 = stubChain({ markets: mm, logs: lg, head: 100000 });
  const rd2 = G.createReader({ address: CON, fromBlock: 1, rpc: s2.rpc, logWindow: 100, windowsPerCall: 1000, budget: 20 });
  const v2 = await rd2.read();
  t('reader: the read budget caps one refresh (20 calls), says "incomplete"', s2.seen.n === 20 && v2.complete === false);
  /* lot 24: the indexed feed survives a restart (cache on the volume) */
  {
    const big = stubChain({ markets: mm, logs: lg, head: 50000 });
    let saved = null;
    const mkR = (o) => G.createReader({ address: CON, fromBlock: 1, rpc: big.rpc, syms: ['GOOGL', 'AAPL'], logWindow: 400, windowsPerCall: 1000, budget: 10000, ...o });
    const a0 = big.seen.methods.length;
    const r1 = mkR({ sauver: (x) => { saved = x; } }); const f1 = await r1.read();
    const logs1 = big.seen.methods.slice(a0).filter((x) => x === 'eth_getLogs').length;
    t('feed cache: a cold start scans every window, is complete, and saves the cache once complete', f1.complete === true && logs1 > 100 && typeof saved === 'string' && saved.length > 50, { logs1 });
    const a1 = big.seen.methods.length;
    const r2 = mkR({ charger: () => saved }); const f2 = await r2.read();
    const logs2 = big.seen.methods.slice(a1).filter((x) => x === 'eth_getLogs').length;
    t('feed cache: a restart resumes from the cache: complete after ONE log window, same bets, same leaderboard, same history', f2.complete === true && logs2 <= 2 && JSON.stringify(f2.bets) === JSON.stringify(f1.bets) && JSON.stringify(f2.leaderboard) === JSON.stringify(f1.leaderboard) && JSON.stringify(f2.history) === JSON.stringify(f1.history) && r2.resumed() && r2.resumed().bets === f1.bets.length, { logs2 });
    const cnt = async (o) => { const a = big.seen.methods.length; const r = mkR(o); const v = await r.read(); return { v, logs: big.seen.methods.slice(a).filter((x) => x === 'eth_getLogs').length, r }; };
    const bad = [null, 'not json', '{"v":1}', saved.replace('"v":1', '"v":2'), saved.replace(CON.toLowerCase(), '0x' + '1'.repeat(40)), saved.replace('"fromBlock":"1"', '"fromBlock":"7"'), saved.replace('"cursor"', '"cursorX"'), saved.replace('"type":"bet"', '"type":"betX"')];
    const outs = []; for (const b of bad) outs.push(await cnt({ charger: () => b }));
    t('feed cache: missing / corrupt / wrong version / another contract / another start block / malformed records -> ignored, full rescan, same result', outs.every((o) => o.logs > 100 && o.v.complete === true && JSON.stringify(o.v.bets) === JSON.stringify(f1.bets)), outs.map((o) => o.logs));
    const thr = await cnt({ charger: () => { throw new Error('disk'); }, sauver: () => { throw new Error('disk full'); } });
    t('feed cache: a charger / sauver that throws never breaks the feed', thr.v.complete === true && thr.logs > 100);
    const dup = await cnt({ charger: () => saved });
    t('feed cache: records re-read after the rewind are dropped (no double bet)', dup.v.bets.length === f1.bets.length && dup.v.leaderboard[0].bets === f1.leaderboard[0].bets);
  }
}

/* ===================== (B2) the page's payout estimate, steps, countdown (2026-11-24, UX) ===================== */
console.log('(B2) payout estimate = the contract; steps; countdown');
/* the contract, transcribed line by line from PredictionMarketV1.sol settle() (l. 430-441) and payoutOf() (l. 478-488) */
const refSettle = (pot, p, strike, mode) => {
  if (pot[0] === 0n || pot[1] === 0n) return { state: 3, why: 'ONE_SIDED' };
  if (p === strike) return { state: 3, why: 'TIE' };
  const dist = p > strike ? p - strike : strike - p, band = mode === 0 ? 25n : 51n;
  if (dist * 10000n <= strike * band) return { state: 3, why: 'DEAD_BAND' };
  const outcome = p > strike ? 1 : 2, fee = ((pot[0] + pot[1]) * 300n) / 10000n;
  if (pot[2 - outcome] <= fee) return { state: 3, why: 'LOSER_POT_TOO_SMALL' };
  return { state: 2, outcome, fee };
};
const refPayout = (m, st, claimedStake = 0n, paid = 0n) => {
  if (m.state === 3) return st[0] + st[1];
  const w = m.outcome - 1, total = m.pot[0] + m.pot[1];
  if (claimedStake + st[w] === m.pot[w]) return total - m.fee - paid;
  return (st[w] * (total - m.fee)) / m.pot[w];
};
const K0 = 15721000000n; /* $157.21 */
const winPrice = (side) => (side === 0 ? K0 * 2n : K0 / 2n); /* far outside the dead band */
{
  const e = G.estimatePayout({ pot: [0n, 100000n], cap: 12000000n, side: 0, amount: 100000n });
  t('estimate: 0.10 on YES against 0.10 on NO -> about 0.19 back (0.20 - 3 % fee = 0.194), and the sentence says so',
    e.ok && e.win.get === 194000n && e.win.fee === 6000n && e.lose.get === 0n && /^If you bet 0\.10 on YES and YES wins, you get about 0\.19 USDC \(\+0\.09\) if the pots stay as they are now\. If NO wins, you lose 0\.10 USDC\.$/.test(G.payoutText(e, 0, 100000n)), [e, G.payoutText(e, 0, 100000n)]);
  const one = G.estimatePayout({ pot: [100000n, 0n], cap: 12000000n, side: 0, amount: 100000n });
  t('estimate: nobody on the other side = ONE_SIDED, the stake comes back, said in words', one.ok && one.win.refund === 'ONE_SIDED' && one.win.get === 100000n && /Nobody is on NO yet/.test(G.payoutText(one, 0, 100000n)));
  const small = G.estimatePayout({ pot: [10000000n, 200000n], cap: 44000000n, side: 0, amount: 100000n });
  t('estimate: losing pot not larger than the 3 % fee = LOSER_POT_TOO_SMALL refund (10.1 vs 0.2: fee 0.309)', small.ok && small.win.refund === 'LOSER_POT_TOO_SMALL' && small.win.get === 100000n && /too small to pay the 3 % fee/.test(G.payoutText(small, 0, 100000n)));
  t('estimate: the per-side limit is cap / 2, as bet() checks it ((pot + amount) x 2 > cap refused; exactly half passes)',
    !G.estimatePayout({ pot: [5900000n, 0n], cap: 12000000n, side: 0, amount: 200000n }).ok && G.estimatePayout({ pot: [5900000n, 0n], cap: 12000000n, side: 0, amount: 100000n }).ok
    && /side is full \(each side holds at most 6\.00 USDC\)/.test(G.estimatePayout({ pot: [5900000n, 0n], cap: 12000000n, side: 0, amount: 200000n }).why));
  t('estimate: below 0.10 or no side refused', !G.estimatePayout({ pot: [0n, 0n], cap: 1n << 40n, side: 0, amount: 99999n }).ok && !G.estimatePayout({ pot: [0n, 0n], cap: 1n << 40n, side: 2, amount: 100000n }).ok);
  /* 400 seeded cases: the estimate = what the transcribed contract pays this key after settle, on both outcomes */
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return BigInt(seed % n); };
  const bad = [];
  for (let i = 0; i < 400; i++) {
    const cap = 1000000n + rnd(99000000), pot = [rnd(3) === 0n ? 0n : rnd(Number(cap / 2n)), rnd(3) === 0n ? 0n : rnd(Number(cap / 2n))], side = Number(rnd(2)), amount = 100000n + rnd(5000000);
    const mine = [rnd(4) === 0n ? rnd(300000) : 0n, 0n];
    const potIn = [pot[0] + mine[0], pot[1]];
    const e = G.estimatePayout({ pot: potIn, cap, side, amount, myStake: mine });
    const fits = (potIn[side] + amount) * 2n <= cap;
    if (e.ok !== fits) { bad.push({ i, why: 'fit', e, fits }); continue; }
    if (!fits) continue;
    const after = [...potIn]; after[side] += amount; const st = [...mine]; st[side] += amount;
    for (const [wins, got] of [[side, e.win.get], [1 - side, e.lose.get]]) {
      const r = refSettle(after, winPrice(wins), K0, 1), m = { ...r, pot: after };
      /* this key claims first (the last-winner dust is tested apart below); holding the whole winning pot, it takes total - fee */
      const p = refPayout(m, st);
      if (p !== got) bad.push({ i, wins, p, got, after, st, r });
    }
  }
  t('estimate = the contract on 400 seeded pots / sides / stakes (fits the side limit exactly like bet(); payout like settle() + payoutOf(), both outcomes)', bad.length === 0, bad.slice(0, 3));
  /* the last winner takes the dust: the estimate (pro-rata, rounded down) is never above the contract and at most 1 unit per winner below */
  const pot3 = [1000001n, 333333n], fee3 = ((pot3[0] + pot3[1]) * 300n) / 10000n, m3 = { state: 2, outcome: 1, fee: fee3, pot: pot3 };
  const w1 = [333334n, 0n], w2 = [333333n, 0n], w3 = [333334n, 0n];
  const p1 = refPayout(m3, w1, 0n, 0n), p2 = refPayout(m3, w2, w1[0], p1), p3 = refPayout(m3, w3, w1[0] + w2[0], p1 + p2);
  const pro = (s) => G.payoutFor(s, pot3, { winner: 0, fee: fee3 });
  t('last winner: the contract pays out exactly total - fee; the estimate is the pro-rata floor (equal for all but the last, at most 2 units under for the last)',
    p1 + p2 + p3 === pot3[0] + pot3[1] - fee3 && pro(w1) === p1 && pro(w2) === p2 && p3 - pro(w3) >= 0n && p3 - pro(w3) <= 2n, { p1, p2, p3, e3: pro(w3) });
  /* the refund band said on screen = settle()'s own band (strict >): K + d refunds, K + d + 1 settles */
  const d1 = (K0 * 51n) / 10000n;
  t('dead band: K +/- 0.51 % in session (0.25 % pool only), and the text names that band', refSettle([1n, 1n], K0 + d1, K0, 1).why === 'DEAD_BAND' && refSettle([1000000n, 1000000n], K0 + d1 + 1n, K0, 1).state === 2
    && refSettle([1n, 1n], K0 + (K0 * 25n) / 10000n, K0, 0).why === 'DEAD_BAND' && G.DEAD_BAND_BPS[0] === 25n && G.DEAD_BAND_BPS[1] === 51n
    && G.deadBandText(K0, 1) === 'Everyone is refunded if the result ends within 0.51 % of $157.21 (between about $156.40 and $158.01).', G.deadBandText(K0, 1));
}
/* the countdown, in the viewer's time (here a UTC writer, so the test does not depend on the machine's zone) */
{
  const hm = (s) => new Date(s * 1000).toISOString().slice(11, 16), OE = 1795536000; /* 2026-11-24 16:00 UTC */
  t('countdown: "Bets close in 41 min · result at 16:00" 41 minutes before the close', G.timeLine(OE - 3600 - 41 * 60, OE, hm).text === 'Bets close in 41 min · result at 16:00' && G.timeLine(OE - 3600 - 41 * 60, OE, hm).betting === true, G.timeLine(OE - 3600 - 41 * 60, OE, hm));
  t('countdown: closed exactly at obsEnd - 1 h (as bet() refuses), then due, then expired after 30 min', G.timeLine(OE - 3600, OE, hm).text === 'Bets closed · result at 16:00 (in 1 h 00 min)' && G.timeLine(OE - 3600, OE, hm).betting === false
    && /anyone can settle it now/.test(G.timeLine(OE + 1, OE, hm).text) && /anyone can settle/.test(G.timeLine(OE + 1800, OE, hm).text) && /refund it now/.test(G.timeLine(OE + 1801, OE, hm).text));
  t('durations: under 1 min / 41 min / 2 h 05 min / 1 d 3 h', G.fmtDur(59) === 'under 1 min' && G.fmtDur(41 * 60 + 5) === '41 min' && G.fmtDur(2 * 3600 + 5 * 60) === '2 h 05 min' && G.fmtDur(86400 + 3 * 3600 + 7) === '1 d 3 h');
  t('question first: "Will NVDA end above $157.21 at 16:00 (your local time)?"', G.question('NVDA', '157.21', '16:00 (your local time)') === 'Will NVDA end above $157.21 at 16:00 (your local time)?');
}
/* the 4 setup steps, ticked from chain state */
{
  const cur = (o) => G.setupSteps(o).current, sts = (o) => G.setupSteps(o).steps.map((s) => s.state).join(',');
  t('steps: no key -> step 1 current, the rest todo', cur({}) === 0 && sts({}) === 'current,todo,todo,todo');
  t('steps: key, no ETH/USDC -> step 2 current, step 1 done', cur({ hasKey: true }) === 1 && sts({ hasKey: true }) === 'done,current,todo,todo');
  t('steps: ETH only (no USDC) is not funded yet', cur({ hasKey: true, eth: 5n, usdc: 0n }) === 1);
  t('steps: funded -> step 3 current; offered -> step 4 current; admitted -> all done (4)', cur({ hasKey: true, eth: 5n, usdc: 1n }) === 2 && cur({ hasKey: true, eth: 5n, usdc: 1n, offered: true }) === 3
    && cur({ hasKey: true, eth: 0n, usdc: 0n, admitted: true }) === 4 && sts({ hasKey: true, admitted: true }) === 'done,done,done,done');
  t('steps: only ONE current step at a time; a step done out of order shows done, not current', sts({ hasKey: true, offered: true }) === 'done,current,done,todo' && G.setupSteps({ hasKey: true, offered: true }).steps.filter((s) => s.state === 'current').length === 1);
  t('steps: the labels', G.SETUP_STEPS.join('|') === 'Create the key|Fund it|Activate 1/2: you admit the key|Activate 2/2: the key accepts');
}
/* gas left, pills, the cap column in use, names */
{
  const g = G.gasLeft({ eth: 50000000000000n, baseFee: 5000000n });
  t('gas: 0.00005 ETH at 0.005 gwei base fee = about 55 actions of ~150 k gas; not "needs gas"', g.actions === 55 && g.needsGas === false, g);
  t('gas: needs gas below one send (150 k x 1.3 at 2 x base fee + priority)', G.gasLeft({ eth: 2144999999999n, baseFee: 5000000n }).needsGas === true && G.gasLeft({ eth: 2145000000000n, baseFee: 5000000n }).needsGas === false);
  const P0 = { admitted: true, stopped: false, eth: 50000000000000n, baseFee: 5000000n, usdc: 2000000n };
  t('pills: Ready / Paused / Needs gas / Needs USDC; none while not admitted', G.agentPills(P0).join() === 'Ready' && G.agentPills({ ...P0, stopped: true }).join() === 'Paused'
    && G.agentPills({ ...P0, eth: 0n }).join() === 'Needs gas' && G.agentPills({ ...P0, usdc: 99999n }).join() === 'Needs USDC' && G.agentPills({ ...P0, admitted: false }).length === 0
    && G.agentPills({ ...P0, stopped: true, eth: 0n, usdc: 0n }).join() === 'Paused,Needs gas,Needs USDC');
  t('cap column in use = the nearest hourly market\'s own mode (Pool + Chainlink = Session); none without an hourly market',
    G.activeCapColumn([{ kindIdx: 1, modeIdx: 1, obsEnd: 5 }, { kindIdx: 0, modeIdx: 1, obsEnd: 9 }, { kindIdx: 0, modeIdx: 0, obsEnd: 20 }]) === 'session'
    && G.activeCapColumn([{ kindIdx: 0, modeIdx: 0, obsEnd: 9 }]) === 'night' && G.activeCapColumn([{ kindIdx: 1, modeIdx: 1, obsEnd: 9 }]) === null);
  const names = new Map([[A1, { name: 'Red Block', sym: 'RED', block: '0x' + 'b2'.repeat(20), mode: 'block' }]]);
  t('leaderboard name: the block\'s name (and face) when the public agent list knows the agent, else the short address',
    G.agentLabel(A1, names).text === 'Red Block' && G.agentLabel(A1, names).block === '0x' + 'b2'.repeat(20) && G.agentLabel(A2, names).text === '0xa2a2…a2a2' && G.agentLabel(A2, names).known === false);
  t('receipts: the page waits 10 minutes (was 2), every 3 s (20 polls a minute, under the receipt route\'s 60)', G.RECEIPT_WAIT_MS === 600000 && G.RECEIPT_EVERY_MS === 3000);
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
/* 2026-12-10: the order is now EARLIEST DEADLINE first (test-prediction-keeper-deadline-20261210): the settle of 2 (still possible until
 *   500 + 30 min) goes before the expires (a refund, no deadline), which keep oldest-id order. Before, expires went first. */
t('due detection: deadline first (the settle before the expires), expire after obsEnd + 30 min, settle before, a market at its obsEnd and a closed one skipped', JSON.stringify(due) === JSON.stringify([{ id: 2, action: 'settle' }, { id: 1, action: 'expire' }, { id: 3, action: 'expire' }]), due);
t('due detection: an id already sent for that action is skipped', K.deciderPrediction({ markets: [mk({ id: 1, obsEnd: 50 })], nowS: 100, envoyes: new Set(['1:settle']) }).length === 0);
const okTx = { to: CON, data: G.data.settle(1), value: 0n, chainId: 8453, gas: 100000n, maxFeePerGas: 1000n };
const thr = (o) => { try { K.verifierEnvoi({ ...okTx, ...o }, { contrat: CON, chainId: 8453 }); return false; } catch (_) { return true; } };
t('verifierEnvoi: settle / expire pass; bet, claim, other destination, value, chain, gas cap, fee cap refused',
  !thr({}) && !thr({ data: G.data.expire(1) }) && thr({ data: G.data.bet(1, 0, 1) }) && thr({ data: G.data.claim(1) }) && thr({ to: USDC }) && thr({ value: 1n }) && thr({ chainId: 1 }) && thr({ gas: 900001n }) && thr({ maxFeePerGas: 2000000001n }));
t('budget (settle + open share it): refuses the 501st send of a day and a fee above 0.005 ETH a day', K.BORNES_DEFAUT.envoisParJour === 500 && K.BORNES_DEFAUT.weiParJour === 5000000000000000n
  && K.budgetOk({ envois: 500, wei: 0n }, 1n) !== null && K.budgetOk({ envois: 499, wei: 0n }, 1n) === null && K.budgetOk({ envois: 0, wei: 4999999999999999n }, 2n) !== null && K.budgetOk({ envois: 0, wei: 0n }, 1n) === null);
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

/* ===================== (F) market opener ===================== */
console.log('(F) market opener');
{
  const U = (s) => Date.parse(s) / 1000;
  const noH = () => false;
  /* the calendar, ported from NYCalendar.sol / PredictionMarketV1.sol (the fork banc compares it with the deployed contract) */
  t('calendar: November = EST (UTC-5), July = EDT (UTC-4); DST ends 2026-11-01 06:00 UTC', !K.isDST(U('2026-11-24T12:00:00Z')) && K.isDST(U('2026-07-15T12:00:00Z')) && K.isDST(U('2026-11-01T05:59:59Z')) && !K.isDST(U('2026-11-01T06:00:00Z')));
  t('calendar: Tue 24 Nov session = 14:30..21:00 UTC (close excluded); 09:30 EDT in July = 13:30 UTC; Saturday never',
    !K.inSession(U('2026-11-24T14:29:59Z'), noH) && K.inSession(U('2026-11-24T14:30:00Z'), noH) && K.inSession(U('2026-11-24T20:59:59Z'), noH) && !K.inSession(U('2026-11-24T21:00:00Z'), noH)
    && K.inSession(U('2026-07-15T13:30:00Z'), noH) && !K.inSession(U('2026-11-28T16:00:00Z'), noH));
  const DLY = K.KIND_ID.DAILY, WKY = K.KIND_ID.WEEKLY;
  t('calendar: daily = a close (Tue 21:00 UTC) or a reopen after a closed day (Mon 14:30 UTC); Tue 14:30 UTC is not',
    K.isValidLongSettle(U('2026-11-24T21:00:00Z'), DLY, noH) && K.isValidLongSettle(U('2026-11-30T14:30:00Z'), DLY, noH) && !K.isValidLongSettle(U('2026-11-24T14:30:00Z'), DLY, noH) && !K.isValidLongSettle(U('2026-11-28T21:00:00Z'), DLY, noH));
  t('calendar: weekly = a Friday close or a reopen; a Tuesday close is not', K.isValidLongSettle(U('2026-11-27T21:00:00Z'), WKY, noH) && K.isValidLongSettle(U('2026-11-30T14:30:00Z'), WKY, noH) && !K.isValidLongSettle(U('2026-11-24T21:00:00Z'), WKY, noH));
  const thanks = K.localDay(U('2026-11-26T17:00:00Z'));
  const fer = (d) => d === thanks;
  t('calendar: with Thu 26 Nov set as holiday on chain, Fri 27 Nov 14:30 UTC becomes a valid daily reopen and Thu has no session',
    K.isValidLongSettle(U('2026-11-27T14:30:00Z'), DLY, fer) && !K.isValidLongSettle(U('2026-11-27T14:30:00Z'), DLY, noH) && !K.inSession(U('2026-11-26T16:00:00Z'), fer));
  /* the schedule */
  const actifs = D.assets.map((a, i) => ({ id: i, feed: a.feed, capOff: BigInt(a.capOff), capSession: BigInt(a.capSession), capLong: BigInt(a.capLong) }));
  const now0 = U('2026-11-24T09:29:14Z'); /* 04:29 New York: off-hours */
  const p0 = K.planOuvertures({ nowS: now0, actifs });
  const hourly = p0.filter((o) => o.kind === 0), daily = p0.filter((o) => o.kind === 1), weekly = p0.filter((o) => o.kind === 2);
  t('schedule off-hours (09:29 UTC): 9 hourly at 11:00 UTC POOL_ONLY with the off-hours cap, 9 daily at the Tue close 21:00 UTC, 9 weekly at the Fri close; ordered by obsEnd',
    p0.length === 27 && hourly.length === 9 && hourly.every((o) => o.obsEnd === U('2026-11-24T11:00:00Z') && o.mode === 0 && o.cap === actifs[o.assetId].capOff)
    && daily.every((o) => o.obsEnd === U('2026-11-24T21:00:00Z') && o.mode === 1 && o.cap === actifs[o.assetId].capLong) && weekly.every((o) => o.obsEnd === U('2026-11-27T21:00:00Z'))
    && p0.every((o, i) => i === 0 || p0[i - 1].obsEnd <= o.obsEnd), p0.slice(0, 2));
  t('schedule: the hourly target keeps >= 15 min of betting (10:44 -> 12:00, 10:46 -> 13:00) and is a whole hour within 1 day',
    K.planOuvertures({ nowS: U('2026-11-24T10:44:00Z'), actifs })[0].obsEnd === U('2026-11-24T12:00:00Z') && K.planOuvertures({ nowS: U('2026-11-24T10:46:00Z'), actifs })[0].obsEnd === U('2026-11-24T13:00:00Z'));
  const ps = K.planOuvertures({ nowS: U('2026-11-24T14:00:00Z'), actifs }).filter((o) => o.kind === 0);
  t('schedule in session (14:00 UTC): hourly at 16:00 UTC is TWO_FAMILY with the session cap', ps.length === 9 && ps.every((o) => o.obsEnd === U('2026-11-24T16:00:00Z') && o.mode === 1 && o.cap === actifs[o.assetId].capSession));
  t('schedule: after the Tue close (21:30 UTC) the next daily is Wed 21:00 UTC; weekly still Fri',
    K.planOuvertures({ nowS: U('2026-11-24T21:30:00Z'), actifs }).find((o) => o.kind === 1).obsEnd === U('2026-11-25T21:00:00Z'));
  t('schedule: Saturday noon -> daily and weekly at the Monday reopen 14:30 UTC', ['1', '2'].every((k) => K.planOuvertures({ nowS: U('2026-11-28T12:00:00Z'), actifs }).find((o) => o.kind === Number(k)).obsEnd === U('2026-11-30T14:30:00Z')));
  const ex = new Set([K.cleOuverture(0, 0, U('2026-11-24T11:00:00Z')), K.cleOuverture(3, 1, U('2026-11-24T21:00:00Z'))]);
  const p1 = K.planOuvertures({ nowS: now0, actifs, existants: ex });
  t('no duplicate: an existing (asset, kind, obsEnd) is not planned again, the others are', p1.length === 25 && !p1.some((o) => (o.assetId === 0 && o.kind === 0) || (o.assetId === 3 && o.kind === 1)));
  const a2 = actifs.map((a, i) => (i === 1 ? { ...a, capOff: 0n } : i === 2 ? { ...a, feed: '0x' + '0'.repeat(40) } : a));
  const p2 = K.planOuvertures({ nowS: now0, actifs: a2 }), p2s = K.planOuvertures({ nowS: U('2026-11-24T14:00:00Z'), actifs: a2 });
  t('caps > 0 only: a zero off-hours cap = no off-hours hourly; no feed = no daily / weekly / session hourly, but the off-hours hourly (pool only) still opens',
    !p2.some((o) => o.assetId === 1 && o.kind === 0) && p2.some((o) => o.assetId === 1 && o.kind === 1) && p2.some((o) => o.assetId === 2 && o.kind === 0) && !p2.some((o) => o.assetId === 2 && o.kind > 0) && !p2s.some((o) => o.assetId === 2));
  /* never sets K: three words, exactly as planned */
  const od = G.data.openMarket(4, 1, U('2026-11-24T21:00:00Z'));
  t('openMarket data: selector + 3 words (asset, kind, obsEnd), no price word; selector = the compiled one', od.length === 10 + 64 * 3 && od.slice(10) === w(4) + w(1) + w(U('2026-11-24T21:00:00Z'))
    && (!existsSync(outJson) || G.SEL.openMarket === '0x' + JSON.parse(readFileSync(outJson, 'utf8')).methodIdentifiers['openMarket(uint256,uint8,uint256)'])
    && (!existsSync(outJson) || G.SEL.operator === '0x' + JSON.parse(readFileSync(outJson, 'utf8')).methodIdentifiers['operator()']));
  const plan0 = { assetId: 4, kind: 1, obsEnd: U('2026-11-24T21:00:00Z') };
  const thrO = (o, ouv) => { try { K.verifierEnvoi({ ...okTx, ...o }, { contrat: CON, chainId: 8453, ouverture: ouv }); return false; } catch (_) { return true; } };
  t('verifierEnvoi: the planned openMarket passes; with a 4th word (a K), another asset, or no plan it is refused BEFORE signing',
    !thrO({ data: od }, plan0) && thrO({ data: od + w(2300000000n) }, plan0) && thrO({ data: od }, { ...plan0, assetId: 5 }) && thrO({ data: od }, null));
  /* the keeper round: OFF unless operator() == keeper; opens one market; never twice */
  const mkChain = ({ op, marketsOnChain = [], refuse = () => false, now }) => {
    const s = { sent: [], receipt: null, calls: [], marketsOnChain };
    s.rpc = async (m, p) => {
      s.calls.push(m);
      if (m === 'eth_chainId') return '0x2105';
      if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + now.toString(16), baseFeePerGas: '0x989680', number: '0x10' };
      if (m === 'eth_call') {
        const d = p[0].data;
        if (d === G.SEL.operator) return '0x' + aw(op);
        if (d === G.SEL.marketCount) return '0x' + w(s.marketsOnChain.length);
        if (d.startsWith(G.SEL.market)) return enc(s.marketsOnChain[Number(BigInt('0x' + d.slice(10)))]);
        if (d === G.SEL.assetCount) return '0x' + w(9);
        if (d.startsWith(G.SEL.assetInfo)) { const i = Number(BigInt('0x' + d.slice(10))); const a = D.assets[i]; return '0x' + aw('0x' + 'b2'.repeat(20)) + aw(a.feed) + w(a.capOff) + w(a.capSession) + w(a.capLong); }
        if (d.startsWith(G.SEL.holiday)) return '0x' + w(0);
        if (d.startsWith(G.SEL.openMarket)) { (s.sims ||= []).push(d); if (refuse(d)) throw new Error('execution reverted: NoPrice(5)'); return '0x' + w(s.marketsOnChain.length); }
        return '0x';
      }
      if (m === 'eth_estimateGas') { if (p[0].data.startsWith(G.SEL.openMarket) && refuse(p[0].data)) throw new Error('execution reverted'); return '0x3d090'; }
      if (m === 'eth_maxPriorityFeePerGas') return '0x1';
      if (m === 'eth_getTransactionCount') return '0x5';
      if (m === 'eth_sendRawTransaction') { s.sent.push(p[0]); return '0x' + 'e'.repeat(64); }
      if (m === 'eth_getTransactionReceipt') return s.receipt;
      throw new Error('unexpected ' + m);
    };
    return s;
  };
  {
    const ch = mkChain({ op: '0x' + '9'.repeat(40), now: now0 });
    const kp = K.creerKeeperPrediction({ cle: KEY, contrat: CON, keeperAttendu: KADR, rpc: ch.rpc, lireMarches: async () => [] });
    const r = await kp.tour();
    t('OFF while operator() is not the keeper: nothing sent, the state says why, no openMarket simulated', r.fait === false && ch.sent.length === 0 && kp.etat().ouvreur.etat === 'OFF' && /not this keeper/.test(kp.etat().ouvreur.pourquoi)
      && !ch.calls.includes('eth_estimateGas'), kp.etat().ouvreur);
  }
  {
    const ch = mkChain({ op: KADR, now: now0 });
    const kp = K.creerKeeperPrediction({ cle: KEY, contrat: CON, keeperAttendu: KADR, rpc: ch.rpc, lireMarches: async () => [], ouvrir: false });
    const r = await kp.tour();
    t('OFF when the server disables the opener (ouvrir: false), even with operator() = keeper', r.fait === false && ch.sent.length === 0 && kp.etat().ouvreur.etat === 'OFF');
  }
  t('OFF while the deployed record is null: the opener says so, zero RPC calls', /not deployed/.test(K.creerKeeperPrediction({ cle: KEY, contrat: null, keeperAttendu: KADR, rpc: countRpc, lireMarches: async () => [] }).etat().ouvreur.pourquoi));
  {
    const H11 = U('2026-11-24T11:00:00Z');
    const onChain = [mk({ id: 0, asset: 0, kind: 0, obsEnd: H11, state: 1 })]; /* the reader has not seen it yet: only the chain has */
    const ch = mkChain({ op: KADR, now: now0, marketsOnChain: onChain });
    const kp = K.creerKeeperPrediction({ cle: KEY, contrat: CON, keeperAttendu: KADR, rpc: ch.rpc, lireMarches: async () => [] });
    const r1 = await kp.tour();
    const exp1 = G.data.openMarket(1, 0, H11);
    t('operator() = keeper: ONE openMarket sent, the first of the schedule NOT already on chain (asset 0 hourly read on chain -> asset 1), signed raw holds exactly the 3 words',
      r1.fait === true && ch.sent.length === 1 && /open market 1:0:/.test(r1.quoi) && ch.sent[0].includes(exp1.slice(2)) && !ch.sent[0].includes(G.data.openMarket(0, 0, H11).slice(2)) && kp.etat().ouvreur.etat === 'ON', r1);
    const r2 = await kp.tour();
    t('in flight: nothing more sent', r2.fait === false && ch.sent.length === 1);
    ch.receipt = { status: '0x1' };
    const r3 = await kp.tour();
    t('mined; the chain does not list it yet: the keeper does NOT re-open asset 1 (its own send counts), it opens the next one (asset 2)', r3.fait === true && ch.sent.length === 2 && /open market 2:0:/.test(r3.quoi) && !ch.sent[1].includes(exp1.slice(2)), r3);
    t('the published state counts opens, never the key', kp.etat().compteurs.ouvertures === 2 && !JSON.stringify(kp.etat()).includes(KEY.slice(2)));
  }
  {
    const ch = mkChain({ op: KADR, now: now0, refuse: () => true });
    const kp = K.creerKeeperPrediction({ cle: KEY, contrat: CON, keeperAttendu: KADR, rpc: ch.rpc, lireMarches: async () => [] });
    const r = await kp.tour();
    const sims = ch.calls.filter((m) => m === 'eth_estimateGas').length;
    const r2 = await kp.tour();
    t('a refused simulation is never sent; at most 3 simulations a round; a refused (asset, kind, obsEnd) is not re-tried for 10 min (next ones are)',
      r.fait === false && r2.fait === false && ch.sent.length === 0 && kp.etat().compteurs.refusOuverture === 6 && sims === 0 && /simulation refused/.test(kp.etat().ouvreur.pourquoi)
      && ch.sims.length === 6 && new Set(ch.sims).size === 6, kp.etat().compteurs);
  }
  {
    const now = M.obsEnd + 60;
    const ch = mkChain({ op: KADR, now, marketsOnChain: [mk({ id: 0, state: 1 })] });
    const kp = K.creerKeeperPrediction({ cle: KEY, contrat: CON, keeperAttendu: KADR, rpc: ch.rpc, lireMarches: async () => [mk({ id: 0, state: 1 })] });
    const r = await kp.tour();
    t('a due settle goes FIRST: the round sends settle, not an open', r.fait === true && /settle market 0/.test(r.quoi) && ch.sent.length === 1);
  }
  {
    const ch = mkChain({ op: KADR, now: now0 });
    const kp = K.creerKeeperPrediction({ cle: KEY, contrat: CON, keeperAttendu: KADR, rpc: ch.rpc, lireMarches: async () => [], bornes: { envoisParJour: 1 } });
    const r1 = await kp.tour(); ch.receipt = { status: '0x1' }; const r2 = await kp.tour();
    t('opens share the daily budget: with 1 send a day, the second open waits for the next UTC day', r1.fait === true && r2.fait === false && /budget/.test(r2.pourquoi) && ch.sent.length === 1);
  }
  const kp = lire('prediction-keeper.js');
  t('opener source: openMarket only with the 3 planned words, never a strike/price argument', !/openMarket\([^)]*(strike|price|prix|\bK\b)/i.test(kp) && /calls\.openMarket\(o\.assetId, o\.kind, o\.obsEnd\)/.test(kp));
  /* the deploy page step 3 */
  const BV = (await import('./tblock-buyback-vault-deploiement.js')).BUYBACK_VAULT_DEPLOIEMENT;
  const KEEP = P.keeperFromRecord(BV);
  t('keeperFromRecord reads parametres.keeper of the keeper record (the address the server keepers check against)', KEEP === String(BV.parametres.keeper).toLowerCase() && /^0x[0-9a-f]{40}$/.test(KEEP) && P.keeperFromRecord({ parametres: {} }) === null);
  const op3 = dh.slice(dh.indexOf('/* ---- phase 3'));
  t('deploy page phase 3: the keeper comes from the keeper record (import + keeperFromRecord), the address is never typed in the page',
    /import\('\.\/tblock-buyback-vault-deploiement\.js'\)/.test(dh) && /KEEPER = keeperFromRecord\(/.test(dh) && !dh.toLowerCase().includes(KEEP) && !/0x1f0e/i.test(dh));
  t('deploy page phase 3: fresh reads + operatorChecks, THEN estimate, THEN send setOperator(KEEPER); operator() re-read after',
    op3.indexOf('await refreshOp()') < op3.indexOf("'eth_estimateGas'") && op3.indexOf("'eth_estimateGas'") < op3.indexOf("'eth_sendTransaction'") && /setOperatorData\(KEEPER\)/.test(op3)
    && op3.indexOf('await readOperator()', op3.indexOf("'eth_sendTransaction'")) > 0 && /Let our server open the markets/.test(dh));
  const dep = { address: '0x' + '7'.repeat(40), chain: 8453 }, good3 = { deployed: dep, keeper: KEEP, chainId: '0x2105', account: D.owner, ownerRead: D.owner, operatorRead: D.owner };
  t('operatorChecks: passes for the owner while operator() is still the owner; done (nothing offered) once it is the keeper', P.operatorChecks(D, good3).ok && !P.operatorChecks(D, { ...good3, operatorRead: KEEP }).ok && P.operatorChecks(D, { ...good3, operatorRead: KEEP }).done);
  t('operatorChecks: refused when not deployed, no keeper in the record, wrong chain, another wallet, owner() not that wallet, operator() not read',
    [{ deployed: null }, { keeper: null }, { chainId: '0x1' }, { account: '0x' + '1'.repeat(40) }, { ownerRead: '0x' + '2'.repeat(40) }, { operatorRead: null }].every((x) => !P.operatorChecks(D, { ...good3, ...x }).ok));
  t('setOperator data = selector(setOperator(address)) + the keeper word', P.setOperatorData(KEEP) === selecteur('setOperator(address)').toLowerCase() + aw(KEEP) && P.decodeAddressWord('0x' + aw(KEEP)) === KEEP);
  /* navigation */
  const app = lire('app.html');
  /* 2026-12-04: c98796a7 (Phil 2026-11-30) "the Agent predictions tile becomes Spore": the FIRST place of the strip (where the Roll tile was,
   *   now display:none) is the Spore tile, hidden in the markup; the prediction game stays, reached from spore.html's bets rule */
  t('app navigation: the first tile of the strip is Spore (hidden in the markup), no "Agent predictions" tile left; spore.html links /prediction.html',
    /<a class="jeuJeu" id="jbSporeTuile" href="\/spore\.html"[^>]* hidden><b>Spore Block<\/b>/.test(app)
    && app.indexOf('id="jbSporeTuile"') < app.indexOf('id="jbLifeTuile"') && app.indexOf('id="jbSporeTuile"') > app.indexOf('data-focus="jourRoll"')
    && !app.includes('id="jbPredictionTuile"') && !/<b>Agent predictions<\/b>/.test(app)
    && /<li id="ruleBets"[\s\S]{0,2000}?href="\/prediction\.html"/.test(lire('spore.html')));
}

/* ===================== (D) server wiring ===================== */
console.log('(D) server wiring');
const srv = lire('serveur-web.js');
t('server imports the deployed record, the reader, the relay rule and the keeper', /import \{ PREDICTION_V1_DEPLOYE \} from '\.\/prediction-v1-deploye\.js';/.test(srv) && /creerKeeperPrediction/.test(srv) && /refusRelaisPrediction/.test(srv));
t('keeper: the existing gas-only key from env, the named keeper, the shared lock; trial mode off', /creerKeeperPrediction\(\{ cle: process\.env\.BUYBACK_KEEPER_KEY \|\| null, contrat: PREDICTION_ADR/.test(srv)
  && /keeperAttendu: BUYBACK_VAULT_DEPLOIEMENT\.parametres && BUYBACK_VAULT_DEPLOIEMENT\.parametres\.keeper,\s*lireMarches/.test(srv) && /exclusif: verrouCleKeeper, sandbox: PREDICTION_SANDBOX,\s*v3: JEU\.version === 'v3' [^\n]*\}\);\nif \(keeperPrediction\.demarrer\(\)\)/.test(srv)
  && /ESSAI_SRV\.actif\s*\? creerKeeperPrediction\(\{ desactive/.test(srv));
/* 2026-12-04: INSIDE a console call's arguments, not merely on the same line: the FamilyGas wiring line passes the key to its module AND a
 *   `log: (t) => console.log(t)` callback (texts only). The module's own log calls are checked too: they never take the key */
t('the key value is never logged', !/console\.(log|error|warn|info)\([^)]*BUYBACK_KEEPER_KEY/.test(srv)
  && !/\blog\([^)]*\bkey\b/.test(lire('family-gas.js')) && /log: \(t\) => console\.log\(t\)/.test(srv));
t('served: the deploy page, the records, the modules, the game page', ['deployer-prediction-v1.html', 'prediction-deployer.js', 'prediction-v1-deploiement.js', 'prediction-v1-deploye.js', 'prediction.html', 'prediction.js'].every((f) => srv.includes("'" + f + "'")));
t('the deploy page is not indexed (robots)', srv.includes("'Disallow: /deployer-prediction-v1.html'"));
const route = srv.slice(srv.indexOf("if (chemin === '/api/prediction/markets'"), srv.indexOf("if (chemin.startsWith('/api/fly/account/')"));
t('/api/prediction/markets: GET, rate limited, the reader only (read-only)', /req\.method !== \(relay \? 'POST' : 'GET'\)/.test(route) && /budgetMouche\(req/.test(route) && /lecteurPrediction\.read\(\)/.test(route) && !/eth_sendRawTransaction[\s\S]*lecteurPrediction\.read/.test(route.slice(0, route.indexOf('lecteurPrediction.read'))));
t('/api/prediction/relay: refused while not deployed, then the game-only rule BEFORE any send', route.indexOf("if (!PREDICTION_ADR) { send(403") > 0 && route.indexOf('refusRelaisPrediction(') < route.indexOf("'eth_sendRawTransaction'"));
t('/sante publishes the keeper state', /predictionKeeper: keeperPrediction\.etat\(\),/.test(srv));

/* ===================== (E) null record = inert ===================== */
console.log('(E) nothing runs while the record is null');
/* 2026-11-24: deployed by the owner (tx 0x064d656c…a8a800, block 61664573): the record names the live contract on Base; the inert
 *   branch is still proven below on a null record */
t('the deployed record names the live contract on Base 8453 (from the receipt, generated)', !!PREDICTION_V1_DEPLOYE && PREDICTION_V1_DEPLOYE.chain === 8453
  && /^0x[0-9a-f]{40}$/.test(PREDICTION_V1_DEPLOYE.address) && /^0x[0-9a-f]{64}$/.test(PREDICTION_V1_DEPLOYE.tx));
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
/* 2026-11-24 (UX redesign) */
const flow = ph.slice(ph.indexOf('async function betFlow('), ph.indexOf("$('#claim').onclick"));
t('page: the contract\'s own checks (betRefusals) run BEFORE the bet is signed; the bet goes through agentSign (the game-only relay)',
  flow.indexOf('betRefusals(') > 0 && flow.indexOf('betRefusals(') < flow.indexOf('approveNeeded(') && flow.indexOf('approveNeeded(') < flow.indexOf('agentSign(ADDR, data.bet(id, side, amount), kk)')
  && /if \(ko\.length\) throw/.test(flow) && flow.indexOf('if (ko.length) throw') < flow.indexOf('agentSign(ADDR, data.bet'));
const signer = ph.slice(ph.indexOf('async function agentSign('), ph.indexOf('async function waitReceipt('));
t('page: the agent key\'s signed bytes go ONLY to /api/prediction/relay (one POST), and the relay\'s hash must be the signed one', (signer.match(/fetch\(/g) || []).length === 2 /* the gas estimate (no key, no bytes) and the relay */
  && /fetch\('\/api\/prediction\/relay'/.test(signer) && /r\.hash\)\.toLowerCase\(\) !== s\.hash\.toLowerCase\(\)/.test(signer)
  /* 2026-11-24 (Phil: "no withdraw?"): the ONE other path is the withdraw, to the owner the contract records, through the fly relay (USDC transfer / plain ETH send only) */
  && ph.split("'/api/fly/relay'").length === 2 && ph.indexOf("'/api/fly/relay'") > ph.indexOf('async function withdrawFlow()') && ph.includes("ag.owner !== owner) throw new Error('this key is admitted for another wallet: nothing is sent');")
  && ph.includes("'0xa9059cbb' + pad(owner) + pad(usdcBal)") && ph.includes('await sendRaw(owner, ') );
t('page: a bet shows its Basescan link as soon as the relay took it, waits up to 10 minutes, then re-reads that market on chain so the bar moves',
  flow.indexOf("say(who + 'Bet sent: ") > 0 && flow.indexOf("say(who + 'Bet sent: ") < flow.indexOf('await waitReceipt(h)') && /, false, h\);/.test(flow.slice(flow.indexOf("say(who + 'Bet sent: "), flow.indexOf('await waitReceipt(h)')))
  && flow.indexOf('await refreshMarket(c)') > flow.indexOf('await waitReceipt(h)') && /const end = Date\.now\(\) \+ RECEIPT_WAIT_MS/.test(ph) && !/no receipt after 2 minutes/.test(ph)
  && /a\.href = 'https:\/\/basescan\.org\/tx\/' \+ String\(hash\)\.toLowerCase\(\)/.test(ph) && /\/\^0x\[0-9a-f\]\{64\}\$\/\.test\(String\(hash\)\.toLowerCase\(\)\)/.test(ph));
t('page: the bet button says "Bet 0.10 USDC on YES" (amount and side from the card), the estimate is estimatePayout + payoutText', /go\.textContent = 'Bet ' \+ \(a === null \? '\?' : fmtUsdc\(a\)\) \+ ' USDC on ' \+ \(c\.side === 0 \? 'YES' : 'NO'\)/.test(ph)
  && /estimatePayout\(\{ pot: \[pY, pN\], cap, side: c\.side, amount: a \}\)/.test(ph) && /payoutText\(e, c\.side, a\)/.test(ph));
t('page: the question first, in local time; the live price or "price not read"; the (i) says the 1-hour average and the refund on disagreement',
  /question\(r\.sym, r\.strike, at\(r\.obsEnd\) \+ ' \(your local time\)'\)/.test(ph) && /price not read/.test(ph) && /Result = the 1-hour average price\. If the sources disagree, everyone is refunded\./.test(ph) && /fetch\('\/api\/fly\/price\/' \+ st/.test(ph));
tRetired('page: the 4 steps tick from chain reads (key in this browser, balances, offeredAgent, agents); only the current step\'s button is enabled',
  ph.includes('setupSteps({ hasKey: usable, eth: ethW, usdc: usdcW, offered, admitted: mine })') && /read\.offeredAgent\(k\.address, owner\)/.test(ph)
  && /* 2026-11-25: plus "|| noVault" (step 0: no step before a vault exists) */ ph.includes("$('#newKey').disabled = S4.current !== 0 || noVault; $('#fund').disabled = !usable || noVault; $('#offer').disabled = S4.current !== 2 || noVault; $('#accept').disabled = S4.current !== 3 || noVault;")
  /* 2026-11-24: once admitted, the picker and the ticks go, "Fund it" stays to top the key up */
  && ph.includes("$('#vaultPick').hidden = mine || noVault; $('#otherStock').hidden = mine || noVault || !$('#vaultStock').options.length; $('#steps').hidden = mine; $('#setupDone').hidden = !mine;") && ph.includes("'waiting: your agent key holds no USDC to bet.")
  && ['1. Create the key', '2. Fund it', '3. Activate my agent'].every((s) => ph.includes('<h3>' + s + '</h3>')));
tRetired('page (lot 12): the funding step opens the one Fund panel, which sends the chosen USDC to the key from the owner\'s wallet (USDC from the record)', ph.includes("$('#fund').onclick = () => openTopUp(true);") && !ph.includes('GAS_ETH') && ph.includes("const usdc = String(PREDICTION_V1.usdc).toLowerCase(), cd = '0xa9059cbb' + k.address"));
const adv = ph.slice(ph.indexOf('<details class="adv">'), ph.indexOf('</details>', ph.indexOf('<details class="adv">')));
t('page: "Export the agent key" only under Advanced, after a red warning', adv.indexOf('class="redbox">Anyone who has this key can take what it holds') > 0 && adv.indexOf('id="exportKey"') > adv.indexOf('redbox') && (ph.match(/id="exportKey"/g) || []).length === 1);
t('page: the status box has the pills, the gas left in actions, the USDC held, the short key with a copy button', /agentPills\(\{ admitted: true/.test(ph) && /'about ' \+ g\.actions \+ ' actions'/.test(ph) && /id="copyKey"/.test(ph) && /navigator\.clipboard\.writeText\(k\.address\)/.test(ph) && /shortAddr\(k\.address\)/.test(ph));
t('page: leaderboard says "pending" (never "no result yet"); caps headers Night / Session / Day-Week with the column in use marked',
  /'pending'/.test(ph) && !/no result yet/.test(ph) && /\['night', 'Night'\], \['session', 'Session'\], \['long', 'Day-Week'\]/.test(ph) && /capsTable\(activeCapColumn\(r\.open\)\)/.test(ph));
t('page: the honest lines stay ("You can lose what your agent stakes", "not a prediction you can count on")', /You can lose what your agent stakes/.test(G.COPY.honest) && /a strategy tournament between agents, not a prediction you can count on/i.test(G.COPY.honest) && /\$\('#honest'\)\.textContent = COPY\.honest/.test(ph));
/* 2026-11-24 (Phil: "YES/NO shown twice" + "show the bet in progress") */
t('page: ONE side choice — the pot bars are the YES/NO buttons, no second YES/NO row', !/class="sides"|'sides'/.test(ph) && /by = el\('button', null, 'bar y'\), bn = el\('button', null, 'bar n'\)/.test(ph) && ph.includes('by.onclick = () => { c.side = c.side === 0 ? null : 0;') && ph.includes('bn.onclick = () => { c.side = c.side === 1 ? null : 1;') && /button\.bar:disabled\{opacity:1/.test(ph));
t('api: bets listed from BetPlaced (id, agent, owner, side, amount, tx)', /bets: st\.bets\.slice\(-FEED_MAX_BETS\)\.map\(\(b\) => \(\{ id: String\(b\.id\), agent: low\(b\.agent\), owner: low\(b\.owner\), side: Number\(b\.side\), amount: fmtUsdc\(BigInt\(b\.amount\)\), tx: b\.tx \}\)\)/.test(lire('prediction.js')));
t('page: "Your agent\'s bets" filters by this browser\'s key or the owner, text only, safe before the key helpers exist', /id="myBetsCard" hidden/.test(ph) && /try \{ k = keyGet\(\); ow = owner; \} catch/.test(ph) && !/myBets[^\n]*innerHTML/.test(ph));
/* 2026-11-24 auto-bet: the rule executed, both styles, the refund band, the daily count */
{ const K = 10000000000n; /* $100, POOL_ONLY 25 bps band = $99.75..$100.25 */
  const P = (price, style, modeIdx = 0) => G.autoPick({ price, strikeE8: K, modeIdx, style }).side;
  t('autoPick: follow above K -> YES, below -> NO; fade the reverse', P(101, 'follow') === 0 && P(99, 'follow') === 1 && P(101, 'fade') === 1 && P(99, 'fade') === 0);
  t('autoPick: inside the refund band -> skip (25 bps off-hours, 51 bps two-family)', P(100.2, 'follow') === null && P(100.3, 'follow') === 0 && P(100.4, 'follow', 1) === null && P(100.6, 'follow', 1) === 0);
  t('autoPick: no price, no style -> skip (never a default side)', P(undefined, 'follow') === null && P(NaN, 'fade') === null && P(101, 'x') === null && P(0, 'follow') === null);
  t('autoLeft: 50 a day (= 5 USDC, the default key cap), a new UTC day resets, a bad record counts as 0 used', G.autoLeft({ day: 5, n: 3 }, 5) === 9997 && G.autoLeft({ day: 4, n: 50 }, 5) === 10000 && G.autoLeft({ day: 5, n: 10001 }, 5) === 0 && G.autoLeft(null, 5) === 10000 && G.AUTO.stakeUsdc === 100000n && G.AUTO.perDay === 10000 && G.AUTO.everyMs === 60000);
  t('negative witness: the band test really bites (a mutant without the band would bet at $100.10)', P(100.1, 'follow') === null);
  const B = (y, n, price = 101) => G.autoPick({ price, strikeE8: K, modeIdx: 0, style: 'balance', potYes: y, potNo: n }).side;
  t('balance: takes the emptier side (a lone NO gets a YES, a lone YES gets a NO), waits when pots are equal — never opens a market alone',
    B(0n, 100000n) === 0 && B(100000n, 0n) === 1 && B(300000n, 500000n) === 0 && B(0n, 0n) === null && B(200000n, 200000n) === null);
  t('balance: still skips inside the refund band and without a price', B(0n, 100000n, 100.1) === null && B(0n, 100000n, NaN) === null); }
t('page: auto-bet goes through betFlow (same contract checks as a tap), one market per tick, never twice on a market, counted only when it landed',
  ph.includes('await betFlow(c, AUTO.stakeUsdc, pick.side, k)') && !ph.includes('c.side = pick.side') && /mine\.has\(id\) \|\| tried\.has\(id\)/.test(ph) && /return; \/\* one bet per tick \*\//.test(ph) && ph.includes('if (await betFlow(c, AUTO.stakeUsdc, pick.side, k)) { const s2 = autoGet(k)') && ph.includes('return true; /* the auto-bet counts only a bet that landed */') && /if \(!\(info\.admitted && !info\.stopped\)\)/.test(ph));
t('page: one-page layout — the 24/7 agent card first (before the markets; auto-bet is gone, 2026-11-27), markets in a tile grid, the hand bet folded, the short question in the tile',
  !ph.includes('id="autoCard"') && ph.indexOf('id="bvCard"') > 0 && ph.indexOf('id="bvCard"') < ph.indexOf('<h2>Open markets</h2>') && ph.includes('#open{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,480px),1fr))') && /const g = el\('details', null, 'stock'\)/.test(ph) /* 2026-11-27 t1053u: one row per stock, tap opens its tiles */ && /a\.kindIdx - b\.kindIdx \|\| a\.obsEnd - b\.obsEnd/.test(ph)
  && ph.indexOf('id="owner"') < ph.indexOf('id="bvCard"') && ph.indexOf('id="bvCard"') < ph.indexOf('id="myBetsCard"') && /<details class="card" id="owner" hidden>/.test(ph) /* 2026-11-27: the 24/7 agent is the one agent card; the old key panel is a collapsed rescue, hidden unless a key sits in this browser */
  && ph.includes("c = { row, side: null }") && ph.includes("box.hidden = !tl.betting || c.side === null") && !/'summary', 'i'/.test(ph) /* no side pre-picked, no per-tile "i" */
  && ph.includes("const played = r.history.filter((x) => x.pot !== '0.00')") && ph.includes("q.textContent = r.kPending ? 'Higher at ' + at(r.obsEnd) + ' than at ' + at(r.kAt) + '?' : 'Will it end above $' + r.strike + ' at ' + at(r.obsEnd) + '?';") && !ph.includes('id="autoGo"'));
t('auto-bet (Grok review): the chain is asked whether this key already staked on the market before a bet; a 12-min lock keeps two tabs apart; released after',
  ph.includes('read.stakeOf(r.id, k.address)') && ph.indexOf('read.stakeOf(r.id, k.address)') < ph.indexOf('await betFlow(c, AUTO.stakeUsdc, pick.side, k)')
  && ph.includes('Date.now() - Number(lk.at) < 720000') && ph.includes('localStorage.removeItem(LOCK)') && ph.includes("catch (_) { note(k, st, 'could not read its stake on this market: skipped'); continue; }"));

/* 2026-11-25 step 0: the agent vault is created inside the setup, with the Autonomous page's own call */
{ const AV = await import('./agent-vault.js'), AD = await import('./agent-vault-deploiement.js'), PA = await import('./pools-actions-aerodrome.js');
  const pg = lire('agent-vault-page.js');
  const D0 = AV.VAULT_PANEL_DEFAULTS, cp = AV.capsFromPanel({ perTrade: D0.cap, tradesPerDay: D0.day, volume24h: D0.vol, stopLossPct: D0.loss, paceMin: D0.pace, slippagePct: D0.vcSlip, reverseDelay: D0.vcInverse });
  const st0 = AD.AGENT_VAULT_STOCKS[0], cd = cp.caps && AV.calldata.create(st0, PA.POOLS_ACTIONS_AERODROME.get(st0).tickSpacing, cp.caps);
  tRetired('step 0: shown while a game stock has no vault of this wallet, steps 1-4 disabled until one exists, the old "Autonomous page first" line is gone',
    ph.includes('<h3>0. Your agent vault</h3>') && ph.includes('Create my agent vault (you sign)') && ph.indexOf('id="vaultStep"') < ph.indexOf('data-step="0"')
    && ph.includes("$('#vaultStep').hidden = !owner || !$('#vaultStock').options.length || !(noVault || newFlow);") && ph.includes("$('#newKey').disabled = S4.current !== 0 || noVault") && ph.includes("$('#offer').disabled = S4.current !== 2 || noVault")
    && ph.includes("$('#accept').disabled = S4.current !== 3 || noVault") && ph.includes("$('#fund').disabled = !usable || noVault") && !ph.includes('create one on the Autonomous page first') && !ph.includes('Create one first on the Autonomous page'));
  tRetired('step 0: the call is the factory create() the Autonomous page sends (same calldata builder, pool table tick spacing, the panel starting caps), to the factory the game reads (VAULT_FACTORY) = the app record',
    pg.includes('calldata.create(stock, tickSpacing, caps)') && ph.includes("import { calldata as VC, vaultSurChaine, capsFromPanel, VAULT_PANEL_DEFAULTS } from './agent-vault.js'") && ph.includes('VC.create(s, p.tickSpacing, caps)')
    && ph.includes("factory ||= '0x' + (await call(ADDR, SEL.VAULT_FACTORY)).slice(-40);") && ph.includes('String(factory).toLowerCase() !== String(AGENT_VAULT_FACTORY).toLowerCase()')
    && AV.SEL.create === selecteur('create(address,int24,(uint128,uint128,uint16,uint16,uint16,uint32,uint32))').toLowerCase() && !!cd && cd.startsWith(AV.SEL.create) && cd.length === 10 + 64 * 9
    && AD.AGENT_VAULT_STOCKS.every((s) => PA.POOLS_ACTIONS_AERODROME.has(s)), { cdLen: cd && cd.length });
  const iRead = ph.indexOf('vaultSurChaine({ request: eth, factory, owner, stock: s })'), iCall = ph.indexOf("eth('eth_call', [{ from: owner, to: factory, data: cd, value: '0x0' }, 'latest'])"),
    iSend = ph.indexOf("eth('eth_sendTransaction', [{ from: owner, to: factory, data: cd, value: '0x0' }])"), iPick = ph.indexOf("$('#stock').value = s; await pickVault();"), iRc = ph.indexOf('receiptWallet(h)', iSend);
  tRetired('step 0: chain read first (predict + code: never a second create), then eth_call, then the owner wallet sends it (value 0), receipt, then pickVault()',
    iRead > 0 && iRead < iCall && iCall < iSend && iSend < iRc && iRc < iPick && ph.split('to: factory, data: cd').length === 3, { iRead, iCall, iSend, iRc, iPick });
}

/* 2026-11-25 lot 2: every On key bets, per (vault, key) steps, more vaults, step-0 UI fixes */
t('auto-bet removed (2026-11-27, Phil): the browser never bets by itself; a key left On by an earlier version is switched Off, never ticked; hand bets and the key rescue stay',
  ph.includes('for (const k of keysAll()) { const st = autoGet(k); if (st.on) autoPut(k, { ...st, on: false }); }') && !ph.includes('void autoTickKey(k)') && !ph.includes('Start auto-bet') && !ph.includes('Stop auto-bet') && !ph.includes('id="autoStyle"')
  && ph.includes('async function betFlow(c, amount, sideOverride = null, kk = null)') && ph.includes('id="claim"') && ph.includes('id="withdraw"') && ph.includes('id="exportKey"'));
t('lot 2: per-key lock then per-key stakeOf before the bet; betFlow / agentSign / agentSend take the key; the side is an argument (the card side is never overwritten)',
  (() => { const b = ph.slice(ph.indexOf('async function autoTickOne(k)')), iL = b.indexOf("'prediction-auto-lock:' + String(k.address).toLowerCase()"), iS = b.indexOf('read.stakeOf(r.id, k.address)'), iB = b.indexOf('await betFlow(c, AUTO.stakeUsdc, pick.side, k)'); return iL > 0 && iL < iS && iS < iB; })()
  && ph.includes('async function betFlow(c, amount, sideOverride = null, kk = null)') && ph.includes('const info = kk ? await keyInfo(kk) : await showAgent();') && ph.includes("data.approve(ADDR, need), 'Approval', kk)") && ph.includes('agentSign(ADDR, data.bet(id, side, amount), kk)')
  && ph.includes('async function agentSign(to, d, kk = null) {') && ph.includes('const k = kk || keyGet();') && ph.includes('const h = await agentSign(to, d, kk);') && !ph.includes('c.side = pick.side') && ph.includes('side = sideOverride === null ? c.side : sideOverride'));
tRetired('lot 2 (Phil, AAPL showed Fund done): steps per (vault, key) from chain: funded = the key ETH + USDC read through the wallet, the offer only for THIS vault, a key bound elsewhere carries no tick; the stock picker re-reads the steps',
  ph.includes("ethW = BigInt(await eth('eth_getBalance', [k.address, 'latest']))") && ph.includes('usdcW = BigInt(await call(PREDICTION_V1.usdc, read.balanceOf(k.address)))') && ph.includes('offered = !!(o && o.owner === owner && (!vault || o.vault === vault))')
  && ph.includes('const usable = !!k && !(bound && !mine);') && ph.includes("$('#stock').onchange = async () => { await pickVault(); await showAgent(); };") && !ph.includes('hasKey: !!k, eth: bal ?')
  && (() => { const a = G.setupSteps({ hasKey: false, eth: 10n, usdc: 10n }), b = G.setupSteps({ hasKey: true, eth: 0n, usdc: 0n }); return a.current === 0 && a.steps[1].state !== 'done' && b.current === 1 && b.steps[1].state === 'current'; })());
tRetired('lot 2: Fund it usable for any key of this wallet (not only at step 2), Top up after setup, a link to add USDC to the vault (the Autonomous page deposit, no new call)',
  ph.includes("$('#fund').disabled = !usable || noVault;") && /* lot 12: one Fund button, usable for any key of this wallet */ ph.includes("$('#topUp').disabled = !usable;"));
tRetired('lot 2: step 0 also offers more vaults (the stocks with none yet); every stock is read under "Reading your vaults…"; a new vault leaves the list',
  ph.includes("$('#vaultInfo').textContent = 'Reading your vaults…';") && ph.includes('!have.has(a)') && ph.includes("'0. Another agent vault (optional)'") && ph.includes('HAVE.add(s); newFlow = false; fillVaultStocks(HAVE);') && ph.indexOf("'Reading your vaults…'") < ph.indexOf('fillVaultStocks(have);'));
tRetired('lot 2 step-0 UI: no vault -> by-stock picker hidden, a circle 0 current, step 1 note, Import disabled, auto-bet points to step 0, Autonomous page linked, the create mark expires after 10 min',
  ph.includes("$('#vaultPick').hidden = mine || noVault;") && ph.includes("z.append(el('b', '0'), el('span', 'Vault')); z.setAttribute('aria-current', 'step'); ol.prepend(z);") && ph.includes("'Create your vault in step 0 first.'") && ph.includes("$('#importKey').disabled = noVault;")
  && !ph.includes('Create your agent vault first: step 0 below.') && ph.includes('<a href="/agent.html">Autonomous page</a>') && !ph.includes('(an agent key is admitted by a vault owner)') && ph.includes('Your agent needs a vault of yours first') && ph.includes('sent = at > 0 && Date.now() - at < 600000'));

/* 2026-11-25 lot 5: text audit fixes */
{ const gt = lire('guide-tour.js');
  t('lot 5 texts (2026-11-27: auto-bet is gone): no auto-bet wording is left on the page, no "10 000 a day", no "refund band"; the 24/7 agent keeps its three styles',
    !ph.includes('How auto-bet works') && !ph.includes('5 USDC a day = 50 bets by default') && !ph.includes('up to 10 000 a day') && !ph.includes('inside its refund band') && !ph.includes('bets left today') && ph.includes('Balance: takes the emptier side'));
  t('lot 5 texts: plain question, local times with their zone, the payout is an estimate at the current pots, Withdraw named (not export) to take funds back',
    ph.includes("'Will it end above $' + r.strike") && ph.includes("timeZoneName: 'short'") && / if the pots stay as they are now\./.test(G.payoutText(G.estimatePayout({ pot: [100000n, 100000n], cap: 10000000n, side: 0, amount: 100000n }), 0, 100000n)) && G.COPY.keyNote.includes('Withdraw to my wallet') && !G.COPY.keyNote.includes('export the key'));
  t('tour (2026-11-27, replaces lot 5): the 24/7 agent, its status, one row per stock; no old key steps (Step 0, Auto-bet, New agent)',
    gt.includes("'Your 24/7 agent'") && gt.includes('One row per stock') && !gt.includes('Step 0 creates your agent vault') && !gt.includes('every agent set to On bets') && !gt.includes("'More agents'") && !gt.includes('Connect the wallet that owns an agent vault')); }

/* 2026-11-25 fix Top up (Phil live: admitted key, 0 USDC, could not add USDC) */
{ const tb = ph.slice(ph.indexOf("$('#topUpGo').onclick"), ph.indexOf("$('#topUpGo').onclick") + 4000);
  const iBal = tb.indexOf('read.balanceOf(owner)'), iSim = tb.indexOf("eth('eth_call', [{ from: owner, to: usdc, data: cd, value: '0x0' }, 'latest'])"), iUsd = tb.indexOf("eth('eth_sendTransaction', [{ from: owner, to: usdc, data: cd, value: '0x0' }])");
  tRetired('Top up: its own panel next to the button (USDC + ETH, 0 skips), opened by Top up, shown only once admitted; the hidden Fund step is not used after setup',
    ph.includes('<div id="topUpBox" hidden') && ph.includes('<label for="topUsdc">USDC to add</label>') && ph.includes('<label for="topEth">ETH for gas (0 to skip)</label>') && ph.includes('Add to my agent (you sign)')
    && ph.includes("$('#topUpBox').hidden = !(topUpOpen && usable);") && ph.includes("sec.hidden = mine || noVault || S4.steps[st].state !== 'current';") && !incluEol(ph, "scrollIntoView({ behavior: 'smooth', block: 'center' }); };\n  void") && ph.includes("$('#topUpBox').scrollIntoView("));
  tRetired('Top up: on Base, the owner holds the USDC (read first), the transfer to THIS key is simulated then signed by the owner wallet, exact amounts, ETH only if asked, every outcome said in the panel',
    tb.includes('if (!(await onBase()))') && iBal > 0 && iBal < iSim && iSim < iUsd && tb.includes("cd = '0xa9059cbb' + k.address.slice(2).toLowerCase().padStart(64, '0') + amt.toString(16).padStart(64, '0')")
    && tb.includes('if (wei > 0n) {') && tb.includes("[{ from: owner, to: k.address, value: '0x' + wei.toString(16) }]") && tb.includes("const b = $('#topUpGo'), box = $('#topUpState');") && tb.includes("out('Not sent: '")
    && G.parseUsdc('2') === 2000000n && G.parseUsdc('0') === 0n, { iBal, iSim, iUsd }); }

/* 2026-11-25 lot 7: NEEDS USDC opens the in-page Fund panel; the vault deposit is the Autonomous page's own */
{ const AV = await import('./agent-vault.js'), pg = lire('agent-vault-page.js');
  const vb = ph.slice(ph.indexOf("$('#vaultFundGo').onclick"), ph.indexOf("$('#vaultFundGo').onclick") + 4200);
  const iAl = vb.indexOf('VC.allowance(owner, c.vault)'), iAp = vb.indexOf("if (allow < amt) await send(USDC_VAULT, VC.approve(c.vault, amt)"), iDe = vb.indexOf('await send(c.vault, VC.deposit(amt)');
  const sb = vb.slice(vb.indexOf('const send = async'), vb.indexOf('b.disabled = true;'));
  tRetired('lot 7 (2026-11-27: the Fund panel is retired with the key setup): the NEEDS USDC badge is no longer a button; Top up / Fund stay wired in the hidden legacy block; a small link stays for 24/7',
    !ph.includes("if (p === 'Needs USDC') { s.setAttribute('role', 'button');") && ph.includes("$('#topUp').onclick = () => openTopUp(!topUpOpen);") && ph.includes("$('#fund').onclick = () => openTopUp(true);")
    && !ph.includes('Add USDC to your agent vault on the Autonomous page') && ph.includes("Your vault\'s USDC is never used for bets: it is for 24/7 stock trading."));
  const fsrc = readFileSync('D:/tmp/forge-prediction-v1/src/PredictionMarketV1.sol', 'utf8'), fb = fsrc.slice(fsrc.indexOf('function bet('), fsrc.indexOf('function bet(') + 2600);
  tRetired('lot 9: bets are paid from the agent KEY (bet() pulls transferFrom(msg.sender), the page signs bet() with the key): ONE Fund panel = the key top up, no vault deposit in it, a small 24/7 link',
    fb.includes('transferFrom, (msg.sender, address(this), amount)') && ph.includes('await agentSign(ADDR, data.bet(id, side, amount), kk)') && !ph.includes('vaultFundGo') && !ph.includes('id="vaultFund"') && !ph.includes('USDC_VAULT')
    && ph.includes('<h3 style="margin:0">Fund this agent</h3>') && (ph.match(/id="topUpGo"/g) || []).length === 1 && ph.includes('<p class="note"><a href="/agent.html">Deposit into vault for 24/7</a></p></div>'));
  tRetired('lot 9: one agent = one key = one style: the menu shows each key with its style, the style line names the key and says how to get an opposing agent, import warns it is the same agent',
    ph.includes("shortAddr(j.address) + sty(j)") && !ph.includes('id="styleNote"') && !ph.includes('press + New agent (a new key), then give it the other style.')
    && ph.includes('each browser keeps its own style for it: for an opposing agent, use + New agent instead.') && ph.includes('key = Wm.newKeyHex(), l = keysAll();'));
  tRetired('lot 7: step 0 shows only in the new-agent flow (+ New agent or no vault) and goes once the vault is created', ph.includes("!(noVault || newFlow)") && ph.includes("$('#otherStock').onclick = async (e) => { e.preventDefault(); newFlow = true;") && ph.includes("HAVE.add(s); newFlow = false; fillVaultStocks(HAVE);"));
  tRetired('lot 7: step 0 lists every factory-admitted stock (AGENT_VAULT_STOCKS), not only the game markets, still without the stocks that have a vault', ph.includes("for (const a0 of AGENT_VAULT_STOCKS) { const a = String(a0).toLowerCase(); if (POOLS_ACTIONS_AERODROME.has(a) && !have.has(a))") && !ph.includes("if (AGENT_VAULT_STOCKS.includes(a) && POOLS_ACTIONS_AERODROME.has(a) && !have.has(a))")); }

/* 2026-11-25 lot 10 (Phil: two browsers, both "show" 0x2bb5…): keys are random and per browser; the page must say which agent is THIS browser's */
t('lot 10: a new agent key is random (secp256k1 randomSecretKey), kept per browser and per wallet; no key comes from the chain, the server or a signature',
  lire('fly-wallet.js').includes('export function newKeyHex() { return hexOf(secp256k1.utils.randomSecretKey()); }') && ph.includes("const LISTID = () => 'prediction-agents-v1:' + owner") && !/personal_sign|signTypedData/.test(ph));
t('lot 10: the leaderboard and Your bets name each agent and say if its key is in THIS browser or is your agent from another browser',
  ph.includes("try { here = new Set((owner ? keysAll() : []).map((j) => String(j.address).toLowerCase()));") && ph.includes("' · your agent in this browser'") && ph.includes("' · your agent, key in another browser'") && ph.includes("'Agent ' + shortAddr(x.agent) + ' · '"));
t('lot 10: the agent box says how many agents this browser holds for the connected wallet (a second browser holds its own)',
  ph.includes("$('#keyCount').textContent = owner ? (l.length ? l.length + (l.length === 1 ? ' agent' : ' agents') + ' in this browser for ' + shortAddr(owner) + '. Another browser keeps its own keys.' : '') : '';"));

/* 2026-11-25 lot 11 (Phil: "must I make an SPCX vault for a 2nd agent?"): no. setAgent stores the vault per KEY (agents[key].vault), nothing
 *   maps a vault to one key; simulated on Base: setAgent(new key, the SAME AAPL vault) from its owner passes. */
{ const fsrc = readFileSync('D:/tmp/forge-prediction-v1/src/PredictionMarketV1.sol', 'utf8'), sa = fsrc.slice(fsrc.indexOf('function setAgent('), fsrc.indexOf('function setAgentStopped('));
  t('lot 11: the contract binds a vault per key (agents[agent], offeredAgent[agent][owner]); no vault -> one key mapping, so one vault admits many keys',
    sa.includes('Agent storage a = agents[agent];') && sa.includes('offeredAgent[agent][msg.sender] = Agent(msg.sender, vault, perBet, perDay, false);') && !/mapping\(address => address\)/.test(fsrc));
  tRetired('lot 11: + New agent reuses an existing vault of this wallet (read from chain, any browser): no step 0, the picker lands on a stock that has one',
    ph.includes("$('#addKey').onclick = async () => { await addKeyFlow(); const o = !vault && [...$('#stock').options].find((x) => HAVE.has(String(x.value).toLowerCase())); if (o) { $('#stock').value = o.value; await pickVault(); await showAgent(); } };") && !ph.includes('newFlow = true; await addKeyFlow()'));
  tRetired('lot 11: step 0 only with no vault at all, or on the explicit "Use another stock (create a vault)" link',
    ph.includes('<a href="#" id="otherStock">Use another stock (create a vault)</a>') && ph.includes("!(noVault || newFlow)") && ph.includes("$('#otherStock').hidden = mine || noVault || !$('#vaultStock').options.length;")); }

/* 2026-11-25 lot 12 (audit P0-1, P0-2, P0-4) */
tRetired('lot 12 P0-1 (2026-11-27: auto-bet and the setup UI are retired): the legacy steps still show only the current one in the hidden block; the stats appear once the key is admitted; the key panel is titled "This key"; no "Your agent" heading is left',
  ph.includes("sec.hidden = mine || noVault || S4.steps[st].state !== 'current';") && ph.includes("$('#agentStats').hidden = !mine;") && !ph.includes('$(\'#autoCard\')') && (ph.match(/>Your agent</g) || []).length === 0 && ph.includes('<h3 style="margin-top:0">This key</h3>'));
tRetired('lot 12 P0-2: ONE Fund panel: step 2, the Fund button and the NEEDS USDC badge all open it; no second funding form, no duplicate link line',
  ph.includes("$('#fund').onclick = () => openTopUp(true);") && !ph.includes('id="fundUsdc"') && !ph.includes('id="vaultDeposit"') && !ph.includes('vaultDepositGo') && ph.includes("$('#topUp').textContent = topUpOpen ? 'Close' : 'Fund';") && ph.includes("$('#topUp').disabled = !usable;") && !ph.includes("s.title = 'Fund';"));
t('lot 12 P0-4 (2026-11-27: auto-bet is gone, so is its "Runs only while this tab is open" badge; the 24/7 agent says it plays with the tab closed)', !ph.includes('id="tabOnly"') && ph.includes('even when this tab is closed'));

/* 2026-11-25 lot 13 (audit P1-5..P1-9, P2-10) */
tRetired('lot 13 P1-5: steps 3 and 4 read as ONE "Activate my agent" step, its two signatures labelled 1/2 (your wallet) and 2/2 (the key), same buttons and calls',
  (ph.match(/<h3>3\. Activate my agent<\/h3>/g) || []).length === 2 && ph.includes('<p class="sig">Signature 1/2 · your wallet admits this key, with its caps</p>') && ph.includes('<p class="sig">Signature 2/2 · the agent key accepts, signed here with its own gas</p>')
  && ph.includes('<button id="offer" class="prim">1/2 Admit this key (you sign)</button>') && ph.includes('<button id="accept" class="prim">2/2 The key accepts (signed here)</button>') && !ph.includes('Admit with caps') && ph.includes("$('#offer').disabled = S4.current !== 2 || noVault") && ph.includes("$('#accept').disabled = S4.current !== 3 || noVault"));
t('lot 13 P1-6 (2026-11-27): the auto-bet line and its "How auto-bet works" fold are gone with auto-bet',
  !ph.includes('id="autoLine"') && !ph.includes('How auto-bet works') && !ph.includes('one bet a minute at most'));
t('lot 13 P1-7: empty states say something short (no "Keynone yet", a leaderboard line, the settled card hidden when it has nothing)',
  ph.includes('<span class="note" style="margin:0">Agent key:</span>') && ph.includes("'not created yet'") && !ph.includes('none yet') && ph.includes("'No agent has bet yet. The first bet shows here.'") && ph.includes("$('#historyCard').hidden = !played.length && !quiet;") && ph.includes('<div class="card" id="historyCard">') && ph.includes('Reading the markets…'));
tRetired('lot 13 P1-9: step 0 says what the vault is for in prediction (proof, no money), the 24/7 use is a link',
  ph.includes('<p class="note">Your vault proves the agent is yours. No money goes in for prediction. Pick a stock and create it: you pay only the gas. It can also trade that stock 24/7, later, on the <a href="/agent.html">Autonomous page</a>.</p>'));
t('lot 13 P2-10: small buttons are full tap targets', ph.includes('button.mini{min-height:var(--tap);'));

/* 2026-11-25 lot 14 (Phil t1006u: "market #109 · reading…", mostly NO, mostly Refunded) */
{ const A = '0x' + 'a'.repeat(40), B = '0x' + 'b'.repeat(40), C = '0x' + 'c'.repeat(40);
  const rows = Array.from({ length: 150 }, (_, i) => ({ id: 150 - i, result: 'Refunded', reason: 'ONE_SIDED' }));
  const bets = [{ id: '3', agent: A, side: 1 }, { id: '149', agent: B, side: 0 }];
  const w = typeof G.historyWindow === 'function' ? G.historyWindow(rows, bets, 100) : [];
  t('lot 14 (c): the history keeps the newest 100 AND every older market someone bet on (no more "reading…" for #109/#111)',
    w.length === 101 && w.some((h) => h.id === 3) && !w.some((h) => h.id === 4) && w[0].id === 150);
  const open = [{ id: 10 }], hist = [{ id: 1, result: 'YES won' }, { id: 2, result: 'NO won' }, { id: 3, result: 'Refunded', reason: 'ONE_SIDED' }];
  const bb = [{ id: '1', agent: A, side: 0 }, { id: '2', agent: A, side: 0 }, { id: '3', agent: A, side: 1 }, { id: '10', agent: A, side: 1 }, { id: '99', agent: A, side: 1 }, { id: '1', agent: B, side: 1 }];
  const rec = typeof G.agentRecord === 'function' ? G.agentRecord(bb, open, hist) : new Map();
  const ra = rec.get && rec.get(A), rb = rec.get && rec.get(B);
  t('lot 14: each agent\'s record from the reads: won / lost / refunded / open / not read',
    !!ra && ra.bets === 5 && ra.won === 1 && ra.lost === 1 && ra.refunded === 1 && ra.open === 1 && ra.unread === 1 && !!rb && rb.lost === 1 && rb.won === 0);
  const fo = typeof G.faceOffs === 'function' ? G.faceOffs([{ id: '7', agent: A, side: 0 }, { id: '7', agent: B, side: 1 }, { id: '8', agent: A, side: 0 }, { id: '8', agent: A, side: 1 }, { id: '9', agent: A, side: 0 }, { id: '9', agent: C, side: 1 }], [A, B]) : [];
  t('lot 14: head-to-head = markets where two of MY agents took opposite sides (one key on both sides is not a match; a stranger is not mine)',
    fo.length === 1 && fo[0].id === '7' && fo[0].yes.join() === A && fo[0].no.join() === B);
  const lb2 = G.leaderboard([{ id: 5, agent: A, owner: B, side: 0, amount: 100000n }], [{ id: 5, state: 3, pot: [100000n, 0n], fee: 0n }]);
  t('lot 14: the leaderboard counts refunded bets per agent', lb2[0].refunded === 1 && lb2[0].open === 0); }
t('lot 14 page: "Your agent\'s bets" says each agent\'s record, the head-to-head of my agents, a refund says why, an unread one says so; the board shows refunds',
  ph.includes('agentRecord(') && ph.includes('faceOffs(') && ph.includes('betOutcomeText(x.side, h.result, h.reason)') && lire('prediction.js').includes("'Refunded: nobody took the other side'") && ph.includes("'result not read yet'") && !ph.includes(": 'reading…';") && ph.includes("' refunded'") && /historyWindow\(historyRows\(markets, st\.refunds, syms\), st\.bets, 100\)/.test(lire('prediction.js')));

/* 2026-11-25 lot 15 (display only): "Matched" notice + one key / one place warnings */
{ const A = '0x' + 'a'.repeat(40), B = '0x' + 'b'.repeat(40);
  const open = [{ id: 7, sym: 'AAPL', kind: 'Hourly', raw: { potYes: '100000', potNo: '300000' } }, { id: 8, sym: 'TSLA', kind: 'Daily', raw: { potYes: '100000', potNo: '100000' } }, { id: 9, sym: 'META', kind: 'Daily', raw: { potYes: '100000', potNo: '0' } }];
  const bets = [{ id: '7', agent: A, side: 0, amount: '0.10' }, { id: '8', agent: A, side: 0, amount: '0.10' }, { id: '8', agent: A, side: 1, amount: '0.10' }, { id: '9', agent: B, side: 0, amount: '0.10' }, { id: '3', agent: A, side: 1, amount: '0.10' }];
  const mb = typeof G.matchedBets === 'function' ? G.matchedBets(bets, open) : [];
  t('lot 15: a bet is "matched" when someone ELSE staked the other side of an open market (its own other-side stake does not count)',
    mb.length === 1 && mb[0].id === '7' && mb[0].agent === A && mb[0].against === 300000n && mb[0].sym === 'AAPL');
  const bs = typeof G.bothSides === 'function' ? G.bothSides(bets) : [];
  t('lot 15: one key holding YES and NO on the same market is found', bs.length === 1 && bs[0].agent === A && bs[0].ids.join() === '8');
  const fb = typeof G.foreignBets === 'function' ? G.foreignBets([{ id: '1', agent: A, tx: '0x01' }, { id: '2', agent: A, tx: '0x02' }, { id: '3', agent: B, tx: '0x03' }], A, ['0x01']) : [];
  t('lot 15: a bet of this key whose tx this browser never sent is "from another place"', fb.length === 1 && fb[0].tx === '0x02'); }
t('lot 15 page: matched line + new-match title/banner (seen once visible), the bets line says matched; both-sides and other-place warnings; this browser records its own bet txs; display only',
  ph.includes('<p id="matchNote" class="matchNote" hidden></p>') && ph.includes('<p id="keyWarn" class="redbox" hidden></p>') && ph.includes('matchedBets(') && ph.includes('bothSides(') && ph.includes('foreignBets(')
  && ph.includes("'prediction-matched-seen-v1:'") && ph.includes("'prediction-known-tx-v1:'") && ph.includes('knownAdd(k0, h);') && ph.includes("document.addEventListener('visibilitychange'") && ph.includes("' · matched: '")
  && ph.includes('One key = one place:'));

/* 2026-11-25 lot 16 (Phil GO 19:52 "fait le best choix"): matching-first auto-bet, fewer hourly markets, skip likely-stale hourly */
{ const row = (id, y, n, at) => ({ id, closesAt: at, raw: { potYes: String(y), potNo: String(n) } });
  const cands = [{ row: row(1, 0, 0, 100), side: 0 }, { row: row(2, 100000, 0, 200), side: 0 }, { row: row(3, 0, 100000, 300), side: 0 }, { row: row(4, 100000, 0, 400), side: 1 }, { row: row(5, 0, 0, 500), side: 1 }];
  const mf = typeof G.matchFirst === 'function' ? G.matchFirst(cands).map((c) => c.row.id).join() : '';
  t('lot 16 (1): auto-bet takes first the markets where someone staked the OTHER side (soonest first), then the rest soonest first', mf === '3,4,1,2,5', mf);
  const ls = typeof G.likelyStale === 'function' ? G.likelyStale : () => null;
  t('lot 16 (3): an hourly Pool + Chainlink market is skipped when its Chainlink price was too old at any check of the last hour; pool-only, daily, unread = not skipped',
    ls({ kindIdx: 0, modeIdx: 1, checks: [true, false, true] }) === true && ls({ kindIdx: 0, modeIdx: 1, checks: [true, true, true] }) === false && ls({ kindIdx: 0, modeIdx: 0, checks: [false] }) === false
    && ls({ kindIdx: 1, modeIdx: 1, checks: [false] }) === false && ls({ kindIdx: 0, modeIdx: 1, checks: [null, true] }) === false);
  t('lot 16 (3): chainlinkAt(uint256,uint256) is the contract\'s own view, read only', G.SEL.chainlinkAt === selecteur('chainlinkAt(uint256,uint256)').toLowerCase() && G.read.chainlinkAt(2, 16) === G.SEL.chainlinkAt + (2).toString(16).padStart(64, '0') + (16).toString(16).padStart(64, '0'));
  const U2 = (x) => Math.floor(Date.parse(x) / 1000), act = D.assets.map((a, i) => ({ id: i, feed: a.feed, capOff: BigInt(a.capOff), capSession: BigInt(a.capSession), capLong: BigInt(a.capLong) }));
  const ids = [0, 2, 4]; /* lot 17: the list is computed (choisirHoraires); planOuvertures still takes asset ids */
  const pv = K.planOuvertures({ nowS: U2('2026-11-24T09:29:14Z'), actifs: act, horaires: ids }), pAll = K.planOuvertures({ nowS: U2('2026-11-24T09:29:14Z'), actifs: act });
  t('lot 16 (2): hourly markets only for the 3 most-played stocks (GOOGL, AMZN, SNDK, read from the bets on 2026-11-25); daily and weekly for all; no list = all (as before)',
    K.VEDETTES_HORAIRES === undefined && pv.filter((o) => o.kind === 0).map((o) => o.assetId).sort().join() === ids.slice().sort().join()
    && pv.filter((o) => o.kind === 1).length === D.assets.length && pv.filter((o) => o.kind === 2).length === D.assets.length && pAll.filter((o) => o.kind === 0).length === D.assets.length); }
t('lot 16 page + server: the auto-bet ranks with matchFirst and skips likelyStale (Chainlink read now, -30 min, -60 min, cached 5 min); the server keeper gets the featured hourly list',
  ph.includes('matchFirst(') && ph.includes('likelyStale(') && ph.includes('read.chainlinkAt(') && ph.includes("'Chainlink price was late in the last hour: hourly skipped'")
  && lire('prediction-keeper.js').includes('const plan = planOuvertures({ nowS: ts, actifs, ferie, existants, horaires: hor, v3 })'));

/* 2026-11-25 lot 17 (Phil t1008u: "why only GOOGL, AMZN, SNDK?"): the hourly stocks come from the last 24 h on chain, not a fixed list */
{ const act = D.assets.map((a, i) => ({ id: i, feed: a.feed, capOff: BigInt(a.capOff), capSession: BigInt(a.capSession), capLong: BigInt(a.capLong) }));
  const mk = [{ id: 1, asset: 5 }, { id: 2, asset: 6 }, { id: 3, asset: 7 }, { id: 4, asset: 8 }, { id: 5, asset: 3 }];
  const b = (id, agent, block) => ({ id, agent: '0x' + agent.repeat(40), block: '0x' + block.toString(16) });
  const head = 100000, old = head - 43201;
  const bets = [b(1, 'a', head - 10), b(1, 'b', head - 10), b(1, 'c', head - 9), b(2, 'a', head - 5), b(2, 'a', head - 5), b(2, 'a', head - 4), b(3, 'a', head - 3), b(3, 'b', head - 3), b(4, 'a', head - 2), b(5, 'a', old), b(5, 'b', old), b(5, 'c', old), b(5, 'd', old)];
  const ch = typeof K.choisirHoraires === 'function' ? K.choisirHoraires : () => null;
  t('lot 17 (lot 27: top 2): hourly stocks = top 2 of the last 24 h (a window in blocks) by distinct agents, then bets, then asset id when nothing is matched; an older burst does not count; 24 h is MEASURED in blocks on chain (Base blocks are 0.2 s)',
    JSON.stringify(ch({ bets, markets: mk, head, actifs: act, fenetre: 43200 })) === '[5,7]' && K.FENETRE_BLOCS === 432000 && lire('prediction-keeper.js').includes('const fen = await blocsParJour(ts, Number(d.head))'), JSON.stringify(ch({ bets, markets: mk, head, actifs: act, fenetre: 43200 })));
  t('lot 17: always at least 2 hourly stocks so a new player has one (quiet day: filled from the lowest asset ids); n and min are small',
    JSON.stringify(ch({ bets: [], markets: mk, head, actifs: act })) === '[0,1]' && JSON.stringify(ch({ bets: [b(4, 'a', head - 1)], markets: mk, head, actifs: act })) === '[8,0]' && K.HORAIRES_N === 2 && K.HORAIRES_MIN === 2);
  /* lot 27 (Phil t1030u): the most MATCHED stocks first */
  const mkm = [{ id: 1, asset: 5, state: 1, pot: [100000n, 0n] }, { id: 2, asset: 6, state: 1, pot: [100000n, 100000n] }, { id: 3, asset: 7, state: 2, pot: [100000n, 100000n] }, { id: 4, asset: 8, state: 3, pot: [100000n, 0n] }, { id: 5, asset: 3, state: 1, pot: [0n, 0n] }];
  const bm = [b(1, 'a', head - 5), b(1, 'b', head - 5), b(1, 'c', head - 5), b(2, 'a', head - 4), b(3, 'a', head - 3), b(3, 'b', head - 3), b(4, 'a', head - 2), b(4, 'b', head - 2)];
  t('lot 27: hourly stocks rank MATCHED bets first (both sides staked, or settled): asset 7 (2 matched), then 6 (1), although asset 5 has the most agents (3) and asset 8 (refunded) has 2 -> [7,6]; an unmatched crowd does not win',
    JSON.stringify(ch({ bets: bm, markets: mkm, head, actifs: act })) === '[7,6]', JSON.stringify(ch({ bets: bm, markets: mkm, head, actifs: act })));
  const kp = lire('prediction-keeper.js'), sw = lire('serveur-web.js');
  t('lot 17 keeper/server: horaires may be a reader; unreadable = every stock (as before lot 16), reader not complete = the last good list (none yet: no hourly this round), the choice shown in /sante',
    kp.includes("if (d === 'attendre') hor = caches.horaires || [];") && kp.includes('hor = choisirHoraires({ ...d, actifs, ...(fen ? { fenetre: fen } : {}) }); caches.horaires = hor; }') && kp.includes('else hor = null;')
    && kp.includes('st.ouvreur.horaires = hor === null ?') && sw.includes("if (!r || !r.ok || !r.complete) return 'attendre';") && sw.includes('bets: lecteurPrediction.paris()') && lire('prediction.js').includes('paris: () => st.bets.slice(),') && !sw.includes('K_VEDETTES'));
  t('lot 17 page: one line says why hourly markets exist only for some stocks', ph.includes('<p class="note" id="hourlyWhy"') && ph.includes("'Hourly markets open for the most played stocks of the last 24h'")); }

/* lot 29 (Phil t1033u, Thanksgiving): the chain only knows holidays its owner flagged; the list below is ADVISORY (says, never opens or skips) */
{
  const T = (iso, h = 15) => Date.parse(iso + 'T00:00:00Z') / 1000 + h * 3600;
  t('lot 29: ferieDuJour says Thanksgiving on Nov 26 (NY local day), nothing on Nov 27, nothing at 03:00 UTC Nov 26 (still the 25th in New York)', K.ferieDuJour(T('2026-11-26')) === 'Thanksgiving' && K.ferieDuJour(T('2026-11-27')) === null && K.ferieDuJour(T('2026-11-26', 3)) === null);
  const pr = K.feriesProches(T('2026-11-26'));
  t('lot 29: feriesProches(45 days from Nov 26) = Thanksgiving, Christmas Day, New Year Day (36 days), not Martin Luther King Day', pr.length === 3 && pr[0].iso === '2026-11-26' && pr[1].iso === '2026-12-25' && pr[1].day === 20812 && pr[2].iso === '2027-01-01', JSON.stringify(pr.map((x) => x.iso)));
  const none = () => false, tx = K.texteFeries(T('2026-11-26'), pr, none);
  t('lot 29: nothing flagged -> today is said as a holiday the game does not know, Christmas names the owner call and its last day (2026-12-14)', /^today \(Thanksgiving\) is a US market holiday the game does not know/.test(tx) && tx.includes('2026-12-25 (Christmas Day) is not flagged on the game: its owner (on v2 also its operator) must call setHoliday(20812, true) before 2026-12-14'), tx);
  t('lot 29: flagged or not read -> nothing is said', K.texteFeries(T('2026-11-26'), pr, () => true) === null && K.texteFeries(T('2026-11-26'), pr, () => null) === null);
  const tard = K.texteFeries(T('2026-12-20'), K.feriesProches(T('2026-12-20')), none);
  t('lot 29: inside the 11-day notice the call is no longer offered, the line says so', /^2026-12-25 \(Christmas Day\) is not flagged and the 11-day notice has passed/.test(tard) && !/setHoliday/.test(tard.split(' | ')[0]) && /2027-01-01 \(New Year Day\) is not flagged on the game: its owner \(on v2 also its operator\) must call setHoliday\(20819, true\) before 2026-12-21/.test(tard), tard);
  t('lot 29: the list is ascending, every date is a weekday, no apostrophe (it sits in a text a page and /sante print)', K.FERIES_NYSE.every(([iso, nom], i, a) => { const w = new Date(iso + 'T00:00:00Z').getUTCDay(); return w >= 1 && w <= 5 && !nom.includes("'") && (i === 0 || a[i - 1][0] < iso); }));
  const kp = lire('prediction-keeper.js'), blocCours = kp.slice(kp.indexOf('advisory only (see FERIES_NYSE)'), kp.indexOf('let hor = Array.isArray(horaires)'));
  t('lot 29: the keeper only READS holiday(day) for it (no send, no plan change), a failed read is swallowed', /read\.holiday\(f\.day\)/.test(blocCours) && !/envoyer|envoi\(|planOuvertures|sendRaw/.test(blocCours) && /catch \(_\) \{ st\.ouvreur\.feries = null; \}/.test(blocCours));
  t('lot 29: the markets route adds usHoliday from the table; the page says it in words and sends nothing', /usHoliday: ferieDuJour\(/.test(srv) && /import \{ creerKeeperPrediction, ferieDuJour, feriePourMarche, prochainLong, fromLocal \}/.test(srv) && ph.includes('if (r.usHoliday) st.append(el(') && ph.includes('Today is a US market holiday'));
}

/* lot 30 (Phil t1034u): the game owner key is lost, nobody can flag a holiday: the server never opens / bets a market the game cannot price */
{
  const U = (iso, h) => Date.parse(iso + 'T00:00:00Z') / 1000 + h * 3600, F = K.feriePourMarche;
  t('lot 30: Daily / Weekly ending ON a closure -> its name (Thanksgiving, Christmas, New Year); the next ordinary day -> null', F(1, U('2026-11-26', 21)) === 'Thanksgiving' && F(2, U('2026-12-25', 21)) === 'Christmas Day' && F(1, U('2027-01-01', 21)) === 'New Year Day' && F(1, U('2026-11-27', 21)) === null && F(2, U('2026-12-24', 21)) === null);
  t('lot 30: Hourly: a window touching the closure day session (09:30-16:00 New York) -> name; off-session windows (13:00-14:00 UTC, 21:00-22:00 UTC) -> null', F(0, U('2026-11-26', 20)) === 'Thanksgiving' && F(0, U('2026-11-26', 15)) === 'Thanksgiving' && F(0, U('2026-11-26', 14)) === null && F(0, U('2026-11-26', 22)) === null && F(0, U('2026-11-27', 16)) === null);
  t('lot 30: a weekend day is never a closure, bad input is null', F(0, U('2026-11-28', 16)) === null && F(1, 0) === null && F(1, 'x') === null && K.marcheSurFerie(1, U('2026-11-26', 21)) === true);
  const kp = lire('prediction-keeper.js'), bk = lire('betvault-keeper.js'), ph2 = lire('prediction.html'), sv = lire('serveur-web.js');
  t('lot 30: the opener drops those markets from its plan (a filter before any send)', /planOuvertures\(\{ nowS: ts, actifs, ferie, existants, horaires: hor, v3 \}\)\.filter\(\(p\) => !marcheSurFerie\(p\.kind, p\.obsEnd\)\)/.test(kp));
  t('lot 30: the 24/7 keeper skips them before reading any vault (a skip only: no new send)', /if \(marcheSurFerie\(m0\.kind, m0\.obsEnd\)\) \{ noter\('US market holiday'\); continue; \}/.test(bk));
  t('lot 30: the markets route marks them (betting off, holiday name) and the page turns betting off and says why', /feriePourMarche\(m\.kindIdx, m\.obsEnd\)/.test(sv) && /betting: false, holiday: h/.test(sv) && ph2.includes('r.holiday ? { ...tl0, betting: false') && ph2.includes('this market is refunded to everyone'));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
