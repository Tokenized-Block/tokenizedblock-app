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
t('FI pinned to the contract Phil deployed (tx 0xfaf87927..., block 67703327), lowercase', INSCRIPTION_FI === '0x41c6abafa25e078d132ded2ae4770f6ba98da223');
t('the rights must be declared before the button opens', /!\$\('#tkInscOk'\)\.checked/.test(app));
// a smart-contract wallet's birth tx.from is its bundler: its file would never read back, so it is refused before it pays
const { compteLisible } = await import('./inscription-flux.js');
t('EOA (code 0x, as Phil\'s deploying wallet reads) passes', compteLisible('0x').ok === true);
t('EIP-7702 EOA passes', compteLisible('0xef0100' + 'ab'.repeat(20)).ok === true);
t('contract code refused (a 4337 wallet is a contract)', compteLisible('0x363d3d373d3d363d7f360894a13ba1a3210667c828492db98dca3e2076').ok === false);
t('7702 prefix with extra bytes refused', compteLisible('0xef0100' + 'ab'.repeat(21)).ok === false);
t('unread code refused, not guessed', compteLisible(null).ok === false && compteLisible(undefined).ok === false);
const go = app.slice(app.indexOf("$('#tkInscGo').addEventListener('click'"), app.indexOf("$('#tkInscGo').addEventListener('click'") + 1600);
t('the card checks the wallet before the first signature', go.indexOf('compteLisible(') > 0 && go.indexOf('compteLisible(') < go.indexOf('inscrireFichier('));
t('the card is titled Tokenize an Octet', /<p class="titre">Tokenize an Octet<\/p>/.test(app));
// 08/12: a bare apostrophe in a single-quoted string would kill the whole app module; the text pins above cannot see it. Parse it.
{
  const { execFileSync } = await import('node:child_process'); const { writeFileSync, mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os');
  const mods = [...app.matchAll(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const dir = mkdtempSync(tmpdir() + '/appmod-'); let syntaxeOk = mods.length > 0;
  mods.forEach((m, i) => { const f = dir + '/m' + i + '.mjs'; writeFileSync(f, m); try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (_) { syntaxeOk = false; } });
  t('every app.html module script parses (' + mods.length + ')', syntaxeOk);
}
t('the sheet falls back to the chain alone past the index window', /createurParInscription\(\{ rpc, bloc, hash: btn\.dataset\.hash, fi: INSCRIPTION_FI, createurDuJeton \}\)/.test(app));
// the block sheet
const clic = app.slice(app.indexOf("$('#fFichier') && $('#fFichier').addEventListener('click'"), app.indexOf("$('#fFichier') && $('#fFichier').addEventListener('click'") + 4000);
t('sheet: the blocklist is read before the file', clic.indexOf('await inscBloque(') > 0 && clic.indexOf('await inscBloque(') < clic.indexOf('lireFichierDuBloc('));
t('sheet: blocklist unread = nothing played', /if \(bl === null\) \{[^}]*nothing is played[^}]*return; \}/.test(clic));
t('sheet: the creator comes from the birth tx (createurDuJeton / its cache), not from the link', /createursConnus\.get\(CHAINE \+ ':' \+ bloc\)/.test(clic) && /createurDuJeton\(\{ rpc, token: bloc/.test(clic));
t('sheet: played only in the sandboxed reader', /lecteurIsole\(box, r\.octets, r\.type\)/.test(clic) && !/innerHTML/.test(clic));
t('sheet: a stale answer for another block is dropped', /if \(btn\.dataset\.bloc !== bloc\) return;/.test(clic));
t('sheet: the switch shows only for a link to the pinned FI', /lireRefInscription\(chaineRetourInscription\(await rpc\('eth_call'/.test(app) && /, INSCRIPTION_FI\);/.test(app));
console.log(`inscription-app: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
