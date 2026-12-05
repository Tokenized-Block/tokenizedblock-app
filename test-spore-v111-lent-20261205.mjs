/* test-spore-v111-lent-20261205.mjs -- Spore v1.11 value accounting (SECURITY-REVIEW-V111 L4): USDC a purse lent to its savings vault is
 *   still the Spore's own. The v1.11 keeper (lends: true) reads purse.lent(); its sleep test counts it; unread = never put to sleep on that
 *   round; an older keeper never reads it; the page counts it in a Spore's worth. A throw-away key generated here (never a real key).
 *   DOES NOT PROVE: a real node, the contract's lent() itself (forge-spore V111 / LendPurse do), a lending rule (the keeper does not lend). */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { adresseDe } from './signeur-secp256k1.js';
import { creerKeeperSpore } from './spore-keeper.js';
import { SP_SEL, SP_TOPIC, decideBody } from './spore.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };

/* (A) the sleep / wake decision */
{
  const B = '0x' + 'b'.repeat(40);
  /* principal 10, cash 2 (20 %): under any sleep line; with 8 lent it is worth 10 (100 %) */
  const b = { address: B, revealed: true, dna: 1n, commitBlock: 1, picks: [0], pickCount: 1, grownCount: 1, vaults: [], weightsBps: [10000], principal: 10_000_000n, cash: 2_000_000n, engaged: 0n, asleep: false };
  t('A1 nothing lent (lent 0 or absent): it sleeps as before', decideBody({ ...b, lent: 0n }, 100).kind === 'sleep' && decideBody(b, 100).kind === 'sleep', decideBody(b, 100).why);
  t('A2 8 USDC lent: worth 10 of 10, it does NOT sleep', decideBody({ ...b, lent: 8_000_000n }, 100).kind !== 'sleep', decideBody({ ...b, lent: 8_000_000n }, 100).why);
  t('A3 lent unread (null): never put to sleep on that round', decideBody({ ...b, lent: null }, 100).kind !== 'sleep', decideBody({ ...b, lent: null }, 100).why);
  const sl = { ...b, asleep: true, asleepRounds: 999 };
  t('A4 asleep, 8 lent, patient enough: wakes (the lent money counts back)', decideBody({ ...sl, lent: 8_000_000n }, 100).kind === 'wake' && decideBody({ ...sl, lent: 0n }, 100).kind !== 'wake', decideBody({ ...sl, lent: 8_000_000n }, 100).why);
  t('A5 asleep, lent unread: does not wake on a guess', decideBody({ ...sl, lent: null }, 100).kind !== 'wake');
}

