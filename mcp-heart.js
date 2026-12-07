/* mcp-heart.js — 2026-12-08 (Phil: "toute l'economie TBLOCK via les agents"; what the app offers today). Hearts for a block, for the
 *   agent's own wallet: the SAME rule and calls as the block panel's ♥ (app.html bcCoeur): price and minimum read on Hearts now
 *   (likePrice, minHold, LIKE_USD_E18, HOLD_USD_E18), the wallet's TBLOCK and its LOCKED TBLOCK (TBlockLock.activeLockedOf, never
 *   lockedOf — SEC-001), economie-pack.js likeCheck, then likeBatch: approve EXACTLY n x likePrice to Hearts + like(block, n), simulated
 *   from the wallet (mcp-sim.js). The weekly "count my week" is not appended: hearts count for V2's weekly rewards only
 *   (lock-weekly-app.js COEUR_COMPTE_HEBDO), false since the V3 switch, as on the page. Pure but for the injected rpc.
 * ⛔ The block must be a B20 with code (as tblock_plan_life / skin): a heart for an address with no block counts for nothing. */
import * as EP from './economie-pack.js';
import * as LK from './lock.js';
import * as LW from './lock-weekly-app.js';
import { simulerPlan } from './mcp-sim.js';

const ADR = /^0x[0-9a-fA-F]{40}$/;
const bas = (x) => String(x || '').toLowerCase();

/** @param cfg.rpc (method, params) => result   @param a.block  @param a.wallet  @param a.count hearts, 1 to 1000 (default 1) */
export async function planHeart(cfg, a = {}) {
  const rpc = cfg.rpc;
  const non = (pourquoi, etat = 'REFUSE') => ({ ok: false, etat, pourquoi, calls: [] });
  if (!ADR.test(String(EP.HEARTS || '')) || !ADR.test(String(LK.LOCK || ''))) return non('hearts are not served on this server', 'NON_MESURE');
  const block = bas(a.block), wallet = bas(a.wallet);
  if (!ADR.test(block)) return non('block must be a 0x address');
  if (!ADR.test(wallet)) return non('wallet must be a 0x address');
  if (!EP.isB20(block)) return non('only a block can get a heart (a B20 address, 0xb2000…)');
  const nTexte = a.count === undefined || a.count === null || a.count === '' ? '1' : String(a.count);
  if (!/^[1-9]\d{0,3}$/.test(nTexte) || Number(nTexte) > 1000) return non('count must be a whole number from 1 to 1000');
  const n = BigInt(nTexte);
  let code;
  try { code = String(await rpc('eth_getCode', [block, 'latest'])); } catch { return non('whether this block exists on chain could not be read', 'NON_MESURE'); }
  if (!/^0x[0-9a-f]+$/i.test(code) || code === '0x') return non('this block does not exist on chain yet: sign its birth first (tblock_plan_birth). A heart for an address with no block counts for nothing');
  const lit = async (v) => EP.word(await rpc('eth_call', [{ to: v.to, data: v.data }, 'latest']));
  let bal, locked, prix, need;
  try { [bal, locked, prix, need] = await Promise.all([lit(EP.VIEW.balanceOf(EP.TBLOCK, wallet)), lit(LK.VIEW.activeLockedOf(wallet)), lit(EP.VIEW.likePrice()), lit(EP.VIEW.minHold())]); }
  catch { return non('the heart price, the minimum or this wallet\'s TBLOCK could not be read just now — retry in a moment', 'NON_MESURE'); }
  let usdLike = null, usdHold = null;
  try { [usdLike, usdHold] = await Promise.all([lit(EP.VIEW.likeUsd()), lit(EP.VIEW.holdUsd())]); } catch { usdLike = usdHold = null; }
  const base = { block, count: Number(n), hearts: bas(EP.HEARTS), likePriceTblockRaw: BigInt(prix).toString(), costTblockRaw: (n * BigInt(prix)).toString(),
    minLockedTblockRaw: BigInt(need).toString(), lockedTblockRaw: BigInt(locked).toString(), balanceTblockRaw: BigInt(bal).toString(),
    rules: usdLike !== null && usdHold !== null ? EP.usd(usdLike) + ' of TBLOCK per heart at the contract price, burned from your wallet; it needs ' + EP.usd(usdHold) + ' of TBLOCK locked (tblock_plan_lock)' : null,
    borne: 'unsigned: an exact approve of count x likePrice to Hearts, then like(block, count). Burned, not refundable; the lock is never touched. '
      + 'It counts as play for the holders vault this week' + (LW.COEUR_COMPTE_HEBDO ? '' : ' (not for the weekly lock rewards since their V3)') + '. If the price moves before you sign, the like reverts and nothing is taken.' };
  const chk = EP.likeCheck({ balance: bal, locked, likePrice: prix, minHold: need, n, usdLike, usdHold });
  if (!chk.ok) return { ...base, ok: false, etat: 'REFUSE', calls: [], pourquoi: chk.why + (/locked/.test(chk.why) ? ' (lock TBLOCK with tblock_plan_lock)' : /holds/.test(chk.why) ? ' (buy TBLOCK with tblock_plan_swap)' : '') };
  const calls = EP.likeBatch({ block, n, likePrice: prix }).map((c, i) => ({ to: c.to, data: c.data, value: c.value || '0x0', what: i === 0 ? 'Allow Hearts to take exactly the price' : 'Give ' + n + (n === 1n ? ' heart' : ' hearts') + ' to this block' }));
  const s = await simulerPlan({ rpc, wallet, base: { ...base, calls } });
  if (!s.nonMesure) return s;
  return { ...base, calls, ok: true, etat: 'APPROBATIONS', simule: false, pourquoi: 'planned but NOT simulated (' + s.nonMesure + '): sign in order' };
}
