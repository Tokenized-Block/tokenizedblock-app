/* banc-keeper-hold-fork-20261123.mjs — 24/7 Buy and hold on a Base FORK (anvil --fork-url https://mainnet.base.org --port 9571).
 *   v2 (Claude's review 2026-11-23): NO time jump without swaps. Fork time only moves in 30-minute steps, and every step has real swaps
 *   on the pool (the price is moved in those steps, never in one jump), then one round of the decider. Defaults 8 % / 9 %, stop 11 %,
 *   300 s between a buy and a sell, a sell refused by PerTradeCap retried with a smaller part.
 *   A throwaway owner (a test key made here, funded ON THE FORK: ETH by anvil_setBalance, USDC from an impersonated holder) creates a
 *   vault through the LIVE factory (agent-vault-deploiement.js), deposits, starts; signs its sell rules; the server's store accepts them
 *   (agent-vault-strategie.js, reading OWNER() and state() on the fork); then the decider's own tour() (keeper-agentvault.js) runs.
 *   The keeper KEY is a test key: ON THE FORK ONLY, its calls are sent as the factory's real KEEPER() (anvil auto-impersonation), and
 *   two reads are rewritten for it (factory KEEPER() and the vault's state().keeper answer the test address). Said again in the output.
 *   Phase A: buy once in parts, then hold. Phase B (from a snapshot): the price walked UP to about +10 % over 7 h -> take-profit +9 %.
 *   Phase C (same snapshot): walked DOWN to about -9 % over 7 h -> sell-loss -8 %, then no re-buy. Phase D (same snapshot): the server's
 *   price 5 % under the pool -> PerTradeCap -> the part is retried smaller. Nothing touches mainnet. */
import * as V from './agent-vault.js';
import * as K from './keeper-agentvault.js';
import * as S from './agent-vault-strategie.js';
import * as D from './agent-vault-deploiement.js';
import { POOLS_ACTIONS_AERODROME } from './pools-actions-aerodrome.js';
import { calldataExactInputSingleCL, ROUTEUR_AERODROME_CL } from './calldata-aerodrome.js';
import { adresseDe, signerDigest } from './signeur-secp256k1.js';
import { digestEip191 } from './tblock-hold.js';
import { parseTx } from './fly-tx.js';

const URL_FORK = 'http://127.0.0.1:9571';
let id = 0;
async function fork(method, params = []) {
  const r = await fetch(URL_FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }).then((x) => x.json());
  if (r.error) { const e = new Error(r.error.message || JSON.stringify(r.error)); e.data = r.error.data; throw e; }
  return r.result;
}
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const w = (n) => BigInt.asUintN(256, BigInt(n)).toString(16).padStart(64, '0');
const STOCK = D.AGENT_VAULT_STOCKS[6]; /* the admitted pool whose liquidity is even both ways to +-10 % on this fork (measured: AAPLc's ends near +6 %, see the report) */
const P = POOLS_ACTIONS_AERODROME.get(STOCK), POOL = P.pool, TS = P.tickSpacing;
const USDC = V.USDC_VAULT, FACT = D.AGENT_VAULT_FACTORY, REAL_KEEPER = D.AGENT_VAULT_KEEPER;
const PM = '0x498581ff718922c3f8e6a244956af099b2652b2b'; /* Uniswap v4 PoolManager: holds USDC, impersonated on the fork only (as banc-agent-neuve-fork) */
const CLE_OWNER = '0x' + '5a'.repeat(32), OWNER = adresseDe(CLE_OWNER).toLowerCase();
const CLE_KEEPER = '0x' + '6b'.repeat(32), MOI = adresseDe(CLE_KEEPER).toLowerCase();
const WHALE = '0x' + '77'.repeat(20);
const send = async (from, to, data) => {
  const h = await fork('eth_sendTransaction', [{ from, to, data, value: '0x0', gas: '0x' + (8000000).toString(16) }]);
  let rc = null;
  for (let i = 0; i < 100 && !rc; i++) { rc = await fork('eth_getTransactionReceipt', [h]); if (!rc) await new Promise((o) => setTimeout(o, 100)); }
  if (!rc || rc.status !== '0x1') throw new Error('reverted: ' + to + ' ' + data.slice(0, 10));
  return rc;
};
const call = (to, data) => fork('eth_call', [{ to, data }, 'latest']);
const bal = async (tok, a) => BigInt(await call(tok, V.calldata.balanceOf(a)));
const etat = async (vault) => V.decodeState(await call(vault, V.SEL.state));
const tete = async () => fork('eth_getBlockByNumber', ['latest', false]);
const avancer = async (s) => { await fork('evm_increaseTime', [s]); await fork('evm_mine', []); };
const prixPool = async () => { const s0 = await call(POOL, V.POOL_SEL.slot0); return V.usdPerStockAtTick(Number(V.decodeInt(s0, 1))); };
const swap = async (from, tokenIn, tokenOut, amountIn) => {
  await send(from, tokenIn, V.calldata.approve(ROUTEUR_AERODROME_CL, amountIn));
  const b = await tete();
  const c = calldataExactInputSingleCL({ tokenIn, tokenOut, tickSpacing: TS, recipient: from, deadline: BigInt(b.timestamp) + 600n, amountIn, amountOutMinimum: 1n });
  if (!c.data) throw new Error('swap calldata refused: ' + c.pourquoi);
  return send(from, c.to, c.data);
};

