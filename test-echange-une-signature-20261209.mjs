/* test-echange-une-signature-20261209 — the approvals + the swap of a block's panel in ONE wallet signature (app.html signerEchangeEnUn,
 *   fed by planEchange's `lot`, covered in test-lectures-paralleles-20261004 D/G).
 * Runs the REAL function text from app.html in a vm, with a stub wallet result per case.
 * PROVES: success paints "in one signature" + pays the ticket once; unsupported -> the steps (preparerEchange) and the batch is not
 *   proposed again this visit; declined -> told, nothing else; a guard -> "nothing was sent"; anything else (pending, reverted,
 *   partial, unknown failure) -> "do not sign it again", never re-proposed.
 * DOES NOT PROVE: a real wallet showing one prompt; the batch landing on chain (anvil does not serve wallet_sendCalls). */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const APP = process.env.EU_APP || path.join(ICI, 'app.html');
const html = fs.readFileSync(APP, 'utf8').replace(/\r\n/g, '\n');
let n = 0, ko = 0;
const vu = (c, m) => { n++; if (c) console.log('ok  ' + m); else { ko++; console.log('KO  ' + m); } };

const d = html.indexOf('async function signerEchangeEnUn(appels, sens) {');
const f = html.indexOf('async function signerEchange(tx, sens, estApprobation) {');
const fn = d > 0 && f > d ? html.slice(d, f) : '';
vu(!!fn, 'the function is found in app.html');
const rien = (/const BC_RIEN_PARTI = (\[[^\]]*\]);/.exec(html) || [])[1];
vu(!!rien, 'BC_RIEN_PARTI is read from app.html, not copied');

async function jouer(r) {
  const el = { className: '', textContent: '', innerHTML: '' }, actions = { innerHTML: 'x' };
  const j = { etapes: [], paye: [], ticket: 0, prep: 0, envois: 0, apres: 0 };
  const ctx = {
    el, actions, j, bcBanque: {}, compte: '0x' + 'a'.repeat(40), CHAINE: 8453, RESEAUX: { 8453: { explorateur: 'https://basescan.org' } },
    echangeEnCours: false, etatParSignature: false, echangeCourant: {}, walletLuA: 5, rpc: () => null, window: { ethereum: {} },
    TEXTE_REFUS_WALLET: 'You declined in your wallet.',
    $: (q) => (q === '#peEtat' ? el : q === '#peActions' ? actions : { dataset: { block: '0xb' } }),
    enTexte: (t) => String(t), etape: (x) => j.etapes.push(x), signalerPaye: (h) => j.paye.push(h), lieuTicketPaye: () => { j.ticket++; },
    peindreMesAvoirsProfil: async () => {}, bcApresConfirme: async () => { j.apres++; }, preparerEchange: async () => { j.prep++; },
    envoyerLotAtomique: async () => { j.envois++; if (r instanceof Error) throw r; return r; },
  };
  vm.createContext(ctx);
  vm.runInContext('const BC_RIEN_PARTI = ' + rien + ';\n' + fn + '\nthis.go = signerEchangeEnUn;', ctx);
  await ctx.go([{ to: '0x1', data: '0x' }, { to: '0x2', data: '0x' }, { to: '0x3', data: '0x' }], 'VENTE');
  return { el, actions, j, ctx };
}

{ const x = await jouer({ etat: 'CONFIRME', tousConfirmes: true, hash: '0xabc' });
  vu(/Sold in one signature/.test(x.el.innerHTML) && x.el.className === 'note wOk', '1 confirmed whole -> "Sold in one signature."');
  vu(x.j.paye.length === 1 && x.j.paye[0] === '0xabc' && x.j.ticket === 1 && x.j.apres === 1 && x.j.etapes.includes('echange_une_signature'), '1 the fee is reported once, the ticket once, the funnel step counted');
  vu(x.actions.innerHTML === '' && x.ctx.echangeEnCours === false, '1 the buttons are cleared, the lock is released'); }
{ const x = await jouer({ etat: 'CONFIRME', tousConfirmes: null, hash: '0xabc' });
  vu(!/in one signature/.test(x.el.innerHTML) && /do not sign it again/.test(x.el.innerHTML) && x.j.paye.length === 0, '2 confirmed but not proven whole -> not told as done, "do not sign it again"'); }
{ const x = await jouer({ etat: 'ECHEC_ENVOI', pourquoi: 'wallet_sendCalls not supported', sendCallsUnsupported: true });
  vu(x.j.prep === 1 && x.ctx.bcBanque.lotRefusePour === x.ctx.compte && /one step at a time/.test(x.el.textContent), '3 the wallet does not know sendCalls -> the steps, and no batch again this visit'); }
{ const x = await jouer({ etat: 'REFUSE_PAR_UTILISATEUR', pourquoi: 'declined' });
  vu(x.j.prep === 0 && /declined/.test(x.el.innerHTML) && x.j.etapes.includes('achat_sign_refus') && x.actions.innerHTML === 'x', '4 declined -> told, the button stays, nothing re-proposed'); }
{ const x = await jouer({ etat: 'ECHEC_ENVOI', pourquoi: 'User rejected the request.' });
  vu(x.j.prep === 0 && /declined/.test(x.el.innerHTML), '4b a decline reported as a send failure is still a decline'); }
{ const x = await jouer({ etat: 'MAUVAISE_CHAINE', pourquoi: 'switch to Base' });
  vu(/nothing was sent/.test(x.el.textContent) && x.j.prep === 0 && x.actions.innerHTML === 'x', '5 a guard -> "nothing was sent", the button stays'); }
