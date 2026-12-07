/* mcp-life-markets.js -- 2026-12-07 (Phil: "every app action through MCP"): the two Game of Life bets of life-block/index.html as one MCP
 *   tool, tblock_plan_life_bet. READ then PLAN unsigned calls for the agent's own wallet; nothing here holds a key, signs or sends.
 *   - crown  (CrownMarket): which block wears the crown at the end of a 10-minute round; bets on round r = floor((head - genesis) / roundBlocks)
 *     during its first half (the page's cmBet: refused when under BET_MARGIN_BLOCKS of betting is left).
 *   - finale (FinaleMarket V2): which colony is the largest at the season's last block; bets on season `de` while opened(de) and
 *     head < betsUntil(de) - margin (the page's fmBet).
 *   bet = approve(TBLOCK -> market, exactly min x units) + bet(r, block, amount), as the page; min = the market's own minBet() ($0.50 of
 *   TBLOCK at the on-chain price; a stale price reverts and is said). claim = claim(r) when payable_(r, wallet) > 0 (win or refund).
 *   Every plan is simulated from the wallet: a bet alone or a claim by eth_call, approve + bet as one eth_simulateV1 sequence (2026-12-07);
 *   a node that does not answer the sequence leaves APPROBATIONS, said NOT simulated — never PRET, never REFUSE.
 *   NE PROUVE PAS: that the round is still open when the agent signs (30 s of margin, like the page). */
import { selecteur } from './keccak.js';
import { simulerSequenceLancement } from './lancer-pool.js';

export const LIFE_BET_MARKETS = Object.freeze(['crown', 'finale']);
export const BET_MARGIN_BLOCKS = 150;   /* = life-block/index.html BET_MARGIN_BLOCKS (pinned by the test) */
const S = (sig) => '0x' + selecteur(sig).replace(/^0x/, '').slice(0, 8).toLowerCase();
export const LB_SEL = Object.freeze({ minBet: S('minBet()'), bet: S('bet(uint256,address,uint256)'), claim: S('claim(uint256)'), payable: S('payable_(uint256,address)'),
  opened: S('opened(uint256)'), betsUntil: S('betsUntil(uint256)'), approve: S('approve(address,uint256)'), balanceOf: S('balanceOf(address)'), allowance: S('allowance(address,address)') });
const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const w32 = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => low(a).replace(/^0x/, '').padStart(64, '0');
const mot = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };
const tb = (raw) => (Number(raw) / 1e18).toLocaleString('en-US', { maximumFractionDigits: 0 });
const objet = (l) => { if (typeof l !== 'string') return l; try { return JSON.parse(l); } catch { return null; } };