const info = await fork('anvil_nodeInfo');
const bloc0 = Number(BigInt(await fork('eth_blockNumber')));
console.log('fork of Base at block ' + bloc0 + ' (' + (info && info.forkConfig && info.forkConfig.forkUrl) + ')');
t('(0) the node is a fork of Base (chain 8453)', BigInt(await fork('eth_chainId')) === 8453n);
await fork('anvil_autoImpersonateAccount', [true]);
for (const a of [OWNER, WHALE, PM, REAL_KEEPER, POOL]) await fork('anvil_setBalance', [a, '0x8ac7230489e80000']);
await send(PM, USDC, '0xa9059cbb' + w(OWNER).slice(24).padStart(64, '0') + w(100e6));
await send(PM, USDC, '0xa9059cbb' + w(WHALE).slice(24).padStart(64, '0') + w(200000e6));
t('(0) the test owner holds 100 USDC on the fork; the factory\'s KEEPER() is the one recorded', (await bal(USDC, OWNER)) === 100000000n && V.decodeAddress(await call(FACT, V.SEL.KEEPER)) === REAL_KEEPER);

/* the pool's own 6-hour price is read by the vault: on this fork's mainnet block it sat ~330 ticks off the 30-minute price (the stock had
   moved in the last hours: every buy was refused by TwapDivergence, and Start would anchor ~4.5 % away from the price paid). So, as an
   owner would, the vault is made once the market is calm: 7 h of 30-minute steps, each with a small real trade both ways. */
{ const t0 = await call(POOL, V.POOL_SEL.slot0);
  for (let i = 0; i < 14; i++) { await avancer(1770); await swap(WHALE, USDC, STOCK, 15000000n); const b = await bal(STOCK, WHALE); if (b > 0n) await swap(WHALE, STOCK, USDC, b < 4000000n ? b : 4000000n); await avancer(30); }
  console.log('      calm: 7 h of 30-minute steps with real swaps before the vault is made (spot tick ' + V.decodeInt(t0, 1) + ' -> ' + V.decodeInt(await call(POOL, V.POOL_SEL.slot0), 1) + ')'); }

/* ── the vault, through the LIVE factory, with the page's own calldata ── */
const caps = { perTradeUsdc: 10000000n, volume24hUsdc: 1000000000n, tradesPerDay: 100, stopLossBps: 1100, slippageBps: 100, cooldown: 1800, reverseDelay: V.HOLD_CADENCE.reverseDelay };
await send(OWNER, FACT, V.calldata.create(STOCK, TS, caps));
const VAULT = V.decodeAddress(await call(FACT, V.calldata.predict(OWNER, STOCK)));
await send(OWNER, USDC, V.calldata.approve(VAULT, 30000000n));
await send(OWNER, VAULT, V.calldata.deposit(30000000n));
await send(OWNER, VAULT, V.calldata.start());
let s = await etat(VAULT);
t('(1) vault created by the live factory, $30 deposited, Running, its keeper the factory\'s', s.status === 1 && s.usdcBalance === 30000000n && s.keeper === REAL_KEEPER && s.caps.stopLossBps === 1100, JSON.stringify({ st: s.status, u: String(s.usdcBalance), k: s.keeper }));

