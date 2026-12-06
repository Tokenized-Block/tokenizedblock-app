/* test-betvault-rien-du-20261206.mjs -- game884: the BetVault keeper (and its legacy claim-only pass) re-read payoutOf(id, vault) for EVERY
 *   bet on a finished market at EVERY round (prod 06/12, /sante sansEtiquette: ~500 eth_call / 10 min from betvault-keeper.js). On a settled /
 *   refunded market a payoutOf READ as 0 never changes again (stake, pots and outcome fixed, a claim is final): it is read once.
 *   Runs the REAL betvault-keeper.js (or the file given as argv[2], for the RED witness on the old version) on a fake chain.
 *   Proves: a 0 is read once over 4 rounds; an UNREAD payoutOf (node error) is read again every round; a payout > 0 is still claimed; a
 *   0 for one bet does not hide another bet's payout. DOES NOT PROVE: the prod count after the deploy (read /sante again). */
import { adresseDe } from './signeur-secp256k1.js';
import * as G from './prediction.js';
import * as B from './betvault.js';
const src = process.argv[2] ? new URL(process.argv[2], 'file:///' + process.cwd().replace(/\\/g, '/') + '/') : new URL('./betvault-keeper.js', import.meta.url);
const K = await import(src.href);
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + JSON.stringify(d) : '')); } };
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
const aw = (a) => a.slice(2).toLowerCase().padStart(64, '0');
const low = (x) => String(x).toLowerCase();
const V = '0x' + 'ab'.repeat(20), O = '0x' + 'cd'.repeat(20), MK = '0x' + '77'.repeat(20), F = '0x' + '66'.repeat(20);
const KEY = '0x' + '42'.repeat(32), KADR = adresseDe(KEY).toLowerCase();
const NOW = 1795627902;

function chaine(payouts) {
  const st = { sent: [], asked: {} };
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + NOW.toString(16), baseFeePerGas: '0x3b9aca0', number: '0x' + (200).toString(16) };
    if (m === 'eth_getLogs') return low(p[0].address) === F && p[0].topics[0] === B.BV_TOPIC.VaultCreated
      ? [{ topics: [B.BV_TOPIC.VaultCreated, '0x' + aw(O), '0x' + aw(V)], data: '0x' + aw(KADR) + w(5000000) + w(20000000) + w(1), blockNumber: '0x96' }] : [];
    if (m === 'eth_call') {
      const { to, data: d } = p[0];
      if (low(to) === MK && d.startsWith(G.SEL.payoutOf)) {
        const id = Number(BigInt('0x' + d.slice(10, 74)));
        st.asked[id] = (st.asked[id] || 0) + 1;
        const v = payouts[id];
        if (v === 'error') throw new Error('node error');
        return '0x' + w(v);
      }
      if (low(to) === MK && d.startsWith(B.BV_SEL.claimFor)) return '0x' + w(1);
      throw new Error('unexpected call ' + to + ' ' + d.slice(0, 10));
    }
    if (m === 'eth_estimateGas') return '0x30d40';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x5';
    if (m === 'eth_sendRawTransaction') { st.sent.push(p[0]); return '0x' + 'e'.repeat(64); }
    if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
    throw new Error('unexpected ' + m);
  };
  return { st, rpc };
}
const base = { cle: KEY, keeperAttendu: KADR, marche: MK, factory: F, factoryBlock: 100, sansParis: true };
const markets = [{ id: 3, state: 2 }, { id: 4, state: 3 }, { id: 5, state: 2 }];
const paris = [{ id: '3', agent: V }, { id: '4', agent: V }, { id: '5', agent: V }];

{ /* market 3 lost (0), market 4 refunded and already withdrawn (0), market 5 unread (node error) */
  const c = chaine({ 3: 0n, 4: 0n, 5: 'error' });
  const kp = K.creerKeeperBetVault({ ...base, rpc: c.rpc, lireMarches: async () => markets, lireParis: async () => paris });
  for (let i = 0; i < 4; i++) await kp.tour();
  t('a payoutOf read as 0 on a settled market is read ONCE over 4 rounds', c.st.asked[3] === 1, c.st.asked);
  t('the same on a refunded market', c.st.asked[4] === 1, c.st.asked);
  t('an UNREAD payoutOf (node error) is read again every round (never kept)', c.st.asked[5] === 4, c.st.asked);
  t('nothing sent', c.st.sent.length === 0);
}
{ /* a 0 for one bet never hides a payout for another: market 3 lost, market 5 pays */
  const c = chaine({ 3: 0n, 4: 0n, 5: 2425000n });
  const kp = K.creerKeeperBetVault({ ...base, rpc: c.rpc, lireMarches: async () => markets, lireParis: async () => paris });
  const r = await kp.tour();
  t('a payout > 0 is still claimed (claimFor 5)', r.fait === true && /claim market 5/.test(r.quoi) && c.st.sent.length === 1, r);
}
{ /* an open market is never kept: its payoutOf is not read at all (only finished markets are) */
  const c = chaine({ 3: 0n });
  const kp = K.creerKeeperBetVault({ ...base, rpc: c.rpc, lireMarches: async () => [{ id: 3, state: 1 }], lireParis: async () => [{ id: '3', agent: V }] });
  await kp.tour(); await kp.tour();
  t('an open market: payoutOf never read', !c.st.asked[3], c.st.asked);
}
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
