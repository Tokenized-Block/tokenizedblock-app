/* mcp-skin.js — 2026-12-08 (Phil: "toute l'economie TBLOCK doit tourner via les agents"; what the app sells today). A skin for a
 *   block, for the agent's own wallet: the SAME calls the block panel's Skin tab signs (app.html bcMintSkinTblock): skins are sold in
 *   TBLOCK on BlockSkinsTB2 (K of the holders vault V4 pack, skins-tblock.js SKINS_TBLOCK_ADDRESS, imported, never typed).
 *   Read on chain like the page: TBLOCK() must be our TBLOCK, FEE_BPS <= 20 %, DEST, MINT_USD_E18, mintPrice() (the hearts' stored price;
 *   a revert = mints paused). Then the wallet's TBLOCK and allowance, an exact approve of maxTblock (quote + 2 %) only when short, the
 *   mint(block, packed recipe, maxTblock), simulated in one sequence from the wallet (mcp-sim.js). Pure but for the injected rpc.
 * ⛔ The block must be a B20 with code (as tblock_plan_life): a skin is bound to a block; one for an address with no block buys nothing. */
import * as STB from './skins-tblock.js';
import { packRecette } from './blockskins.js';
import { simulerPlan } from './mcp-sim.js';

const B20 = /^0xb20{20}[0-9a-f]{18}$/i;
const ADR = /^0x[0-9a-fA-F]{40}$/;
const bas = (x) => String(x || '').toLowerCase();
const ent359 = (n) => Number.isInteger(n) && n >= 0 && n <= 359;

/** 7 hues in the contract's order: ring turn, ring 1, ring 2, ring 3, edges, core, background -> the app's recipe */
export function recetteDeTeintes(h) {
  if (!Array.isArray(h) || h.length !== 7 || !h.every(ent359)) return null;
  return { id: 'random', angle: h[0], h: [h[1], h[2], h[3]], cube: h[4], noyau: h[5], fond: h[6] };
}

/**
 * @param cfg.rpc (method, params) => result   @param cfg.tblock TBLOCK   @param cfg.contrat the skins contract on sale (default: STB's)
 * @param a.block  @param a.wallet  @param a.hues 7 whole hues 0-359
 */
