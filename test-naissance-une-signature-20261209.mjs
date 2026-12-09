/* test-naissance-une-signature-20261209.mjs — THE WHOLE BLOCK BIRTH IN ONE SIGNATURE (owner, 2026-12-09: "fais aussi la création de
 *   block en 1 signature"). Before: createPaid signed alone, then an "Open market" button and its own signatures (3 or more).
 * AFFIRMS (the REAL send block of creerBlock, extracted from app.html, run with doubles that SEND NOTHING):
 *  1. a batching wallet + the simulated sequence: ONE batch (2.0.0, sansRepliV1) of exactly the accepted calls, createPaid first; no
 *     lone createPaid; neEnUn
 *  2. a wallet that does not batch: the lone createPaid, as before (the Open market button follows)
 *  3. the batch's first call is not the createPaid the guards checked (other data, other value): no batch, the lone createPaid
 *  4. the wallet does not know wallet_sendCalls (nothing sent): the lone createPaid, refusal remembered
 *  5. declined / reverted / pending / partial: told, returned, NOTHING re-signed
 *  6. CONFIRME without proof that every call passed: not born, nothing re-signed
 *  7. wiring: preverifierNaissancePayee returns the accepted calls, creerBlock keeps them only after ACCEPTE, the success says born
 *     in one signature and offers no Open market button; the two funnel steps are admitted by the server
 *  8. mutants on a copy: each must turn this file red; witness: the unmutated copy is green.
 * DOES NOT PROVE: a real wallet showing one prompt, the batch on chain (the same sequence passed call by call on a fork:
 *   banc-terminal-chaine-fork-20261208.mjs), that every wallet declaring atomic support honours it. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const APP = process.env.NU_APP || path.join(ICI, 'app.html');
let n = 0, ko = 0;
const vu = (c, m) => { n += 1; if (c) console.log('ok  ' + m); else { ko += 1; console.log('KO  ' + m); } };
const html = fs.readFileSync(APP, 'utf8').replace(/\r\n/g, '\n');
const i0 = html.indexOf('    let rc = null, neEnUn = false;'), i1 = html.indexOf('to: toSend, data: dataSend, value: valueSend });', i0);
const BLOC = i0 > 0 && i1 > i0 ? html.slice(i0, i1 + 'to: toSend, data: dataSend, value: valueSend });'.length) : '';
const RIEN = (/^const BC_RIEN_PARTI = [^\n]*/m.exec(html) || [''])[0];
vu(BLOC.length > 500 && RIEN, '0 the send block of creerBlock and BC_RIEN_PARTI extracted');

const ME = '0x' + 'ab'.repeat(20), ROUTER = '0x' + 'c1'.repeat(20);
const CREATE = { to: ROUTER, data: '0xcreatepaid', value: '0x27ca57357c000' };
const SUITE = [CREATE, { to: '0x' + 'd2'.repeat(20), data: '0xinscrire', value: '0x110d9316ec000' }, { to: '0x' + 'e3'.repeat(20), data: '0xmint', value: '0x0' }];
async function course({ groupe = true, lot = { etat: 'CONFIRME', hash: '0x' + 'cd'.repeat(32), tousConfirmes: true }, appels = SUITE, ib = true } = {}) {
  const j = { lots: [], seuls: [], etapes: [] };
  const e = { className: '', textContent: '' };
  const ctx = {
    window: { ethereum: {} }, rpc: async () => null, CHAINE: 8453, compte: ME, bcBanque: {}, e,
    ibDirect: ib, appelsNaissance: appels, toSend: CREATE.to, dataSend: CREATE.data, valueSend: CREATE.value,
    bcPeutGrouper: async () => groupe, etape: (x) => j.etapes.push(x), messageEnvoi: (r) => 'sent: ' + r.etat,
    envoyerLotAtomique: async (o) => { j.lots.push(o); return lot; },
    envoyerDepuisWallet: async (o) => { j.seuls.push(o); return { etat: 'CONFIRME', hash: '0xseul' }; },
  };
  vm.createContext(ctx);
  vm.runInContext(RIEN + '\nthis.go = async () => {\n' + BLOC + '\nreturn { rc, neEnUn };\n};', ctx);
  const r = await ctx.go();
  return { j, r, e, ctx };
}