for (const r of [{ etat: 'EN_ATTENTE', hash: '0xh' }, { etat: 'ANNULE_SUR_CHAINE', hash: '0xh' }, { etat: 'PARTIEL' }, { etat: 'ECHEC_ENVOI', pourquoi: 'timeout' }, new Error('boom')]) {
  const x = await jouer(r);
  vu(/do not sign it again/.test(x.el.innerHTML) && x.j.prep === 0 && x.actions.innerHTML === '' && x.j.paye.length === 0 && x.j.etapes.includes('echange_lot_echec'),
    '6 ' + (r.etat || 'a throw') + ' -> "do not sign it again", the buttons removed, never re-proposed, no fee reported');
}
{ const x = await jouer({ etat: 'CONFIRME', tousConfirmes: true, hash: '0xabc' });
  vu(x.j.envois === 1, '7 one wallet call, not one per step'); }

/* wiring (TEXT): the panel shows the one-signature button only with a simulated lot AND a wallet that batches */
vu(/if \(p\.lot && Array\.isArray\(p\.lot\.appels\) && p\.lot\.appels\.length > 1 && await bcPeutGrouper\(p\.lot\.appels\)\) \{/.test(html)
  && /bl\.addEventListener\('click', \(\) => void signerEchangeEnUn\(p\.lot\.appels, sens\)\);/.test(html), '8 the panel: one button when the plan carries a lot and the wallet batches; else the steps');
const sv = fs.readFileSync(path.join(ICI, 'serveur-web.js'), 'utf8');
vu(/'echange_une_signature', 'echange_lot_echec'/.test(sv), '9 the two funnel steps are accepted by the server');

/* mutants: each must turn this test RED */
if (!process.env.EU_APP) {
  const { execFileSync } = await import('node:child_process');
  const os = await import('node:os');
  const M = [
    ["if (r.etat === 'CONFIRME' && r.tousConfirmes === true) {\n    try { etape('echange_une_signature')", "if (r.etat === 'CONFIRME') {\n    try { etape('echange_une_signature')"],
    ["  if (BC_RIEN_PARTI.includes(r.etat)) {\n    e.className = 'note wKo'; e.textContent = 'Not done (nothing was sent). '", "  if (r.etat !== 'CONFIRME' && !r.hash) {\n    e.className = 'note wKo'; e.textContent = 'Not done (nothing was sent). '"],
    ["  if (r.sendCallsUnsupported === true) {\n    bcBanque.lotRefusePour = String(compte).toLowerCase();\n    e.className = 'note';", "  if (r.sendCallsUnsupported !== false) {\n    bcBanque.lotRefusePour = String(compte).toLowerCase();\n    e.className = 'note';"],
    ["    bcBanque.lotRefusePour = String(compte).toLowerCase();\n    e.className = 'note'; e.textContent = 'Your wallet signs one step", "    e.className = 'note'; e.textContent = 'Your wallet signs one step"],
    ["e.innerHTML = 'Sent, not confirmed as one whole yet — <b>do not sign it again</b>. Check your wallet and your balance.' + lien;\n  $('#peActions').innerHTML = '';", "e.innerHTML = 'Sent, not confirmed as one whole yet — <b>do not sign it again</b>. Check your wallet and your balance.' + lien;"],
    ["p.lot.appels.length > 1 && await bcPeutGrouper(p.lot.appels)) {", "p.lot.appels.length > 1) {"],
  ];
  let tues = 0;
  for (const [a, b] of M) {
    const cnt = html.split(a).length - 1;
    if (cnt !== 1) { console.log('KO  mutant anchor found ' + cnt + ' times: ' + a.slice(0, 60)); ko++; continue; }
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eu-')), 'app.html');
    fs.writeFileSync(tmp, html.replace(a, () => b));
    let rouge = false;
    try { execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, EU_APP: tmp }, stdio: 'pipe' }); } catch { rouge = true; }
    if (rouge) tues++; else console.log('KO  mutant survived: ' + b.slice(0, 70));
  }
  console.log('mutants killed: ' + tues + '/' + M.length);
  if (tues !== M.length) ko++;
}
console.log('test-echange-une-signature-20261209: ' + (n - ko) + '/' + n + (ko ? ' — RED' : ' — green ; DOES NOT PROVE a real wallet showing one prompt, a real batch on chain'));
process.exit(ko ? 1 : 0);
