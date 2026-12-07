/* mcp-tam.js — 2026-12-07 (Phil: "every action of the app as MCP"). TAM art for agents: plan the UNSIGNED mint of a work for the agent's
 *   own wallet, the same path as the TAM tab's Mint button (tam-onglet.js preparerMint):
 *     1. the server's brain draws and certifies a work FOR THIS WALLET (tam-serveur.js choix: bytes replayed on the server, distance to
 *        every minted work), 2. TAM art is read on chain (PRICE_USDC, USDC_SPLIT, ROUTER), 3. a fresh USDC -> TBLOCK quote less 1% and the
 *        router's own floor give minOut, 4. tam-plan.js planMintTamRouteur builds approve(exact 5 USDC -> router) + router.pay(...).
 *   5 USDC: the router keeps the game's dev cut, buys TBLOCK with the rest for the holders vault, TAM art mints the work to the payer.
 *   Dependencies are injected (no network here): choix, lireContrat, devis, plancher, maintenantS. */
import { planMintTamRouteur } from './tam-plan.js';
import { keccak256Hex } from './keccak.js';

const ADR = /^0x[0-9a-fA-F]{40}$/;

/**
 * @param o.pack        economie-pack.js (TAM, ROUTER, payBatch, dataTam, usdcEchange, minimumDepuisDevis, DELAI_PAIEMENT_S, usdcTexte, fmt)
 * @param o.wallet      the payer (the work is drawn for it)
 * @param o.choix       (wallet) => the /api/tam/choix body for this wallet
 * @param o.lireContrat () => { prix, devBps, routeur } read from TAM art
 * @param o.devis       (usdcRaw) => { ok, devis } a fresh USDC -> TBLOCK quote
 * @param o.plancher    (usdcRaw) => the router's minOutFloor for that spend
 * @param o.maintenantS () => the chain's clock (s)
 * @param o.canon       tam-moteur.js canon (the seed when the brain gave none)
 */
export async function planTam({ pack, wallet, choix, lireContrat, devis, plancher, maintenantS, canon, soldeUsdc }) {
  const refus = (pourquoi, etat = 'REFUSE') => ({ ok: false, etat, pourquoi });
  if (!ADR.test(String(wallet || ''))) return refus('wallet must be a 0x address');
  let c;
  try { c = await choix(wallet); } catch (e) { return refus('the brain could not draw a work just now: ' + String((e && e.message) || e).slice(0, 100), 'NON_MESURE'); }
  if (!c || !c.ok || !c.octets || !c.params) return refus('no certified work could be drawn just now' + (c && c.pourquoi ? ': ' + String(c.pourquoi).slice(0, 100) : ''), 'NON_MESURE');
  if (c.certificats && c.certificats.ok === false) return refus('the drawn work did not pass its certificates');
  let lu;
  try { lu = await lireContrat(); } catch { return refus('the TAM art contract could not be read', 'NON_MESURE'); }
  let spend;
  try { spend = pack.usdcEchange(lu.prix, lu.devBps); } catch { return refus('TAM art price or split read on chain is out of bounds'); }
  /* 2026-12-08: an empty wallet got PRET (the plan is not simulated) and router.pay would revert after the approve. The wallet's USDC
   *   is read first; an unread balance is NON_MESURE, never a pass. */
  if (typeof soldeUsdc === 'function') {
    let bal;
    try { bal = BigInt(await soldeUsdc(wallet)); } catch { return refus('the wallet\'s USDC on Base could not be read just now', 'NON_MESURE'); }
    if (bal < BigInt(lu.prix)) return refus('the wallet holds ' + pack.usdcTexte(bal) + ' USDC on Base and the work costs ' + pack.usdcTexte(BigInt(lu.prix))
      + ' USDC: get USDC with tblock_plan_swap (from ETH to ' + pack.USDC + ')');
  }
  let q, f;
  try { q = await devis(spend); } catch { q = null; }
  if (!q || !q.ok) return refus('the TBLOCK quote could not be read just now', 'NON_MESURE');
  try { f = await plancher(spend); } catch { return refus('the router floor could not be read just now', 'NON_MESURE'); }
  const m = pack.minimumDepuisDevis({ devis: q.devis, plancher: f });
  if (!m.ok) return refus(m.why, 'NON_MESURE');
  const P = c.params, paramsJson = JSON.stringify(P);
  const graine = P.graine || keccak256Hex(new TextEncoder().encode(canon(P)));
  const deadline = Number(await maintenantS()) + pack.DELAI_PAIEMENT_S;
  const plan = planMintTamRouteur({ pack, lu, octets: c.octets, graine, paramsJson, minOut: m.minOut, deadline });
  if (plan.etat !== 'PRET') return refus(plan.pourquoi);
  const r = plan.resume;
  return { ok: true, etat: 'PRET', pourquoi: null,
    calls: plan.appels.map((a) => ({ to: a.to, data: a.data, value: a.value, what: a.quoi })),
    work: { bytes: r.octets, keccak: r.empreinte, seed: r.graine, brain: c.cerveau ? { block: c.cerveau.adresse, symbol: c.cerveau.symbole, mood: c.cerveau.humeur } : null,
      family: P.famille || null, operator: P.operateur || null, hash: c.hash || null },
    priceUsdcRaw: r.prixUsdc.toString(), devUsdcRaw: r.devUsdc.toString(), buysTblockUsdcRaw: r.achatUsdc.toString(), minTblockRaw: r.minTblock.toString(), deadline,
    borne: 'unsigned and NOT simulated: one approval of exactly 5 USDC to the TBLOCK payment router, then the payment. The quote lives 10 minutes (deadline); '
      + 'if TBLOCK moves more than 1% before you sign, the router refuses and nothing is taken. The work was drawn for THIS wallet.' };
}