/* ── the owner's signed rules, accepted by the server's store reading the fork ── */
const store = S.creerStoreStrategie({ rpc: (m, p) => fork(m, p), estVault: (a) => a === VAULT, maintenant: () => horloge });
let horloge = Number(BigInt((await tete()).timestamp)) * 1000;
const msg = V.strategyMessage({ vault: VAULT, strategy: 'hold', sellLossPct: V.STRATEGY_DEFAULTS.sellLossPct, takeProfitPct: V.STRATEGY_DEFAULTS.takeProfitPct, at: horloge - 1000 });
const r = await store.soumettre({ message: msg, signature: signerDigest(CLE_OWNER, digestEip191(msg)), ip: 'fork' });
const faux = await store.soumettre({ message: V.strategyMessage({ vault: VAULT, strategy: 'hold', sellLossPct: 7, takeProfitPct: 9, at: horloge - 500 }), signature: signerDigest(CLE_KEEPER, digestEip191(V.strategyMessage({ vault: VAULT, strategy: 'hold', sellLossPct: 7, takeProfitPct: 9, at: horloge - 500 }))), ip: 'fork' });
t('(2) the store accepts the OWNER\'s rules (OWNER() read on the fork) and refuses a non-owner\'s', r.code === 200 && store.lire(VAULT).owner === OWNER && faux.code === 401, JSON.stringify(r.body) + ' ' + JSON.stringify(faux.body));

/* ── the decider, with its test key mapped to the real KEEPER() ON THE FORK ONLY ── */
const hashes = new Map(), vusRevert = new Set();
const rpc = async (m, p) => {
  if (m === 'eth_call' || m === 'eth_estimateGas') {
    const q = { ...p[0] };
    if (String(q.to).toLowerCase() === FACT && q.data === V.SEL.KEEPER && !q.from) return '0x' + w(MOI); /* rewritten read #1 */
    if (String(q.from || '').toLowerCase() === MOI) q.from = REAL_KEEPER;
    const out = await fork(m, [q, ...p.slice(1)]);
    if (m === 'eth_call' && String(q.to).toLowerCase() === VAULT && q.data === V.SEL.state) return out.slice(0, 2 + 64 * 8) + w(MOI) + out.slice(2 + 64 * 9); /* rewritten read #2 */
    return out;
  }
  if (m === 'eth_getBalance' && String(p[0]).toLowerCase() === MOI) return fork(m, [REAL_KEEPER, p[1]]);
  if (m === 'eth_sendRawTransaction') {
    const tx = parseTx(p[0]);
    if (process.env.BANC_DEBUG) console.log('      (send: deadline ' + BigInt('0x' + String(tx.data).replace(/^0x/, '').slice(8 + 64 * 3, 8 + 64 * 4)) + ', head ' + BigInt((await tete()).timestamp) + ', horloge ' + horloge / 1000 + ')');
    const h = await fork('eth_sendTransaction', [{ from: REAL_KEEPER, to: '0x' + String(tx.to).replace(/^0x/, ''), data: tx.data, value: '0x0', gas: '0x' + BigInt(tx.gas).toString(16) }]);
    const signe = '0x' + (await import('./keccak.js')).keccak256Hex(Uint8Array.from(p[0].slice(2).match(/../g).map((x) => parseInt(x, 16)))).replace(/^0x/, '');
    hashes.set(signe.toLowerCase(), h);
    /* a chain mines within seconds: wait for this one (anvil's automine can lag), mine once if it is still pending */
    let rc = null; for (let i = 0; i < 60 && !rc; i++) { rc = await fork('eth_getTransactionReceipt', [h]); if (!rc) await new Promise((o) => setTimeout(o, 100)); }
    if (!rc) { await fork('evm_mine', []); if (process.env.BANC_DEBUG) console.log('      (pending after 6 s: mined by hand)'); }
    if (process.env.BANC_DEBUG && rc) console.log('      (mined in block ts ' + BigInt((await fork('eth_getBlockByNumber', [rc.blockNumber, false])).timestamp) + ')');
    return signe;
  }
  if (m === 'eth_getTransactionReceipt') {
    const h = hashes.get(String(p[0]).toLowerCase()) || p[0], rc = await fork(m, [h]);
    if (rc && rc.status === '0x0' && !vusRevert.has(h)) { vusRevert.add(h); try { const tr = await fork('debug_traceTransaction', [h, { tracer: 'callTracer' }]); const g = V.erreurDuRevert({ data: tr.output, message: tr.error }); console.log('      (mined revert ' + h.slice(0, 10) + ': ' + ((g && g.nom) || tr.error || '?') + ' ' + String(tr.output || '').slice(0, 74) + ', gas used ' + BigInt(rc.gasUsed) + ')'); } catch (e) { console.log('      (mined revert, no trace: ' + e.message + ')'); } }
    return rc;
  }
  return fork(m, p);
};
let prixMarche = null; /* null = the pool's own spot price, read each round */
const marche = async () => ({ lignes: [{ adr: STOCK, sym: 'STOCK', prix: prixMarche !== null ? prixMarche : await prixPool(), liq: 133443, ch1: 0, ch24: 0, vol24: 50000, agent: false }], achetables: new Set([STOCK]) });
const journal = [];
const faire = (cfg = {}) => K.creerKeeperAgentVault({ cle: CLE_KEEPER, factory: FACT, index: K.creerIndexAgentVault({ factory: FACT, factoryBlock: bloc0 + 1, pas: 999 }), rpc, marche, chainId: 8453,
  maintenant: () => horloge, journal: (x) => journal.push(x), strategie: (a) => store.pourKeeper(a), bornes: { budgetParTour: 200, ...cfg } });

