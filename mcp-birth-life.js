/* mcp-birth-life.js — 2026-12-08 (Phil: "les agents peuvent creer un block et jump into it ? assez facilement"). Create a block AND
 *   enter it in the Game of Life in ONE signature: the birth calls of tblock_plan_birth, then approve(TBLOCK -> LifeEntry, price) +
 *   enter(newBlock, price), simulated as ONE eth_simulateV1 sequence from the wallet.
 * Measured on Base 2026-12-08 (scratchpad one-sig-entry.mjs, LifeEntry V3 0xd056…8e8a, entryPrice = $2): birth (5 calls) + entry (2)
 *   = 7 calls, all pass with an assumed ETH balance. ⛔ Correction: the first probe (one-sig.mjs, cited in the game917 commit) took the
 *   life calls of tblock_plan_life for SNDKc, a block already in the season, so they were the REVIVE contract's ($1), not the entry's.
 *   This module always used LifeEntry; only that first proof was on the wrong contract. Redone on LifeEntry: same result.
 * ⛔ The entry for a block that does not exist yet still passes on chain (LifeEntry takes ANY address; the same probe showed the 2 life
 *   calls alone pass for the unborn address). LifeEntry also accepts an entry during the season's final phase: that refusal is the
 *   page's rule, kept here. So the 7 calls are offered ONLY as one all-or-nothing wallet batch (wallet_sendCalls with
 *   atomicRequired): signed one by one, a failed birth would leave an entry paid for nothing. Pure but for the injected rpc / simulator. */
import { simulerSequenceLancement } from './lancer-pool.js';
import { etatLife, LIFE_SEL } from './mcp-life.js';

const w32 = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');
const ADR = /^0x[0-9a-fA-F]{40}$/;
const hex = (s) => (String(s).startsWith('0x') ? String(s) : '0x' + s);
export const BORNE_BIRTH_LIFE = 'one all-or-nothing wallet batch ONLY (wallet_sendCalls, atomicRequired: true): the Life entry contract accepts any address, '
  + 'so signed one by one a failed birth would leave an entry paid for nothing. The entry price is read now; if it moves before you sign, the batch reverts whole.';

/**
 * @param o.birth the tblock_plan_birth answer (plain JSON)   @param o.rpc (method, params) => result   @param o.live the /api/life/live body
 * @param o.tblock TBLOCK token   @param o.le LifeEntry contract   @param o.wallet the signer   @param o.simuler (injected in tests)
 */
