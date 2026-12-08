// test-inscription-app-20261208.mjs -- the inscription wiring in app.html (static: a text bench does not run the page; the card was
// exercised in the browser preview with a temporary FI on 08/12, and the flow on an anvil fork by banc-inscription-flux).
import { readFileSync } from 'node:fs';
import { INSCRIPTION_FI } from './inscription-lecture.js';
let ok = 0, ko = 0; const t = (m, c) => { if (c) ok++; else { ko++; console.log('KO ' + m); } };
const app = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
const cd = app.slice(app.indexOf('function calldataCreation(v)'), app.indexOf('function calldataCreation(v)') + 1500);
t('the link rides a birth only for the wallet that inscribed', /if \(inscriptionPrete && compte && inscriptionPrete\.compte === String\(compte\)\.toLowerCase\(\)\) initCalls\.push\(encodeExtraInscription\(/.test(cd));
t('only on the CreateRouter path (the one Base births use)', cd.indexOf('encodeExtraInscription') > cd.indexOf('if (utiliseCreateRouter())') && cd.indexOf('encodeExtraInscription') < cd.indexOf('Practice / free'));
t('the link is dropped after the confirmed birth', /if \(rc\.etat === 'CONFIRME' && adresseCreee\) \{\s*if \(inscriptionPrete\) \{ inscriptionPrete = null;/.test(app));
t('the link is set only from a flow result read on chain', /inscriptionPrete = \{ fi: INSCRIPTION_FI, hash: r\.hash, compte: String\(compte\)\.toLowerCase\(\) \};/.test(app) && app.indexOf('if (!r.ok)') < app.indexOf('inscriptionPrete = { fi: INSCRIPTION_FI'));
t('the card stays hidden until the FI is pinned, Base only', /carte\.hidden = !\(INSCRIPTION_FI && Number\(CHAINE\) === 8453\);/.test(app) && /id="tkInscCarte"[^>]*hidden/.test(app));
t('the state is declared before any code can read it (next to compte)', app.indexOf('let inscPrep = null, inscriptionPrete = null') < app.indexOf('function calldataCreation(v)'));
t('FI still null: nothing reads or writes before Phil deploys', INSCRIPTION_FI === null);
t('the rights must be declared before the button opens', /!\$\('#tkInscOk'\)\.checked/.test(app));
console.log(`inscription-app: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
