/* test-spore-lend-20261205.mjs -- Spore v1.11 lending rule (spore-lend.js) and its keeper wiring: (A) the pure decision, (B) the send guard,
 *   (C) scripted keeper rounds on a fake node: a braked Spore's savings come home to its PURSE (unlend max, never toBody), nothing at all
 *   with the rule off on an awake Spore, fundPurse then lend with it on, at most one lend a day. A throw-away key generated here.
 *   DOES NOT PROVE: a real node, the contract (forge-spore V111 / LendPurse fork tests do), the vault's liquidity on mainnet. */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { adresseDe } from './signeur-secp256k1.js';
import { creerKeeperSpore, verifierEnvoiSpore } from './spore-keeper.js';
import { SP_SEL, SP_TOPIC, spData } from './spore.js';
import { decideLend, lendData, LEND_SEL, UINT_MAX, MIN_LEND } from './spore-lend.js';
import { BORNES_DEFAUT } from './prediction-keeper.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const PA = '0x' + 'ab'.repeat(20), A = '0x' + 'a'.repeat(40), S = '0x' + 'b'.repeat(40);
const NOW = 20_000 * 86400 + 3600, TODAY = 20_000;

/* (A) the decision */
{
  const P = { address: PA, balance: 200_000n, fundCap: 100_000_000n, lent: 0n, lendLimit: 50_000_000n, maxRedeem: null };
  const e = { address: A, cash: 20_000_000n, asleep: false, braked: false, stage: 'adult', keeper: '0x' + '1'.repeat(40), dna: 1n, purse: P };
  const D = (x, o = {}) => decideLend(x, { rule: true, keep: 1_000_000n, budgetLeft: 0n, nowS: NOW, ...o });
  t('A1 rule off: an awake Spore with 18 idle USDC lends nothing', decideLend(e, { rule: false, keep: 1_000_000n, nowS: NOW }).kind === 'none');
  { const d = D(e); t('A2 rule on, idle cash in the body: fundPurse(cash - keep - 1 buffer) = 18 USDC first', d.kind === 'fundPurse' && d.amount === 18_000_000n, JSON.stringify(d, (k, v) => (typeof v === 'bigint' ? String(v) : v))); }
  { const d = D({ ...e, purse: { ...P, balance: 18_200_000n } }); t('A3 idle USDC in the purse: lend it, minus 0.20 kept for fees', d.kind === 'lend' && d.amount === 18_000_000n); }
  { const d = D({ ...e, purse: { ...P, balance: 18_200_000n }, }, { budgetLeft: 3_000_000n }); t('A4 today\'s family budget is kept in the purse (lend 15, not 18)', d.kind === 'lend' && d.amount === 15_000_000n); }
  { const d = D({ ...e, purse: { ...P, balance: 60_200_000n, lent: 40_000_000n } }); t('A5 never past its lend limit (50: 40 lent, 10 more)', d.kind === 'lend' && d.amount === 10_000_000n); }
  t('A15 under 5 USDC of room left in its limit (47 of 50 lent): nothing, even with 18 spare', D({ ...e, purse: { ...P, balance: 18_200_000n, lent: 47_000_000n } }).kind === 'none');
  t('A6 under 5 USDC idle: nothing (not worth its gas)', D({ ...e, cash: 6_900_000n }).kind === 'none' && D({ ...e, cash: 7_000_000n }).kind === 'fundPurse');
  t('A7 lent today already: no second lend', D({ ...e, purse: { ...P, balance: 18_200_000n } }, { done: { lend: TODAY } }).kind === 'none');
  t('A8 lend limit reached / limit unread / lent unread: nothing', D({ ...e, purse: { ...P, lent: 50_000_000n } }).kind === 'none' && D({ ...e, purse: { ...P, lendLimit: null } }).kind === 'none' && D({ ...e, purse: { ...P, lent: null } }).kind === 'none');
  t('A9 asleep, a child not adult, keeper revoked: nothing', D({ ...e, asleep: true }).kind === 'none' && D({ ...e, stage: 'young' }).kind === 'none' && D({ ...e, keeper: '0x' + '0'.repeat(40) }).kind === 'none');
  { const d = D({ ...e, cash: 200_000n, purse: { ...P, balance: 3_200_000n, lent: 10_000_000n } });
    t('A10 cash under its reserve: the purse\'s spare goes back to the body first (0.80)', d.kind === 'toBody' && d.amount === 800_000n); }
  { const d = D({ ...e, cash: 200_000n, purse: { ...P, balance: 200_000n, lent: 10_000_000n } });
    t('A11 cash under its reserve, purse empty: unlend what is missing (0.80), once a day', d.kind === 'unlend' && d.amount === 800_000n
      && D({ ...e, cash: 200_000n, purse: { ...P, balance: 200_000n, lent: 10_000_000n } }, { done: { unlend: TODAY } }).kind === 'none'); }
  const br = { ...e, braked: true, asleep: true, purse: { ...P, lent: 3_000_000n, maxRedeem: 1_000_000_000n } };
  t('A12 braked, shares left, the vault lets some out: unlend(max), even with the rule OFF', decideLend(br, { rule: false, nowS: NOW }).kind === 'unlend' && decideLend(br, { rule: false, nowS: NOW }).amount === UINT_MAX);
  t('A13 braked: the vault lets nothing out (0) or unread: nothing sent', decideLend({ ...br, purse: { ...br.purse, maxRedeem: 0n } }, { nowS: NOW }).kind === 'none' && decideLend({ ...br, purse: { ...br.purse, maxRedeem: null } }, { nowS: NOW }).kind === 'none');
  t('A14 braked: never toBody, never lend (even with spare in its purse)', !['toBody', 'lend', 'fundPurse'].includes(decideLend({ ...br, cash: 0n, purse: { ...br.purse, balance: 9_000_000n, maxRedeem: 0n } }, { rule: true, keep: 1_000_000n, nowS: NOW }).kind));
}

