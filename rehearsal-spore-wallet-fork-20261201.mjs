/* REHEARSAL 2026-12-01 (v1.7, Phil: "the Spores manage their own wallet: if needed sell stocks for cash, help the other, buy back"), on a
 *   LOCAL Base fork (base-anvil), NEVER mainnet: Phil's LIVE v1.6 Spores on the LIVE v1.6 factory 0x18b4…d190, rich 0x1423…e7a1 and poor
 *   0x6df7…2203 (same sole owner 0x2644…bc80), driven by the REAL spore-keeper.js (cash plan) and the REAL keeper-agentvault.js (liquidity
 *   sale) sharing one in-process board (spore-liquidity.js), exactly as serveur-web.js wires them.
 * The keeper key is IMPERSONATED: the keepers run with a throw-away key K made here; a local proxy maps K <-> the live keeper address
 *   0x1f0e…d23c (eth_call answers and from-fields), and turns each raw transaction the keepers sign (with K, checked by their own guards
 *   first) into the same call sent from the impersonated live keeper (anvil only). Nothing is signed with a real key; nothing leaves the fork.
 * Fork-only world changes, said here: (1) the rich Spore's body cash is lowered to 0.20 USDC (the rest moved to its owner on the fork, as
 *   if its bet pot had been spent), so that it MUST free cash; (2) once the sale is asked, the chain clock jumps past that vault's reverse
 *   delay (its last trade was a buy) and one small swap refreshes that pool's newest observation (the vault refuses a pool older than 6 h).
 * Market rows for the vault keeper: each stock's price = the vault's own TWAP value / its stock (no live API read).
 *   Run: base-anvil --fork-url https://mainnet.base.org --port 9633 --gas-limit 300000000 ; node rehearsal-spore-wallet-fork-20261201.mjs http://127.0.0.1:9633
 *   NE PROUVE PAS: mainnet timing (the clock jump), the live market rows, a real keeper key's gas, the page; that the price the HOLD rule
 *   buys back at is good (no market timing is claimed). */
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { creerKeeperSpore } from './spore-keeper.js';
import { creerKeeperAgentVault, creerIndexAgentVault } from './keeper-agentvault.js';
import { creerTableauLiquidite } from './spore-liquidity.js';
import { adresseDe } from './signeur-secp256k1.js';
import { hashBrut } from './tx-eip1559.js';
import { parseTx } from './fly-tx.js';
import { spRead, SP_SEL } from './spore.js';
import { decodeState, isLiquidityHash } from './agent-vault.js';
import { selecteur } from './keccak.js';
import { ROUTEUR_AERO_NOUVEAU, FACTORY_AERO_NOUVELLE, calldataEchangeNouvelle } from './liquidite-actions.js';
import { ROUTEUR_AERODROME_CL, FACTORY_AERODROME_CL, calldataExactInputSingleCL } from './calldata-aerodrome.js';
import { feedLine } from './spore-family.js';

const RPC = process.argv[2] || 'http://127.0.0.1:9633';
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(RPC) || /:9549$/.test(RPC)) throw new Error('a local fork only (never 9549, never a public node)');
const F16 = '0x18b4bc6f721e5bb1656364885120bc1938f1d190', F16_BLOCK = 64696531;
const RICH = '0x14237331f013fef193db43347a0e6cbf5af5e7a1', POOR = '0x6df74b2fae893b71c6c669cee5f14cc08cd82203';
const OWNER = '0x264496cc303f8dbe49a241ea84cd42be8392bc80', OLDK = '0x1f0eb43b99272e78de0077ff0e38787d6c2bd23c';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
let id = 0;
async function rpc(method, params = []) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const j = await r.json(); if (j.error) { const e = new Error(j.error.message || 'rpc error'); e.data = j.error.data; throw e; } return j.result;
}
const hx = (n) => '0x' + BigInt(n).toString(16);
const pad = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');
const w = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(i * 64, i * 64 + 64); return m.length === 64 ? BigInt('0x' + m) : null; };
const adr = (h) => '0x' + String(h).replace(/^0x/, '').slice(24, 64);
const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
const f6 = (x) => (Number(x) / 1e6).toFixed(6);
const chainNow = async () => Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
let ok = 0, ko = 0;
const t = (n, c, d = '') => { if (c) { ok++; console.log('  PASS ' + n + (d ? '  -- ' + d : '')); } else { ko++; console.log('  FAIL ' + n + (d ? '  -- ' + d : '')); } };

