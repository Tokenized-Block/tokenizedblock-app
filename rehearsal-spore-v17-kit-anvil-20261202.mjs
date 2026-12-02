/* rehearsal-spore-v17-kit-anvil-20261202.mjs -- the Spore v1.7 deploy kit (spore-v17-kit.js) run in the page's order, with the page's own
 *   calldata builders and checks (spore-v17-checks.js), on a LOCAL base-anvil FORK of Base mainnet only:
 *     base-anvil --fork-url https://mainnet.base.org --port 9645 --gas-limit 300000000
 *     node rehearsal-spore-v17-kit-anvil-20261202.mjs http://127.0.0.1:9645
 *   Refuses to run unless the node answers anvil_nodeInfo (a real node does not). No key: the deploying wallet and DEV are impersonated by
 *   anvil. The live v1.6 factory is read from https://tokenizedblock.space/api/spores (v16Factory, a GET), as the page does.
 *   Shows: every step's gas estimate is under its page cap and Base's 16,777,216 per-tx cap (and the gas used is printed); every check
 *   the page runs after a step passes; and the checks REFUSE: the live R7 offered as the v1.7 vault factory (review 17 F4), a vault
 *   factory read with one pair missing or swapped, a tools list with another admin, a maker with another USDC or another tools list, the
 *   v1.5 factory or an unknown Spore offered for linkOldFactory, a wrong signer for init / links / add (simulation reverts).
 *   Tools: usable at once from the creation, never above their ceiling; one changed later waits 7 days (time moved on the fork); sellers stay OFF.
 *   NE PROUVE PAS: Base mainnet (the fork is a frozen copy), the wallet UI of deployer-spore-v17.html, a real wallet's gas estimate. */
import { SPORE_V17_KIT as K } from './spore-v17-kit.js';
import { selecteur } from './keccak.js';
import {
  BASE_TX_GAS_CAP, ZERO, verifierKitChunks, verifierChunk, verifierChunks, lireVaultFactory, donneesVaultFactory, verifierVaultFactory, donneesRegistry,
  verifierRegistry, configV16, donneesFactory17, verifierFactory17, donneesMaker17, verifierMaker17, appelInit, appelLinkMaker, appelLinkOld,
  appelsOutils, lireOutil, verifierOldFactory17, lignesEnv,
} from './spore-v17-checks.js';

const RPC = process.argv[2] || 'http://127.0.0.1:9645';
let n = 0, ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 400) : '')); } };
const req = async ({ method, params = [] }) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) })).json(); if (r.error) throw Object.assign(new Error(r.error.message || JSON.stringify(r.error)), { data: r.error.data }); return r.result; };
try { await req({ method: 'anvil_nodeInfo' }); } catch (e) { console.log('the node does not answer anvil_nodeInfo: not a local anvil fork, refused. ' + e.message); process.exit(2); }
const low = (x) => String(x).toLowerCase();
const hx = (v) => '0x' + BigInt(v).toString(16);
const all = (lines) => lines.length > 0 && lines.every(([, v]) => v);
const bad = (lines) => lines.filter(([, v]) => !v).map(([l]) => l).join(' | ');
const ME = '0x00000000000000000000000000000000000d3a17', OTHER = '0x00000000000000000000000000000000000b0b01', DEV = low(K.args.DEV);
for (const a of [ME, OTHER, DEV]) { await req({ method: 'anvil_setBalance', params: [a, hx(10n ** 19n)] }); await req({ method: 'anvil_impersonateAccount', params: [a] }); }
const gas = {};
/** as the page: estimate, refuse above the cap, send with estimate + 20 % (never above the cap), read the receipt */
async function tx(label, from, to, data, cap) {
  const est = BigInt(await req({ method: 'eth_estimateGas', params: [{ from, ...(to ? { to } : {}), data }] }));
  t(label + ': gas estimate ' + est + ' <= page cap ' + cap + ' <= Base 16,777,216', est <= BigInt(cap) && BigInt(cap) <= BASE_TX_GAS_CAP);
  const lim = est * 12n / 10n < BigInt(cap) ? est * 12n / 10n : BigInt(cap);
  const h = await req({ method: 'eth_sendTransaction', params: [{ from, ...(to ? { to } : {}), data, value: '0x0', gas: hx(lim) }] });
  let r = null; for (let i = 0; i < 40 && !r; i++) { r = await req({ method: 'eth_getTransactionReceipt', params: [h] }); if (!r) await req({ method: 'anvil_mine', params: ['0x1'] }); }
  gas[label] = { est, used: BigInt(r.gasUsed) };
  t(label + ': mined, status 1, gas used ' + BigInt(r.gasUsed), r.status === '0x1' && BigInt(r.gasUsed) < BASE_TX_GAS_CAP);
  return r;
}
const refuse = async (from, to, data) => { try { await req({ method: 'eth_call', params: [{ from, to, data }, 'latest'] }); return false; } catch (_) { return true; } };

