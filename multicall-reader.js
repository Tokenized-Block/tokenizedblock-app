/* multicall-reader.js -- 2026-12-03: many small reads, one request. A Spore costs the server close to a hundred eth_call a round; one by one, more
 *   Spores meant more refused reads. Plain reads of the latest block asked within a few ms leave as one Multicall3 aggregate3.
 *   ONLY eth_call [{ to, data }, 'latest']: a simulation (from, value, gas, another block, a state override) always goes alone.
 *   A read that fails inside the group is asked again alone, so a revert is always the node's own answer, never the group's. A group the chain
 *   cannot run (revert, gas, odd shape) is asked again one by one. A node that does not answer fails every read of the group, as before.
 *   DOES NOT PROVE: that a view returns the same for another caller (Multicall3 asks here); every view read by the keepers ignores its caller. */
import { MULTICALL3, encodeAggregate3, decodeAggregate3 } from './agent-ombre-serveur.js';
const plain = (m, p) => { const c = Array.isArray(p) && p.length === 2 && p[1] === 'latest' ? p[0] : null;
  return m === 'eth_call' && !!c && typeof c === 'object' && Object.keys(c).length === 2 && /^0x[0-9a-f]{40}$/i.test(c.to || '') && /^0x([0-9a-f]{2})*$/i.test(c.data || ''); };
export function groupedReader(rpc, { waitMs = 10, max = 60 } = {}) {
  let queue = [], timer = null; const seen = { reads: 0, groups: 0, again: 0, alone: 0 };
  const alone = (q) => rpc('eth_call', q.p).then(q.ok, q.ko);
  async function flush(g) {
    if (g.length === 1) { seen.alone += 1; return alone(g[0]); }
    seen.groups += 1;
    let r = null;
    try { r = decodeAggregate3(await rpc('eth_call', [{ to: MULTICALL3, data: encodeAggregate3(g.map((q) => q.p[0])) }, 'latest']), g.length); }
    catch (e) { if (!/revert|execution|gas/i.test(String((e && e.message) || e))) { for (const q of g) q.ko(e); return; } }
    for (let i = 0; i < g.length; i += 1) { if (r && r[i].ok) g[i].ok(r[i].data); else { seen.again += 1; alone(g[i]); } }
  }
  const go = () => { if (timer) clearTimeout(timer); timer = null; const g = queue; queue = []; if (g.length) flush(g); };
  const read = (m, p) => (!plain(m, p) ? rpc(m, p) : new Promise((ok, ko) => {
    seen.reads += 1; queue.push({ p, ok, ko });
    if (queue.length >= max) go(); else if (!timer) timer = setTimeout(go, waitMs);
  }));
  read.state = () => ({ ...seen });
  return read;
}