/* never mainnet: a fork answers anvil_*; the public node does not */
if (Number(await rpc('eth_chainId')) !== 8453) throw new Error('not Base');
await rpc('anvil_nodeInfo');
const FORK_BLOCK = Number(await rpc('eth_blockNumber'));
console.log('fork', RPC, 'block', FORK_BLOCK, 'time', new Date((await chainNow()) * 1000).toISOString());

const PUBLIC_LOGS = 'https://base-rpc.publicnode.com';
async function logsPublics(q) {
  for (let k = 0; k < 4; k++) {
    const j = await (await fetch(PUBLIC_LOGS, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'eth_getLogs', params: [q] }) })).json();
    if (Array.isArray(j.result)) return j.result;
    await new Promise((o) => setTimeout(o, 1500));
  }
  throw new Error('public logs not read');
}
/* ---- the impersonation proxy (fork only) ---- */
const KEY = '0x' + randomBytes(32).toString('hex'), K = adresseDe(KEY).toLowerCase();
const hashes = new Map(), sent = [];
await rpc('anvil_impersonateAccount', [OLDK]); await rpc('anvil_setBalance', [OLDK, hx(10n ** 18n)]);
async function proxy(method, params = []) {
  if (method === 'eth_sendRawTransaction') {
    const tx = parseTx(params[0]), fake = hashBrut(params[0]).toLowerCase();
    if (BigInt(tx.chainId) !== 8453n) throw new Error('proxy: wrong chain');
    const real = await rpc('eth_sendTransaction', [{ from: OLDK, to: tx.to, data: tx.data, gas: hx(tx.gas), maxFeePerGas: hx(tx.maxFeePerGas), maxPriorityFeePerGas: hx(tx.maxPriorityFeePerGas), value: '0x0', nonce: hx(tx.nonce) }]);
    hashes.set(fake, real); sent.push({ fake, real, to: String(tx.to).toLowerCase(), data: tx.data });
    return fake;
  }
  if (method === 'eth_getTransactionReceipt') return rpc(method, [hashes.get(String(params[0]).toLowerCase()) || params[0]]);
  /* the fork's upstream (mainnet.base.org) answers eth_getLogs with 429: the part of a range at or under the fork block (the same chain as
   *   mainnet there) is read from a public node, read only; the part above it from the fork itself */
  if (method === 'eth_getLogs') {
    const q = params[0], from = Number(BigInt(q.fromBlock)), to = Number(BigInt(q.toBlock));
    const out = [];
    if (from <= FORK_BLOCK) out.push(...await logsPublics({ ...q, fromBlock: hx(from), toBlock: hx(Math.min(to, FORK_BLOCK)) }));
    if (to > FORK_BLOCK) out.push(...await rpc('eth_getLogs', [{ ...q, fromBlock: hx(Math.max(from, FORK_BLOCK + 1)), toBlock: hx(to) }]));
    return out;
  }
  const p2 = JSON.parse(JSON.stringify(params).split(K.slice(2)).join(OLDK.slice(2)));
  const r = await rpc(method, p2);
  return method === 'eth_call' && typeof r === 'string' ? r.split(OLDK.slice(2)).join(K.slice(2)) : r;
}

