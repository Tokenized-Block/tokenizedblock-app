/* spore-liquidity.js -- 2026-12-01 (v1.7, Phil: "the Spores manage their own wallet: if needed sell stocks for cash, help the other, buy
 *   back at the right time"). The IN-PROCESS board between the two keepers that live in serveur-web.js (no HTTP, no disk, no key):
 *   - the Spore keeper (spore-keeper.js) POSTS a bounded liquidity request {body, vault, i, usdc, need, cap, to, reason} when its cash plan
 *     (spore.js planCash) finds no idle USDC to pull; the request is checked here by spore.js verifierDemandeLiquidite (bounded to
 *     max(need, 1 USDC) + 5 %, one of the body's own vaults, a living Spore, for itself or a Spore of the SAME sole person) or refused;
 *   - the vault keeper (keeper-agentvault.js) reads it (pour), SELLS part of that vault's stock through the vault's own trade() and caps,
 *     and marks it sold (vendu) once included; it then never buys back with that vault until the body pulled the cash (or the entry expires);
 *   - the Spore keeper pulls the proceeds on a later round (an ordinary pull) and clears the entry (effacer).
 *   States: open -> sent (the vault keeper's sale is in flight: envoye) -> sold (included: vendu; a reverted sale goes back to open: rouvrir).
 *   effacer on a 'sent' entry only marks it (the feed line of the sale is still written when it is included, then the entry goes).
 *   One request per body at a time (at most one vault). Memory only: a restart forgets the board (the need is recomputed from the chain; the
 *   vault keeper itself refuses a HOLD buy for 24 h after a LIQ1 sale it reads in the vault's own trades).
 *   Review fixes (01/12): a sold entry lives 24 h (it goes earlier only once its proceeds are pulled: effacer); then that body + vault waits
 *   LIQ_COOLDOWN_MS more before a new sale (no sell / buy loop); a request whose sale failed twice (simulation refused, reverted, never
 *   included) is dropped with the same cooldown; a request whose amount changes keeps its id (the vault keeper is not re-armed each round);
 *   annuler drops only a request not yet sent. */
import { verifierDemandeLiquidite } from './spore.js';

const low = (x) => String(x == null ? '' : x).toLowerCase();
export const LIQ_TTL_MS = 12 * 3600 * 1000;   /* an open request waits at most 12 h (a vault's reverse delay is 1 to ~10 h) */
export const LIQ_SOLD_TTL_MS = 24 * 3600 * 1000;   /* sold, not pulled after 24 h: the vault is free to run its rule again (review: was 6 h) */
export const LIQ_COOLDOWN_MS = 24 * 3600 * 1000;   /* then no new sale for that body + vault for 24 h more */
export const LIQ_MAX_TRIES = 2;                     /* a request whose sale failed twice is dropped (and cools down) */
export const LIQ_HISTORY_MAX = 100;

