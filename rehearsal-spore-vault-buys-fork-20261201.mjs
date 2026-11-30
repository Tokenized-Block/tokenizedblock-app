/* REHEARSAL: do a Spore's stock vaults really BUY their stocks? On a local Base fork (anvil, manual mining), the DEPLOYED v1.5 Spore factory
 *   (KEEPER immutable swapped for a fork-only key, as in rehearsal-spore-keeper-fork), the REAL spore-keeper.js (reveal + grow), then the
 *   REAL keeper-agentvault.js on the Spores' R7 factory (index from a local block, strategie = the Spore keeper's regleVault = the HOLD rule
 *   from its genome), market lines from the live /api/trending mapped exactly like serveur-web.js marcheAgentVault().
 *   PASS = every vault of the Spore holds stock after the rounds. Run: FORK=http://127.0.0.1:PORT node rehearsal-spore-vault-buys-fork-20261201.mjs
 *   NE PROUVE PAS: mainnet gas / timing; the live market 1 to 2 min older than the fork's pools; the 24 h hold-and-sell rule (time not warped). */
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const W = new URL('./', import.meta.url).href;
const { creerKeeperSpore } = await import(W + 'spore-keeper.js');
const { creerKeeperAgentVault, creerIndexAgentVault } = await import(W + 'keeper-agentvault.js');
const { adresseDe } = await import(W + 'signeur-secp256k1.js');
const { spData, SP_SEL } = await import(W + 'spore.js');
const { R7_CL2_KIT } = await import(W + 'r7-cl2-kit.js');

const RPC = process.env.FORK || 'http://127.0.0.1:8626';
const FAC = '0x64cef0ef5a500439ac59d99a04d14dbbc9db4ef4', USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', OLD_KEEPER = '1f0eb43b99272e78de0077ff0e38787d6c2bd23c';
let id = 0;
async function rpc(method, params = []) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const j = await r.json(); if (j.error) { const e = new Error(j.error.message || 'rpc error'); e.data = j.error.data; throw e; } return j.result;
}
const hx = (n) => '0x' + BigInt(n).toString(16);
const pad = (a) => a.replace(/^0x/, '').toLowerCase().padStart(64, '0');
const word = (h) => { const m = String(h || '').replace(/^0x/, '').slice(0, 64); return m.length === 64 ? BigInt('0x' + m) : null; };
const chainNow = async () => Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
async function send(from, to, data, label) {
  const h = await rpc('eth_sendTransaction', [{ from, to, data, gas: hx(12_000_000) }]);
  let rc = null; for (let i = 0; i < 20 && !rc; i++) { rc = await rpc('eth_getTransactionReceipt', [h]); if (!rc) { await rpc('anvil_mine', [hx(1)]); await new Promise((o) => setTimeout(o, 300)); } }
  console.log('  ' + label, rc && rc.status === '0x1' ? 'OK' : 'FAILED'); if (!rc || rc.status !== '0x1') throw new Error(label + ' failed'); return rc;
}

const KEY = '0x' + randomBytes(32).toString('hex'), KADR = adresseDe(KEY).toLowerCase();
const code = await rpc('eth_getCode', [FAC, 'latest']);
if (code.split(OLD_KEEPER).length - 1 !== 6) throw new Error('KEEPER occurrences != 6 (a used fork? start a fresh one)');
await rpc('anvil_setCode', [FAC, code.split(OLD_KEEPER).join(KADR.slice(2))]);
await rpc('anvil_setBalance', [KADR, hx(10n ** 18n)]);
/* the Spores' R7 factory has its OWN KEEPER immutable (the trading key of every vault it makes): swapped the same way, BEFORE any vault is born */
const R7F0 = '0x443c4486340d2025bdf4d00cf9866ae259126daa';
const code7 = await rpc('eth_getCode', [R7F0, 'latest']), n7 = code7.split(OLD_KEEPER).length - 1;
console.log('R7 factory: KEEPER occurrences in its runtime code', n7);
if (n7 < 1) throw new Error('the R7 factory code does not name the keeper');
await rpc('anvil_setCode', [R7F0, code7.split(OLD_KEEPER).join(KADR.slice(2))]);
const O ='0x' + randomBytes(20).toString('hex');
await rpc('anvil_impersonateAccount', [O]); await rpc('anvil_setBalance', [O, hx(10n ** 18n)]);
const slot = execFileSync(process.env.HOME + '/.foundry/bin/cast', ['index', 'address', O, '9']).toString().trim();
await rpc('anvil_setStorageAt', [USDC, slot, '0x' + (50_000_000n).toString(16).padStart(64, '0')]);
await rpc('anvil_mine', [hx(1)]);
const SCAN_FROM = Number(await rpc('eth_blockNumber'));
await send(O, USDC, spData.approve(FAC, 15_000_000n), 'owner approve 15');
const rc = await send(O, FAC, spData.hatchAmount(15_000_000n), 'owner hatch 15');
const BODY = '0x' + rc.logs.find((l) => l.address.toLowerCase() === FAC).data.slice(26, 66);
const R7F = '0x' + (await rpc('eth_call', [{ to: BODY, data: SP_SEL.R7 }, 'latest'])).slice(26);
console.log('Spore', BODY, '| its R7 factory', R7F);
await rpc('anvil_mine', [hx(3)]);

