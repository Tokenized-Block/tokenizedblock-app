/* spin-actif.js — WHICH Spin the server serves and settles, read from the records, never typed (Phil 2026-11-12).
 *   Before the noter writes the new Spin into skins-spin-deploiement.js: the live Spin of slots-deploiement.js, exactly as today.
 *   After: the NEW Spin (dev share paid through the TBLOCK payment router), and the earlier Spin as `avant`, so the keeper still settles the
 *   spins played on it before the switch (a spin not settled within 256 blocks is lost).
 * The new Spin is served ONLY if its price, pot share and 16 prizes are the earlier Spin's (the odds and the average the app and the fees
 *   page state, esperanceBrut / probGainBps of slots-deploiement.js, are computed on that table); otherwise the earlier Spin stays served
 *   and `refus` says why. Pure: no network. */
import { SLOTS_DEPLOIEMENT } from './slots-deploiement.js';
import { SKINS_SPIN_DEPLOIEMENT } from './skins-spin-deploiement.js';
import { deployes } from './skins-spin.js';

const ADR = /^0x[0-9a-f]{40}$/i;
const bas = (x) => String(x || '').toLowerCase();

/**
 * @returns {null | { contrat, bloc, config: { usdc, devWallet, spinPrice, potShareBps, prizes }, esperanceBrut, probGainBps,
 *   devRouteur: null | { routeur, vault, devBps, minBatch, maxBatch }, avant: null | { contrat, bloc, table }, refus: string|null }}
 */
export function spinActif(fiche = SLOTS_DEPLOIEMENT, rec = SKINS_SPIN_DEPLOIEMENT) {
  const vieux = fiche && ADR.test(String(fiche.adresse || '')) && Number.isSafeInteger(fiche.bloc) && fiche.bloc > 0
    ? { contrat: bas(fiche.adresse), bloc: fiche.bloc, table: fiche.constructeur.prizes.map(String) } : null;
  const base = (refus) => (vieux ? { contrat: vieux.contrat, bloc: vieux.bloc, config: fiche.constructeur, esperanceBrut: String(fiche.esperanceBrut), probGainBps: Number(fiche.probGainBps),
    devRouteur: null, avant: null, refus } : null);
  const neuf = deployes(rec).spin;
  if (!neuf) return base(null);
  const c = neuf.config;
  if (!vieux) return base('the earlier Spin record has no address: the new Spin is not served');
  const meme = String(c.spinPrice) === String(fiche.constructeur.spinPrice) && Number(c.potShareBps) === Number(fiche.constructeur.potShareBps)
    && Array.isArray(c.prizes) && c.prizes.map(String).join(',') === vieux.table.join(',') && bas(c.usdc) === bas(fiche.constructeur.usdc);
  if (!meme) return base('the new Spin does not keep the price, pot share and prizes of the earlier Spin: not served');
  return {
    contrat: neuf.adresse, bloc: neuf.bloc,
    config: Object.freeze({ usdc: bas(c.usdc), devWallet: bas(c.devWallet), spinPrice: String(c.spinPrice), potShareBps: Number(c.potShareBps), prizes: c.prizes.map(String) }),
    esperanceBrut: String(fiche.esperanceBrut), probGainBps: Number(fiche.probGainBps),
    devRouteur: Object.freeze({ routeur: bas(c.router), vault: bas(c.dest), devBps: Number(c.devBps), minBatch: String(c.minDevBatch), maxBatch: String(c.maxDevBatch) }),
    avant: Object.freeze(vieux), refus: null,
  };
}
export const SPIN_ACTIF = spinActif();

/* ══ 2026-11-19 (owner-approved design): BlockSlotsV3, the slots machine paid THROUGH the TBLOCK payment router (contracts/src/BlockSlotsV3.sol).
 *   Its record is slots-v3-deploiement.js: null = V3 OFF, and nothing above changes (SPIN_ACTIF is the live Spin, exactly as today).
 *   With a VALID record (slots-v3-pay.js deploiementValide, plus a deploy block), SPIN_V3 describes it, with `avant` = the live Spin
 *   (SPIN_ACTIF), so the server's keeper still settles the spins played there before the switch. SPIN_V3 alone serves NOTHING: the
 *   server serves V3 only after sonderV3 read its code AND its fixed rules on chain, equal to the record (otherwise the live Spin stays).
 *   V3 has no payDev: the Spin dev keeper never gets its address (cibleDevKeeper). */
