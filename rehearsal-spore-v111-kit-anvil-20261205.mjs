/* rehearsal-spore-v111-kit-anvil-20261205.mjs -- the Spore v1.11 deploy kit (spore-v111-kit.js) run in deployer-spore-v111.js's order, with
 *   the page's own calldata builders and checks (spore-v111-checks.js), on a LOCAL anvil FORK of Base mainnet only:
 *     anvil --fork-url https://base-rpc.publicnode.com --port 9578
 *     node rehearsal-spore-v111-kit-anvil-20261205.mjs http://127.0.0.1:9578
 *   Refuses to run unless the node answers anvil_nodeInfo. No key: the deploying wallet, DEV, the keeper and a Spore owner are impersonated.
 *   The live v1.10 factory is read from https://tokenizedblock.space/api/spores (v16Factory, a GET), as the page does.
 *   Shows: every step's gas under its cap; every page check passes; the checks REFUSE a maker with another savings vault or another tools
 *   list; then the money path on the new factory: hatch, keeper funds the purse and lends to the REAL Morpho vault, 30 days, the owner's
 *   brake brings principal + interest to the owner.
 *   NE PROUVE PAS: Base mainnet (the fork is a frozen copy), the wallet UI, a real wallet's gas estimate, the keeper's lending rule. */
import { SPORE_V111_KIT as K } from './spore-v111-kit.js';
import { selecteur } from './keccak.js';
import {
  BASE_TX_GAS_CAP, ZERO, verifierChunk, verifierChunks, lireVaultFactory, verifierVaultFactory, donneesRegistry, verifierRegistry, configV111,
  donneesFactory17, verifierFactory17, donneesMaker17, verifierMaker17, appelInit, appelLinkMaker, appelLinkOld, appelInitSellers,
  verifierOldFactory17, lignesEnv, verifierKitChunks,
} from './spore-v111-checks.js';

const RPC = process.argv[2] || 'http://127.0.0.1:9578';
let n = 0, ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 400) : '')); } };
const req = async ({ method, params = [] }) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) })).json(); if (r.error) throw Object.assign(new Error(r.error.message || JSON.stringify(r.error)), { data: r.error.data }); return r.result; };
try { await req({ method: 'anvil_nodeInfo' }); } catch (e) { console.log('the node does not answer anvil_nodeInfo: not a local anvil fork, refused. ' + e.message); process.exit(2); }
const low = (x) => String(x).toLowerCase();
const hx = (v) => '0x' + BigInt(v).toString(16);
const p32 = (v) => BigInt(v).toString(16).padStart(64, '0');
const pa = (a) => low(a).slice(2).padStart(64, '0');
const all = (lines) => lines.length > 0 && lines.every(([, v]) => v);
const bad = (lines) => lines.filter(([, v]) => !v).map(([l]) => l).join(' | ');
const ME = '0x00000000000000000000000000000000000d3a17', OTHER = '0x00000000000000000000000000000000000b0b01', OWNER = '0x0000000000000000000000000000000000a11ce1', DEV = low(K.args.DEV);
const USDC = low(K.args.USDC), VAULT = low(K.args.SAVINGS);
const gas = {};
async function tx(label, from, to, data, cap) {
  const est = BigInt(await req({ method: 'eth_estimateGas', params: [{ from, ...(to ? { to } : {}), data }] }));
  t(label + ': gas estimate ' + est + ' <= cap ' + cap + ' <= Base 16,777,216', est <= BigInt(cap) && BigInt(cap) <= BASE_TX_GAS_CAP);
  const lim = est * 12n / 10n < BigInt(cap) ? est * 12n / 10n : BigInt(cap);
  const h = await req({ method: 'eth_sendTransaction', params: [{ from, ...(to ? { to } : {}), data, value: '0x0', gas: hx(lim) }] });
  let r = null; for (let i = 0; i < 40 && !r; i++) { r = await req({ method: 'eth_getTransactionReceipt', params: [h] }); if (!r) await req({ method: 'anvil_mine', params: ['0x1'] }); }
  gas[label] = { est, used: BigInt(r.gasUsed) };
  t(label + ': mined, status 1, gas used ' + BigInt(r.gasUsed), r.status === '0x1');
  return r;
}
const call = async (from, to, data) => req({ method: 'eth_call', params: [{ from, to, data }, 'latest'] });
const rd = async (to, s, args = '') => call(ZERO, to, selecteur(s) + args);
const refuse = async (from, to, data) => { try { await call(from, to, data); return false; } catch (_) { return true; } };
const bal = async (tok, a) => BigInt(await rd(tok, 'balanceOf(address)', pa(a)));