/* ---- reads ---- */
async function lire(B) {
  const vc = Number(w(await call(B, spRead.vaultCount())));
  const vaults = [];
  for (let i = 0; i < vc; i++) { const v = adr(await call(B, spRead.vaults(i))); const s = decodeState(await call(v, '0x' + SP_SEL.state.replace(/^0x/, ''))); vaults.push({ i, v, stock: adr(await call(v, spRead.STOCK())), pool: adr(await call(v, selecteur('POOL()'))), ...s }); }
  return { cash: w(await call(USDC, spRead.balanceOf(B))), principal: w(await call(B, spRead.principal())), breedLeft: w(await call(B, spRead.breedLeft())), breedMax: w(await call(B, spRead.breedMaxUsdc())),
    pulledToday: w(await call(B, spRead.pulledToday())), children: Number(w(await call(B, spRead.childCount()))), purse: adr(await call(B, spRead.purse())), vaults };
}
const show = (tag, b) => { console.log(`  [${tag}] cash ${f6(b.cash)} principal ${f6(b.principal)} breedLeft ${b.breedLeft} breedMax ${f6(b.breedMax)} pulledToday ${f6(b.pulledToday)} children ${b.children}`);
  b.vaults.forEach((v) => console.log(`     vault ${v.i} ${v.v} status ${v.status} usdc ${f6(v.usdcBalance)} stock ${v.stockBalance} value ${f6(v.valueAtTwap)} lastDir ${v.lastDir} nextTrade ${v.nextTradeAt} nextRev ${v.nextReverseAt} trades ${v.tradeCount}`)); };

const r0 = await lire(RICH), p0 = await lire(POOR);
show('rich before', r0); show('poor before', p0);
t('the two Spores are Phil\'s, on the live v1.6 factory keeper', adr(await call(RICH, spRead.owners(0))) === OWNER && adr(await call(POOR, spRead.owners(0))) === OWNER && adr(await call(F16, '0x' + SP_SEL.KEEPER.replace(/^0x/, ''))) === OLDK);

async function receipt(h) { let rc = null; for (let k = 0; k < 30 && !rc; k++) { rc = await rpc('eth_getTransactionReceipt', [h]); if (!rc) { await rpc('anvil_mine', [hx(1)]); await new Promise((o) => setTimeout(o, 200)); } } return rc; }
/* a USDC -> stock swap on a vault's own pool, from an impersonated address (fork only) */
async function swapUsdcTo(from, v, amountIn, recipient, sell = false) {
  const tIn = sell ? v.stock : USDC, tOut = sell ? USDC : v.stock;
  const pf = adr(await call(v.pool, selecteur('factory()'))), ts = Number(BigInt.asIntN(24, w(await call(v.pool, selecteur('tickSpacing()')))));
  const router = pf === FACTORY_AERO_NOUVELLE ? ROUTEUR_AERO_NOUVEAU : ROUTEUR_AERODROME_CL;
  await receipt(await rpc('eth_sendTransaction', [{ from, to: tIn, data: selecteur('approve(address,uint256)') + pad(router) + pad(BigInt(amountIn).toString(16)), gas: hx(100000) }]));
  const nowS = await chainNow();
  const swp = pf === FACTORY_AERO_NOUVELLE
    ? calldataEchangeNouvelle({ tokenIn: tIn, tokenOut: tOut, tickSpacing: ts, recipient, amountIn: BigInt(amountIn), amountOutMinimum: 1n, deadline: nowS + 600, maintenant: nowS, fraisBps: 0 })
    : calldataExactInputSingleCL({ tokenIn: tIn, tokenOut: tOut, tickSpacing: ts, recipient, amountIn: BigInt(amountIn), amountOutMinimum: 1n, deadline: nowS + 600, maintenant: nowS });
  if (swp.etat !== 'PRET') throw new Error('swap not built: ' + swp.pourquoi);
  const h = await rpc('eth_sendTransaction', [{ from, to: swp.to, data: swp.data, gas: hx(1_000_000) }]);
  const rc = await receipt(h);
  let why = null;
  if (!rc || rc.status !== '0x1') { try { await rpc('eth_call', [{ from, to: swp.to, data: swp.data }, 'latest']); why = 'no revert on a replay'; } catch (e) { why = String(e.message).slice(0, 160) + ' ' + String(e.data || '').slice(0, 74); } }
  return { ok: !!rc && rc.status === '0x1', pool: v.pool, factory: pf, why };
}
/* ---- fork-only world change (1): the rich body's spare cash goes into vault 2's STOCK (a swap paid to the vault, value kept: as if its vault
 *   had bought with it), so it holds 0.20 USDC and must free cash; moving it OUT instead made it worth 66 % and it went to sleep (first run) */