/* the server's reading, as the page takes it */
const api = await (await fetch('https://tokenizedblock.space/api/spores', { headers: { 'x-ms-monitor': '1' } })).json();
const V16 = low(api.v16Factory), V15 = low(api.v15Factory);
const sample = (api.spores || []).find((s) => low(s.factory) === V16);
t('/api/spores names v16Factory ' + V16 + ' and a Spore of it ' + (sample && sample.address), /^0x[0-9a-f]{40}$/.test(V16) && !!sample);
const SAMPLE = low(sample.address);
t('the kit: chunk1 ++ chunk2 = the compiled SporeBody (no chain)', verifierKitChunks(K));
t('the kit: four tools from spore-tools.js, each listable', appelsOutils(K).length === 4);

/* 1. the v1.7 vault factory, the live R7's arguments read on the fork */
const live = await lireVaultFactory(req, K.args.LIVE_R7);
t('live vault factory read: ' + live.pairs.length + ' pairs, keeper ' + live.keeper, live.pairs.length > 0 && live.usdc === low(K.args.USDC));
const r1 = await tx('step 1 vault factory', ME, null, donneesVaultFactory(K, live), K.vaultFactory.gasCap);
const VF = low(r1.contractAddress);
const v1 = await verifierVaultFactory(req, VF, K, live);
t('step 1: every vault factory check passes (F4: v1.7 runtime, AgentVault 0.50 code, live pairs)', all(v1), bad(v1));
const vLive = await verifierVaultFactory(req, K.args.LIVE_R7, K, live);
t('F4: the LIVE R7 offered as the v1.7 vault factory is refused (' + vLive.filter(([, v]) => !v).length + ' checks fail)', !all(vLive), 'it passed');
t('F4: refused lines include the vault code (INIT_CODE_HASH)', vLive.some(([l, v]) => /INIT_CODE_HASH\(\) = the compiled/.test(l) && !v));
const fewer = { ...live, pairs: live.pairs.slice(1) }, swapped = { ...live, pairs: [live.pairs[1], live.pairs[0], ...live.pairs.slice(2)] };
t('wrong pairs: one pair missing, or two swapped: refused', !all(await verifierVaultFactory(req, VF, K, fewer)) && !all(await verifierVaultFactory(req, VF, K, swapped)));

/* 2. the tools list, admin = DEV */
const r2 = await tx('step 2 tools list', ME, null, donneesRegistry(K), K.registry.gasCap);
const REG = low(r2.contractAddress);
const v2 = await verifierRegistry(req, REG, K);
t('step 2: every tools list check passes (ADMIN = DEV, not frozen, sellers off)', all(v2), bad(v2));
const rBad = await tx('(a tools list with another admin)', ME, null, donneesRegistry({ ...K, args: { ...K.args, DEV: ME } }), K.registry.gasCap);
t('a tools list with another admin is refused', !all(await verifierRegistry(req, low(rBad.contractAddress), K)));

