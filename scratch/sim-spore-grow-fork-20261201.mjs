/* FORK ONLY (base-anvil --fork-url https://mainnet.base.org). v1.8 "a child grows up" on Phil's LIVE child 0xbfa3...e4d4:
 *   1. the control: a dust vault (0.86 USDC) cannot buy (DustTrade);
 *   2. the REAL keeper code (spore-keeper.js, a throw-away key the fork harness names as keeper) runs rounds: the child concentrates
 *      (pull dust / feed its kept vaults), its parent nurtures it if healthy;
 *   3. a kept vault then BUYS (the amount its hold rule spends: usdc - base x reserve) and, past its reverse delay, sells everything back.
 *   Run: FORK=http://127.0.0.1:9721 node scratch/sim-spore-grow-fork-20261201.mjs   (refuses any non-local RPC; never signs for mainnet) */
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const W = new URL('../', import.meta.url).href;
const { creerKeeperSpore } = await import(W + 'spore-keeper.js');
const { adresseDe } = await import(W + 'signeur-secp256k1.js');
const { spRead, SP_SEL, SP_TOPIC, genome, keptVaultMin, lifeStage } = await import(W + 'spore.js');
const { decodeState } = await import(W + 'agent-vault.js');

const RPC = process.env.FORK || 'http://127.0.0.1:9721';
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(RPC)) throw new Error('fork only');
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', OLD_KEEPER = '1f0eb43b99272e78de0077ff0e38787d6c2bd23c';
const CHILD = '0xbfa39d647435463f9b2711c34cf0022e229ae4d4', P1 = '0x14237331f013fef193db43347a0e6cbf5af5e7a1', P2 = '0x6df74b2fae893b71c6c669cee5f14cc08cd82203';
const PHIL = '0x264496cc303f8dbe49a241ea84cd42be8392bc80';
let id = 0;
async function rpc(method, params = []) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const j = await r.json(); if (j.error) { const e = new Error(j.error.message || 'rpc error'); e.data = j.error.data; throw e; } return j.result;
}
const hx = (n) => '0x' + BigInt(n).toString(16);
const pad = (a) => String(a).replace(/^0x/, '').toLowerCase().padStart(64, '0');
const w = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(i * 64, i * 64 + 64); return m.length === 64 ? BigInt('0x' + m) : null; };
const adr = (h, i = 0) => { const v = w(h, i); return v === null ? null : '0x' + v.toString(16).padStart(40, '0'); };
const call = (to, data, from) => rpc('eth_call', [{ to, data, ...(from ? { from } : {}) }, 'latest']);
const usd = (x) => (Number(x) / 1e6).toFixed(6);
const SELX = (sig) => '0x' + execFileSync(process.env.HOME + '/.foundry/bin/cast', ['sig', sig]).toString().trim().replace(/^0x/, '');
const mine1 = async () => rpc('anvil_mine', [hx(1)]);
async function asTx(from, to, data, label) {
  try { await call(to, data, from); } catch (e) { console.log('  ' + label + ' -> REVERTS: ' + e.message.slice(0, 120) + (e.data ? ' ' + String(e.data).slice(0, 74) : '')); return false; }
  const h = await rpc('eth_sendTransaction', [{ from, to, data, gas: hx(8_000_000) }]);
  let rc = null; for (let i = 0; i < 20 && !rc; i++) { rc = await rpc('eth_getTransactionReceipt', [h]); if (!rc) await mine1(); }
  console.log('  ' + label + ' -> ' + (rc && rc.status === '0x1' ? 'OK' : 'FAILED') + (rc ? ' (gas ' + Number(BigInt(rc.gasUsed)) + ')' : ''));
  return !!rc && rc.status === '0x1';
}
async function vaultsOf(b) {
  const n = Number(w(await call(b, spRead.vaultCount()))), out = [];
  for (let i = 0; i < n; i++) { const v = adr(await call(b, spRead.vaults(i))); out.push({ i, v, ...decodeState(await call(v, '0x' + SP_SEL.state.replace(/^0x/, ''))) }); }
  return out;
}
async function show(tag) {
  const cash = w(await call(USDC, spRead.balanceOf(CHILD))), vs = await vaultsOf(CHILD);
  console.log(`  [${tag}] child cash ${usd(cash)} | ` + vs.map((x) => `v${x.i} usdc ${usd(x.usdcBalance)} stock ${x.stockBalance} st ${x.status}`).join(' | ')
    + ` | pulledToday ${usd(w(await call(CHILD, spRead.pulledToday())) ?? 0n)}`);
  return { cash, vs };
}

