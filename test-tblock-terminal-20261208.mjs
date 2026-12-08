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

/* principal() with the MCP answer stubbed: the APPROBATIONS line must follow the tool (swap: ask again; others: not simulated) */
const { principal } = await import('./tblock-terminal.mjs');
const vrai = globalThis.fetch;
const repondre = (plan) => { globalThis.fetch = async () => ({ text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(plan) }] } }) }); };
const W = '0x1111111111111111111111111111111111111111';
try {
  let out = [];
  repondre({ ok: true, etat: 'APPROBATIONS', aSigner: [A] });
  const r1 = await principal(['swap', 'USDC', 'TBLOCK', '1000000', '--account', W], (l) => out.push(l));
  ok(r1.etat === 'APPROBATIONS' && out.some((l) => /run the same command again/.test(l)), 'swap APPROBATIONS: sign the approvals, then ask again');
  out = [];
  repondre({ ok: true, etat: 'APPROBATIONS', simule: false, pourquoi: 'planned but NOT simulated (x): sign in order', calls: [A, B] });
  const r2 = await principal(['plan', 'tblock_plan_life', 'block=' + B.to, 'wallet=' + W], (l) => out.push(l));
  ok(r2.cmds.length === 2 && out.some((l) => /NOT fully simulated/.test(l)) && !out.some((l) => /run the same command again/.test(l)),
    'another planner APPROBATIONS (simule: false): sign in order, NOT "ask again"');
  ok(r2.cmds.every((l) => l.includes('--from ' + W)), 'a tool that names the signer `wallet` gets it as --from');
  out = [];
  repondre({ ok: false, etat: 'REFUSE', pourquoi: 'this wallet holds less than the amount to pay', aSigner: [] });
  const r3 = await principal(['swap', 'USDC', 'TBLOCK', '1000000', '--account', W], (l) => out.push(l));
  ok(r3.etat === 'REFUSE' && r3.pourquoi === 'this wallet holds less than the amount to pay' && r3.cmds.length === 0, 'a refusal keeps its reason and prints no line');
  out = [];
  repondre({ ok: true, etat: 'PRET', atomicRequired: true, ordre: 'ONE wallet batch, all or nothing (wallet_sendCalls with atomicRequired: true).', aSigner: [A, B] });
  const r4 = await principal(['plan', 'tblock_plan_birth', 'name=X', 'symbol=X', 'account=' + W, 'enter_life:=true'], (l) => out.push(l));
  ok(r4.cmds.length === 0 && r4.lot && r4.lot.atomicRequired === true && r4.lot.calls.length === 2 && !out.some((l) => /^cast send/.test(l)),
    'an all-or-nothing plan prints ONE wallet_sendCalls batch and no cast line');
  out = [];
  repondre({ ok: true, etat: 'PRET', ordre: 'ONE wallet batch, all or nothing (wallet_sendCalls with atomicRequired: true).', aSigner: [A, B] });
  const r5 = await principal(['plan', 'tblock_plan_birth', 'name=X', 'symbol=X', 'account=' + W], (l) => out.push(l));
  ok(r5.cmds.length === 0 && r5.lot, 'a server without the flag (only the ordre text) is still read as all-or-nothing');
  let envoye = null;
  globalThis.fetch = async (u, o) => { envoye = JSON.parse(o.body).params.arguments; return { text: async () => JSON.stringify({ result: { content: [{ text: '{"etat":"REFUSE"}' }] } }) }; };
  await principal(['plan', 'tblock_plan_birth', 'name=true', 'symbol=X', 'account=' + W, 'enter_life:=true'], () => {});
  ok(envoye && envoye.enter_life === true && envoye.name === 'true', 'key:=json sends a boolean, key=value keeps a string');
} finally { globalThis.fetch = vrai; }

console.log('\n' + (n - ko) + '/' + n + (ko ? ' — FAILED' : ' — all green'));
process.exitCode = ko ? 1 : 0;
