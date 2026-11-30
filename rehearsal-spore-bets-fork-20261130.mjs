/* REHEARSAL on a local Base fork (anvil): the REAL spore-keeper.js, the DEPLOYED v1.5 factory bytecode, TWO Spores in the live prediction
 *   game: bets set by their owners, a market opened by the sandbox keeper, the keeper's bets, settle, the keeper's claims.
 *   Same single chain change as rehearsal-spore-keeper-fork: the factory's KEEPER immutable is swapped for a fork-only key. The market is
 *   opened by impersonating the live sandbox keeper. Run: FORK=http://127.0.0.1:PORT node rehearsal-spore-bets-fork-20261130.mjs
 *   NE PROUVE PAS: a decided market (a frozen fork = no trades = DEAD_BAND / ONE_SIDED refund); mainnet gas; the server's market reader. */
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const W = new URL('./', import.meta.url).href;
const { creerKeeperSpore } = await import(W + 'spore-keeper.js');
const { adresseDe } = await import(W + 'signeur-secp256k1.js');
const { spData, SP_SEL } = await import(W + 'spore.js');
const P = await import(W + 'prediction.js');
const { keeperOpenData } = await import(W + 'prediction-keeper.js');

const RPC = process.env.FORK || 'http://127.0.0.1:8620';
const FAC = '0x64cef0ef5a500439ac59d99a04d14dbbc9db4ef4', USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const GAME = '0x2d61d09e1ea8bf9892c3ea038892348ffb6cc989', SANDBOX = '0x6eac7aadabe11e61581eb745330a1eef0e646ad9';
const OLD_KEEPER = '1f0eb43b99272e78de0077ff0e38787d6c2bd23c';
let id = 0;
async function rpc(method, params = []) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const j = await r.json(); if (j.error) { const e = new Error(j.error.message || 'rpc error'); e.data = j.error.data; throw e; } return j.result;
}
const hx = (n) => '0x' + BigInt(n).toString(16);
const word = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };
const pad = (a) => a.replace(/^0x/, '').toLowerCase().padStart(64, '0');
const bal = async (t, a) => word(await rpc('eth_call', [{ to: t, data: SP_SEL.balanceOf + pad(a) }, 'latest']));
async function chainNow() { return Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp)); }
async function send(from, to, data, label) {
  const h = await rpc('eth_sendTransaction', [{ from, to, data, gas: hx(12_000_000) }]);
  let rc = null;
  for (let i = 0; i < 20 && !rc; i++) { rc = await rpc('eth_getTransactionReceipt', [h]); if (!rc) { await rpc('anvil_mine', [hx(1)]); await new Promise((ok) => setTimeout(ok, 300)); } }
  console.log('  ' + label, rc && rc.status === '0x1' ? 'OK' : 'FAILED');
  if (!rc || rc.status !== '0x1') throw new Error(label + ' failed');
  return rc;
}
async function newOwner(usdc) {
  const o = '0x' + randomBytes(20).toString('hex');
  await rpc('anvil_impersonateAccount', [o]); await rpc('anvil_setBalance', [o, hx(10n ** 18n)]);
  const slot = execFileSync(process.env.HOME + '/.foundry/bin/cast', ['index', 'address', o, '9']).toString().trim();
  await rpc('anvil_setStorageAt', [USDC, slot, '0x' + BigInt(usdc).toString(16).padStart(64, '0')]);
  return o;
}

/* 1. the fork-only keeper key in the deployed factory */
const KEY = '0x' + randomBytes(32).toString('hex'), KADR = adresseDe(KEY).toLowerCase();
const code = await rpc('eth_getCode', [FAC, 'latest']);
if (code.split(OLD_KEEPER).length - 1 !== 6) throw new Error('KEEPER occurrences != 6 (a used fork? start a fresh one)');
await rpc('anvil_setCode', [FAC, code.split(OLD_KEEPER).join(KADR.slice(2))]);
await rpc('anvil_setBalance', [KADR, hx(10n ** 18n)]);

/* 2. two owners hatch 15 USDC each */
/* a LOCAL block first: logs from the fork block itself would be forwarded to the public node (429 / 413) */
await rpc('anvil_mine', [hx(1)]);
const SCAN_FROM = Number(await rpc('eth_blockNumber'));
const owners = [await newOwner(50_000_000n), await newOwner(50_000_000n)], bodies = [];
for (const [i, o] of owners.entries()) {
  await send(o, USDC, spData.approve(FAC, 15_000_000n), 'owner ' + i + ' approve 15');
  const rc = await send(o, FAC, spData.hatchAmount(15_000_000n), 'owner ' + i + ' hatch 15');
  bodies.push('0x' + rc.logs.find((l) => l.address.toLowerCase() === FAC).data.slice(26, 66));
}
console.log('Spores', bodies.join(' '));
await rpc('anvil_mine', [hx(3)]);

