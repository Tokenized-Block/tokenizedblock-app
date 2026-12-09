/* test-signer-en-un-20261209.mjs — ONE SIGNATURE FOR A MULTI-STEP PLAN (owner, 2026-12-09: "condense the signatures into one pack:
 *   one signature that does it all").
 * AFFIRMS (the REAL bcSignerEnUn extracted from app.html, run with doubles that SEND NOTHING and record what they are asked):
 *  1. a wallet that declares atomic support + 2 calls -> ONE batch (envoyerLotAtomique, sansRepliV1), no step-by-step, ok, fee line read once
 *  2. a wallet that does not batch -> the steps (bcSigner), no batch
 *  3. a call carrying margeGazBps (router pay()) -> the steps, even on a batching wallet
 *  4. one call -> the steps, the wallet is not even asked
 *  5. the wallet does not know wallet_sendCalls 2.0.0 (nothing sent) -> the same calls as steps, refusal remembered for this account
 *  6. declined in the wallet -> refuse, no steps reopened
 *  7. sent but not confirmed / partial -> diffusee, NO steps reopened (a second signature could pay twice)
 *  8. CONFIRME without proof that every call passed -> not ok, no steps
 *  9. wiring: the six multi-step callers sign through bcSignerEnUn
 *  10. mutants on a copy: each must turn this file red; witness: the unmutated copy is green.
 * DOES NOT PROVE: a real wallet showing one prompt, a real batch on chain, that every wallet declaring atomic support honours it. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const APP = process.env.EU_APP || path.join(ICI, 'app.html');
let n = 0, ko = 0;
const vu = (c, m) => { n += 1; if (c) console.log('ok  ' + m); else { ko += 1; console.log('KO  ' + m); } };

const html = fs.readFileSync(APP, 'utf8').replace(/\r\n/g, '\n');
const echappe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const fonction = (sig) => { const m = new RegExp('^' + echappe(sig), 'm').exec(html); if (!m) return ''; const k = html.slice(m.index).search(/\n\}\n/); return k > 0 ? html.slice(m.index, m.index + k + 2) : ''; };
const ligneDe = (debut) => { const m = new RegExp('^' + echappe(debut) + '[^\\n]*', 'm').exec(html); return m ? m[0] : ''; };
const SRC = fonction('async function bcSignerEnUn(');
const RIEN = ligneDe('const BC_RIEN_PARTI = ');
vu(SRC.length > 200 && RIEN.length > 20, '0 bcSignerEnUn and BC_RIEN_PARTI extracted from app.html');

const MOI = '0x' + 'ab'.repeat(20);
const A = { to: '0x' + '01'.repeat(20), data: '0x095ea7b3', nom: 'approve' }, B = { to: '0x' + '02'.repeat(20), data: '0x12345678', nom: 'action' };
function monde({ groupe = true, lot = { etat: 'CONFIRME', hash: '0x' + 'cd'.repeat(32), tousConfirmes: true } } = {}) {
  const j = { lots: [], sequentiels: [], payes: [], etapes: [], capacite: 0 };
  const ctx = {
    window: { ethereum: {} }, rpc: async () => null, CHAINE: 8453, compte: MOI, bcBanque: {},
    bcPeutGrouper: async () => { j.capacite += 1; return groupe; },
    envoyerLotAtomique: async (o) => { j.lots.push(o); return typeof lot === 'function' ? lot(o) : lot; },
    bcSigner: async (m, appels, ligne) => { j.sequentiels.push({ appels, ligne }); return { ok: true, hash: '0xseq', faits: appels.length }; },
    bcEtape: (m, t, k) => { j.etapes.push([t, k]); }, signalerPaye: (h, l) => { j.payes.push([h, l]); }, lieuTicketPaye: () => {},
    messageEnvoi: (r) => 'sent: ' + r.etat, console,
  };
  vm.createContext(ctx);
  vm.runInContext(RIEN + '\n' + SRC + '\nthis.bcSignerEnUn = bcSignerEnUn;', ctx);
  return { j, ctx, f: ctx.bcSignerEnUn };
}

if (SRC) {
  { const w = monde(); const r = await w.f({}, [A, B], 'skin_mint');
    vu(w.j.lots.length === 1 && w.j.sequentiels.length === 0 && r.ok === true && r.enLot === true && r.faits === 2, '1 batching wallet, 2 calls: ONE batch, no steps, ok');
    vu(w.j.lots[0] && w.j.lots[0].sansRepliV1 === true && w.j.lots[0].calls.length === 2 && w.j.lots[0].calls[0].data === A.data && w.j.lots[0].calls[1].data === B.data, '1b the batch: 2.0.0 only (sansRepliV1), approve first, the action second');
    vu(w.j.payes.length === 1 && w.j.payes[0][1] === 'skin_mint', '1c the fee line is read once, on the batch hash');
    vu(w.j.lots[0] && w.j.lots[0].calls.every((c) => c.value === '0x0') && !('nom' in w.j.lots[0].calls[0]), '1d only to/data/value go to the wallet'); }
  { const w = monde(); await w.f({}, [A, B], null); vu(w.j.payes.length === 0, '1e no fee line (null): nothing is read'); }
  { const w = monde({ groupe: false }); const r = await w.f({}, [A, B], 'swap_action');
    vu(w.j.lots.length === 0 && w.j.sequentiels.length === 1 && w.j.sequentiels[0].ligne === 'swap_action' && r.ok === true, '2 a wallet that does not batch: the steps, no batch'); }
  { const w = monde(); await w.f({}, [A, { ...B, margeGazBps: 13000 }], null);
    vu(w.j.lots.length === 0 && w.j.sequentiels.length === 1, '3 a router pay() with a gas margin: never batched'); }
  { const w = monde(); await w.f({}, [A], null);
    vu(w.j.lots.length === 0 && w.j.sequentiels.length === 1 && w.j.capacite === 0, '4 one call: the steps, the wallet is not asked'); }
  { const w = monde({ lot: { etat: 'ECHEC_ENVOI', pourquoi: 'method not found', sendCallsUnsupported: true } }); await w.f({}, [A, B], null);
    vu(w.j.lots.length === 1 && w.j.sequentiels.length === 1 && w.j.sequentiels[0].appels[0] === A && w.ctx.bcBanque.lotRefusePour === MOI, '5 wallet does not know sendCalls (nothing sent): same calls as steps, refusal remembered'); }
  for (const lot of [{ etat: 'REFUSE_PAR_UTILISATEUR' }, { etat: 'ECHEC_ENVOI', pourquoi: 'User rejected the request.' }]) {
    const w = monde({ lot }); const r = await w.f({}, [A, B], null);
    vu(r.ok === false && r.refuse === true && w.j.sequentiels.length === 0, '6 declined (' + lot.etat + '): refuse, no steps reopened'); }
  for (const lot of [{ etat: 'EN_ATTENTE', hash: '0x9' }, { etat: 'PARTIEL' }, { etat: 'ANNULE_SUR_CHAINE', hash: '0x8' }, { etat: 'ECHEC_ENVOI', pourquoi: 'timeout' }]) {
    const w = monde({ lot }); const r = await w.f({}, [A, B], null);
    vu(r.ok === false && r.diffusee === true && w.j.sequentiels.length === 0, '7 ' + lot.etat + ': reported, NO steps reopened'); }
  { const w = monde({ lot: { etat: 'CONFIRME', hash: '0x7', tousConfirmes: null } }); const r = await w.f({}, [A, B], null);
    vu(r.ok === false && w.j.sequentiels.length === 0 && w.j.payes.length === 0, '8 CONFIRME without proof every call passed: not ok, no steps'); }
  { const w = monde({ lot: { etat: 'AUTRE_COMPTE', pourquoi: 'another account' } }); const r = await w.f({}, [A, B], null);
    vu(r.ok === false && r.diffusee === false && w.j.sequentiels.length === 0, '8b a guard refusal before sending: nothing sent, no steps'); }
}

/* 9. wiring */
const cablage = [
  ["r = await bcSignerEnUn(m, p.calls, skin ? 'skin_vente' : null);", 'the brain card'],
  ["const s = await bcSignerEnUn(m, p.aSigner, 'swap_action');", 'the swap card'],
  ["    const s = await bcSignerEnUn(m, plan.appels.map((a) => ({ ...a, nom: a.quoi })), null);", 'the duel join'],
  ["} else s = await bcSignerEnUn(m, plan.appels.map((a) => ({ ...a, nom: a.quoi })), null);", 'the rolls'],
  ["const r = relance ? await bcSignerRelance(m, appels) : await bcSignerEnUn(m, appels, 'skin_vente');", 'the skin listing'],
  ["const r = await bcSignerEnUn(m, plan.appels, 'skin_mint');", 'the skin mint'],
];
for (const [s, nom] of cablage) vu(html.split(s).length - 1 === 1, '9 ' + nom + ' signs through bcSignerEnUn');

