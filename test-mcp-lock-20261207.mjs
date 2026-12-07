// 2026-12-07: the Wallet card's TBLOCK lock as one MCP tool (mcp-lock.js, tblock_plan_lock).
// Pins: lock = the page's bytes (lock.js lockBatch: approve EXACTLY the amount, lock(amount, chain clock + days + 1 h)) + the weekly enroll;
// the chain's clock, not the server's; the LATER date said when the lock already runs longer; balance checked; no lock on top of a
// withdrawal request; the exits only when lock.js etatLock offers them; the whole sequence simulated; unread -> NON_MESURE.
// Bound: a fake node; the live chain by the probe after the deploy.
import * as LK from './lock.js';
import * as LW from './lock-weekly-app.js';
import { planLock } from './mcp-lock.js';
import { OUTILS, validerArguments } from './mcp-tblock.js';
import { avecSim } from './test-sim-fake.mjs';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

/* the module reads and calls lock.js's OWN contracts (one source for the read and the bytes): the fake answers on those */
const W = '0x' + '5'.repeat(40), L = LK.LOCK.toLowerCase(), T = LK.TBLOCK.toLowerCase(), WK = '0x' + 'd'.repeat(40), E18 = 10n ** 18n;
const NOW = 1_800_000_000; /* the chain clock; the server's Date.now() is elsewhere (2026) on purpose */
const w = (v) => BigInt(v).toString(16).padStart(64, '0');
const fake = (o = {}) => {
  const st = { bal: 5000n * E18, locked: 0n, active: 0n, unlockAt: 0n, requestedAt: 0n, withdrawableAt: 0n, down: false, ...o };
  return async (m, p) => {
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + NOW.toString(16) };
    if (st.down) throw new Error('down');
    const d = p[0].data, s = d.slice(2, 10);
    if (p[0].to === T && d.startsWith('0x70a08231')) return '0x' + w(st.bal);
    const k = { [LK.SEL.lockedOf]: st.locked, [LK.SEL.activeLockedOf]: st.active, [LK.SEL.unlockAtOf]: st.unlockAt, [LK.SEL.requestedAtOf]: st.requestedAt, [LK.SEL.withdrawableAtOf]: st.withdrawableAt }[s];
    if (p[0].to === L && k !== undefined) return '0x' + w(k);
    throw new Error('unexpected ' + d.slice(0, 10));
  };
};
const cfg = (o, sim = {}) => ({ rpc: avecSim(fake(o), sim), lock: L, weekly: WK });
const plan = (a, o, sim) => planLock(cfg(o, sim), { wallet: W, ...a });

let p = await plan({ action: 'lock', amount: String(1000n * E18), days: '30' });
const at = BigInt(NOW) + 30n * 86400n + BigInt(LK.MARGE_SECONDES);
t('lock: approve EXACTLY 1000 TBLOCK to the lock, lock(1000, chain clock + 30 d + 1 h), enroll weekly', p.etat === 'PRET' && p.calls.length === 3
  && p.calls[0].to === T && p.calls[0].data === '0x' + LK.SEL.approve + w(BigInt(L)) + w(1000n * E18)
  && p.calls[1].to === L && p.calls[1].data === '0x' + LK.SEL.lock + w(1000n * E18) + w(at)
  && p.calls[2].to === WK && p.calls[2].data === '0x' + LW.SEL.enroll + w(BigInt(W)));
t('the 3 calls simulated in one sequence from the wallet', p.simule === true && p.keepsLaterDate === false);
t('default 7 days', ((x) => x.days === 7 && x.calls[1].data.endsWith(w(BigInt(NOW) + 7n * 86400n + BigInt(LK.MARGE_SECONDES))))(await plan({ action: 'lock', amount: String(E18) })));
{ const far = BigInt(NOW) + 400n * 86400n;
  const x = await plan({ action: 'lock', amount: String(E18), days: '7' }, { locked: E18, active: E18, unlockAt: far });
  t('a lock already running longer: the LATER date said (keepsLaterDate)', x.etat === 'PRET' && x.keepsLaterDate === true && x.note.includes(new Date(Number(far) * 1000).toISOString().slice(0, 10))); }