import { SLOTS_V3_DEPLOIEMENT } from './slots-v3-deploiement.js';
import { deploiementValide, esperancePart } from './slots-v3-pay.js';
import { ROUTER as ROUTEUR_PACK, TBLOCK as TBLOCK_PACK, USDC as USDC_PACK } from './economie-pack.js';
import { selecteur as selV3, keccak256Hex as keccakV3 } from './keccak.js';

/**
 * @returns {null | { version: 3, contrat, bloc, routeur, tblock, usdc, spinPrice, devBps, potShareBps, shareBps: string[16],
 *   esperance: { partBpsMillioniemes, probGainBps, potEquilibre }, avant: null | { contrat, bloc, table } }}
 */
export function spinV3(rec = SLOTS_V3_DEPLOIEMENT, v1 = SPIN_ACTIF) {
  if (!deploiementValide(rec) || !Number.isSafeInteger(rec.bloc) || rec.bloc <= 0) return null;
  /* review M-2 / M-1b: the settle window (blocks after the target; EIP-2935 history beyond 256, at most 8191 back) and the idle delay of the
   *   sweep come from the record, and the probe compares both to the contract's SETTLE_WINDOW() and SWEEP_IDLE() */
  if (!Number.isSafeInteger(rec.settleWindow) || rec.settleWindow < 3 || rec.settleWindow > 8189) return null;
  if (!Number.isSafeInteger(rec.sweepIdleS) || rec.sweepIdleS <= 0) return null;
  if (rec.chaine !== undefined && Number(rec.chaine) !== 8453) return null;
  const contrat = bas(rec.game);
  const ev = esperancePart(rec.shareBps);
  const avant = v1 && ADR.test(String(v1.contrat || '')) && bas(v1.contrat) !== contrat
    ? Object.freeze({ contrat: bas(v1.contrat), bloc: v1.bloc, table: Object.freeze(v1.config.prizes.map(String)) }) : null;
  return Object.freeze({
    version: 3, contrat, bloc: rec.bloc, routeur: ROUTEUR_PACK, tblock: bas(TBLOCK_PACK), usdc: USDC_PACK,
    spinPrice: String(BigInt(rec.spinPrice)), devBps: Number(rec.devBps), potShareBps: Number(rec.potShareBps), fenetre: rec.settleWindow, sweepIdleS: rec.sweepIdleS,
    /* 2026-11-20: the runtime code hash the vault V3 pinned for this slot (the record copies it from the frozen pack); the probe compares it */
    codehash: /^0x[0-9a-f]{64}$/.test(String(rec.codehash || '')) ? String(rec.codehash) : null,
    shareBps: Object.freeze(rec.shareBps.map((x) => String(BigInt(x)))),
    esperance: Object.freeze({ partBpsMillioniemes: String(ev.partBpsMillioniemes), probGainBps: ev.probGainBps, potEquilibre: ev.potEquilibre }),
    avant,
  });
}
export const SPIN_V3 = spinV3();

/** the Spin whose payDev the dev keeper may call: the live Spin with a router dev part — NEVER a V3 machine (it has no payDev) */
export function cibleDevKeeper(v1 = SPIN_ACTIF, v3 = SPIN_V3) {
  const c = v1 && v1.devRouteur ? bas(v1.contrat) : null;
  return c && !(v3 && bas(v3.contrat) === c) ? c : null;
}

const mot = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };
export const APPELS_SONDE_V3 = Object.freeze({
  ROUTER: selV3('ROUTER()'), PRICE_USDC: selV3('PRICE_USDC()'), USDC_SPLIT: selV3('USDC_SPLIT()'), POT_SHARE_BPS: selV3('POT_SHARE_BPS()'), SETTLE_WINDOW: selV3('SETTLE_WINDOW()'), SWEEP_IDLE: selV3('SWEEP_IDLE()'),
  shareTable: selV3('shareTable()'), TBLOCK: selV3('TBLOCK()'), wired: selV3('wired()'),
});
/** keccak256 of a runtime code read by eth_getCode (0x + hex) */
export const hashDuCode = (code) => keccakV3(Uint8Array.from((String(code).slice(2).match(/../g) || []).map((x) => parseInt(x, 16))));

/**
 * Pure: do the values READ on chain match the record? lu = { code, router, tblock, prix, devBps, potShareBps, table: bigint[16] } (null = not read).
 * { ok: true } | { ok: false, lu: boolean, pourquoi }  — lu false = a read failed (retry later), lu true = the chain says otherwise (refused).
 */
