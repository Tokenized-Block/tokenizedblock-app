/* test-holders-vault-game-20261119.mjs — THE GAME TAB SAYS "HOLDERS VAULT", NOT "TODAY'S TICKET" (Phil 2026-11-19: "Skin · 1 USDC = today's
 *   ticket — replace the ticket principle with 'eligible for the holders vault'").
 * ASSERTS:
 *  (1) the skin button reads "Skin · <price span>" and nothing about a ticket; the ONE line under its row says what counts this week (hearts and
 *      TAM art, with the TBLOCK lock a heart asks for) and that the skin counts from the V3 vault, PLANNED for the week of 2 December;
 *  (2) its premise is the pack's own: the 1 USDC Skins are NOT the vault's Skins (EP.SKINS_JOUE false), the vault is V2 0x6c80…afc0, and
 *      holders-vue.js still says "Play this week: a heart or a TAM art mint";
 *  (3) the ticket face, its $10 progress and "your ticket today / entries this week" are gone from the card; the card paints the wallet's play
 *      this week from V.playOf(currentEpoch, wallet) and the lock (activeLockedOf vs the hearts' minHold), through HV.jeuVaultLignes;
 *  (4) jeuVaultLignes, executed: an unread figure says "not read" (never 0), no play says "none yet", a play says its TBLOCK, a lock below
 *      the hearts' minHold says so, no wallet asks to connect;
 *  (5) funding the retired ticket pot is hidden (fondOk false) while every claim path stays wired (USDC share, UNIT share, close, pass draw);
 *  (6) the task rule on screen says the server's rule (block held + $10 of verified play, a skin minted or held, or a Week pass).
 * Sources can be swapped for a mutant: TEST_APP=<app.html>, TEST_HV=<holders-vue.js>.
 * ⛔ DOES NOT PROVE: a real read of the vault on Base, nor how the card looks in a browser. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { ADRESSES_PACK_ECONOMIE_V2 } from './economie-v2-pack-deploye.js';
const ICI = path.dirname(fileURLToPath(import.meta.url));
let n = 0, ko = 0;
const ok = (c, m) => { n += 1; if (c) console.log('ok  ' + m); else { ko += 1; console.log('KO  ' + m); } };
const lire = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const FAPP = process.env.TEST_APP || path.join(ICI, 'app.html'), FHV = process.env.TEST_HV || path.join(ICI, 'holders-vue.js');
const app = lire(FAPP), hvSrc = lire(FHV);
/* the Game tab (its HTML, comments removed) and the JS that paints it: the copy a visitor reads there */
const iG = app.indexOf('<section class="volet" id="v-missions"');
const carte = app.slice(iG, app.indexOf('</section>', iG)).replace(/<!--[\s\S]*?-->/g, '');
const sansCom = (x) => x.replace(/\/\*[\s\S]*?\*\//g, '');
const peintres = sansCom(app.slice(app.indexOf('async function peindreTirage() {'), app.indexOf('/* ══ LE DERNIER BLOCK NE, EN DIRECT')));
const HV = await import(pathToFileURL(FHV).href + '?t=' + Date.now());
const EP = await import(pathToFileURL(path.join(ICI, 'economie-pack.js')).href);

/* (1) the skin button and its line */
ok(/<button type="button" class="bouton sec" id="jourSkin">Skin · <span class="skinPrix"><\/span><\/button>/.test(app), 'skin button = "Skin · <price>" only');
ok(iG > 0 && carte.length > 5000 && !/today's ticket/.test(carte), 'no "today\'s ticket" left in the Game tab');
/* 2026-11-19 (Phil: "write it once, as if already live"): the line is filled from ONE source, v3-live.js PHRASE_JEUX, which flips with
 *   the V3 switch (V3_LIVE). Before the switch it says the live truth (hearts + TAM art); after, every game. Never a date. */
const ligneM = (app.match(/<p class="note" id="jourSkinVault"[^>]*>([\s\S]*?)<\/p>/) || []);
ok(ligneM.length === 2 && ligneM[1] === '' && /const jeuEl = document\.getElementById\('jeuEligible'\); if \(jeuEl\) jeuEl\.textContent = PHRASE_JEUX;/.test(app),
  'the skin line is empty in the HTML and filled from PHRASE_JEUX (one source)');
const V3L = await import(pathToFileURL(path.join(ICI, 'v3-live.js')).href);
const ligne = V3L.PHRASE_JEUX;
/* 2026-11-22: skins are paid in TBLOCK on a contract the holders vault does not list (skins-tblock.js). While that switch is null the
 *   sentence is the vault's own (PHRASE_JEUX_VAULT, "a skin" in the list); once set, "a skin" leaves the list and the sentence says why. */
const STBm = await import(pathToFileURL(path.join(ICI, 'skins-tblock.js')).href);
ok(V3L.V3_LIVE ? /Game of Life Block/.test(ligne) && /\ba skin\b/.test(V3L.PHRASE_JEUX_VAULT)
  && (STBm.skinsTblockActif() ? !/\ba skin\b/.test(ligne) && ligne === STBm.phraseJeuxAvecSkins(V3L.PHRASE_JEUX_VAULT, true) && ligne.endsWith(' A skin counts for the holders vault this week.') /* 2026-11-23: skins on BlockSkinsTB2 count for the vault V4 */ : ligne === V3L.PHRASE_JEUX_VAULT)
  : /a heart or a TAM art counts/.test(ligne), 'the sentence matches the switches (before: hearts + TAM art; after: every game, Game of Life Block included; a skin only while skins are not paid in TBLOCK)');
ok(!/December|\b20\d\d\b/.test(ligne), 'no date in the sentence (Phil 2026-11-19)');
ok(!/deployed|today's ticket|entr(y|ies)|\bV\d/i.test(ligne.replace('Game of Life Block entry', '')), 'no version tag, no tickets, no "deployed"');
const iSkin = app.indexOf('id="jourSkin"'), iLigne = app.indexOf('id="jourSkinVault"'), iCarteFin = app.indexOf('<div class="carte" id="brainJeuCarte">');
ok(iSkin > 0 && iLigne > iSkin && iLigne < iCarteFin, 'the line sits right after the skin button row, in the same card');

/* (2) the premise */
/* 2026-11-19 (V3 live): the Skins the app mints on are V3's K, which the vault V3 lists: a skin IS play now (SKINS_JOUE true) */
ok(EP.V3_LIVE === true ? EP.SKINS_JOUE === true && EP.SKINS_MINT !== EP.SKINS : EP.SKINS_JOUE === false && EP.SKINS_MINT !== EP.SKINS,
  'the Skins the app mints on: V3 live -> a skin counts (SKINS_JOUE true); before -> the 1 USDC Skins are not the vault\'s Skins');
ok(EP.VAULT === ADRESSES_PACK_ECONOMIE_V2.V, 'the vault read is V2 0x6c80…afc0 (its deploy record, not retyped)');
ok(/const e2 = \{ titre: 'Play this week', detail: JEU_UN \};/.test(hvSrc), 'holders-vue.js says "Play this week" from v3-live.js JEU_UN (2026-11-19: one source)');

/* (3) the card */
for (const id of ['ticketFace', 'jourCompte', 'tirMoi', 'tirSaison', 'tirRemplir']) ok(!app.includes('id="' + id + '"'), 'the old #' + id + ' is gone from the card');
ok(!/Your ticket today|your entries this week|Your ticket — /.test(carte + peintres),'no "Your ticket today / your entries this week / Your ticket —" copy');
ok(/<b>Holders vault<\/b><i id="jbTicket">—<\/i><span id="jbTicketTxt">play this week<\/span>/.test(app), 'the game tile reads "Holders vault · play this week"');
const pv = app.slice(app.indexOf('async function peindreJeuVault() {'), app.indexOf('async function adresseTicket('));
ok(pv.length > 400, 'peindreJeuVault is cut out (' + pv.length + ' chars)');
/* 2026-11-19 (V3 live): the play of the week = hearts (V2.playOf) + games (V3.playOf), both read */
ok(/lit\(EP\.VIEW\.currentEpoch\(\)\)/.test(pv) && /lit\(EP\.VIEW_V2\.playOf\(ep, moi\)\)/.test(pv) && /lit\(EP\.VIEW_JEUX\.playOf\(ep, moi\)\)/.test(pv) && /lit\(LK\.VIEW\.activeLockedOf\(moi\)\)/.test(pv) && /lit\(EP\.VIEW\.minHold\(\)\)/.test(pv) && /lit\(EP\.VIEW\.epochEnd\(ep\)\)/.test(pv),
  'it reads currentEpoch, epochEnd, playOf(ep, wallet) on both vaults, activeLockedOf(wallet) and minHold — the Holders card\'s reads');
ok(/HV\.jeuVaultLignes\(\{ wallet: moi, semaineNo: ep, fin, mien, locked, need, fmt: EP\.fmt \}\)/.test(pv), 'its texts come from HV.jeuVaultLignes');
ok(/catch \(_\) \{ return null; \}/.test(pv), 'an unread call is null, never 0');
ok(/if \(jeton !== jvJeton\) return;/.test(pv) && /!== moi\) return;/.test(pv), 'a newer paint or another wallet: nothing painted for the old one');
const pt = app.slice(app.indexOf('async function peindreTirage() {'), app.indexOf('/* ══ THE HOLDERS VAULT, THIS WEEK'));
ok(/^async function peindreTirage\(\) \{\n[\s\S]*?void peindreJeuVault\(\);\n  let t = null;/.test(pt), 'peindreTirage paints the vault first, whatever /api/tirage answers');

/* (4) jeuVaultLignes, executed */
const fmt = EP.fmt, E = 10n ** 18n;
const sans = HV.jeuVaultLignes({ wallet: null, semaineNo: 3n, fin: 1764633600n, fmt });
ok(/Connect a wallet/.test(sans.jeu) && sans.tuile === '—' && sans.pct === 0, 'no wallet: asks to connect, no figure');
ok(/week 3 closes 2025-12-02 00:00 UTC/.test(sans.semaine), 'the week line says the week read and its close');
const nonLu = HV.jeuVaultLignes({ wallet: '0x' + '1'.repeat(40), semaineNo: null, fin: null, mien: null, locked: null, need: null, fmt });
ok(/not read/.test(nonLu.jeu) && /not read/.test(nonLu.verrou) && /could not be read/.test(nonLu.semaine) && !/\b0 TBLOCK/.test(nonLu.jeu + nonLu.verrou), 'unread: "not read", never "0 TBLOCK"');
const zero = HV.jeuVaultLignes({ wallet: '0x' + '1'.repeat(40), semaineNo: 3n, fin: 1764633600n, mien: 0n, locked: 0n, need: 2000000n * E, fmt });
ok(zero.jeu.includes('none yet — ' + V3L.JEU_UN + ' counts') && zero.tuile === '0', 'no play: "none yet", tile 0 (what counts: v3-live.js JEU_UN)');
ok(/0 TBLOCK of the 2,000,000 a heart asks for: below it a heart is refused and a TAM art mint is not counted/.test(zero.verrou) && zero.pct === 0, 'lock below the hearts\' minHold: said, bar 0');
const joue = HV.jeuVaultLignes({ wallet: '0x' + '1'.repeat(40), semaineNo: 3n, fin: 1764633600n, mien: 1234n * E, locked: 3000000n * E, need: 2000000n * E, fmt });
ok(joue.jeu === 'Your play this week for the holders vault: 1,234 TBLOCK.' && joue.tuile === '✓', 'a play: its TBLOCK, tile ✓');
ok(/3,000,000 TBLOCK, at least the 2,000,000 a heart asks for: your play counts/.test(joue.verrou) && joue.pct === 100, 'lock enough: said, bar 100');

/* (5) funding hidden, claims kept */
const pj = app.slice(app.indexOf('function peindrePotJour(t, c) {'), app.indexOf('async function fondPot() {'));
ok(/\n  const fondOk = false;\n/.test(pj) && /b\.hidden = !fondOk; if \(lab\) lab\.hidden = !fondOk;/.test(pj), 'funding the retired ticket pot: never shown');
ok(!/can be funded/.test(pj), 'the pot line no longer invites funding');
ok(/void peindreReclamerPot\(tp, c\);/.test(pj) && /peindrePotUnit\(t, c\);/.test(pj) && /peindreFermerPot\(tp, c\);/.test(pj), 'claim USDC share, UNIT share and close stay painted');
for (const id of ['jourReclamerPot', 'jourReclamerPotUnit', 'jourFermerPot', 'jourTirerJour']) ok(new RegExp('<button[^>]*id="' + id + '"').test(app), 'claim path #' + id + ' still in the card');

/* (6) the task rule */
ok(/To take a task: hold the block, and today \$10 of verified play \(UNIT or stock trades in the app, paid rolls\), a skin minted or held, or a Week pass — the server checks it\./.test(app), 'the task rule on screen = the server\'s');
ok(!/To take a task: today's ticket/.test(app), 'no "To take a task: today\'s ticket"');

/* (7) follow-up (Phil: "there is still the mention of ticket, change it"): the header tiles, the Week pass, the panel, the sweep */
ok(/<b>Week pass<\/b><i id="jbPass">—<\/i><span id="jbPassTxt">rolls for 24 h<\/span>/.test(app), 'Week pass tile: "rolls for 24 h", no "a ticket every day"');
ok(/jb\('jbPassTxt', HV\.textePassSemaine\(\{ rolls: rollsCfg\.passRolls, fenetreS: PASS_FENETRE_S \}\)\.tuile\);/.test(app) && !/7 days of tickets/.test(app), 'served Week pass tile: rolls and window from the sheet, no "7 days of tickets"');
ok(/import \{ BLOCKROLLS_DEPLOIEMENT as BR_FICHE \} from '\.\/blockrolls-deploiement\.js';/.test(app) && /Number\(BR_FICHE\.constructeur\.passWindow\)/.test(app), 'the pass window is read from blockrolls-deploiement.js');
const BR = (await import(pathToFileURL(path.join(ICI, 'blockrolls-deploiement.js')).href)).BLOCKROLLS_DEPLOIEMENT;
const tp = HV.textePassSemaine({ prix: '10.00', rolls: BR.constructeur.passRolls, fenetreS: BR.constructeur.passWindow });
ok(tp.tuile === BR.constructeur.passRolls + ' rolls for ' + BR.constructeur.passWindow / 3600 + ' h', 'pass tile from the sheet: "' + tp.tuile + '"');
/* 2026-11-19 (later): tasks and the older pot are removed — the pass text says the contract's part, then when it counts for the vault */
/* 2026-11-19 (Phil: no date): the vault part comes from PASS_VAULT, which flips with the V3 switch (v3-live.js) */
ok(/^Week pass 10\.00 USDC, on the BlockRolls contract: 30 rolls for 24 h and an entry in that day's pass draw\. /.test(tp.long) && tp.long.endsWith(HV.PASS_VAULT)
  && tp.serveur === '' && !/tasks|TicketPot|older pot|December/.test(tp.long),
  'pass text: on-chain part, then what the holders vault counts (no date) — no tasks, no older pot');
ok(!/ticket/i.test(tp.long.replace(/TicketPot/g, '')) && HV.textePassSemaine({}).tuile === 'rolls for the pass window', 'pass text: no "ticket"; an unread window is not invented');
ok(/\+ HV\.PASS_VAULT \+ ' '/.test(app) && !/tp7\.serveur/.test(app), 'the pass confirmation says when it counts for the holders vault (HV.PASS_VAULT), no server part');
const nul = HV.jeuVaultLignes({ wallet: null, fmt });
ok(nul.jeu.includes('To count: lock the TBLOCK a heart asks for, then play in the app: ' + V3L.JEU_UN + '.') && nul.tuileTxt === 'lock, then play', 'no wallet: the tile and line say how to become eligible');
const cp = lire(path.join(ICI, 'commandes-panel.js'));
ok(/'game {35}the Game: your play this week for the holders vault and your last rolls'/.test(cp), 'help line `game` (commandes-panel.js): holders vault + last rolls, no tasks, no ticket');
ok(/'wallet \[address\] {23}what a wallet holds: ETH, USDC, stocks, blocks, rolls waiting/.test(cp) && !/today’s tasks/.test(cp), 'help line `wallet` (commandes-panel.js): no tasks, no ticket');
/* the sweep: every quoted / tag string that says "ticket", comments removed — only the TicketPot contract name and selectors may stay */
const vis = (src) => { const t = src.replace(/<!--[\s\S]*?-->/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' '); return (t.match(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|>[^<>\n]*</g) || [])
  /* one exception, the TRADE form's "ticket" inside bcProposerSwap, pinned byte for byte by test-wallet-swap-20261025 (rule D) */
  .filter((x) => x !== "' — nothing was sent. Press Review again on the ticket.'")
  .filter((x) => /ticket/i.test(x.replace(/TicketPot/g, '')) &&!/^['"][#.]?[\w-]*['"]$/.test(x) && !/\/api\/|getElementById|querySelector|class=|\bid=|ticketpot-|\.html|\[data-cote\]/.test(x)); };
const restes = [...vis(app), ...vis(cp), ...vis(lire(path.join(ICI, 'panneau-commandes.js'))), ...vis(lire(path.join(ICI, 'brain-os.js'))), ...vis(lire(path.join(ICI, 'brain-jeu.js')))];
ok(restes.length === 0, 'no "ticket" a player reads in app.html, the panel help, the panel answers, the wallet reading, the brain proposals' + (restes.length ? ': ' + restes.slice(0, 4).join(' | ') : ''));

console.log('\n' + (n - ko) + '/' + n + ' ok');
process.exit(ko ? 1 : 0);