/* the server's reading, as the page takes it */
const api = await (await fetch('https://tokenizedblock.space/api/spores', { headers: { 'x-ms-monitor': '1' } })).json();
const OLD = low(api.v16Factory);
const sample = (api.spores || []).find((s) => low(s.factory) === OLD);
t('/api/spores names v16Factory ' + OLD + ' (= v110Factory ' + low(api.v110Factory) + ') and a Spore of it', /^0x[0-9a-f]{40}$/.test(OLD) && OLD === low(api.v110Factory) && !!sample);
const SAMPLE = low(sample.address);
t('the kit: chunk1 ++ chunk2 = the compiled SporeBody', verifierKitChunks(K));
const KEEPER = low('0x' + (await rd(OLD, 'KEEPER()')).slice(-40));
for (const a of [ME, OTHER, DEV, OWNER, KEEPER]) { await req({ method: 'anvil_setBalance', params: [a, hx(10n ** 19n)] }); await req({ method: 'anvil_impersonateAccount', params: [a] }); }

/* 1. the vault factory is REUSED (the page's REUSE.vf), checked as the page does */
const VF = '0x645f5495458cb4e46a1553894136dcf18bbbcbb3';
const v1 = await verifierVaultFactory(req, VF, K, await lireVaultFactory(req, K.args.LIVE_R7));
t('step 1 (reused vault factory ' + VF + '): every page check passes', all(v1), bad(v1));

/* 2. tools list */
const r2 = await tx('step 2 tools list', ME, null, donneesRegistry(K), K.registry.gasCap);
const REG = low(r2.contractAddress);
t('step 2: every tools list check passes', all(await verifierRegistry(req, REG, K)), bad(await verifierRegistry(req, REG, K)));
/* 3 */
const c1 = await tx('step 3a chunk 1', ME, null, K.chunk1.initcode, K.chunk1.gasCap), c2 = await tx('step 3b chunk 2', ME, null, K.chunk2.initcode, K.chunk2.gasCap);
const C1 = low(c1.contractAddress), C2 = low(c2.contractAddress);
t('3a / 3b: chunks byte for byte, joined = the compiled body', all(await verifierChunk(req, C1, K, 1)) && all(await verifierChunk(req, C2, K, 2)) && all(await verifierChunks(req, C1, C2, K)));
/* v1.11 on V3 (05/12 evening): GAME = the served PredictionMarketV3 (recorded code), PREDICT = 0 -- read as the page reads them */
const SANTE = await (await fetch('https://tokenizedblock.space/sante', { headers: { 'x-ms-monitor': '1' } })).json();
const RECORD = JSON.parse((await import('node:fs')).readFileSync('prediction-v3-deploy-record.json', 'utf8'));
const V3G = low(SANTE.predictionJeu && SANTE.predictionJeu.jeu);
const cfg = await configV111(req, OLD, K, { sante: SANTE, record: RECORD });
t('v1.11 settings: keeper ' + cfg.keeper + ', GAME = served V3 ' + cfg.game + ' (v1.10 had ' + cfg.v110.game + '), PREDICT 0 (v1.10 had ' + cfg.v110.predict + '), fee ' + cfg.feeBps + ' bps',
  low(cfg.keeper) === KEEPER && cfg.game === V3G && cfg.game !== cfg.v110.game && cfg.predict === ZERO && /^0x[0-9a-f]{40}$/.test(cfg.v110.predict) && cfg.v110.predict !== ZERO);
{ const bad = JSON.parse(JSON.stringify(SANTE)); bad.predictionJeu.jeu = cfg.v110.game; let r = null; try { await configV111(req, OLD, K, { sante: bad, record: RECORD }); } catch (e) { r = e.message; }
  t('N: a served game that is not the recorded V3 code (the V2 game) is refused: ' + r, !!r && r.includes('not the recorded PredictionMarketV3 code')); }
{ const bad = JSON.parse(JSON.stringify(SANTE)); bad.predictionJeu.version = 'v2'; let r = null; try { await configV111(req, OLD, K, { sante: bad, record: RECORD }); } catch (e) { r = e.message; }
  t('N: a server not on V3 is refused', !!r && r.includes('does not serve a V3 game')); }