/* 3. the real keeper, with the game, a market reader (the app's own decoder) and the known stakes */
let nowS = await chainNow(), marketIds = [];
const marches = async () => {
  const out = [];
  for (const mid of marketIds) { const m = P.decodeMarket(await rpc('eth_call', [{ to: GAME, data: P.read.market(mid) }, 'latest']), mid); if (m && m.state === 1) out.push(P.marketRow(m, nowS)); }
  return out;
};
const mises = async () => marketIds.flatMap((mid) => bodies.map((b) => ({ id: mid, agent: b })));
const k = creerKeeperSpore({ cle: KEY, factory: FAC, factoryBlock: SCAN_FROM, usdc: USDC, keeperAttendu: KADR, chaine: 8453, rpc,
  jeuPrediction: GAME, marchesOuverts: marches, misesConnues: mises, journal: (t) => { if (!/done grow/.test(t)) console.log('    [keeper]', String(t).slice(0, 190)); }, maintenant: () => nowS * 1000, fenetresParTour: 2 });
async function rounds(n, label) {
  for (let i = 0; i < n; i++) { nowS = await chainNow(); await k.tour(); await rpc('anvil_mine', [hx(1)]); }
  const c = k.etat().compteurs; console.log(`  ${label}: sent ${c.envois} incl ${c.inclus} reverts ${c.reverts} refusSim ${c.refusSimulation}`);
}
await rounds(14, 'reveal + grow both');

/* 4. owners: bets on (0.10 / 0.50 a day), 2 USDC each in the bet pot */
for (const [i, o] of owners.entries()) {
  await send(o, bodies[i], spData.setBetting(100_000n, 500_000n), 'owner ' + i + ' setBetting 0.10 / 0.50');
  await send(o, USDC, spData.approve(bodies[i], 2_000_000n), 'owner ' + i + ' approve 2');
  await send(o, bodies[i], spData.topUp(2_000_000n), 'owner ' + i + ' topUp 2');
}
/* 5. a market opened by the LIVE sandbox keeper (impersonated): asset 0, hourly, ending 3 h from now */
const end = (Math.floor((await chainNow()) / 3600) + 3) * 3600;
await rpc('anvil_impersonateAccount', ['0x' + OLD_KEEPER]); await rpc('anvil_setBalance', ['0x' + OLD_KEEPER, hx(10n ** 18n)]);
const before = word(await rpc('eth_call', [{ to: GAME, data: P.SEL.marketCount }, 'latest']));
await send('0x' + OLD_KEEPER, SANDBOX, keeperOpenData(0, 0, end), 'sandbox keeper opens a market on asset 0');
const after = word(await rpc('eth_call', [{ to: GAME, data: P.SEL.marketCount }, 'latest']));
for (let x = before; x < after; x++) marketIds.push(Number(x));   /* ids are 0-based: marketCount 246 -> 247 = market #246 */
console.log('market ids', marketIds.join(','), 'count', String(before), '->', String(after));
await rounds(4, 'bets');
for (const mid of marketIds) { const m = P.decodeMarket(await rpc('eth_call', [{ to: GAME, data: P.read.market(mid) }, 'latest']), mid); console.log('  market', mid, 'pot YES', String(m.pot[0]), 'NO', String(m.pot[1])); }

/* 6. past the end (inside GRACE): anyone settles; the keeper claims for each Spore */
const cash0 = await Promise.all(bodies.map((b) => bal(USDC, b)));
await rpc('evm_setNextBlockTimestamp', [hx(end + 60)]); await rpc('anvil_mine', [hx(1)]);
const stranger = await newOwner(0n);
for (const mid of marketIds) {
  try { await send(stranger, GAME, P.data.settle(mid), 'stranger settles market ' + mid); }
  catch (_) { console.log('  settle refused (see why below)'); }
  const m = P.decodeMarket(await rpc('eth_call', [{ to: GAME, data: P.read.market(mid) }, 'latest']), mid);
  console.log('  market', mid, 'state', P.STATE[m.state], 'outcome/why', m.outcome, P.WHY[m.outcome] || '');
}
await rounds(4, 'claims');
const cash1 = await Promise.all(bodies.map((b) => bal(USDC, b)));
bodies.forEach((b, i) => console.log('  Spore', i, 'cash before claims', Number(cash0[i]) / 1e6, 'after', Number(cash1[i]) / 1e6));
console.log('keeper final', JSON.stringify(k.etat().compteurs), 'errors', JSON.stringify(k.etat().erreurs.map((x) => x.t.slice(0, 140))));