/* (B) the guard */
{
  const base = { chainId: 8453, value: 0n, gas: 300000n, maxFeePerGas: 1000000n };
  const by = (o = {}) => new Map([[A, { purse: PA, balance: 9_000_000n, fundCap: 100_000_000n, budgetLeft: 0n, lent: 4_000_000n, lendRoom: 6_000_000n, ...o }]]);
  const g = (kind, amt, { to = PA, data = null, o = {}, braked = false, body = A } = {}) => { try { verifierEnvoiSpore({ ...base, to, data: data || lendData[kind](amt) }, { spores: new Set([A, S]), factory: '0x' + 'f'.repeat(40), chainId: 8453, bornes: { ...BORNES_DEFAUT, gasMaxParTx: 8000000 }, prevu: { kind, body, amount: amt }, purses: { byBody: by(o), braked: new Set(braked ? [A] : []) } }); return null; } catch (e) { return e.message; } };
  t('B1 lend within room and balance, on its own purse: allowed', g('lend', 6_000_000n) === null);
  t('B2 lend over its room (6) or over the purse balance: refused', g('lend', 6_000_001n) !== null && g('lend', 5_000_000n, { o: { balance: 4_000_000n } }) !== null);
  t('B3 lend sent to the body, to another address, or for an unknown body: refused', g('lend', 1n, { to: A }) !== null && g('lend', 1n, { to: '0x' + 'e'.repeat(40) }) !== null && g('lend', 1n, { body: '0x' + 'e'.repeat(40) }) !== null);
  t('B4 lend with lent / room unread (an older keeper\'s facts): refused', g('lend', 1n, { o: { lent: null } }) !== null && g('lend', 1n, { o: { lendRoom: null } }) !== null && g('lend', 1n, { o: { lent: undefined, lendRoom: undefined } }) !== null);
  t('B5 a braked Spore never lends', g('lend', 1n, { braked: true }) !== null);
  t('B6 unlend at most what it lent (4); braked: max only', g('unlend', 4_000_000n) === null && g('unlend', 4_000_001n) !== null && g('unlend', UINT_MAX, { braked: true }) === null && g('unlend', 1_000_000n, { braked: true }) !== null);
  t('B7 toBody within the purse balance; never on a braked Spore', g('toBody', 9_000_000n) === null && g('toBody', 9_000_001n) !== null && g('toBody', 1n, { braked: true }) !== null);
  t('B8 data not as planned / zero: refused', g('lend', 1_000_000n, { data: lendData.lend(2_000_000n) }) !== null && g('unlend', 0n) !== null
    && g('toBody', 1_000_000n, { data: '0xa9059cbb' + A.slice(2).padStart(64, '0') + (1_000_000).toString(16).padStart(64, '0') }) !== null);
}