export async function planSkin(cfg, a = {}) {
  const rpc = cfg.rpc, tb = bas(cfg.tblock), K = bas(cfg.contrat === undefined ? STB.SKINS_TBLOCK_ADDRESS : cfg.contrat);
  const non = (pourquoi, etat = 'REFUSE') => ({ ok: false, etat, pourquoi, calls: [] });
  if (!STB.skinsTblockActif(K)) return non('skins are not on sale on this server', 'NON_MESURE');
  const block = bas(a.block), wallet = bas(a.wallet);
  if (!ADR.test(block)) return non('block must be a 0x address');
  if (!ADR.test(wallet)) return non('wallet must be a 0x address');
  if (!B20.test(block)) return non('this address is not a TokenizedBlock block or stock (a B20 token, 0xb2000…): a skin is bound to a block');
  const recette = recetteDeTeintes(a.hues);
  if (!recette) return non('hues must be 7 whole numbers from 0 to 359: ring turn, ring 1, ring 2, ring 3, edges, core, background');
  let code;
  try { code = String(await rpc('eth_getCode', [block, 'latest'])); } catch { return non('whether this block exists on chain could not be read', 'NON_MESURE'); }
  if (!/^0x[0-9a-f]+$/i.test(code) || code === '0x') return non('this block does not exist on chain yet: sign its birth first (tblock_plan_birth). A skin for an address with no block buys nothing');
  const un = async (sel, data = '') => { const b = String(await rpc('eth_call', [{ to: K, data: '0x' + sel + data }, 'latest'])); if (!/^0x[0-9a-f]{64}$/i.test(b)) throw new Error('not one word'); return b; };
  let tbC, feeBps, dest, usdE18;
  try {
    tbC = '0x' + (await un(STB.SEL_TB.TBLOCK)).slice(-40).toLowerCase();
    feeBps = BigInt(await un(STB.SEL_TB.FEE_BPS)); dest = '0x' + (await un(STB.SEL_TB.DEST)).slice(-40).toLowerCase(); usdE18 = BigInt(await un(STB.SEL_TB.MINT_USD_E18));
  } catch { return non('the skins contract could not be read just now — retry in a moment', 'NON_MESURE'); }
  if (tbC !== tb || feeBps > 2000n) return non('the skins contract does not match this server (token or fee): nothing to sign', 'NON_MESURE');
  let quote;
  try { quote = BigInt(await un(STB.SEL_TB.mintPrice)); } catch { quote = null; }
  if (quote === null || quote <= 0n) return non('mints are paused: the TBLOCK price stored on chain is not fresh, or could not be read. Retry later', 'NON_MESURE');
  let bal, autorise;
  try {
    bal = BigInt(await rpc('eth_call', [{ to: tb, data: '0x70a08231' + wallet.slice(2).padStart(64, '0') }, 'latest']));
    autorise = BigInt(await rpc('eth_call', [{ to: tb, data: '0x' + STB.SEL_TB.allowance + wallet.slice(2).padStart(64, '0') + K.slice(2).padStart(64, '0') }, 'latest']));
  } catch { return non('the wallet\'s TBLOCK balance or allowance could not be read', 'NON_MESURE'); }
  const plan = STB.appelsMintTb({ contrat: K, tblock: tb, block, recette: packRecette(recette), quote, autorise });
  const fee = (quote * feeBps) / 10000n;
  const base = { block, contract: K, hues: a.hues, priceUsd: STB.usdTexteE18(usdE18), quoteTblockRaw: quote.toString(), maxTblockRaw: plan.maxTblock.toString(),
    split: { feeBps: Number(feeBps), toTokenizedBlockRaw: fee.toString(), toDestRaw: (quote - fee).toString(), dest },
    balanceTblockRaw: bal.toString(),
    calls: plan.appels.map((c) => ({ to: c.to, data: c.data, value: c.value, what: c.nom })),
    borne: 'unsigned: the skin is minted to this wallet and bound to this block on chain. You never pay more than maxTblockRaw; if the stored price moves first, the mint pays less or reverts with nothing paid.' };
  /* the page's rule: the balance must cover the price read now (the contract pulls only what is due, never above maxTblock) */
  if (bal < quote) return { ...base, ok: false, etat: 'REFUSE', calls: [], pourquoi: 'this wallet holds ' + bal + ' raw TBLOCK, a skin costs ' + quote + ' raw now: buy TBLOCK first (tblock_plan_swap)' };
  const s = await simulerPlan({ rpc, wallet, base });
  if (!s.nonMesure) return s;
  return { ...base, ok: true, etat: 'APPROBATIONS', simule: false, pourquoi: 'planned but NOT simulated (' + s.nonMesure + '): sign in order' };
}

/** 2026-12-08: /api/skins/prix described only the USDC router skins (v3), which the app no longer sells (skins-tblock.js, 2026-11-23).
 *  This is what is ON SALE, added to that body; the earlier description stays for older readers, marked retired from sale. */
export function skinsEnVenteCorps(tblock, contrat = STB.SKINS_TBLOCK_ADDRESS) {
  if (!STB.skinsTblockActif(bas(contrat))) return null;
  return { format: 'tblock', contract: bas(contrat), token: bas(tblock), mcp: 'tblock_plan_skin',
    steps: [{ call: 'approve(address,uint256)', on: 'TBLOCK', spender: 'contract', amount: 'maxTblock = mintPrice() + 2 %', when: 'only if allowance < maxTblock', exact: true },
      { call: 'mint(address,uint64,uint256)', on: 'contract', args: ['block address', 'packed skin: 7 whole hues 0-359, value i at bit 9*i', 'maxTblock'] }],
    readBack: ['TBLOCK()', 'FEE_BPS()', 'DEST()', 'MINT_USD_E18()', 'mintPrice()'],
    note: 'skins are sold in TBLOCK; mintPrice() reverting means mints are paused until the stored TBLOCK price is refreshed' };
}