/* ── fork time moves ONLY in 30-minute steps, each with real swaps on the pool, then one decider round ── */
let usdcW = 0n;
const bruit = async () => { await swap(WHALE, USDC, STOCK, 15000000n); const b = await bal(STOCK, WHALE); if (b > 0n) await swap(WHALE, STOCK, USDC, b < 4000000n ? b : 4000000n); }; /* a small trade both ways */
const vers = async (cible) => { /* real swaps, growing, until the pool price is past `cible` (in this step) */
  let pas = 5000000n, n = 0, p = await prixPool();
  const haut = cible > p;
  while (n++ < 40 && (haut ? p < cible : p > cible)) {
    if (haut) await swap(WHALE, USDC, STOCK, pas);
    else { if ((await bal(STOCK, WHALE)) < pas) await send(POOL, STOCK, '0xa9059cbb' + w(WHALE).slice(24).padStart(64, '0') + w((await bal(STOCK, POOL)) / 4n)); await swap(WHALE, STOCK, USDC, pas); }
    pas = pas * 13n / 10n; p = await prixPool();
  }
  if (!haut && pas === 5000000n) {} return p;
};
const journalDe = (j0) => journal.slice(j0).filter((x) => /refused|mined|asked again|halted/.test(x));
const pas30 = async (k, cible = null) => { /* one 30-minute step: wait, real swaps (to the target, or a small two-way trade), then one round */
  await avancer(1800 - 30);
  if (cible === null) await bruit(); else await vers(cible);
  await avancer(30);
  horloge = Number(BigInt((await tete()).timestamp)) * 1000;
  const r = await k.tour();
  return { p: await prixPool(), r: r.pourquoi || r.methode || (r.fait ? 'sent' : '') };
};
const traded = async (de) => (await fork('eth_getLogs', [{ address: VAULT, topics: [V.TOPIC.Traded], fromBlock: '0x' + de.toString(16), toBlock: 'latest' }])).map((l) => V.decodeLog(l));
const $ = (x) => '$' + x.toFixed(2);
const usd = (n) => Number(n) / 1e6, qte = (n) => Number(n) / 1e8;

/* Phase A: buy once in parts (3 x $10, one per 30 min), then hold 2 h */
const k = faire();
const pA = [];
for (let i = 0; i < 14 && (await traded(bloc0 + 1)).length < 3; i++) pA.push(await pas30(k));
for (let i = 0; i < 4; i++) pA.push(await pas30(k));
s = await etat(VAULT);
const achats = await traded(bloc0 + 1);
const rejoue = (kk, ev) => V.verifyTrade(ev, kk.decision(ev.decisionHash)).verdict;
for (const e of achats) console.log('      A buy: ' + $(usd(e.amountIn)) + ' -> ' + qte(e.amountOut).toFixed(6) + ' at ' + $(usd(e.amountIn) / qte(e.amountOut)) + ' (block ' + e.blockNumber + ')');
t('(A) BUY once in parts: 3 buys of at most $10, USDC left under $1, then held 2 h with no sell', achats.length === 3 && achats.every((e) => e.buy && e.amountIn <= 10000000n) && s.usdcBalance < 1000000n && s.stockBalance > 0n,
  JSON.stringify({ n: achats.length, u: String(s.usdcBalance), why: pA.map((x) => x.r).join(' / ').slice(0, 300) }));
