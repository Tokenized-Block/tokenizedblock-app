// 2026-12-07: the Bank tab as MCP tools (mcp-banque.js: tblock_bank_markets, tblock_plan_bank).
// Pins: each English action reaches the right banque-morpho.js planner with the right arguments (garantie/emprunt/montant/tout, the
// basket lines); bad arguments are refused BEFORE any planner runs; only a PRET plan carries calls; a planner that throws is NON_MESURE;
// the market list is trimmed from the /api/banque/marches body; the validator now takes a boolean and an array; server wiring.
// Bound: fake planners; the planners' own simulation is theirs (banque-morpho tests) and the live probe after the deploy.
import { readFileSync } from 'node:fs';
import { planBanque, etatBanque, BANK_ACTIONS, BASKET_MAX } from './mcp-banque.js';
import { PANIER_MAX } from './banque-morpho.js';
import { OUTILS, validerArguments } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

const W = '0x' + '5'.repeat(40), M = '0x' + 'ab'.repeat(32), M2 = '0x' + 'cd'.repeat(32);
const vu = [];
const fake = (etat = 'PRET') => Object.fromEntries(['emprunter', 'panier', 'preter', 'retirer', 'rembourser', 'retirerpret'].map((k) => [k, async (x) => {
  vu.push([k, x]); return { etat, pourquoi: etat === 'PRET' ? null : 'no', aSigner: etat === 'PRET' ? [{ to: '0xAA' + '0'.repeat(38), data: '0x1234', value: '0x0', nom: 'step' }] : [], resume: { k } }; }]));
const run = async (a, f = fake()) => { vu.length = 0; const r = await planBanque(a, f); return { r, appel: vu[0] }; };

let { r, appel } = await run({ action: 'borrow', wallet: W, market: M, collateral: '1000', borrow: '500' });
t('borrow -> planEmprunter(compte, id, garantie, emprunt)', appel[0] === 'emprunter' && appel[1].compte === W && appel[1].id === M && appel[1].garantie === 1000n && appel[1].emprunt === 500n);
t('PRET carries the calls (lower-case to, its label)', r.ok && r.etat === 'PRET' && r.calls.length === 1 && r.calls[0].to === '0xaa' + '0'.repeat(38) && r.calls[0].what === 'step');
t('borrow without collateral -> garantie 0', (await run({ action: 'borrow', wallet: W, market: M, borrow: '5' })).appel[1].garantie === 0n);
t('borrow without borrow -> REFUSE, no planner', (await run({ action: 'borrow', wallet: W, market: M })).r.etat === 'REFUSE' && vu.length === 0);
t('lend -> planPreter(montant)', ((x) => x[0] === 'preter' && x[1].montant === 7n)((await run({ action: 'lend', wallet: W, market: M, amount: '7' })).appel));
t('withdraw_collateral -> planRetirerGarantie', (await run({ action: 'withdraw_collateral', wallet: W, market: M, amount: '7' })).appel[0] === 'retirer');
t('repay all -> planRembourser(tout, montant null)', ((x) => x[0] === 'rembourser' && x[1].tout === true && x[1].montant === null)((await run({ action: 'repay', wallet: W, market: M, all: true })).appel));
t('withdraw_lend amount -> planRetirerPret(montant, tout false)', ((x) => x[0] === 'retirerpret' && x[1].montant === 9n && x[1].tout === false)((await run({ action: 'withdraw_lend', wallet: W, market: M, amount: '9' })).appel));
t('repay with neither amount nor all -> REFUSE', (await run({ action: 'repay', wallet: W, market: M })).r.etat === 'REFUSE' && vu.length === 0);
({ r, appel } = await run({ action: 'basket', wallet: W, lines: [{ market: M, collateral: '10', borrow: '1' }, { market: M2, borrow: '2' }] }));
t('basket -> planEmprunterPanier(lignes)', appel[0] === 'panier' && appel[1].lignes.length === 2 && appel[1].lignes[1].garantie === 0n && appel[1].lignes[0].id === M);
t('basket of 6 -> REFUSE (PANIER_MAX = BASKET_MAX)', BASKET_MAX === PANIER_MAX && (await run({ action: 'basket', wallet: W, lines: Array(6).fill({ market: M, borrow: '1' }) })).r.etat === 'REFUSE');
t('basket line with a bad id -> REFUSE', (await run({ action: 'basket', wallet: W, lines: [{ market: '0x12', borrow: '1' }] })).r.etat === 'REFUSE' && vu.length === 0);
t('bad market id -> REFUSE pointing to tblock_bank_markets', (await run({ action: 'lend', wallet: W, market: '0x12', amount: '1' })).r.pourquoi.includes('tblock_bank_markets'));
t('bad wallet / action -> REFUSE', (await run({ action: 'lend', wallet: 'x', market: M, amount: '1' })).r.etat === 'REFUSE' && (await run({ action: 'swap', wallet: W })).r.etat === 'REFUSE');
t('REFUSE from the planner -> no calls', ((x) => x.etat === 'REFUSE' && !x.ok && x.calls.length === 0)((await run({ action: 'lend', wallet: W, market: M, amount: '1' }, fake('REFUSE'))).r));
t('planner throws -> NON_MESURE', (await run({ action: 'lend', wallet: W, market: M, amount: '1' }, { preter: async () => { throw new Error('node'); } })).r.etat === 'NON_MESURE');