/* 3a, 3b, 3c */
const c1 = await tx('step 3a body chunk 1', ME, null, K.chunk1.initcode, K.chunk1.gasCap), c2 = await tx('step 3b body chunk 2', ME, null, K.chunk2.initcode, K.chunk2.gasCap);
const C1 = low(c1.contractAddress), C2 = low(c2.contractAddress);
t('3a / 3b: each chunk byte for byte', all(await verifierChunk(req, C1, K, 1)) && all(await verifierChunk(req, C2, K, 2)));
const vc = await verifierChunks(req, C1, C2, K);
t('before 3c: chunk1 ++ chunk2 read from the chain = the compiled body; swapped refused', all(vc) && !all(await verifierChunks(req, C2, C1, K)), bad(vc));
const cfg = await configV16(req, V16, K);
t('v1.6 settings read: keeper ' + cfg.keeper + ', game ' + cfg.game + ', min ' + cfg.minDeposit + ', fee ' + cfg.feeBps + ' bps', cfg.keeper !== ZERO);
let v15refused = false; try { await configV16(req, V15, K); } catch (_) { v15refused = true; }
t('configV16 refuses the v1.5 factory', v15refused);
const r3 = await tx('step 3c Spore factory', ME, null, donneesFactory17(K, cfg, VF, C1, C2), K.factory.gasCap);
const F17 = low(r3.contractAddress);
const v3 = await verifierFactory17(req, F17, K, { cfg, vf: VF, chunks: [C1, C2], linker: ME });
t('step 3c: every factory check passes (runtime, immutables, v1.6 settings, R7 = step 1, chunks, LINKER)', all(v3), bad(v3));
t('the factory check refuses another vault factory (the live R7) and swapped chunks', !all(await verifierFactory17(req, F17, K, { vf: K.args.LIVE_R7 })) && !all(await verifierFactory17(req, F17, K, { chunks: [C2, C1] })));
t('the factory check refuses the live v1.6 factory as a v1.7 one', !all(await verifierFactory17(req, V16, K, {})));
const block3c = parseInt(r3.blockNumber, 16);

/* 4. the purse maker, its tools list = step 2 */
const r4 = await tx('step 4 purse maker', ME, null, donneesMaker17(K, REG), K.maker.gasCap);
const MK = low(r4.contractAddress);
const v4 = await verifierMaker17(req, MK, K, REG);
t('step 4: every maker check passes (runtime, immutables, USDC, TOOLS = step 2)', all(v4), bad(v4));
const mUsdc = await tx('(a maker with another USDC)', ME, null, K.maker.code + OTHER.slice(2).padStart(64, '0') + REG.slice(2).padStart(64, '0'), K.maker.gasCap);
t('a maker with another USDC is refused', !all(await verifierMaker17(req, low(mUsdc.contractAddress), K, REG)));
t('this maker against another tools list is refused', !all(await verifierMaker17(req, MK, K, low(rBad.contractAddress))));

/* 5. maker.init(factory): only the maker's DEPLOYER */
t('init by another wallet (DEV) is refused by the simulation', await refuse(DEV, MK, appelInit(F17)));
await tx('step 5 maker.init', ME, MK, appelInit(F17), K.callGasCap);
/* 6. linkPurseMaker: LINKER or DEV only */
t('linkPurseMaker by another wallet is refused by the simulation', await refuse(OTHER, F17, appelLinkMaker(MK)));
await tx('step 6 linkPurseMaker', ME, F17, appelLinkMaker(MK), K.callGasCap);
t('factory.purseMaker() = the maker', low('0x' + (await req({ method: 'eth_call', params: [{ to: F17, data: selecteur('purseMaker()') }, 'latest'] })).slice(-40)) === MK);
/* 7. linkOldFactory(v1.6) */
const v7 = await verifierOldFactory17(req, F17, V16, K, { apiFactory: V16, sample: SAMPLE });
t('step 7 pre-checks pass for the server\'s v16Factory', all(v7), bad(v7));
t('step 7 refuses the v1.5 factory, an unknown Spore, a missing server reading', !all(await verifierOldFactory17(req, F17, V15, K, { apiFactory: V16, sample: SAMPLE }))
  && !all(await verifierOldFactory17(req, F17, V16, K, { apiFactory: V16, sample: OTHER })) && !all(await verifierOldFactory17(req, F17, V16, K, { apiFactory: null, sample: SAMPLE })));
