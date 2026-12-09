/* lot-wallet.js — ONE signature for a plan of several calls, for the pages outside app.html (Spore, BetVault, sandbox).
 * Moved out of spore-setup.js on 2026-12-09 (owner: "condense the signatures into one pack"), unchanged except that a batch's verdict is
 * now READ (wallet_getCallsStatus) instead of assumed after 6 s. The page's wallet signs; this module never holds a key. */
import { lireStatutGroupe } from './groupe-wallet.js'; /* the EIP-5792 status reader the app uses (v2 numbers, v1 strings) */

/** one batch (or one by one, each receipt read); resolves once the wallet accepted / every receipt is status 1 */
export async function sendPlan({ eth, owner, calls, say = () => {}, sleep = (ms) => new Promise((o) => setTimeout(o, ms)), atomicOnly = false }) {
  /* 01/12: atomicOnly (Upgrade of a living Spore: brake + sales + move): ONLY an atomic batch; a wallet that cannot is refused before
   *   anything is sent, so a brake never goes through without its sales and its move */
  const tries = [{ version: '2.0.0', chainId: '0x2105', from: owner, atomicRequired: true, calls }];
  if (!atomicOnly) tries.push({ version: '1.0', chainId: '0x2105', from: owner, calls });
  for (const params of tries) {
    let res;
    try { res = await eth('wallet_sendCalls', [params]); } catch (e) { if (!unsupported(e)) throw e; continue; }
    say('Sent in one signature: waiting for the chain…');
    /* 2026-12-09: the batch's verdict is READ (wallet_getCallsStatus) instead of assumed after 6 s: a batch that reverted used to read
     *   as done. A wallet that cannot answer the status keeps the old wait (confirmed: null = not read, never "done"). */
    const id = typeof res === 'string' ? res : res && res.id;
    if (id) {
      for (let k = 0; k < 60; k += 1) {
        let st;
        try { st = lireStatutGroupe(await eth('wallet_getCallsStatus', [id])); } catch (_) { break; }
        if (st.etat === 'CONFIRME') return { batched: true, confirmed: true, hash: st.hash };
        if (st.etat === 'ECHEC' || st.etat === 'PARTIEL') { const e = new Error(st.pourquoi); e.code = st.etat === 'PARTIEL' ? 'PARTIAL' : 'BATCH_FAILED'; throw e; }
        await sleep(2000);
      }
    }
    await sleep(6000); return { batched: true, confirmed: null };
  }
  if (atomicOnly) { const e = new Error('Your wallet cannot send these steps as one all-or-nothing batch (try the Coinbase / Base wallet): nothing was sent.'); e.code = 'NO_ATOMIC'; throw e; }
  for (const c of calls) await sendOne({ eth, owner, call: c, sleep });
  return { batched: false };
}
/** one transaction, its receipt read until status 1 (throws otherwise: 'failed on chain' / 'no receipt yet'); returns the receipt */
export async function sendOne({ eth, owner, call, sleep = (ms) => new Promise((o) => setTimeout(o, ms)) }) {
  const h = await eth('eth_sendTransaction', [{ from: owner, ...call }]);
  let r = null; for (let i = 0; i < 90 && !r; i++) { r = await eth('eth_getTransactionReceipt', [h]).catch(() => null); if (!r) await sleep(2000); }
  if (!r || r.status !== '0x1') { const e = new Error('a call ' + (r ? 'failed on chain' : 'has no receipt yet') + ': stopped there, check your wallet'); e.receipt = r; throw e; }
  return r;
}

/** 2026-12-09 — an approve then its action (a bet-pot top-up, a BetVault deposit, a sandbox creation): ONE all-or-nothing batch when the
 *  wallet takes one, else the page's own steps (`etapes`, the exact code it ran before: each call simulated, then signed, then its
 *  receipt read). Steps run ONLY on NO_ATOMIC, i.e. the wallet said it does not take wallet_sendCalls 2.0.0 and nothing was sent;
 *  a decline, a reverted batch or a partial one is thrown as it is, never followed by the steps (a second signature could pay twice).
 *  -> { batched: true, confirmed: true|null, hash? } | { batched: false, ...what etapes returned } */
export async function enUnOuEtapes({ eth, owner, calls, say = () => {}, sleep, etapes }) {
  if (!Array.isArray(calls) || calls.length < 2) return { batched: false, ...((await etapes()) || {}) };
  try { return await sendPlan({ eth, owner, calls, say, atomicOnly: true, ...(sleep ? { sleep } : {}) }); }
  catch (e) { if (!e || e.code !== 'NO_ATOMIC') throw e; }
  return { batched: false, ...((await etapes()) || {}) };
}

/* EIP-5792: 5700 unsupported capability (atomicRequired), 5750 atomic upgrade refused, 5760 atomicity not supported */
export const unsupported = (e) => e && (e.code === 4200 || e.code === -32601 || e.code === -32602 || e.code === 5700 || e.code === 5750 || e.code === 5760 || /not supported|does not exist|unsupported|version/i.test(String(e.message)));
