/* test-logs-fallback-20261203.mjs -- patientAtHead: a block not there yet is asked once more on the same node; anything else goes on at once. No network. */
import { avecRepliLogs, patientAtHead } from './repli-logs.js';
let ok = 0, ko = 0; const t = (m, c) => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m); };
const node = (...a) => { const f = async () => { f.n++; const x = a[Math.min(f.n - 1, a.length - 1)]; if (x instanceof Error) throw x; return x; }; f.n = 0; return f; };
const early = new Error('block range extends beyond current head block: requested 2, head 1'), many = new Error('A maximum of 10 addresses is allowed.');
{ const n = node(early, ['l']), r = await patientAtHead(n, 1)('eth_getLogs', []); t('one block early: asked again, answered', r.length === 1 && n.n === 2); }
{ const n = node(early), r = await patientAtHead(n, 1)('eth_getLogs', []).catch((e) => e); t('still early: its error, two requests only', r === early && n.n === 2); }
{ const n = node(many), r = await patientAtHead(n, 1)('eth_getLogs', []).catch((e) => e); t('another refusal: at once, one request', r === many && n.n === 1); }
{ const main = node(new Error('request limit reached')), p = node(many), g = node(['x']), archive = node(['paid']);
  const r = await avecRepliLogs(main, [patientAtHead(p, 1), patientAtHead(g, 1), archive])('eth_getLogs', []); t('35 addresses: the second free node answers, the archive node is not asked', r[0] === 'x' && archive.n === 0); }
console.log(ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