await rpc('anvil_impersonateAccount', [RICH]); await rpc('anvil_setBalance', [RICH, hx(10n ** 17n)]);
const moveOut = r0.cash - 200_000n;
const v2 = r0.vaults[2];
const sw1 = moveOut > 0n ? await swapUsdcTo(RICH, v2, moveOut, v2.v) : { ok: true };
await rpc('anvil_stopImpersonatingAccount', [RICH]);
await rpc('anvil_mine', [hx(1)]);
const r1 = await lire(RICH);
console.log('  fork-only: rich body cash ' + f6(r0.cash) + ' -> ' + f6(r1.cash) + ' swapped into vault 2\'s stock (' + (sw1.ok ? 'status 1' : 'FAILED') + '): vault 2 stock ' + v2.stockBalance + ' -> ' + r1.vaults[2].stockBalance
  + ', value ' + f6(v2.valueAtTwap) + ' -> ' + f6(r1.vaults[2].valueAtTwap));
const val = (b) => b.cash + b.vaults.reduce((x, v) => x + v.valueAtTwap, 0n);
t('fork setup: the swap kept the rich Spore\'s value (within 1 %)', sw1.ok && r1.vaults[2].stockBalance > v2.stockBalance && val(r1) * 100n >= val(r0) * 99n, 'value ' + f6(val(r0)) + ' -> ' + f6(val(r1)));
const R7 = adr(await call(RICH, spRead.R7()));
console.log('  the Spores\' R7 vault factory', R7);

/* ---- the two keepers, one board, as serveur-web.js wires them ---- */
let nowMs = (await chainNow()) * 1000;
const board = creerTableauLiquidite({ maintenant: () => nowMs, journal: (x) => console.log('  ' + x) });
const ks = creerKeeperSpore({ cle: KEY, factory: F16, factoryBlock: F16_BLOCK, usdc: USDC, keeperAttendu: K, chaine: 8453, rpc: proxy, maintenant: () => nowMs, liquidite: board,
  journal: (x) => { if (/refus|refused|failed/.test(x)) console.log('    ' + x.slice(0, 200)); } });
const index = creerIndexAgentVault({ factory: R7, factoryBlock: F16_BLOCK, pas: 9000, fenetresParTour: 10 });
async function marche() {
  const lignes = [];
  for (const b of [r0, p0]) for (const v of b.vaults) {
    const s = decodeState(await call(v.v, '0x' + SP_SEL.state.replace(/^0x/, '')));
    if (s.stockBalance > 0n && s.priced) lignes.push({ adr: v.stock, sym: null, prix: Number(s.valueAtTwap - s.usdcBalance) / 1e6 / (Number(s.stockBalance) / 1e8), vol24: 0, ch1: 0, ch24: 0, liq: 1e6, agent: false });
  }
  return { lignes, achetables: new Set(lignes.map((l) => l.adr)) };
}
const kv = creerKeeperAgentVault({ cle: KEY, factory: R7, index, chainId: 8453, rpc: proxy, bornes: { gasMaxParTx: 1500000n, budgetParTour: 400 }, marche, maintenant: () => nowMs,
  strategie: (a) => ks.regleVault(a), liquidite: board, journal: (x) => console.log('    [vault keeper] ' + x.slice(0, 220)) });

const kinds = [];
async function rounds(n, tag) {
  for (let k = 0; k < n; k++) {
    nowMs = (await chainNow()) * 1000;
    const before = sent.length;
    const a = await ks.tour();
    nowMs = (await chainNow()) * 1000;
    const b = await kv.tour();
    for (const s of sent.slice(before)) {
      const rc = await receipt(s.real);
      console.log(`  ${tag} round ${k + 1}: tx to ${s.to} sel ${s.data.slice(0, 10)} -> ${rc && rc.status === '0x1' ? 'status 1' : 'FAILED'} gas ${rc ? Number(BigInt(rc.gasUsed)) : '?'}`);
    }
    if (!a.fait && !b.fait) console.log(`  ${tag} round ${k + 1}: spore keeper: ${String(a.pourquoi).slice(0, 110)} | attente: ${String(ks.etat().attente || '').slice(0, 120)} | vault keeper: ${String(b.pourquoi).slice(0, 160)}`);
    else console.log(`  ${tag} round ${k + 1}: spore keeper ${a.fait ? 'SENT ' + a.quoi.slice(0, 180) : '-'} | vault keeper ${b.fait ? 'SENT ' + b.methode + ' to ' + b.to : String(b.pourquoi).slice(0, 120)}`);
    await rpc('anvil_mine', [hx(1)]);
  }
}