/* 10. mutants */
if (!process.env.EU_APP) {
  const MUT = [
    ['no capability check', "&& await bcPeutGrouper(appels);", '&& true;'],
    ['the gas-margin guard removed', "&& !appels.some((c) => c && c.margeGazBps) ", ''],
    ['the 1.0 retry allowed', "go through, or none…');\n  let r;\n  try { r = await envoyerLotAtomique({ eth: window.ethereum, rpc, chaineAttendue: CHAINE, compte, sansRepliV1: true,",
      "go through, or none…');\n  let r;\n  try { r = await envoyerLotAtomique({ eth: window.ethereum, rpc, chaineAttendue: CHAINE, compte,"],
    ['a pending batch reopens the steps', "  if (r.sendCallsUnsupported !== true) {\n    bcEtape(m, messageEnvoi(r), 'non');\n    return { ok: false, refuse: false, diffusee: true", "  if (false) {\n    bcEtape(m, messageEnvoi(r), 'non');\n    return { ok: false, refuse: false, diffusee: true"],
    ['a confirmation without proof is accepted', "if (r.etat === 'CONFIRME' && r.tousConfirmes === true) {\n    bcEtape(m, 'Confirmed — all '", "if (r.etat === 'CONFIRME') {\n    bcEtape(m, 'Confirmed — all '"],
    /* anchored on bcEtape: signerEchangeEnUn (2026-12-09) reads a decline with the same condition */
    ['a decline reopens the steps', "if (r.etat === 'REFUSE_PAR_UTILISATEUR' || (r.etat === 'ECHEC_ENVOI' && /user rejected|user denied|rejected the request|denied transaction|cancel|4001/i.test(String(r.pourquoi || '')))) {\n    bcEtape(m,", "if (false && (r.etat === 'ECHEC_ENVOI' && /user rejected|user denied|rejected the request|denied transaction|cancel|4001/i.test(String(r.pourquoi || '')))) {\n    bcEtape(m,"],
    ['the skin mint back to steps', "const r = await bcSignerEnUn(m, plan.appels, 'skin_mint');", "const r = await bcSigner(m, plan.appels, 'skin_mint');"],
    ['the fee line not read', "    if (ligne) signalerPaye(r.hash, ligne);\n    if (ligne) lieuTicketPaye(r.hash, (t) => bcEtape(m, t, 'non'));\n    return { ok: true, hash: r.hash, hashOperation: r.hash, faits: appels.length, enLot: true };",
      "    return { ok: true, hash: r.hash, hashOperation: r.hash, faits: appels.length, enLot: true };"],
  ];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eu-'));
  const run = (txt) => { const f = path.join(dir, 'app.html'); fs.writeFileSync(f, txt); const p = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, EU_APP: f }, encoding: 'utf8' }); return (p.stdout.match(/^KO/mg) || []).length; };
  vu(run(html) === 0, '10 witness: the unmutated copy runs green');
  let tues = 0;
  for (const [nom, a, b] of MUT) {
    const c = html.split(a).length - 1;
    if (c !== 1) { vu(false, '10 mutant "' + nom + '": its pattern was found ' + c + ' times'); continue; }
    const k = run(html.replace(a, () => b)); if (k > 0) tues += 1;
    vu(k > 0, '10 mutant "' + nom + '": ' + (k > 0 ? 'killed (' + k + ' KO)' : 'SURVIVED'));
  }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('mutants killed: ' + tues + '/' + MUT.length);
}
console.log('test-signer-en-un-20261209: ' + (n - ko) + '/' + n + ' — ' + (ko ? 'RED' : 'green') + ' ; DOES NOT PROVE a real wallet showing one prompt, a real batch on chain');
process.exit(ko ? 1 : 0);
