/* mcp-banque.js -- 2026-12-07 (Phil: "every app action through MCP"): the Bank tab (Morpho Blue markets whose collateral is a tokenized
 *   stock of our registry) as two MCP tools. Same doctrine as the rest: READ, or PLAN unsigned calls the agent's own wallet signs.
 *   - tblock_bank_markets: the markets /api/banque/marches serves (one source), trimmed for an agent; with a wallet, its Morpho positions.
 *   - tblock_plan_bank: the planners of /api/banque/plan (banque-morpho.js), which re-read the market on chain and SIMULATE the whole
 *     sequence before PRET. This module only maps English actions and checks arguments; the planners are passed in (fns).
 *   NE PROUVE PAS: anything the planners do not (their own tests and simulation carry it). */
const ADR = /^0x[0-9a-f]{40}$/, ID = /^0x[0-9a-f]{64}$/, RAW = /^(0|[1-9][0-9]{0,40})$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
export const BANK_ACTIONS = Object.freeze(['borrow', 'basket', 'lend', 'repay', 'withdraw_collateral', 'withdraw_lend']);
export const BASKET_MAX = 5;   /* = banque-morpho.js PANIER_MAX, pinned by the test */

/** pure: the /api/banque/marches body as an agent reads it */
export function etatBanque(r, positions = null) {
  if (!r || r.ok !== true || !Array.isArray(r.marches)) return { ok: false, etat: 'NON_MESURE', pourquoi: (r && r.pourquoi) || 'the Morpho markets are not read: retry in a minute' };
  return { ok: true, etat: 'PRET', source: r.source || 'blue-api.morpho.org', readAt: r.lu || null,
    serviceFeeBps: { borrow: r.fraisEmpruntBps ?? null, lend: r.fraisPretBps ?? null, exit: r.fraisSortieBps ?? null },
    markets: r.marches.map((m) => ({ id: m.id, collateral: { address: m.garantie.adr, symbol: m.garantie.symbole, decimals: m.garantie.decimales },
      loan: { address: m.pret.adr, symbol: m.pret.symbole, decimals: m.pret.decimales }, lltv: m.lltv, listedByMorpho: !!m.listeParMorpho,
      availableRaw: m.disponibleBrut ?? null, supplyUsd: m.offreUsd ?? null, borrowUsd: m.empruntUsd ?? null, utilization: m.utilisation ?? null,
      borrowApy: m.apyEmprunt ?? null, supplyApy: m.apyPret ?? null })),
    ...(positions ? { positions } : {}),
    note: 'Figures from the Morpho API, for choosing. tblock_plan_bank re-reads the market on chain and simulates the whole sequence before it is offered.' };
}

/** maps a tool call to a planner; fns = { emprunter, panier, preter, rembourser, retirer, retirerpret } (each async (args) -> plan) */
export async function planBanque(a, fns) {
  const action = low(a && a.action), wallet = low(a && a.wallet), id = low(a && a.market);
  const non = (pourquoi) => ({ ok: false, etat: 'REFUSE', action, pourquoi, calls: [] });
  if (!BANK_ACTIONS.includes(action)) return non('action must be one of ' + BANK_ACTIONS.join(', '));
  if (!ADR.test(wallet)) return non('wallet must be a whole address');
  const raw = (v) => (v == null || v === '' ? null : RAW.test(String(v)) ? BigInt(v) : undefined);
  let p;
  if (action === 'basket') {
    const lines = Array.isArray(a.lines) ? a.lines : [];
    if (lines.length < 1 || lines.length > BASKET_MAX) return non('basket needs 1 to ' + BASKET_MAX + ' lines {market, collateral, borrow}');
    const lignes = [];
    for (const l of lines) {
      const g = raw(l && l.collateral) ?? 0n, e = raw(l && l.borrow);
      if (!ID.test(low(l && l.market)) || g === undefined || !e) return non('each basket line needs market (bytes32 id), collateral (raw, 0 for none) and borrow (raw, > 0)');
      lignes.push({ id: low(l.market), garantie: g, emprunt: e });
    }
    p = () => fns.panier({ compte: wallet, lignes });
  } else {
    if (!ID.test(id)) return non('market must be a Morpho market id (bytes32): list them with tblock_bank_markets');
    const amount = raw(a.amount), all = a.all === true;
    if (action === 'borrow') {
      const g = raw(a.collateral) ?? 0n, e = raw(a.borrow);
      if (g === undefined || !e) return non('borrow needs borrow (raw units of the loan asset, > 0) and optional collateral (raw units of the stock)');
      p = () => fns.emprunter({ compte: wallet, id, garantie: g, emprunt: e });
    } else if (action === 'repay' || action === 'withdraw_lend') {
      if (!all && !amount) return non(action + ' needs amount (raw units) or all: true');
      p = () => fns[action === 'repay' ? 'rembourser' : 'retirerpret']({ compte: wallet, id, montant: all ? null : amount, tout: all });
    } else {
      if (!amount) return non(action + ' needs amount (raw units, > 0)');
      p = () => fns[action === 'lend' ? 'preter' : 'retirer']({ compte: wallet, id, montant: amount });
    }
  }
  let r;
  try { r = await p(); } catch (e) { return { ok: false, etat: 'NON_MESURE', action, pourquoi: 'plan not built: ' + String((e && e.message) || e).slice(0, 120), calls: [] }; }
  const calls = (r && Array.isArray(r.aSigner) ? r.aSigner : []).map((c) => ({ to: low(c.to), data: c.data, value: c.value || '0x0', ...(c.nom ? { what: c.nom } : {}) }));
  return { ok: r && r.etat === 'PRET', etat: (r && r.etat) || 'NON_MESURE', action, pourquoi: (r && r.pourquoi) || (r && r.etat === 'PRET' ? 'the whole sequence is simulated from this wallet: it passes now' : null),
    calls, summary: (r && r.resume) || null,
    ...(r && r.etat === 'PRET' ? { note: 'Sign in order with the wallet (or one wallet_sendCalls batch). Borrowing can be liquidated if the stock falls: watch the LLTV.' } : {}) };
}
