/* agent-vault-strategie.js -- the 24/7 vault's SELL RULES, kept by the server (2026-11-23, Phil: "every agent runs 24/7 with Buy and hold").
 * The rules are OFF-CHAIN but SIGNED by the vault's OWNER: an EIP-191 personal message (agent-vault.js strategyMessage, plain text a
 *   human reads: vault, chain 8453, strategy, sell-loss, take-profit or none, time). It moves no money and cannot be replayed as a
 *   transaction. This module:
 *   - checks the text is EXACTLY one the page writes (parseStrategyMessage), the time is at most 10 minutes old (1 minute ahead at most)
 *     and STRICTLY newer than the last one kept for that vault (no replay), and the numbers (sell-loss 1..19 % and strictly under the
 *     vault's own stop read on chain; take-profit 1..100 % or none);
 *   - counts the request per IP BEFORE recovering the signer (recovering is the expensive step), and at most `enVolMax` chain reads at once;
 *   - recovers the signer (signeur-secp256k1.js recupererAdresse, the repo's own code, no new dependency) and reads the vault's OWNER()
 *     and state() on chain: ONLY eth_call. It never signs, never sends, never writes the chain;
 *   - keeps the last accepted rules per vault, exported / restored as JSON (the server keeps them on its volume next to the vault index;
 *     a restore checks every signature again, and drops what does not recover the owner it names).
 * No signed rules = the vault keeps the earlier rule (keeper-agentvault.js runs the brain, as before). */
import { digestEip191 } from './tblock-hold.js';
import { recupererAdresse } from './signeur-secp256k1.js';
import { SEL, STRATEGY_BOUNDS, decodeAddress, decodeState, parseStrategyMessage, checkStrategy } from './agent-vault.js';

export const STRATEGY_STORE_LIMITS = Object.freeze({ perIpPerMin: 10, enVolMax: 4, vaultsMax: 5000, bodyMax: 4096 });
const ADR = /^0x[0-9a-f]{40}$/, SIG = /^0x[0-9a-fA-F]{130}$/;
const bas = (x) => String(x == null ? '' : x).toLowerCase();

/** the address that signed this text (lowercase); THROWS on a malformed signature */
export function recoverStrategy(message, signature) { return bas(recupererAdresse(digestEip191(message), signature)); }

/**
 * rpc(method, params): the server's chain READER (only eth_call is ever asked); estVault(a): true for a vault listed from the factory's
 *   own events (null: not checked); maintenant(): ms. -> { soumettre, lire, pourKeeper, exporter, restaurer, version, etat }
 */
