/* prediction-switch.js -- which prediction game the server serves, from env, default = the frozen record (nothing changes without env).
 *
 *   PREDICTION_V2_ADDRESS (0x..40 hex), PREDICTION_V2_BLOCK (deploy block, integer)  [PREDICTION_V2_TX optional, 0x..64 hex]
 *     both valid, address != the record's, block > the record's block  => the server switches: reader, keeper, BetVault keeper, relay guard and the
 *     /prediction-v1-deploye.js module that the pages import all follow the v2 address. Anything else (one missing, malformed, same address,
 *     block before the record) => NO switch (stays on the record) and `pourquoi` says why: never a half switch.
 *   PREDICTION_LEGACY_V1 = off  => after a switch, do not keep servicing the old game (default: serviced, settle / expire / claimFor only).
 *   BETVAULT_FACTORY_LEGACY (+ BETVAULT_FACTORY_LEGACY_BLOCK) => the OLD BetVault factory whose vaults are still claimed on the old game
 *     (claim-only). Without it the legacy BetVault claims are off (the vault owners can still claim / withdraw themselves).
 *   PREDICTION_V3_ADDRESS + PREDICTION_V3_BLOCK [+ PREDICTION_V3_TX] (2026-12-05, PredictionMarketV3: K read at strikeAt by lockStrike)
 *     resolved ON TOP of the above: both valid, address != every earlier game, block > the game served before  => the v3 game is served, the
 *     game served before (v2, or the record) becomes the legacy (settle / expire / claimFor only; PREDICTION_LEGACY_V1 = off still turns it off;
 *     BETVAULT_FACTORY_LEGACY = the factory of THAT game). The game before it is no longer serviced at all. Invalid v3 env => no v3 switch,
 *     the v1 / v2 result stands, and `pourquoi` says why.
 * Pure: no I/O. */
const ADR = /^0x[0-9a-f]{40}$/;
const TX = /^0x[0-9a-f]{64}$/;
const ZERO = '0x' + '0'.repeat(40);
const low = (x) => String(x == null ? '' : x).trim().toLowerCase();
const posInt = (x) => { const s = String(x == null ? '' : x).trim(); return /^[0-9]{1,12}$/.test(s) && Number(s) > 0 ? Number(s) : null; };

export const FICHIER_FLUX = Object.freeze({ v1: 'prediction-feed-v1.json', v2: 'prediction-feed-v2.json', v3: 'prediction-feed-v3.json' });

function normaliser(rec) {
  if (!rec || typeof rec !== 'object' || Number(rec.chain) !== 8453) return null;
  const address = low(rec.address);
  if (!ADR.test(address) || address === ZERO) return null;
  return { chain: 8453, address, block: Number.isInteger(Number(rec.block)) && Number(rec.block) > 0 ? Number(rec.block) : 0, tx: TX.test(low(rec.tx)) ? low(rec.tx) : null };
}

export function resoudreJeu({ record = null, env = {} } = {}) {
  const avant = resoudreV2({ record, env });
  const a = low(env.PREDICTION_V3_ADDRESS), b = String(env.PREDICTION_V3_BLOCK == null ? '' : env.PREDICTION_V3_BLOCK).trim();
  if (a === '' && b === '') return avant;
  const prec = avant.actif, v1 = normaliser(record), bloc = posInt(b), tx = low(env.PREDICTION_V3_TX);
  let pourquoi = null;
  if (!ADR.test(a) || a === ZERO) pourquoi = 'PREDICTION_V3_ADDRESS is missing or not a 20-byte address';
  else if (bloc === null) pourquoi = 'PREDICTION_V3_BLOCK is missing or not a positive integer';
  else if ((prec && a === prec.address) || (v1 && a === v1.address)) pourquoi = 'PREDICTION_V3_ADDRESS equals an earlier game';
  else if (prec && bloc <= prec.block) pourquoi = 'PREDICTION_V3_BLOCK is not after the block of the game served before';
  else if (tx !== '' && !TX.test(tx)) pourquoi = 'PREDICTION_V3_TX is not a transaction hash';
  if (pourquoi) return { ...avant, pourquoi: 'no v3 switch: ' + pourquoi + (avant.pourquoi ? '; ' + avant.pourquoi : '') };
  const v3 = { chain: 8453, address: a, block: bloc, tx: tx || null };
  const legacyVoulu = !!prec && low(env.PREDICTION_LEGACY_V1) !== 'off';
  const fac = low(env.BETVAULT_FACTORY_LEGACY), facBloc = posInt(env.BETVAULT_FACTORY_LEGACY_BLOCK);
  return {
    version: 'v3', bascule: true, actif: v3, legacy: legacyVoulu ? prec : null,
    factoryLegacy: legacyVoulu && ADR.test(fac) && fac !== ZERO && facBloc !== null ? { address: fac, block: facBloc } : null,
    fichierActif: FICHIER_FLUX.v3, fichierLegacy: legacyVoulu ? avant.fichierActif : null,
    recordJs: recordJs(v3), pourquoi: avant.pourquoi,
  };
}