let nowS = await chainNow();
const ks = creerKeeperSpore({ cle: KEY, factory: FAC, factoryBlock: SCAN_FROM, usdc: USDC, keeperAttendu: KADR, chaine: 8453, rpc, maintenant: () => nowS * 1000, fenetresParTour: 2 });
for (let i = 0; i < 14; i++) { nowS = await chainNow(); await ks.tour(); await rpc('anvil_mine', [hx(1)]); }
const body = (ks.corps() || []).find((c) => c.address === BODY.toLowerCase());
console.log('grown', body && body.grown, 'of', body && body.picks.length, '| vaults', body && body.vaults.length);

/* the market, like serveur-web.js marcheAgentVault() */
const tr = await (await fetch('https://tokenizedblock.space/api/trending', { headers: { 'x-ms-monitor': '1' } })).json();
const lignes = tr.lignes.filter((l) => l && /^0x[0-9a-fA-F]{40}$/.test(String(l.adr || '')) && Number(l.prixUsd) > 0)
  .map((l) => ({ adr: String(l.adr).toLowerCase(), sym: l.sym || null, prix: Number(l.prixUsd), vol24: Number(l.volume24hUsd) || 0, ch1: Number(l.change1h) || 0, ch24: Number(l.change24h) || 0,
    liq: l.liquiditePapier ? 0 : (Number(l.liquiditeUsd) || 0), agent: l.emetteur !== true }));
const achetables = new Set(R7_CL2_KIT.pairs.map((p) => String(p.stock).toLowerCase()));
console.log('market lines', lignes.length, '| buyable on this R7 factory', achetables.size);

const index = creerIndexAgentVault({ factory: R7F, factoryBlock: SCAN_FROM, pas: 999, fenetresParTour: 40 });
/* measured, not assumed: every gas estimate the vault keeper asks for (its cap is gasMaxParTx, the tx gets estimate x 1.2) */
const estimes = [];
const rpcV = async (m, p) => { const r = await rpc(m, p); if (m === 'eth_estimateGas') estimes.push(Number(BigInt(r))); return r; };
const kv = creerKeeperAgentVault({ cle: KEY, factory: R7F, index, chainId: 8453, rpc: rpcV, bornes: process.env.GASCAP ? { gasMaxParTx: BigInt(process.env.GASCAP) } : {}, marche: async () => ({ lignes, achetables }), strategie: (a) => ks.regleVault(a),
  maintenant: () => nowS * 1000, journal: (t) => console.log('    [vault-keeper]', String(t).slice(0, 170)) });
for (let i = 0; i < 12; i++) { nowS = await chainNow(); const r = await kv.tour(); if (i < 3 || (r && r.fait)) console.log('  vault round', i + 1, r && r.fait, r && r.pourquoi ? String(r.pourquoi).slice(0, 120) : ''); await rpc('anvil_mine', [hx(1)]); await rpc('evm_increaseTime', [65]); }

let held = 0;
for (const v of body.vaults) {
  const st = '0x' + (await rpc('eth_call', [{ to: v.address, data: SP_SEL.STOCK }, 'latest'])).slice(26);
  const sb = word(await rpc('eth_call', [{ to: st, data: SP_SEL.balanceOf + pad(v.address) }, 'latest'])), ub = word(await rpc('eth_call', [{ to: USDC, data: SP_SEL.balanceOf + pad(v.address) }, 'latest']));
  if (sb > 0n) held++;
  console.log('  vault', v.address.slice(0, 10), 'stock', String(sb), '| USDC', Number(ub) / 1e6);
}
console.log('gas estimates of the vault trades', estimes.join(', '), '| x1.2 max', Math.max(0, ...estimes) * 1.2);
console.log('keeper', JSON.stringify(kv.etat().compteurs), 'errors', JSON.stringify((kv.etat().erreurs || []).map((x) => String(x.t || x).slice(0, 120))));
console.log(held === body.vaults.length ? 'PASS: every vault bought its stock' : 'FAIL: ' + held + ' of ' + body.vaults.length + ' vaults hold stock');
/* PHASE 2 (2026-12-01): Start it FREE (setSolo only, no USDC added) AFTER the vaults bought: the pot must refill from their cash reserve */
const g = (ks.corps() || []).find((c) => c.address === BODY.toLowerCase());
console.log('cash reserve of this Spore', g && g.genome && g.genome.cashReserveBps, 'bps');
await send(O, BODY, spData.setSolo(1_300_000n, 3_900_000n), 'owner Start it (setSolo 1.30 / 3.90, no USDC)');
const kinds = [];
for (let i = 0; i < 8; i++) { nowS = await chainNow(); await ks.tour(); const d = ks.etat().dernier; if (d && kinds[kinds.length - 1] !== d.kind + ' ' + d.hash) kinds.push(d.kind + ' ' + d.hash); await rpc('anvil_mine', [hx(1)]); await kv.tour(); await rpc('anvil_mine', [hx(1)]); }
const seq = kinds.map((k) => k.split(' ')[0]);
console.log('spore keeper after Start it:', seq.join(' -> '));
const ok2 = seq.includes('pull') && seq.includes('soloFund');
console.log(ok2 ? 'PASS 2: the pot refilled from the reserve and a solo bet opened' : 'FAIL 2: no pull + solo bet after Start it');
process.exit(held === body.vaults.length && ok2 ? 0 : 1);