t('more than the wallet holds -> REFUSE pointing to tblock_plan_swap', (await plan({ action: 'lock', amount: String(6000n * E18) })).pourquoi.includes('tblock_plan_swap'));
t('6 days / over MAX_JOURS -> REFUSE', (await plan({ action: 'lock', amount: String(E18), days: '6' })).etat === 'REFUSE' && (await plan({ action: 'lock', amount: String(E18), days: String(LK.MAX_JOURS + 1) })).etat === 'REFUSE');
t('a withdrawal requested -> no lock on top, cancel first', (await plan({ action: 'lock', amount: String(E18) }, { locked: E18, requestedAt: BigInt(NOW - 10), withdrawableAt: BigInt(NOW + 86400) })).pourquoi.includes('cancel_withdraw'));
t('the lock reverts after its approve -> REFUSE at step 2', ((x) => x.etat === 'REFUSE' && /step 2 of 3/.test(x.pourquoi) && x.calls.length === 0)(await plan({ action: 'lock', amount: String(E18) }, {}, { revertAt: 1 })));

/* the exits: only the one etatLock offers */
const actif = { locked: E18, active: E18, unlockAt: BigInt(NOW + 86400) };
t('active lock: request_withdraw PRET, withdraw / cancel REFUSE', (await plan({ action: 'request_withdraw' }, actif)).etat === 'PRET'
  && (await plan({ action: 'withdraw' }, actif)).etat === 'REFUSE' && (await plan({ action: 'cancel_withdraw' }, actif)).etat === 'REFUSE');
const demande = { locked: E18, active: 0n, unlockAt: BigInt(NOW + 86400), requestedAt: BigInt(NOW - 100), withdrawableAt: BigInt(NOW + 6 * 86400) };
t('requested, 7 days not over: cancel PRET, withdraw REFUSE', (await plan({ action: 'cancel_withdraw' }, demande)).etat === 'PRET' && (await plan({ action: 'withdraw' }, demande)).etat === 'REFUSE');
p = await plan({ action: 'withdraw' }, { ...demande, withdrawableAt: BigInt(NOW - 1) });
t('requested and 7 days over: withdraw() PRET', p.etat === 'PRET' && p.calls.length === 1 && p.calls[0].to === L && p.calls[0].data === '0x' + LK.SEL.withdraw);
t('no lock: every exit REFUSE', (await plan({ action: 'request_withdraw' })).etat === 'REFUSE');
t('lock unread -> NON_MESURE', (await plan({ action: 'lock', amount: String(E18) }, { down: true })).etat === 'NON_MESURE');
t('lock not served -> NON_MESURE', (await planLock({ ...cfg(), lock: null }, { wallet: W, action: 'lock', amount: '1' })).etat === 'NON_MESURE');
t('a served lock other than lock.js\'s (reads and bytes would split) -> NON_MESURE', (await planLock({ ...cfg(), lock: '0x' + 'e'.repeat(40) }, { wallet: W, action: 'lock', amount: '1' })).etat === 'NON_MESURE');

const o = OUTILS.find((x) => x.name === 'tblock_plan_lock');
t('listed read-only; schema refuses an unknown action / a decimal amount', o && o.annotations.readOnlyHint && validerArguments(o, { action: 'stake', wallet: W }) !== null
  && validerArguments(o, { action: 'lock', wallet: W, amount: '1.5' }) !== null && validerArguments(o, { action: 'lock', wallet: W, amount: '1', days: '30' }) === null);
t('the description\'s longest lock = lock.js MAX_JOURS (' + LK.MAX_JOURS + ')', o.description.includes('7 to ' + LK.MAX_JOURS) && o.inputSchema.properties.days.description.includes(String(LK.MAX_JOURS)));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
