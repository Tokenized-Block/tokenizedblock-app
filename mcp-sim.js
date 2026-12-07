/* mcp-sim.js -- 2026-12-07: one rule for every MCP plan of several calls (an approve then the action, or the BetVault create chain):
 *   the WHOLE sequence is simulated from the wallet in one eth_simulateV1 block (each call sees the state the previous one left), the
 *   lancer-pool.js simulerSequenceLancement already used by the birth and the Bank.
 *   ACCEPTE -> PRET (it passes now); a step reverting -> REFUSE naming the step, no calls; the node not answering -> null, and the caller
 *   keeps its own unsimulated answer (APPROBATIONS said NOT simulated) — a silent node is never a PRET nor a REFUSE.
 *   NE PROUVE PAS: that the chain is the same when the wallet signs (a round may close, a price may move). */
import { simulerSequenceLancement } from './lancer-pool.js';

export async function simulerPlan({ rpc, wallet, base }) {
  const s = await simulerSequenceLancement({ rpc, compte: wallet, appels: base.calls });
  if (s.etat === 'ACCEPTE') return { ok: true, etat: 'PRET', pourquoi: 'the ' + base.calls.length + ' calls simulated in order, in one sequence from this wallet: they pass now', simule: true, ...base };
  if (s.etat === 'REFUSE') return { ...base, ok: false, etat: 'REFUSE', pourquoi: 'the simulation from this wallet is refused at ' + s.pourquoi, etape: s.etape, calls: [] };
  return { nonMesure: s.pourquoi };
}