const r3 = await tx('step 3c Spore factory', ME, null, donneesFactory17(K, cfg, VF, C1, C2), K.factory.gasCap);
const F = low(r3.contractAddress);
const v3 = await verifierFactory17(req, F, K, { cfg, vf: VF, chunks: [C1, C2], linker: ME });
t('step 3c: every factory check passes', all(v3), bad(v3));
t('the factory reads GAME() = V3 ' + V3G + ' and PREDICT() = 0', low('0x' + (await rd(F, 'GAME()')).slice(-40)) === V3G && low('0x' + (await rd(F, 'PREDICT()')).slice(-40)) === ZERO);
/* 4. maker WITH the savings vault */
const r4 = await tx('step 4 purse maker (savings)', ME, null, donneesMaker17(K, REG), K.maker.gasCap);
const MK = low(r4.contractAddress);
const v4 = await verifierMaker17(req, MK, K, REG);
t('step 4: every maker check passes (runtime, 4 immutables, USDC, TOOLS, SAVINGS, vault asset = USDC)', all(v4), bad(v4));
/* a maker built for another vault: a 4626 vault of another asset is refused by the maker's own constructor; a v1.10-style maker (no vault) is refused by the checks */
const noSav = await tx('(a maker with no savings vault)', ME, null, K.maker.code + pa(USDC) + pa(REG) + pa(ZERO), K.maker.gasCap);
t('a maker with no savings vault is refused by the checks', !all(await verifierMaker17(req, low(noSav.contractAddress), K, REG)));
let wrongAsset = false; try { await req({ method: 'eth_estimateGas', params: [{ from: ME, data: K.maker.code + pa(USDC) + pa(REG) + pa(K.args.LIVE_R7) }] }); } catch (_) { wrongAsset = true; }
t('a maker naming a contract that is not a USDC vault (the live R7) cannot even be created', wrongAsset);
t('this maker against another tools list is refused', !all(await verifierMaker17(req, MK, K, OTHER)));
/* 5-8 */
t('init by another wallet is refused', await refuse(DEV, MK, appelInit(F)));
await tx('step 5 maker.init', ME, MK, appelInit(F), K.callGasCap);
t('linkPurseMaker by another wallet is refused', await refuse(OTHER, F, appelLinkMaker(MK)));
await tx('step 6 linkPurseMaker', ME, F, appelLinkMaker(MK), K.callGasCap);
const v7 = await verifierOldFactory17(req, F, OLD, K, { apiFactory: OLD, sample: SAMPLE });
t('step 7 pre-checks pass for the server\'s v1.10 factory', all(v7), bad(v7));
await tx('step 7 linkOldFactory(v1.10)', ME, F, appelLinkOld(OLD), K.callGasCap);
t('oldFactory() = v1.10, oldCount() = its sporeCount() > 0', low('0x' + (await rd(F, 'oldFactory()')).slice(-40)) === OLD && BigInt(await rd(F, 'oldCount()')) === BigInt(await rd(OLD, 'sporeCount()')) && BigInt(await rd(F, 'oldCount()')) > 0n);
await tx('step 8 initSellers', ME, REG, appelInitSellers(F, K.sellerMax), K.callGasCap);
t('step 8: tools list checks with sellers = this factory', all(await verifierRegistry(req, REG, K, { sellers: F })));
const env = lignesEnv({ factory: F, block: parseInt(r3.blockNumber, 16), registry: REG, vaultFactory: VF, maker: MK });
t('env lines: ' + env.join('  '), env.length === 4 && env[0] === 'SPORE_FACTORY_V111=' + F);

