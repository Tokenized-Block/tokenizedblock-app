/* banc-switch-v4-fork-20261123.mjs — the V4 game pack switch, PROVEN ON A LOCAL FORK OF BASE (never mainnet):
 *   anvil --base --fork-url https://mainnet.base.org --port 9572   (its own port; killed at the end by the operator)
 * A THROWAWAY test wallet (anvil's unlocked account #0, no key used here) gets TBLOCK (moved from an impersonated holder) and USDC
 * (its balance slot set on the fork), then, with the APP'S OWN calldata builders only:
 *   1. mints a skin on K (skins-tblock.js appelsMintTb, cap +2 %, exact approve);
 *   2. rolls on R paying TBLOCK (jeux-v4.js planJeuTblock);   3. spins on S paying TBLOCK (same);
 *   4. rolls on R paying USDC (tblock-route.js planRouteTblock + jeux-v4.js planJeuUsdc), sent STEP BY STEP with etapeAutorisee before
 *      the approve and the play (the sequential fallback; the one-batch wallet_sendCalls path is not run here);
 *   5. reads playOf(epoch, wallet) on the vault V4 before / after, and settles the rolls and spins (settleMany) after their target.
 * Prints one line per check and a count. Nothing is signed with a key; nothing touches a real network but reads of the fork's origin. */
import * as J from './jeux-v4.js';
import * as STB from './skins-tblock.js';
import { planRouteTblock, devisUsdcVersTblock } from './tblock-route.js';
import { PACK_V4 } from './economie-v4-pack-deploiement.js';
import * as LK from './lock.js';