const body = { ok: true, etat: 'LU', source: 'blue-api.morpho.org', fraisEmpruntBps: 10, fraisPretBps: 5, fraisSortieBps: 0, lu: 'x',
  marches: [{ id: M, garantie: { adr: '0x1', symbole: 'NVDAc', decimales: 18 }, pret: { adr: '0x2', symbole: 'USDC', decimales: 6 }, lltv: '77', listeParMorpho: true, disponibleBrut: '123', apyEmprunt: 0.05 }] };
const e = etatBanque(body, { ok: true });
t('markets trimmed: id, collateral symbol, loan, available raw, fees', e.etat === 'PRET' && e.markets[0].collateral.symbol === 'NVDAc' && e.markets[0].availableRaw === '123' && e.serviceFeeBps.borrow === 10 && e.positions.ok);
t('markets unread -> NON_MESURE', etatBanque({ ok: false, pourquoi: 'Morpho markets not read' }).etat === 'NON_MESURE' && etatBanque(null).etat === 'NON_MESURE');

const pb = OUTILS.find((x) => x.name === 'tblock_plan_bank'), bm = OUTILS.find((x) => x.name === 'tblock_bank_markets');
t('both listed read-only; enum = BANK_ACTIONS', pb && bm && pb.annotations.readOnlyHint && bm.annotations.readOnlyHint && JSON.stringify(pb.inputSchema.properties.action.enum) === JSON.stringify(BANK_ACTIONS));
t('validator: boolean all, array lines accepted; wrong types refused', validerArguments(pb, { action: 'repay', wallet: W, market: M, all: true }) === null
  && validerArguments(pb, { action: 'basket', wallet: W, lines: [{ market: M, borrow: '1' }] }) === null
  && validerArguments(pb, { action: 'repay', wallet: W, all: 'yes' }) !== null && validerArguments(pb, { action: 'basket', wallet: W, lines: 'x' }) !== null
  && validerArguments(pb, { action: 'basket', wallet: W, lines: Array(6).fill({}) }) !== null);
t('validator still refuses a non-string for a string field', validerArguments(pb, { action: 'lend', wallet: W, amount: 5 }) !== null);
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server: same planners on rpcNaissance as /api/banque/plan, under the plan budget', s.includes("tblock_plan_bank: avecBudget((a) => planBanque(a, {")
  && s.includes('emprunter: (x) => planEmprunter({ rpc: rpcNaissance, ...x }), panier: (x) => planEmprunterPanier({ rpc: rpcNaissance, ...x }),'));
t('server: /api/banque/marches and the tool share lireBanqueMarches()', s.includes('lireBanqueMarches().then((r) => rendreB(') && s.includes('const m = await lireBanqueMarches().catch(() => null);'));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
