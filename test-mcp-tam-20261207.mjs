// 2026-12-07: TAM art as an MCP tool (mcp-tam.js, tblock_plan_tam): the Mint button's path for the agent's own wallet.
// Pins: the work is drawn FOR the wallet, minOut = fresh quote less 1% and refused under the router floor, the 2 calls come from
// planMintTamRouteur (approve exactly the price to the router, then router.pay), every unread input refuses (NON_MESURE), wiring.
// Live evidence 07/12 (scratchpad tam-sim.mjs, eth_call with a USDC state override on Base mainnet, nothing sent): the plan's pay call
// executed and returned ~1.2066M TBLOCK (>= minOut 1.194M); without the override the same call reverted (witness). A local fork could
// not run it: TBLOCK is a b20 token with no bytecode (anvil: OpcodeNotFound).
// Bound: fakes for the draw, the quote and the floor; the real contracts are exercised only by that simulation.
import { readFileSync } from 'node:fs';
import * as EP from './economie-pack.js';
import { planTam } from './mcp-tam.js';
import { canon } from './tam-moteur.js';
import { OUTILS, validerArguments } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

const W = '0x' + '5'.repeat(40);
// a real certified work from the TAM engine is not needed: planMintTamRouteur only checks the TAM header (54 41 4d 01) and sizes
const octets = '0x54414d01' + '00'.repeat(40);
const P = { v: 1, famille: 'sprott', operateur: 'couplage', graine: '0x' + '12'.repeat(32), minteur: W };
let vuPour = null;
const base = {
  pack: EP, wallet: W, canon,
  choix: async (w) => { vuPour = w; return { ok: true, octets, params: P, hash: '0xabc', certificats: { ok: true }, cerveau: { adresse: '0x' + '6'.repeat(40), symbole: 'UNIT', humeur: 'curious' } }; },
  lireContrat: async () => ({ prix: 5000000n, devBps: 1000n, routeur: EP.ROUTER }),
  devis: async () => ({ ok: true, devis: 1_000_000n * 10n ** 18n }),
  plancher: async () => 1n,
  maintenantS: async () => 1_800_000_000,
};
const p = await planTam(base);
t('PRET with 2 calls', p.ok && p.etat === 'PRET' && p.calls.length === 2);
t('the work is drawn for THIS wallet', vuPour === W);
t('call 1: approve exactly 5 USDC to the router', p.calls[0].to === EP.USDC && p.calls[0].data.startsWith('0x095ea7b3')
  && p.calls[0].data.includes(EP.ROUTER.slice(2).toLowerCase()) && p.calls[0].data.endsWith((5000000).toString(16).padStart(64, '0')));
t('call 2: router.pay', p.calls[1].to === EP.ROUTER && p.calls[1].data.startsWith('0x' + EP.SEL.pay));
t('minOut = quote less 1%', p.minTblockRaw === (1_000_000n * 10n ** 18n * 99n / 100n).toString());
t('deadline = chain clock + 10 min', p.deadline === 1_800_000_000 + EP.DELAI_PAIEMENT_S);
t('dev cut 0.50, buys with 4.50', p.devUsdcRaw === '500000' && p.buysTblockUsdcRaw === '4500000');
t('the seed is the brain\'s', p.work.seed === P.graine);
t('under the router floor -> refused', (await planTam({ ...base, plancher: async () => 10n ** 30n })).ok === false);
t('quote unread -> NON_MESURE', (await planTam({ ...base, devis: async () => ({ ok: false }) })).etat === 'NON_MESURE');
t('contract unread -> NON_MESURE', (await planTam({ ...base, lireContrat: async () => { throw new Error('x'); } })).etat === 'NON_MESURE');
t('no work drawn -> NON_MESURE', (await planTam({ ...base, choix: async () => ({ ok: false, pourquoi: 'busy' }) })).etat === 'NON_MESURE');
t('failed certificates -> REFUSE', (await planTam({ ...base, choix: async () => ({ ok: true, octets, params: P, certificats: { ok: false } }) })).etat === 'REFUSE');
t('a router other than the pack\'s -> refused', (await planTam({ ...base, lireContrat: async () => ({ prix: 5000000n, devBps: 1000n, routeur: '0x' + '9'.repeat(40) }) })).ok === false);
t('bad wallet refused', (await planTam({ ...base, wallet: 'x' })).etat === 'REFUSE');
// 2026-12-08: live, an empty wallet got PRET (not simulated) and router.pay would revert after the approve. USDC is read first.
let luPour = null;
const vide = await planTam({ ...base, soldeUsdc: async (w) => { luPour = w; return 0n; } });
t('empty wallet -> REFUSE, no calls', vide.etat === 'REFUSE' && !vide.calls && luPour === W);
t('the refusal names the price and the next step with the USDC address', /holds 0 USDC/.test(vide.pourquoi) && /costs 5 USDC/.test(vide.pourquoi)
  && vide.pourquoi.includes('tblock_plan_swap') && vide.pourquoi.includes(EP.USDC));
t('one raw unit short -> REFUSE', (await planTam({ ...base, soldeUsdc: async () => 4999999n })).etat === 'REFUSE');
t('exactly the price -> PRET', (await planTam({ ...base, soldeUsdc: async () => 5000000n })).etat === 'PRET');
t('balance unread -> NON_MESURE, never a pass', (await planTam({ ...base, soldeUsdc: async () => { throw new Error('429'); } })).etat === 'NON_MESURE');

const o = OUTILS.find((x) => x.name === 'tblock_plan_tam');
t('listed, read-only, wallet required, block optional', o && o.annotations.readOnlyHint && validerArguments(o, { wallet: W }) === null
  && validerArguments(o, {}) !== null && validerArguments(o, { wallet: W, block: W }) === null);
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server wires it under the plan budget, the same TAM server as /api/tam', s.includes('tblock_plan_tam: avecBudget((a) => planTam({ pack: EP_PACK, wallet: a.wallet, canon: canonTam,')
  && s.includes('const s = tamServeur(); await s.oeuvres().catch(() => null); return s.choix(null, a.block || null, w, ipN, null);'));
t('server injects the wallet USDC read', s.includes("soldeUsdc: async (w) => EP_PACK.word(await rpcRails('eth_call', [EP_PACK.VIEW.balanceOf(EP_PACK.USDC, w), 'latest'])),"));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
