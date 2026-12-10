// test-skin-salle-gestes-20261119 — owner 2026-11-19: "the auction room shows 'Nothing at a fixed price right now', then 'Mint a skin'
//   and 'See every skin in the Market tab', and there is NO button to put a skin up for auction or for sale from there".
// AFFIRMS (text level, on app.html, plus lireReglesSkin run on a simulated rpc):
//   A. the room shows every other auction, THIS wallet's skins (always titled; a Connect button without a wallet), its credits, the split;
//   B. those rows are the Market tab's own (skmLigne -> bcFormVendreSkin / gestesSkin -> bcActionMarche), the room builds no call itself;
//   C. bcActionMarche wires each gesture to the EXISTING builder of blockskins.js, on the skin's (or the credit's) own contract;
//   D. before asking: the fee and the longest auction are read on chain (SALE_FEE_BPS, MAX_AUCTION), the 90 / 10 split is stated,
//      a cancelled wallet request says "Cancelled in your wallet: nothing was sent.";
//   E. 40 px gestures in the room.
// DOES NOT PROVE: a real wallet click, the rendering at 375 px, a real listing / auction / withdrawal signed.
// Env: SG_APP = another app.html (the mutants below).
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = new URL('./', import.meta.url);
const APP = process.env.SG_APP || fileURLToPath(new URL('app.html', DIR));
const app = readFileSync(APP, 'utf8').replace(/\r\n/g, '\n');
let count = 0, ko = 0;
const ok = (c, m) => { count += 1; if (c) console.log('ok  ' + m); else { ko += 1; console.log('KO  ' + m); } };
const entre = (a, b) => { const i = app.indexOf(a), j = app.indexOf(b, i + 1); return i >= 0 && j > i ? app.slice(i, j) : ''; };

/* ── A. the window ── */
const pop = entre('<dialog class="bvPop" id="skPop"', '</dialog>');
ok(pop.length > 1000, 'A0 the room window #skPop is found');
for (const id of ['skEtagere', 'skEncheres', 'skMiennes', 'skMiennesNote', 'skConnecter', 'skCredits', 'skPartage', 'skCrieur', 'skMint', 'skVersMarket'])
  ok(pop.includes('id="' + id + '"'), 'A1 the room holds #' + id);
ok(/<h4 id="skMiennesTitre">/.test(pop), 'A2 "Your skins" is always titled (no longer hidden when the list is empty)');
const room = entre('const salle = {', "$('#skVersMarket')");
ok(room.length > 2000, 'A3 the room code is found');
ok(/salleLignes\(\$\('#skEncheres'\), autres, moi, t\)/.test(room) && /\(st === 'ENCHERE' \|\| st === 'ENCHERE_FINIE'\) && !\(p && cleSkin\(s\) === cleSkin\(p\)\)/.test(room),
  'A4 every auction but the podium\'s is shown (live: bid ; ended: settle)');
ok(/const miennes = moi \? liste\.filter\(\(s\) => s\.detenteur === moi && !s\.enVente\) : \[\];/.test(room) && /salleLignes\(\$\('#skMiennes'\), miennes, moi, t\)/.test(room),
  'A5 the wallet\'s skins not listed get a row each');
