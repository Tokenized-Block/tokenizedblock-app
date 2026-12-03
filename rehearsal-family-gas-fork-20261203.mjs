/* REHEARSAL 2026-12-03, LOCAL base-anvil fork only: the kit of deployer-family-gas.html, what the page signs (fund, withdraw), and one whole round of
 *   family-gas.js with a REAL signature, by a throwaway test key, on the same code whose keeper is that test key (the live key is never here).
 *   Run: node rehearsal-family-gas-fork-20261203.mjs http://127.0.0.1:9645
 *   DOES NOT PROVE: a wallet prompt, the live keeper's own round. */
import { FAMILY_GAS_KIT as K } from './family-gas-kit.js';
import { createFamilyGas, fgSel, chargeData } from './family-gas.js';
import { fundCall, withdrawCall, ALL } from './family-gas-panel.js';
import { createSporeGas } from './spore-gas.js';
import { adresseCreate2, CREATE2_PROXY } from './pack-v3.js';
import { keccak256Hex } from './keccak.js';
import { adresseDe } from './signeur-secp256k1.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9645'; let id = 0, ok = 0, ko = 0;
const rpc = async (method, params = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (r.error) throw new Error(r.error.message); return r.result; };
try { await rpc('anvil_nodeInfo'); } catch (_) { console.log('not an anvil fork: refused'); process.exit(2); }
const t = (m, c, d = '') => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m + (d !== '' ? '  -- ' + d : '')); };
const low = (x) => String(x).toLowerCase(), ME = '0x00000000000000000000000000000000000d3a19', KEY = '0x' + '1'.repeat(64), TK = low(adresseDe(KEY)), pad = (a) => low(a).slice(2).padStart(64, '0');
const wait = async (h) => { let r = null; for (let i = 0; i < 40 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine'); } return r; };
const tx = async (from, c) => wait(await rpc('eth_sendTransaction', [{ from, value: '0x0', gas: '0x1e8480', ...c }]));
for (const a of [ME, K.keeper, TK]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, '0xde0b6b3a7640000']); }
const r1 = await tx(ME, { to: K.deployer, data: K.createData }); t('created under the gas cap', r1.status === '0x1' && BigInt(r1.gasUsed) < BigInt(K.gasCap), Number(r1.gasUsed) + ' gas');
t('its whole code is the one the page and the server expect', low(await rpc('eth_getCode', [K.address, 'latest'])) === low(K.runtime));
const word = async (to, d) => BigInt(await rpc('eth_call', [{ to, data: d }, 'latest'])), E = 10n ** 15n;
t('its keeper is the live keeper', (await word(K.address, fgSel.KEEPER)) === BigInt(K.keeper));
t('the page: Add gas', (await tx(ME, fundCall(ME, E))).status === '0x1' && (await word(K.address, fgSel.balanceOf + pad(ME))) === E);
t('a plain send is refused', await rpc('eth_call', [{ from: ME, to: K.address, value: '0x1' }, 'latest']).then(() => false, () => true));
t('another key cannot charge', await rpc('eth_call', [{ from: TK, to: K.address, data: chargeData([[ME, 1n]]) }, 'latest']).then(() => false, () => true));
const k0 = BigInt(await rpc('eth_getBalance', [K.keeper, 'latest'])), rc = await tx(K.keeper, { to: K.address, data: chargeData([[ME, E / 10n]]) });
t('the keeper takes what is owed, to itself', rc.status === '0x1' && BigInt(await rpc('eth_getBalance', [K.keeper, 'latest'])) + BigInt(rc.gasUsed) * BigInt(rc.effectiveGasPrice) + BigInt(rc.l1Fee || 0) - k0 === E / 10n, Number(rc.gasUsed) + ' gas');
t('the page: Take it back', (await tx(ME, withdrawCall(ME, ALL))).status === '0x1' && (await word(K.address, fgSel.balanceOf + pad(ME))) === 0n);
/* the same code with the test key as keeper: a whole round of the module */
const sw = (h) => low(h).split(pad(K.keeper)).join(pad(TK)), cd = sw(K.createData), kit = { address: low(adresseCreate2(CREATE2_PROXY, '0x' + '0'.repeat(64), keccak256Hex(Buffer.from(cd.slice(66), 'hex')))), runtime: sw(K.runtime) };
t('the twin is created', (await tx(ME, { to: K.deployer, data: cd })).status === '0x1' && low(await rpc('eth_getCode', [kit.address, 'latest'])) === kit.runtime);
await tx(ME, { ...fundCall(ME, E), to: kit.address });
let disk = null, F = null; const L = createSporeGas({ read: () => disk, write: (x) => { disk = JSON.parse(JSON.stringify(x)); }, tank: (p) => F.tank(p) });
F = createFamilyGas({ kit, key: KEY, rpc, ledger: () => L }); await F.round(); const a = await F.account(ME);
t('on by itself; the page reads the reserve', F.state().state === 'ON' && a.live && a.balanceWei === String(E) && a.capWei === String(E / 2n), JSON.stringify(F.state().errors));
for (let i = 0; i < 4; i++) L.spend({ body: null, family: ME, kind: 'trade', wei: 10n ** 13n }); t('4 trades of an agent with no Spore: on the reserve', L.tankOwed(ME) === 4n * 10n ** 13n && L.starterLeft(ME) === 3n * 10n ** 14n);
const s = await F.round(); await rpc('evm_mine'); const q = await F.round();
t('signed, sent, read: paid in full, once', s === 'sent' && q === 'read' && L.tankOwed(ME) === 0n && (await word(kit.address, fgSel.balanceOf + pad(ME))) === E - 4n * 10n ** 13n, s + ' ' + q + ' ' + JSON.stringify(F.state()));
t('nothing more to send', (await F.round()) === null);
console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
