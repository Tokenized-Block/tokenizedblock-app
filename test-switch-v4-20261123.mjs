/* test-switch-v4-20261123.mjs — the app switch to the holders vault V4 game pack (MISSION FOR GROK #2). Pure: no network.
 * (A) addresses come from the receipts record, never typed; (B) the TBLOCK amount is the contracts' rounding, the cap is +2 % and
 * enforced; (C) approvals are exact; (D) the USDC batch has a minimum out that covers the cap and approves exactly; (E) the retired games
 * are never offered; (F) both vaults' claims are listed; (G) the copy a visitor reads; (H) the wiring (server, keeper, app) is present.
 * Selectors are checked against the compiled ABIs when D:\tmp\forge-gamepack-v4\out (or FORGE_V4_OUT) is readable, else "not proven". */
import { indexEol, finEol, incluEol } from './eol.mjs'; /* 2026-12-04: CRLF-proof anchors (test-tests-portables) */
import { readFileSync, existsSync } from 'node:fs';
import * as J from './jeux-v4.js';
import * as STB from './skins-tblock.js';
import { PACK_V4_DEPLOYE, ADDRESSES_PACK_V4 } from './economie-v4-pack-deploye.js';
import { PACK_V4 } from './economie-v4-pack-deploiement.js';
import { ADRESSES_PACK_V3 } from './economie-v3-pack-deploye.js';
import { ROLLS_V3_DEPLOIEMENT } from './rolls-v3-deploiement.js';
import { SLOTS_V3_DEPLOIEMENT } from './slots-v3-deploiement.js';
import { PHRASE_JEUX } from './v3-live.js';
import { TBLOCK as TBLOCK_APP } from './tokenomics.js';
import { USDC_BASE } from './frais-creation.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const js = (x) => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? v.toString() : v));
const jette = (f) => { try { f(); return false; } catch (_) { return true; } };

console.log('(A) addresses from the receipts record');
t('K R S V Wk G = the receipts record', J.SKINS_V4 === ADDRESSES_PACK_V4.K && J.ROLLS_V4 === ADDRESSES_PACK_V4.R && J.SLOTS_V4 === ADDRESSES_PACK_V4.S
  && J.VAULT_V4 === ADDRESSES_PACK_V4.V && J.WEEKLY_V4 === ADDRESSES_PACK_V4.Wk && J.GUARANTEE_V4 === ADDRESSES_PACK_V4.G);
t('blocks = the receipts blocks', PACK_V4_DEPLOYE.steps.every((e) => J.BLOC_V4[e.letter] === e.block));
const src = lire('jeux-v4.js'), srcS = lire('skins-tblock.js');
t('jeux-v4.js types no 40-hex address', !/0x[0-9a-fA-F]{40}/.test(src));
t('skins on sale = K (imported), its block = the receipt', STB.SKINS_TBLOCK_ADDRESS === ADDRESSES_PACK_V4.K && STB.SKINS_TBLOCK_BLOCK === PACK_V4_DEPLOYE.steps.find((e) => e.letter === 'K').block
  && /export const SKINS_TBLOCK_ADDRESS = ADDRESSES_PACK_V4\.K;/.test(srcS));
t('the app TBLOCK / USDC are the frozen pack\'s', String(TBLOCK_APP).toLowerCase() === PACK_V4.existing.tblock && String(USDC_BASE).toLowerCase() === PACK_V4.existing.usdc);
const P = PACK_V4.params, P4 = J.PARAMS_V4;
t('PARAMS_V4 = the frozen pack params', String(P.skinsMintUsdE18) === String(P4.skinsMintUsdE18) && String(P.skinsFeeBps) === String(P4.skinsFeeBps)
  && String(P.rollsPriceUsdE18) === String(P4.rollsPriceUsdE18) && String(P.slotsPriceUsdE18) === String(P4.slotsPriceUsdE18) && String(P.gameFeeBps) === String(P4.gameFeeBps)
  && String(P.potShareBps) === String(P4.potShareBps) && Number(P.gameMaxPriceAge) === P4.gameMaxPriceAge && [5, 4, 3, 2].every((k) => Number(P['prize' + k + 'Bps']) === P4['prize' + k + 'Bps'])
  && Number(P.minScore) === P4.minScore && JSON.stringify(P.shareBps.map(Number)) === JSON.stringify([...P4.shareBps]));

