/* inclusion-tx.js -- 2026-12-06. ONE reading of "is my sent tx in a block?" for every keeper.
 *   Live: settle 515 (V2, tx 0xbb50a44e...) and a Spore pull (tx 0xef2210ec...) were MINED with status 1, yet their keepers wrote
 *   "not included": a failed receipt read was taken for an absent receipt. Each such false failure counts toward echecsMax: a keeper
 *   can stop itself on a node that is merely slow.
 *   Rules:
 *     1. a receipt from any of the RPCs (read, then send) = the answer;
 *     2. within the window: wait;
 *     3. a node that does not answer proves nothing: wait up to 5 windows;
 *     4. past the window, the tx itself decides: known with a block = mined (the receipt comes later: wait, then "mined, receipt unread",
 *        never a failure); known without a block = still pending (wait up to 5 windows); unknown to every node that answered = not included.
 *   Pure but for the reads it is given. No key, no send. */
export const INCLUSION_PATIENCE = 5;

/** @param rpcs array of rpc(method, params) functions (duplicates ignored)
 *  @returns { recu } | { attendre: true, why } | { mine: true } (mined, receipt unread: NOT a failure) | { nonInclus: true, why } */
export async function lireInclusion(rpcs, hash, ageMs, maxMs) {
  const fs = [...new Set((rpcs || []).filter((f) => typeof f === 'function'))];
  let repondu = false;
  for (const f of fs) {
    try { const r = await f('eth_getTransactionReceipt', [hash]); repondu = true; if (r) return { recu: r }; } catch (e) { if (e && e.budget) throw e; }
  }
  if (ageMs <= maxMs) return { attendre: true, why: 'pending' };
  const patience = ageMs <= INCLUSION_PATIENCE * maxMs;
  if (!repondu && patience) return { attendre: true, why: 'no node answered (a read failure proves nothing)' };
  let tx, connu = false, lu = false;
  for (const f of fs) {
    try { tx = await f('eth_getTransactionByHash', [hash]); lu = true; if (tx) { connu = true; break; } } catch (e) { if (e && e.budget) throw e; }
  }
  if (connu && tx.blockNumber) return patience ? { attendre: true, why: 'mined, receipt not read yet' } : { mine: true };
  if (connu) return patience ? { attendre: true, why: 'still pending' } : { nonInclus: true, why: 'still pending after ' + INCLUSION_PATIENCE + ' windows' };
  if (!lu && patience) return { attendre: true, why: 'no node answered' };
  return { nonInclus: true, why: lu ? 'unknown to the node' : 'no node answered for ' + INCLUSION_PATIENCE + ' windows' };
}
