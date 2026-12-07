/* mcp-lock.js -- 2026-12-07: the Wallet card's TBLOCK lock (app.html, lock.js TBlockLock + lock-weekly-app.js) as one MCP tool,
 *   tblock_plan_lock {wallet, action, amount, days}. READ the wallet's lock on chain, then PLAN unsigned calls for its own wallet;
 *   nothing here holds a key, signs or sends.
 *   - lock: the page's button, one batch: approve EXACTLY the amount to the lock, lock(amount, date) (lock.js lockBatch: the chain's clock +
 *     days + 1 h of margin, 7 days to MAX_JOURS), then enroll in THE weekly lock rewards (lock-weekly-app.js enrollWeeklyCall: it never
 *     reverts, no lock = it records nothing). TBlockLock keeps the LATER of the stored date and the asked one: said with the date.
 *   - request_withdraw / cancel_withdraw / withdraw: only the ONE exit lock.js etatLock offers now (request, then 7 days, then withdraw).
 *   Every plan is simulated from the wallet as one eth_simulateV1 sequence (mcp-sim.js).
 *   NE PROUVE PAS: a weekly reward — a week pays only enrolled holders MARKED as having played it (the claim page counts it). */
import * as LK from './lock.js';
import * as LW from './lock-weekly-app.js';
import { simulerPlan } from './mcp-sim.js';
import { selecteur } from './keccak.js';

const BALANCE_OF = '0x' + String(selecteur('balanceOf(address)')).replace(/^0x/, '').slice(0, 8);
export const LOCK_ACTIONS = Object.freeze(['lock', 'request_withdraw', 'cancel_withdraw', 'withdraw']);
const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const m64 = (a) => low(a).slice(2).padStart(64, '0');
const mot = (h) => { const m = String(h || '').replace(/^0x/, '').slice(0, 64); return m.length === 64 ? BigInt('0x' + m) : null; };
const jour = (s) => new Date(Number(s) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const EXIT = Object.freeze({ request_withdraw: ['demander', LK.requestWithdrawCall, 'request the withdrawal: perks stop now, the TBLOCK can be taken back in ' + LK.RETRAIT_JOURS + ' days'],
  cancel_withdraw: ['annuler', LK.cancelWithdrawCall, 'cancel the withdrawal request: the lock and its points continue'],
  withdraw: ['retirer', LK.withdrawCall, 'take the TBLOCK back to the wallet'] });

/** cfg = { rpc, lock (= LK.LOCK when served), weekly (LW.WEEKLY or null) }; a = tool args (amount = raw TBLOCK units, days) */
export async function planLock(cfg, a) {
  /* the reads and the calls on the SAME contracts: lock.js builds its calls on LK.LOCK / LK.TBLOCK, so those are read too (cfg.lock only
   *   says whether the server serves it, and must be that one) */
  const { rpc } = cfg, act = low(a && a.action), w = low(a && a.wallet), L = low(LK.LOCK), T = low(LK.TBLOCK);
  const non = (pourquoi, etat = 'REFUSE', x = {}) => ({ ok: false, etat, action: act, pourquoi, calls: [], ...x });
  if (!LOCK_ACTIONS.includes(act)) return non('action must be one of ' + LOCK_ACTIONS.join(', '));
  if (!ADR.test(w)) return non('wallet must be a whole address');
  if (!ADR.test(L) || low(cfg.lock) !== L) return non('the TBLOCK lock is not served on this server', 'NON_MESURE');
  const lire = async (to, data) => { try { return mot(await rpc('eth_call', [{ to, data }, 'latest'])); } catch (_) { return null; } };
  const v = (sel) => lire(L, '0x' + sel + m64(w));
  const [bal, locked, active, unlockAt, requestedAt, withdrawableAt] = await Promise.all([lire(T, BALANCE_OF + m64(w)),
    v(LK.SEL.lockedOf), v(LK.SEL.activeLockedOf), v(LK.SEL.unlockAtOf), v(LK.SEL.requestedAtOf), v(LK.SEL.withdrawableAtOf)]);
  if ([bal, locked, active, unlockAt, requestedAt, withdrawableAt].some((x) => x === null)) return non('the wallet lock or TBLOCK balance was not read', 'NON_MESURE');
  let now;
  try { const b = await rpc('eth_getBlockByNumber', ['latest', false]); now = Number(BigInt(b.timestamp)); } catch (_) { return non('the chain clock was not read', 'NON_MESURE'); }
  const etat = LK.etatLock({ locked, active, unlockAt, requestedAt, withdrawableAt, maintenantSec: now });
  const lu = { lockedRaw: String(locked), activeRaw: String(active), unlockAt: unlockAt > 0n ? jour(unlockAt) : null, state: etat.texte };
  let calls, extra = {};
  if (act === 'lock') {
    if (!/^[1-9][0-9]{0,40}$/.test(String(a.amount || ''))) return non('amount is raw TBLOCK units (18 decimals), above zero', 'REFUSE', lu);
    const amount = BigInt(a.amount), days = Number(a.days == null ? LK.MIN_JOURS : a.days);
    const chk = LK.lockCheck({ balance: bal, amount });
    if (!chk.ok) return non(chk.why + (amount > bal ? ' (buy TBLOCK with tblock_plan_swap)' : ''), 'REFUSE', lu);
    /* a lock being withdrawn: the page offers "cancel" first, never a lock on top of a request */
    if (requestedAt > 0n) return non('a withdrawal is requested on this lock: cancel it first (action cancel_withdraw), then lock more', 'REFUSE', lu);
    try { calls = LK.lockBatch({ amount, jours: days, maintenantSec: now }).map((c) => ({ ...c })); } catch (e) { return non(String((e && e.message) || e), 'REFUSE', lu); }
    calls[0].what = 'approve exactly ' + LK.fmt(amount) + ' TBLOCK to the lock'; calls[1].what = 'lock it';
    if (ADR.test(low(cfg.weekly))) calls.push({ to: low(cfg.weekly), data: '0x' + LW.SEL.enroll + m64(w), value: '0x0', what: 'enroll in the weekly lock rewards (counts from next week)' });
    const asked = Number(LK.dateDeverrou(days, now)), fin = Math.max(asked, locked > 0n && unlockAt > BigInt(now) ? Number(unlockAt) : 0);
    extra = { amountRaw: String(amount), days, unlocksAt: jour(fin), keepsLaterDate: fin > asked,
      note: (fin > asked ? 'This wallet\'s lock already runs until ' + jour(fin) + ': the added TBLOCK stays locked until then. ' : 'Locked until ' + jour(fin) + '. ')
        + 'To leave: request the withdrawal, then wait ' + LK.RETRAIT_JOURS + ' days. Never send TBLOCK to the lock address yourself: a plain transfer is lost. '
        + 'A week of the weekly lock rewards pays only enrolled holders marked as having played it; no rate is promised.' };
  } else {
    const [cle, mk, quoi] = EXIT[act];
    if (etat.action !== cle) return non('not now: ' + etat.texte, 'REFUSE', lu);
    calls = [{ ...mk(), what: quoi }];
  }
  const base = { action: act, wallet: w, lock: L, ...lu, ...extra, calls };
  const s = await simulerPlan({ rpc, wallet: w, base });
  if (!s.nonMesure) return s;
  return { ok: calls.length > 1, etat: calls.length > 1 ? 'APPROBATIONS' : 'NON_MESURE', pourquoi: 'planned but NOT simulated (' + s.nonMesure + ')', simule: false, ...base };
}