function resoudreV2({ record = null, env = {} } = {}) {
  const v1 = normaliser(record);
  const a = low(env.PREDICTION_V2_ADDRESS), b = String(env.PREDICTION_V2_BLOCK == null ? '' : env.PREDICTION_V2_BLOCK).trim();
  const demande = a !== '' || b !== '';
  const base = { version: 'v1', bascule: false, actif: v1, legacy: null, factoryLegacy: null, fichierActif: FICHIER_FLUX.v1, fichierLegacy: null, recordJs: null, pourquoi: null };
  if (!demande) return base;
  const bloc = posInt(b), tx = low(env.PREDICTION_V2_TX);
  let pourquoi = null;
  if (!ADR.test(a) || a === ZERO) pourquoi = 'PREDICTION_V2_ADDRESS is missing or not a 20-byte address';
  else if (bloc === null) pourquoi = 'PREDICTION_V2_BLOCK is missing or not a positive integer';
  else if (v1 && a === v1.address) pourquoi = 'PREDICTION_V2_ADDRESS equals the recorded game';
  else if (v1 && bloc <= v1.block) pourquoi = 'PREDICTION_V2_BLOCK is not after the recorded game block';
  else if (tx !== '' && !TX.test(tx)) pourquoi = 'PREDICTION_V2_TX is not a transaction hash';
  if (pourquoi) return { ...base, pourquoi: 'no switch: ' + pourquoi };
  const v2 = { chain: 8453, address: a, block: bloc, tx: tx || null };
  const legacyVoulu = v1 && low(env.PREDICTION_LEGACY_V1) !== 'off';
  const fac = low(env.BETVAULT_FACTORY_LEGACY), facBloc = posInt(env.BETVAULT_FACTORY_LEGACY_BLOCK);
  return {
    version: 'v2', bascule: true, actif: v2, legacy: legacyVoulu ? v1 : null,
    factoryLegacy: legacyVoulu && ADR.test(fac) && fac !== ZERO && facBloc !== null ? { address: fac, block: facBloc } : null,
    fichierActif: FICHIER_FLUX.v2, fichierLegacy: legacyVoulu ? FICHIER_FLUX.v1 : null,
    recordJs: recordJs(v2), pourquoi: null,
  };
}

/** 08/12 (family.html told bets on the v2 game as "Pays"): every game this server was ever configured to serve (v1 record, v2, v3), the
 *  legacy pass on or off; a game is a game whoever pays it. Pure. */
export function jeuxConnus({ record = null, env = {} } = {}) {
  const a = resoudreJeu({ record, env }), b = resoudreV2({ record, env });
  return [...new Set([a.actif, a.legacy, b.actif, b.legacy, normaliser(record)].filter(Boolean).map((x) => x.address))];
}

/** the text of /prediction-v1-deploye.js when switched: the same export the pages already import, pointing at the new game */
export function recordJs(r) {
  return '/* generated by the server from PREDICTION_V2_* (prediction-switch.js); the repo file keeps the v1 record */\n'
    + 'export const PREDICTION_V1_DEPLOYE = Object.freeze({ chain: ' + r.chain + ", address: '" + r.address + "', tx: " + (r.tx ? "'" + r.tx + "'" : 'null') + ', block: ' + r.block + ' });\n';
}

/** the public, key-free summary for /sante */
export function resumeJeu(j, { legacyPrediction = null, legacyBetVault = null } = {}) {
  return { version: j.version, bascule: j.bascule, jeu: j.actif ? j.actif.address : null, bloc: j.actif ? j.actif.block : null, pourquoi: j.pourquoi,
    legacy: j.legacy ? { jeu: j.legacy.address, factory: j.factoryLegacy ? j.factoryLegacy.address : null, keeper: legacyPrediction, betVaultKeeper: legacyBetVault } : null };
}