t('linkOldFactory by another wallet is refused by the simulation', await refuse(OTHER, F17, appelLinkOld(V16)));
await tx('step 7 linkOldFactory', DEV, F17, appelLinkOld(V16), K.callGasCap);
const rd = async (to, s) => req({ method: 'eth_call', params: [{ to, data: selecteur(s) }, 'latest'] });
t('oldFactory() = v1.6, oldCount() = its sporeCount()', low('0x' + (await rd(F17, 'oldFactory()')).slice(-40)) === V16 && BigInt(await rd(F17, 'oldCount()')) === BigInt(await rd(V16, 'sporeCount()')) && BigInt(await rd(F17, 'oldCount()')) > 0n);
t('linked once: the pre-check now refuses a second link', !all(await verifierOldFactory17(req, F17, V16, K, { apiFactory: V16, sample: SAMPLE })));

/* 8. the four tools came with step 2: usable the same day */
const calls = appelsOutils(K);
const usable = async (a, v) => BigInt(await req({ method: 'eth_call', params: [{ to: REG, data: selecteur('usable(address,uint256)') + a.slice(2).padStart(64, '0') + BigInt(v).toString(16).padStart(64, '0') }, 'latest'] })) === 1n;
let now = true, over = false;
for (const c of calls) { now = now && await usable(c.payTo, c.maxPerCall); over = over || await usable(c.payTo, BigInt(c.maxPerCall) + 1n); }
t('the four tools are usable AT ONCE at their ceiling, never above it', now && !over);
t('the creation emitted exactly ' + calls.length + ' ToolAdded logs and nothing else', r2.logs.length === calls.length);
t('registry.add by the deploying wallet (not DEV) is refused', await refuse(ME, REG, calls[0].data));
await tx('(DEV changes a tool)', DEV, REG, calls[0].data, K.callGasCap);
t('a tool changed later is NOT usable at once (7 days)', !(await usable(calls[0].payTo, calls[0].maxPerCall)));
const blk = await req({ method: 'eth_getBlockByNumber', params: ['latest', false] });
await req({ method: 'evm_setNextBlockTimestamp', params: [hx(Number(blk.timestamp) + K.registry.delayS + 5)] }); await req({ method: 'anvil_mine', params: ['0x1'] });
t('7 days later it is usable again', await usable(calls[0].payTo, calls[0].maxPerCall));
t('sellers stay OFF: sporeFactory() = 0', low('0x' + (await rd(REG, 'sporeFactory()')).slice(-40)) === ZERO);
t('the tools list passes its checks 7 days later', all(await verifierRegistry(req, REG, K)));

const env = lignesEnv({ factory: F17, block: block3c, registry: REG, vaultFactory: VF, maker: MK });
t('env lines printed: ' + env.join('  '), env.length === 5 && env[1] === 'SPORE_FACTORY_V17_BLOCK=' + block3c);
console.log('\n  gas per step (estimate / used):');
for (const [k, v] of Object.entries(gas)) console.log('    ' + k.padEnd(36) + String(v.est).padStart(10) + ' / ' + String(v.used).padStart(10));
console.log('\n  fork-only addresses: vaultFactory ' + VF + ' tools ' + REG + ' factory ' + F17 + ' maker ' + MK);
console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