export function creerStoreStrategie({ rpc, estVault = null, maintenant = () => Date.now(), limites = {}, journal = () => {} } = {}) {
  const L = { ...STRATEGY_STORE_LIMITS, ...limites };
  const regles = new Map(), parIp = { m: -1, n: new Map() };
  let version = 0, enVol = 0;
  const refuse = (code, why, extra = {}) => ({ code, body: { ok: false, why, ...extra } });
  const lireAppel = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
  const publique = (r) => (r ? { vault: r.vault, strategy: r.strategy, sellLossPct: r.sellLossPct, takeProfitPct: r.takeProfitPct, at: r.at, owner: r.owner, message: r.message, signature: r.signature } : null);

  async function soumettre({ message, signature, ip } = {}) {
    const now = maintenant();
    if (typeof message !== 'string' || typeof signature !== 'string' || message.length + signature.length > L.bodyMax) return refuse(400, 'expected { message, signature }');
    if (!SIG.test(signature)) return refuse(400, 'signature: 0x and 65 bytes expected');
    const x = parseStrategyMessage(message);
    if (!x) return refuse(400, 'the text is not one this page writes');
    if (estVault && !estVault(x.vault)) return refuse(404, 'this vault was not made by the app\'s factory');
    if (!(x.at <= now + STRATEGY_BOUNDS.futureMs)) return refuse(409, 'signed at a time ahead of the server clock');
    if (!(now - x.at <= STRATEGY_BOUNDS.maxAgeMs)) return refuse(409, 'signed more than 10 minutes ago: sign again');
    const avant = regles.get(x.vault);
    if (avant && !(x.at > avant.at)) return refuse(409, 'not newer than the rules already saved (a replay)');
    /* the numbers without the stop first (no chain read for an obviously wrong text) */
    const pre = checkStrategy(x, 10000);
    if (!pre.ok) return refuse(400, pre.why);
    if (!avant && regles.size >= L.vaultsMax) return refuse(503, 'the list is full: retry later');
    /* per IP, per minute: counted BEFORE the signature is recovered */
    const m = Math.floor(now / 60000), k = String(ip || '');
    if (parIp.m !== m) { parIp.m = m; parIp.n.clear(); }
    const n = (parIp.n.get(k) || 0) + 1;
    if (n > L.perIpPerMin) return refuse(429, 'too many requests this minute', { retryAfter: 60 - Math.floor((now % 60000) / 1000) });
    parIp.n.set(k, n);
    let signer = null;
    try { signer = recoverStrategy(message, signature); } catch (_) { signer = null; }
    if (!signer) return refuse(401, 'the signature could not be read');
    if (enVol >= L.enVolMax) return refuse(429, 'busy: retry in a few seconds');
    enVol += 1;
    let owner, s;
    try {
      const [o, st] = await Promise.all([lireAppel(x.vault, SEL.OWNER), lireAppel(x.vault, SEL.state)]);
      owner = decodeAddress(o); s = decodeState(st);
    } catch (e) { return refuse(503, 'the vault could not be read on chain right now: nothing saved'); }
    finally { enVol -= 1; }
    if (signer !== owner) return refuse(401, 'the signature is not the vault owner\'s');
    const c = checkStrategy(x, s.caps.stopLossBps);
    if (!c.ok) return refuse(400, c.why);
    /* read again after the awaits: a newer text may have been accepted meanwhile */
    const encore = regles.get(x.vault);
    if (encore && !(x.at > encore.at)) return refuse(409, 'not newer than the rules already saved (a replay)');
    const r = { vault: x.vault, strategy: x.strategy, sellLossPct: x.sellLossPct, takeProfitPct: x.takeProfitPct, at: x.at, owner, message, signature, savedAt: now };
    regles.set(x.vault, r); version += 1;
    journal('[agentvault-rules] ' + x.vault + ': ' + x.strategy + (x.strategy === 'hold' ? ' sell-loss ' + x.sellLossPct + ' % take-profit ' + (x.takeProfitPct === null ? 'none' : x.takeProfitPct + ' %') : ''));
    return { code: 200, body: { ok: true, rules: publique(r) } };
  }

  return {
    soumettre,
    /** what the page reads back (null: nothing signed for this vault) */
    lire: (a) => publique(regles.get(bas(a)) || null),
    /** what the keeper runs on (null: nothing signed: the earlier rule) */
    pourKeeper: (a) => { const r = regles.get(bas(a)); return r ? { strategy: r.strategy, sellLossPct: r.sellLossPct, takeProfitPct: r.takeProfitPct, at: r.at, message: r.message, signature: r.signature } : null; },
    version: () => version,
    etat: () => ({ vaults: regles.size, version }),
    exporter: () => ({ v: 1, regles: [...regles.values()] }),
    /** a restore re-reads every text and re-recovers every signature: what does not match the owner it names is dropped */
    restaurer(d) {
      if (!d || d.v !== 1 || !Array.isArray(d.regles)) return 0;
      let n = 0;
      for (const r of d.regles) {
        const x = r && parseStrategyMessage(r.message);
        if (!x || x.vault !== bas(r.vault) || !ADR.test(bas(r.owner))) continue;
        let signer = null; try { signer = recoverStrategy(r.message, r.signature); } catch (_) { signer = null; }
        if (signer !== bas(r.owner)) continue;
        const avant = regles.get(x.vault);
        if (avant && !(x.at > avant.at)) continue;
        regles.set(x.vault, { vault: x.vault, strategy: x.strategy, sellLossPct: x.sellLossPct, takeProfitPct: x.takeProfitPct, at: x.at, owner: bas(r.owner), message: r.message, signature: r.signature, savedAt: Number(r.savedAt) || x.at });
        n += 1;
      }
      if (n) version += 1;
      return n;
    },
  };
}
