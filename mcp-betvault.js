/* mcp-betvault.js -- 2026-12-07 (Phil: "every app action through MCP"): the 24/7 BetVault card of prediction.html (betvault-page.js) as one
 *   MCP tool, tblock_plan_betvault. A BetVault is the agent key of the prediction game for its owner: the server keeper bets from it within
 *   its caps (<= 100 USDC a UTC day); the owner deposits, pauses, changes caps and withdraws at any time. READ then PLAN unsigned calls for
 *   the OWNER's wallet; nothing here holds a key, signs or sends.
 *   create = the page's bvMake sequence, in order: [the owner's agent vault (AgentVault factory) when it has none] -> [setAgent(predicted
 *   BetVault, agent vault, caps) on the game when not offered yet] -> BetVault factory create(keeper, caps, style). The addresses are the
 *   factories' own predict() reads. The whole sequence is simulated in one eth_simulateV1 block (2026-12-07, mcp-sim.js); a node without
 *   it: the first call only, by eth_call, and APPROBATIONS said NOT simulated.
 *   NE PROUVE PAS: that the keeper bets (its own rules, betvault.js planBet). */
import { simulerPlan } from './mcp-sim.js';
import { data, read, SEL, approveNeeded, fmtUsdc, decodeAgent } from './prediction.js';
import { bvData, bvRead, capsCheck, decodeWord, decodeAddress, STYLES } from './betvault.js';

export const BV_ACTIONS = Object.freeze(['create', 'deposit', 'withdraw_all', 'pause', 'resume', 'limits', 'claim']);
const ADR = /^0x[0-9a-f]{40}$/, RAW = /^[1-9][0-9]{0,15}$/, ZERO = '0x' + '0'.repeat(40);
const low = (x) => String(x == null ? '' : x).toLowerCase();