export function verifierV3Lu(v3, lu) {
  if (!v3) return { ok: false, lu: true, pourquoi: 'no BlockSlotsV3 record' };
  if (!lu || lu.code === null || lu.code === undefined) return { ok: false, lu: false, pourquoi: 'its code was not read' };
  if (!/^0x[0-9a-f]+$/i.test(String(lu.code)) || String(lu.code).length <= 2) return { ok: false, lu: true, pourquoi: 'no code at ' + v3.contrat };
  /* 2026-11-20: the code IS the code the vault pinned (keccak of the runtime code = the record's codehash), and the vault lists the game */
  if (v3.codehash && hashDuCode(lu.code) !== v3.codehash) return { ok: false, lu: true, pourquoi: 'the code at ' + v3.contrat + ' is not the code the record names (code hash)' };
  for (const k of ['router', 'tblock', 'prix', 'devBps', 'potShareBps', 'table', 'fenetre', 'sweepIdle', 'wired']) if (lu[k] === null || lu[k] === undefined) return { ok: false, lu: false, pourquoi: k + ' was not read' };
  if (Number(lu.wired) !== 1) return { ok: false, lu: true, pourquoi: 'wired() is false: the holders vault does not list this game yet' };
  if (bas(lu.router) !== v3.routeur) return { ok: false, lu: true, pourquoi: 'ROUTER() is ' + bas(lu.router) + ', not the pay router' };
  if (bas(lu.tblock) !== v3.tblock) return { ok: false, lu: true, pourquoi: 'TBLOCK() is not the canonical TBLOCK' };
  if (BigInt(lu.prix) !== BigInt(v3.spinPrice)) return { ok: false, lu: true, pourquoi: 'PRICE_USDC() is ' + lu.prix + ', the record says ' + v3.spinPrice };
  if (Number(lu.devBps) !== v3.devBps) return { ok: false, lu: true, pourquoi: 'USDC_SPLIT() dev part is ' + lu.devBps + ' bps, the record says ' + v3.devBps };
  if (Number(lu.potShareBps) !== v3.potShareBps) return { ok: false, lu: true, pourquoi: 'POT_SHARE_BPS() is ' + lu.potShareBps + ', the record says ' + v3.potShareBps };
  if (Number(lu.fenetre) !== v3.fenetre) return { ok: false, lu: true, pourquoi: 'SETTLE_WINDOW() is ' + lu.fenetre + ' blocks, the record says ' + v3.fenetre };
  if (Number(lu.sweepIdle) !== v3.sweepIdleS) return { ok: false, lu: true, pourquoi: 'SWEEP_IDLE() is ' + lu.sweepIdle + ' s, the record says ' + v3.sweepIdleS };
  if (!Array.isArray(lu.table) || lu.table.length !== 16 || lu.table.some((x, k) => BigInt(x) !== BigInt(v3.shareBps[k]))) return { ok: false, lu: true, pourquoi: 'shareTable() differs from the record' };
  return { ok: true };
}

/** reads the V3 machine through an injected `rpc(method, params)` and checks it (verifierV3Lu); never throws */
export async function sonderV3({ rpc, v3 = SPIN_V3 }) {
  if (!v3) return { ok: false, lu: true, pourquoi: 'no BlockSlotsV3 record' };
  const appel = async (sel) => { try { return await rpc('eth_call', [{ to: v3.contrat, data: sel }, 'latest']); } catch (_) { return null; } };
  let code = null; try { code = await rpc('eth_getCode', [v3.contrat, 'latest']); } catch (_) { code = null; }
  if (code === null || String(code).length <= 2) return verifierV3Lu(v3, { code });
  const [r, t, p, s, ps, tab, fw, si, wi] = await Promise.all(['ROUTER', 'TBLOCK', 'PRICE_USDC', 'USDC_SPLIT', 'POT_SHARE_BPS', 'shareTable', 'SETTLE_WINDOW', 'SWEEP_IDLE', 'wired'].map((k) => appel(APPELS_SONDE_V3[k])));
  const adrDe = (h) => { const m = mot(h); return m === null ? null : '0x' + m.toString(16).padStart(40, '0'); };
  const table = tab && String(tab).length === 2 + 16 * 64 ? Array.from({ length: 16 }, (_, k) => mot(tab, k)) : null;
  return verifierV3Lu(v3, { code, router: adrDe(r), tblock: adrDe(t), prix: mot(p), devBps: s ? mot(s, 1) : null, potShareBps: mot(ps), table, fenetre: mot(fw), sweepIdle: mot(si), wired: mot(wi) });
}