console.log('(B) amounts: the contracts\' rounding, the cap');
const p = 5_829_604_158_437_000n; /* a stored price (USD x 1e18 per TBLOCK) */
t('prixTblock = ceil(usd * 1e18 / price)', J.prixTblock(500_000_000_000_000_000n, p) === (500_000_000_000_000_000n * 10n ** 18n + p - 1n) / p);
t('prixTblock rounds UP on a remainder, exact otherwise', J.prixTblock(1n, 3n) === 333333333333333334n && J.prixTblock(3n, 3n) === 10n ** 18n && J.prixTblock(1n, 10n ** 18n) === 1n);
t('prixTblock refuses a 0 price (NoPrice)', jette(() => J.prixTblock(1n, 0n)));
t('prixFrais: stale over MAX_PRICE_AGE, ok at it', J.prixFrais({ prixE18: 1n, priceSetAt: 0, maintenantSec: 21601, maxAgeS: 21600 }).code === 'StalePrice'
  && J.prixFrais({ prixE18: 1n, priceSetAt: 0, maintenantSec: 21600, maxAgeS: 21600 }).ok === true && J.prixFrais({ prixE18: 0n, priceSetAt: 0, maintenantSec: 0, maxAgeS: 1 }).code === 'NoPrice');
t('cap = due + 2 % (rounded up), never under due', J.capTblock(10000n) === 10200n && J.capTblock(1n) === 2n && J.capTblock(85770837676212086357010n) === (85770837676212086357010n * 10200n + 9999n) / 10000n);
t('cap enforced like the contract: due > cap is AboveYourCap', J.capRespecte(100n, 100n) && !J.capRespecte(101n, 100n));
t('duPour = n x unit, 1..10 only', J.duPour(7n, 3) === 21n && jette(() => J.duPour(7n, 0)) && jette(() => J.duPour(7n, 11)));
const sp = J.partage(1000n, 1), sp2 = J.partage(2000n, 2);
t('split: 10 % fee, then 50 % pot / 50 % vault, per play x n', sp.fee === 100n && sp.pot === 450n && sp.vault === 450n && sp2.fee === 200n && sp2.pot === 900n);
t('skins mint cap = quote + 2 % by default (appelsMintTb)', STB.MARGE_MINT_BPS === 200n && STB.appelsMintTb({ contrat: J.SKINS_V4, tblock: PACK_V4.existing.tblock, block: PACK_V4.existing.tblock, recette: 0n, quote: 10000n }).maxTblock === 10200n);

console.log('(C) exact approvals');
const TB = PACK_V4.existing.tblock;
const pr = J.planJeuTblock({ genre: 'roll', jeu: J.ROLLS_V4, tblock: TB, unit: 1000n, n: 2, guesses: [[1, 2, 3, 4, 5], [0, 0, 0, 0, 0]], autorise: 0n });
t('roll x2: approve EXACTLY the cap to R, then rollMany with that cap', pr.etat === 'PRET' && pr.due === 2000n && pr.cap === 2040n && pr.appels.length === 2
  && pr.appels[0].to === TB && pr.appels[0].data === '0x' + J.SEL_V4.approve + w(BigInt(J.ROLLS_V4)) + w(2040n)
  && pr.appels[1].to === J.ROLLS_V4 && pr.appels[1].data.startsWith('0x' + J.SEL_V4.rollMany) && pr.appels[1].data.slice(10, 138) === w(64) + w(2040n), js(pr.appels));
const pr1 = J.planJeuTblock({ genre: 'roll', jeu: J.ROLLS_V4, tblock: TB, unit: 1000n, n: 1, guesses: [[1, 2, 3, 4, 5]], autorise: 5000n });
t('enough allowance: no approve, roll(guess, cap)', pr1.appels.length === 1 && pr1.appels[0].data === '0x' + J.SEL_V4.roll + [1, 2, 3, 4, 5].map(w).join('') + w(1020n));
const prM = J.planJeuTblock({ genre: 'roll', jeu: J.ROLLS_V4, tblock: TB, unit: 1000n, n: 1, guesses: [[1, 2, 3, 4, 5]], autorise: 1000n });
t('an allowance that covers the price but not the cap still gets the exact approve of the cap', prM.appels.length === 2 && prM.appels[0].data.endsWith(w(1020n)));
const ps = J.planJeuTblock({ genre: 'spin', jeu: J.SLOTS_V4, tblock: TB, unit: 1000n, n: 3, autorise: 0n });
t('spin x3: approve exactly 3060 to S, spin(3, 3060)', ps.appels[0].data.endsWith(w(BigInt(J.SLOTS_V4)) + w(3060n)) && ps.appels[1].data === '0x' + J.SEL_V4.spin + w(3n) + w(3060n));
t('never an unlimited approval', jette(() => J.appelApprouver(TB, J.ROLLS_V4, (1n << 256n) - 1n)) && jette(() => J.appelApprouver(TB, J.ROLLS_V4, 0n)));
t('a short balance refuses with a sentence', J.planJeuTblock({ genre: 'spin', jeu: J.SLOTS_V4, tblock: TB, unit: 1000n, n: 1, solde: 1019n }).sansFonds === true);

