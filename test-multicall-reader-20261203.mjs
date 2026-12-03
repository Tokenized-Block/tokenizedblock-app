/* test-multicall-reader-20261203.mjs -- grouped reads: same answers as one by one, a failure is always the node's own, a simulation goes alone. No network.
 *   Run: node test-multicall-reader-20261203.mjs */
import { groupedReader } from './multicall-reader.js';
import { MULTICALL3 } from './agent-ombre-serveur.js';
let ok = 0, ko = 0; const t = (m, c, d = '') => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m + (c ? '' : '  -- ' + d)); };
const A = (c) => '0x' + c.repeat(40), W = (n) => BigInt(n).toString(16).padStart(64, '0'), isMc = (p) => p[0].to === MULTICALL3;
/* a node: answers data back; a call to 0xbb.. reverts; group(sub) may be replaced */
function node({ group = null } = {}) {
  const log = [];
  const single = (c) => { if (c.to === A('b')) throw new Error('execution reverted: no'); return c.data; };
  const rpc = async (m, p) => { log.push([m, p]);
    if (m !== 'eth_call' || !isMc(p)) return m === 'eth_call' ? single(p[0]) : 'other';
    if (group) return group(p);
    /* decode aggregate3 (only what the encoder writes) */
    const b = p[0].data.slice(10), w = (i) => Number(BigInt('0x' + b.slice(i * 2, i * 2 + 64))), n = w(32), res = [];
    for (let i = 0; i < n; i++) { const q = 64 + w(64 + 32 * i), to = '0x' + b.slice(q * 2 + 24, q * 2 + 64), l = w(q + 96), data = '0x' + b.slice((q + 128) * 2, (q + 128 + l) * 2); let o; try { o = [1, single({ to, data })]; } catch (_) { o = [0, '0x']; } res.push(o); }
    let off = n * 32, H = '', T = ''; for (const [o, d] of res) { const x = d.slice(2), L = x.length / 2, body = W(o) + W(64) + W(L) + x.padEnd(Math.ceil(L / 32) * 64, '0'); H += W(off); T += body; off += body.length / 2; }
    return '0x' + W(32) + W(n) + H + T; };
  return { rpc, log };
}
const ask = (r, to, data) => r('eth_call', [{ to, data }, 'latest']).then((v) => v, (e) => 'E:' + e.message);
{ const n = node(), r = groupedReader(n.rpc), v = await Promise.all(Array.from({ length: 30 }, (_, i) => ask(r, A('a'), '0x' + W(i).slice(0, 8 + i * 2))));
  t('30 reads, one request, each its own answer in order', n.log.length === 1 && v.every((x, i) => x === '0x' + W(i).slice(0, 8 + i * 2)), n.log.length + ' ' + v[3]); }
{ const n = node(), r = groupedReader(n.rpc), v = await Promise.all([ask(r, A('a'), '0x01'), ask(r, A('b'), '0x02'), ask(r, A('a'), '0x03')]);
  t('a revert is the node\'s own message, the others are kept', v[0] === '0x01' && v[2] === '0x03' && v[1] === 'E:execution reverted: no' && n.log.length === 2, JSON.stringify(v)); }
{ const n = node(), r = groupedReader(n.rpc), v = await Promise.all([r('eth_call', [{ from: A('c'), to: A('a'), data: '0x01' }, 'latest']), r('eth_call', [{ to: A('a'), data: '0x02' }, '0x10']), r('eth_call', [{ to: A('a'), data: '0x03' }, 'latest', {}]), r('eth_call', [{ to: A('a'), data: '0x04', value: '0x1' }, 'latest']), r('eth_blockNumber', [])]);
  t('a simulation, another block, an override, a value, another method: never grouped', n.log.length === 5 && n.log.every(([m, p]) => m !== 'eth_call' || !isMc(p)) && v[4] === 'other'); }
for (const [why, group] of [['the group reverts', () => { throw new Error('execution reverted'); }], ['out of gas', () => { throw new Error('out of gas'); }], ['an odd answer', () => '0x'], ['another length', () => '0x' + W(32) + W(9)]]) {
  const n = node({ group }), r = groupedReader(n.rpc), v = await Promise.all([ask(r, A('a'), '0x01'), ask(r, A('b'), '0x02')]);
  t(why + ': each is asked alone', v[0] === '0x01' && /execution reverted: no/.test(v[1]) && n.log.length === 3, JSON.stringify(v)); }
{ const n = node({ group: () => { throw new Error('node rate limit'); } }), r = groupedReader(n.rpc), v = await Promise.all([ask(r, A('a'), '0x01'), ask(r, A('b'), '0x02')]);
  t('the node does not answer: every read fails with that, no storm of single reads', v.every((x) => x === 'E:node rate limit') && n.log.length === 1); }
{ const n = node(), r = groupedReader(n.rpc, { max: 10 }), v = await Promise.all(Array.from({ length: 25 }, (_, i) => ask(r, A('a'), '0x' + W(i)))); t('at most max a group', n.log.length === 3 && v.length === 25 && r.state().reads === 25); }
{ const n = node(), r = groupedReader(n.rpc); const a = await ask(r, A('a'), '0x01'), b = await ask(r, A('a'), '0x02'); t('one read alone goes as itself', a === '0x01' && b === '0x02' && n.log.every(([, p]) => !isMc(p)) && r.state().alone === 2); }
console.log(ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
