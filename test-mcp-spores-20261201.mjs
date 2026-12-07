/* test-mcp-spores-20261201.mjs -- mcp-spores.js: tblock_spores (read) and tblock_plan_hatch (unsigned calls), through the MCP dispatcher.
 * AFFIRME: the colony and one Spore come from the /api/spores body (one source), moves filtered to that Spore; an unknown Spore is
 *   REFUSE; the hatch plan reads the factory bounds, the USDC balance and allowance, refuses out of bounds or short, adds an EXACT
 *   approve only when the allowance is short (APPROBATIONS), simulates the hatch from the wallet when no approve is needed (PRET or
 *   REFUSE with the reason), and splits the amount by FEE_BPS; nothing is signed or sent (the fake chain records no transaction).
 * NE PROUVE PAS: the live chain (the server wires the real rpc and the served factory). */
import { etatSpores, planHatch, resumeSpore } from './mcp-spores.js';
import { traiterMcp, OUTILS } from './mcp-tblock.js';
import { spData, SP_SEL } from './spore.js';
let ok = 0, ko = 0;
const t = (m, c, vu = '') => { if (c) ok++; else { ko++; console.log('KO  ' + m + (vu ? '\n      ' + String(vu).slice(0, 300) : '')); } };
const A = (n) => '0x' + n.toString(16).padStart(40, '0');
const S1 = A(0x51), S2 = A(0x52), P = A(0x1111), F = A(0xfac), U = A(0x05dc), W = A(0xa11ce);
const api = { ok: true, now: '2026-12-01T23:00:00.000Z', factory: F, keeper: A(0x4b),
  spores: [{ address: S1, owners: [P], revealed: true, temperamentName: 'calm', stage: 'adult', cash: '300000', principal: '2000000', vaults: [{ address: A(0x91), status: 1, value: '1110000', usdc: '120000' }], betAdmitted: true, betPerBet: '100000' },
    { address: S2, owners: [S1, A(0x53)], isChild: true, revealed: true, temperamentName: 'nervous', stage: 'baby', cash: '235121', principal: '3377938', vaults: [{ address: A(0x92), status: 1, value: '1317555', usdc: '193186' }] },
    { address: A(0x50), owners: [P], movedTo: S1, vaults: [] }],
  feed: [{ at: '2026-12-01T22:00:00Z', hash: '0x' + 'aa'.repeat(32), kind: 'claim', body: S1 }, { at: '2026-12-01T21:00:00Z', hash: '0x' + 'bb'.repeat(32), kind: 'growFeed', body: S2 }] };

