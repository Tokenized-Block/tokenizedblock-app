/* verify-v110-live-20261203.mjs -- reads mainnet only: the v1.10 contracts made by the deploy page, from the factory's creation tx (addresses
 *   read from the chain, not typed: the maker from factory.purseMaker(), the tools list from maker.TOOLS()). Nothing is sent. */
import { SPORE_V110_KIT as K } from '../spore-v110-kit.js';
import * as C from '../spore-v110-checks.js';
import { GASDESK_KIT } from '../gasdesk-kit.js';
import { selecteur } from '../keccak.js';
const RPC = 'https://mainnet.base.org', TX = process.argv[2];
let id = 0; const rpc = async (method, params = []) => { for (let i = 0; i < 6; i++) { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ms-monitor': '1' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (!r.error) return r.result; if (!/rate|limit|429/i.test(r.error.message)) throw new Error(r.error.message); await new Promise((z) => setTimeout(z, 1500)); } throw new Error('rate limited'); };
const req = ({ method, params = [] }) => rpc(method, params);
const low = (x) => String(x).toLowerCase(), pad = (a) => low(a).replace(/^0x/, '').padStart(64, '0');
const A = async (to, s, a = '') => '0x' + (await rpc('eth_call', [{ to, data: selecteur(s) + a }, 'latest'])).slice(26, 66);
const W = async (to, s, a = '') => BigInt((await rpc('eth_call', [{ to, data: selecteur(s) + a }, 'latest'])).slice(0, 66));
let ok = 0, ko = 0; const show = (title, l) => { for (const [m, v] of l) { v ? ok++ : ko++; if (!v) console.log('KO  ' + title + ': ' + m); } console.log((l.every(([, v]) => v) ? 'ok  ' : 'KO  ') + title + ' (' + l.length + ' checks)'); };
const r = await rpc('eth_getTransactionReceipt', [TX]); const F = low(r.contractAddress), block = parseInt(r.blockNumber, 16);
console.log('factory ' + F + ' block ' + block + ' status ' + r.status + ' from ' + low(r.from));
const api = await (await fetch('https://tokenizedblock.space/api/spores', { headers: { 'x-ms-monitor': '1' } })).json(), F19 = low(api.v19Factory);
const M = await A(F, 'purseMaker()'), REG = await A(M, 'TOOLS()'), VF = await A(F, 'R7()');
console.log('maker ' + M + ' tools list ' + REG + ' vault factory ' + VF);
const cfg = await C.configV17(req, F19, K);
show('factory = the compiled v1.10 factory, the live v1.9 settings, the reused vault factory', await C.verifierFactory17(req, F, K, { cfg, vf: VF, linker: r.from }));
show('tools list: the 5 tools usable now, sellers = this factory', await C.verifierRegistry(req, REG, K, { sellers: F }));
show('purse maker reading that tools list', await C.verifierMaker17(req, M, K, REG));
const desk = low(GASDESK_KIT.desk), extra = [
  ['vault factory reused = 0x645f5495458cb4e46a1553894136dcf18bbbcbb3', VF === '0x645f5495458cb4e46a1553894136dcf18bbbcbb3'],
  ['maker.FACTORY() = the factory', (await A(M, 'FACTORY()')) === F],
  ['factory.oldFactory() = the live v1.9 ' + F19, (await A(F, 'oldFactory()')) === F19],
  ['factory.KEEPER() = the v1.9 keeper', (await A(F, 'KEEPER()')) === (await A(F19, 'KEEPER()'))],
  ['the desk usable NOW at 0.10, refused at 0.100001', (await W(REG, 'usable(address,uint256)', pad(desk) + (100000n).toString(16).padStart(64, '0'))) === 1n && (await W(REG, 'usable(address,uint256)', pad(desk) + (100001n).toString(16).padStart(64, '0'))) === 0n],
  ['the desk pays that same keeper', (await A(desk, 'KEEPER()')) === (await A(F, 'KEEPER()'))],
  ['no Spore yet on v1.10', (await W(F, 'sporeCount()')) === 0n]];
show('links and the desk', extra);
console.log('\nSPORE_FACTORY_V110=' + F + '\nSPORE_FACTORY_V110_BLOCK=' + block + '\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
