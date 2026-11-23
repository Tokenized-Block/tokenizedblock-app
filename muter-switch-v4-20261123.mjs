/* muter-switch-v4-20261123.mjs — mutation test of the money lines of the V4 switch (amount, cap, approve, USDC minimum, retired games).
 * Each mutant changes ONE exact text of jeux-v4.js or skins-tblock.js (found exactly once, else the mutant is reported as not applied),
 * runs test-switch-v4-20261123.mjs, expects it to FAIL (killed), and restores the file byte for byte (finally). */
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const M = [
  ['jeux-v4.js', 'return (u * 10n ** 18n + p - 1n) / p;', 'return (u * 10n ** 18n) / p;', 'price rounded down instead of up'],
  ['jeux-v4.js', 'return (u * 10n ** 18n + p - 1n) / p;', 'return (u * 10n ** 17n + p - 1n) / p;', 'wrong decimals'],
  ['jeux-v4.js', 'return (d * (10000n + b) + 9999n) / 10000n;', 'return (d * (10000n - b) + 9999n) / 10000n;', 'cap below the price'],
  ['jeux-v4.js', 'return (d * (10000n + b) + 9999n) / 10000n;', 'return (d * (10000n + b)) / 10000n;', 'cap rounded down'],
  ['jeux-v4.js', 'export const MARGE_CAP_BPS = 200n;', 'export const MARGE_CAP_BPS = 300n;', 'cap margin 3 %'],
  ['jeux-v4.js', 'return BigInt(due) <= BigInt(cap); }', 'return BigInt(due) < BigInt(cap); }', 'cap check off by one'],
  ['jeux-v4.js', 'if (BigInt(autorise) < cap) appels.push(', 'if (BigInt(autorise) < due) appels.push(', 'allowance compared to due, not cap'],
  ['jeux-v4.js', "appels.push(appelApprouver(tblock, jeu, cap, 'approve exactly '", "appels.push(appelApprouver(tblock, jeu, cap * 2n, 'approve exactly '", 'approve more than the cap'],
  ['jeux-v4.js', 'if (m >= (1n << 255n)) throw', 'if (false) throw', 'unlimited approval allowed'],
  ['jeux-v4.js', 'if (min < planJeu.cap) return', 'if (min < planJeu.due) return', 'USDC minimum checked against due only'],
  ['jeux-v4.js', 'const appro = appelApprouver(tblock, jeu.to, planJeu.cap,', 'const appro = appelApprouver(tblock, jeu.to, planJeu.cap + 1n,', 'USDC batch approve not exact'],
  ['jeux-v4.js', "fraisBps: 0n, toleranceBps, maintenant });", "fraisBps: 10n, toleranceBps, maintenant });", 'interface fee on the game swap'],
  ['jeux-v4.js', 'return c === SKINS_V4 || c === ROLLS_V4 || c === SLOTS_V4;', 'return true;', 'any contract offered for sale'],
  ['jeux-v4.js', 'if (verifier.soldeTblockAuMoins != null && (solde === null || BigInt(solde) < BigInt(verifier.soldeTblockAuMoins)))', 'if (verifier.soldeTblockAuMoins != null && (solde === null))', 'sequential step not re-checked'],
  ['jeux-v4.js', 'const brut = (c * pu * 10000n * (10000n + m) + pt * (10000n - t) * 10000n - 1n) / (pt * (10000n - t) * 10000n);', 'const brut = (c * pu * 10000n * (10000n + m) + pt * 10000n * 10000n - 1n) / (pt * 10000n * 10000n);', 'USDC amount ignores the swap tolerance'],
  ['jeux-v4.js', 'return { etat: \'PRET\', due, cap, appels, exigeAtomique: false };', 'return { etat: \'PRET\', due, cap: due, appels, exigeAtomique: false };', 'plan reports cap = due'],
  ['skins-tblock.js', 'slackBps = MARGE_MINT_BPS, remiseAZero', 'slackBps = 0n, remiseAZero', 'skin cap without the +2 %'],
  ['skins-tblock.js', 'export const MARGE_MINT_BPS = 200n;', 'export const MARGE_MINT_BPS = 1000n;', 'skin cap +10 %'],
  ['skins-tblock.js', 'export const SKINS_TBLOCK_ADDRESS = ADDRESSES_PACK_V4.K;', "export const SKINS_TBLOCK_ADDRESS = '0xf98df878edadd5eaeb44fe1ac335fed75ed7bb20';", 'skins sold on the retired contract'],
  ['skins-tblock.js', "export const SKINS_PAS_UN_JEU = 'A skin counts for the holders vault this week.';", "export const SKINS_PAS_UN_JEU = 'Skins are paid in TBLOCK and do not count as play.';", 'old skin copy'],
];
let tues = 0, survivants = 0, nonApp = 0;
for (const [f, a, b, nom] of M) {
  const url = new URL('./' + f, import.meta.url), orig = readFileSync(url, 'utf8');
  if (orig.split(a).length !== 2) { nonApp++; console.log('NOT APPLIED  ' + nom); continue; }
  try {
    writeFileSync(url, orig.replace(a, () => b));
    const r = spawnSync(process.execPath, [new URL('./test-switch-v4-20261123.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { encoding: 'utf8', env: process.env });
    if (r.status !== 0) { tues++; console.log('killed       ' + nom); } else { survivants++; console.log('SURVIVED     ' + nom); }
  } finally { writeFileSync(url, orig); }
}
console.log('\nmuter-switch-v4: ' + tues + ' killed, ' + survivants + ' survived, ' + nonApp + ' not applied (of ' + M.length + ')');
process.exit(survivants || nonApp ? 1 : 0);
