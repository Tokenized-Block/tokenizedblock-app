/* test-simulation-lue-20261206.mjs -- a simulation the chain REFUSED vs one that was simply NOT RUN (simulation-lue.js), and the keepers
 *   wired to it. Live 06/12: an eth_estimateGas with no result (BigInt(undefined)) paused a Spore fundPurse 10 min as "refused".
 *   (A) the reading; (B) scripted Spore keeper rounds on a fake node: a read failure is retried NEXT round, a revert still pauses;
 *   (C) every keeper's simulation catch asks simRefusee before counting a refusal. A throw-away key generated here.
 *   DOES NOT PROVE: every node's revert wording (measured on publicnode 06/12: "execution reverted" + data selector). */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { adresseDe } from './signeur-secp256k1.js';
import { creerKeeperSpore } from './spore-keeper.js';
import { SP_SEL, SP_TOPIC } from './spore.js';
import { LEND_SEL, lendData } from './spore-lend.js';
import { simRefusee } from './simulation-lue.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };

/* (A) */
t('A1 "execution reverted" (publicnode, measured): refused', simRefusee(new Error('execution reverted')) === true);
t('A2 a revert with only its selector in .data: refused', simRefusee(Object.assign(new Error('rpc error'), { data: '0xf512b278' })) === true && simRefusee(Object.assign(new Error('x'), { data: { data: '0xf512b278' } })) === true);
t('A3 BigInt(undefined) (an answer with no result -- the live case): NOT refused', (() => { try { BigInt(undefined); } catch (e) { return simRefusee(e) === false; } return false; })());
t('A4 429 / timeout / fetch failed / node rate limit: NOT refused', ['429 Too Many Requests', 'timeout', 'fetch failed', 'node rate limit'].every((m) => simRefusee(new Error(m)) === false));
t('A5 nothing / a non-selector data: NOT refused', simRefusee(null) === false && simRefusee(Object.assign(new Error('x'), { data: '0x12' })) === false);

/* (B) scripted rounds: a Spore with idle cash and the lending rule on wants fundPurse */
const NOW = 20_000 * 86400 + 3600;
const cle = '0x' + randomBytes(32).toString('hex'), moi = adresseDe(cle).toLowerCase();
const word = (x) => BigInt(x).toString(16).padStart(64, '0');
const A = '0x' + 'a'.repeat(40), PA = '0x' + 'ab'.repeat(20), F = '0x' + 'f'.repeat(40), U = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', M = '0x' + '4d'.repeat(20), OW = '0x' + '11'.repeat(20), SV = '0x' + '5e'.repeat(20);
function chaine(est) {
  const c = { n: 0 }, sent = [];
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') { c.n += 1; return { number: '0x64', timestamp: '0x' + (NOW + c.n).toString(16), baseFeePerGas: '0x100000' }; }
    if (m === 'eth_getLogs') return p[0].fromBlock === '0xa' ? [{ topics: [SP_TOPIC.Hatched, '0x' + word(OW)], data: '0x' + word(A) + word(15000000), blockNumber: '0xa' }] : [];
    if (m === 'eth_call') {
      const { to, data, from } = p[0], d = data.toLowerCase(), tl = to.toLowerCase();
      if (from) return '0x';
      if (tl === F && d === SP_SEL.KEEPER) return '0x' + word(moi);
      if (tl === F && d === SP_SEL.purseMaker) return '0x' + word(M);
      if (tl === M && d === SP_SEL.FACTORY) return '0x' + word(F);
      if (tl === M && d.startsWith(SP_SEL.purseOf)) return '0x' + word(PA);
      if (tl === U) return '0x' + word(d.slice(-40) === PA.slice(2) ? 200_000n : d.slice(-40) === A.slice(2) ? 20_000_000n : 0n);
      if (tl === SV && d === lendData.maxRedeem(PA)) return '0x' + word(0);
      if (tl === PA) {
        if (d === SP_SEL.lent) return '0x' + word(0);
        if (d === LEND_SEL.lendLimit) return '0x' + word(50_000_000n);
        if (d === LEND_SEL.SAVINGS) return '0x' + word(SV);
        if (d === SP_SEL.fundCap) return '0x' + word(100_000_000n);
        if (d === SP_SEL.familyDay) return '0x' + word(20_000);
        return '0x' + word(0);
      }
      if (tl === A) {
        if (d === SP_SEL.dna) return '0x' + word(7n ** 90n);
        if (d === SP_SEL.picks) return '0x' + word(32) + word(0);
        if (d === SP_SEL.keeper) return '0x' + word(moi);
        if (d === SP_SEL.principal) return '0x' + word(15_000_000n);
        if (d === SP_SEL.owners + word(0)) return '0x' + word(OW);
        if (d === SP_SEL.purse) return '0x' + word(PA);
        return '0x' + word(0);
      }
      return '0x' + word(0);
    }
    if (m === 'eth_estimateGas') return est(++c.est || (c.est = 1));
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x' + sent.length.toString(16);
    if (m === 'eth_sendRawTransaction') { sent.push(p[0].toLowerCase()); return '0x' + sent.length.toString(16).padStart(64, '0'); }
    if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
    throw new Error('unexpected ' + m);
  };
  const k = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: U, cle, keeperAttendu: moi, rpc, corpsParTour: 12, lends: true, lendRule: true });
  return { k, sent };
}
const fund = (sent) => sent.some((x) => x.includes(SP_SEL.fundPurse.replace(/^0x/, '')));
{
  const { k, sent } = chaine((n) => (n === 1 ? undefined : '0x30000'));
  await k.tour();
  const e1 = k.etat();
  t('B1 round 1, the estimate answers with no result: nothing sent, counted as a failed read, NOT as a refusal', sent.length === 0 && e1.compteurs.refusSimulation === 0 && e1.compteurs.lecturesRatees >= 1, JSON.stringify(e1.compteurs));
  await k.tour();
  t('B2 round 2 (seconds later), the node answers: the fundPurse goes -- no 10 min pause (the live bug)', fund(sent), JSON.stringify(k.etat().compteurs));
}
{
  const { k, sent } = chaine((n) => { if (n === 1) throw Object.assign(new Error('execution reverted'), { data: '0xf512b278' }); return '0x30000'; });
  await k.tour(); await k.tour();
  t('B3 NEGATIVE WITNESS: a real revert is still a refusal and still pauses (round 2 sends nothing)', sent.length === 0 && k.etat().compteurs.refusSimulation === 1, JSON.stringify(k.etat().compteurs));
}

/* (C) wiring */
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const K = { 'spore-keeper.js': 1, 'betvault-keeper.js': 1, 'close-keeper.js': 1, 'crown-resolver.js': 1, 'finale-resolver.js': 1, 'hearts-price-keeper.js': 1, 'lp-lock-keeper.js': 1, 'prediction-keeper.js': 2 };
for (const [f, n] of Object.entries(K)) {
  const s = lire(f);
  const guards = (s.match(/if \(!simRefusee\(e\)\) \{ st\.compteurs\.lecturesRatees \+= 1;/g) || []).length;
  const refusals = (s.match(/(st\.compteurs\.refusSimulation \+= 1|noterRefus\(cleRefus, prevu, quoi \+ ': simulation refused|caches\.refus\.set\(k, ts\); st\.compteurs\.refusOuverture)/g) || []).length;
  t('C ' + f + ': imports simRefusee; ' + n + ' simulation catch(es), each asks it before counting a refusal', /import \{ simRefusee \} from '\.\/simulation-lue\.js';/.test(s) && guards === n && refusals >= n, guards + ' guards / ' + refusals + ' refusal counts');
}
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