const RPC = process.env.FORK_RPC || 'http://127.0.0.1:9572';
let id = 0;
const rpc = async (method, params = []) => {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const j = await r.json();
  if (j.error) { const e = new Error(j.error.message || 'rpc error'); e.data = j.error.data; throw e; }
  return j.result;
};
let ok = 0, ko = 0;
const verifier = (c, m) => { if (c) { ok++; console.log('  OK  ' + m); } else { ko++; console.log('  KO  ' + m); } };
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => a.toLowerCase().slice(2).padStart(64, '0');
const call = async (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
const u = async (to, data) => BigInt(await call(to, data));
const TB = PACK_V4.existing.tblock.toLowerCase(), USDC = PACK_V4.existing.usdc.toLowerCase(), LIKES = PACK_V4.existing.likes.toLowerCase();
const bal = (tok, a) => u(tok, '0x' + J.SEL_V4.balanceOf + wa(a));
const allowance = (tok, a, s) => u(tok, '0x' + J.SEL_V4.allowance + wa(a) + wa(s));
async function envoyer(from, a) {
  const h = await rpc('eth_sendTransaction', [{ from, to: a.to, data: a.data, value: a.value || '0x0', gas: '0x' + (3_000_000).toString(16) }]);
  for (let i = 0; i < 50; i++) { const r = await rpc('eth_getTransactionReceipt', [h]); if (r) return r; await new Promise((x) => setTimeout(x, 100)); }
  throw new Error('no receipt ' + h);
}
const tete = async () => Number(BigInt(await rpc('eth_blockNumber')));

const main = async () => {
  const [moi] = await rpc('eth_accounts');
  const chain = Number(BigInt(await rpc('eth_chainId')));
  console.log('fork ' + RPC + ' chain ' + chain + ' block ' + (await tete()) + ' — test wallet = anvil account #0 (throwaway)');
  verifier(chain === 8453, 'the fork is Base (8453)');
  /* the code of the six V4 contracts is on chain at the receipts' addresses */
  for (const [l, a] of Object.entries({ K: J.SKINS_V4, R: J.ROLLS_V4, S: J.SLOTS_V4, V: J.VAULT_V4, Wk: J.WEEKLY_V4, G: J.GUARANTEE_V4 })) verifier(String(await rpc('eth_getCode', [a, 'latest'])).length > 2, l + ' has code at the receipts address');
  for (const g of [J.SKINS_V4, J.ROLLS_V4, J.SLOTS_V4]) { const s = await J.sonderJeuV4({ rpc, jeu: g, tblock: TB }); verifier(s.ok, 'probe ' + g.slice(0, 10) + ' wired, TBLOCK, window: ' + (s.pourquoi || 'ok')); }

  /* the stored price must be fresh, else every play reverts StalePrice (then the bench refreshes nothing: it says so) */
  let unitR, unitS, quoteK;
  try { unitR = await u(J.ROLLS_V4, '0x' + J.SEL_V4.rollPrice); unitS = await u(J.SLOTS_V4, '0x' + J.SEL_V4.spinPrice); quoteK = await u(J.SKINS_V4, '0x' + J.SEL_V4.mintPrice); }
  catch (e) { console.log('  the TBLOCK price is not usable on chain now (' + String(e.message).slice(0, 120) + '): plays not proven'); verifier(false, 'stored price fresh'); return; }
  const prix = await u(LIKES, '0xa035b1fe'); /* LIKES.price(): the hearts contract's stored TBLOCK price */
  verifier(J.prixTblock(PACK_V4.params.rollsPriceUsdE18, prix) === unitR, 'rollPrice() = jeux-v4 prixTblock($0.50, stored price) ' + unitR);
  verifier(J.prixTblock(PACK_V4.params.slotsPriceUsdE18, prix) === unitS, 'spinPrice() = prixTblock($0.50) ' + unitS);
  verifier(J.prixTblock(PACK_V4.params.skinsMintUsdE18, prix) === quoteK, 'mintPrice() = prixTblock($1) ' + quoteK);

  /* fund the throwaway wallet: TBLOCK moved from an impersonated holder (the vault V3), USDC by its balance slot (FiatToken slot 9) */
  /* the vault V4 records a play only for a wallet whose ACTIVE lock covers LIKES.minHold(): the app's own lock batch first */
  const { selecteur } = await import('./keccak.js');
  const minHold = await u(LIKES, selecteur('minHold()'));
  const need = (quoteK + unitR * 3n + unitS * 2n) * 2n + minHold + 10n ** 18n;
  /* the donor: the first of these holders (vaults, the Uniswap v4 PoolManager of Base) that holds enough TBLOCK on the fork */
  const candidats = [J.VAULTS_CLAIM[1].vault, PACK_V4.existing.prevVault, J.VAULT_V4, '0x498581ff718922c3f8e6a244956af099b2652b2b', PACK_V4.existing.contest].map((x) => String(x).toLowerCase());
  let donneur = null;
  for (const c of candidats) { const b = await bal(TB, c); console.log('  donor candidate ' + c.slice(0, 10) + '… holds ' + b); if (b >= need) { donneur = c; break; } }
  if (!donneur) { verifier(false, 'a TBLOCK holder to move test TBLOCK from'); return; }
  await rpc('anvil_setBalance', [donneur, '0x8ac7230489e80000']);
  await rpc('anvil_impersonateAccount', [donneur]);
  const rT = await envoyer(donneur, { to: TB, data: '0xa9059cbb' + wa(moi) + w(need) });
  await rpc('anvil_stopImpersonatingAccount', [donneur]);
  verifier(rT.status === '0x1' && (await bal(TB, moi)) >= need, 'test wallet holds ' + need + ' TBLOCK units (from the impersonated holder)');
  const slot = '0x' + BigInt.asUintN(256, BigInt('0x' + (await import('./keccak.js')).keccak256Hex(Uint8Array.from(Buffer.from(wa(moi) + w(9), 'hex'))).slice(2))).toString(16).padStart(64, '0');
  await rpc('anvil_setStorageAt', [USDC, slot, '0x' + w(50_000_000n)]);
  verifier((await bal(USDC, moi)) === 50_000_000n, 'test wallet holds 50 USDC on the fork');

  verifier(LK.LOCK === PACK_V4.existing.lock.toLowerCase(), 'the app lock (lock.js) is the lock the vault V4 reads');
  const tsL = Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
  const lb = LK.lockBatch({ amount: minHold + 10n ** 18n, jours: 7, maintenantSec: tsL });
  let lockOk = true;
  for (const a of (Array.isArray(lb) ? lb : lb.appels || lb.calls || [])) { const r = await envoyer(moi, a); lockOk = lockOk && r.status === '0x1'; }
  const actif = await u(LK.LOCK, selecteur('activeLockedOf(address)') + wa(moi));
  verifier(lockOk && actif >= minHold, 'test wallet locked ' + actif + ' TBLOCK units with the app lock batch (minHold ' + minHold + ')');
  const ep = await u(LIKES, '0x76671808');
  const play0 = await u(J.VAULT_V4, J.appelPlayOf(J.VAULT_V4, ep, moi).data);
  console.log('  week ' + ep + ', playOf before = ' + play0);

  /* 1. skin mint: the app's builder (skins-tblock.js) with the +2 % cap */
  const rec = 0n; // a recipe of 7 hues 0 (packRecette): the contract checks it
  let planK;
  try { planK = STB.appelsMintTb({ contrat: J.SKINS_V4, tblock: TB, block: TB, recette: rec, quote: quoteK, autorise: await allowance(TB, moi, J.SKINS_V4), slackBps: 200n }); } catch (e) { planK = null; console.log('  skin plan: ' + e.message); }
  verifier(planK && planK.maxTblock === (quoteK * 10200n) / 10000n && planK.appels[0].data.endsWith(w(planK.maxTblock)), 'skin: exact approve of the cap (quote + 2 %)');
  let skinOk = true;
  for (const a of planK ? planK.appels : []) { const r = await envoyer(moi, a); skinOk = skinOk && r.status === '0x1'; if (r.status !== '0x1') console.log('    skin step reverted: ' + a.nom); }
  const play1 = await u(J.VAULT_V4, J.appelPlayOf(J.VAULT_V4, ep, moi).data);
  verifier(skinOk && play1 > play0, 'skin minted on K, play credited in V4: ' + play0 + ' -> ' + play1 + ' (90 % of ' + quoteK + ' = ' + (quoteK - quoteK / 10n) + ')');

  /* 2. roll paid in TBLOCK, 3. spin paid in TBLOCK */
  const pR = J.planJeuTblock({ genre: 'roll', jeu: J.ROLLS_V4, tblock: TB, unit: unitR, n: 2, guesses: [[1, 2, 3, 4, 5], [0, 0, 0, 0, 0]], autorise: await allowance(TB, moi, J.ROLLS_V4), solde: await bal(TB, moi) });
  verifier(pR.etat === 'PRET' && pR.appels.length === 2, 'roll x2 TBLOCK plan: approve exactly ' + pR.cap + ' then rollMany' + (pR.pourquoi ? ' — ' + pR.pourquoi : ''));
  if (pR.etat !== 'PRET') return;
  const rcR = []; for (const a of pR.appels) rcR.push(await envoyer(moi, a));
  const rolled = J.lireRolledV4(rcR[rcR.length - 1].logs, J.ROLLS_V4), paidR = J.lireTblockPaid(rcR[rcR.length - 1].logs, J.ROLLS_V4)[0];
  verifier(rcR.every((r) => r.status === '0x1') && rolled.length === 2 && paidR && paidR.tblock === pR.due, 'rolled x2, TblockPaid = due ' + (paidR && paidR.tblock) + ' (cap ' + pR.cap + ')');
  verifier((await allowance(TB, moi, J.ROLLS_V4)) === pR.cap - pR.due, 'allowance left = cap - due (nothing unlimited)');
  const play2 = await u(J.VAULT_V4, J.appelPlayOf(J.VAULT_V4, ep, moi).data);
  verifier(play2 > play1, 'roll credited in V4: ' + play1 + ' -> ' + play2);
  const pS = J.planJeuTblock({ genre: 'spin', jeu: J.SLOTS_V4, tblock: TB, unit: unitS, n: 1, autorise: await allowance(TB, moi, J.SLOTS_V4), solde: await bal(TB, moi) });
  const rcS = []; for (const a of pS.appels) rcS.push(await envoyer(moi, a));
  const spun = J.lireSpunV4(rcS[rcS.length - 1].logs, J.SLOTS_V4);
  const play3 = await u(J.VAULT_V4, J.appelPlayOf(J.VAULT_V4, ep, moi).data);
  verifier(rcS.every((r) => r.status === '0x1') && spun.length === 1 && play3 > play2, 'spin paid in TBLOCK, credited in V4: ' + play2 + ' -> ' + play3);

  /* 4. roll paid in USDC: the app's planner swap (min out) + exact approve + roll, step by step, each re-checked */
  const pR1 = J.planJeuTblock({ genre: 'roll', jeu: J.ROLLS_V4, tblock: TB, unit: unitR, n: 1, guesses: [[2, 2, 2, 2, 2]], autorise: 0n });
  const tb0 = await bal(TB, moi), us0 = await bal(USDC, moi);
  const pU = await J.planJeuPayeUsdc({ rpc, compte: moi, planRoute: planRouteTblock, devis: devisUsdcVersTblock, planJeu: pR1, tblock: TB, usdc: USDC });
  verifier(pU.etat === 'PRET', 'USDC plan ready: ' + (pU.pourquoi || (pU.usdc + ' USDC units, swap at least ' + pU.swapAuMoins + ' >= cap ' + pU.cap)));
  if (pU.etat === 'PRET') {
    const apr = pU.appels[pU.appels.length - 2];
    verifier(apr.data.endsWith(w(pU.cap)) && pU.swapAuMoins >= pU.cap, 'USDC batch: minimum out covers the cap, approve exactly the cap');
    let toutOk = true;
    for (const s of pU.sequentiel) {
      const chk = J.etapeAutorisee(s.verifier, { solde: await bal(TB, moi), autorise: await allowance(TB, moi, J.ROLLS_V4) });
      if (!chk.ok) { toutOk = false; console.log('    stopped: ' + chk.pourquoi); break; }
      const r = await envoyer(moi, s.appel); if (r.status !== '0x1') { toutOk = false; console.log('    step reverted: ' + s.appel.role); break; }
    }
    const play4 = await u(J.VAULT_V4, J.appelPlayOf(J.VAULT_V4, ep, moi).data);
    verifier(toutOk && play4 > play3, 'roll paid with USDC (swap -> approve -> roll), credited in V4: ' + play3 + ' -> ' + play4 + '; USDC spent ' + (us0 - (await bal(USDC, moi))) + ', TBLOCK change ' + ((await bal(TB, moi)) - tb0));
  }

  /* 5. settle: after the target, settleMany of the rolls and the spin (anyone may: here the player himself) */
  await rpc('anvil_mine', ['0x5']);
  const h = await tete();
  verifier(rolled.every((r) => J.etatReglementV4(r.targetBlock, h) === 'REGLABLE'), 'rolls settleable now (target passed, inside 8000 blocks)');
  const sR = await envoyer(moi, J.appelSettleMany(J.ROLLS_V4, rolled.map((r) => r.rollId)));
  const setR = J.lireSettledV4(sR.logs, J.ROLLS_V4);
  verifier(sR.status === '0x1' && setR.length === 2, 'settleMany rolls: ' + setR.map((x) => '#' + x.id + ' score ' + x.score + ' gain ' + x.gainTblock).join(', '));
  const sS = await envoyer(moi, J.appelSettleMany(J.SLOTS_V4, spun.map((r) => r.spinId)));
  const setS = J.lireSettledV4(sS.logs, J.SLOTS_V4);
  verifier(sS.status === '0x1' && setS.length === 1, 'settleMany spin: ' + setS.map((x) => '#' + x.id + ' points ' + x.points + ' gain ' + x.gainTblock).join(', '));
  /* a retired game is never offered */
  verifier(J.RETIRES_V3.every((c) => !J.offertALaVente(c)) && !J.offertALaVente(STB.SKINS_TBLOCK_RETIRE), 'retired V3 rolls / slots / skins and the earlier TBLOCK skins are never offered');
  console.log('playOf after = ' + (await u(J.VAULT_V4, J.appelPlayOf(J.VAULT_V4, ep, moi).data)));
};
main().then(() => { console.log('\nbanc-switch-v4-fork: ' + ok + ' OK, ' + ko + ' KO'); process.exit(ko ? 1 : 0); }, (e) => { console.log('ERROR ' + (e && e.stack || e)); process.exit(2); });
