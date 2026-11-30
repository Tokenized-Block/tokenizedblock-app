/* REHEARSAL on a local Base fork (anvil): the REAL spore-keeper.js drives the DEPLOYED v1.5 factory bytecode through a whole solo cycle.
 *   Only change to the chain: the factory's KEEPER immutable (6 occurrences in its runtime code) is swapped for a throwaway key made here,
 *   which exists only on this fork. Owner actions (hatch, setSolo, topUp) are sent by an impersonated test address. No mainnet anything.
 *   NE PROUVE PAS: mainnet gas / nonce races; the keeper's server wiring (rpcServeur, locks); a real hour of price action (time is warped). */
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const W = new URL('./', import.meta.url).href;
const { creerKeeperSpore } = await import(W + 'spore-keeper.js');
const { adresseDe } = await import(W + 'signeur-secp256k1.js');
const { spData, SP_SEL } = await import(W + 'spore.js');

const RPC = process.env.FORK || 'http://127.0.0.1:8615';
const FAC = '0x64cef0ef5a500439ac59d99a04d14dbbc9db4ef4', FAC_BLOCK = 64289662;
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', OLD_KEEPER = '1f0eb43b99272e78de0077ff0e38787d6c2bd23c';
let id = 0;
async function rpc(method, params = []) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const j = await r.json(); if (j.error) { const e = new Error(j.error.message || 'rpc error'); e.data = j.error.data; throw e; } return j.result;
}
const hx = (n) => '0x' + BigInt(n).toString(16);
const word = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };
const pad = (a) => a.replace(/^0x/, '').toLowerCase().padStart(64, '0');
async function chainNow() { const b = await rpc('eth_getBlockByNumber', ['latest', false]); return Number(BigInt(b.timestamp)); }
async function warp(s) { await rpc('evm_increaseTime', [s]); await rpc('anvil_mine', [hx(1)]); }
async function asOwner(to, data, label) {
  const h = await rpc('eth_sendTransaction', [{ from: OWNER, to, data, gas: hx(12_000_000) }]);
  let rc = null;
  for (let i = 0; i < 20 && !rc; i++) { rc = await rpc('eth_getTransactionReceipt', [h]); if (!rc) { await rpc('anvil_mine', [hx(1)]); await new Promise((ok) => setTimeout(ok, 300)); } }
  console.log('  owner:', label, rc && rc.status === '0x1' ? 'OK' : 'FAILED ' + (rc && rc.status));
  if (!rc || rc.status !== '0x1') throw new Error(label + ' failed');
  return rc;
}

/* 1. the throwaway keeper key, and the factory's KEEPER immutable swapped for it (runtime code only, same length) */
const KEY = '0x' + randomBytes(32).toString('hex'), KADR = adresseDe(KEY).toLowerCase();
const code = await rpc('eth_getCode', [FAC, 'latest']);
const n = code.split(OLD_KEEPER).length - 1;
if (n !== 6) throw new Error('expected 6 KEEPER occurrences, found ' + n);
await rpc('anvil_setCode', [FAC, code.split(OLD_KEEPER).join(KADR.slice(2))]);
const kRead = '0x' + (await rpc('eth_call', [{ to: FAC, data: SP_SEL.KEEPER }, 'latest'])).slice(26);
console.log('factory KEEPER on the fork now', kRead === KADR ? 'the throwaway key (ok)' : 'WRONG ' + kRead);
await rpc('anvil_setBalance', [KADR, hx(10n ** 18n)]);

/* 2. an owner with 100 USDC (FiatToken balances = slot 9) */
const OWNER = '0x' + randomBytes(20).toString('hex');
await rpc('anvil_impersonateAccount', [OWNER]); await rpc('anvil_setBalance', [OWNER, hx(10n ** 18n)]);
const slot = execFileSync(process.env.HOME + '/.foundry/bin/cast', ['index', 'address', OWNER, '9']).toString().trim();
await rpc('anvil_setStorageAt', [USDC, slot, '0x' + (100_000_000n).toString(16).padStart(64, '0')]);
console.log('owner USDC', Number(word(await rpc('eth_call', [{ to: USDC, data: SP_SEL.balanceOf + pad(OWNER) }, 'latest']))) / 1e6);

/* 3. hatch 30 USDC (owner signs) */
await asOwner(USDC, spData.approve(FAC, 30_000_000n), 'approve 30 USDC');
/* the keeper scans Hatched from here: a fork forwards older eth_getLogs to the public node (429 / 413); prod reads its own node */
const SCAN_FROM = Number(await rpc('eth_blockNumber'));
const rcH = await asOwner(FAC, spData.hatchAmount(30_000_000n), 'hatch 30 USDC');
const lg = rcH.logs.find((l) => l.address.toLowerCase() === FAC);
const BODY = '0x' + lg.data.slice(26, 66);
console.log('  Spore body', BODY);
await rpc('anvil_mine', [hx(3)]);

/* 4. the REAL keeper: same code as prod, the fork as its node, chain time as its clock */
let nowMs = (await chainNow()) * 1000;
const k = creerKeeperSpore({ cle: KEY, factory: FAC, factoryBlock: SCAN_FROM, usdc: USDC, keeperAttendu: KADR, chaine: 8453, rpc,
  journal: (t) => console.log('    [keeper]', String(t).slice(0, 200)), maintenant: () => nowMs, fenetresParTour: 2 });
