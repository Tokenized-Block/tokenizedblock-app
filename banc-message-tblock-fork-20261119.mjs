/* banc-message-tblock-fork-20261119.mjs — A PAID MESSAGE IN TBLOCK, EXECUTED ON A BASE FORK (Phil 2026-11-19: pay messages in TBLOCK).
 * Proves: the app's own plan (planMessagePaye, devise TBLOCK) is one TBLOCK.transfer(fee wallet, 15,000 TBLOCK) with the message after
 *   the calldata; the REAL TBLOCK (B20) executes it (status 1); the fee wallet receives exactly the fee; the message reads back from the
 *   transaction (messageDepuisTransfert), and a 999 TBLOCK transfer is not read as a message.
 * Bounds: a base-anvil fork, an impersonated sender funded from the v4 PoolManager (fork only, no key). Not a real wallet, not the screen.
 * Usage: node banc-message-tblock-fork-20261119.mjs [http://127.0.0.1:9562] */
import * as M from './messagerie-blocks.js';
import * as F from './frais-creation.js';
import { readFileSync } from 'node:fs';
import { selecteur } from './keccak.js';
const U = /^https?:/.test(process.argv[2] || '') ? process.argv[2] : 'http://127.0.0.1:9562';
let id = 0, ok = 0, ko = 0;
const rpc = async (m, p = []) => { const r = await (await fetch(U, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: m, params: p }) })).json(); if (r.error) throw new Error(m + ': ' + JSON.stringify(r.error)); return r.result; };
const t = (c, m) => { if (c) ok++; else ko++; console.log((c ? 'ok  ' : 'KO  ') + m); };
const pad = (a) => a.replace(/^0x/, '').toLowerCase().padStart(64, '0');
const PM = readFileSync(new URL('./usage-onchain.js', import.meta.url), 'utf8').match(/POOL_MANAGER = '(0x[0-9a-f]{40})'/)[1];
const T = M.DEVISES_MESSAGE.TBLOCK.token, FEE = F.FEE_WALLET.toLowerCase();
const bal = async (a) => BigInt(await rpc('eth_call', [{ to: T, data: '0x70a08231' + pad(a) }, 'latest']));
const snap = await rpc('evm_snapshot');
try {
  t(parseInt(await rpc('eth_chainId'), 16) === 8453, 'chain 8453 (a Base fork)');
  const ME = '0x' + 'ab'.repeat(20), DE = '0xb200000000000000000000ba9bf8330307f8830e', A = '0xb200000000000000000000e4b0c5fbe9c8df579e';
  for (const a of [ME, PM]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, '0xde0b6b3a7640000']); }
  const fund = await rpc('eth_sendTransaction', [{ from: PM, to: T, data: selecteur('transfer(address,uint256)') + pad(ME) + (20000n * 10n ** 18n).toString(16).padStart(64, '0'), gas: '0x30d40' }]);
  await rpc('evm_mine'); t((await rpc('eth_getTransactionReceipt', [fund])).status === '0x1', 'fund the sender with 20,000 TBLOCK (fork only)');
  const p = await M.planMessagePaye({ rpc, compte: ME, de: DE, a: A, texte: 'gm from the fork', detientDe: true, devise: 'TBLOCK' });
  t(p.etat === 'PRET' && p.frais === 15000n * 10n ** 18n && p.devise === 'TBLOCK' && p.tx.to.toLowerCase() === T.toLowerCase(), 'the app plan: PRET, 15,000 TBLOCK, to the TBLOCK token (' + p.etat + ')');
  const f0 = await bal(FEE), m0 = await bal(ME);
  const h = await rpc('eth_sendTransaction', [{ from: ME, to: p.tx.to, data: p.tx.data, value: '0x0', gas: '0x493e0' }]);
  await rpc('evm_mine'); const r = await rpc('eth_getTransactionReceipt', [h]);
  t(r.status === '0x1', 'the real TBLOCK executes the transfer with the message bytes appended (status ' + r.status + ')');
  t((await bal(FEE)) - f0 === 15000n * 10n ** 18n && m0 - (await bal(ME)) === 15000n * 10n ** 18n, 'balances: fee wallet +15,000 TBLOCK, sender -15,000 TBLOCK');
  const tx = await rpc('eth_getTransactionByHash', [h]);
  const lu = M.messageDepuisTransfert({ from: ME.toLowerCase(), to: FEE, value: 15000n * 10n ** 18n, tx: h }, tx, 'TBLOCK');
  t(lu.etat === 'MESSAGE' && /gm from the fork/.test(JSON.stringify(lu, (k, v) => (typeof v === 'bigint' ? v.toString() : v))), 'the message reads back from the transaction (' + lu.etat + ')');
  const bas = M.messageDepuisTransfert({ from: ME.toLowerCase(), to: FEE, value: 999n * 10n ** 18n, tx: h }, tx, 'TBLOCK');
  t(bas.etat !== 'MESSAGE', 'WITNESS: 999 TBLOCK (under the 1,000 read floor) is not read as a message (' + bas.etat + ')');
} finally { await rpc('evm_revert', [snap]); }
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green') + ' (fork ' + U + ', reverted)');
process.exit(ko ? 1 : 0);