console.log('(D) the USDC batch');
const pj = J.planJeuTblock({ genre: 'roll', jeu: J.ROLLS_V4, tblock: TB, unit: 1000n, n: 1, guesses: [[0, 0, 0, 0, 0]], autorise: 99999n });
const swap = (min) => ({ etat: 'PRET', appels: [{ to: '0x' + '1'.repeat(40), data: '0xabcdef', value: '0x0', role: 'swap' }], resume: { recoitDevise: TB, recoitAuMoins: min, paye: 520000n } });
const pu = J.planJeuUsdc({ planSwap: swap(1030n), planJeu: pj, tblock: TB });
t('swap -> approve EXACTLY the cap -> play, atomic', pu.etat === 'PRET' && pu.exigeAtomique === true && pu.appels.length === 3 && pu.appels[1].data === '0x' + J.SEL_V4.approve + w(BigInt(J.ROLLS_V4)) + w(1020n)
  && pu.appels[2].to === J.ROLLS_V4 && pu.swapAuMoins === 1030n, js(pu));
t('the approve is present even when an allowance exists (fresh TBLOCK)', pu.appels.filter((a) => a.data.startsWith('0x' + J.SEL_V4.approve)).length === 1);
t('a minimum out under the cap is refused', J.planJeuUsdc({ planSwap: swap(1019n), planJeu: pj, tblock: TB }).etat === 'REFUSE');
t('no minimum out, or not TBLOCK, is refused', J.planJeuUsdc({ planSwap: { ...swap(0n) }, planJeu: pj, tblock: TB }).etat === 'REFUSE'
  && J.planJeuUsdc({ planSwap: { ...swap(5000n), resume: { recoitDevise: PACK_V4.existing.usdc, recoitAuMoins: 5000n } }, planJeu: pj, tblock: TB }).etat === 'REFUSE');
t('sequential fallback: the approve and the play are re-checked (balance >= cap, allowance >= cap)', pu.sequentiel.length === 3 && pu.sequentiel[1].verifier.soldeTblockAuMoins === 1020n
  && J.etapeAutorisee(pu.sequentiel[1].verifier, { solde: 1019n }).ok === false && J.etapeAutorisee(pu.sequentiel[2].verifier, { solde: 1020n, autorise: 1020n }).ok === true
  && J.etapeAutorisee(pu.sequentiel[2].verifier, { solde: null, autorise: 1020n }).ok === false);
const u = J.usdcPourCap({ cap: 1020n, probeUsdc: 1_000_000n, probeTblock: 100_000n, toleranceBps: 100n, margeBps: 100n });
t('usdcPourCap: the swap minimum (quote less tolerance) covers the cap', (u * 100_000n / 1_000_000n) * 9900n / 10000n >= 1020n && u > 10_000n, String(u));
const pr0 = await J.planJeuPayeUsdc({ rpc: async () => null, compte: '0x' + '2'.repeat(40), planJeu: pj, tblock: TB, usdc: PACK_V4.existing.usdc,
  devis: async () => ({ etat: 'OK', devis: 100_000n }), planRoute: async (a) => { t('the planner is asked USDC -> TBLOCK with no interface fee', a.de === PACK_V4.existing.usdc && a.vers === TB && a.fraisBps === 0n && a.montant > 0n); return swap(1100n); } });
t('planJeuPayeUsdc composes the planner and the play', pr0.etat === 'PRET' && pr0.appels.length === 3);

