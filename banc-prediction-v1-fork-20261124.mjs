/* banc-prediction-v1-fork-20261124.mjs -- the prediction game v1 end to end ON A DEDICATED LOCAL FORK ONLY (base-anvil, port 9581,
 *   pinned block, throttled CUPS). Nothing here touches mainnet: every call goes to FORK, which must answer anvil_nodeInfo with a forkConfig.
 *   Impersonation (the owner wallet, a USDC holder) is used ON THE FORK ONLY. Throwaway keys are made in memory and never printed or written.
 * Phases:
 *   rings  -- the 54 recorded ring calls (prediction-v1-deploiement.js, IN ORDER, from an anvil dev account), then each ring is FILLED
 *             for real: one-second-spaced swaps through the Aerodrome router (price held between two adjacent ticks so each swap writes
 *             one observation) until slot0().observationCardinality reads 5401. No shim: the pools' own rings, observe() real.
 *   all    -- deploy the EXACT creation bytes of the record (sha256 checked) from the owner (impersonated, fork only); then the browser part
 *             (see banc-prediction-v1-page-20261124.mjs).
 * Usage: FOUNDRY_BASE=true base-anvil --fork-url https://base-rpc.publicnode.com --fork-block-number <pin> --port 9581 --compute-units-per-second 200
 *        FORK=http://127.0.0.1:9581 node banc-prediction-v1-fork-20261124.mjs rings */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { PREDICTION_V1 as D } from './prediction-v1-deploiement.js';
import { selecteur } from './keccak.js';
import { ROUTEUR_AERO_NEUF } from './fly-guard.js';
import { decodeSlot0, SLOT0, CARDINALITY_TARGET, FROZEN_CREATION_SHA256 } from './prediction-deployer.js';

export const FORK = process.env.FORK || 'http://127.0.0.1:9581';
export const ETAT = process.env.ETAT || 'D:/tmp/pred-fork-9581/state.json';
const low = (x) => String(x == null ? '' : x).toLowerCase();
let rid = 1;
export async function fork(method, params = []) {
  const r = await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: rid++, method, params }) });
  const j = await r.json();
  if (j.error) throw Object.assign(new Error((j.error.message || 'error') + ' ' + JSON.stringify(j.error.data || '')), { data: j.error.data });
  return j.result;
}
export const w = (n) => BigInt(n).toString(16).padStart(64, '0');
export const aw = (a) => low(a).slice(2).padStart(64, '0');
const word = (hex, i) => BigInt('0x' + String(hex).slice(2 + 64 * i, 2 + 64 * (i + 1)));
const i24 = (v) => (v >= 1n << 255n ? Number(v - (1n << 256n)) : Number(v));
export const lireEtat = () => { try { return JSON.parse(fs.readFileSync(ETAT, 'utf8')); } catch (_) { return {}; } };
export const ecrireEtat = (o) => fs.writeFileSync(ETAT, JSON.stringify({ ...lireEtat(), ...o }, null, 1));
export const USDC = D.usdc;
export const PM = '0x498581ff718922c3f8e6a244956af099b2652b2b'; /* Uniswap v4 PoolManager: holds USDC; impersonated ON THE FORK ONLY */
export async function recu(h) {
  for (let i = 0; i < 400; i++) { const r = await fork('eth_getTransactionReceipt', [h]).catch(() => null); if (r) return r; if (i === 4) await fork('evm_mine').catch(() => null); await new Promise((o) => setTimeout(o, 100)); }
  throw new Error('no receipt ' + h);
}
export async function envoyer(tx) { const h = await fork('eth_sendTransaction', [tx]); const r = await recu(h); return { h, r }; }
export const balanceOf = async (t, a) => word(await fork('eth_call', [{ to: t, data: selecteur('balanceOf(address)') + aw(a) }, 'latest']), 0);
export async function verifierFork() {
  const info = await fork('anvil_nodeInfo');
  if (!info || !info.forkConfig || !info.forkConfig.forkUrl) throw new Error('FORK is not an anvil fork: nothing sent');
  if ((await fork('eth_chainId')) !== '0x2105') throw new Error('FORK does not serve chain 8453');
  return { url: FORK, forkBlock: Number(info.forkConfig.forkBlockNumber), upstream: String(info.forkConfig.forkUrl).replace(/\/\/([^/]*)\/.*/, '//$1') };
}
export const slot0 = async (pool) => { const h = await fork('eth_call', [{ to: pool, data: SLOT0 }, 'latest']); return { ...decodeSlot0(h), tick: i24(word(h, 1)), index: Number(word(h, 2)) }; };
const sqrtAt = (t) => { const x = Math.pow(1.0001, t / 2); return BigInt(Math.floor(x * 2 ** 40)) * 2n ** 56n; };