export async function planBirthLife({ birth, rpc, live, tblock, le, wallet, simuler = simulerSequenceLancement }) {
  const garder = (pourquoi, etat = 'REFUSE') => ({ ...birth, ok: false, etat, pourquoi, aSigner: [], enterLife: { etat, pourquoi } });
  if (!birth || typeof birth !== 'object') return { ok: false, etat: 'NON_MESURE', pourquoi: 'no birth plan to extend' };
  /* a birth the chain would refuse for another reason than ETH stays refused as it is: nothing to extend */
  const sain = birth.etat === 'PRET' || birth.fondsManquants === true;
  if (!sain || !Array.isArray(birth.aSigner) || !birth.aSigner.length) return { ...birth, enterLife: { etat: 'NON_PLANIFIE', pourquoi: 'the birth itself is not ready, see pourquoi' } };
  const adresse = String((birth.block && birth.block.adresse) || '').toLowerCase();
  if (!ADR.test(adresse) || !ADR.test(String(wallet || '')) || !ADR.test(String(le || '')) || !ADR.test(String(tblock || ''))) return garder('the Life entry contract or the block address is not known on this server', 'NON_MESURE');
  const e = etatLife(live);
  if (!e.ok) return garder('the Game of Life season could not be read: ' + (e.pourquoi || 'no state'), e.etat || 'NON_MESURE');
  if (e.finalPhase) return garder('the final phase of the season has begun: no entry until the next season; plan the birth alone');
  const w = String(wallet).toLowerCase();
  let due, bal;
  try { due = BigInt(await rpc('eth_call', [{ to: le, data: hex(LIFE_SEL.entryPrice) }, 'latest'])); }
  catch { return garder('the TBLOCK entry price is being refreshed on chain: retry in a few minutes', 'NON_MESURE'); }
  try { bal = BigInt(await rpc('eth_call', [{ to: tblock, data: hex(LIFE_SEL.balanceOf) + wa(w) }, 'latest'])); }
  catch { return garder('the wallet\'s TBLOCK balance could not be read', 'NON_MESURE'); }
  const life = [{ to: tblock, data: hex(LIFE_SEL.approve) + wa(le) + w32(due), value: '0x0', nom: 'Approve exactly the Life entry price in TBLOCK', role: 'life-approve' },
    { to: le, data: hex(LIFE_SEL.enter) + wa(adresse) + w32(due), value: '0x0', nom: 'Enter the new block in the Game of Life', role: 'life-enter' }];
  const aSigner = [...birth.aSigner, ...life];
  const cout = { ...(birth.cout || {}), lifeEntryTblockRaw: due.toString(), lifeContract: String(le).toLowerCase() };
  const manques = [...(birth.manques || [])];
  if (birth.fondsManquants) manques.push('ETH: the birth needs ' + (birth.cout && birth.cout.totalEthWei) + ' wei in total, plus gas');
  if (bal < due) manques.push('TBLOCK: this wallet holds ' + bal + ' raw, the Life entry costs ' + due + ' raw; buy it with tblock_plan_swap');
  /* simulate the WHOLE batch; ETH is assumed only when the birth said ETH alone is missing (the TBLOCK is never assumed) */
  const total = BigInt((birth.cout && birth.cout.totalEthWei) || 0);
  const surcharges = birth.fondsManquants ? { [w]: { balance: '0x' + (total + 10n ** 16n).toString(16) } } : null;
  const sim = bal < due ? { etat: 'NON_SIMULE', pourquoi: 'not simulated: the wallet lacks the TBLOCK' } : await simuler({ rpc, compte: w, appels: aSigner.map((c) => ({ to: c.to, data: c.data, value: c.value })), surcharges });
  /* atomicRequired: the machine-readable form of `ordre` (2026-12-08: tblock-terminal.mjs read only the text, a client printing one
   *   signature per call would have broken the batch) */
  const base = { ...birth, cout, aSigner, atomicRequired: true, simulation: { etat: sim.etat, pourquoi: sim.pourquoi || null, soldeSuppose: !!surcharges }, borne: BORNE_BIRTH_LIFE,
    ordre: 'ONE wallet batch, all or nothing (wallet_sendCalls with atomicRequired: true). Do not sign these calls one by one.' };
  delete base.manques; delete base.fondsManquants;
  if (sim.etat === 'NON_MESURE') return { ...base, ok: false, etat: 'NON_MESURE', pourquoi: 'birth + entry could not be simulated: ' + sim.pourquoi, aSigner: [], enterLife: { etat: 'NON_MESURE' } };
  if (sim.etat === 'REFUSE') return { ...base, ok: false, etat: 'REFUSE', pourquoi: 'the chain would refuse birth + entry: ' + sim.pourquoi, aSigner: [], enterLife: { etat: 'REFUSE' } };
  /* ⛔ calls the chain did not simulate are never handed out: without the TBLOCK the batch is not simulated, so nothing to sign yet */
  if (manques.length) return { ...base, ok: false, etat: 'REFUSE', fondsManquants: true, manques, ...(sim.etat === 'NON_SIMULE' ? { aSigner: [] } : {}),
    pourquoi: (sim.etat === 'NON_SIMULE' ? 'this wallet is short of: ' : 'the plan is sound (simulated with the ETH assumed) but this wallet is short of: ') + manques.join('; '),
    enterLife: { etat: sim.etat === 'NON_SIMULE' ? 'NON_SIMULE' : 'PLANIFIE' } };
  return { ...base, ok: true, etat: 'PRET', pourquoi: null, enterLife: { etat: 'PLANIFIE' } };
}
