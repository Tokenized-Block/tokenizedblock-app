/* flow-rail.js -- the "Flow Rail" (2026-11-27, UX batch 1): ONE rule for a multi-step money flow. PURE: it builds nothing a wallet signs and sends
 *   nothing; the page keeps its own transaction builders (betvault.js / prediction.js / agent-vault.js) and only tells this module which phase a
 *   step is in, so the calldata of every transaction is exactly what it was before the rail existed. This module decides what the chips, the
 *   one button and the one line of text SAY, so the words are tested without a browser:
 *     idle -> check (simulating) -> sign (wallet open) -> wait (hash sent, confirming) -> done (receipt: the NEXT step starts by itself)
 *   A refused signature (EIP-1193 code 4001) is a silent reset to idle; a revert in the pre-send check (nothing signed) or a failed receipt names its reason and offers a retry.
 *   Progress is NOT stored here: the chain is the only memory (a step the chain shows done is ticked, so a refresh in the middle of the flow
 *   says "Step 3 of 4 is waiting", never an empty form). */
export const RAIL_PHASES = ['idle', 'check', 'sign', 'wait', 'done', 'fail'];
/** the 24/7 agent setup, in order. vault = the agent vault the game admits agents for (one time), admit = the wallet offers the agent to the game,
 *  create = the BetVault itself, deposit = the USDC it bets with. The first three share ONE button (two or three wallet confirmations). */
export const SETUP_STEPS = [
  { id: 'vault', label: 'Agent vault', group: 'create' },
  { id: 'admit', label: 'Admit the agent', group: 'create' },
  { id: 'create', label: 'Create the agent', group: 'create' },
  { id: 'deposit', label: 'Add USDC', group: 'deposit' },
];
/** what the chain shows done: { hasAgentVault, offered, hasVault, bal (bigint) } -> { vault, admit, create, deposit } */
export function setupDone({ hasAgentVault = false, offered = false, hasVault = false, bal = 0n } = {}) {
  return { vault: !!(hasAgentVault || hasVault), admit: !!(offered || hasVault), create: !!hasVault, deposit: !!(hasVault && BigInt(bal || 0) > 0n) };
}
/** the wallet refused the signature (the player pressed Reject): not an error, nothing to show */
export function isRejection(e) {
  if (!e) return false;
  if (e.code === 4001 || e.code === 'ACTION_REJECTED') return true;
  const m = String((e && (e.message || e.reason)) || e);
  return /user (rejected|denied|cancel)|rejected the request|request rejected|denied transaction signature/i.test(m);
}
/** one plain line for a failure; a revert keeps the reason the simulation or the receipt gave */
export function failText(e) {
  const raw = String((e && e.message) || e || '').replace(/\s+/g, ' ').trim();
  if (/failed on chain/i.test(raw)) return 'The transaction failed on chain: nothing moved but the gas. Try again.';
  if (/reverted/i.test(raw)) return 'Nothing was signed: the check says it would fail. ' + raw.replace(/^.*?reverted:?\s*/i, '').slice(0, 120);
  return raw ? raw.slice(0, 160) : 'Not done.';
}
export const txUrl = (h) => (/^0x[0-9a-f]{64}$/i.test(String(h || '')) ? 'https://basescan.org/tx/' + String(h).toLowerCase() : null);
/** the chips and the caption. done = setupDone(...); session = true once this page ran a step of the flow (else a refresh in the middle says "waiting") */
export function railView({ done, phase = 'idle', fail = null, session = false }) {
  const cur = SETUP_STEPS.findIndex((s) => !done[s.id]), n = SETUP_STEPS.length;
  const chips = SETUP_STEPS.map((s, i) => ({ id: s.id, label: s.label, n: i + 1, state: done[s.id] ? 'done' : i === cur ? (phase === 'fail' ? 'fail' : 'cur') : 'todo' }));
  const s = cur < 0 ? null : SETUP_STEPS[cur];
  const waiting = !session && cur > 0 && phase === 'idle' && !fail;
  const caption = fail || (!s ? 'All steps done.' : (waiting ? 'Step ' + (cur + 1) + ' of ' + n + ' is waiting: ' + s.label + '.' : 'Step ' + (cur + 1) + ' of ' + n + ' · ' + s.label));
  return { chips, current: cur, total: n, group: s ? s.group : null, caption };
}
/** the one button: idle text is the page's own verb; blocked = the reason in the button; group = { i, n } for "2 of 3" */
export function buttonView({ phase = 'idle', idle = '', blocked = null, group = null }) {
  if (blocked) return { text: blocked, state: 'blocked', disabled: true };
  if (phase === 'check') return { text: 'Checking first…', state: 'wait', disabled: true };
  if (phase === 'sign') return { text: 'Confirm in your wallet' + (group && group.n > 1 ? ' (' + group.i + ' of ' + group.n + ')' : ''), state: 'sign', disabled: true };
  if (phase === 'wait') return { text: 'Confirming on Base…', state: 'wait', disabled: true };
  if (phase === 'fail') return { text: 'Try again', state: 'idle', disabled: false };
  return { text: idle, state: 'idle', disabled: false };
}