async function rings() {
  const f = await verifierFork();
  console.log('fork', f.url, 'forked at block', f.forkBlock, 'upstream', f.upstream);
  const [dev] = await fork('eth_accounts');
  const out = { fork: f, appels: [], remplissage: [] };
  const t0 = Date.now();
  /* (1) the 54 recorded calls, in order; each skipped only if the ring already reads its target (re-run) */
  for (const [k, x] of D.cardinality.calls.entries()) {
    const avant = await slot0(x.pool);
    if (avant.next >= x.newCardinalityNext) { out.appels.push({ k, sym: x.sym, deja: avant.next }); continue; }
    const s = Date.now();
    const { h, r } = await envoyer({ from: dev, to: x.pool, data: x.data, gas: '0xf42400' /* 16,000,000 < Base cap 2^24 */ });
    const apres = await slot0(x.pool);
    const ok = r.status === '0x1' && apres.next === x.newCardinalityNext;
    out.appels.push({ k, sym: x.sym, h, status: r.status, gasUsed: Number(BigInt(r.gasUsed)), next: apres.next, ms: Date.now() - s });
    console.log((ok ? 'ok  ' : 'KO  ') + 'ring call ' + (k + 1) + '/54 ' + x.sym + ' -> ' + apres.next + ' gas ' + Number(BigInt(r.gasUsed)) + ' (' + Math.round((Date.now() - s) / 1000) + ' s)');
    if (!ok) throw new Error('ring call ' + (k + 1) + ' failed');
    ecrireEtat({ rings: out });
  }
  /* (2) fill: one observation per one-second block, price held between two adjacent ticks (no shim) */
  await fork('anvil_impersonateAccount', [PM]);
  await fork('anvil_setBalance', [PM, '0x' + (10n ** 18n).toString(16)]);
  await envoyer({ from: PM, to: USDC, data: selecteur('transfer(address,uint256)') + aw(dev) + w(20000n * 10n ** 6n) });
  await fork('anvil_stopImpersonatingAccount', [PM]);
  const MAX = 'f'.repeat(64);
  await envoyer({ from: dev, to: USDC, data: selecteur('approve(address,uint256)') + aw(ROUTEUR_AERO_NEUF) + MAX });
  const SEL_EIS = selecteur('exactInputSingle((address,address,int24,address,uint256,uint256,uint256,uint160))').toLowerCase();
  /* the 9 pools are filled side by side: ONE block per second holds one swap per pool not yet full (automine off, evm_mine at +1 s),
   *   so the fork clock moves by at most ~1,800 s, not 9 x that. Each pool's price is held between two adjacent ticks (base-1 / base):
   *   a swap that does not change the tick writes no observation, so each swap is bounded by a price limit inside the next tick. */
  const P = [];
  for (const a of D.assets) {
    const pool = a.pool;
    const tok0 = low('0x' + String(await fork('eth_call', [{ to: pool, data: selecteur('token0()') }, 'latest'])).slice(26));
    const tok1 = low('0x' + String(await fork('eth_call', [{ to: pool, data: selecteur('token1()') }, 'latest'])).slice(26));
    const ts = i24(word(await fork('eth_call', [{ to: pool, data: selecteur('tickSpacing()') }, 'latest']), 0));
    if (tok0 !== USDC && tok1 !== USDC) throw new Error(a.sym + ': pool is not a USDC pool');
    const stock = tok0 === USDC ? tok1 : tok0;
    await envoyer({ from: dev, to: stock, data: selecteur('approve(address,uint256)') + aw(ROUTEUR_AERO_NEUF) + MAX });
    const s0 = await slot0(pool);
    P.push({ a, pool, tok0, tok1, ts, stock, s0, debut: { ...s0 }, base: s0.tick, bas: true, n: 0, rates: 0, fait: s0.cardinality >= CARDINALITY_TARGET });
  }
  await fork('evm_setAutomine', [false]);
  let bloc = Number(BigInt((await fork('eth_getBlockByNumber', ['latest', false])).timestamp));
  const t1 = Date.now();
  try {
    for (let tour = 0; P.some((p) => !p.fait); tour++) {
      if (tour > 2400) throw new Error('fill did not finish in 2400 blocks');
      const envoyes = [];
      for (const p of P.filter((x) => !x.fait)) {
        /* down = buy stock with USDC to tick base-1; up = sell it back to tick base. USDC is token0: buying stock lowers the tick */
        const usdcIn = p.bas, zeroForOne = (p.tok0 === USDC) === usdcIn;
        const tokenIn = usdcIn ? USDC : p.stock, tokenOut = usdcIn ? p.stock : USDC;
        const vers = zeroForOne ? (p.tok0 === USDC ? p.base - 1 : p.base) : (p.tok0 === USDC ? p.base : p.base + 1);
        const lim = sqrtAt(vers + 0.5);
        const amt = usdcIn ? 5000n * 10n ** 6n : await balanceOf(p.stock, dev);
        if (amt === 0n) { p.bas = !p.bas; continue; }
        const data = SEL_EIS + aw(tokenIn) + aw(tokenOut) + w(BigInt.asUintN(256, BigInt(p.ts))) + aw(dev) + w(4102444800n) + w(amt) + w(0) + w(lim);
        /* gas 2,000,000: one swap estimates ~500,000 on this fork; 500,000 ran out of gas (status 0, no observation) */
        envoyes.push({ p, h: await fork('eth_sendTransaction', [{ from: dev, to: ROUTEUR_AERO_NEUF, data, gas: '0x1e8480' }]) });
      }
      bloc += 1;
      await fork('evm_mine', [bloc]);
      for (const e of envoyes) {
        const r = await fork('eth_getTransactionReceipt', [e.h]);
        const s1 = await slot0(e.p.pool);
        if (!r || r.status !== '0x1' || s1.index === e.p.s0.index) { e.p.rates++; if (e.p.rates > 40) throw new Error(e.p.a.sym + ': swaps do not write observations (' + e.p.rates + ' misses)'); }
        e.p.n++; e.p.bas = !e.p.bas; e.p.s0 = s1;
        if (s1.cardinality >= CARDINALITY_TARGET && !e.p.fait) { e.p.fait = true; console.log('ok  ' + e.p.a.sym + ' ring in use ' + e.p.debut.cardinality + ' -> ' + s1.cardinality + ' after ' + e.p.n + ' one-second swaps (' + e.p.rates + ' without a write)'); }
      }
      if (tour % 100 === 0) console.log('   block +' + tour + ': ' + P.map((p) => p.a.sym + ' ' + p.s0.index + '/' + p.s0.cardinality).join(' · ') + ' (' + Math.round((Date.now() - t1) / 1000) + ' s)');
    }
  } finally { await fork('evm_setAutomine', [true]); }
  for (const p of P) out.remplissage.push({ sym: p.a.sym, pool: p.pool, avant: p.debut, apres: p.s0, swaps: p.n, rates: p.rates, base: p.base });
  out.ms = Date.now() - t0;
  ecrireEtat({ rings: out, ringsFaits: true });
  console.log('rings done in ' + Math.round(out.ms / 1000) + ' s');
}

