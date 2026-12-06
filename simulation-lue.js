/* simulation-lue.js -- 2026-12-06. ONE reading of "did the chain refuse this call, or was the simulation simply not run?".
 *   Live 06/12: the Spore keeper's eth_estimateGas came back with no result (a node answer without `result`), BigInt(undefined) threw
 *   "Cannot convert undefined to a BigInt", and it was counted as a chain REFUSAL: the action paused 10 min. The prediction opener pauses a
 *   refused market 10 min too. A read failure proves nothing about the call: retried next round, never paused, never counted as refused.
 *   Measured 06/12 on base-rpc.publicnode.com: a reverting eth_call / eth_estimateGas answers { code: 3, message: "execution reverted",
 *   data: "0x<selector>" } (rpcServeurBrut keeps .data on the Error).
 *   DOES NOT DECIDE: what a keeper does with a refusal (its own pause / counters stay as they were). */
const SEL = /^0x[0-9a-f]{8}/i;
export function simRefusee(e) {
  const m = String((e && e.message) || e || '');
  if (/revert/i.test(m)) return true;
  const d = e && e.data;
  return (typeof d === 'string' && SEL.test(d)) || (!!d && typeof d === 'object' && typeof d.data === 'string' && SEL.test(d.data));
}
