// inscription-signalements.js -- reports on inscribed files and the app's blocklist (Phil 08/12: blocklist + Report, reviewed by a person).
// A report never hides anything by itself: it is counted for Phil to review. A file leaves the app only when Phil puts its block or its hash
// in INSCRIPTION_BLOCKLIST (server env). Nothing is deleted from Base, nothing can be. Kept: block, hash, count, first and last time.
// NOT kept: who reported (no IP, no address); the IP is held in memory only, hashed, for the rate limit, and dropped after the hour.
// PURE: lire/ecrire = the volume, now = the clock.
const ADR = /^0x[0-9a-f]{40}$/, H32 = /^0x[0-9a-f]{64}$/;
export const LIMITES = Object.freeze({ parIpHeure: 5, parJour: 500, maxLignes: 2000 });

/** env text -> the blocklist: block addresses and file hashes, anything else ignored */
export function blocklistDe(texte) {
  return [...new Set(String(texte || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => ADR.test(x) || H32.test(x)))];
}

export function creerSignalements({ lire = () => null, ecrire = () => {}, now = () => Date.now(), hacher = (s) => s } = {}) {
  let st = { lignes: {}, jour: '', duJour: 0 };
  try { const r = lire(); if (r && typeof r.lignes === 'object') st = { ...st, ...r }; } catch (_) { /* start empty */ }
  const ips = new Map();
  function signaler(ip, bloc, hash) {
    const b = String(bloc || '').toLowerCase(), h = String(hash || '').toLowerCase();
    if (!ADR.test(b) || !H32.test(h)) return { ok: false, pourquoi: 'a block address and a file hash are needed' };
    const t = now(), j = new Date(t).toISOString().slice(0, 10);
    if (st.jour !== j) { st.jour = j; st.duJour = 0; }
    if (st.duJour >= LIMITES.parJour) return { ok: false, pourquoi: 'too many reports today, try tomorrow' };
    const k = hacher(String(ip || '?')), v = (ips.get(k) || []).filter((x) => t - x < 3600000);
    if (v.length >= LIMITES.parIpHeure) return { ok: false, pourquoi: 'too many reports from here this hour' };
    v.push(t); ips.set(k, v);
    for (const [kk, vv] of ips) if (!vv.some((x) => t - x < 3600000)) ips.delete(kk);
    const cle = b + ':' + h, l = st.lignes[cle] || { bloc: b, hash: h, n: 0, premier: t, dernier: t };
    l.n++; l.dernier = t; st.lignes[cle] = l; st.duJour++;
    const toutes = Object.entries(st.lignes);
    if (toutes.length > LIMITES.maxLignes) { toutes.sort((x, y) => x[1].dernier - y[1].dernier); for (const [kk] of toutes.slice(0, toutes.length - LIMITES.maxLignes)) delete st.lignes[kk]; }
    try { ecrire(st); } catch (_) { /* memory still holds it */ }
    return { ok: true };
  }
  const liste = () => Object.values(st.lignes).sort((x, y) => y.n - x.n || y.dernier - x.dernier).map((l) => ({ ...l, premier: new Date(l.premier).toISOString(), dernier: new Date(l.dernier).toISOString() }));
  return { signaler, liste, compte: () => ({ lignes: Object.keys(st.lignes).length, duJour: st.duJour }) };
}