t('(A) each buy replays MATCH from the decider\'s record (hold, version 2)', achats.length > 0 && achats.every((e) => rejoue(k, e) === 'MATCH' && k.decision(e.decisionHash).input.v === 2), achats.map((e) => rejoue(k, e)).join(','));
const cout = achats.reduce((a, e) => a + usd(e.amountIn), 0), tenu = s.stockBalance, prixAchat = cout / qte(tenu);
console.log('      paid ' + $(cout) + ' for ' + qte(tenu).toFixed(6) + ': ' + $(prixAchat) + ' each; pool now ' + $(await prixPool()) + '; vault reference (anchor) tick ' + s.anchorTick);
const snap = await fork('evm_snapshot');

/* the price walked over 7 h (14 steps of 30 min) to `fin` x the price paid, then HELD there (real swaps each step) up to 8 h more while the
   exit runs: during a steady walk the 30-minute price runs ahead of the 6-hour one and the vault refuses (TwapDivergence); held, they meet */
const marcher = async (nom, fin) => {
  const kx = faire(), b0 = Number(BigInt(await fork('eth_blockNumber'))), j0 = journal.length, p0 = await prixPool(), pas = [];
  for (let i = 1; i <= 14; i++) { const x = await pas30(kx, p0 + (prixAchat * fin - p0) * i / 14); pas.push(x); if ((await etat(VAULT)).stockBalance < V.LIMITS.STOCK_DUST) break; }
  for (let i = 0; i < 16 && (await etat(VAULT)).stockBalance >= V.LIMITS.STOCK_DUST; i++) pas.push(await pas30(kx, prixAchat * fin));
  const ev = await traded(b0), ventes = ev.filter((e) => !e.buy), rachats = ev.filter((e) => e.buy), sx = await etat(VAULT);
  console.log('      ' + nom + ': prices each 30 min: ' + pas.map((x) => ((x.p / prixAchat - 1) * 100).toFixed(1) + '%').join(' '));
  for (const e of ventes) console.log('      ' + nom + ' sell: ' + qte(e.amountIn).toFixed(6) + ' -> ' + $(usd(e.amountOut)) + ' at ' + $(usd(e.amountOut) / qte(e.amountIn)) + ' (' + ((usd(e.amountOut) / qte(e.amountIn) / prixAchat - 1) * 100).toFixed(2) + ' % vs the buy price), shrink ' + (kx.decision(e.decisionHash) ? kx.decision(e.decisionHash).input.shrink : '?'));
  const refus = journalDe(j0).filter((x) => /refused by/.test(x));
  if (refus.length) console.log('      ' + nom + ' refusals: ' + [...new Set(refus.map((x) => x.replace(/^.*refused by (\w+).*$/, '$1')))].join(', ') + ' (' + refus.length + ')');
  console.log('      ' + nom + ' end: stock ' + qte(sx.stockBalance).toFixed(6) + ', USDC ' + $(usd(sx.usdcBalance)) + ', status ' + sx.status + ' (anchor ' + sx.anchorTick + ', twap ' + sx.twapTick + ')');
  return { kx, ventes, rachats, sx, pas };
};

/* Phase B: take-profit +9 % */
const B = await marcher('B', 1.093); /* +9.3 %: past the 9 % take-profit, under the vault's ~10 % anchor guard */
t('(B) TAKE-PROFIT +9 %: the whole position SOLD through trade() in parts of at most $10, back to USDC', B.ventes.length >= 1 && B.sx.stockBalance < V.LIMITS.STOCK_DUST && B.sx.usdcBalance > 0n, JSON.stringify({ n: B.ventes.length, stock: String(B.sx.stockBalance) }));
t('(B) the first sale came at +9 % or more on the price paid, never before', B.ventes.length > 0 && usd(B.ventes[0].amountOut) / qte(B.ventes[0].amountIn) >= prixAchat * 1.09 * 0.98, B.ventes.length ? (usd(B.ventes[0].amountOut) / qte(B.ventes[0].amountIn)).toFixed(2) : '');
t('(B) each sale replays MATCH (hold, version 2); no re-buy', B.ventes.length > 0 && B.ventes.every((e) => rejoue(B.kx, e) === 'MATCH') && B.rachats.length === 0, B.ventes.map((e) => rejoue(B.kx, e)).join(','));
await fork('evm_revert', [snap]);

