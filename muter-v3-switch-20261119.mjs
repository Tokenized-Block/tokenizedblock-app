/* muter-v3-switch-20261119.mjs — every mutant of the V3 switch must turn test-v3-switch-20261119.mjs RED (a witness that stays green
 *   proves nothing). Each mutant edits ONE file in place with an exact string (bytes read and written back untouched otherwise: no line
 *   ending change), runs the test, and the original bytes are restored in `finally`. A mutant whose string is not found is a failure. */
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const M = [
  ['v3-live.js', 'the switch left off', 'export const V3_LIVE = true;', 'export const V3_LIVE = false;'],
  ['v3-live.js', 'rolls and spins said to count', 'export const ROLLS_SPINS_V3_LIVE = false;', 'export const ROLLS_SPINS_V3_LIVE = true;'],
  ['economie-pack.js', 'TAM art still minted on V2', 'export const TAM = E3.choisir(E3.TAM_V3, TAM_V2);', 'export const TAM = TAM_V2;'],
  ['economie-pack.js', 'a V3 skin said not to be play', 'export const SKINS_JOUE = SKINS_MINT === SKINS || (E3.V3_LIVE && SKINS_MINT === E3.SKINS_V3);', 'export const SKINS_JOUE = SKINS_MINT === SKINS;'],
  ['economie-pack.js', 'a claim to any address', "if (!a || !VAULTS.includes(a)) throw new Error('not a holders vault of this app: ' + v); return a;", 'return a;'],
  ['blockskins-actif.js', 'skins still minted on the 1 USDC Skins', 'const RACINE = SKINS_V3 || SKINS_UN', 'const RACINE = SKINS_UN'],
  ['lock-weekly-app.js', 'a heart appends markPlayed to Wk', 'export function marquageApresCoeur(semaine) { return COEUR_COMPTE_HEBDO ? marquageApresJeu(semaine) : null; }', 'export function marquageApresCoeur(semaine) { return marquageApresJeu(semaine); }'],
  ['lock-weekly-app.js', 'the weekly rewards stay the earlier ones', 'export const WEEKLY = choisir(WEEKLY_V3, WEEKLY_V2);', 'export const WEEKLY = WEEKLY_V2;'],
  ['claim-vue.js', 'a V3 claim judged on V2 events', 'const VX = plan.vault ? adr(plan.vault) : V;', 'const VX = V;'],
  ['claim-vue.js', 'a week planned on the wrong vault', "const semainesDe = (L, vault) => { const VX = adr(vault); return VX && VX === V3 && L.v3 ? L.v3.semaines : VX === V ? L.v.semaines : []; };", 'const semainesDe = (L) => L.v.semaines;'],
  ['serveur-web.js', 'the earlier Life entries no longer read', 'lifeEntry: [EP_V3.choisir(EP_V3.LIFE_ENTRY_V3, null), LIFE_ENTRY_DEPLOIEMENT.adresse].filter(Boolean)', 'lifeEntry: [EP_V3.choisir(EP_V3.LIFE_ENTRY_V3, null)].filter(Boolean)'],
  ['life-block/index.html', 'the Life page still pays the earlier entry', 'const LE = choisir(LIFE_ENTRY_V3, LIFE_ENTRY_DEPLOIEMENT.adresse)', 'const LE = LIFE_ENTRY_DEPLOIEMENT.adresse'],
  ['close-keeper.js', 'V3 closed inside the margin', 'semainesVault(V3, cur, st.v3.start), maintenantS: ts, margeS: bornes.margeS', 'semainesVault(V3, cur, st.v3.start), maintenantS: ts, margeS: 0n'],
  ['close-keeper.js', 'the feed after the first day', "if (t >= BigInt(debut) + BigInt(fenetreS) - 60n) return { appeler: false, pourquoi: 'week ' + courant + ': the feed window (first day) is over' };", ''],
  ['close-keeper.js', 'feedContest admitted on any vault', 'const feed = VF && to === VF && d === SEL_FEED;', 'const feed = d === SEL_FEED;'],
  ['close-keeper.js', 'the price refresh does not stop the round', "st.attente.prix = 'refreshed (tx ' + (r.hash || '?') + '): the next round reads it'; return false; }", "st.attente.prix = 'refreshed'; return true; }"],
  ['close-keeper.js', 'the earlier guarantee no longer photographed', 'for (const [i, G] of Gs.entries()) {', 'for (const [i, G] of Gs.slice(0, 1).entries()) {'],
  ['close-keeper.js', 'contest: an unfunded round is triggered', 'if (!r || BigInt(r.funded) === 0n) return [];', 'if (!r) return [];'],
  ['tam-onglet.js', 'TAM V3 works numbered without the earlier works', ': nPremiere + dec + k;', ': nPremiere + k;'],
  ['tam-onglet.js', 'the earlier TAM art no longer in the gallery', '      ...(deux ? [{ contrat: adresseTam(EP.TAM_V2_DEPLOIEMENT), premiere: false, rang: rg ? rg.avant : null }] : []),\n', ''],
  ['claim-vue.js', 'the play list typed again in claim-vue', "' (play to be paid: ' + JEU_UN + ')'", "' (play to be paid: a heart or a TAM art mint)'"],
  ['lock-weekly-app.js', 'the weekly rewards say a heart counts', "texte: 'not played yet: ' + JEU_HEBDO };", "texte: 'not played yet: a heart, ' + JEU_HEBDO };"],
  ['v3-live.js', 'the earlier vault said to count TAM art V3', "export const JEU_V2 = V3_LIVE ? 'a heart' : 'a heart or a TAM art mint';", "export const JEU_V2 = 'a heart or a TAM art mint';"],
  ['app.html', 'the lock batch enrolls in the monthly rewards again', 'const appels0 = LK.lockBatch({ amount: montant, jours, maintenantSec: Math.floor(Date.now() / 1000) });', 'const appels0 = EP.lockEtInscrire({ amount: montant, jours, maintenantSec: Math.floor(Date.now() / 1000), holder: moi });'],
  ['app.html', 'the Week pass button shown again', 'bp.hidden = !on; bd.hidden = true;', 'bp.hidden = !on; bd.hidden = !on;'],
  ['carte-naissance.js', 'the stale Create step text back', "2: 'Part of your $5 Instant Birth, $5 in all',", "2: '0.001 ETH in all + ≈ $1 deposit that stays yours',"],
  ['close-keeper.js', 'contest: drawB at its target block', 'BigInt(bloc) > BigInt(r.drawTarget)', 'BigInt(bloc) >= BigInt(r.drawTarget)'],
];
let tues = 0, survivants = 0;
for (const [f, nom, de, vers] of M) {
  const url = new URL('./' + f, import.meta.url), orig = readFileSync(url, 'utf8');
  const n = orig.split(de).length - 1;
  if (n !== 1) { console.log('MUTANT NOT APPLIED (' + n + ' matches):', nom); survivants++; continue; }
  try {
    writeFileSync(url, orig.replace(de, () => vers));
    const r = spawnSync(process.execPath, ['test-v3-switch-20261119.mjs'], { cwd: new URL('.', import.meta.url), encoding: 'utf8' });
    if (r.status !== 0) tues++; else { survivants++; console.log('SURVIVED:', nom); }
  } finally { writeFileSync(url, orig); }
}
console.log(tues + '/' + M.length + ' mutants killed' + (survivants ? ' — ' + survivants + ' SURVIVED' : ''));
process.exit(survivants ? 1 : 0);