/* phase 1: the cash plan pulls, then asks a sale (the vault cannot sell before its reverse delay) */
await rounds(6, 'P1');
const r2 = await lire(RICH);
show('rich after phase 1', r2);
const pulled1 = r2.pulledToday - r1.pulledToday;
const dem = board.deCorps(RICH);
t('the rich Spore pulled its idle vault USDC first (a free-cash pull, the vault left at 0 or >= 1 USDC)', pulled1 > 0n && r2.vaults.every((v, i) => v.usdcBalance === 0n || v.usdcBalance >= 1_000_000n || v.usdcBalance === r1.vaults[i].usdcBalance),
  'pulled ' + f6(pulled1) + ', cash ' + f6(r2.cash));
t('then, no idle USDC left, it posted ONE bounded liquidity request on its own vault', !!dem && dem.body === RICH && dem.etat === 'open' && r2.vaults.some((v) => v.v === dem.vault) && BigInt(dem.usdc) * 10150n / 10000n <= BigInt(dem.cap),
  dem ? 'vault ' + dem.vault + ' usdc ' + f6(dem.usdc) + ' need ' + f6(dem.need) + ' cap ' + f6(dem.cap) + ' for ' + dem.reason + ' -> ' + dem.to : 'none');
if (!dem) { console.log('\n' + ok + ' PASS, ' + ko + ' FAIL'); process.exit(1); }

/* fork-only world change (2): the clock past that vault's reverse delay, and one small swap so its pool's newest observation is fresh */
const dv = r2.vaults.find((v) => v.v === dem.vault);
const jump = Number(dv.nextReverseAt > dv.nextTradeAt ? dv.nextReverseAt : dv.nextTradeAt) + 60;
const day0 = Math.floor((await chainNow()) / 86400);
await rpc('evm_setNextBlockTimestamp', [hx(jump)]); await rpc('anvil_mine', [hx(1)]);
console.log('  fork-only: clock -> ' + new Date(jump * 1000).toISOString() + (Math.floor(jump / 86400) === day0 ? ' (same UTC day: the pull counter is not reset)' : ' (NEXT UTC day)'));
const SW = '0x' + randomBytes(20).toString('hex');
await rpc('anvil_impersonateAccount', [SW]); await rpc('anvil_setBalance', [SW, hx(10n ** 18n)]);
const slot = execFileSync(process.env.HOME + '/.foundry/bin/cast', ['index', 'address', SW, '9']).toString().trim();
await rpc('anvil_setStorageAt', [USDC, slot, '0x' + pad((40_000_000_000n).toString(16))]);
/* the pool writes an observation only when a swap moves its TICK (Uniswap v3 / Slipstream oracle). This pool is deep (liquidity 2.9e13:
 *   100 USDC moved the price 0.04 bp, 1000 USDC crossed no tick): a round trip, a buy of 1 000 / 5 000 / 20 000 USDC then the stock sold
 *   back in the next block, until the newest observation is fresh (the price ends about where it was) */
const obsAge = async () => { const s0 = await call(dv.pool, selecteur('slot0()')); const ob = await call(dv.pool, selecteur('observations(uint256)') + pad(w(s0, 2).toString(16))); return (await chainNow()) - Number(w(ob, 0)); };
let sw2 = null, refreshed = null;
const stockOf = async (who) => w(await call(dv.stock, spRead.balanceOf(who)));
for (const amt of [1_000_000_000n, 5_000_000_000n, 20_000_000_000n]) {
  sw2 = await swapUsdcTo(SW, dv, amt, SW);
  await rpc('anvil_mine', [hx(1)]);
  const back = await stockOf(SW);
  if (sw2.ok && back > 0n) { const sb = await swapUsdcTo(SW, dv, back, SW, true); if (!sb.ok) console.log('  fork-only: the sell back failed: ' + sb.why); }
  const age = await obsAge();
  console.log('  fork-only: a ' + f6(amt) + ' USDC swap on pool ' + sw2.pool + ' (factory ' + sw2.factory + ') -> ' + (sw2.ok ? 'status 1' : 'FAILED: ' + sw2.why) + ', newest observation ' + age + ' s old');
  if (sw2.ok && age < 600) { refreshed = amt; break; }
}
t('fork setup: the newest observation of that pool is fresh again', refreshed !== null, refreshed === null ? 'not refreshed' : 'by a ' + f6(refreshed) + ' USDC swap');
await rpc('anvil_mine', [hx(2)]);

