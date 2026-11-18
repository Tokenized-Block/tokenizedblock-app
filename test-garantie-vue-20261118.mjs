/* test-garantie-vue-20261118.mjs -- claim-vue.js etatGarantie / planClaimGarantie / verifierRecu('garantie') on synthetic reads.
 *   PROVES: each state of a photographed week for a wallet (covered, not covered, the vault pays/paid, waiting, funding, to claim, over,
 *   claimed), that only A_RECLAMER makes a plan (to G, claim(e)), and that a receipt is judged on the GuaranteeClaimed event EMITTED BY G
 *   and the TBLOCK transfer from G (a forged event from another address pays nothing). Does NOT prove the rendering (claim.html). */
import * as CV from './claim-vue.js';
import { topic } from './keccak.js';
let ok = 0, ko = 0;
const t = (m, c, vu = '') => { if (c) ok++; else { ko++; console.log('KO', m, vu); } };
const UN = 10n ** 18n, W = '0x31e0dbc9038c82184b9fa6a90057a3ed500bde3b';
const NEED = 3_498_108n * UN, CLOSE = 3_900_000n * UN, OPENS = 2_000_000n, CLOSES = OPENS + 28n * 86400n;
const L = (locked, maintenant, vPaye = false) => ({ wallet: W, maintenant, moi: { locked }, v: { semaines: [{ e: 1n, claimed: vPaye }] }, g: { ok: true, semaines: [] } });
const gs = (x = {}) => ({ e: 1n, photo: NEED, need: NEED, opensAt: OPENS, closesAt: CLOSES, owed: { share: 300n * UN, bonus: 0n }, room: 1000n * UN, funded: 500n * UN, paid: 0n,
  claimed: false, closeNeed: CLOSE, ...x });
const cle = (g, l) => CV.etatGarantie(g, l).cle;
t('V not closed, lock >= need: covered', cle(gs({ opensAt: 0n, closesAt: 0n }), L(3_600_000n * UN, 1)) === 'COUVERT');
t('V not closed, lock < need: not covered, with the shortfall', (() => { const s = CV.etatGarantie(gs({ opensAt: 0n }), L(3_000_000n * UN, 1)); return s.cle === 'NON_COUVERT' && s.manque === NEED - 3_000_000n * UN; })());
t('the vault paid: nothing here', cle(gs(), L(3_600_000n * UN, OPENS, true)) === 'V_PAYE');
t('lock >= close need before the window: the vault pays', cle(gs(), L(4_000_000n * UN, OPENS - 1n)) === 'V_PAIE');
t('lock >= close need after the window opens: nothing here (not a price victim)', cle(gs(), L(4_000_000n * UN, OPENS)) === 'RIEN');
t('price victim before the window: waiting', cle(gs(), L(3_600_000n * UN, OPENS - 1n)) === 'ATTENTE');
t('price victim, lock under the guaranteed need: not covered', cle(gs(), L(3_000_000n * UN, OPENS)) === 'NON_COUVERT');
t('price victim, window open, funded: to claim', cle(gs(), L(3_600_000n * UN, OPENS)) === 'A_RECLAMER');
t('to claim = min(owed, room)', CV.etatGarantie(gs({ room: 100n * UN }), L(3_600_000n * UN, OPENS)).attendu === 100n * UN);
t('funded less than owed: funding', cle(gs({ funded: 200n * UN }), L(3_600_000n * UN, OPENS)) === 'PAS_FINANCE');
t('what was paid counts against what was funded', cle(gs({ funded: 500n * UN, paid: 300n * UN }), L(3_600_000n * UN, OPENS)) === 'PAS_FINANCE');
t('window over', cle(gs(), L(3_600_000n * UN, CLOSES)) === 'FENETRE_FINIE');
t('already claimed here', cle(gs({ claimed: true }), L(3_600_000n * UN, OPENS)) === 'RECLAMEE');
t('lock not read: not read, never a verdict', cle(gs(), { ...L(null, OPENS), moi: { locked: null } }) === 'NON_LU');
/* the plan */
const LA = { ...L(3_600_000n * UN, OPENS) }; LA.g.semaines.push(gs());
const p = CV.planClaimGarantie(LA, 1n, W);
t('plan: to G, claim(1)', p.ok && p.appel.to === CV.G && p.appel.data === '0x379607f5' + '0'.repeat(63) + '1', p.why || String(p.appel && p.appel.data));
const LC = { ...L(3_600_000n * UN, OPENS - 1n) }; LC.g.semaines.push(gs());
t('no plan while waiting', CV.planClaimGarantie(LC, 1n, W).ok === false);
t('no plan for another wallet', CV.planClaimGarantie(LA, 1n, '0x' + '22'.repeat(20)).ok === false);
/* the receipt */
const mot = (n) => BigInt(n).toString(16).padStart(64, '0'), adrT = (a) => '0x' + a.slice(2).padStart(64, '0');
const ev = (emetteur) => ({ address: emetteur, topics: [topic('GuaranteeClaimed(uint256,address,uint256,uint256)'), '0x' + mot(1), adrT(W)], data: '0x' + mot(300n * UN) + mot(0) });
const tr = (de, a, v) => ({ address: CV.TBLOCK, topics: [topic('Transfer(address,address,uint256)'), adrT(de), adrT(a)], data: '0x' + mot(v) });
const tx = { hash: '0x' + 'ab'.repeat(32), from: W, to: CV.G, input: p.appel.data, value: '0x0' };
const recu = (logs) => ({ transactionHash: tx.hash, status: '0x1', logs });
t('receipt ok: event from G, transfer from G', CV.verifierRecu(p, tx, recu([ev(CV.G), tr(CV.G, W, 300n * UN)])).ok === true);
t('receipt refused: the event comes from another address', CV.verifierRecu(p, tx, recu([ev('0x' + '99'.repeat(20)), tr(CV.G, W, 300n * UN)])).ok === false);
t('receipt refused: the transfer comes from another address', CV.verifierRecu(p, tx, recu([ev(CV.G), tr('0x' + '99'.repeat(20), W, 300n * UN)])).ok === false);
t('receipt refused: paid more than the event owed', CV.verifierRecu(p, tx, recu([ev(CV.G), tr(CV.G, W, 301n * UN)])).ok === false);
t('receipt refused: sent to V instead of G', CV.verifierRecu(p, { ...tx, to: CV.V }, recu([ev(CV.G), tr(CV.G, W, 300n * UN)])).ok === false);
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