if (BLOC) {
  { const x = await course();
    vu(x.j.lots.length === 1 && x.j.seuls.length === 0 && x.r && x.r.neEnUn === true && x.r.rc.etat === 'CONFIRME', '1 batching wallet: ONE batch, no lone createPaid, born in one signature');
    const o = x.j.lots[0];
    vu(o && o.sansRepliV1 === true && o.calls.length === 3 && o.calls.every((c, k) => c.to === SUITE[k].to && c.data === SUITE[k].data && c.value === SUITE[k].value), '1b the batch = exactly the accepted sequence, createPaid first, 2.0.0 only');
    vu(/One signature for the whole birth \(3 steps/.test(x.e.textContent), '1c the screen says one signature for the whole birth, before the wallet opens'); }
  { const x = await course({ groupe: false });
    vu(x.j.lots.length === 0 && x.j.seuls.length === 1 && x.j.seuls[0].data === CREATE.data && x.r.neEnUn === false, '2 a wallet that does not batch: the lone createPaid, as before'); }
  { const x = await course({ ib: false });
    vu(x.j.lots.length === 0 && x.j.seuls.length === 1, '2b not an Instant Birth: never batched here'); }
  { const x = await course({ appels: [{ ...CREATE, data: '0xother' }, ...SUITE.slice(1)] });
    vu(x.j.lots.length === 0 && x.j.seuls.length === 1, '3 the batch would not start with the checked createPaid (data): no batch'); }
  { const x = await course({ appels: [{ ...CREATE, value: '0x1' }, ...SUITE.slice(1)] });
    vu(x.j.lots.length === 0 && x.j.seuls.length === 1, '3b ... (value): no batch'); }
  { const x = await course({ appels: null });
    vu(x.j.lots.length === 0 && x.j.seuls.length === 1, '3c no accepted sequence: no batch'); }
  { const x = await course({ lot: { etat: 'ECHEC_ENVOI', pourquoi: 'Method not found', sendCallsUnsupported: true } });
    vu(x.j.lots.length === 1 && x.j.seuls.length === 1 && x.ctx.bcBanque.lotRefusePour === ME && x.r.neEnUn === false, '4 wallet does not know sendCalls (nothing sent): the lone createPaid, refusal remembered'); }
  for (const lot of [{ etat: 'REFUSE_PAR_UTILISATEUR' }, { etat: 'ECHEC_ENVOI', pourquoi: 'User rejected the request.' }]) {
    const x = await course({ lot });
    vu(x.r === undefined && x.j.seuls.length === 0 && /declined/.test(x.e.textContent) && x.j.etapes.includes('create_sign_refus'), '5 declined (' + lot.etat + '): told, nothing re-signed'); }
  for (const lot of [{ etat: 'EN_ATTENTE', hash: '0x9' }, { etat: 'PARTIEL' }, { etat: 'ANNULE_SUR_CHAINE', hash: '0x8' }, { etat: 'ECHEC_ENVOI', pourquoi: 'timeout' }, { etat: 'AUTRE_COMPTE', pourquoi: 'another account' }]) {
    const x = await course({ lot });
    vu(x.r === undefined && x.j.seuls.length === 0 && x.e.className === 'note wKo', '5b ' + lot.etat + ': told, returned, NOTHING re-signed'); }
  { const x = await course({ lot: { etat: 'CONFIRME', hash: '0x7', tousConfirmes: null } });
    vu(x.r === undefined && x.j.seuls.length === 0, '6 CONFIRME without proof every call passed: not born, nothing re-signed'); }
}

/* 7. wiring */
const pre = (/^async function preverifierNaissancePayee\([\s\S]*?\n\}\n/m.exec(html) || [''])[0];
vu(/return \{ \.\.\.sq, n: appels\.length, appels \};/.test(pre) && /const appels = \[appelCreate, /.test(pre), '7 preverifierNaissancePayee returns the simulated calls, createPaid first');
vu(/if \(pre\.etat !== 'ACCEPTE'\) \{[\s\S]{0,200}return;\n        \}\n        appelsNaissance = Array\.isArray\(pre\.appels\)/.test(html), '7b creerBlock keeps them only AFTER the chain accepted the sequence');
vu(/if \(neEnUn && adresseCreee\) \{[\s\S]{0,400}is born: created, its 0\.001 ETH fee paid and its market open, in one signature/.test(html), '7c the success says born in one signature');
const branche = (/if \(neEnUn && adresseCreee\) \{[\s\S]*?\} else if \(Number\(CHAINE\) === 8453 && adresseCreee && creerSansVie\)/.exec(html) || [''])[0];
vu(branche.length > 0 && !/cLaunchNow/.test(branche) && /aLancerRetirer\(adresseCreee\)/.test(branche), '7d ... and offers no Open market button (taken off the to-launch list)');
const sv = fs.readFileSync(path.join(ICI, 'serveur-web.js'), 'utf8');
vu(sv.includes("'naissance_une_signature', 'naissance_lot_echec'") && sv.includes("'vivant'"), '7e the funnel steps are admitted by the server');

/* 8. mutants */
if (!process.env.NU_APP) {
  const MUT = [
    ['no capability check', '&& BigInt(premier.value || \'0x0\') === BigInt(valueSend || \'0x0\') && await bcPeutGrouper(appelsNaissance)) {', '&& BigInt(premier.value || \'0x0\') === BigInt(valueSend || \'0x0\')) {'],
    ['the first call not compared', '&& String(premier.to).toLowerCase() === String(toSend).toLowerCase() && premier.data === dataSend\n', '\n'],
    ['the 1.0 retry allowed', 'rpc, chaineAttendue: CHAINE, compte, sansRepliV1: true, calls: appelsNaissance.map(', 'rpc, chaineAttendue: CHAINE, compte, calls: appelsNaissance.map('],
    ['a failed batch re-signs createPaid', "        e.className = 'note wKo';\n        e.textContent = declin ? 'You declined in your wallet — nothing was sent.' : BC_RIEN_PARTI.includes(lot.etat) ? String(lot.pourquoi || lot.etat).slice(0, 160) : messageEnvoi(lot);\n        return;", "        e.className = 'note wKo';"],
    ['a confirmation without proof is born', "if (lot.etat === 'CONFIRME' && lot.tousConfirmes === true) { rc =", "if (lot.etat === 'CONFIRME') { rc ="],
    ['calls kept before the chain accepted', "        appelsNaissance = Array.isArray(pre.appels) ? pre.appels : null; /* the sequence the chain just ACCEPTED, createPaid first */\n", ''],
    ['the success branch removed', 'if (neEnUn && adresseCreee) {', 'if (false && neEnUn && adresseCreee) {'],
  ];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nu-'));
  fs.copyFileSync(path.join(ICI, 'serveur-web.js'), path.join(dir, 'serveur-web.js'));
  const run = (txt) => { const f = path.join(dir, 'app.html'); fs.writeFileSync(f, txt); const me = path.join(dir, 't.mjs'); fs.copyFileSync(fileURLToPath(import.meta.url), me);
    const p = spawnSync(process.execPath, [me], { env: { ...process.env, NU_APP: f }, encoding: 'utf8' }); return (p.stdout.match(/^KO/mg) || []).length + (p.status !== 0 && !/^KO/m.test(p.stdout) ? 1 : 0); };
  vu(run(html) === 0, '8 witness: the unmutated copy runs green');
  let tues = 0;
  for (const [nom, a, b] of MUT) {
    const c = html.split(a).length - 1;
    if (c !== 1) { vu(false, '8 mutant "' + nom + '": its pattern was found ' + c + ' times'); continue; }
    const k = run(html.replace(a, () => b)); if (k > 0) tues += 1;
    vu(k > 0, '8 mutant "' + nom + '": ' + (k > 0 ? 'killed (' + k + ' KO)' : 'SURVIVED'));
  }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('mutants killed: ' + tues + '/' + MUT.length);
}
console.log('test-naissance-une-signature-20261209: ' + (n - ko) + '/' + n + ' — ' + (ko ? 'RED' : 'green') + ' ; DOES NOT PROVE a real wallet showing one prompt, the batch on chain');
process.exit(ko ? 1 : 0);