/* (B) the keeper reads lent() only when it lends (v1.11), and hands it on */
const cle = '0x' + randomBytes(32).toString('hex'), moi = adresseDe(cle).toLowerCase();
const word = (x) => BigInt(x).toString(16).padStart(64, '0');
const F = '0x' + 'f'.repeat(40), A = '0x' + 'a'.repeat(40), U = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', PA = '0x' + 'ab'.repeat(20), M = '0x' + '4d'.repeat(20), P = '0x' + '11'.repeat(20);
const TS = 20_000 * 86400 + 3600, DAY = BigInt(Math.floor(TS / 86400)), DNA = 7n ** 90n;
function chaine(o = {}) {
  const c = { lent: 3_000_000n, lentRevert: false, purseA: PA, ...o };
  const lus = [];
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') { c.blocs = (c.blocs || 0) + 1; return { number: '0x64', timestamp: '0x' + (TS + c.blocs).toString(16), baseFeePerGas: '0x100000' }; }
    if (m === 'eth_getLogs') return p[0].fromBlock === '0xa' ? [{ topics: [SP_TOPIC.Hatched, '0x' + word(P)], data: '0x' + word(A) + word(15000000), blockNumber: '0xa' }] : [];
    if (m === 'eth_call') {
      const { to, data, from } = p[0], d = data.toLowerCase(), tl = to.toLowerCase();
      lus.push(tl + ':' + d.slice(0, 10));
      if (from) return '0x';
      if (tl === F && d === SP_SEL.KEEPER) return '0x' + word(moi);
      if (tl === F && d === SP_SEL.purseMaker) return '0x' + word(M);
      if (tl === M && d === SP_SEL.FACTORY) return '0x' + word(F);
      if (tl === M && d.startsWith(SP_SEL.purseOf)) return '0x' + word(c.purseA);
      if (tl === U) return '0x' + word(d.slice(-40) === PA.slice(2) ? 100_000n : 2_000_000n);
      if (tl === PA) {
        if (d === SP_SEL.lent) { if (c.lentRevert) throw new Error('execution reverted'); return '0x' + word(c.lent); }
        if (d === SP_SEL.familyBudget) return '0x' + word(750_000n);
        if (d === SP_SEL.fundCap) return '0x' + word(850_000n);
        if (d === SP_SEL.familyDay) return '0x' + word(DAY);
        return '0x' + word(0);
      }
      if (tl === A) {
        if (d === SP_SEL.dna) return '0x' + word(DNA);
        if (d === SP_SEL.picks) return '0x' + word(32) + word(1) + word(3);
        if (d === SP_SEL.grownCount) return '0x' + word(1);
        if (d === SP_SEL.keeper) return '0x' + word(moi);
        if (d === SP_SEL.principal) return '0x' + word(10_000_000n);
        if (d === SP_SEL.owners + word(0)) return '0x' + word(P);
        if (d === SP_SEL.purse) return '0x' + word(c.purseA);
        return '0x' + word(0);
      }
      return '0x' + word(0);
    }
    if (m === 'eth_estimateGas') return '0x30000';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x0';
    if (m === 'eth_sendRawTransaction') return '0x' + 'ab'.repeat(32);
    if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
    throw new Error('unexpected ' + m);
  };
  const k = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc, corpsParTour: 12, ...(c.plus || {}) });
  return { k, lus, c };
}
const lentLu = (lus) => lus.filter((x) => x === PA + ':' + SP_SEL.lent).length;
const corpsA = (k) => k.corps().find((x) => x.address === A);
{
  const { k, lus } = chaine({ plus: { lends: true } });
  await k.tour();
  const a = corpsA(k);
  t('B1 v1.11 keeper: lent() read on the purse the maker vouches for', lentLu(lus) >= 1, lus.filter((x) => x.startsWith(PA)).join(','));
  t('B2 v1.11 keeper: the page gets purse.lent as a string (3 USDC)', a && a.purse && a.purse.lent === '3000000', JSON.stringify(a && a.purse));
}
{
  const { k, lus } = chaine();
  await k.tour();
  const a = corpsA(k);
  t('B3 an older keeper (no lends): lent() never read, no lent field for the page', lentLu(lus) === 0 && a && a.purse && !('lent' in a.purse), JSON.stringify(a && a.purse));
}
{
  const { k } = chaine({ plus: { lends: true }, lentRevert: true });
  await k.tour();
  const a = corpsA(k);
  t('B4 v1.11 keeper, lent() reverts: lent = null (unknown), never 0', a && a.purse && a.purse.lent === null, JSON.stringify(a && a.purse));
}
{
  const { k, lus } = chaine({ plus: { lends: true }, purseA: '0x' + '0'.repeat(40) });
  await k.tour();
  const a = corpsA(k);
  t('B5 v1.11 keeper, no purse made yet: nothing lent (0), lent() not read', lentLu(lus) === 0 && a && a.purse && a.purse.lent === '0', JSON.stringify(a && a.purse));
}

/* (C) wiring */
{
  const S = readFileSync('serveur-web.js', 'utf8'), Pg = readFileSync('spore-page.js', 'utf8');
  t('C1 server: lends only on the v1.11 keeper', S.split('lends: true').length === 2 && /SPORE_V111_ADR, Number\(process\.env\.SPORE_FACTORY_V111_BLOCK \|\| 0\)\), factoryList: true, lends: true/.test(S));
  const value = (sp) => BigInt(sp.cash || 0);
  const worth = new Function('value', 'return ' + Pg.match(/const worth = (\(sp\) => [^;]+);/)[1])(value);
  t('C2 page worth: cash + purse + lent; unread lent (null) adds nothing', worth({ cash: '1', purse: { balance: '2', lent: '4' } }) === 7n && worth({ cash: '1', purse: { balance: '2', lent: null } }) === 3n && worth({ cash: '1' }) === 1n);
}
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
