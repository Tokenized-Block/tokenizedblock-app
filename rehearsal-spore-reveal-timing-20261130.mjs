/* REHEARSAL of the DNA reveal against REAL block timing: an anvil fork mining a block every 0.2 s (base-anvil --block-time 0.2, like Base),
 *   the DEPLOYED v1.5 factory (KEEPER immutable swapped for a fork-only key, as in rehearsal-spore-keeper-fork), and the REAL keeper started
 *   with demarrer(): its own 120 s round and its own short rounds after a reveal, wall-clock time, nothing mined by hand.
 *   PASS = the DNA comes from a committed block: Revealed with at most 1 Recommitted (the first reveal after a 120 s round is late by design,
 *   it re-commits once; the short rounds must then reveal inside the 256-block window). FAIL = 2 Recommitted (the cap's fallback was used).
 *   Run: FORK=http://127.0.0.1:8622 node rehearsal-spore-reveal-timing-20261130.mjs   (fork started with --block-time 0.2)
 *   NE PROUVE PAS: mainnet inclusion delays (anvil includes at the next block), the server's other keepers sharing the key lock. */
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const W = new URL('./', import.meta.url).href;
const { creerKeeperSpore } = await import(W + 'spore-keeper.js');
const { adresseDe } = await import(W + 'signeur-secp256k1.js');
const { spData, SP_SEL } = await import(W + 'spore.js');

const RPC = process.env.FORK || 'http://127.0.0.1:8622';
const FAC = '0x64cef0ef5a500439ac59d99a04d14dbbc9db4ef4', USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', OLD_KEEPER = '1f0eb43b99272e78de0077ff0e38787d6c2bd23c';
const RECOMMITTED = '0xe50f90b5';
let id = 0;
async function rpc(method, params = []) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const j = await r.json(); if (j.error) { const e = new Error(j.error.message || 'rpc error'); e.data = j.error.data; throw e; } return j.result;
}
const hx = (n) => '0x' + BigInt(n).toString(16);
const sleep = (ms) => new Promise((o) => setTimeout(o, ms));
const head = async () => Number(await rpc('eth_blockNumber'));
async function send(from, to, data, label) {
  const h = await rpc('eth_sendTransaction', [{ from, to, data, gas: hx(12_000_000) }]);
  let rc = null; for (let i = 0; i < 100 && !rc; i++) { rc = await rpc('eth_getTransactionReceipt', [h]); if (!rc) await sleep(200); }
  console.log('  ' + label, rc && rc.status === '0x1' ? 'OK block ' + Number(rc.blockNumber) : 'FAILED');
  if (!rc || rc.status !== '0x1') throw new Error(label + ' failed');
  return rc;
}
const b0 = await head(); await sleep(2000); const b1 = await head();
console.log('fork pace', ((2000 / Math.max(1, b1 - b0)) / 1000).toFixed(2), 's a block');

const KEY = '0x' + randomBytes(32).toString('hex'), KADR = adresseDe(KEY).toLowerCase();
const code = await rpc('eth_getCode', [FAC, 'latest']);
if (code.split(OLD_KEEPER).length - 1 !== 6) throw new Error('KEEPER occurrences != 6 (a used fork? start a fresh one)');
await rpc('anvil_setCode', [FAC, code.split(OLD_KEEPER).join(KADR.slice(2))]);
await rpc('anvil_setBalance', [KADR, hx(10n ** 18n)]);
const O = '0x' + randomBytes(20).toString('hex');
await rpc('anvil_impersonateAccount', [O]); await rpc('anvil_setBalance', [O, hx(10n ** 18n)]);
const slot = execFileSync(process.env.HOME + '/.foundry/bin/cast', ['index', 'address', O, '9']).toString().trim();
await rpc('anvil_setStorageAt', [USDC, slot, '0x' + (50_000_000n).toString(16).padStart(64, '0')]);

const SCAN_FROM = await head();
/* the keeper runs exactly as in prod: demarrer(), its 120 s round, wall-clock time */
const k = creerKeeperSpore({ cle: KEY, factory: FAC, factoryBlock: SCAN_FROM, usdc: USDC, keeperAttendu: KADR, chaine: 8453, rpc,
  journal: (t) => console.log('    [keeper ' + new Date().toISOString().slice(11, 19) + ']', String(t).slice(0, 160)) });
k.demarrer();
await send(O, USDC, spData.approve(FAC, 15_000_000n), 'owner approve 15');
const rc = await send(O, FAC, spData.hatchAmount(15_000_000n), 'owner hatch 15');
const BODY = '0x' + rc.logs.find((l) => l.address.toLowerCase() === FAC).data.slice(26, 66);
console.log('Spore', BODY, 'hatched at block', Number(rc.blockNumber), new Date().toISOString().slice(11, 19));

let dna = 0n;
const t0 = Date.now();
while (Date.now() - t0 < 6 * 60 * 1000) {
  await sleep(3000);
  dna = BigInt(await rpc('eth_call', [{ to: BODY, data: SP_SEL.dna }, 'latest']));
  if (dna !== 0n) break;
}
k.arreter();
const logs = await rpc('eth_getLogs', [{ address: BODY, fromBlock: hx(Number(rc.blockNumber)), toBlock: 'latest' }]);
const recommits = logs.filter((l) => l.topics[0].startsWith(RECOMMITTED)).map((l) => Number(BigInt('0x' + l.data.slice(2, 66))));
console.log('DNA', dna === 0n ? 'NOT SET after 6 min' : '0x' + dna.toString(16).slice(0, 16) + '…', '| Recommitted', recommits.length, recommits.join(','), '| keeper', JSON.stringify(k.etat().compteurs));
console.log(dna !== 0n && recommits.length <= 1 ? 'PASS: the DNA comes from a committed block' : 'FAIL: ' + (dna === 0n ? 'no DNA' : 'the cap fallback was used'));
process.exit(dna !== 0n && recommits.length <= 1 ? 0 : 1);