console.log('keeper', k.etat().etat);
const r0 = await rpc('eth_blockNumber'); console.log('fork head', Number(r0));
async function rounds(nr, label) {
  for (let i = 0; i < nr; i++) {
    nowMs = (await chainNow()) * 1000;
    const r = await k.tour();
    const e = k.etat();
    const d = e.dernier ? e.dernier.kind + ' ' + (e.dernier.corps || '').slice(0, 10) : '-';
    console.log(`  ${label} round ${i + 1}: fait=${r && r.fait} ${r && r.pourquoi ? '(' + String(r.pourquoi).slice(0, 90) + ')' : ''} last=${d} sent=${e.compteurs.envois} incl=${e.compteurs.inclus} reverts=${e.compteurs.reverts} refus=${e.compteurs.refusSimulation}`);
    await rpc('anvil_mine', [hx(1)]);
  }
}
/* scan the Hatched window first (the fork head is ~2,700 blocks past the factory block) */
await rounds(10, 'reveal/grow');
const body = (k.corps() || []).find((c) => c.address === BODY.toLowerCase());
console.log('body as read:', body ? JSON.stringify({ revealed: body.revealed, vaults: (body.vaults || []).length, picks: body.picks && body.picks.length }) : 'NOT FOUND');

/* 5. owner: solo on (1.30 / 3.90), 5 USDC in the bet pot */
await asOwner(BODY, spData.setSolo(1_300_000n, 3_900_000n), 'setSolo 1.30 / 3.90');
/* NOPOT=1 (2026-11-30, Start it free): the owner adds NOTHING; the keeper must fill the pot from the Spore's own idle vault USDC */
if (process.env.NOPOT !== '1') {
  await asOwner(USDC, spData.approve(BODY, 5_000_000n), 'approve 5 USDC');
  await asOwner(BODY, spData.topUp(5_000_000n), 'topUp 5 USDC');
} else console.log('  owner: no topUp (NOPOT=1), body cash', Number(word(await rpc('eth_call', [{ to: USDC, data: SP_SEL.balanceOf + pad(BODY) }, 'latest']))) / 1e6);
await rounds(process.env.NOPOT === '1' ? 6 : 4, 'solo open/buy');
const desk = '0x' + (await rpc('eth_call', [{ to: BODY, data: SP_SEL.soloDesk }, 'latest'])).slice(26);
console.log('desk', desk, 'today', Number(word(await rpc('eth_call', [{ to: desk, data: SP_SEL.today }, 'latest']))) / 1e6, 'USDC bet today');

/* 5b. BRAKE=1: the owner pulls the brake while the solo bet HOLDS stock; everything must reach the owner, then the keeper stays quiet */
if (process.env.BRAKE === '1') {
  const vaults = [];
  for (let i = 0; i < 11; i++) { try { const v = await rpc('eth_call', [{ to: desk, data: SP_SEL.deskVaults + i.toString(16).padStart(64, '0') }, 'latest']); vaults.push('0x' + v.slice(26)); } catch (_) { break; } }
  const holdingV = []; for (const v of vaults) { const h = word(await rpc('eth_call', [{ to: desk, data: SP_SEL.holding + pad(v) }, 'latest'])); if (h === 1n) holdingV.push(v); }
  console.log('BRAKE: desk vaults', vaults.length, 'holding', holdingV.length);
  const u0 = word(await rpc('eth_call', [{ to: USDC, data: SP_SEL.balanceOf + pad(OWNER) }, 'latest']));
  await asOwner(BODY, spData.withdrawAll(), 'withdrawAll (the brake)');
  const u1 = word(await rpc('eth_call', [{ to: USDC, data: SP_SEL.balanceOf + pad(OWNER) }, 'latest']));
  console.log('  owner got back USDC', Number(u1 - u0) / 1e6);
  const r7 = '0x' + (await rpc('eth_call', [{ to: BODY, data: SP_SEL.R7 }, 'latest'])).slice(26);
  for (let i = 0; i < 11; i++) {
    const p = await rpc('eth_call', [{ to: r7, data: SP_SEL.pairAt + i.toString(16).padStart(64, '0') }, 'latest']); const st = '0x' + p.slice(26, 66);
    const bo = word(await rpc('eth_call', [{ to: st, data: SP_SEL.balanceOf + pad(OWNER) }, 'latest'])), bb = word(await rpc('eth_call', [{ to: st, data: SP_SEL.balanceOf + pad(BODY) }, 'latest'])), bd = word(await rpc('eth_call', [{ to: st, data: SP_SEL.balanceOf + pad(desk) }, 'latest']));
    if (bo || bb || bd) console.log('  stock pair', i, 'owner', String(bo), 'body', String(bb), 'desk', String(bd));
  }
  let resteU = 0n; for (const a of [BODY, desk, ...vaults]) resteU += word(await rpc('eth_call', [{ to: USDC, data: SP_SEL.balanceOf + pad(a) }, 'latest'])) || 0n;
  console.log('  USDC left in body + desk + solo vaults', Number(resteU) / 1e6, '| perDay now', String(word(await rpc('eth_call', [{ to: desk, data: SP_SEL.perDay }, 'latest']))));
  await warp(3605);
  await rounds(4, 'after brake');
  console.log('keeper final', JSON.stringify(k.etat().compteurs), 'errors', JSON.stringify(k.etat().erreurs.map((x) => x.t.slice(0, 120))));
  process.exit(0);
}
/* 6. one hour later: the keeper sells and closes */
await warp(3605);
await rounds(4, 'after 1 h');
const cash = word(await rpc('eth_call', [{ to: USDC, data: SP_SEL.balanceOf + pad(BODY) }, 'latest']));
console.log('body USDC cash after the cycle', Number(cash) / 1e6);
console.log('keeper final', JSON.stringify(k.etat().compteurs), 'errors', JSON.stringify(k.etat().erreurs.map((x) => x.t.slice(0, 120))));