/** cfg = { rpc, tblock, crown: {adresse, genesis, roundBlocks}, finale: {adresse}, live (LIFE.state()) }; a = tool args */
export async function planLifeBet(cfg, a) {
  const { rpc, tblock } = cfg;
  const mk = low(a && a.market), act = low(a && a.action), w = low(a && a.wallet);
  const non = (pourquoi, etat = 'REFUSE') => ({ ok: false, etat, market: mk, action: act, pourquoi, calls: [] });
  if (!LIFE_BET_MARKETS.includes(mk)) return non('market must be crown or finale');
  if (act !== 'bet' && act !== 'claim') return non('action must be bet or claim');
  if (!ADR.test(w)) return non('wallet must be a whole address');
  const M = low(mk === 'crown' ? cfg.crown && cfg.crown.adresse : cfg.finale && cfg.finale.adresse);
  if (!ADR.test(M)) return non('the ' + mk + ' market is not served on this server');
  const call = async (to, d) => rpc('eth_call', [{ to, data: d }, 'latest']);
  const lire = async (to, d) => { try { return await call(to, d); } catch (e) { return { erreur: String((e && e.message) || e) }; } };
  const sim = async (base) => {
    const c = base.calls[base.calls.length - 1];
    try { await rpc('eth_call', [{ from: w, to: c.to, data: c.data }, 'latest']); }
    catch (e) { return { ...base, ok: false, etat: 'REFUSE', pourquoi: 'the simulation from this wallet is refused: ' + String((e && e.message) || e).slice(0, 120), calls: [] }; }
    return { ok: true, etat: 'PRET', pourquoi: 'simulated from this wallet: it passes now', ...base };
  };

  if (act === 'claim') {
    if (!/^[0-9]{1,12}$/.test(String(a.round == null ? '' : a.round))) return non('claim needs round (crown: the round number; finale: the season\'s first block)');
    const r = BigInt(a.round), p = await lire(M, LB_SEL.payable + w32(r) + wa(w));
    if (p && p.erreur) return non('payable_ was not read', 'NON_MESURE');
    const amt = mot(p, 0), refund = mot(p, 1) === 1n;
    if (amt === null) return non('payable_ was not read', 'NON_MESURE');
    if (amt === 0n) return non('nothing to claim for this wallet on ' + mk + ' round ' + r + ' (not decided yet, inside its challenge window, lost, or already claimed)');
    return sim({ market: mk, action: act, wallet: w, round: String(r), amountRaw: String(amt), refund,
      calls: [{ to: M, data: LB_SEL.claim + w32(r), value: '0x0', what: (refund ? 'refund ' : 'claim ') + tb(amt) + ' TBLOCK from ' + mk + ' round ' + r }] });
  }

  /* bet */
  const live = objet(cfg.live), blocks = live && live.world && Array.isArray(live.world.blocks) ? live.world.blocks : null;
  if (!blocks) return non('the live Game of Life season is not running right now', 'NON_MESURE');
  const blk = low(a.block), joueur = blocks.find((b) => low(b.adr) === blk);
  if (!ADR.test(blk) || !joueur) return non('block must be one of the blocks playing this season (tblock_life_state)');
  const units = a.units == null ? 1n : /^[1-9][0-9]{0,2}$/.test(String(a.units)) ? BigInt(a.units) : null;
  if (units === null) return non('units is 1 to 999 times the minimum bet ($0.50 of TBLOCK)');
  let head;
  try { head = Number(BigInt(await rpc('eth_blockNumber', []))); } catch (_) { return non('the chain head was not read', 'NON_MESURE'); }
  let r;
  if (mk === 'crown') {
    const G = Number(cfg.crown.genesis), RB = Number(cfg.crown.roundBlocks);
    if (!(G > 0 && RB > 0)) return non('the crown rounds are not configured', 'NON_MESURE');
    r = Math.floor((head - G) / RB);
    const left = G + r * RB + RB / 2 - head;
    if (left < BET_MARGIN_BLOCKS) return non('bets for crown round ' + r + ' are closed or close in under 30 s; the next round opens in about ' + Math.max(1, Math.ceil((G + (r + 1) * RB - head) * 0.2 / 60)) + ' min');
  } else {
    r = Number(live.season && live.season.de);
    if (!Number.isSafeInteger(r) || r <= 0) return non('the season is not read', 'NON_MESURE');
    const [op, bu] = await Promise.all([lire(M, LB_SEL.opened + w32(r)), lire(M, LB_SEL.betsUntil + w32(r))]);
    if ((op && op.erreur) || (bu && bu.erreur) || mot(op) === null || mot(bu) === null) return non('the season\'s opening was not read', 'NON_MESURE');
    if (mot(op) !== 1n) return non('the finale market has not opened season ' + r + ' yet');
    if (BigInt(head) >= mot(bu) - BigInt(BET_MARGIN_BLOCKS)) return non('finale bets for this season are closed or close in under 30 s (they close about an hour before the season ends)');
  }
  const mn = await lire(M, LB_SEL.minBet);
  /* minBet() reverts only on a stale TBLOCK price (StalePrice); any other failure is a node that did not answer */
  if (mn && mn.erreur) return /revert|StalePrice/i.test(mn.erreur) ? non('the TBLOCK price is being refreshed on chain: retry in a few minutes') : non('minBet was not read', 'NON_MESURE');
  const min = mot(mn); if (min === null || min === 0n) return non('minBet was not read', 'NON_MESURE');
  const amt = min * units;
  const [bh, ah] = await Promise.all([lire(tblock, LB_SEL.balanceOf + wa(w)), lire(tblock, LB_SEL.allowance + wa(w) + wa(M))]);
  const bal = bh && bh.erreur ? null : mot(bh), allow = ah && ah.erreur ? null : mot(ah);
  if (bal === null || allow === null) return non('the wallet TBLOCK balance or allowance was not read', 'NON_MESURE');
  if (bal < amt) return non('the wallet holds ' + tb(bal) + ' TBLOCK and this bet needs ' + tb(amt) + ' (buy TBLOCK with tblock_plan_swap)');
  const calls = [];
  if (allow < amt) calls.push({ to: low(tblock), data: LB_SEL.approve + wa(M) + w32(amt), value: '0x0', what: 'approve exactly ' + tb(amt) + ' TBLOCK to the ' + mk + ' market' });
  calls.push({ to: M, data: LB_SEL.bet + w32(r) + wa(blk) + w32(amt), value: '0x0', what: 'bet ' + tb(amt) + ' TBLOCK on ' + joueur.sym + ' for ' + mk + ' round ' + r });
  const base = { market: mk, action: act, wallet: w, round: String(r), block: blk, symbol: joueur.sym, amountRaw: String(amt), calls,
    note: 'Sign in order (or one wallet_sendCalls batch). The pot goes to who bet on the winner, less the fee; you can lose your stake.' };
  if (calls.length > 1) {
    /* 2026-12-07: approve + bet in ONE eth_simulateV1 sequence from the wallet (the bet sees the approve's allowance). TBLOCK is a b20 native
     *   token (code 0xef): no fork runs it, the real node does — measured live, approve 0x1 then bet 0x1, and the bet alone reverts. */
    const s = await simulerSequenceLancement({ rpc, compte: w, appels: calls });
    if (s.etat === 'ACCEPTE') return { ok: true, etat: 'PRET', pourquoi: 'approve then bet simulated in one sequence from this wallet: it passes now', simule: true, ...base };
    if (s.etat === 'REFUSE') return { ...base, ok: false, etat: 'REFUSE', pourquoi: 'the simulation from this wallet is refused at ' + s.pourquoi, calls: [] };
    return { ok: true, etat: 'APPROBATIONS', pourquoi: 'the exact TBLOCK approve comes first; the sequence was NOT simulated (' + s.pourquoi + ')', simule: false, ...base };
  }
  return sim(base);
}