/* Phase C: sell-loss -8 % */
const snapC = await fork('evm_snapshot');
const C = await marcher('C', 0.915); /* -8.5 %: past the 8 % sell-loss, short of the 11 % stop */
t('(C) SELL-LOSS -8 %: the whole position SOLD through trade() in parts of at most $10, back to USDC', C.ventes.length >= 1 && C.sx.stockBalance < V.LIMITS.STOCK_DUST && C.sx.usdcBalance > 0n, JSON.stringify({ n: C.ventes.length, stock: String(C.sx.stockBalance) }));
t('(C) the first sale came at -8 % or lower on the price paid (pool price), never before', C.ventes.length > 0 && C.pas.findIndex((x) => x.p <= prixAchat * 0.92) >= 0 && usd(C.ventes[0].amountOut) / qte(C.ventes[0].amountIn) <= prixAchat * 0.93, C.ventes.length ? (usd(C.ventes[0].amountOut) / qte(C.ventes[0].amountIn)).toFixed(2) : '');
t('(C) each sale replays MATCH; the vault still Running (the sale ended before its 11 % stop)', C.ventes.length > 0 && C.ventes.every((e) => rejoue(C.kx, e) === 'MATCH') && C.sx.status === 1, C.ventes.map((e) => rejoue(C.kx, e)).join(',') + ' status ' + C.sx.status);
{ const b1 = Number(BigInt(await fork('eth_blockNumber'))); const r = []; for (let i = 0; i < 4; i++) r.push(await pas30(C.kx));
  const re = (await traded(b1)).filter((e) => e.buy);
  t('(C) after the sale: NO re-buy over 2 more hours with ' + $(usd((await etat(VAULT)).usdcBalance)) + ' USDC in the vault', C.sx.usdcBalance > 1000000n && re.length === 0 && C.rachats.length === 0, r.map((x) => x.r).join(' / ').slice(0, 200)); }
await fork('evm_revert', [snapC]);

/* Phase D: PerTradeCap -> a smaller part. The pool walks to -6 %; the server's price reads 5 % under it (a lagging feed): the hold rule
   sees -11 % and sells, its part sized at that lower price is worth more than $10 to the vault */
const snapD = await fork('evm_snapshot'); /* anvil drops a snapshot once reverted to: one per phase */
{
  const kd = faire(), b0 = Number(BigInt(await fork('eth_blockNumber'))), j0 = journal.length, p0 = await prixPool();
  const pas = [];
  for (let i = 1; i <= 6; i++) pas.push(await pas30(kd, p0 + (prixAchat * 0.94 - p0) * i / 6));
  for (let i = 0; i < 12; i++) pas.push(await pas30(kd, prixAchat * 0.94)); /* held at -6 % (no sale: short of the sell-loss) until the 30-min and 6-h prices meet */
  const nSans = (await traded(b0)).filter((e) => !e.buy).length;
  prixMarche = (await prixPool()) * 0.95;
  for (let i = 0; i < 6 && (await etat(VAULT)).stockBalance >= V.LIMITS.STOCK_DUST; i++) { pas.push(await pas30(kd, prixAchat * 0.94)); prixMarche = (await prixPool()) * 0.95; }
  console.log('      D: prices each 30 min: ' + pas.map((x) => ((x.p / prixAchat - 1) * 100).toFixed(1) + '%').join(' ') + ' (server price 5 % under the pool from step 19; sales before: ' + nSans + ')');
  prixMarche = null;
  const ventes = (await traded(b0)).filter((e) => !e.buy), jd = journalDe(j0);
  for (const e of ventes) console.log('      D sell: ' + qte(e.amountIn).toFixed(6) + ' -> ' + $(usd(e.amountOut)) + ', shrink ' + kd.decision(e.decisionHash).input.shrink);
  console.log('      D log: ' + jd.filter((x) => /PerTradeCap|PoolShareCap|asked again|halted/.test(x)).slice(0, 6).map((x) => x.replace(/^\[agentvault-keeper\] 0x[0-9a-f]+: /, '')).join(' | ').slice(0, 600));
  t('(D) PerTradeCap on a sell: refused first, then asked again with a smaller part, and SOLD (first sale shrink >= 1 in its record; a last rest under the cap goes whole; every sale replays MATCH; all sold)',
    jd.some((x) => /refused by PerTradeCap/.test(x)) && jd.some((x) => /asked again with a part 2 times smaller/.test(x)) && ventes.length >= 1 && kd.decision(ventes[0].decisionHash).input.shrink >= 1
      && ventes.every((e) => rejoue(kd, e) === 'MATCH') && (await etat(VAULT)).stockBalance < V.LIMITS.STOCK_DUST,
    JSON.stringify({ ventes: ventes.length, log: jd.slice(0, 3) }).slice(0, 400));
  await fork('evm_revert', [snapD]);
}
/* Phase E: a brutal drop. In ONE 30-minute step the pool falls to -8.5 % of the price paid: the 30-minute price is then far from the
   6-hour price, and the vault refuses the sale (TwapDivergence, a market refusal: tried again after its cooldown). The price then stays
   there (real swaps each step hold it): as the 6-hour price comes down to it, the vault takes the sale. */
