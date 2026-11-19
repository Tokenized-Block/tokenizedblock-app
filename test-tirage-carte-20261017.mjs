/* test-tirage-carte-20261017.mjs - LA CARTE DU TIRAGE DANS L APP (onglet Missions depuis le 2026-10-17 soir) LIT LE SERVEUR ET NE DEVINE RIEN.
 * AFFIRME (lecture de app.html) : (1) la carte #tirCarte est DANS #v-missions, une seule fois ; (2) peindreTirage lit /api/tirage, dit
 *   « could not be read » si la lecture echoue, dit « practice: no prize yet » en mode SHADOW, et ne montre une progression que pour le
 *   wallet connecte, depuis son VOLUME VERIFIE du jour (volumeUsd du serveur) et le seuil du serveur ; (3) repeinte a la connexion du wallet
 *   et a l ouverture de l onglet ; (4) aucun emoji dans le titre (mesure 2026-10-17 : le ticket rendu comme une barre blanche) ;
 *   (5) les tuiles disent la regle v2 : 10 $ de volume par jour, tirages du jour / de la semaine / du mois, hasard rejouable.
 * 2026-11-19 (Phil: "replace the ticket principle with 'eligible for the holders vault'"): (2) and (5) RE-POINTED — the card shows the
 *   wallet's play this week for the holders vault (HV.jeuVaultLignes: V.playOf of the week + the lock, read on chain), no more the ticket,
 *   its $10 progress nor its entries; tile 01 is the holders vault, tile 02 keeps only the TicketPot claim. Same intent: the card says what is
 *   true today, read, never guessed.
 * NE PROUVE PAS : un ticket reel (aucun volume externe a ce jour). Rendu verifie au navigateur (serveur local, 375 px) le 2026-10-17 soir. */
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
const app = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
/* Phil 2026-10-17 soir : « rassemble tout ca dans bridge qui va changer aussi » -> onglet Missions */
const v = app.indexOf('<section class="volet" id="v-missions"'), finV = app.indexOf('</section>', v), c = app.indexOf('id="tirCarte"');
vu(v > 0 && c > v && c < finV && app.indexOf('id="tirCarte"', c + 1) === -1, 'la carte est dans l onglet Missions, une seule fois');
const f = app.slice(app.indexOf('async function peindreTirage()'), app.indexOf("document.querySelector('.navIn').addEventListener"));
vu(/fetch\('\/api\/tirage'/.test(f) && /could not be read/.test(f), 'lit /api\/tirage, dit l echec');
/* tranche peindreTirage -> peindreJeuVault (le roll practice, plus bas, dit a raison « practice roll, no prize yet » : il n est pas le tirage) */
const fJ = app.slice(app.indexOf('async function peindreTirage()'), app.indexOf('async function peindreDernierBlock()'));
/* 2026-11-19 : plus de « Today's ticket = 1 entry » dans l onglet : le jeu de la semaine pour le holders vault */
vu(!/Today\\'s ticket = 1 entry/.test(fJ) && /HV\.jeuVaultLignes\(/.test(fJ), 'plus de « Today\'s ticket = 1 entry » : le jeu de la semaine pour le holders vault');
vu(fJ.length > 1500 && /async function peindreJeuVault\(/.test(fJ) && !/ticket draw|today\\'s draw|no prize yet|Face of the Day|month\\'s draw|faceJour/i.test(fJ.replace(/\/\*[\s\S]*?\*\//g, '')), 'peindreTirage / peindreJeuVault : plus de tirage du jour, de mois, ni de « Face of the Day » (code, hors commentaires)');
/* 2026-11-19 (V3 live): the play = hearts on V2 + games on V3, both playOf(week, wallet) */
vu(/lit\(EP\.VIEW_V2\.playOf\(ep, moi\)\)/.test(fJ) && /lit\(EP\.VIEW_JEUX\.playOf\(ep, moi\)\)/.test(fJ) && /lit\(LK\.VIEW\.activeLockedOf\(moi\)\)/.test(fJ) && !/mesEntrees/.test(fJ), 'le jeu de CE wallet vient du vault (playOf de la semaine) et de son lock — plus des entrees du ticket');
vu(!/Number\(w\.volumeUsd\)/.test(fJ) && /Connect a wallet to see your play this week for the holders vault/.test(app) && /if \(\(c2 \? String\(c2\)\.toLowerCase\(\) : null\) !== moi\) return;/.test(fJ),
  'plus de progression au volume du ticket ; le jeu seulement pour le wallet connecte (un autre wallet : rien peint)');
vu(/etape\('wallet_connect_ok'\); \} catch \(_\) \{\}\s*\r?\n\s*try \{ peindreTirage\(\); \} catch/.test(app), 'repeinte a la connexion');
/* 2026-10-18 : apres la face, le regleur des rolls en attente et le pot du jour des pass (revue adverse) */
vu(/if \(nom === 'missions'\) \{ void peindreTirage\(\); void peindreDernierBlock\(\)\.catch\(\(\) => \{\}\)\.then\(\(\) => \{ void verifierRollsEnAttente\(\); void peindreTirageJourPass\(\); \}\); void peindreMissions\(\); void peindreEarn\(\); void peindreSkinsJeu\(\); \}/.test(app), 'repeinte a l ouverture de l onglet Game (tirage + face + missions + earn + skins ; game357 : plus de Swap UNIT)');
const carte = app.slice(c, app.indexOf('</section>', c));
/* 2026-10-24 (Phil, capture de game35 : « un seul jeu, au CENTRE ») : le titre dit LE jeu du centre (les rouleaux) */
vu(/<p class="titre jeuTitre jeuCentreTitre"[^>]*>Three Base blocks draw three faces\. Matching traits win\./.test(carte) && !/\u{1F39F}/u.test(carte), 'titre « jeu », sans emoji');
/* Phil 2026-10-18 09:50 : seulement ce qui marche aujourd hui — aucune promesse de contrat a venir dans les tuiles.
 * 2026-11-19 : tuile 01 = le holders vault (plus THE TICKET) ; tuile 02 = la reclamation du TicketPot seulement */
const carteVisible = carte.replace(/<!--[\s\S]*?-->/g, '');
/* 2026-11-19 (Phil, later): four tiles — the holders vault, rolls, skins, Game of Life; no pot, no missions, no duels */
vu(/<b>01 · THE HOLDERS VAULT<\/b><p>Play is counted for a wallet with the TBLOCK lock a heart asks for\. <span class="phraseJeux"><\/span>/.test(carte) && /<b>02 · ROLLS<\/b>/.test(carte) && /<b>03 · SKINS<\/b>/.test(carte) && /<b>04 · GAME OF LIFE BLOCK<\/b>[\s\S]{0,400}href="\/life-block\/"/.test(carte)
  && !/THE TICKET<\/b>|THE WEEK'S POT|· MISSIONS<\/b>|· DUELS<\/b>/.test(carte)
  && !/DAILY DRAW|Face of the Day|no prize yet|draws one ticket among the day's holders|winner of the day|day's winner/i.test(carteVisible) && !/Doer 90%/.test(carte)
  && !/contract opens once signed|With the contract|claims the pot/i.test(app.slice(app.indexOf('id="regleCarte"'), app.indexOf('</section>', app.indexOf('id="regleCarte"'))).replace(/<!--[\s\S]*?-->/g, '')),
  'les tuiles disent ce qui marche (holders vault, rolls, skins, Game of Life) — plus de pot, de missions ni de duels — et aucune promesse');
/* le bloc « hier » (#faceJour : la Face of the Day et un gagnant du jour paye rien) n existe plus, ni au HTML ni au JS */
vu(!/id="faceJour/.test(app) && !/#faceJour/.test(app), 'le bloc #faceJour (gagnant du jour) est retire du HTML et du JS');
console.log('ok tirage-carte - ' + n + ' assertions ; NE PROUVE PAS un ticket reel');