/* (1) read */
{
  const r = etatSpores(api);
  t('colony: the living Spores only (a moved one is left out), with value in USDC', r.ok && r.count === 2 && r.spores.map((s) => s.address).join() === [S1, S2].join() && r.spores[0].valueUsdc === '1.41', JSON.stringify(r.spores));
  const one = etatSpores(api, S2.toUpperCase().replace('0X', '0x'));
  t('one Spore: its vaults (stock value = value - usdc), child, stage, and only ITS moves', one.ok && one.spore.isChild && one.spore.stage === 'baby' && one.spore.vaults[0].inStock === '1124369'
    && one.moves.length === 1 && one.moves[0].kind === 'growFeed', JSON.stringify(one).slice(0, 300));
  t('an unknown Spore: REFUSE; a body not read: NON_MESURE', etatSpores(api, A(0x99)).etat === 'REFUSE' && etatSpores(null).etat === 'NON_MESURE' && etatSpores({ ok: false }).etat === 'NON_MESURE');
  t('resumeSpore keeps raw units as strings (no float)', typeof resumeSpore(api.spores[0]).value === 'string' && resumeSpore(api.spores[0]).value === '1410000');
}
/* (2) the hatch plan on a fake chain */
const word = (n) => BigInt(n).toString(16).padStart(64, '0');
function chain({ min = 15_000_000n, max = 1_000_000_000n, fee = 1000n, bal = 50_000_000n, allow = 0n, simRefuse = false } = {}) {
  const sent = [];
  const rpc = async (m, p) => {
    if (m === 'eth_sendRawTransaction' || m === 'eth_sendTransaction') { sent.push(p); throw new Error('never'); }
    if (m !== 'eth_call') throw new Error('unexpected ' + m);
    const { to, data, from } = p[0], d = data.toLowerCase(), tl = to.toLowerCase();
    if (from) { if (simRefuse) throw new Error('execution reverted: BadAmount'); return '0x'; }
    if (tl === F && d === SP_SEL.MIN_DEPOSIT) return '0x' + word(min);
    if (tl === F && d === SP_SEL.MAX_DEPOSIT) return '0x' + word(max);
    if (tl === F && d === SP_SEL.FEE_BPS) return '0x' + word(fee);
    if (tl === U && d.startsWith(SP_SEL.balanceOf)) return '0x' + word(bal);
    if (tl === U && d.startsWith(SP_SEL.allowance)) return '0x' + word(allow);
    return '0x';
  };
  return { rpc, sent };
}
{
  const c = chain();
  const r = await planHatch({ rpc: c.rpc, factory: F, usdc: U, wallet: W, amount: '15000000' });
  t('allowance short: APPROBATIONS, an EXACT approve then hatch(15)', r.etat === 'APPROBATIONS' && r.calls.length === 2 && r.calls[0].data === spData.approve(F, 15_000_000n)
    && r.calls[1].data === spData.hatchAmount(15_000_000n) && r.calls[1].to === F, JSON.stringify(r).slice(0, 300));
  t('split by FEE_BPS: 1.50 to the holders vault, 13.50 to the Spore', r.split.holdersVaultTblock === '1500000' && r.split.spore === '13500000');
  t('nothing was ever sent', c.sent.length === 0);
}
{
  const r = await planHatch({ ...chain({ allow: 20_000_000n }), factory: F, usdc: U, wallet: W, amount: '20000000' });
  t('allowance enough: one call, simulated from the wallet: PRET', r.etat === 'PRET' && r.calls.length === 1 && /simulated/.test(r.pourquoi), JSON.stringify(r).slice(0, 200));
  const rr = await planHatch({ ...chain({ allow: 20_000_000n, simRefuse: true }), factory: F, usdc: U, wallet: W, amount: '20000000' });
  t('allowance enough but the simulation reverts: REFUSE with the reason', rr.etat === 'REFUSE' && /BadAmount/.test(rr.pourquoi));
}
{
  const low = await planHatch({ ...chain(), factory: F, usdc: U, wallet: W, amount: '14999999' });
  const high = await planHatch({ ...chain(), factory: F, usdc: U, wallet: W, amount: '1000000001' });
  const poor = await planHatch({ ...chain({ bal: 10_000_000n }), factory: F, usdc: U, wallet: W, amount: '15000000' });
  t('under the minimum / over the maximum: REFUSE, with the bounds', low.etat === 'REFUSE' && /between 15.00 and 1000.00/.test(low.pourquoi) && high.etat === 'REFUSE');
  t('not enough USDC: REFUSE, says how much it holds', poor.etat === 'REFUSE' && /holds 10.00 USDC/.test(poor.pourquoi));
  t('not enough USDC: the refusal names the next step with the USDC address', poor.pourquoi.includes('tblock_plan_swap') && poor.pourquoi.includes(U));
  t('no factory served: REFUSE', (await planHatch({ ...chain(), factory: null, usdc: U, wallet: W, amount: '15000000' })).etat === 'REFUSE');
}
/* (3) through the MCP dispatcher: listed, validated, routed */
{
  const names = OUTILS.map((o) => o.name);
  t('tools/list has tblock_spores and tblock_plan_hatch, both read-only', names.includes('tblock_spores') && names.includes('tblock_plan_hatch')
    && OUTILS.filter((o) => o.name.startsWith('tblock_spores') || o.name === 'tblock_plan_hatch').every((o) => o.annotations.readOnlyHint === true));
  const deps = { version: 't', outils: { tblock_spores: async (a) => etatSpores(api, a.spore || null), tblock_plan_hatch: async (a) => planHatch({ ...chain(), factory: F, usdc: U, wallet: a.wallet, amount: a.amount }) } };
  const r1 = await traiterMcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'tblock_spores', arguments: { spore: S1 } } }, deps);
  t('tools/call tblock_spores -> the Spore', r1.result.structuredContent.ok && r1.result.structuredContent.spore.address === S1);
  const r2 = await traiterMcp({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'tblock_plan_hatch', arguments: { wallet: W, amount: '1.5' } } }, deps);
  t('tools/call tblock_plan_hatch with a decimal amount: REFUSE by the schema (raw units only)', r2.result.structuredContent.etat === 'REFUSE');
  const r3 = await traiterMcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'tblock_plan_hatch', arguments: { wallet: W, amount: '15000000' } } }, deps);
  t('tools/call tblock_plan_hatch -> APPROBATIONS with 2 unsigned calls', r3.result.structuredContent.etat === 'APPROBATIONS' && r3.result.structuredContent.calls.length === 2);
}
console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