/* (C) keeper rounds */
const cle = '0x' + randomBytes(32).toString('hex'), moi = adresseDe(cle).toLowerCase();
const word = (x) => BigInt(x).toString(16).padStart(64, '0');
const F = '0x' + 'f'.repeat(40), U = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', M = '0x' + '4d'.repeat(20), OW = '0x' + '11'.repeat(20), SV = '0x' + '5e'.repeat(20);
const DNA = 7n ** 90n, DAY = BigInt(TODAY);
function chaine(o = {}) {
  const c = { lent: 0n, lendLimit: 50_000_000n, maxRedeem: 0n, purseBal: 200_000n, cash: 20_000_000n, braked: false, ...o };
  const sent = [];
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') { c.blocs = (c.blocs || 0) + 1; return { number: '0x64', timestamp: '0x' + (NOW + c.blocs).toString(16), baseFeePerGas: '0x100000' }; }
    if (m === 'eth_getLogs') return p[0].fromBlock === '0xa' ? [{ topics: [SP_TOPIC.Hatched, '0x' + word(OW)], data: '0x' + word(A) + word(15000000), blockNumber: '0xa' }] : [];
    if (m === 'eth_call') {
      const { to, data, from } = p[0], d = data.toLowerCase(), tl = to.toLowerCase();
      if (from) return '0x';
      if (tl === F && d === SP_SEL.KEEPER) return '0x' + word(moi);
      if (tl === F && d === SP_SEL.purseMaker) return '0x' + word(M);
      if (tl === M && d === SP_SEL.FACTORY) return '0x' + word(F);
      if (tl === M && d.startsWith(SP_SEL.purseOf)) return '0x' + word(PA);
      if (tl === U) return '0x' + word(d.slice(-40) === PA.slice(2) ? c.purseBal : d.slice(-40) === A.slice(2) ? c.cash : 0n);
      if (tl === SV && d === lendData.maxRedeem(PA)) return '0x' + word(c.maxRedeem);
      if (tl === PA) {
        if (d === SP_SEL.lent) return '0x' + word(c.lent);
        if (d === LEND_SEL.lendLimit) return '0x' + word(c.lendLimit);
        if (d === LEND_SEL.SAVINGS) return '0x' + word(SV);
        if (d === SP_SEL.familyBudget) return '0x' + word(0);
        if (d === SP_SEL.fundCap) return '0x' + word(100_000_000n);
        if (d === SP_SEL.familyDay) return '0x' + word(DAY);
        return '0x' + word(0);
      }
      if (tl === A) {
        if (d === SP_SEL.dna) return '0x' + word(DNA);
        if (d === SP_SEL.picks) return '0x' + word(32) + word(0);
        if (d === SP_SEL.grownCount) return '0x' + word(0);
        if (d === SP_SEL.keeper) return '0x' + word(moi);
        if (d === SP_SEL.principal) return '0x' + word(c.braked ? 0n : 15_000_000n);
        if (d === SP_SEL.asleep) return '0x' + word(c.braked ? 1 : 0);
        if (d === SP_SEL.braked) return '0x' + word(c.braked ? 1 : 0);
        if (d === SP_SEL.owners + word(0)) return '0x' + word(OW);
        if (d === SP_SEL.purse) return '0x' + word(PA);
        return '0x' + word(0);
      }
      return '0x' + word(0);
    }
    if (m === 'eth_estimateGas') return '0x30000';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x' + sent.length.toString(16);
    if (m === 'eth_sendRawTransaction') { sent.push(p[0].toLowerCase()); return '0x' + (sent.length.toString(16)).padStart(64, '0'); }
    if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
    throw new Error('unexpected ' + m);
  };
  const k = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc, corpsParTour: 12, lends: true, ...(c.plus || {}) });
  return { k, sent, c };
}
const has = (raw, hex) => raw.includes(hex.replace(/^0x/, '').toLowerCase());
const anyLend = (sent) => sent.some((x) => has(x, LEND_SEL.lend) || has(x, LEND_SEL.unlend) || has(x, LEND_SEL.toBody) || has(x, SP_SEL.fundPurse));
{
  const { k, sent } = chaine({ braked: true, lent: 3_000_000n, maxRedeem: 2_000_000_000n });
  const r = await k.tour();
  t('C1 braked, shares left, the vault lets some out: unlend(max) sent ON its purse (rule off)', sent.length === 1 && has(sent[0], lendData.unlend(UINT_MAX)) && has(sent[0], PA), JSON.stringify(r));
}
{
  const { k, sent } = chaine({ braked: true, lent: 3_000_000n, maxRedeem: 0n });
  await k.tour();
  t('C2 braked, the vault lets nothing out: nothing sent', sent.length === 0);
}
{
  const { k, sent } = chaine();
  await k.tour(); await k.tour();
  t('C3 rule OFF (default), awake with 20 idle USDC: no lending call in two rounds', !anyLend(sent), sent.length);
}
{
  const { k, sent, c } = chaine({ plus: { lendRule: true } });
  const r1 = await k.tour();
  t('C4 rule on: fundPurse first (body -> its purse)', sent.length === 1 && has(sent[0], SP_SEL.fundPurse) && !has(sent[0], LEND_SEL.lend), JSON.stringify(r1));
  c.purseBal = 19_200_000n; c.cash = 1_000_000n;
  const r2 = await k.tour();
  t('C5 next round: lend(19.00) ON its purse', sent.length === 2 && has(sent[1], lendData.lend(19_000_000n)) && has(sent[1], PA), JSON.stringify(r2));
  c.purseBal = 5_400_000n; c.lent = 19_000_000n;
  await k.tour();
  t('C6 more idle the same day: no second lend', sent.length === 2 || !has(sent[2], LEND_SEL.lend), sent.length);
}
{
  const S2 = readFileSync('serveur-web.js', 'utf8');
  t('D1 server: the rule only with SPORE_LEND=on, on the v1.11 keeper', S2.includes("factoryList: true, lends: true, lendRule: process.env.SPORE_LEND === 'on',") && S2.split('lendRule').length === 2);
  t('D2 MIN_LEND is 5 USDC', MIN_LEND === 5_000_000n);
  const Pg = readFileSync('spore-page.js', 'utf8');
  t('D3 page: a braked v1.11 Spore says what waits in its purse and that the brake collects it; no new button, no lending call from the page',
    Pg.includes('waits in its purse: the brake above sends it to your wallet') && Pg.includes('its keeper brings it back by itself') && !/unlend|toBody\(|lendData/.test(Pg));
}
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
