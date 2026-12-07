/* mcp-prediction.js -- 2026-12-07 (Phil: "every app action through MCP"): the prediction game (prediction.html) as two MCP tools.
 *   Same doctrine: READ, or PLAN unsigned calls the agent's own wallet signs. Nothing here holds a key, signs or sends.
 *   - tblock_prediction_markets: the /api/prediction/markets body (lecteurPrediction, one source), trimmed for an agent.
 *   - tblock_plan_prediction: bet (from an ADMITTED agent key, the page's betFlow checks: prediction.js betRefusals + the key's USDC),
 *     claim (payoutOf > 0), settle / expire / lock_strike (anyone, only when prediction.js dueAction says it is due), and the agent setup:
 *     offer_agent (the owner names its key, its vault and caps: setAgent) then accept_agent (the key accepts: acceptAgent).
 *     Every read is on chain at the latest block; every plan is SIMULATED from the wallet (eth_call, or approve + bet as one eth_simulateV1
 *     sequence, 2026-12-07; a node without it leaves APPROBATIONS said NOT simulated).
 *   NE PROUVE PAS: that a market stays open until the agent signs. */
import { simulerPlan } from './mcp-sim.js';
import { SEL, data, read, decodeMarket, decodeAgent, dueAction, betRefusals, approveNeeded, fmtUsdc } from './prediction.js';

export const PRED_ACTIONS = Object.freeze(['bet', 'claim', 'settle', 'expire', 'lock_strike', 'offer_agent', 'accept_agent']);
const ADR = /^0x[0-9a-f]{40}$/, RAW = /^[1-9][0-9]{0,30}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const mot = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };

/** pure: the markets body as an agent reads it */
export function etatPrediction(b) {
  if (!b || b.ok !== true || !b.address) return { ok: false, etat: 'NON_MESURE', pourquoi: (b && (b.why || b.pourquoi)) || 'the prediction game is not read on this server yet: retry in a minute' };
  return { ok: true, etat: 'PRET', contract: low(b.address), paused: !!b.paused, chainTime: b.nowS ?? null, usHoliday: b.usHoliday ?? null,
    open: (b.open || []).map((m) => ({ id: m.id, stock: m.sym, stockAddress: m.stock || null, kind: m.kind, question: m.window, line: m.strike, linePending: !!m.kPending,
      betting: !!m.betting, closesAt: m.closesAt ?? null, resultAt: m.obsEnd ?? null, potYesUsdc: m.potYes, potNoUsdc: m.potNo, sideCapUsdc: m.sideCap, due: m.due || null })),
    due: b.due || null,
    note: 'Bets come from an admitted agent key (offer_agent by its owner, then accept_agent by the key), 0.10 USDC minimum, betting closes 1 hour before the line is read. '
      + 'Anyone may settle a due market. Plan with tblock_plan_prediction.' };
}

