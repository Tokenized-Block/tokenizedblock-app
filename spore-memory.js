/* spore-memory.js -- game816 (2026-12-03: "3 Spores alive" for a moment after a deploy, there are 4). What the PAGES show when a Spore is not read yet:
 *   it as it was last read, for 15 minutes at most, kept on the volume across a restart. Display only: no keeper and no sale ever reads it, and a page
 *   checks the chain itself before it asks for a signature. */
const low = (x) => String(x == null ? '' : x).toLowerCase();
export function createSporeMemory({ lire = () => null, ecrire = () => {}, maxMs = 900000, everyMs = 30000, now = () => Date.now() } = {}) {
  const seen = new Map(), accounts = new Map(); let wrote = 0;
  try { for (const x of (lire() || {}).spores || []) if (x && x.sp && x.sp.address && Number.isFinite(x.at)) seen.set(low(x.sp.address), x); } catch (_) { /* starts empty */ }
  return {
    /** the last account computed for a Spore (its worth and its result go together), maxMs at most */
    account(a, l) { const k = low(a); if (l) { accounts.set(k, { at: now(), l }); return l; } const x = accounts.get(k); return x && now() - x.at <= maxMs ? x.l : null; },
    /** the fresh list, then the Spores it misses that were read less than maxMs ago */
    complete(fresh) {
      const t = now(), here = new Set(fresh.map((s) => low(s.address)));
      for (const s of fresh) seen.set(low(s.address), { at: t, sp: { ...s } });
      for (const [k, x] of seen) if (t - x.at > maxMs || x.at > t + 60000) seen.delete(k);
      if (fresh.length && t - wrote >= everyMs) { wrote = t; try { ecrire({ spores: [...seen.values()] }); } catch (_) { /* next time */ } }
      return [...fresh, ...[...seen].filter(([k]) => !here.has(k)).map(([, x]) => ({ ...x.sp }))];
    },
  };
}
