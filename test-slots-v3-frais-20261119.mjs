/* test-slots-v3-frais-20261119.mjs — the fees and risks page with BlockSlotsV3 (frais-risques.js, 2026-11-19).
 *   A. 2026-11-20 (rewritten): the V3 record is the DEPLOYED machine: CHIFFRES.slotsV3 = its figures (0.50 USDC, 10 %, 50 %, the pack's
 *      16 shares, 8000 blocks) and the page shows the V3 lines, never the live Spin's 256-block risk;
 *   B. with a V3 record (spin-actif.js spinV3, the cherry-picked contract's values): the "Slots spin" line says the router split, the pot
 *      share, a win as 0.5%..50% of the pot paid in TBLOCK, 21.06 % of spins; the risk says the average share (0.2560 %), the 8000-block
 *      window and the 30-day sweep to the holders vault; no USDC prize, no "short", no 256 in those two;
 *   C. mutants (in memory, on a copy of frais-risques.js): each must turn the test red.
 * DOES NOT PROVE: the page in a browser, the chain itself (the record is checked against it by the server probe and the fork bench). */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spinV3 } from './spin-actif.js';
import { PACK_V3 } from './economie-v3-pack-deploiement.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(ICI, 'frais-risques.js'), 'utf8');
const TABLE = [0, 0, 0, 50, 150, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 4000, 5000];
const V = spinV3({ chaine: 8453, game: '0x' + '5a'.repeat(20), bloc: 39000000, spinPrice: '500000', devBps: 1000, potShareBps: 5000, shareBps: TABLE, settleWindow: 8000, sweepIdleS: 2592000 });
const texte = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

async function verifier(M) {
  const e = [];
  const v = (c, m) => { if (!c) e.push(m); };
  const S = M.CHIFFRES.slotsV3;
  v(!!S && S.spinPrice === 500000n && S.devBps === 1000n && S.potShareBps === 5000n && S.fenetre === 8000 && S.shares.map(String).join(',') === PACK_V3.slots[1].args.shareBps.join(','), 'A: slotsV3 = the deployed record (price, cuts, the pack shares, 8000 blocks)');
  const t0 = texte(M.rendre(M.CHIFFRES, null));
  v(/Slots spin 0\.50 USDC Paid through the TBLOCK payment router/.test(t0) && /share of the pot, paid in TBLOCK/.test(t0), 'A: the page shows the V3 slots line and risk');
  v(!/once 256 blocks have passed/.test(t0), 'A: no live-Spin 256-block risk on the page');
  const C = { ...M.CHIFFRES, slotsV3: { spinPrice: BigInt(V.spinPrice), devBps: BigInt(V.devBps), potShareBps: BigInt(V.potShareBps), shares: V.shareBps.map(BigInt),
    probGainBps: V.esperance.probGainBps, partMillioniemes: BigInt(V.esperance.partBpsMillioniemes), fenetre: V.fenetre, sweepIdleS: V.sweepIdleS } };
  const t = texte(M.rendre(C, null));
  const ligne = (t.match(/Slots spin .*?of the time\./) || [''])[0];
  v(/Slots spin 0\.50 USDC Paid through the TBLOCK payment router: 10% \(0\.05 USDC\) stays USDC for TokenizedBlock, the rest buys TBLOCK; 50% of that TBLOCK stays in the slots pot and the rest goes to the holders vault\./.test(ligne), 'B: the router split (' + ligne.slice(0, 220) + ')');
  v(/A win is a share of the pot, paid in TBLOCK by the contract: from 0\.5% to 50% of the pot, by points\. A spin gets a share 21\.06% of the time\./.test(ligne) && !/USDC from the pot|short/.test(ligne), 'B: a win as a share, the odds');
  const risque = (t.match(/Slots: a share of the pot, paid in TBLOCK\..*?holders vault\./) || [''])[0];
  v(/On average a settled spin wins 0\.2560% of the pot/.test(risque) && /within 8000 blocks of its first face block is lost/.test(risque) && /After 30 days without a paid spin, anyone can send what the pot holds to the holders vault\./.test(risque), 'B: the risk: average share, 8000-block window, 30-day sweep (' + risque.slice(0, 200) + ')');
  v(!/once 256 blocks have passed/.test(t) && !/\b256\b/.test(ligne + risque), 'B: no 256-block window for V3');
  return e;
}

let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
const charger = async (src) => { const f = path.join(ICI, 'zz-mut-frais-v3-' + process.pid + '-' + n + '.mjs'); fs.writeFileSync(f, src); try { return await import(pathToFileURL(f).href + '?t=' + Date.now()); } finally { fs.rmSync(f, { force: true }); } };
const e0 = await verifier(await import('./frais-risques.js'));
vu(e0.length === 0, 'A-B on frais-risques.js: ' + (e0.join(' | ') || 'all green'));
const MUT = [
  ['V3 line never used', '    C.slotsV3 ? ligneSlotsV3(C.slotsV3, ligne) : ligne(', '    false ? ligneSlotsV3(C.slotsV3, ligne) : ligne('],
  ['V3 risk never used', '    + (C.slotsV3 ? risqueSlotsV3(C.slotsV3) :', '    + (false ? risqueSlotsV3(C.slotsV3) :'],
  ['V3 window typed 256', "spin not settled within ' + v.fenetre + ' blocks", "spin not settled within ' + 256 + ' blocks"],
  ['V3 pot share typed', "pctV3(v.potShareBps) + ' of that TBLOCK", "'40%' + ' of that TBLOCK"],
  ['V3 record ignored', "  slotsV3: SPIN_V3 ? {", '  slotsV3: null ? {'],
];
let tues = 0;
for (const [nom, de, vers] of MUT) {
  vu(SRC.split(de).length === 2, 'mutant "' + nom + '": unique anchor');
  let e; try { e = await verifier(await charger(SRC.replace(de, () => vers))); } catch (err) { e = ['thrown: ' + err.message]; }
  vu(e.length > 0, 'MUTANT "' + nom + '" turns red');
  if (e.length > 0) tues += 1;
}
console.log('ok slots-v3-frais - ' + n + ' assertions, ' + tues + '/' + MUT.length + ' mutants killed; DOES NOT PROVE the page in a browser nor the chain itself');
