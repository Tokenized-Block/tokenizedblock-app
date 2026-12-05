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