/* the money path on the deployed factory. USDC for the owner: FiatToken balances live at slot 9 (read back to prove it) */
const slot = (a) => { const k = pa(a) + p32(9); return k; };
const { keccak256Hex } = await import('./keccak.js');
const giveUsdc = async (a, v) => { await req({ method: 'anvil_setStorageAt', params: [USDC, keccak256Hex(Buffer.from(slot(a), 'hex')), '0x' + p32(v)] }); };
await giveUsdc(OWNER, 100_000_000n);
t('owner holds 100 USDC on the fork (slot 9 read back)', (await bal(USDC, OWNER)) === 100_000_000n);
await tx('owner approves 15 USDC', OWNER, USDC, selecteur('approve(address,uint256)') + pa(F) + p32(15_000_000n), 200000);
const rh = await tx('owner hatches (15 USDC)', OWNER, F, selecteur('hatch(uint256)') + p32(15_000_000n), 8_000_000);
const BODY = low('0x' + (await rd(F, 'spores(uint256)', p32(BigInt(await rd(F, 'sporeCount()')) - 1n))).slice(-40));
await req({ method: 'anvil_mine', params: ['0x3'] });
await tx('reveal', OTHER, BODY, selecteur('reveal()'), 3_000_000);
/* the body bets on V3: the owner allows bets, the body makes its admission vault on BET_R7 and V3 admits it (agents(body) read on V3) */
await tx('owner allows bets (0.10 / 0.50 USDC)', OWNER, BODY, selecteur('setBetting(uint64,uint64)') + p32(100_000n) + p32(500_000n), 6_000_000);
{ const a = await rd(V3G, 'agents(address)', pa(BODY)), w = a.slice(2).match(/.{64}/g);
  t('V3 admitted the body as an agent: owner set, vault = the body betVault(), perBet 0.10, perDay 0.50, not stopped', BigInt('0x' + w[0]) !== 0n && low('0x' + w[1].slice(-40)) === low('0x' + (await rd(BODY, 'betVault()')).slice(-40)) && BigInt('0x' + w[2]) === 100_000n && BigInt('0x' + w[3]) === 500_000n && BigInt('0x' + w[4]) === 0n, a); }
/* the seed cash is reserved (SeedReserved): a bet needs spare USDC, 1 USDC sent first */
await tx('owner sends 1 spare USDC to the body (to bet)', OWNER, USDC, selecteur('transfer(address,uint256)') + pa(BODY) + p32(1_000_000n), 200000);
{ /* a market still taking bets: an existing one, else the keeper (V3's operator since 05/12) opens the planner's first one on the fork */
  const betData = (i) => selecteur('bet(uint256,uint8,uint256)') + p32(i) + p32(0n) + p32(100_000n);
  const tryBet = async (i) => { try { await call(KEEPER, BODY, betData(i)); return true; } catch (e) { return String(e.message).slice(0, 90); } };
  let id = null, placed = 'no market taking bets';
  for (let i = BigInt(await rd(V3G, 'marketCount()')) - 1n; i >= 0n && id === null; i--) { const r = await tryBet(i); if (r === true) { id = i; placed = true; } else placed = r; }
  if (id === null) {
    const { planOuvertures } = await import('./prediction-keeper.js');
    const now = Number(BigInt((await req({ method: 'eth_getBlockByNumber', params: ['latest', false] })).timestamp));
    const plan = planOuvertures({ nowS: now, actifs: Array.from({ length: 9 }, (_, i) => ({ id: i, feed: '0x' + '1'.repeat(40), capOff: 1n, capSession: 1n, capLong: 1n })), ferie: () => false, v3: true });
    for (const o of plan) {
      const d = selecteur('openMarket(uint256,uint8,uint256)') + p32(o.assetId) + p32(o.kind) + p32(o.obsEnd);
      try { await call(KEEPER, V3G, d); } catch (_) { continue; }
      await tx('keeper opens V3 market ' + o.assetId + ':' + o.kind + ':' + o.obsEnd + ' on the fork', KEEPER, V3G, d, 3_000_000);
      const i = BigInt(await rd(V3G, 'marketCount()')) - 1n, r = await tryBet(i); if (r === true) { id = i; placed = true; } else placed = r;
      break;
    }
  }
  if (placed === true) { await tx('keeper: the body bets 0.10 USDC YES on V3 market ' + id, KEEPER, BODY, selecteur('bet(uint256,uint8,uint256)') + p32(id) + p32(0n) + p32(100_000n), 2_000_000);
    const st = (await rd(V3G, 'stakeOf(uint256,address)', p32(id) + pa(BODY))).slice(2); t('V3 stakeOf(' + id + ', body) YES = 0.10 USDC', BigInt('0x' + st.slice(0, 64)) === 100_000n); }
  else t('the body bets on a V3 market taking bets (simulated as the keeper)', false, placed); }