export function creerTableauLiquidite({ maintenant = () => Date.now(), verifier = verifierDemandeLiquidite, journal = () => {} } = {}) {
  const parCorps = new Map();   /* body -> entry */
  const repos = new Map();      /* body|vault -> time from which a new sale is allowed again */
  const cle = (b, v) => low(b) + '|' + low(v);
  const reposer = (e, now) => { repos.set(cle(e.body, e.vault), now + LIQ_COOLDOWN_MS); };
  const historique = [];
  let seq = 0;
  const vivant = (e, now) => e && (e.etat === 'open' ? now - e.at <= LIQ_TTL_MS : e.etat === 'sent' ? now - e.envoyeA <= LIQ_TTL_MS : e.etat === 'sold' ? now - e.venduA <= LIQ_SOLD_TTL_MS : false);
  function purger() { const now = maintenant(); for (const [b, e] of parCorps) if (!vivant(e, now)) { if (e.etat === 'sold') reposer(e, now); parCorps.delete(b); } for (const [k, t] of repos) if (t <= now) repos.delete(k); }
  return {
    /** posts (or refreshes) THE request of a body; throws (nothing stored) when the guard refuses it. A body whose request was already sold
     *  keeps it (no second sale before the pull). -> the entry */
    poser(req, ctx) {
      purger();
      verifier(req, ctx);
      const b = low(req.body), old = parCorps.get(b);
      if (old && (old.etat === 'sold' || old.etat === 'sent')) return { ...old };
      /* review LOW: same vault, another amount: the same request (same id), its figures updated */
      if (old && old.etat === 'open' && old.vault === low(req.vault)) { old.usdc = BigInt(req.usdc); old.need = BigInt(req.need); old.cap = BigInt(req.cap); old.to = low(req.to); old.reason = String(req.reason || ''); return { ...old }; }
      const r = repos.get(cle(b, req.vault));
      if (r !== undefined && maintenant() < r) throw new Error('liquidity: this vault sold for this Spore recently: no new sale before ' + new Date(r).toISOString());
      const e = { id: ++seq, etat: 'open', at: maintenant(), body: b, vault: low(req.vault), i: Number(req.i), usdc: BigInt(req.usdc), need: BigInt(req.need), cap: BigInt(req.cap),
        to: low(req.to), reason: String(req.reason || '') };
      parCorps.set(b, e);
      journal('[spore-liquidity] request ' + e.id + ': ' + b + ' asks ' + e.usdc + ' from vault ' + e.vault + ' (' + e.reason + ')');
      return { ...e };
    },
    /** the live request on a vault, or null */
    pour(vault) { purger(); const v = low(vault); for (const e of parCorps.values()) if (e.vault === v) return { ...e }; return null; },
    /** the live request of a body, or null */
    deCorps(body) { purger(); const e = parCorps.get(low(body)); return e ? { ...e } : null; },
    /** the vault keeper SENT the sale of request `id` (in flight): no second sale, the HOLD rule does not buy with that vault meanwhile */
    envoye(vault, { id, hash } = {}) {
      const v = low(vault);
      for (const e of parCorps.values()) { if (e.vault !== v || e.etat !== 'open' || (id !== undefined && id !== e.id)) continue; e.etat = 'sent'; e.envoyeA = maintenant(); e.hash = low(hash); return true; }
      return false;
    },
    /** the sale reverted or was never included: open again (the vault keeper tries after its cooldown); the 2nd failure drops it */
    rouvrir(vault, { id } = {}) {
      const v = low(vault);
      for (const [b, e] of parCorps) {
        if (e.vault !== v || e.etat !== 'sent' || (id !== undefined && id !== e.id)) continue;
        e.essais = (e.essais || 0) + 1;
        if (e.oublie || e.essais >= LIQ_MAX_TRIES) { parCorps.delete(b); reposer(e, maintenant()); journal('[spore-liquidity] request ' + e.id + ' dropped after ' + e.essais + ' failed sale(s)'); }
        else { e.etat = 'open'; e.at = maintenant(); }
        return true;
      }
      return false;
    },
    /** the vault keeper could not even send it (its simulation refused): counted like a failure */
    echec(vault, { id } = {}) {
      const v = low(vault);
      for (const [b, e] of parCorps) {
        if (e.vault !== v || e.etat !== 'open' || (id !== undefined && id !== e.id)) continue;
        e.essais = (e.essais || 0) + 1;
        if (e.essais >= LIQ_MAX_TRIES) { parCorps.delete(b); reposer(e, maintenant()); journal('[spore-liquidity] request ' + e.id + ' dropped after ' + e.essais + ' refused sale(s)'); }
        return true;
      }
      return false;
    },
    /** the need is gone: drop the request only if nothing was sent for it yet (a sent / sold one waits for its pull or its TTL) */
    annuler(body) { const e = parCorps.get(low(body)); if (e && e.etat === 'open') return parCorps.delete(low(body)); return false; },
    /** the vault keeper's sale of request `id` is included: the entry waits for the pull; a line for the family feed */
    vendu(vault, { id, hash, amountIn = null, usdc = null } = {}) {
      const v = low(vault);
      for (const [b, e] of parCorps) {
        if (e.vault !== v || (e.etat !== 'open' && e.etat !== 'sent') || (id !== undefined && id !== e.id)) continue;
        e.etat = 'sold'; e.venduA = maintenant(); e.hash = low(hash);
        historique.push({ at: new Date(e.venduA).toISOString(), hash: low(hash), kind: 'liquiditySell', body: e.body, to: null, i: e.i, vault: v,
          amount: usdc === null || usdc === undefined ? String(e.usdc) : String(usdc), stockSold: amountIn === null || amountIn === undefined ? null : String(amountIn), why: e.reason || null });
        if (historique.length > LIQ_HISTORY_MAX) historique.splice(0, historique.length - LIQ_HISTORY_MAX);
        journal('[spore-liquidity] request ' + e.id + ' sold, tx ' + hash);
        if (e.oublie) parCorps.delete(b);
        return true;
      }
      return false;
    },
    /** the body's need is met or gone (or its proceeds were pulled): the entry goes (a sale in flight is only marked: see the header) */
    effacer(body) { const e = parCorps.get(low(body)); if (e && e.etat === 'sent') { e.oublie = true; return true; } return parCorps.delete(low(body)); },
    /** the included sales, newest first (memory only) */
    historique: () => historique.map((h) => ({ ...h })).reverse(),
    etat: () => { purger(); return [...parCorps.values()].map((e) => ({ ...e, usdc: String(e.usdc), need: String(e.need), cap: String(e.cap) })); },
  };
}