/** rpc(method, params) -> result; contrat / usdc: addresses served by this server */
export async function planPrediction({ rpc, contrat, usdc, a }) {
  const act = low(a && a.action), w = low(a && a.wallet), C = low(contrat);
  const non = (pourquoi, etat = 'REFUSE') => ({ ok: false, etat, action: act, pourquoi, calls: [] });
  if (!ADR.test(C)) return non('there is no prediction game on this server');
  if (!PRED_ACTIONS.includes(act)) return non('action must be one of ' + PRED_ACTIONS.join(', '));
  if (!ADR.test(w)) return non('wallet must be a whole address');
  const call = async (to, d) => rpc('eth_call', [{ to, data: d }, 'latest']);
  const sur = async (f) => { try { return await f(); } catch (_) { return undefined; } };
  const needId = ['bet', 'claim', 'settle', 'expire', 'lock_strike'].includes(act);
  const id = needId ? Number(a.market) : null;
  if (needId && !(Number.isSafeInteger(id) && id >= 0)) return non('market must be a market id (tblock_prediction_markets)');
  const calls = [];
  let extra = {};
  if (needId) {
    const [blk, mh] = await Promise.all([sur(() => rpc('eth_getBlockByNumber', ['latest', false])), sur(() => call(C, read.market(id)))]);
    const nowS = blk && blk.timestamp ? Number(BigInt(blk.timestamp)) : null, m = mh ? decodeMarket(mh, id) : null;
    if (nowS === null || mh === undefined) return non('the market or the chain time was not read', 'NON_MESURE');
    if (!m || m.state === 0) return non('no market #' + id + ' on this game');
    if (['settle', 'expire', 'lock_strike'].includes(act)) {
      const due = dueAction(m, nowS), want = act === 'lock_strike' ? 'lockStrike' : act;
      if (due !== want) return non('market #' + id + ' is not due for ' + act + ' now' + (due ? ' (it is due for ' + (due === 'lockStrike' ? 'lock_strike' : due) + ')' : ''));
      calls.push({ to: C, data: act === 'lock_strike' ? data.lockStrike(id) : data[act](id), value: '0x0', what: act + ' market #' + id + ' (anyone may)' });
    } else if (act === 'claim') {
      const p = mot(await sur(() => call(C, read.payoutOf(id, w))));
      if (p === null) return non('the payout was not read', 'NON_MESURE');
      if (p === 0n) return non('nothing to claim for this wallet on market #' + id);
      calls.push({ to: C, data: data.claim(id), value: '0x0', what: 'claim ' + fmtUsdc(p) + ' USDC from market #' + id });
      extra = { payoutRaw: String(p) };
    } else {
      const side = low(a.side) === 'yes' ? 0 : low(a.side) === 'no' ? 1 : null;
      if (!RAW.test(String(a.amount || ''))) return non('amount must be raw USDC units (6 decimals), 100000 = 0.10 USDC');
      const amount = BigInt(a.amount);
      const [agh, sp, ph, bh] = await Promise.all([sur(() => call(C, read.agents(w))), sur(() => call(C, read.spentOnDay(w, Math.floor(nowS / 86400)))),
        sur(() => call(C, SEL.paused)), sur(() => call(usdc, read.balanceOf(w)))]);
      if ([agh, sp, ph, bh].includes(undefined)) return non('the agent, its day, the pause or its USDC was not read', 'NON_MESURE');
      const ag = decodeAgent(agh), bound = !!(ag && !/^0x0{40}$/.test(ag.owner));
      const os = bound ? await sur(() => call(C, read.ownerSideOf(id, ag.owner))) : null;
      if (os === undefined) return non('the owner\'s side was not read', 'NON_MESURE');
      const ko = betRefusals({ market: m, nowS, side, amount, agent: bound ? ag : null, spentToday: mot(sp) ?? 0n, ownerSide: os ? [mot(os, 0), mot(os, 1)] : [0n, 0n], paused: mot(ph) === 1n });
      const bal = mot(bh) ?? 0n;
      if (bal < amount) ko.push('this key holds ' + fmtUsdc(bal) + ' USDC: send it USDC on Base first');
      if (ko.length) return { ...non(ko.join(' · ')), ...(bound ? {} : { setup: 'an owner offers this key (offer_agent), then the key accepts (accept_agent)' }) };
      const allow = mot(await sur(() => call(usdc, read.allowance(w, C))));
      if (allow === null) return non('the USDC allowance was not read', 'NON_MESURE');
      const need = approveNeeded(allow, amount);
      if (need !== null) calls.push({ to: low(usdc), data: data.approve(C, need), value: '0x0', what: 'approve exactly ' + fmtUsdc(need) + ' USDC to the game' });
      calls.push({ to: C, data: data.bet(id, side, amount), value: '0x0', what: 'bet ' + fmtUsdc(amount) + ' USDC on ' + (side === 0 ? 'YES' : 'NO') + ' on market #' + id });
      extra = { side: side === 0 ? 'yes' : 'no', amount: String(amount), owner: ag.owner };
    }
  } else if (act === 'offer_agent') {
    const k = low(a.agent), v = low(a.vault);
    if (!ADR.test(k) || !ADR.test(v) || !RAW.test(String(a.perBet || '')) || !RAW.test(String(a.perDay || ''))) return non('offer_agent needs agent (the key), vault (your agent vault), perBet and perDay (raw USDC)');
    if (BigInt(a.perBet) > BigInt(a.perDay)) return non('perBet above perDay');
    const fv = mot(await sur(() => call(C, read.isFactoryVault(v, w))));
    if (fv === null) return non('the vault was not read', 'NON_MESURE');
    if (fv !== 1n) return non('this vault is not an agent vault of this owner from the game\'s factory');
    calls.push({ to: C, data: data.setAgent(k, v, BigInt(a.perBet), BigInt(a.perDay)), value: '0x0', what: 'offer key ' + k + ': ' + fmtUsdc(a.perBet) + ' a bet, ' + fmtUsdc(a.perDay) + ' a day at most' });
  } else {
    const o = low(a.owner);
    if (!ADR.test(o)) return non('accept_agent needs owner (the wallet that offered this key)');
    const off = await sur(() => call(C, read.offeredAgent(w, o)));
    if (off === undefined) return non('the offer was not read', 'NON_MESURE');
    const d = decodeAgent(off);
    if (!d || d.owner !== o) return non('no offer from ' + o + ' to this key: the owner signs offer_agent first');
    calls.push({ to: C, data: data.acceptAgent(o), value: '0x0', what: 'accept ' + o + ' as this key\'s owner' });
  }
  const base = { action: act, wallet: w, contract: C, ...(needId ? { market: id } : {}), ...extra, calls };
  if (calls.length > 1) {
    /* 2026-12-07: approve + bet as one eth_simulateV1 sequence from the key (mcp-sim.js) */
    const s = await simulerPlan({ rpc, wallet: w, base });
    if (!s.nonMesure) return s;
    return { ok: true, etat: 'APPROBATIONS', pourquoi: 'the exact USDC approve comes first; the sequence was NOT simulated (' + s.nonMesure + ')', simule: false, ...base };
  }
  try { await rpc('eth_call', [{ from: w, to: calls[0].to, data: calls[0].data }, 'latest']); }
  catch (e) { return { ...base, ok: false, etat: 'REFUSE', pourquoi: 'the simulation from this wallet is refused: ' + String((e && e.message) || e).slice(0, 120), calls: [] }; }
  return { ok: true, etat: 'PRET', pourquoi: 'simulated from this wallet: it passes now', ...base };
}
