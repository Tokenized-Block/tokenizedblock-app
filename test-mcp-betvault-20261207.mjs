// 2026-12-07: the 24/7 BetVault card as one MCP tool (mcp-betvault.js, tblock_plan_betvault).
// Pins: create = the page's bvMake sequence, only what is missing (agent vault -> setAgent(predicted BetVault) -> factory create(keeper,
// caps, style)); a wallet with a BetVault is refused; caps follow betvault.js capsCheck; deposit = exact approve (only when short) + deposit;
// withdraw_all / pause / resume / limits target the owner's BetVault; claim needs payoutOf(id, BetVault) > 0 (claimFor into the vault);
// the FIRST call is simulated from the owner and a revert is REFUSE. Bytes = betvault.js bvData / prediction.js data / agent-vault.js.
// Bound: a fake node; the live chain by the probe after the deploy.
import { readFileSync } from 'node:fs';
import { planBetvault, BV_ACTIONS } from './mcp-betvault.js';
import { bvData, BV_SEL } from './betvault.js';
import { data, SEL } from './prediction.js';
import { calldata, capsFromPanel, VAULT_PANEL_DEFAULTS } from './agent-vault.js';
import { OUTILS, validerArguments } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

const W = '0x' + '5'.repeat(40), F = '0x' + 'f'.repeat(40), G = '0x' + 'c'.repeat(40), K = '0x' + '1'.repeat(40), U = '0x' + 'e'.repeat(40);
const AVF = '0x' + 'a'.repeat(40), ST = '0x' + '2'.repeat(40), PRED = '0x' + '3'.repeat(40), AV = '0x' + '4'.repeat(40), BV = '0x' + '6'.repeat(40);
const w = (v) => BigInt(v).toString(16).padStart(64, '0'), aw = (x) => x.slice(2).padStart(64, '0');
const fake = (o = {}) => {
  const st = { vaultOf: null, avAdmitted: false, offered: false, gameFactory: AVF, bal: 10_000_000n, allow: 0n, payout: 0n, revert: null, ...o };
  const rpc = async (m, [c]) => {
    if (c.from) { if (st.revert && c.data.startsWith(st.revert)) throw new Error('execution reverted'); return '0x'; }
    const d = c.data;
    if (c.to === F && d.startsWith(BV_SEL.vaultOf)) return '0x' + aw(st.vaultOf || '0x' + '0'.repeat(40));
    if (c.to === F && d.startsWith(BV_SEL.predict)) return '0x' + aw(PRED);
    if (c.to === AVF && d.startsWith(SEL.predict)) return '0x' + aw(AV);
    if (c.to === G && d.startsWith(SEL.isFactoryVault)) return '0x' + w(st.avAdmitted ? 1 : 0);
    if (c.to === G && d === SEL.VAULT_FACTORY) return '0x' + aw(st.gameFactory);
    if (c.to === G && d.startsWith(SEL.offeredAgent)) return '0x' + aw(st.offered ? W : '0x' + '0'.repeat(40)) + aw(AV) + w(1) + w(2) + w(0);
    if (c.to === G && d.startsWith(SEL.payoutOf)) return '0x' + w(st.payout);
    if (c.to === U && d.startsWith(SEL.balanceOf)) return '0x' + w(st.bal);
    if (c.to === U && d.startsWith(SEL.allowance)) return '0x' + w(st.allow);
    throw new Error('unexpected ' + c.to + ' ' + d.slice(0, 10));
  };
  return rpc;
};
const pools = new Map([[ST, { tickSpacing: 100 }]]);
const cfg = (o, extra = {}) => ({ rpc: fake(o), factory: F, game: G, keeper: K, usdc: U,
  av: { factory: AVF, stocks: [ST], pools, calldata, capsFromPanel, defaults: VAULT_PANEL_DEFAULTS, vaultSurChaine: async () => ({ existe: false, vault: AV, why: null }) }, ...extra });
const plan = (a, o, extra) => planBetvault(cfg(o, extra), { wallet: W, ...a });
const CAPS = { perBet: '500000', perDay: '5000000' };

let p = await plan({ action: 'create', ...CAPS, style: 'follow' });
const D0 = VAULT_PANEL_DEFAULTS, vc = capsFromPanel({ perTrade: D0.cap, tradesPerDay: D0.day, volume24h: D0.vol, stopLossPct: D0.loss, paceMin: D0.pace, slippagePct: D0.vcSlip, reverseDelay: D0.vcInverse }).caps;
t('create from nothing: 3 calls in order, APPROBATIONS', p.etat === 'APPROBATIONS' && p.calls.length === 3);
t('1: the agent vault (agent-vault.js calldata.create)', p.calls[0].to === AVF && p.calls[0].data === calldata.create(ST, 100, vc));
t('2: setAgent(predicted BetVault, agent vault, caps) on the game', p.calls[1].to === G && p.calls[1].data === data.setAgent(PRED, AV, 500000n, 5000000n));
t('3: factory create(keeper, caps, style follow = 1)', p.calls[2].to === F && p.calls[2].data === bvData.create(K, 500000n, 5000000n, 1) && p.betVault === PRED && p.agentVault === AV);
p = await plan({ action: 'create', ...CAPS }, { avAdmitted: true });
t('agent vault already admitted: 2 calls, no vault creation', p.calls.length === 2 && p.calls[0].to === G);
p = await plan({ action: 'create', ...CAPS }, { avAdmitted: true, offered: true });
t('already offered: only create, simulated -> PRET', p.etat === 'PRET' && p.calls.length === 1 && p.calls[0].data === bvData.create(K, 500000n, 5000000n, 0));
t('a wallet with a BetVault -> REFUSE naming it', (await plan({ action: 'create', ...CAPS }, { vaultOf: BV })).pourquoi.includes(BV));
t('caps over 100 a day -> REFUSE', (await plan({ action: 'create', perBet: '500000', perDay: '200000000' })).pourquoi.includes('100 USDC'));
t('a bet under 0.10 -> REFUSE', (await plan({ action: 'create', perBet: '50000', perDay: '5000000' })).etat === 'REFUSE');
t('no keeper named -> REFUSE', (await plan({ action: 'create', ...CAPS }, {}, { keeper: null })).pourquoi.includes('keeper'));
t('the game reads another vault factory -> NON_MESURE', (await plan({ action: 'create', ...CAPS }, { gameFactory: '0x' + '9'.repeat(40) })).etat === 'NON_MESURE');
t('first call refused by the chain -> REFUSE', (await plan({ action: 'create', ...CAPS }, { avAdmitted: true, offered: true, revert: BV_SEL.create })).etat === 'REFUSE');