t('the body GAME() is V3 and PREDICT() 0', low('0x' + (await rd(BODY, 'GAME()')).slice(-40)) === V3G && low('0x' + (await rd(BODY, 'PREDICT()')).slice(-40)) === ZERO);
await tx('owner sends 10 spare USDC to the body', OWNER, USDC, selecteur('transfer(address,uint256)') + pa(BODY) + p32(10_000_000n), 200000);
await tx('keeper funds the purse 10 USDC', KEEPER, BODY, selecteur('fundPurse(uint256)') + p32(10_000_000n), 6_000_000);
const PURSE = low('0x' + (await rd(BODY, 'purse()')).slice(-40));
t('the purse lends to the kit vault: SAVINGS() = ' + VAULT, low('0x' + (await rd(PURSE, 'SAVINGS()')).slice(-40)) === VAULT);
t('lendLimit() = principal()', BigInt(await rd(PURSE, 'lendLimit()')) === BigInt(await rd(BODY, 'principal()')) && BigInt(await rd(PURSE, 'lendLimit()')) > 0n);
t('a stranger cannot lend', await refuse(OTHER, PURSE, selecteur('lend(uint256)') + p32(1_000_000n)));
await tx('keeper lends 10 USDC to Morpho', KEEPER, PURSE, selecteur('lend(uint256)') + p32(10_000_000n), 1_000_000);
const lent0 = BigInt(await rd(PURSE, 'lent()'));
t('lent() = ' + lent0 + ' (10 USDC, vault rounding)', lent0 >= 9_999_998n && lent0 <= 10_000_000n);
const blk = await req({ method: 'eth_getBlockByNumber', params: ['latest', false] });
await req({ method: 'evm_setNextBlockTimestamp', params: [hx(Number(blk.timestamp) + 30 * 86400)] }); await req({ method: 'anvil_mine', params: ['0x1'] });
const lent30 = BigInt(await rd(PURSE, 'lent()'));
t('30 days later lent() = ' + lent30 + ' > 10 USDC (interest accrued)', lent30 > 10_000_000n);
const owed = (await bal(USDC, BODY)) + (await bal(USDC, PURSE)) + lent30, a0 = await bal(USDC, OWNER);
await tx('owner brakes (withdrawAll)', OWNER, BODY, selecteur('withdrawAll()'), 6_000_000);
const got = (await bal(USDC, OWNER)) - a0;
t('the owner collects ' + got + ' >= everything owed ' + owed + ' (-2 rounding), interest included', got + 2n >= owed);
/* GB-25 1b fix: unredeemable shares stay in the purse (never the body); a liquid vault leaves only dust there, lent() = 0 */
t('lent() = 0 (dust shares < 1 micro-USDC stay in the purse), no shares at the body, lending off', BigInt(await rd(PURSE, 'lent()')) === 0n && (await bal(VAULT, BODY)) === 0n && BigInt(await rd(PURSE, 'lendLimit()')) === 0n);

console.log('\n  gas per step (estimate / used):');
for (const [k, v] of Object.entries(gas)) console.log('    ' + k.padEnd(40) + String(v.est).padStart(10) + ' / ' + String(v.used).padStart(10));
console.log('\n  fork-only addresses: tools ' + REG + ' factory ' + F + ' maker ' + MK + ' body ' + BODY + ' purse ' + PURSE);
console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
