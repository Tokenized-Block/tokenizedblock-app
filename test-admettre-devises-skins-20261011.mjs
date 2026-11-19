/* test-admettre-devises-skins-20261011.mjs - LA PAGE QUI PROPOSE A L OWNER setCurrency(action, true) pour les actions candidates, et ce
 * que l app en fait.
 * 2026-11-19 (the owner: more stocks as skin currencies) — THE NEW RULE: the candidates are SKIN_ACTIONS_CANDIDATES (registry stocks with
 *   units on Base, 61 today, the first 9 = Phil's 2026-10-11 choice), and the remaining ones go in ONE wallet_sendCalls batch
 *   (envoyerLotAtomique, no v1 fallback); a wallet without wallet_sendCalls signs one transaction per stock, as before.
 * AFFIRME : two send paths only — the atomic batch of lotAdmettre(...).calls, or (fallback) eth_sendTransaction of appelAdmettre(c.adr)
 *   to BLOCKSKINS without value; nothing is sent if the connected account is not owner() READ on chain, nor off Base; owner() and
 *   currencyAllowed are read again before proposing (the batch must be the one SHOWN) and after every receipt; a decline stops; no key,
 *   no input field; noindex; served by the server; the app does not link to it. App side: the market currencies are ETH/USDC + those READ
 *   admitted (lireDevisesSkin), never the candidate list on screen.
 * The page's behaviour (batch content, guards, fallback) is RUN in test-skins-devises-lots-20261119.mjs.
 * NE PROUVE PAS : la signature reelle de Phil. */
import fs from 'node:fs';
import { strict as assert } from 'node:assert';
const lire = (f) => fs.readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
const page = lire('admettre-devises-skins.html');
const script = (page.match(/<script type="module">([\s\S]*?)<\/script>/) || ['', ''])[1];
vu(script.length > 1000, 'script de la page introuvable');
const envois = script.match(/eth_sendTransaction[^\n]*/g) || [];
vu(envois.length === 1 && /params: \[\{ from: compte, to: tx\.to, data: tx\.data \}\]/.test(envois[0]) && /const tx = appelAdmettre\(c\.adr\);/.test(script) && !/value/.test(envois[0]),
  'the fallback: ONE eth_sendTransaction, appelAdmettre(c.adr), without value');
const lots = script.match(/envoyerLotAtomique\([^\n]*/g) || [];
vu(lots.length === 1 && /calls: lot\.calls, sansRepliV1: true \}\)/.test(lots[0]) && !/method: 'wallet_sendCalls'/.test(script),
  'the batch: ONE envoyerLotAtomique of lotAdmettre(...).calls, no v1 fallback, no hand-made wallet_sendCalls');
vu(/import \{ BLOCKSKINS, SKIN_ACTIONS_CANDIDATES, appelAdmettre, lireAdmissionsSkin, lotAdmettre \} from '\.\/blockskins\.js';/.test(script)
  && /import \{ envoyerLotAtomique \} from '\.\/envoi\.js';/.test(script) && !/0x[0-9a-f]{40}/i.test(script), 'les actions viennent de blockskins.js (paires.js) : aucune adresse ecrite dans la page');
vu(/if \(envoi \|\| !compte \|\| !proprietaire \|\| compte\.toLowerCase\(\) !== proprietaire \|\| !chaineOk\) return;/.test(script) && /proprietaire = '0x' \+ String\(await lire\(BLOCKSKINS, selecteur\('owner\(\)'\)\)\)/.test(script)
  && /await lireProprietaire\(\); await lireAdmises\(\);\s*if \(!proprietaire \|\| compte\.toLowerCase\(\) !== proprietaire\)/.test(script),
  'rien ne part si le compte n est pas owner() LU sur la chaine (relu a l appui), ni hors Base');
vu(/const lotActuel = \(\) => lotAdmettre\(SKIN_ACTIONS_CANDIDATES,/.test(script) && /if \(cleLot\(lot\) !== montre\)/.test(script)
  && /await lireAdmise\(c\); peindre\(\);\s*if \(admises\.get\(c\.adr\) !== true\)/.test(script) && /await lireAdmises\(lot\.stocks\);\s*const pas = lot\.stocks\.filter/.test(script),
  'currencyAllowed relu avant (le lot = les NON admises lues, celui MONTRE) et apres chaque recu (lot et repli)');
vu(/e && e\.code === 4001 \? 'You declined ' \+ c\.sym \+ ' in your wallet — nothing more was sent\.'/.test(script) && /return false; \}/.test(script), 'un refus dans le wallet arrete tout');
vu(/\$\('#bAdmettre'\)\.textContent = !lus \? 'Allow the stocks' : n \?/.test(script), 'rien de lu : jamais « Nothing left to allow » (vu en prod avant connexion, 2026-10-11)');
vu(/'The batch allows exactly these ' \+ n \+ ' stock'/.test(script) && /<p id="dLot" class="note"><\/p>/.test(page), 'the exact stocks of the batch are shown before signing');
vu(!/The 9 stocks/.test(page) && /'The ' \+ SKIN_ACTIONS_CANDIDATES\.length \+ ' stocks'/.test(script), 'the count on screen comes from the list, never a typed number');
vu(!/private|mnemonic|seed|signTypedData|personal_sign|eth_sign\b/i.test(script) && !/<input/i.test(page) && /<meta name="robots" content="noindex">/.test(page), 'aucune cle, aucun champ, noindex');
const srv = lire('serveur-web.js'), app = lire('app.html');
vu(/'admettre-devises-skins\.html',/.test(srv) && /'envoi\.js'/.test(srv) && !/admettre-devises-skins/.test(app), 'servie par le serveur (envoi.js aussi) ; l app n y renvoie pas');
vu(/const bcDevisesSkin = \(\) => bc\.devisesSkin \|\| DEVISES_SKIN;/.test(app) && /const d = await lireDevisesSkin\(\{ rpc, connues: bc\.devisesSkin \}\); bc\.devisesSkin = d\.devises;/.test(app) && !/SKIN_ACTIONS_CANDIDATES/.test(app)
  && /import \{ SKIN_ACTIONS_PREMIERES as DUEL_ACTIONS_CANDIDATES \} from '\.\/blockskins\.js';/.test(app),
  /* 2026-10-18 : les Duels SONDENT leur liste contre le contrat (admisDuel === true) et ne montrent que les jetons ADMIS ; 2026-11-19 : leur
     liste reste les 9 premieres (SKIN_ACTIONS_PREMIERES), le marche des skins lit les 61 */
  'l app : devises du marche = ETH/USDC + celles LUES admises, jamais la liste des candidates en dur');
console.log('ok admettre-devises-skins - ' + n + ' assertions ; NE PROUVE PAS la signature reelle');
