/* contracts/preparer-prediction-v1.mjs - writes prediction-v1-deploiement.js, the FROZEN unsigned deploy of PredictionMarketV1, from
 *   the reviewed build in D:\tmp\forge-prediction-v1\deploy (REVIEW 2, 2026-11-24). Read-only on the chain (it reads nothing on chain);
 *   nothing is signed or sent.
 *   Usage: node contracts/preparer-prediction-v1.mjs [forgeDir]   (default D:\tmp\forge-prediction-v1)
 * NOTHING IS TYPED: every byte and address is COPIED from the forge files; the owner is COPIED from PACK_V4.deployer
 *   (economie-v4-pack-deploiement.js). The script REFUSES (writes nothing) unless:
 *   - sha256(bytes of creation.hex) = the hash written in creation.sha256 = FROZEN_CREATION_SHA256 (prediction-deployer.js);
 *   - creation.hex starts with initcode.hex; the first four argument words are usdc, vaultFactory, feeRecipient, initialOwner of
 *     constructor-args.json; owner = fee recipient = PACK_V4.deployer; every feed and pool of the 9 assets is an argument word;
 *   - cardinality-calls.json: 54 calls, 9 pools = the constructor's pools in the same order, each call = selector + word(target),
 *     targets strictly increasing per pool and ending at 5401, value 0. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FROZEN_CREATION_SHA256, CARDINALITY_SELECTOR, CARDINALITY_TARGET, recordIntegrity } from '../prediction-deployer.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const racine = path.resolve(ici, '..');
const low = (x) => String(x == null ? '' : x).toLowerCase();
const ADR = /^0x[0-9a-f]{40}$/;

export function construire({ creationHex, initcodeHex, creationShaFile, initcodeShaFile, args, card, packDeployer, generatedAt }) {
  const ko = [];
  const c = low(creationHex).trim(), i = low(initcodeHex).trim();
  if (!/^0x[0-9a-f]+$/.test(c) || c.length % 2) ko.push('creation.hex is not hex');
  const sha = crypto.createHash('sha256').update(Buffer.from(c.slice(2), 'hex')).digest('hex');
  if (sha !== FROZEN_CREATION_SHA256) ko.push('sha256(creation bytes) ' + sha + ' is not the frozen ' + FROZEN_CREATION_SHA256);
  if (!String(creationShaFile).startsWith(sha)) ko.push('creation.sha256 does not name ' + sha);
  if (!c.startsWith(i)) ko.push('creation.hex does not start with initcode.hex');
  const tail = c.slice(i.length);
  const w = (k) => tail.slice(64 * k, 64 * (k + 1));
  const aw = (a) => low(a).slice(2).padStart(64, '0');
  const cf = args.config;
  ['usdc', 'vaultFactory', 'feeRecipient', 'initialOwner'].forEach((k, j) => { if (!ADR.test(low(cf[k])) || w(j) !== aw(cf[k])) ko.push('argument word ' + j + ' is not ' + k); });
  const owner = low(packDeployer);
  if (!ADR.test(owner)) ko.push('PACK_V4.deployer is not an address');
  if (low(cf.initialOwner) !== owner || low(cf.feeRecipient) !== owner) ko.push('owner / fee recipient is not PACK_V4.deployer');
  const words = new Set(tail.match(/.{64}/g) || []);
  const assets = (args.assets || []).map((a) => {
    if (a.pools.length !== 1) ko.push(a.sym + ': not exactly one pool');
    for (const x of [a.feed, ...a.pools]) if (!words.has(aw(x))) ko.push(a.sym + ': ' + low(x) + ' is not an argument word');
    return { sym: a.sym, feed: low(a.feed), pool: low(a.pools[0]), capOff: String(a.capOff), capSession: String(a.capSession), capLong: String(a.capLong) };
  });
  if (assets.length !== 9) ko.push('not 9 assets');
  if (low(card.selector) !== CARDINALITY_SELECTOR || Number(card.target) !== CARDINALITY_TARGET) ko.push('cardinality selector / target');
  const calls = [];
  (card.pools || []).forEach((p, k) => {
    if (!assets[k] || low(p.pool) !== assets[k].pool) ko.push('cardinality pool ' + k + ' is not the constructor pool ' + k);
    let prev = 0;
    for (const x of p.calls || []) {
      const t = Number(x.newCardinalityNext);
      if (low(x.to) !== low(p.pool) || String(x.value) !== '0' || low(x.data) !== CARDINALITY_SELECTOR + t.toString(16).padStart(64, '0') || !(t > prev)) ko.push('call ' + p.sym + ' ' + t + ' malformed');
      prev = t;
      calls.push({ sym: p.sym, pool: low(p.pool), data: low(x.data), newCardinalityNext: t, gasLocalFork: Number(x.estimateGasLocalFork) });
    }
    if (prev !== CARDINALITY_TARGET) ko.push(p.sym + ': the last step is not ' + CARDINALITY_TARGET);
  });
  if (calls.length !== 54) ko.push(calls.length + ' cardinality calls, 54 expected');
  if (ko.length) return { ok: false, ko };
  const rec = {
    chain: 8453, contract: 'PredictionMarketV1', fixture: false, generatedAt,
    source: { sourceSha256: String(initcodeShaFile).match(/source sha256 ([0-9a-f]{64})/)?.[1] || null, initcodeSha256: String(initcodeShaFile).slice(0, 64), review: 'REVIEW 2 (2026-11-24)' },
    owner, feeRecipient: owner, usdc: low(cf.usdc), vaultFactory: low(cf.vaultFactory),
    creationBytes: (c.length - 2) / 2, creationSha256: sha, creation: c,
    assets, cardinality: { selector: CARDINALITY_SELECTOR, target: CARDINALITY_TARGET, calls },
  };
  const bad = recordIntegrity(rec);
  if (bad.length) return { ok: false, ko: bad };
  return { ok: true, rec };
}

export function texte(rec) {
  return '/* prediction-v1-deploiement.js - GENERATED by contracts/preparer-prediction-v1.mjs. DO NOT EDIT BY HAND.\n'
    + ' * The UNSIGNED deploy of PredictionMarketV1 (agents-only YES/NO game), copied from the reviewed build (REVIEW 2, 2026-11-24):\n'
    + ' * the 54 permissionless ring calls (any wallet), then the creation from the owner wallet at its live nonce. Nothing here signs or sends. */\n'
    + 'const freezeDeep = (o) => { if (o && typeof o === "object" && !Object.isFrozen(o)) { Object.values(o).forEach(freezeDeep); Object.freeze(o); } return o; };\n'
    + 'export const PREDICTION_V1 = freezeDeep(' + JSON.stringify(rec, null, 1) + ');\n';
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2] || 'D:\\tmp\\forge-prediction-v1';
  const r = (f) => fs.readFileSync(path.join(dir, 'deploy', f), 'utf8');
  const { PACK_V4 } = await import(pathToFileURL(path.join(racine, 'economie-v4-pack-deploiement.js')).href);
  const out = construire({ creationHex: r('creation.hex'), initcodeHex: r('initcode.hex'), creationShaFile: r('creation.sha256'), initcodeShaFile: r('initcode.sha256'),
    args: JSON.parse(r('constructor-args.json')), card: JSON.parse(r('cardinality-calls.json')), packDeployer: PACK_V4.deployer, generatedAt: new Date().toISOString() });
  if (!out.ok) { console.error('REFUSED, nothing written:\n  ' + out.ko.join('\n  ')); process.exit(1); }
  fs.writeFileSync(path.join(racine, 'prediction-v1-deploiement.js'), texte(out.rec));
  console.log('written prediction-v1-deploiement.js: ' + out.rec.creationBytes + ' bytes, sha256 ' + out.rec.creationSha256 + ', owner ' + out.rec.owner + ', ' + out.rec.cardinality.calls.length + ' ring calls');
}
