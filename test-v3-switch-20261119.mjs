/* test-v3-switch-20261119.mjs — the app switched to the holders vault V3 pack (owner signed 2026-11-19; record read back on two nodes).
 * AFFIRME:
 *   A. the deployed record is the noter's (byte for byte when its worktree is here), its seven addresses are the frozen pack's PREDICTED
 *      ones (pack-v3.js adressesPack), its sha256Pack / nonceN are the pack's, and the contest the keeper names is the pack's existants.contest;
 *   B. V3_LIVE = true: TAM art and Skins mint on V3's T and K through the same router (payBatch refuses any other game), a skin counts as
 *      play, the earlier TAM art stays read (gallery / server autres), the earlier skins stay readable, the Life page pays V3's E / Rv while
 *      the server still reads the earlier entry contracts, the weekly lock rewards are Wk (the earlier ones claimable), a heart never
 *      appends markPlayed to Wk (its vault does not record hearts), the guarantee shown is G (the earlier one listed), claims and closes
 *      name V2 or V3 and nothing else; rolls and spins stay OFF (no sentence says they count, the slots record is null);
 *   C. choisir(live = false) gives back every earlier record (the switch is one line);
 *   D. claim-vue: a week number present in BOTH vaults is planned on the vault of the row, and the receipt is judged on THAT vault only;
 *   E. the close keeper, on a fake chain at 2026-11-25 02:00 UTC: V2 close(1), V3 close(1), G photo(2), the earlier G photo(2), feedContest,
 *      in that order, one per round, each only when due; a stale hearts price is refreshed first; the contest triggers are due in order.
 * NE PROUVE PAS: the chain (banc-v3-switch-fork-20261119.mjs does, on a Base fork); the browser rendering. */
import { readFileSync, existsSync } from 'node:fs';
import * as EP from './economie-pack.js';
import * as E3 from './economie-v3.js';
import * as V3L from './v3-live.js';
import * as AC from './blockskins-actif.js';
import * as LW from './lock-weekly-app.js';
import * as CV from './claim-vue.js';
import * as K from './close-keeper.js';
import * as HV from './holders-vue.js';
import { PACK_V3 } from './economie-v3-pack-deploiement.js';
import { PACK_V3_DEPLOYE, ADRESSES_PACK_V3 } from './economie-v3-pack-deploye.js';
import { adressesPack } from './pack-v3.js';
import { HEARTS_CONTEST_DEPLOIEMENT } from './hearts-contest-deploiement.js';
import { ADRESSES_PACK_ECONOMIE_V2 as A2 } from './economie-v2-pack-deploye.js';
import { LIFE_ENTRY_DEPLOIEMENT } from './life-entry-deploiement.js';
import { LIFE_REVIVE_DEPLOIEMENT } from './life-revive-deploiement.js';
import { GUARANTEE_DEPLOIEMENT } from './guarantee-deploiement.js';
import { LOCK_WEEKLY_DEPLOIEMENT } from './lock-weekly-deploiement.js';
import { SLOTS_V3_DEPLOIEMENT } from './slots-v3-deploiement.js';
import { ROLLS_V3_DEPLOIEMENT } from './rolls-v3-deploiement.js';
import { adresseDe } from './signeur-secp256k1.js';
import { selecteur } from './keccak.js';

