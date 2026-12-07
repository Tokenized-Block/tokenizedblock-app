// 2026-12-08: a fresh-wallet probe found every "buy TBLOCK with tblock_plan_swap" refusal a dead end: tblock_plan_swap took only an
// address and the TBLOCK address was nowhere in the MCP (an agent passing "TBLOCK" got "to has the wrong form").
// Pins: the symbols TBLOCK and USDC (any case) pass the validator and resolve to the one constant each; anything else is left as is;
// the instructions and the swap schema carry the real TBLOCK address (never the old test token); the server resolves before routing.
// Bound: the route itself (rails-api.js) is not exercised here; the live probe does that.
import { readFileSync } from 'node:fs';
import { OUTILS, validerArguments, resoudreJetonSwap, JETONS_SWAP, MCP_INSTRUCTIONS } from './mcp-tblock.js';
import { TBLOCK, TBLOCK_TEST_ANCIEN } from './tokenomics.js';
import { USDC_BASE } from './frais-creation.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };
const W = '0x' + '5'.repeat(40);

t('TBLOCK resolves to the real token', resoudreJetonSwap('TBLOCK') === TBLOCK && resoudreJetonSwap('tblock') === TBLOCK);
t('USDC resolves to USDC on Base', resoudreJetonSwap('USDC') === USDC_BASE && resoudreJetonSwap('usdc') === USDC_BASE);
t('ETH and addresses pass through unchanged', resoudreJetonSwap('ETH') === 'ETH' && resoudreJetonSwap(W) === W);
t('an inherited key is not a token', resoudreJetonSwap('constructor') === 'constructor' && resoudreJetonSwap('__proto__') === '__proto__');
t('never the old test token', TBLOCK !== TBLOCK_TEST_ANCIEN && JETONS_SWAP.TBLOCK === TBLOCK);

const o = OUTILS.find((x) => x.name === 'tblock_plan_swap');
const v = (from, to) => validerArguments(o, { from, to, amount: '100000000000000', account: W });
t('ETH -> TBLOCK passes the validator', v('ETH', 'TBLOCK') === null && v('eth', 'tblock') === null);
t('TBLOCK -> USDC passes', v('TBLOCK', 'USDC') === null);
t('addresses still pass', v('ETH', W) === null);
t('other symbols still refused', v('ETH', 'DOGE') !== null && v('ETH', 'TBLOCKX') !== null);
t('the swap schema names the TBLOCK address', o.inputSchema.properties.to.description.includes(TBLOCK));
t('the instructions carry the TBLOCK address and the way to get it', MCP_INSTRUCTIONS.includes(TBLOCK) && MCP_INSTRUCTIONS.includes('tblock_plan_swap (from ETH to TBLOCK'));
t('the old test token is nowhere in the MCP texts', !JSON.stringify(OUTILS).includes(TBLOCK_TEST_ANCIEN) && !MCP_INSTRUCTIONS.includes(TBLOCK_TEST_ANCIEN));

const llms = readFileSync(new URL('./llms.txt', import.meta.url), 'utf8');
t('llms.txt gives the real TBLOCK address, not the old one', llms.includes(TBLOCK) && !llms.includes(TBLOCK_TEST_ANCIEN));
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('the server resolves both sides before routing', s.includes('faireRail({ de: resoudreJetonSwap(a.from), vers: resoudreJetonSwap(a.to), montant: a.amount, compte: a.account })'));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
