/* test-tblock-terminal-20261208.mjs — the pure parts of tblock-terminal.mjs, no network.
 * Proves: separate approvals are kept first (aSigner = approbations + appels, rails-api.js); a value is printed in wei; the signer
 * is always left to the user; a refused plan yields no line. Does NOT prove a call lands: banc-terminal-cast-fork-20261208 does. */
import { appelsDuPlan, commandesCast } from './tblock-terminal.mjs';

let n = 0, ko = 0;
const ok = (c, m) => { n += 1; if (!c) ko += 1; console.log((c ? 'ok  ' : 'KO  ') + m); };
const A = { to: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', data: '0x095ea7b3', value: '0x0', role: 'approve' };
const B = { to: '0x9ee35bf1bd69a03c6f0393582030fce8bb93d418', data: '0xa026383e', value: '0x0', role: 'swap' };
const E = { to: '0x6ff5693b99212da76ad316178a184ab56d299b43', data: '0x3593564c', value: '0x2386f26fc10000', role: 'swap ETH' };

const p = appelsDuPlan({ etat: 'PRET', approbations: [A], appels: [B], aSigner: [A, B] });
ok(p.length === 2 && p[0] === A && p[1] === B, 'a plan with separate approvals: the approval is signed first, then the swap');
ok(appelsDuPlan({ etat: 'PRET', calls: [B] }).length === 1, 'tools that name them `calls` are read too');
ok(appelsDuPlan({ etat: 'REFUSE', aSigner: [], appels: [] }).length === 0, 'a refused plan gives no call');
ok(appelsDuPlan({ aSigner: [{ to: 'nope', data: '0x' }, B] }).length === 1, 'a call without a valid address is dropped');

const l = commandesCast([A, E], { rpc: 'https://mainnet.base.org', compte: '0x1111111111111111111111111111111111111111' });
ok(l[0].startsWith('cast send ' + A.to + ' ' + A.data + ' --rpc-url'), 'line 1: cast send <to> <calldata> --rpc-url');
ok(!l[0].includes('--value') && l[1].includes('--value 10000000000000000'), 'a value is printed in wei, only when > 0');
ok(l.every((x) => x.endsWith(' $TBLOCK_SIGNER')), 'every line leaves the signer to the user');
ok(l.every((x) => !/private-key|PRIVATE/i.test(x)), 'no line carries a key flag');

console.log('\n' + (n - ko) + '/' + n + (ko ? ' — FAILED' : ' — all green'));
process.exitCode = ko ? 1 : 0;