/* ---------------------------------------------------------------- setup (fork only) */
const FAC = adr(await call(CHILD, spRead.FACTORY()));
const head0 = Number(await rpc('eth_blockNumber'));
console.log('fork block', head0, '| child factory', FAC);
const dna = w(await call(CHILD, spRead.dna()));
const target = keptVaultMin(dna);
console.log('child genome: cash reserve', genome(dna).cashReserveBps, 'bps, sell-loss', genome(dna).sellLossPct, '% | kept-vault target', usd(target));

/* 1. control: a dust vault cannot buy (the R7 floor). The live keeper key is impersonated on the fork only to SIMULATE (eth_call). */
const TRADE = SELX('trade(bool,uint256,uint256,uint256,bytes32)');
const now0 = Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
const vs0 = await vaultsOf(CHILD);
const tradeData = (buy, amt, minOut, dl) => TRADE + pad(buy ? 1 : 0) + pad(amt.toString(16)) + pad(minOut.toString(16)) + pad(dl.toString(16)) + '0'.repeat(64);
try { await call(vs0[2].v, tradeData(true, vs0[2].usdcBalance, 1n, now0 + 300), '0x' + OLD_KEEPER); console.log('  control: dust buy of', usd(vs0[2].usdcBalance), 'PASSED (unexpected)'); }
catch (e) { console.log('  control: vault 2 buying its whole', usd(vs0[2].usdcBalance), 'USDC -> REVERTS', String(e.data || e.message).slice(0, 74), '(0x' + SELX('DustTrade(uint256)').slice(2, 10) + ' = DustTrade)'); }

/* the harness names a throw-away key as keeper (fork only): the factory's immutable KEEPER patched in its code; the parents' owner and the
 *   child's two owners (the parent BODIES, impersonated) call setKeeper. The live Spores keep their keeper. */
const KEY = '0x' + randomBytes(32).toString('hex'), K = adresseDe(KEY).toLowerCase();
const code = await rpc('eth_getCode', [FAC, 'latest']);
const occ = code.split(OLD_KEEPER).length - 1;
await rpc('anvil_setCode', [FAC, code.split(OLD_KEEPER).join(K.slice(2))]);
console.log('factory KEEPER occurrences patched:', occ);
await rpc('anvil_setBalance', [K, hx(10n ** 18n)]);
for (const a of [PHIL, P1, P2]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, hx(10n ** 18n)]); }
const SETK = SELX('setKeeper(address)') + pad(K);
await asTx(PHIL, P1, SETK, 'Phil: Spore 1 setKeeper(fork key)');
await asTx(PHIL, P2, SETK, 'Phil: Spore 2 setKeeper(fork key)');
await asTx(P1, CHILD, SETK, 'parent body 1: child setKeeper(fork key) [co-owned: first agreement]');
await asTx(P2, CHILD, SETK, 'parent body 2: child setKeeper(fork key) [second agreement]');
console.log('  child keeper now', adr(await call(CHILD, spRead.keeper())), '(fork key', K + ')');

/* discovery is not under test (mainnet.base.org refuses wide getLogs through the fork): the keeper gets the three Spores' birth logs */
const BORN = { [P1]: head0 - 300000, [P2]: head0 - 300000, [CHILD]: 64756600 };
const rpcK = async (m, p) => {
  if (m !== 'eth_getLogs') return rpc(m, p);
  const q = p[0] || {}; const f = Number(BigInt(q.fromBlock || '0x0')), t = Number(BigInt(q.toBlock || '0x0'));
  if (String(q.address || '').toLowerCase() !== FAC) return [];
  const out = [];
  for (const s of [P1, P2]) if (f <= BORN[s] && BORN[s] <= t) out.push({ address: FAC, topics: [SP_TOPIC.Hatched, '0x' + pad(PHIL)], data: '0x' + pad(s) + pad(0), blockNumber: hx(BORN[s]) });
  if (f <= BORN[CHILD] && BORN[CHILD] <= t) out.push({ address: FAC, topics: [SP_TOPIC.Bred, '0x' + pad(P1), '0x' + pad(P2)], data: '0x' + pad(CHILD) + pad(0) + pad(0), blockNumber: hx(BORN[CHILD]) });
  return out;
};
const ks = creerKeeperSpore({ cle: KEY, factory: FAC, factoryBlock: head0 - 300001, usdc: USDC, keeperAttendu: K, chaine: 8453, rpc: rpcK, maintenant: () => Date.now(), fenetresParTour: 400, pasLogs: 500000 });

await show('before');
const sent = [];
/* ROUNDS (default 24) and DAYJUMP (default 1: a UTC day after round 12). DAYJUMP=0 keeps the pools fresh for the buy below: a vault refuses
 *   to trade when its pool's newest observation is older than 6 h (AgentVault MAX_OBS_AGE: StalePool), and nobody swaps on a fork */
