#!/usr/bin/env node
/* tblock-terminal.mjs — use TokenizedBlock 100 % from a terminal, with YOUR wallet.
 *
 * It asks the TokenizedBlock MCP server for a plan (any tblock_plan_* tool), prints what each call does, and prints one
 * `cast send` command per call, in order, for YOUR wallet to sign. This script never reads a key, never signs and never sends:
 * it only reads the MCP and prints. Each line ends with $TBLOCK_SIGNER: set it once to YOUR signer, e.g.
 *   export TBLOCK_SIGNER="--ledger"   (or "--account mykeystore", or "--interactive"). Unset, cast has no signer and refuses.
 *
 *   node tblock-terminal.mjs swap USDC TBLOCK 5000000 --account 0xYourWallet
 *   node tblock-terminal.mjs plan tblock_plan_spin wallet=0xYourWallet spins=1   (key=value, as the tool's inputSchema names them)
 *   options: --mcp <url> (default https://tokenizedblock.space/mcp)  --rpc <url> (default https://mainnet.base.org)  --json
 *
 * States: PRET = sign the calls in order. APPROBATIONS = sign the approvals printed, then run the same command again.
 * REFUSE / NON_MESURE = nothing to sign; the reason is printed and the exit code is 1.
 * Bounds: a plan is built from the chain read NOW; its minimums hold only at that price, and the chain can still refuse later. */

export const MCP_DEFAUT = 'https://tokenizedblock.space/mcp';
export const RPC_DEFAUT = 'https://mainnet.base.org';
const ADR = /^0x[0-9a-fA-F]{40}$/;

/** One JSON-RPC tools/call to the MCP; returns the tool's parsed JSON answer. */
export async function appelerOutil(mcp, nom, args) {
  const r = await fetch(mcp, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream',
      ...(process.env.TBLOCK_MONITOR === '1' ? { 'x-ms-monitor': '1' } : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: nom, arguments: args } }),
  });
  const texte = await r.text();
  const corps = JSON.parse(texte.startsWith('event:') || texte.startsWith('data:') ? texte.split('\n').find((l) => l.startsWith('data:')).slice(5) : texte);
  if (corps.error) throw new Error('MCP error: ' + (corps.error.message || JSON.stringify(corps.error)));
  const c = corps.result && corps.result.content && corps.result.content[0];
  if (!c || typeof c.text !== 'string') throw new Error('MCP answer without content');
  try { return JSON.parse(c.text); } catch (_) { throw new Error('MCP answer is not JSON: ' + c.text.slice(0, 200)); }
}

/** The calls to sign, in order, whatever the tool names them. */
export function appelsDuPlan(plan) {
  const l = (plan && (plan.aSigner || plan.calls || plan.appels)) || [];
  return l.filter((c) => c && ADR.test(c.to) && /^0x[0-9a-fA-F]*$/.test(c.data || '0x'));
}

/** One `cast send` line per call. The signer is left to the user, on purpose. */
export function commandesCast(appels, { rpc = RPC_DEFAUT, compte } = {}) {
  return appels.map((c) => {
    const v = BigInt(c.value || '0x0');
    return ['cast send', c.to, c.data || '0x', v > 0n ? '--value ' + v.toString() : null, '--rpc-url ' + rpc,
      compte ? '--from ' + compte : null, '$TBLOCK_SIGNER'].filter(Boolean).join(' ');
  });
}

function lireArgs(argv) {
  const opt = { mcp: MCP_DEFAUT, rpc: RPC_DEFAUT, json: false, compte: null }, pos = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') opt.json = true;
    else if (a === '--mcp' || a === '--rpc' || a === '--account') opt[a === '--account' ? 'compte' : a.slice(2)] = argv[++i];
    else pos.push(a);
  }
  return { opt, pos };
}