/** deploy the EXACT creation bytes from the owner (impersonated, fork only) */
export async function deployer() {
  const sha = createHash('sha256').update(Buffer.from(D.creation.slice(2), 'hex')).digest('hex');
  if (sha !== FROZEN_CREATION_SHA256 || sha !== D.creationSha256) throw new Error('creation sha256 is not the frozen one: nothing deployed');
  await fork('anvil_impersonateAccount', [D.owner]);
  await fork('anvil_setBalance', [D.owner, '0x' + (10n ** 18n).toString(16)]);
  const nonce = Number(BigInt(await fork('eth_getTransactionCount', [D.owner, 'latest'])));
  const { h, r } = await envoyer({ from: D.owner, data: D.creation, gas: '0xc65d40' /* 13,000,000 */ });
  const tx = await fork('eth_getTransactionByHash', [h]);
  await fork('anvil_stopImpersonatingAccount', [D.owner]);
  if (r.status !== '0x1') throw new Error('creation failed on the fork');
  return { sha, nonce, tx: h, address: low(r.contractAddress), block: Number(BigInt(r.blockNumber)), gasUsed: Number(BigInt(r.gasUsed)), inputIsRecord: low(tx.input) === low(D.creation), from: low(tx.from) };
}

if (String(process.argv[1] || '').endsWith('banc-prediction-v1-fork-20261124.mjs')) {
  const phase = process.argv[2] || 'rings';
  if (phase === 'rings') await rings();
}
