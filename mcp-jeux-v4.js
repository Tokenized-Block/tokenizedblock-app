/* mcp-jeux-v4.js -- 2026-12-07: the roll and the spin an agent plays are the app's games, the V4 pack (jeux-v4.js: BlockRollsTB R,
 *   BlockSlotsTB S), paid in TBLOCK. Found 07/12: tblock_plan_roll still planned the V3 router roll (rolls-v3 router 0xaba0...) while the
 *   app serves V4 and jeux-v4.js lists the V3 game as RETIRED — an agent would have paid a game the app no longer runs.
 *   Same doctrine: READ, then PLAN unsigned calls for the agent's own wallet; nothing here holds a key, signs or sends.
 *   The plan is the page's (app.html planJeuV4App, TBLOCK path): unit = rollPrice() / spinPrice() read now, n plays, cap = due + 2 %,
 *   an exact approve of the cap when the allowance is short, then roll / rollMany / spin — jeux-v4.js planJeuTblock, one source.
 *   Only a game offertALaVente() accepts is ever planned. Every plan is simulated from the wallet as one eth_simulateV1 sequence (mcp-sim.js).
 *   Pay with USDC: not here — the agent buys TBLOCK first with tblock_plan_swap (said in the refusal).
 *   NE PROUVE PAS: the score (decided by blocks after the play); that the keeper settles (it does today, settle is open to anyone). */
import * as JV4 from './jeux-v4.js';
import { simulerPlan } from './mcp-sim.js';

const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const m64 = (a) => low(a).slice(2).padStart(64, '0');
const mot = (h) => { const m = String(h || '').replace(/^0x/, '').slice(0, 64); return m.length === 64 ? BigInt('0x' + m) : null; };
const tb = (raw) => (Number(raw) / 1e18).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** cfg = { rpc, jeu (the served V4 game, or null), tblock }; a = { genre: 'roll'|'spin', wallet, n, guesses (rolls: one 5-trait array per roll) } */
export async function planJeuV4Agent(cfg, a) {
  const { rpc } = cfg, genre = a.genre, w = low(a.wallet), jeu = low(cfg.jeu), tblock = low(cfg.tblock);
  const non = (pourquoi, etat = 'REFUSE', x = {}) => ({ ok: false, etat, genre, pourquoi, calls: [], ...x });
  if (genre !== 'roll' && genre !== 'spin') return non('roll or spin only');
  if (!ADR.test(w)) return non('wallet must be a whole address');
  if (!ADR.test(jeu) || !ADR.test(tblock)) return non('the ' + (genre === 'roll' ? 'roll' : 'slots') + ' game is not served on this server right now', 'NON_MESURE');
  /* the page's gate: only the V4 games of the receipts record, never a retired one */
  if (!JV4.offertALaVente(jeu)) return non('the game served is not one the app sells: nothing is planned');
  const n = Number(a.n == null ? 1 : a.n);
  if (!Number.isInteger(n) || n < 1 || n > JV4.MAX_BATCH_V4) return non('1 to ' + JV4.MAX_BATCH_V4 + ' plays in one go');
  const g = genre === 'roll' ? Array.from(a.guesses || []) : null;
  if (genre === 'roll' && !g.length) return non('a roll needs a guess (5 traits)');
  const lire = async (to, data) => { try { return mot(await rpc('eth_call', [{ to, data }, 'latest'])); } catch (e) { return { erreur: String((e && e.message) || e) }; } };
  const u = await lire(jeu, '0x' + (genre === 'roll' ? JV4.SEL_V4.rollPrice : JV4.SEL_V4.spinPrice));
  /* the price getter reverts only on NoPrice / StalePrice; any other failure is a node that did not answer */
  if (u && u.erreur) return /revert|Stale|NoPrice/i.test(u.erreur) ? non('the on-chain TBLOCK price is not fresh right now, so the game refuses every play: retry in a few minutes')
    : non('the ' + genre + ' price was not read', 'NON_MESURE');
  if (u === null || u <= 0n) return non('the ' + genre + ' price was not read', 'NON_MESURE');
  const [s, al] = await Promise.all([lire(tblock, '0x' + JV4.SEL_V4.balanceOf + m64(w)), lire(tblock, '0x' + JV4.SEL_V4.allowance + m64(w) + m64(jeu))]);
  if (s === null || al === null || (s && s.erreur) || (al && al.erreur)) return non('the wallet TBLOCK balance or allowance was not read', 'NON_MESURE');
  /* planJeuTblock THROWS on a guess out of its ranges (the page checks before): a refusal here, never a crash of the tool */
  let pj;
  try { pj = JV4.planJeuTblock({ genre, jeu, tblock, unit: u, n, guesses: g ? Array.from({ length: n }, (_, i) => g[i] || g[0]) : null, autorise: al, solde: s }); }
  catch (e) { return non(String((e && e.message) || e) + ' (colorBand 0..5, orbit 0..9, facet 0..18, material 0..8, ornament 0..7)'); }
  if (pj.etat !== 'PRET') return non(pj.sansFonds ? 'the wallet holds ' + tb(s) + ' TBLOCK and ' + n + ' ' + genre + (n > 1 ? 's' : '') + ' need up to ' + tb(pj.cap)
    + ' (the price + 2 %): buy TBLOCK with tblock_plan_swap first' : pj.pourquoi);
  const p = JV4.partage(pj.due, n);
  const base = { genre, game: jeu, wallet: w, plays: n, unitRaw: String(u), dueRaw: String(pj.due), capRaw: String(pj.cap),
    split: { feeRaw: String(p.fee), potRaw: String(p.pot), holdersVaultRaw: String(p.vault) },
    calls: pj.appels.map((c) => ({ to: c.to, data: c.data, value: '0x0', what: c.role })),
    note: (n > 1 ? n + ' ' + genre + 's' : 'One ' + genre) + ' x $0.50 in TBLOCK at the on-chain price = ' + tb(pj.due) + ' TBLOCK (the game never takes more than ' + tb(pj.cap)
      + '): 10 % to TokenizedBlock, the rest half to the ' + (genre === 'roll' ? 'roll' : 'slots') + ' pot, half to the holders vault. A win is a share of the pot, paid in TBLOCK; '
      + 'the score comes from Base blocks after the play and the keeper settles it (anyone may). You can lose what you pay.' };
  const sq = await simulerPlan({ rpc, wallet: w, base });
  if (!sq.nonMesure) return sq;
  return { ok: pj.appels.length > 1, etat: pj.appels.length > 1 ? 'APPROBATIONS' : 'NON_MESURE', pourquoi: 'planned but NOT simulated (' + sq.nonMesure + ')', simule: false, ...base };
}