export async function principal(argv, sortie = console.log) {
  const { opt, pos } = lireArgs(argv);
  let outil, args;
  if (pos[0] === 'swap') {
    const [, from, to, amount] = pos;
    if (!from || !to || !amount || !opt.compte) throw new Error('usage: swap <from> <to> <amount raw> --account 0xYourWallet');
    outil = 'tblock_plan_swap'; args = { from, to, amount, account: opt.compte };
  } else if (pos[0] === 'plan' && /^tblock_plan_[a-z_]+$/.test(pos[1] || '')) {
    /* key=value sends a string; key:=value sends JSON (enter_life:=true), for the few non-string arguments */
    outil = pos[1]; args = Object.fromEntries(pos.slice(2).map((kv) => {
      const i = kv.indexOf('='); if (i < 1) throw new Error('arguments are key=value or key:=json, got: ' + kv);
      if (kv[i - 1] === ':') { try { return [kv.slice(0, i - 1), JSON.parse(kv.slice(i + 1))]; } catch (_) { throw new Error('not JSON after :=, in ' + kv); } }
      return [kv.slice(0, i), kv.slice(i + 1)];
    }));
  } else throw new Error('usage: swap <from> <to> <amount> --account 0x... | plan tblock_plan_<name> key=value ...');
  const signataire = args.account || args.wallet || opt.compte;
  if (signataire && !ADR.test(signataire)) throw new Error('the signing wallet must be a 0x address (40 hex)');

  const plan = await appelerOutil(opt.mcp, outil, args);
  const appels = appelsDuPlan(plan);
  /* all-or-nothing plans (a birth with enter_life): NEVER one cast line per call -- signed one by one, a failed birth would leave
   * a Life entry paid for nothing. cast sends one transaction at a time, so the script prints the wallet_sendCalls request instead. */
  const atomique = plan.atomicRequired === true || /atomicRequired: true/.test(String(plan.ordre || ''));
  if (atomique && appels.length) {
    const lot = { version: '2.0.0', chainId: '0x2105', from: signataire, atomicRequired: true,
      calls: appels.map((c) => ({ to: c.to, data: c.data || '0x', value: c.value || '0x0' })) };
    if (opt.json) { sortie(JSON.stringify({ outil, etat: plan.etat || 'PRET', pourquoi: plan.pourquoi || null, atomicRequired: true, appels, lot }, null, 1)); return { etat: plan.etat || 'PRET', pourquoi: plan.pourquoi || null, appels, cmds: [], lot, plan }; }
    sortie(outil + ' -> ' + (plan.etat || 'PRET') + ' — ONE all-or-nothing batch: do NOT sign these calls one by one (cast cannot batch them).');
    sortie('Send this wallet_sendCalls request from a wallet that supports atomic batches (EIP-5792):');
    sortie(JSON.stringify(lot, null, 1));
    return { etat: plan.etat || 'PRET', pourquoi: plan.pourquoi || null, appels, cmds: [], lot, plan };
  }
  const cmds = commandesCast(appels, { rpc: opt.rpc, compte: signataire });
  const etat = plan.etat || (plan.ok ? 'PRET' : 'REFUSE');
  if (opt.json) { sortie(JSON.stringify({ outil, etat, pourquoi: plan.pourquoi || null, appels, commandes: cmds }, null, 1)); return { etat, pourquoi: plan.pourquoi || null, appels, cmds, plan }; }
  sortie(outil + ' -> ' + etat + (plan.pourquoi ? ' — ' + plan.pourquoi : ''));
  /* APPROBATIONS has two meanings (read 2026-12-08): for tblock_plan_swap, "sign the approvals, then ask again" (its tool
   * description); for every other planner, "sign in order: the sequence was NOT fully simulated" (simule: false). */
  if (etat === 'APPROBATIONS') sortie(outil === 'tblock_plan_swap' && plan.simule !== false
    ? 'Sign these approvals first, then run the same command again for the rest.'
    : 'NOT fully simulated: sign in order, and read each line before you sign it.');
  if (appels.length) sortie('\n' + appels.length + ' call(s) for YOUR wallet, in this order:');
  appels.forEach((c, i) => { sortie('\n# ' + (i + 1) + '. ' + (c.role || c.what || 'call')); sortie(cmds[i]); });
  if (plan.borne) sortie('\nNote: ' + plan.borne);
  return { etat, pourquoi: plan.pourquoi || null, appels, cmds, plan };
}

const direct = process.argv[1] && import.meta.url.toLowerCase().endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop().toLowerCase());
if (direct) {
  principal(process.argv.slice(2)).then((r) => { process.exitCode = (r.etat === 'PRET' || r.etat === 'APPROBATIONS') && r.appels.length ? 0 : 1; },
    (e) => { console.error(e.message); process.exitCode = 2; });
}