console.log('(E) retired games never offered');
t('V3 rolls, V3 slots, V3 skins, the earlier TBLOCK skins: never on sale', [ROLLS_V3_DEPLOIEMENT.game, SLOTS_V3_DEPLOIEMENT.game, ADRESSES_PACK_V3.K].every((a) => J.RETIRES_V3.includes(a.toLowerCase()) && !J.offertALaVente(a))
  && !J.offertALaVente(STB.SKINS_TBLOCK_RETIRE, [STB.SKINS_TBLOCK_RETIRE]) && !J.offertALaVente(STB.SKINS_TBLOCK_RETIRE));
t('only K, R, S are offered', J.offertALaVente(J.SKINS_V4) && J.offertALaVente(J.ROLLS_V4) && J.offertALaVente(J.SLOTS_V4) && !J.offertALaVente(J.VAULT_V4));
t('a retired game cannot be planned', J.planJeuTblock({ genre: 'roll', jeu: ROLLS_V3_DEPLOIEMENT.game, tblock: TB, unit: 1n, n: 1, guesses: [[0, 0, 0, 0, 0]] }).etat === 'REFUSE');
const L = STB.listesAvecSkinsTblock(['0xa'], [{ contrat: '0xa', bloc: 1 }]);
t('the retired TBLOCK skins stay READ, just before K', L.lus.join() === '0xa,' + STB.SKINS_TBLOCK_RETIRE + ',' + J.SKINS_V4 && L.suite[1].bloc === STB.SKINS_TBLOCK_RETIRE_BLOCK && L.suite[2].bloc === J.BLOC_V4.K);

console.log('(F) both vaults to claim on');
t('claim list: V4 (with Wk V4 and G V4) and V3 (with its Wk and G)', J.VAULTS_CLAIM.length === 2 && J.VAULTS_CLAIM[0].vault === J.VAULT_V4 && J.VAULTS_CLAIM[0].hebdo === J.WEEKLY_V4
  && J.VAULTS_CLAIM[0].garantie === J.GUARANTEE_V4 && J.VAULTS_CLAIM[1].vault === ADRESSES_PACK_V3.V && J.VAULTS_CLAIM[1].hebdo === ADRESSES_PACK_V3.Wk && J.VAULTS_CLAIM[1].garantie === ADRESSES_PACK_V3.G);
t('claim(e) and playOf(e, wallet) calls on each vault', J.VAULTS_CLAIM.every((v) => J.appelClaimVault(v.vault, 1).data === '0x' + J.SEL_V4.claim + w(1n) && J.appelPlayOf(v.vault, 1, '0x' + '3'.repeat(40)).to === v.vault));