p = await plan({ action: 'deposit', amount: '2000000' }, { vaultOf: BV });
t('deposit: exact approve to the BetVault + deposit', p.etat === 'APPROBATIONS' && p.calls[0].data === data.approve(BV, 2000000n) && p.calls[1].to === BV && p.calls[1].data === bvData.deposit(2000000n));
t('deposit with allowance: deposit only, PRET', ((x) => x.etat === 'PRET' && x.calls.length === 1)(await plan({ action: 'deposit', amount: '2000000' }, { vaultOf: BV, allow: 10n ** 9n })));
t('deposit over the balance -> REFUSE', (await plan({ action: 'deposit', amount: '2000000' }, { vaultOf: BV, bal: 1n })).etat === 'REFUSE');
t('deposit without a BetVault -> REFUSE pointing to create', (await plan({ action: 'deposit', amount: '1' })).pourquoi.includes('create'));
t('withdraw_all -> withdrawAll on the BetVault', ((x) => x.etat === 'PRET' && x.calls[0].to === BV && x.calls[0].data === bvData.withdrawAll())(await plan({ action: 'withdraw_all' }, { vaultOf: BV })));
t('pause / resume -> setPaused(true / false)', (await plan({ action: 'pause' }, { vaultOf: BV })).calls[0].data === bvData.setPaused(true) && (await plan({ action: 'resume' }, { vaultOf: BV })).calls[0].data === bvData.setPaused(false));
t('limits -> setCaps(perBet, perDay, style balance = 3)', (await plan({ action: 'limits', ...CAPS, style: 'balance' }, { vaultOf: BV })).calls[0].data === bvData.setCaps(500000n, 5000000n, 3));
t('claim with a payout -> claimFor(id, BetVault) on the game', ((x) => x.etat === 'PRET' && x.calls[0].to === G && x.calls[0].data === bvData.claimFor(7, BV))(await plan({ action: 'claim', market: '7' }, { vaultOf: BV, payout: 300000n })));
t('claim with nothing -> REFUSE', (await plan({ action: 'claim', market: '7' }, { vaultOf: BV })).etat === 'REFUSE');
t('factory unread -> NON_MESURE', (await planBetvault({ ...cfg(), rpc: async () => { throw new Error('down'); } }, { action: 'pause', wallet: W })).etat === 'NON_MESURE');
t('no BetVault served / bad action -> REFUSE', (await plan({ action: 'pause' }, {}, { factory: null })).etat === 'REFUSE' && (await plan({ action: 'swap' })).etat === 'REFUSE');

const o = OUTILS.find((x) => x.name === 'tblock_plan_betvault');
t('listed read-only; enum = BV_ACTIONS; bad style refused', o && o.annotations.readOnlyHint && JSON.stringify(o.inputSchema.properties.action.enum) === JSON.stringify(BV_ACTIONS)
  && validerArguments(o, { action: 'create', wallet: W, style: 'yolo' }) !== null && validerArguments(o, { action: 'create', wallet: W, ...CAPS, style: 'fade' }) === null);
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server: the keeper /api/prediction/betvault names, the page\'s factories', s.includes("keeper: k && k.etat === 'ON' ? k.adresse : BETVAULT_ESSAI_KEEPER, usdc: USDC_BASE,")
  && s.includes('av: { factory: AGENT_VAULT_FACTORY, stocks: AGENT_VAULT_STOCKS, pools: POOLS_ACTIONS_AERODROME,'));
/* 2026-12-07: the create chain and approve + deposit as one eth_simulateV1 sequence (mcp-sim.js) */
{ const { avecSim } = await import('./test-sim-fake.mjs');
  const r = avecSim(fake()); const x = await planBetvault({ ...cfg(), rpc: r }, { wallet: W, action: 'create', ...CAPS, style: 'follow' });
  t('sim: create, the 3 calls simulated in order from the owner -> PRET', x.etat === 'PRET' && x.simule === true && r.log.length === 1 && r.log[0].length === 3
    && r.log[0].every((c) => c.from === W) && r.log[0].map((c) => c.data).join() === x.calls.map((c) => c.data).join());
  const y = await planBetvault({ ...cfg(), rpc: avecSim(fake(), { revertAt: 2 }) }, { wallet: W, action: 'create', ...CAPS });
  t('sim: create, the BetVault create reverts -> REFUSE at step 3', y.etat === 'REFUSE' && /step 3 of 3/.test(y.pourquoi) && y.calls.length === 0);
  const z = await planBetvault({ ...cfg({ vaultOf: BV }), rpc: avecSim(fake({ vaultOf: BV })) }, { wallet: W, action: 'deposit', amount: '2000000' });
  t('sim: approve + deposit -> PRET', z.etat === 'PRET' && z.calls.length === 2); }
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
