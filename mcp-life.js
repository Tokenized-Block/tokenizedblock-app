/* mcp-life.js — 2026-12-07 (Phil: "every action of the app as MCP"). The Game of Life for agents: read the live season, and plan the
 *   UNSIGNED entry / revive of a block for the agent's own wallet — the same two calls life-block/index.html pay() builds:
 *   approve(TBLOCK -> contract, exactly the price) + enter(block, price). The price is read on chain (entryPrice()), the wallet's TBLOCK
 *   balance too. Entry contract (LE) for a block not in the season; revive contract (LR) for a block in it, or a past-season block replayed.
 *   No final-phase entry (the last 10% of a season), as on the page. Pure but for the injected rpc.
 * ⛔ 2026-12-08 (measured on Base 07/12): LifeEntry takes the TBLOCK for ANY address (an entry for 0x…beef simulates fine) and life-live.js
 *   then adds that address to the season as a colony with no trades: the payment buys nothing. The page only offers the app's blocks; the
 *   agent tool now refuses an address that is not a B20 block or has no code on chain yet (a block whose birth is not signed: eth_getCode
 *   '0x'; a born B20 answers '0xef'). Then the two calls are simulated in one sequence from the wallet (mcp-sim.js), as every plan. */
import { selecteur } from './keccak.js';
import { simulerPlan } from './mcp-sim.js';
/** every TokenizedBlock block and tokenized stock is a B20: 0xb2, twenty zero nibbles, then its own 18 */
export const B20 = /^0xb20{20}[0-9a-f]{18}$/i;

const w32 = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');
const ADR = /^0x[0-9a-fA-F]{40}$/;
export const LIFE_SEL = Object.freeze({ entryPrice: selecteur('entryPrice()'), balanceOf: selecteur('balanceOf(address)'),
  approve: selecteur('approve(address,uint256)'), enter: selecteur('enter(address,uint256)') });
const hex = (s) => (String(s).startsWith('0x') ? String(s) : '0x' + s);

/* LIFE.state() serves the /api/life/live body as a JSON STRING (07/12: the first live call read NON_MESURE because of it) */
const objet = (live) => { if (typeof live !== 'string') return live; try { return JSON.parse(live); } catch { return null; } };
/** the season as an agent needs it: who plays, who wears the crown, how long is left, what entering costs (USD, from the page's help) */
export function etatLife(brut) {
  const live = objet(brut);
  if (!live || !live.ok || !live.season || !live.world) return { ok: false, etat: 'NON_MESURE', pourquoi: 'the live Game of Life season is not running right now' };
  const S = live.season, W = live.world, blocks = W.blocks || [];
  const left = S.end - W.chainBlock, fin = left > 0 && left <= (S.end - S.de) * 0.1;
  const crown = Number.isInteger(W.crown) && blocks[W.crown] ? { adr: blocks[W.crown].adr, sym: blocks[W.crown].sym } : null;
  return { ok: true, etat: 'PRET', season: S.id, startBlock: S.de, endBlock: S.end, chainBlock: W.chainBlock, blocksLeft: Math.max(0, left),
    finalPhase: fin, generation: W.gen, players: blocks.length, crown,
    blocks: blocks.map((b) => ({ adr: b.adr, sym: b.sym, name: b.nom || '', stock: !!b.action })),
    waiting: (S.waiting || []).map((b) => ({ adr: b.adr, sym: b.sym })),
    lastWinner: live.history && live.history[0] ? live.history[0].winner || null : null,
    rule: 'Every block is a colony living by Conway\'s Game of Life; the largest colony wears the crown. Entering a block costs about $2 of TBLOCK for one season; '
      + 'reviving it or replaying it in a later season about $1. Paid to the TBLOCK holders\' vault. tblock_plan_life plans it for your own wallet.' };
}

/**
 * @param o.rpc (method, params) => result   @param o.live the /api/life/live body   @param o.tblock  @param o.le  @param o.lr
 * @param o.block the block to enter   @param o.wallet the payer   @param o.mode 'auto' | 'entry' | 'revive'
 */
export async function planLife({ rpc, live: brut, tblock, le, lr, block, wallet, mode = 'auto' }) {
  const live = objet(brut);
  const refus = (pourquoi) => ({ ok: false, etat: 'REFUSE', pourquoi });
  if (!ADR.test(String(block || ''))) return refus('block must be a 0x address');
  if (!ADR.test(String(wallet || ''))) return refus('wallet must be a 0x address');
  if (!B20.test(String(block))) return refus('this address is not a TokenizedBlock block or stock (a B20 token, 0xb2000…): an entry for it would be paid and buy nothing');
  const e = etatLife(live);
  if (!e.ok) return e;
  if (e.finalPhase) return refus('the final phase of the season has begun: no entry and no revive until the next season');
  const dedans = (live.world.blocks || []).some((b) => String(b.adr).toLowerCase() === String(block).toLowerCase());
  const quoi = mode === 'auto' ? (dedans ? 'revive' : 'entry') : mode;
  if (quoi !== 'entry' && quoi !== 'revive') return refus('mode must be auto, entry or revive');
  if (quoi === 'entry' && dedans) return refus('this block already plays this season: use mode revive');
  const C = quoi === 'entry' ? le : lr;
  if (!C) return refus('the ' + quoi + ' contract is not served on this server');
  let code;
  try { code = String(await rpc('eth_getCode', [block, 'latest'])); } catch { return { ok: false, etat: 'NON_MESURE', pourquoi: 'whether this block exists on chain could not be read' }; }
  if (!/^0x[0-9a-f]+$/i.test(code) || code === '0x') return refus('this block does not exist on chain yet: sign its birth first (tblock_plan_birth), then plan its entry. An entry paid for an address with no block buys nothing');
  let due, bal;
  try { due = BigInt(await rpc('eth_call', [{ to: C, data: hex(LIFE_SEL.entryPrice) }, 'latest'])); }
  catch { return { ok: false, etat: 'NON_MESURE', pourquoi: 'the TBLOCK price is being refreshed on chain: retry in a few minutes' }; }
  try { bal = BigInt(await rpc('eth_call', [{ to: tblock, data: hex(LIFE_SEL.balanceOf) + wa(wallet) }, 'latest'])); }
  catch { return { ok: false, etat: 'NON_MESURE', pourquoi: 'the wallet\'s TBLOCK balance could not be read' }; }
  const calls = [{ to: tblock, data: hex(LIFE_SEL.approve) + wa(C) + w32(due), value: '0x0' },
    { to: C, data: hex(LIFE_SEL.enter) + wa(block) + w32(due), value: '0x0' }];
  const base = { mode: quoi, block, contract: C, priceTblockRaw: due.toString(), balanceTblockRaw: bal.toString(), calls,
    borne: 'unsigned: one approval of exactly this price, then the ' + quoi + ', simulated together from this wallet. If the price moves before you sign, the contract refuses and nothing is taken.' };
  if (bal < due) return { ok: false, etat: 'REFUSE', ...base, pourquoi: 'this wallet holds less TBLOCK than the ' + quoi + ' price (' + due + ' raw): buy TBLOCK first (tblock_plan_swap)' };
  const s = await simulerPlan({ rpc, wallet: String(wallet).toLowerCase(), base });
  if (!s.nonMesure) return s;
  return { ok: true, etat: 'APPROBATIONS', simule: false, ...base, pourquoi: 'planned but NOT simulated (' + s.nonMesure + '): sign in order' };
}