const snapE = await fork('evm_snapshot');
{
  const ke = faire(), b0 = Number(BigInt(await fork('eth_blockNumber'))), j0 = journal.length, cible = prixAchat * 0.915, pas = [];
  for (let i = 0; i < 16 && (await etat(VAULT)).stockBalance >= V.LIMITS.STOCK_DUST; i++) {
    const x = await pas30(ke, cible); const sx = await etat(VAULT);
    pas.push({ ...x, j: journal.length, twap: sx.twapTick, b: Number(BigInt(await fork('eth_blockNumber'))) });
  }
  const ventes = (await traded(b0)).filter((e) => !e.buy), je = journalDe(j0), sx = await etat(VAULT);
  const refusTD = je.filter((x) => /refused by TwapDivergence/.test(x)).length;
  const premiere = ventes.length ? pas.findIndex((x) => x.b >= ventes[0].blockNumber) : -1;
  console.log('      E: prices each 30 min: ' + pas.map((x) => ((x.p / prixAchat - 1) * 100).toFixed(1) + '%').join(' '));
  console.log('      E refusals: ' + [...new Set(je.filter((x) => /refused by/.test(x)).map((x) => x.replace(/^.*refused by (\w+).*$/, '$1')))].join(', ') + ' (TwapDivergence x' + refusTD + '); first sale in step ' + (premiere + 1));
  for (const e of ventes) console.log('      E sell: ' + qte(e.amountIn).toFixed(6) + ' -> ' + $(usd(e.amountOut)) + ' at ' + $(usd(e.amountOut) / qte(e.amountIn)) + ' (' + ((usd(e.amountOut) / qte(e.amountIn) / prixAchat - 1) * 100).toFixed(2) + ' % vs the buy price), shrink ' + (ke.decision(e.decisionHash) ? ke.decision(e.decisionHash).input.shrink : '?'));
  console.log('      E end: stock ' + qte(sx.stockBalance).toFixed(6) + ', USDC ' + $(usd(sx.usdcBalance)) + ', status ' + sx.status);
  t('(E) brutal drop to -8.5 % in one step: the sale is REFUSED by TwapDivergence first (nothing sold in that step)', refusTD >= 1 && premiere !== 0, JSON.stringify({ refusTD, premiere }));
  t('(E) the price held there: once the 30-minute and 6-hour prices meet, the vault SELLS (replay MATCH), still Running', ventes.length >= 1 && premiere > 0 && ventes.every((e) => rejoue(ke, e) === 'MATCH') && sx.status === 1, JSON.stringify({ n: ventes.length, st: sx.status }));
  await fork('evm_revert', [snapE]);
}
console.log('      ON THE FORK ONLY: the decider\'s test key was sent as the real KEEPER() by anvil impersonation; reads rewritten: factory KEEPER(), vault state().keeper;');
console.log('      the stock the whale sells is taken from the pool\'s own balance (fork only). Fork time moved only in 30-minute steps, each with real swaps.');
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
