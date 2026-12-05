/* spore-v111-checks.js -- 2026-12-05. The v1.10 checks (spore-v110-checks.js), unchanged, except what v1.11 changes:
 *   the purse maker takes a third constructor argument, the savings vault SAVINGS (its purses lend idle USDC there), and the server
 *   env lines are named V111. Pure encoders + read-only chain reads; nothing here signs or sends. */
import * as V110 from './spore-v110-checks.js';
import { selecteur } from './keccak.js';
export * from './spore-v110-checks.js';
const low = (x) => String(x == null ? '' : x).toLowerCase();
const ADR = /^0x[0-9a-f]{40}$/;
const pad = (a) => low(a).replace(/^0x/, '').padStart(64, '0');
const adr = (w) => '0x' + low(w).replace(/^0x/, '').padStart(64, '0').slice(-40);

/** 2026-12-05 evening (after the V3 switch, Phil: "fais le kit Spore v1.11 sur V3"): the settings the v1.11 factory takes = the live v1.10
 *  factory's (configV17, read on chain), EXCEPT two:
 *  - GAME = the game the server serves (`sante.predictionJeu.jeu`, version v3), proven to be the recorded PredictionMarketV3 code
 *    (`record.v3.expectedRuntime`, byte for byte) taking the SAME vault factory (VAULT_FACTORY() = BET_R7: its vaults admit the Spores'
 *    agents) and the same USDC;
 *  - PREDICT = 0 (a v1.11 Spore never pays to open a market): the only prediction pay game (the v1.10 PREDICT) opens its markets through
 *    the sandbox bound to V2 (SANDBOX() read on chain, MARKET() = V2), so a Spore would pay for a market on a game it can no longer bet on.
 *  The v1.10 values are kept in `v110` for the page to show. */
export async function configV111(eth, f, K, { sante, record } = {}) {
  const c = await V110.configV17(eth, f, K);
  const j = sante && sante.predictionJeu;
  if (!j || j.version !== 'v3' || !ADR.test(low(j.jeu))) throw new Error('the server does not serve a V3 game (/sante predictionJeu): nothing to deploy against');
  const g = low(j.jeu);
  if (!record || !record.v3 || !/^0x[0-9a-f]+$/.test(low(record.v3.expectedRuntime))) throw new Error('the V3 deploy record was not read');
  if (low(await eth({ method: 'eth_getCode', params: [g, 'latest'] })) !== low(record.v3.expectedRuntime)) throw new Error('the served game ' + g + ' is not the recorded PredictionMarketV3 code');
  const rd = async (sig) => adr(await eth({ method: 'eth_call', params: [{ to: g, data: selecteur(sig) }, 'latest'] }));
  const vfac = await rd('VAULT_FACTORY()');
  if (vfac !== low(c.betR7)) throw new Error('V3 VAULT_FACTORY() ' + vfac + ' is not the v1.10 BET_R7 ' + c.betR7 + ': the Spores\' bet vaults would not be admitted');
  if (await rd('USDC()') !== low(K.args.USDC)) throw new Error('V3 USDC() is not the kit\'s USDC');
  return { ...c, game: g, predict: V110.ZERO, v110: { game: low(c.game), predict: low(c.predict) } };
}

export function donneesMaker17(K, reg) {
  if (!ADR.test(low(reg))) throw new Error('the tools list address (step 2) is needed');
  if (!ADR.test(low(K.args.SAVINGS))) throw new Error('the kit names no savings vault');
  return K.maker.code + pad(K.args.USDC) + pad(reg) + pad(K.args.SAVINGS);
}
/** [label, ok] lines: the maker runs the compiled v1.11 runtime, its four immutables answer, SAVINGS = the kit's vault whose asset() = USDC */
export async function verifierMaker17(eth, m, K, reg = null) {
  const out = await V110.verifierRuntime(eth, m, K.maker, ['DEPLOYER()', 'USDC()', 'TOOLS()', 'SAVINGS()'], 'purse maker');
  const call = async (to, sig) => { try { return await eth({ method: 'eth_call', params: [{ to, data: selecteur(sig) }, 'latest'] }); } catch (_) { return null; } };
  const code = await eth({ method: 'eth_getCode', params: [m, 'latest'] }).catch(() => '0x');
  if (!code || code.length <= 2) return out;
  const u = await call(m, 'USDC()'), t = await call(m, 'TOOLS()'), s = await call(m, 'SAVINGS()');
  out.push(['USDC() = ' + (u && adr(u)) + ' = the kit\'s USDC', !!u && adr(u) === low(K.args.USDC)]);
  if (reg) out.push(['TOOLS() = ' + (t && adr(t)) + ' = the tools list of step 2', !!t && adr(t) === low(reg)]);
  else out.push(['TOOLS() = ' + (t && adr(t)) + ' is set', !!t && adr(t) !== V110.ZERO]);
  out.push(['SAVINGS() = ' + (s && adr(s)) + ' = the kit\'s vault ' + K.args.SAVINGS, !!s && adr(s) === low(K.args.SAVINGS)]);
  const a = await call(K.args.SAVINGS, 'asset()');
  out.push(['the vault\'s asset() = ' + (a && adr(a)) + ' = USDC', !!a && adr(a) === low(K.args.USDC)]);
  return out;
}
/** the server env lines to set by hand (printed by the page, never sent) */
export function lignesEnv({ factory, block, registry, vaultFactory, maker }) {
  for (const [n, a] of [['factory', factory], ['registry', registry], ['vault factory', vaultFactory]]) if (!ADR.test(low(a))) throw new Error('the ' + n + ' address is missing');
  if (!Number.isInteger(block) || block <= 0) throw new Error('the block of step 3c is missing');
  const l = ['SPORE_FACTORY_V111=' + low(factory), 'SPORE_FACTORY_V111_BLOCK=' + block, 'SPORE_TOOL_REGISTRY_V111=' + low(registry)];
  if (ADR.test(low(maker))) l.push('SPORE_PURSE_MAKER_V111=' + low(maker));
  return l;
}