console.log('(G) copy');
t('a skin counts for the holders vault, not in the games list', PHRASE_JEUX.endsWith('A skin counts for the holders vault this week.') && !/\ba skin,|or a skin\b/.test(PHRASE_JEUX), PHRASE_JEUX);
const visibles = [J.textePayerAvecV4('TBLOCK'), J.textePayerAvecV4('USDC'), J.PHRASE_SKIN_COMPTE, STB.SKINS_PAS_UN_JEU];
t('no internal name in what a visitor reads (V4, pack, twin, keeper, v2, real)', visibles.every((s) => !/\bV4\b|\bpack\b|\btwin\b|\bkeeper\b|\bv2\b|\breal\b/i.test(s)));
const app = lire('app.html');
const fr = [...app.matchAll(/'(One ' \+ genre[^\n]*|A spin costs \$0\.50 in TBLOCK[^']*|Roll: each roll draws a new face for you[^']*)'/g)].map((m) => m[1]).join(' ');
t('the V4 sentences of app.html name no internal contract', fr.length > 0 && !/\bV4\b|\bpack\b|\btwin\b|\bkeeper\b/i.test(fr));

console.log('(H) wiring');
const srv = lire('serveur-web.js'), reg = lire('slots-regleur.js');
t('server: V4 rolls served as version 4, V4 slots as version 4, USDC swap route', /version: 4, contrat: JV4\.ROLLS_V4/.test(srv) && /version: 4, contrat: JV4\.SLOTS_V4/.test(srv) && srv.includes("chemin === '/api/jeux-v4/swap-usdc'"));
t('keeper: V4 slots main (shares, 8000), V3 slots earlier (shares), V4 rolls; same key env', srv.includes('...(REGLEUR_SLOTS_V4 || REGLEUR_SLOTS_V3), ...(REGLEUR_ROLLS_V4 || REGLEUR_ROLLS_V3)')
  && /slotsAvant: SPIN_V3 \? \{ contrat: SPIN_V3\.contrat, table: \[\.\.\.SPIN_V3\.shareBps\], bloc: SPIN_V3\.bloc, partsDuPot: true/.test(srv) && reg.includes('parts: slotsAvant.partsDuPot === true')
  && (srv.match(/process\.env\.SLOTS_KEEPER_KEY/g) || []).length === 1);
t('app: version 4 dispatch for rolls and spins, Pay with TBLOCK / USDC', app.includes("if (rollsV4()) return planJeuV4App(") && app.includes("if (slotsV4(j)) { const p = await planJeuV4App(")
  && app.includes('id="payerV4"') && app.includes('id="payerV4Roll"') && app.includes("'/api/jeux-v4/swap-usdc?cap='"));
const SERVIS4 = new Set([...(srv.match(/const SERVIS\s*=\s*\[([\s\S]*?)\];/) || ['', ''])[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
t('server: jeux-v4.js and the receipts record are served (absent = 404 = the app, holders and fees pages dead)', SERVIS4.size > 100
  && ['jeux-v4.js', 'economie-v4-pack-deploye.js', 'economie-v3-pack-deploye.js', 'rolls-v3-deploiement.js', 'slots-v3-deploiement.js', 'keccak.js'].every((f) => SERVIS4.has(f)));
t('server: ONE pot reader, the served game only (V4 once probed, else V3), reset when the contract changes', incluEol(srv, 'if (jeuxV4Servis()) void lirePotRollsV3Srv(JV4.ROLLS_V4);\n    else if (v3R) void lirePotRollsV3Srv(v3R.contrat);')
  && srv.includes("potRollsV3Srv.contrat !== String(contrat).toLowerCase()) { potRollsV3Srv.brut = null; potRollsV3Srv.lu = 0;"));
t('server: /api/slots waits (8 s at most) for the first V4 probe, like the V3 one', srv.includes("if (JV4.JEUX_V4_LIVE && sondeJeuxV4.etat === 'NON_LU' && !req.jeuxV4Attendu) {"));
t('server: the swap route\'s reason names no version', !/pourquoi: 'usage: \/api\/jeux-v4/.test(srv));

console.log('(I) selectors against the compiled ABIs');
const OUT = process.env.FORGE_V4_OUT || 'D:/tmp/forge-gamepack-v4/out';
if (!existsSync(OUT)) console.log('  not proven: ' + OUT + ' not readable here');
else {
  const ids = {}; for (const c of ['BlockSkinsTB2', 'BlockRollsTB', 'BlockSlotsTB', 'TBlockVaultV4']) Object.assign(ids, ...[JSON.parse(readFileSync(OUT + '/' + c + '.sol/' + c + '.json', 'utf8')).methodIdentifiers].map((m) => Object.fromEntries(Object.entries(m).map(([s, h]) => [c + '.' + s, h]))));
  const has = (sig, h) => Object.entries(ids).some(([k, v]) => k.endsWith('.' + sig) && v === h);
  t('roll / rollMany / spin / mint / settle / settleMany / prices / wired / pot / playOf / claim selectors', has('roll(uint8[5],uint256)', J.SEL_V4.roll) && has('rollMany(uint8[5][],uint256)', J.SEL_V4.rollMany)
    && has('spin(uint256,uint256)', J.SEL_V4.spin) && has('mint(address,uint64,uint256)', J.SEL_V4.mint) && has('settle(uint256)', J.SEL_V4.settle) && has('settleMany(uint256[])', J.SEL_V4.settleMany)
    && has('rollPrice()', J.SEL_V4.rollPrice) && has('spinPrice()', J.SEL_V4.spinPrice) && has('mintPrice()', J.SEL_V4.mintPrice) && has('wired()', J.SEL_V4.wired) && has('pot()', J.SEL_V4.pot)
    && has('playOf(uint256,address)', J.SEL_V4.playOf) && has('claim(uint256)', J.SEL_V4.claim) && has('SETTLE_WINDOW()', J.SEL_V4.SETTLE_WINDOW));
  t('the skins page calls (skins-tblock.js SEL_TB) exist on BlockSkinsTB2', ['mint', 'buy', 'bid', 'listingOf', 'mintPrice', 'MINT_USD_E18', 'TBLOCK', 'FEE_BPS', 'DEST', 'list', 'startAuction']
    .every((k) => Object.entries(ids).some(([s, h]) => s.startsWith('BlockSkinsTB2.' + k + '(') && h === STB.SEL_TB[k])));
}
console.log('\ntest-switch-v4-20261123: ' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