/* phase 2: the vault keeper sells for its Spore, the body pulls, gives, they breed */
await rounds(10, 'P2');
const r3 = await lire(RICH), p3 = await lire(POOR);
show('rich after', r3); show('poor after', p3);
const saleTx = sent.find((s) => s.to === dem.vault && s.data.slice(0, 10) === selecteur('trade(bool,uint256,uint256,uint256,bytes32)'));
let saleOk = false, saleAmt = null, saleBuy = null, saleHash = null;
if (saleTx) { const rc = await rpc('eth_getTransactionReceipt', [saleTx.real]); saleOk = rc && rc.status === '0x1'; const d = saleTx.data.replace(/^0x/, '').slice(8); saleBuy = BigInt('0x' + d.slice(0, 64)); saleAmt = BigInt('0x' + d.slice(64, 128)); saleHash = '0x' + d.slice(256, 320); }
const dv3 = r3.vaults.find((v) => v.v === dem.vault);
const soldValue = saleAmt === null ? 0n : (saleAmt * (dv.valueAtTwap - dv.usdcBalance)) / dv.stockBalance;
t('the vault keeper SOLD part of that vault\'s stock for its Spore: a real trade(sell), status 1, LIQ1 decision hash, within the bound',
  saleOk && saleBuy === 0n && isLiquidityHash(saleHash) && soldValue >= 1_000_000n && soldValue <= BigInt(dem.cap) && dv3.stockBalance > 0n,
  'sold ' + saleAmt + ' of ' + dv.stockBalance + ' units (~' + f6(soldValue) + ' USDC at the vault price), stock left ' + dv3.stockBalance);
const famFeed = [...board.historique(), ...ks.historique()];
const kindsSeen = famFeed.map((h) => h.kind);
const pullsAfter = ks.historique().filter((h) => h.kind === 'cashPull' && h.i === dem.i && Date.parse(h.at) >= jump * 1000);
t('the body pulled the proceeds from that vault after the sale (a free-cash pull, its board entry cleared)', pullsAfter.length >= 1 && dv3.usdcBalance < 1_000_000n, kindsSeen.join(',') + ' | after-sale pulls ' + pullsAfter.map((h) => h.amount).join(','));
t('the rich gave the poor what it lacked for its child (fundPurse then familyGive)', ks.historique().some((h) => h.kind === 'familyGive' && h.body === RICH && h.to === POOR), kindsSeen.join(','));
t('they bred: a new child of both', r3.children === r0.children + 1 && p3.children === p0.children + 1, 'children rich ' + r0.children + ' -> ' + r3.children + ', poor ' + p0.children + ' -> ' + p3.children);
t('the board is clear after the need is met', board.deCorps(RICH) === null, JSON.stringify(board.etat()));
console.log('\n  family feed (plain words):');
for (const h of famFeed.sort((a, b) => String(a.at).localeCompare(String(b.at)))) console.log('    ' + h.at + '  ' + feedLine(h, (x) => x.slice(0, 6) + '…' + x.slice(-4)) + (h.amount ? ' [' + h.amount + ']' : ''));
console.log('\n  numbers: rich cash ' + f6(r0.cash) + ' (live) -> ' + f6(r1.cash) + ' (fork edit) -> ' + f6(r3.cash) + '; rich pulled today ' + f6(r1.pulledToday) + ' -> ' + f6(r3.pulledToday)
  + '; poor cash ' + f6(p0.cash) + ' -> ' + f6(p3.cash) + '; vault keeper counters ' + JSON.stringify(kv.etat().compteurs));
console.log('\n' + ok + ' PASS, ' + ko + ' FAIL');
process.exit(ko ? 1 : 0);