ok(/\$\('#skConnecter'\)\.hidden = !!moi;/.test(room) && /\$\('#skConnecter'\)\.addEventListener\('click', async \(\) => \{[\s\S]*?await connecter\(\)/.test(room),
  'A6 without a wallet the room offers its Connect button (the page\'s one connection)');
/* 2026-12-04: no wallet = the page's ONE refusal sentence (texteRefusConnexion: make one here first), not a weaker copy */
ok(room.includes("if (!window.ethereum) { n.textContent = texteRefusConnexion(''); return; }") && !/No wallet in this browser/.test(room) && /No wallet connected — nothing was asked/.test(room), 'A7 a connection that did not happen is said in the room');
ok(/peindreCreditsSalle\(moi\);/.test(room) && /bcLireCreditsSkins\(moi\)/.test(room), 'A8 the room reads what the market owes this wallet');
ok(/bcActionMarche\('CREDIT', null, \{ devise: x\.devise, du: x\.du, contrat: x\.contrat \}\)/.test(room), 'A9 Withdraw = bcActionMarche CREDIT on the contract that owes it');
ok(/'Every sale and every won auction pays 90 % to the seller and 10 % to TokenizedBlock'/.test(room) && /r\.feeBps !== SKIN_FRAIS_BPS/.test(room), 'A10 the split is stated in the room, checked against the fee read on chain');

/* ── B. no new money code in the room ── */
ok(!/appel(Acheter|Encherir|Regler|Retirer|MettreEnVente|OuvrirEnchere|RetirerCredit|Mint|Approuver)\(|bcSigner\w*\(|envoyerDepuisWallet\(|eth_sendTransaction|wallet_sendCalls/.test(room),
  'B1 the room builds NO call and signs nothing itself');
ok(/const el = garder \? ancien\.el : skmLigne\(s, moi, t\);/.test(room), 'B2 its rows are the Market tab\'s rows (skmLigne)');
const ligne = entre('function skmLigne(', '\n}\n');
ok(/else if \(g\.genre === 'METTRE_EN_VENTE'\) gestes\.append\(bcFormVendreSkin\(s, g\.libelle\)\);/.test(ligne) && /else if \(g\.genre === 'RETIRER'\) bouton\(g\.libelle, 'RETIRER'\);/.test(ligne)
  && /else if \(g\.genre === 'REGLER'\) bouton\(g\.libelle, 'REGLER'\);/.test(ligne), 'B3 a row: Sell / Start an auction (the form), Cancel listing, Settle');
const form = entre('function bcFormVendreSkin(', '\n}\n');
ok(/const offertes = enTb \? bcDeviseTb\(\) : bcDevisesOffertes\(\);/.test(form) /* 2026-11-22: TBLOCK only for a TBLOCK skin */ && /bv\.addEventListener\('click', \(\) => vendre\('VENDRE'\)\); be\.addEventListener\('click', \(\) => vendre\('ENCHERE'\)\);/.test(form)
  && /void bcActionMarche\(genre, s, x\)/.test(form), 'B4 the form offers only the currencies read admitted, and goes to bcActionMarche');

/* ── C. each gesture -> its existing builder ── */
const act = entre('async function bcActionMarche(', '\n}\n');
ok(act.length > 3000, 'C0 bcActionMarche found');
ok(/const K = String\(\(s && s\.contrat\) \|\| \(genre === 'CREDIT' && x && x\.contrat\) \|\| BLOCKSKINS\)\.toLowerCase\(\);/.test(act), 'C1 the contract = the skin\'s, or the credit\'s, or the active one');
ok(/appels = \[appelMettreEnVente\(s\.tokenId, x\.devise, x\.brut, K\)\];/.test(act), 'C2 Sell -> appelMettreEnVente on K');
ok(/appels = \[appelOuvrirEnchere\(s\.tokenId, x\.devise, x\.brut, x\.duree, K\)\];/.test(act), 'C3 Start an auction -> appelOuvrirEnchere (price, duration) on K');
ok(/appels = \[appelRetirer\(s\.tokenId, K\)\];/.test(act) && /appels = \[appelRegler\(s\.tokenId, K\)\];/.test(act), 'C4 Cancel -> appelRetirer, Settle -> appelRegler, on K');
ok(/appels = \[appelRetirerCredit\(x\.devise, K\)\];/.test(act), 'C5 Withdraw -> appelRetirerCredit on the contract that owes it');
ok(/appelCredit\(x\.devise, compte\)/.test(act) && /if \(du === 0n\)/.test(act), 'C6 a credit is read again on chain before it is asked');
ok(/if \(autorise < montant\) appels\.push\(appelApprouver\(s\.devise, montant,/.test(act), 'C7 buy / bid in a token: exact approval only, only if needed');

/* ── D. before signing ── */
const iRegles = act.indexOf('const rg = await bcReglesSkin(K);'), iTry = act.indexOf('appels = [appelMettreEnVente('), iSigne = act.search(/bcSigner(?:EnUn)?\(m, appels, 'skin_vente'\)/) /* 2026-12-10 game949: bcSignerEnUn */;
ok(iRegles > 0 && iRegles < iTry && iTry < iSigne, 'D1 the sale rules are read on chain before any call is built');
ok(/if \(rg\.feeBps !== SKIN_FRAIS_BPS\)/.test(act) && /BigInt\(x\.duree\) > rg\.maxAuction/.test(act), 'D2 a fee other than 10 %, or an auction over MAX_AUCTION = nothing is asked');
ok(/when it sells you receive ' \+ bcMontantSkin\(partage\(x\.brut\)\.vendeur, x\.devise\) \+ ' \(90 %\) and TokenizedBlock ' \+ bcMontantSkin\(partage\(x\.brut\)\.frais, x\.devise\) \+ ' \(10 %\)/.test(act),
  'D3 Sell states both amounts (90 % seller, 10 % TokenizedBlock) before signing');
ok(/Of the winning bid, you receive 90 % and TokenizedBlock 10 %/.test(act), 'D4 an auction states the split before signing');
ok(act.indexOf("'Cancelled in your wallet: nothing was sent.'") > iSigne && /if \(r\.refuse\)/.test(act), 'D5 a request cancelled in the wallet says "Cancelled in your wallet: nothing was sent."');
ok(/bcEtape\(m, 'Done — the market was read again on chain\.', 'oui'\);/.test(act) && act.indexOf("'Done —") > act.indexOf('if (!r.ok) {'), 'D6 "Done" only after a confirmed receipt (bcSigner ok)');

/* ── E. 40 px gestures ── */
ok(/#skPop \.bouton,#skPop \.bcVendre input,#skPop \.bcVendre select,#skPop \.skmLigne \.skmOffre,#skPop \.bvPetit\{min-height:40px;box-sizing:border-box\}/.test(app), 'E1 every gesture of the room is 40 px high at least');
ok(/#skPop \.bvBody\{overflow-x:hidden\}/.test(app) && /\.bcVendre\{display:flex;flex-wrap:wrap/.test(app), 'E2 the sell form wraps; the room never scrolls sideways');

/* ── F. lireReglesSkin, run (simulated rpc) ── */
if (!process.env.SG_APP) {
  const S = await import(new URL('blockskins.js', DIR).href);
  const { selecteur } = await import(new URL('encodeur.js', DIR).href);
  const mot = (v) => '0x' + BigInt(v).toString(16).padStart(64, '0');
  const rpcDe = (fee, max) => async (_m, p) => { const d = String(p[0].data); return d === '0x' + selecteur('SALE_FEE_BPS()') ? fee : d === '0x' + selecteur('MAX_AUCTION()') ? max : mot(0); };
  const r1 = await S.lireReglesSkin({ rpc: rpcDe(mot(1000), mot(604800)) });
  ok(r1.etat === 'LU' && r1.feeBps === 1000n && r1.maxAuction === 604800n && r1.contrat === S.BLOCKSKINS, 'F1 the rules read: 1000 bps, 7 days, on the active contract');
  ok((await S.lireReglesSkin({ rpc: rpcDe('0x', mot(604800)) })).etat === 'NON_LU', 'F2 an answer that is not one word is NOT read');
  ok((await S.lireReglesSkin({ rpc: rpcDe(mot(1000), mot(604800)), contrat: '0x' + '2'.repeat(40) })).etat === 'NON_LU', 'F3 a contract that is not one of the app\'s is refused');
}

console.log('test-skin-salle-gestes-20261119: ' + (count - ko) + '/' + count + (ko ? ' — RED' : ' — green') + ' ; DOES NOT PROVE a real wallet click nor the rendering at 375 px');

/* ── MUTANTS (real run only): each must turn this test red ── */
if (!process.env.SG_APP) {
  const me = fileURLToPath(import.meta.url), src = readFileSync(APP, 'utf8').replace(/\r\n/g, '\n');
  const mutants = [
    ['your skins no longer painted in the room', "  salleLignes($('#skMiennes'), miennes, moi, t);\n", '\n'],
    ['the credit withdrawn from the active contract only', 'appels = [appelRetirerCredit(x.devise, K)];', 'appels = [appelRetirerCredit(x.devise)];'],
    ['Start an auction sends a fixed-price listing', "be.addEventListener('click', () => vendre('ENCHERE'));", "be.addEventListener('click', () => vendre('VENDRE'));"],
  ];
  let dead = 0;
  for (const [nom, de, vers] of mutants) {
    if (!src.includes(de)) { console.log('  MUTANT NOT APPLIED: ' + nom); continue; }
    const p = fileURLToPath(new URL('mut-salle-gestes.tmp.html', DIR));
    writeFileSync(p, src.replace(de, vers));
    try {
      const r = spawnSync(process.execPath, [me], { env: { ...process.env, SG_APP: p }, encoding: 'utf8' });
      const tue = r.status !== 0;
      if (tue) dead += 1;
      console.log('  mutant "' + nom + '": ' + (tue ? 'killed' : 'SURVIVED'));
    } finally { try { unlinkSync(p); } catch (_) { /* gone */ } }
  }
  console.log('mutants killed: ' + dead + '/' + mutants.length);
  if (dead !== mutants.length) ko += 1;
}
process.exit(ko ? 1 : 0);