const ROUNDS = Number(process.env.ROUNDS || 24), DAYJUMP = process.env.DAYJUMP !== '0';
for (let r = 1; r <= ROUNDS; r++) {
  const res = await ks.tour();
  if (res && res.fait) {
    let rc = null; for (let k = 0; k < 20 && !rc; k++) { rc = await rpc('eth_getTransactionReceipt', [res.hash]); if (!rc) await mine1(); }
    sent.push(res.quoi);
    console.log(`  KEEPER round ${r}: ${rc && rc.status === '0x1' ? 'MINED OK' : 'FAILED'}: ${res.quoi.slice(0, 190)}`);
  } else console.log(`  KEEPER round ${r}: nothing sent (${res && res.pourquoi})`);
  await rpc('evm_increaseTime', [130]); await mine1();
  if (r === 12 && DAYJUMP) { console.log('  ... a UTC day later (pull counter resets)'); await rpc('evm_increaseTime', [86400]); await mine1(); }
}
const e = ks.etat(); console.log('  keeper counters', JSON.stringify(e.compteurs), '| errors', JSON.stringify(e.erreurs.map((x) => String(x.t).slice(0, 140))), '| refusals', JSON.stringify(e.refus.map((x) => x.t.slice(0, 140))));
const corps = ks.corps().find((c) => c.address.toLowerCase() === CHILD);
console.log('  keeper says: child stage', corps && corps.stage, '| isChild', corps && corps.isChild, '| bornAt', corps && corps.bornAt);
console.log('  feed kinds', JSON.stringify(ks.historique().map((h) => h.kind + (h.amount ? ' ' + h.amount : '') + (h.to ? ' -> ' + h.to.slice(0, 8) : ''))));
const after = await show('after keeper');

/* 3. a kept vault buys: the amount its HOLD rule spends (agent-vault.js: usdc - base x keepBps; at least 1 USDC under 2 USDC), sent by the
 *   fork keeper key (impersonated: the rehearsal is about the vault, the vault keeper's own code is not run here) */
await rpc('anvil_impersonateAccount', [K]);
const keepBps = BigInt(genome(dna).cashReserveBps);
for (const x of after.vs.filter((v) => v.usdcBalance >= 1000000n)) {
  const kp = (x.base * keepBps) / 10000n; let spend = x.usdcBalance > kp ? x.usdcBalance - kp : 0n;
  if (spend < 1000000n && x.usdcBalance >= 1000000n && x.usdcBalance < 2000000n) spend = 1000000n;
  const ts = Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
  console.log(`  vault ${x.i}: holds ${usd(x.usdcBalance)}, base ${usd(x.base)}, its rule spends ${usd(spend)} (reserve ${keepBps} bps); nextTradeAt ${x.nextTradeAt} now ${ts}`);
  if (BigInt(ts) < BigInt(x.nextTradeAt)) { await rpc('evm_increaseTime', [Number(BigInt(x.nextTradeAt) - BigInt(ts)) + 5]); await mine1(); }
  const ts2 = Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
  const okBuy = await asTx(K, x.v, tradeData(true, spend, 1n, ts2 + 300), `vault ${x.i}: BUY ${usd(spend)} USDC`);
  const s1 = decodeState(await call(x.v, '0x' + SP_SEL.state.replace(/^0x/, '')));
  console.log(`     after buy: usdc ${usd(s1.usdcBalance)} stock ${s1.stockBalance} value ${usd(s1.valueAtTwap)} priced ${s1.priced} trades ${s1.tradeCount} nextReverseAt ${s1.nextReverseAt}`);
  if (!okBuy) continue;
  const t3 = Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
  const waitS = Math.max(Number(s1.nextReverseAt), Number(s1.nextTradeAt)) - t3 + 5;
  if (waitS > 0) { await rpc('evm_increaseTime', [waitS]); await mine1(); }
  const t4 = Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
  const stockValue = s1.valueAtTwap - s1.usdcBalance;
  await asTx(K, x.v, tradeData(false, s1.stockBalance, 1n, t4 + 300), `vault ${x.i}: SELL all its stock back (worth ${usd(stockValue)} at TWAP)`);
  const s2 = decodeState(await call(x.v, '0x' + SP_SEL.state.replace(/^0x/, '')));
  console.log(`     after sell: usdc ${usd(s2.usdcBalance)} stock ${s2.stockBalance} trades ${s2.tradeCount} | round trip ${usd(s2.usdcBalance)} vs ${usd(x.usdcBalance)} before`);
}
console.log('stage now (pure, from the keeper read):', corps ? corps.stage : '?');
process.exit(0);