let ok = 0, ko = 0;
const t = (m, c, vu = '') => { if (c) ok++; else { ko++; console.log('KO', m, vu); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');

/* ── A. the records ── */
const NOTER = 'D:/tmp/wt-v3-pack-1119/economie-v3-pack-deploye.js';
if (existsSync(NOTER)) t('A the deployed record is the noter\'s, byte for byte', readFileSync(NOTER, 'utf8') === lire('economie-v3-pack-deploye.js'));
const pred = adressesPack(PACK_V3);
t('A the seven addresses are the pack\'s predicted ones', ['T', 'K', 'E', 'Rv', 'V', 'Wk', 'G'].every((l) => ADRESSES_PACK_V3[l] === pred[l].toLowerCase()), JSON.stringify(ADRESSES_PACK_V3));
t('A sha256Pack and nonceN are the frozen pack\'s', PACK_V3_DEPLOYE.sha256Pack === PACK_V3.sha256Pack && String(PACK_V3_DEPLOYE.nonceN) === String(PACK_V3.nonceN));
t('A the contest is the pack\'s existants.contest', HEARTS_CONTEST_DEPLOIEMENT.adresse.toLowerCase() === PACK_V3.existants.contest.toLowerCase() && HEARTS_CONTEST_DEPLOIEMENT.vault.toLowerCase() === ADRESSES_PACK_V3.V);
t('A the router, TBLOCK and V2 the pack names are the app\'s', PACK_V3.existants.router === EP.ROUTER && PACK_V3.existants.prevVault === EP.VAULT && PACK_V3.existants.tblock === EP.TBLOCK.toLowerCase());
t('A economie-v3.js imports neither the 316 KB pack nor the contest record (every page imports it)', !/economie-v3-pack-deploiement|hearts-contest-deploiement/.test(lire('economie-v3.js').replace(/\/\*[\s\S]*?\*\//g, '')));

/* ── B. the switch ── */
t('B V3_LIVE is true', V3L.V3_LIVE === true && EP.V3_LIVE === true);
t('B TAM art mints on V3\'s T; the earlier T stays read', EP.TAM === ADRESSES_PACK_V3.T && EP.TAM_V2 === A2.T && EP.TAM_DEPLOIEMENT.adresse === ADRESSES_PACK_V3.T && EP.TAM_DEPLOIEMENT.bloc === E3.BLOC_V3.T && EP.TAM_V2_DEPLOIEMENT.adresse === A2.T);
t('B Skins mint on V3\'s K and a skin counts as play', EP.SKINS_MINT === ADRESSES_PACK_V3.K && EP.SKINS_JOUE === true && EP.SKINS === A2.S);
const pb = (g) => { try { return EP.payBatch({ game: g, usdcIn: 5000000n, minOut: 1n, deadline: 9n, data: '' }); } catch (_) { return null; } };
t('B payBatch pays T and K of V3 through the router, and refuses V3\'s vault or Life entry', pb(EP.TAM)[1].to === EP.ROUTER && pb(EP.SKINS_MINT)[1].to === EP.ROUTER && pb(ADRESSES_PACK_V3.V) === null && pb(ADRESSES_PACK_V3.E) === null
  && pb(EP.TAM)[1].data.slice(10, 74).endsWith(ADRESSES_PACK_V3.T.slice(2)));
/* 2026-11-22: the TBLOCK skins (skins-tblock.js) are read too, LAST, after K: 6 contracts once that switch is set (this assertion counted
 *   5 and was red since the switch); K stays the active contract of the USDC path, the XP sources are unchanged */
const STB = await import('./skins-tblock.js');
/* 2026-11-23 (switch V4): the retired BlockSkinsTB [5], then BlockSkinsTB2 on sale [6] */
const NB_LUS = STB.skinsTblockActif() ? 7 : 5;
t('B the app\'s active skins are K, at 1 USDC, every earlier contract still read, the TBLOCK skins read last, an XP source skinsV3 from K\'s block', AC.BLOCKSKINS === ADRESSES_PACK_V3.K && AC.SKIN_MINT_TEXTE === '1 USDC'
  && AC.BLOCKSKINS_LUS.length === NB_LUS && AC.BLOCKSKINS_LUS[4] === ADRESSES_PACK_V3.K && (!STB.skinsTblockActif() || (AC.BLOCKSKINS_LUS[5] === STB.SKINS_TBLOCK_RETIRE && AC.BLOCKSKINS_LUS[6] === STB.SKINS_TBLOCK_ADDRESS && STB.SKINS_TBLOCK_ADDRESS !== ADRESSES_PACK_V3.K))
  && AC.sourcesSkins().length === 4 && AC.sourcesSkins().some((s) => s.cle === 'skinsV3' && s.contrat === ADRESSES_PACK_V3.K && s.bloc === E3.BLOC_V3.K));
const SRC_SKINS_V3 = 'D:/tmp/wt-v3-pack-1119/contracts/src/BlockSkinsV3.sol';
if (existsSync(SRC_SKINS_V3)) t('B the V3 skin price is BlockSkinsV3.MINT_PRICE (source)', /uint256 public constant MINT_PRICE = 1_000_000;/.test(readFileSync(SRC_SKINS_V3, 'utf8')) && AC.SKIN_MINT_USDC === 1000000n);
t('B the vaults a claim/close may name are V2 and V3 only', EP.VAULTS.length === 2 && EP.VAULTS.includes(ADRESSES_PACK_V3.V) && EP.claimCall(3n, ADRESSES_PACK_V3.V).to === ADRESSES_PACK_V3.V
  && EP.closeEpochCall(3n).to === EP.VAULT && (() => { try { EP.claimCall(1n, ADRESSES_PACK_V3.G); return false; } catch (_) { return true; } })());
t('B the Wallet card shows the games\' vault, the hearts\' vault kept', EP.VAULT_JEUX === ADRESSES_PACK_V3.V && EP.VIEW_JEUX.vault === ADRESSES_PACK_V3.V && EP.VIEW_V2.vault === EP.VAULT && EP.vuesVault(ADRESSES_PACK_V3.G) === null);
const life = lire('life-block/index.html');
t('B the Life page pays V3\'s entry and revive', /const LE = choisir\(LIFE_ENTRY_V3, LIFE_ENTRY_DEPLOIEMENT\.adresse\), LR = choisir\(LIFE_REVIVE_V3, LIFE_REVIVE_DEPLOIEMENT\.adresse\)/.test(life)
  && /import \{ choisir, LIFE_ENTRY_V3, LIFE_REVIVE_V3 \} from '\.\.\/economie-v3\.js';/.test(life) && E3.LIFE_ENTRY_V3 === ADRESSES_PACK_V3.E && E3.LIFE_REVIVE_V3 === ADRESSES_PACK_V3.Rv);
const srv = lire('serveur-web.js');
t('B the server reads V3\'s entries first AND the earlier ones', srv.includes("lifeEntry: [EP_V3.choisir(EP_V3.LIFE_ENTRY_V3, null), LIFE_ENTRY_DEPLOIEMENT.adresse].filter(Boolean)")
  && srv.includes("lifeRevive: [EP_V3.choisir(EP_V3.LIFE_REVIVE_V3, null), LIFE_REVIVE_DEPLOIEMENT.adresse].filter(Boolean)") && LIFE_ENTRY_DEPLOIEMENT.adresse !== E3.LIFE_ENTRY_V3);
t('B the server serves the record and the module the app imports', srv.includes("'economie-v3-pack-deploye.js', 'economie-v3.js',"));
t('B the server reads the earlier TAM art too', srv.includes('autres: [...(EP_PACK.TAM_V2_DEPLOIEMENT.adresse !== EP_PACK.TAM_DEPLOIEMENT.adresse ? [EP_PACK.TAM_V2_DEPLOIEMENT] : []), TAMART_DEPLOIEMENT]'));
t('B the weekly lock rewards are Wk; the earlier ones kept for claims', LW.WEEKLY === ADRESSES_PACK_V3.Wk && LW.WEEKLY_V2 === LOCK_WEEKLY_DEPLOIEMENT.adresse && LW.WEEKLY_BLOC === E3.BLOC_V3.Wk
  && LW.vuesWeekly(LW.WEEKLY_V2).claimCall([1n]).to === LW.WEEKLY_V2 && LW.vuesWeekly(ADRESSES_PACK_V3.V) === null);
const sem = { holder: '0x' + '12'.repeat(20), courant: 2n, finSemaineS: 10n ** 10n, maintenantS: 1n, poids: 5n, marque: false };
t('B a heart never appends markPlayed to Wk (its vault records no hearts); a TAM mint may', LW.marquageApresCoeur(sem) === null && LW.marquageApresJeu(sem).to === ADRESSES_PACK_V3.Wk && LW.COEUR_COMPTE_HEBDO === false);
t('B app.html: the heart batch uses marquageApresCoeur', /compter = LW\.marquageApresCoeur\(\{ holder: moi/.test(lire('app.html')) && !/compter = LW\.marquageApresJeu\(/.test(lire('app.html')));
t('B claim page: V2 + V3, Wk + the earlier weekly, G + the earlier guarantee', CV.V === EP.VAULT && CV.V3 === ADRESSES_PACK_V3.V && CV.R2 === ADRESSES_PACK_V3.Wk && CV.R2_V2 === LOCK_WEEKLY_DEPLOIEMENT.adresse
  && CV.G === ADRESSES_PACK_V3.G && CV.G_V2 === GUARANTEE_DEPLOIEMENT.adresse);
/* 2026-11-20 (rewritten): the rolls V3 and the slots V3 are deployed, armed and recorded: the switch is ON and the sentences name them */
t('B rolls and spins are ON: the records exist and the sentence lists the six games', V3L.ROLLS_SPINS_V3_LIVE === true && SLOTS_V3_DEPLOIEMENT !== null && ROLLS_V3_DEPLOIEMENT !== null
  && V3L.PHRASE_JEUX_VAULT === 'Every game counts as play for the holders vault this week: a heart, a TAM art, a skin, a Game of Life Block entry, a roll or a spin.'
  /* 2026-11-22: skins are paid in TBLOCK on a contract the vault does not list: once skins-tblock.js names it, "a skin" leaves the
   *   sentence every screen shows and the short list (five games + the reason); with that switch null, both are the vault's own */
  && V3L.PHRASE_JEUX === (STB.skinsTblockActif() ? 'Every game counts as play for the holders vault this week: a heart, a TAM art, a Game of Life Block entry, a roll or a spin. A skin counts for the holders vault this week.' : V3L.PHRASE_JEUX_VAULT)
  && V3L.JEUX_COURT === (STB.skinsTblockActif() ? 'hearts, TAM art, Game of Life Block, rolls and spins' : 'hearts, TAM art, skins, Game of Life Block, rolls and spins'));
t('B the classic week pass is never said to count (it is not a vault game; the router pass is never offered)', HV.PASS_VAULT === 'Today it is not play for the holders vault.'
  && /'Today it is not play for the holders vault\.'\)\]\), \/\* the classic BlockRolls pass/.test(lire('frais-risques.js')));

/* TAM art numbering across two TAM art contracts (tam-onglet.js nomPublicTam with rang = { decalage, max }) */
const TO = await import('./tam-onglet.js');
t('B TAM numbers: V3 token k = #(N + earlier works + k); an earlier token above its count has none; a count not read = no number', TO.nomPublicTam(1, false, 10, { decalage: 3, max: null }).nom === 'TAM #14'
  && TO.nomPublicTam(3, false, 10, { decalage: 0, max: 3 }).nom === 'TAM #13' && TO.nomPublicTam(4, false, 10, { decalage: 0, max: 3 }).numero === null
  && TO.nomPublicTam(1, false, 10, { decalage: null, max: null }).numero === null && TO.nomPublicTam(2, false, 10).nom === 'TAM #12');
const ong = lire('tam-onglet.js');
t('B the gallery reads V3, the earlier TAM art and the first collection; N stays read at the earlier TAM art\'s block', /contrat: adresseTam\(EP\.TAM_V2_DEPLOIEMENT\), premiere: false, rang: rg \? rg\.avant : null/.test(ong)
  && /bloc = EP\.TAM_V2_DEPLOIEMENT && EP\.TAM_V2_DEPLOIEMENT\.bloc;/.test(ong) && /appelLecture\(avant, SIG_TAM\.totalSupply\), '0x' \+ bloc\.toString\(16\)\]/.test(ong));

/* ── F. what counts as play: ONE source (owner 2026-11-19). No served module or page writes the play list itself: only v3-live.js ── */
const SERVIS = new Set([...(srv.match(/const SERVIS\s*=\s*\[([\s\S]*?)\];/) || ['', ''])[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
const LITTERAL = /a heart or a TAM art/;
const fautifs = (lireF) => [...SERVIS].filter((f) => /\.(js|html|mjs|txt)$/.test(f) && f !== 'v3-live.js').filter((f) => { let s = ''; try { s = lireF(f); } catch (_) { return false; } return LITTERAL.test(s); });
t('F the served list was read (' + SERVIS.size + ' files) and includes the pages that say what counts', SERVIS.size > 100 && ['app.html', 'claim.html', 'holders-vue.js', 'claim-vue.js', 'lock-weekly-app.js', 'v3-live.js'].every((f) => SERVIS.has(f)));
const f0 = fautifs(lire);
t('F no served file but v3-live.js writes "a heart or a TAM art"', f0.length === 0, f0.join(', '));
t('F witness: the same literal put back in a served module is caught', fautifs((f) => (f === 'holders-vue.js' ? lire(f) + "\nconst x = 'a heart or a TAM art mint';" : lire(f))).join() === 'holders-vue.js');
t('F the sentences follow v3-live.js: JEU_UN (vaults), JEU_HEBDO (weekly, no heart once V3 is live), JEU_V2 (monthly, LP lock: a heart)', V3L.JEU_UN === (STB.skinsTblockActif() ? 'a heart, a TAM art, a Game of Life Block entry, a roll or a spin' : 'a heart, a TAM art, a skin, a Game of Life Block entry, a roll or a spin')
  && V3L.JEU_HEBDO === (STB.skinsTblockActif() ? 'a TAM art, a Game of Life Block entry, a roll or a spin' : 'a TAM art, a skin, a Game of Life Block entry, a roll or a spin') && V3L.JEU_V2 === 'a heart' && LW.etatSemaine({ poids: 1n, joue: false, marque: false }).texte === 'not played yet: ' + V3L.JEU_HEBDO
  && HV.jeuVaultLignes({ wallet: null, fmt: String }).jeu.includes(V3L.JEU_UN));

/* ── G. Grok's live test of game586 (2026-11-19) ── */
const app = lire('app.html');
const lock = app.slice(app.indexOf('async function peindreLock('), app.indexOf('async function peindreRecompensesLock('));
t('G the lock card says weekly rewards, never joins the monthly ones, no month counts on the durations', lock.length > 5000 && /earn points and weekly rewards/.test(lock) && !/earn points and monthly rewards|Join monthly rewards|join the monthly|month earned|months earned/.test(lock.replace(/\/\*[\s\S]*?\*\//g, ''))
  && /const appels0 = LK\.lockBatch\(/.test(lock) && !/EP\.lockEtInscrire\(/.test(lock));
t('G the Week pass button is never shown; the rolls rule has no Week pass clause', /bp\.hidden = !on; bd\.hidden = true;/.test(app) && !/USDC Week pass\) and a winning score/.test(app));
t('G the Slots view no longer shows the "Holders vault · week N closes" line', /<p class="note" id="jvSemaine" style="margin:0" hidden><\/p>/.test(app));
t('G the Create card step 2 says the $5 Instant Birth', /2: 'Part of your \$5 Instant Birth, \$5 in all'/.test(lire('carte-naissance.js')) && !/0\.001 ETH in all \+/.test(lire('carte-naissance.js')));

/* ── C. one line ── */
t('C choisir(live=false) gives the earlier record', E3.choisir(E3.TAM_V3, A2.T, false) === A2.T && E3.choisir(E3.TAM_V3, A2.T, true) === E3.TAM_V3 && E3.choisir(null, A2.T, true) === A2.T);
t('C skinsV3Depuis(false) = null (the earlier Skins stay active)', AC.skinsV3Depuis(false) === null);

/* ── D. claim-vue: the same week number on two vaults ── */
const W = '0x' + 'ab'.repeat(20);
const sem1 = (vault) => ({ e: 1n, vault, fin: 100n, epoque: { budget: 10n ** 21n, paid: 0n, closedAt: 200, closed: true, released: false }, owed: { share: 7n * 10n ** 18n, bonus: 0n }, claimed: false, jeu: 1n, need: 1n });
const L = { wallet: W, maintenant: 300, moi: { locked: 10n ** 24n, unlockAt: 10n ** 10n }, v: { semaines: [sem1(CV.V)], claimWindow: 1209600n, minCommit: 604800n }, v3: { semaines: [sem1(CV.V3)], claimWindow: 1209600n, minCommit: 604800n }, r: {}, h: {} };
const p2 = CV.planClaimSemaine(L, 1n, W), p3 = CV.planClaimSemaine(L, 1n, W, CV.V3);
t('D week 1 of the hearts\' vault is claimed on V2, week 1 of the games\' on V3', p2.ok && p3.ok && p2.appel.to === CV.V && p3.appel.to === CV.V3 && p3.vault === CV.V3);
t('D a vault that is not one of the two plans nothing', CV.planClaimSemaine(L, 1n, W, CV.G).ok === false);
const u = (x) => BigInt(x).toString(16).padStart(64, '0'), top = (a) => '0x' + a.slice(2).padStart(64, '0');
const TB = EP.TBLOCK.toLowerCase();
const recu = (emetteur) => ({ status: '0x1', transactionHash: '0x1', logs: [
  { address: emetteur, topics: [CV.TOPIC.ClaimedV, '0x' + u(1), top(W)], data: '0x' + u(7n * 10n ** 18n) + u(0) },
  { address: TB, topics: [CV.TOPIC.Transfer, top(emetteur), top(W)], data: '0x' + u(7n * 10n ** 18n) }] });
const tx3 = { hash: '0x1', from: W, to: CV.V3, input: p3.appel.data, value: '0x0' };
t('D the V3 claim is judged on V3\'s Claimed and transfer', CV.verifierRecu(p3, tx3, recu(CV.V3)).ok === true);
t('D the same events from V2 do NOT prove a V3 claim', CV.verifierRecu(p3, tx3, recu(CV.V)).ok === false);

/* ── E. the close keeper at 2026-11-25 ── */
const sel = (s) => selecteur(s).toLowerCase();
const GEN = 1794355200n, WK = 604800n, fin = (e) => GEN + (BigInt(e) + 1n) * WK;
const cle = '0x' + '42'.repeat(32), moi = adresseDe(cle).toLowerCase();
const Lh = EP.HEARTS, V2 = EP.VAULT, V3 = ADRESSES_PACK_V3.V, G3 = ADRESSES_PACK_V3.G, G2 = GUARANTEE_DEPLOIEMENT.adresse, C = HEARTS_CONTEST_DEPLOIEMENT.adresse.toLowerCase();
const R = EP.REWARDS, WK3 = ADRESSES_PACK_V3.Wk, WK2 = LOCK_WEEKLY_DEPLOIEMENT.adresse;
function chaine({ ts, prixAge = 100n, sansFenetre = false }) {
  const S = { ts, closed: { [V2]: new Set([0n]), [V3]: new Set() }, photo: { [G3]: new Set([1n]), [G2]: new Set([1n]) }, lastFeed: 0n, envoyes: [], dernierSim: null, enVol: null, contestFunded: {} };
  const ret = (x) => '0x' + u(x);
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + S.ts.toString(16), baseFeePerGas: '0x10', number: '0x100' };
    if (m === 'eth_blockNumber') return '0x100';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x0';
    if (m === 'eth_estimateGas') return '0x186a0';
    if (m === 'eth_getLogs') return [];
    if (m === 'eth_sendRawTransaction') { const s = S.dernierSim; S.envoyes.push(s); S.enVol = s; return '0xabc'; }
    if (m === 'eth_getTransactionReceipt') {
      const s = S.enVol; if (!s) return null; S.enVol = null;
      const d = s.data;
      if (d.startsWith(K.SEL_CLOSE)) S.closed[s.to].add(BigInt('0x' + d.slice(10)));
      if (d.startsWith(K.SEL_PHOTO)) S.photo[s.to].add(BigInt('0x' + d.slice(10)));
      if (d === K.SEL_FEED) S.lastFeed = S.ts;
      return { status: '0x1' };
    }
    if (m !== 'eth_call') throw new Error('unexpected ' + m);
    const { to, data, from } = p[0]; const d = data.toLowerCase(), a = to.toLowerCase(), arg = d.length >= 74 ? BigInt('0x' + d.slice(10, 74)) : null;
    const cur = (S.ts - GEN) / WK;
    if (from) { /* a simulation: the contracts' own refusals */
      S.dernierSim = { to: a, data: d };
      if (d.startsWith(K.SEL_CLOSE) && a === V3 && arg < 1n) throw new Error('BeforeStart');
      if (d.startsWith(K.SEL_PHOTO) && a === G3 && !S.closed[V3].has(arg - 1n)) throw new Error('NoFloor');
      if (d === K.SEL_FEED && !S.closed[V3].has(cur - 1n)) throw new Error('PlayersFirst');
      if (a === C) throw new Error('nothing funded here');
      return '0x';
    }
    if (a === Lh) {
      if (d === sel('currentEpoch()')) return ret(cur);
      if (d.startsWith(sel('epochEnd(uint256)'))) return ret(fin(arg));
      if (d === sel('priceSetAt()')) return ret(S.ts - prixAge);
    }
    if ((a === V2 || a === V3) && d.startsWith(sel('epochs(uint256)'))) return '0x' + u(0) + u(0) + u(0) + u(S.closed[a].has(arg) ? 1 : 0) + u(0);
    /* 2026-12-04: since 01/12 (9bae4113) the keeper reads each holders vault's CLAIM_WINDOW() to release unclaimed weeks; unanswered, this
     *   fake chain threw on it and the whole round sent nothing. 14 days, as in test-close-keeper. No week here has a leftover: no release. */
    if ((a === V2 || a === V3) && d === sel('CLAIM_WINDOW()')) { if (sansFenetre) throw new Error('node refused CLAIM_WINDOW()'); return ret(14 * 86400); }
    if (a === V3 && d === sel('START_EPOCH()')) return ret(1);
    if (a === V3 && d === sel('FEED_COOLDOWN()')) return ret(86400);
    if (a === V3 && d === sel('FEED_WINDOW()')) return ret(86400);
    if (a === V3 && d === sel('lastFeedAt()')) return ret(S.lastFeed);
    if ((a === G3 || a === G2) && d.startsWith(sel('weekNeed(uint256)'))) return ret(S.photo[a].has(arg) ? 5 : 0);
    if (a === R || a === WK3 || a === WK2) {
      if (d === sel('MARK_GRACE()')) return ret(86400);
      if (d === sel('nextEpochToClose()') || d === sel('currentEpoch()')) return ret(a === R ? 0 : cur);
      if (d.startsWith(sel('epochEnd(uint256)'))) return ret(fin(arg));
    }
    if (a === C) {
      if (d === sel('wired()')) return ret(1);
      if (d === sel('CLAIM_PERIOD()')) return ret(86400);
      if (d === sel('RETURN_AFTER()')) return ret(7 * 86400);
      if (d === sel('regCount()')) return ret(0);
      if (d.startsWith(sel('rounds(uint256)'))) return '0x' + u(S.contestFunded[arg] || 0) + u(0).repeat(9);
    }
    throw new Error('unread view ' + a + ' ' + d.slice(0, 10));
  };
  return { S, rpc };
}
const debut2 = fin(1n); /* week 2 = 2026-11-25 00:00 UTC */
t('E week 2 starts 2026-11-25 00:00 UTC', new Date(Number(debut2) * 1000).toISOString() === '2026-11-25T00:00:00.000Z');
const fabrique = (rpc, extra = {}) => K.creerKeeperClose({ cle, keeperAttendu: moi, chaine: 8453, rpc, vault: V2, vaultV3: V3, horloge: Lh, mensuel: R, hebdo: [WK3, WK2], garantie: [G3, G2], contest: C, ...extra });
{
  const { S, rpc } = chaine({ ts: debut2 + 2n * 3600n });
  const kp = fabrique(rpc);
  for (let i = 0; i < 8; i++) await kp.tour();
  const quoi = S.envoyes.map((x) => x.to + ':' + x.data.slice(0, 10) + (x.data.length > 10 ? ':' + BigInt('0x' + x.data.slice(10, 74)) : ''));
  const attendu = [V2 + ':' + K.SEL_CLOSE + ':1', V3 + ':' + K.SEL_CLOSE + ':1', G3 + ':' + K.SEL_PHOTO + ':2', G2 + ':' + K.SEL_PHOTO + ':2', V3 + ':' + K.SEL_FEED];
  t('E 25/11 02:00: V2 close(1), V3 close(1), G photo(2), earlier G photo(2), feedContest — in that order, nothing else', JSON.stringify(quoi) === JSON.stringify(attendu), JSON.stringify(quoi));
  t('E nothing sent twice, the keeper still ON', kp.etat().etat === 'ON' && S.envoyes.length === 5);
}
/* 2026-12-04 (Phil: "fix the keeper"): a node that refuses the release reads (CLAIM_WINDOW) must cost the release only, never the closes */
{
  const { S, rpc } = chaine({ ts: debut2 + 2n * 3600n, sansFenetre: true });
  const kp = fabrique(rpc);
  for (let i = 0; i < 8; i++) await kp.tour();
  const quoi = S.envoyes.map((x) => x.to + ':' + x.data.slice(0, 10) + (x.data.length > 10 ? ':' + BigInt('0x' + x.data.slice(10, 74)) : ''));
  const attendu = [V2 + ':' + K.SEL_CLOSE + ':1', V3 + ':' + K.SEL_CLOSE + ':1', G3 + ':' + K.SEL_PHOTO + ':2', G2 + ':' + K.SEL_PHOTO + ':2', V3 + ':' + K.SEL_FEED];
  const e = kp.etat();
  t('E release reads refused by the node: the same closes, photos and feed still go out, in order', JSON.stringify(quoi) === JSON.stringify(attendu), JSON.stringify(quoi));
  t('E ... and the failure is counted and said (lecturesRatees, an error naming the release, "release not read" waiting)', e.compteurs.lecturesRatees > 0
    && e.erreurs.some((x) => /release not read on/.test(x.t)) && Object.values(e.attente).some((v) => /release not read/.test(String(v))), JSON.stringify(e.compteurs));
}
{
  const { S, rpc } = chaine({ ts: debut2 + 1800n });
  const kp = fabrique(rpc);
  for (let i = 0; i < 4; i++) await kp.tour();
  t('E 25/11 00:30 (inside the 1 h margin): nothing closed, nothing photographed on G, no feed', !S.envoyes.some((x) => x.to === V2 || x.to === V3 || x.to === G3), JSON.stringify(S.envoyes));
}
{
  const { S, rpc } = chaine({ ts: debut2 + 30n * 3600n });
  S.closed[V2].add(1n); S.closed[V3].add(1n); S.photo[G3].add(2n); S.photo[G2].add(2n);
  const kp = fabrique(rpc);
  await kp.tour(); await kp.tour();
  t('E 26/11 06:00 (after the first day): no feed, no photo', S.envoyes.length === 0, JSON.stringify(S.envoyes));
}
{
  const { S, rpc } = chaine({ ts: debut2 + 2n * 3600n, prixAge: 6n * 3600n });
  let appels = 0;
  const kp = fabrique(rpc, { rafraichirPrix: async () => { appels++; return { fait: true, hash: '0xp' }; } });
  const r = await kp.tour();
  t('E a hearts price older than 5 h is refreshed FIRST, and nothing else is sent that round', appels === 1 && S.envoyes.length === 0 && /price/.test(r.pourquoi));
  const kp2 = fabrique(rpc, { rafraichirPrix: async () => ({ fait: false, pourquoi: 'keeper OFF' }) });
  await kp2.tour();
  t('E a price that cannot be refreshed never blocks the closes', S.envoyes.length === 1 && S.envoyes[0].to === V2);
}
{
  const { S, rpc } = chaine({ ts: debut2 + 2n * 3600n });
  const kp = K.creerKeeperClose({ cle, keeperAttendu: moi, chaine: 8453, rpc, vault: V2, horloge: Lh, mensuel: R, hebdo: WK2, garantie: G2 });
  for (let i = 0; i < 4; i++) await kp.tour();
  t('E without V3 (the switch off): only the earlier targets (V2 close, earlier G photo)', S.envoyes.every((x) => [V2, G2].includes(x.to)) && S.envoyes.length === 2, JSON.stringify(S.envoyes));
}
/* the guard before any signature */
const tx = (to, data) => ({ to, data, value: 0n, chainId: 8453, gas: 100000n, maxFeePerGas: 1000n });
const passe = (to, data) => { try { K.verifierEnvoi(tx(to, data), { cibles: [V2, V3, R, WK3, WK2], chainId: 8453, garantie: [G3, G2], vaultFeed: V3, contest: C }); return true; } catch (_) { return false; } };
t('E admitted: feedContest() to V3, photo to both G, closeEpoch to V2/V3, the five contest triggers', passe(V3, K.SEL_FEED) && passe(G3, K.donneesPhoto(2n)) && passe(G2, K.donneesPhoto(2n))
  && passe(V3, K.donneesClose(1n)) && passe(V2, K.donneesClose(1n)) && ['settleA', 'armDraw', 'drawB', 'close'].every((q) => passe(C, K.donneesContest(q, 1n))) && passe(C, K.donneesContest('submit', '0x' + 'b2'.repeat(20))));
t('E refused: feedContest() to V2, feedContest with bytes, claim on V3, fund on the contest, enterDraw, a guarantee claim', !passe(V2, K.SEL_FEED) && !passe(V3, K.SEL_FEED + '00')
  && !passe(V3, sel('claim(uint256)') + u(1)) && !passe(C, sel('fund(uint256,uint256)') + u(1) + u(1)) && !passe(C, sel('enterDraw()')) && !passe(G3, sel('claim(uint256)') + u(2)));
t('E refused: submit with a word that is not an address', !passe(C, K.SEL_CONTEST.submit + 'f'.repeat(64)));
/* 2026-11-21: mark(address) — without it a registered block's hearts were never written and submit refused NoHearts */
t('E admitted: mark(block) to the contest; refused: mark with a non-address word, mark to V3, markMany', passe(C, K.donneesContest('mark', '0x' + 'b2'.repeat(20)))
  && K.SEL_CONTEST.mark === sel('mark(address)').toLowerCase() && !passe(C, K.SEL_CONTEST.mark + 'f'.repeat(64)) && !passe(V3, K.donneesContest('mark', '0x' + 'b2'.repeat(20)))
  && !passe(C, sel('markMany(address[])') + u(32) + u(0)));
{
  const B1 = '0x' + 'b1'.repeat(20), B2 = '0x' + 'b2'.repeat(20), B3 = '0x' + 'b3'.repeat(20);
  const m = K.deciderMarques({ courant: 3n, inscrits: [
    { b: B1, week: 3n, base: 10n, hearts: 2n, likes: 15n }, /* 5 seen > 2 written: mark */
    { b: B2, week: 3n, base: 10n, hearts: 5n, likes: 15n }, /* nothing new: no gas */
    { b: B3, week: 2n, base: 0n, hearts: 0n, likes: 9n } ] }); /* last week: the contest refuses WeekOver */
  t('E marks: only this week\'s blocks whose hearts grew', m.length === 1 && m[0] === B1);
}
/* the contest, pure */
const rd = (x) => ({ funded: 5n, drawTarget: 0n, aDone: false, bDone: false, closed: false, ...x });
const dc = (round, ts, extra = {}) => K.deciderContest({ w: 2n, round, fin: 1000n, maintenantS: ts, bloc: 50n, claimPeriodS: 86400n, returnAfterS: 7n * 86400n, ...extra }).map((x) => x.quoi).join(',');
t('E contest: an unfunded round gets nothing', dc(rd({ funded: 0n }), 1000n + 90000n) === '');
t('E contest: submits only in the day after the week', dc(rd(), 1500n, { aSoumettre: ['0x' + 'b2'.repeat(20)] }) === 'submit' && dc(rd(), 999n, { aSoumettre: ['0x' + 'b2'.repeat(20)] }) === '');
t('E contest: settleA after that day, then armDraw, then drawB after its target, then close', dc(rd(), 1000n + 86400n) === 'settleA' && dc(rd({ aDone: true }), 1000n + 86400n) === 'armDraw'
  && dc(rd({ aDone: true, drawTarget: 49n }), 1000n + 86400n) === 'drawB' && dc(rd({ aDone: true, drawTarget: 50n }), 1000n + 86400n) === '' && dc(rd({ aDone: true, bDone: true }), 1000n + 86400n) === 'close'
  && dc(rd({ closed: true, aDone: true, bDone: true }), 1000n + 86400n) === '');
t('E contest: close after RETURN_AFTER even if a prize was never settled', dc(rd(), 1000n + 7n * 86400n) === 'settleA,close');
t('E feed: not before START, not after the first day, not during the cooldown, not while a close is pending', K.deciderFeed({ courant: 0n, start: 1n, debut: 0n, maintenantS: 1n, dernierFeed: 0n, cooldownS: 1n }).appeler === false
  && K.deciderFeed({ courant: 2n, start: 1n, debut: 0n, maintenantS: 86400n - 60n, dernierFeed: 0n, cooldownS: 1n }).appeler === false
  && K.deciderFeed({ courant: 2n, start: 1n, debut: 0n, maintenantS: 100n, dernierFeed: 50n, cooldownS: 86400n }).appeler === false
  && K.deciderFeed({ courant: 2n, start: 1n, debut: 0n, maintenantS: 100n, dernierFeed: 0n, cooldownS: 86400n, fermeturePendante: true }).appeler === false
  && K.deciderFeed({ courant: 2n, start: 1n, debut: 0n, maintenantS: 100n, dernierFeed: 0n, cooldownS: 86400n }).appeler === true);
t('E the server wires V3, Wk, G and the contest into the close keeper, the price keeper first', /vaultV3: EP_V3\.choisir\(EP_V3\.VAULT_V3, null\)/.test(srv) && /contest: EP_V3\.choisir\(HEARTS_CONTEST_DEPLOIEMENT\.adresse, null\)/.test(srv)
  && /rafraichirPrix: \(\) => keeperPrixHearts\.tour\(\)/.test(srv) && /garantie: \[EP_V3\.choisir\(EP_V3\.GUARANTEE_V3, null\), GUARANTEE_DEPLOIEMENT/.test(srv));

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