/** cfg = { rpc, factory (BetVault), game, keeper, usdc, av: { factory, stocks, pools (Map stock -> {tickSpacing}), calldata, capsFromPanel, defaults, vaultSurChaine } } */
export async function planBetvault(cfg, a) {
  const { rpc, factory, game, keeper, usdc, av } = cfg;
  const act = low(a && a.action), w = low(a && a.wallet), F = low(factory), G = low(game);
  const non = (pourquoi, etat = 'REFUSE') => ({ ok: false, etat, action: act, pourquoi, calls: [] });
  if (!ADR.test(F) || !ADR.test(G)) return non('there is no 24/7 BetVault on this server');
  if (!BV_ACTIONS.includes(act)) return non('action must be one of ' + BV_ACTIONS.join(', '));
  if (!ADR.test(w)) return non('wallet must be a whole address (the owner)');
  const call = async (to, d) => rpc('eth_call', [{ to, data: d }, 'latest']);
  const lire = async (to, d) => { try { return await call(to, d); } catch (_) { return undefined; } };
  const vh = await lire(F, bvRead.vaultOf(w));
  if (vh === undefined) return non('the BetVault factory was not read', 'NON_MESURE');
  const vault = decodeAddress(vh), aUn = !!(vault && vault !== ZERO);
  const calls = [];
  let extra = {};
  const caps = () => {
    if (!RAW.test(String(a.perBet || '')) || !RAW.test(String(a.perDay || ''))) return { why: 'perBet and perDay are raw USDC (6 decimals), 100000 = 0.10' };
    const style = a.style == null ? 0 : STYLES.indexOf(low(a.style));
    if (style < 0) return { why: 'style must be one of ' + STYLES.join(', ') };
    const why = capsCheck({ perBet: BigInt(a.perBet), perDay: BigInt(a.perDay), style });
    return why ? { why } : { perBet: BigInt(a.perBet), perDay: BigInt(a.perDay), style };
  };
  if (act === 'create') {
    if (aUn) return non('this wallet already has its 24/7 BetVault: ' + vault);
    const c = caps(); if (c.why) return non(c.why);
    if (!ADR.test(low(keeper))) return non('the server keeper is not named: creation is not offered');
    const ph = await lire(F, bvRead.predict(w)), pred = ph === undefined ? null : decodeAddress(ph);
    if (!pred) return non('the BetVault factory\'s predict() was not read', 'NON_MESURE');
    /* the owner's agent vault: the first stock whose predicted vault the game already admits; else plan its creation */
    let agentVault = null;
    for (const s of av.stocks) {
      const v = decodeAddress((await lire(av.factory, read.predict(w, s))) || '0x');
      if (v && decodeWord((await lire(G, read.isFactoryVault(v, w))) || '0x') === 1n) { agentVault = v; break; }
    }
    if (!agentVault) {
      const gf = decodeAddress((await lire(G, SEL.VAULT_FACTORY)) || '0x');
      if (!gf || low(gf) !== low(av.factory)) return non('the game reads another vault factory than this server: nothing offered', 'NON_MESURE');
      const s = av.stocks.map(low).find((x) => av.pools.has(x));
      if (!s) return non('no stock is open for an agent vault right now');
      const ch = await av.vaultSurChaine({ request: rpc, factory: av.factory, owner: w, stock: s });
      if (ch.existe === null) return non(ch.why, 'NON_MESURE');
      if (ch.existe) return non('an agent vault exists at ' + ch.vault + ' but the game does not admit it yet: retry in a minute', 'NON_MESURE');
      const D0 = av.defaults;
      const { caps: vc } = av.capsFromPanel({ perTrade: D0.cap, tradesPerDay: D0.day, volume24h: D0.vol, stopLossPct: D0.loss, paceMin: D0.pace, slippagePct: D0.vcSlip, reverseDelay: D0.vcInverse });
      if (!vc) return non('no starting limits for the agent vault', 'NON_MESURE');
      calls.push({ to: low(av.factory), data: av.calldata.create(s, av.pools.get(s).tickSpacing, vc), value: '0x0', what: 'create your agent vault (the game admits agents only for one)' });
      agentVault = ch.vault;
    }
    const oh = await lire(G, read.offeredAgent(pred, w));
    const offer = oh ? decodeAgent(oh) : null;
    if (!offer || low(offer.owner) !== w) calls.push({ to: G, data: data.setAgent(pred, agentVault, c.perBet, c.perDay), value: '0x0', what: 'admit your 24/7 agent ' + pred + ' in the game' });
    calls.push({ to: F, data: bvData.create(low(keeper), c.perBet, c.perDay, c.style), value: '0x0', what: 'create your 24/7 agent: ' + fmtUsdc(c.perBet) + ' a bet, ' + fmtUsdc(c.perDay) + ' a day at most, style ' + STYLES[c.style] });
    extra = { betVault: pred, agentVault, keeper: low(keeper), next: 'deposit USDC (action deposit) to let it bet' };
  } else {
    if (!aUn) return non('this wallet has no 24/7 BetVault yet: action create first');
    extra = { betVault: vault };
    if (act === 'deposit') {
      if (!RAW.test(String(a.amount || ''))) return non('amount is raw USDC (6 decimals)');
      const amt = BigInt(a.amount);
      const [bh, ah] = await Promise.all([lire(usdc, read.balanceOf(w)), lire(usdc, read.allowance(w, vault))]);
      const bal = decodeWord(bh || '0x'), allow = decodeWord(ah || '0x');
      if (bal === null || allow === null) return non('the wallet USDC or its allowance was not read', 'NON_MESURE');
      if (bal < amt) return non('the wallet holds ' + fmtUsdc(bal) + ' USDC on Base and this needs ' + fmtUsdc(amt));
      const need = approveNeeded(allow, amt);
      if (need !== null) calls.push({ to: low(usdc), data: data.approve(vault, need), value: '0x0', what: 'approve exactly ' + fmtUsdc(need) + ' USDC to your BetVault' });
      calls.push({ to: vault, data: bvData.deposit(amt), value: '0x0', what: 'deposit ' + fmtUsdc(amt) + ' USDC' });
    } else if (act === 'withdraw_all') calls.push({ to: vault, data: bvData.withdrawAll(), value: '0x0', what: 'withdraw everything to your wallet' });
    else if (act === 'pause' || act === 'resume') calls.push({ to: vault, data: bvData.setPaused(act === 'pause'), value: '0x0', what: act + ' its bets' });
    else if (act === 'limits') { const c = caps(); if (c.why) return non(c.why); calls.push({ to: vault, data: bvData.setCaps(c.perBet, c.perDay, c.style), value: '0x0', what: 'new caps: ' + fmtUsdc(c.perBet) + ' a bet, ' + fmtUsdc(c.perDay) + ' a day, style ' + STYLES[c.style] }); }
    else {
      const id = Number(a.market);
      if (!(Number.isSafeInteger(id) && id >= 0)) return non('market must be a market id');
      const p = decodeWord((await lire(G, read.payoutOf(id, vault))) || '0x');
      if (p === null) return non('the payout was not read', 'NON_MESURE');
      if (p === 0n) return non('nothing to claim for your BetVault on market #' + id);
      calls.push({ to: G, data: bvData.claimFor(id, vault), value: '0x0', what: 'claim ' + fmtUsdc(p) + ' USDC from market #' + id + ' into your BetVault' });
      extra.payoutRaw = String(p);
    }
  }
  const base = { action: act, wallet: w, ...extra, calls };
  if (calls.length > 1) {
    /* 2026-12-07: the whole chain (agent vault -> setAgent -> create, or approve -> deposit) as one eth_simulateV1 sequence from the owner:
     *   each call sees what the previous one left (mcp-sim.js). A node without it: the old answer, first call only, said so. */
    const s = await simulerPlan({ rpc, wallet: w, base });
    if (!s.nonMesure) return s;
    extra.nonSimule = s.nonMesure;
  }
  try { await rpc('eth_call', [{ from: w, to: calls[0].to, data: calls[0].data }, 'latest']); }
  catch (e) { return { ...base, ok: false, etat: 'REFUSE', pourquoi: 'the simulation of the first call from this wallet is refused: ' + String((e && e.message) || e).slice(0, 120), calls: [] }; }
  if (calls.length > 1) return { ok: true, etat: 'APPROBATIONS', pourquoi: 'sign in order: only the first call is simulated, the sequence was NOT (' + extra.nonSimule + ')', simule: false, ...base };
  return { ok: true, etat: 'PRET', pourquoi: 'simulated from this wallet: it passes now', ...base };
}
