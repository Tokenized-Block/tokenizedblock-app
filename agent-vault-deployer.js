/* agent-vault-deployer.js -- PURE (browser and Node): what deployer-agent-vault.html builds and checks to deploy AgentVaultFactory from the
 *   owner's own wallet. The page, contracts/preparer-deploiement-agent-vault.mjs and test-deployer-agent-vault-20261122.mjs call THESE
 *   functions.
 * The record (agent-vault-factory-deploiement.js, generated) holds the factory creation code WITHOUT arguments, the reviewed fingerprints and
 *   the admitted set (USDC, the Aerodrome CL factory, 8 stock / pool / tickSpacing rows), each copied from the file:line its `source` names.
 *   The ONE argument not in the record is the keeper: an immutable gas-only address the owner types in the page.
 * Here:
 *   - motsArguments / creationAvec: abi.encode(usdc, clFactory, keeper, keccak(0xef), stocks, pools, spacings), PORTED from
 *     D:\tmp\forge-agentvault\scripts\deploy-input.mjs factoryCtorArgs (same head of 7 words, same array tails, int24 sign-extended); the
 *     generator refuses to write the record unless this encoding equals deploy-input.mjs AND forge's own dry-run input, byte for byte;
 *   - createAddress: CREATE address for any nonce (ported from the same file);
 *   - controleKeeper: the typed keeper (format, EIP-55 checksum when mixed case, not zero, not the connected wallet, not an admitted
 *     address); controlesAvant: chain 8453, code at USDC / CL factory / each pool, each pool's token0/token1/tickSpacing and getPool,
 *     each stock's 0xef code, the keeper has no code, then a simulation (eth_call: the runtime it returns = the reviewed build, every
 *     immutable checked) and eth_estimateGas x eth_gasPrice;
 *   - verifierRelecture: after the receipt, the transaction (from, no `to`, input = the creation shown), the runtime and its immutables, the
 *     getters, pairCount() and every pairAt(i), VAULT_CODE = CREATE(factory, 1) holding 0x00 ++ the vault init code (as check-deploy does);
 *   - lignesDeploiement / commandeVerification: the three lines for agent-vault-deploiement.js (never edited here) and the second,
 *     independent check to run in D:\tmp\forge-agentvault.
 * No key, no signature, no network of its own: reads go through an injected rpc(method, params). NOTHING HERE SIGNS OR SENDS. */
import { keccak256Hex, selecteur } from './keccak.js';

const ADR = /^0x[0-9a-f]{40}$/;
const ZERO = '0x' + '0'.repeat(40);
const bas = (x) => String(x == null ? '' : x).toLowerCase();
const h0 = (x) => bas(x).replace(/^0x/, '');
const octetsDe = (h) => Uint8Array.from((h0(h).match(/../g) || []).map((x) => parseInt(x, 16)));
const kHex = (h) => keccak256Hex(octetsDe(h));
const sansCode = (c) => c == null || c === '0x' || c === '0x0' || c === '';

/* ── ported from forge-agentvault/scripts/deploy-input.mjs (word, addrWord, rlpUint, createAddress, factoryCtorArgs) ── */
const word = (n) => (BigInt(n) < 0n ? (1n << 256n) + BigInt(n) : BigInt(n)).toString(16).padStart(64, '0');
const addrWord = (a) => {
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) throw new Error('not an address: ' + a);
  return h0(a).padStart(64, '0');
};
function rlpUint(n) {
  n = BigInt(n);
  if (n < 0n) throw new Error('negative nonce');
  if (n === 0n) return '80';
  let hex = n.toString(16); if (hex.length % 2) hex = '0' + hex;
  if (n < 0x80n) return hex;
  return (0x80 + hex.length / 2).toString(16) + hex;
}
/** CREATE address: keccak(rlp([deployer, nonce]))[12:], any nonce */
export function createAddress(deployer, nonce) {
  const payload = '94' + h0(deployer) + rlpUint(nonce);
  const len = payload.length / 2;
  if (len > 55) throw new Error('rlp list too long');
  return '0x' + kHex('0x' + (0xc0 + len).toString(16) + payload).slice(-40);
}
function factoryCtorArgs({ usdc, clFactory, keeper, stockCodehash, stocks, pools, spacings }) {
  const n = stocks.length;
  if (pools.length !== n || spacings.length !== n) throw new Error('array lengths differ');
  const arr = (xs, enc) => word(xs.length) + xs.map(enc).join('');
  const tStocks = arr(stocks, addrWord);
  const tPools = arr(pools, addrWord);
  const tSpac = arr(spacings, (t) => word(t));
  const o1 = 7 * 32;
  const o2 = o1 + tStocks.length / 2;
  const o3 = o2 + tPools.length / 2;
  const ch = h0(stockCodehash);
  if (ch.length !== 64) throw new Error('stockCodehash is not 32 bytes');
  return addrWord(usdc) + addrWord(clFactory) + addrWord(keeper) + ch + word(o1) + word(o2) + word(o3) + tStocks + tPools + tSpac;
}

/* ── EIP-55 ── */
export function checksum(a) {
  const m = h0(a);
  if (!/^[0-9a-f]{40}$/.test(m)) throw new Error('not an address');
  const h = keccak256Hex(new TextEncoder().encode(m)).slice(2);
  return '0x' + [...m].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join('');
}

/** every address the keeper must NOT be: USDC, the CL factory, each admitted stock and pool */
export function adressesAdmises(D) {
  return [bas(D.usdc.valeur), bas(D.clFactory.valeur), ...D.paires.flatMap((p) => [bas(p.stock), bas(p.pool)])];
}

/** the typed keeper, without the chain: { ok, keeper (lowercase) | null, pourquoi: [] } */
export function controleKeeper(D, saisie, { compte = null } = {}) {
  const s = String(saisie == null ? '' : saisie).trim();
  const pourquoi = [];
  if (!/^0x[0-9a-fA-F]{40}$/.test(s)) return { ok: false, keeper: null, pourquoi: ['not an address: 0x followed by 40 hex characters'] };
  const k = s.toLowerCase();
  const casMixte = s.slice(2) !== s.slice(2).toLowerCase() && s.slice(2) !== s.slice(2).toUpperCase();
  if (casMixte && checksum(k) !== s) pourquoi.push('the capital letters do not match the address checksum (a typo?)');
  if (k === ZERO) pourquoi.push('the zero address');
  if (compte && k === bas(compte)) pourquoi.push('this is the connected wallet: the keeper must be a separate gas-only key, never your own wallet');
  if (adressesAdmises(D).includes(k)) pourquoi.push('this is one of the contract addresses the factory is built with, not a key');
  return { ok: pourquoi.length === 0, keeper: k, pourquoi };
}

/** the keeper already running (owner decision 2026-11-22: reuse it), READ on chain: KEEPER() of D.keeperExistant.contrat (the buyback
 *  vault the LP lock keeper runs as). Lowercase address, or null when not read / malformed / zero. Only a prefill: controleKeeper and
 *  controlesAvant still apply to it. */
export async function lireKeeperExistant(D, rpc) {
  const k = D && D.keeperExistant;
  if (!k || !ADR.test(bas(k.contrat)) || k.getter !== 'KEEPER()') return null;
  let w = null; try { w = await rpc('eth_call', [{ to: bas(k.contrat), data: selecteur('KEEPER()') }, 'latest']); } catch (_) { return null; }
  const m = h0(w);
  if (!/^0{24}[0-9a-f]{40}$/.test(m)) return null;
  const a = '0x' + m.slice(24);
  return a === ZERO ? null : a;
}

/** the constructor arguments, the keeper added: the object deploy-input.mjs factoryCtorArgs takes */
export function argsUsine(D, keeper) {
  if (!ADR.test(bas(keeper)) || bas(keeper) === ZERO) throw new Error('no keeper address');
  return { usdc: D.usdc.valeur, clFactory: D.clFactory.valeur, keeper: bas(keeper), stockCodehash: D.stockCodehash,
    stocks: D.paires.map((p) => p.stock), pools: D.paires.map((p) => p.pool), spacings: D.paires.map((p) => p.tickSpacing) };
}
/** abi.encode of the seven constructor arguments (no 0x) */
export function motsArguments(D, keeper) { return factoryCtorArgs(argsUsine(D, keeper)); }
/** the creation data the wallet signs: the frozen code ++ abi.encode(arguments) */
export function creationAvec(D, keeper) { return bas(D.code) + motsArguments(D, keeper); }
/** the keeper word of a creation input (the third argument word after the code), lowercase address or null */
export function keeperDeLInput(D, input) {
  const h = h0(input), c = h0(D.code).length;
  if (h.length < c + 3 * 64 || h.slice(0, c) !== h0(D.code)) return null;
  const w = h.slice(c + 128, c + 192);
  return /^0{24}[0-9a-f]{40}$/.test(w) ? '0x' + w.slice(24) : null;
}

/** is the frozen record intact? sha256Code / keccakCode recomputed by the caller over the BYTES of D.code */
export function verifierFiche(D, sha256Code, keccakCode) {
  const pourquoi = [];
  if (!D || D.chaine !== 8453) pourquoi.push('not Base');
  if (!D || D.contrat !== 'AgentVaultFactory') pourquoi.push('not AgentVaultFactory');
  if (!D || !/^0x[0-9a-f]+$/.test(String(D.code))) pourquoi.push('no creation code');
  else {
    if ((D.code.length - 2) / 2 !== D.octetsCode) pourquoi.push('size differs');
    if (sha256Code !== D.sha256Code) pourquoi.push('sha256 fingerprint differs');
    if (keccakCode !== D.keccakCode) pourquoi.push('keccak fingerprint differs');
  }
  if (!D || !Array.isArray(D.paires) || D.paires.length !== 8) pourquoi.push('not the 8 admitted pairs');
  else if (!D.paires.every((p) => ADR.test(p.stock) && ADR.test(p.pool) && Number.isInteger(p.tickSpacing) && p.tickSpacing > 0)) pourquoi.push('a pair is malformed');
  if (!D || !ADR.test(String(D.usdc && D.usdc.valeur)) || !ADR.test(String(D.clFactory && D.clFactory.valeur))) pourquoi.push('USDC or CL factory missing');
  if (!D || D.stockCodehash !== kHex('0xef')) pourquoi.push('stock code hash is not keccak(0xef)');
  if (!D || !/^0x[0-9a-f]{64}$/.test(String(D.runtimeKeccakMasque)) || !Array.isArray(D.immutables) || D.immutables.length === 0) pourquoi.push('no runtime fingerprint');
  else if (D.immutables.map((x) => x[0]).filter((v, i, a) => a.indexOf(v) === i).sort().join() !== 'CL_FACTORY,INIT_CODE_HASH,KEEPER,STOCK_CODEHASH,USDC,VAULT_CODE') pourquoi.push('immutables are not the six of the factory');
  if (!D || !/^0x[0-9a-f]{64}$/.test(String(D.vaultInitKeccak)) || !/^0x[0-9a-f]{64}$/.test(String(D.vaultBlobKeccak))) pourquoi.push('no vault code fingerprint');
  if (D && D.adresse) pourquoi.push('already deployed');
  return { intacte: pourquoi.length === 0, pourquoi };
}

/** the six immutable words a factory at `usine` built with `keeper` must hold (64 hex, no 0x); usine null = VAULT_CODE not known */
export function motsImmutables(D, keeper, usine) {
  return { USDC: addrWord(D.usdc.valeur), CL_FACTORY: addrWord(D.clFactory.valeur), KEEPER: addrWord(keeper), STOCK_CODEHASH: h0(D.stockCodehash),
    INIT_CODE_HASH: h0(D.vaultInitKeccak), VAULT_CODE: usine ? addrWord(createAddress(usine, 1)) : null };
}

/** a runtime against the frozen build, immutables masked, then each immutable word against its expected value; [] = all equal */
export function controleRuntime(D, code, attendus) {
  const h = h0(code);
  if (h.length / 2 !== Number(D.runtimeOctets)) return ['code size ' + h.length / 2 + ' bytes, the reviewed build has ' + D.runtimeOctets];
  let m = h;
  for (const [, s, l] of D.immutables) m = m.slice(0, 2 * s) + '0'.repeat(2 * l) + m.slice(2 * (s + l));
  const ko = [];
  if (kHex(m) !== D.runtimeKeccakMasque) ko.push('the code is not the reviewed build');
  for (const [nom, s, l] of D.immutables) {
    const w = h.slice(2 * s, 2 * (s + l)), a = attendus ? attendus[nom] : undefined;
    if (a === undefined) ko.push(nom + ': no expected value');
    else if (a === null) continue;
    else if (w !== a) ko.push(nom + ' in the code is 0x' + w + ', expected 0x' + a);
  }
  return ko;
}

const enAdr = (w) => { const m = h0(w); return m.length >= 64 && /^[0-9a-f]+$/.test(m) ? '0x' + m.slice(24, 64) : null; };
const enNb = (w, i = 0) => { const m = h0(w).slice(64 * i, 64 * (i + 1)); return m.length === 64 && /^[0-9a-f]+$/.test(m) ? BigInt('0x' + m) : null; };
const enInt = (w, i = 0) => { const v = enNb(w, i); return v === null ? null : Number(v >= 1n << 255n ? v - (1n << 256n) : v); };
const adrMot = (w, i) => { const m = h0(w).slice(64 * i, 64 * (i + 1)); return m.length === 64 ? '0x' + m.slice(24) : null; };
async function appel(rpc, to, data) { try { return await rpc('eth_call', [{ to, data }, 'latest']); } catch (_) { return null; } }
const S = (sig) => selecteur(sig);

/** ETH from wei, 6 decimals shown */
export function enEth(wei) {
  const w = BigInt(wei), e = 10n ** 18n;
  const f = (w % e) * 10n ** 6n / e;
  return String(w / e) + '.' + f.toString().padStart(6, '0');
}

/** live checks before the button: { ok, lignes: [{ ok, quoi, vu }], gaz: { estime, prix, coutWei } | null, keeperSolde: wei | null }.
 *  `from` = the connected wallet; `keeper` = the typed keeper (lowercase) or null (then ok is false). */
export async function controlesAvant(D, rpc, { from = null, keeper = null } = {}) {
  const lignes = [];
  const t = (ok, quoi, vu = '') => { lignes.push({ ok: !!ok, quoi, vu: String(vu) }); return !!ok; };
  let gaz = null, keeperSolde = null;
  const chaine = await rpc('eth_chainId', []).catch(() => null);
  let base = false; try { base = chaine !== null && BigInt(chaine) === 8453n; } catch (_) { base = false; }
  if (!t(base, 'Network is Base (8453)', chaine === null ? 'not read' : (() => { try { return String(BigInt(chaine)); } catch (_) { return String(chaine); } })())) {
    t(false, 'The other checks', 'not run: switch your wallet to Base, then run the checks again');
    return { ok: false, lignes, gaz, keeperSolde };
  }
  const usdc = bas(D.usdc.valeur), clf = bas(D.clFactory.valeur);
  for (const [a, quoi] of [[usdc, 'USDC has code'], [clf, 'Aerodrome CL factory has code']]) {
    const c = await rpc('eth_getCode', [a, 'latest']).catch(() => null);
    t(!sansCode(c), quoi, c == null ? 'not read' : sansCode(c) ? 'no code at ' + a : ((c.length - 2) / 2) + ' bytes');
  }
  for (const p of D.paires) {
    const stock = bas(p.stock), pool = bas(p.pool);
    const cp = await rpc('eth_getCode', [pool, 'latest']).catch(() => null);
    t(!sansCode(cp), p.symbole + ' pool has code', cp == null ? 'not read' : sansCode(cp) ? 'no code at ' + pool : ((cp.length - 2) / 2) + ' bytes');
    const t0 = enAdr(await appel(rpc, pool, S('token0()'))), t1 = enAdr(await appel(rpc, pool, S('token1()')));
    const paire = t0 && t1 && ((t0 === usdc && t1 === stock) || (t0 === stock && t1 === usdc));
    t(paire, p.symbole + ' pool trades USDC against ' + p.symbole, (t0 || 'not read') + ' / ' + (t1 || 'not read'));
    const ts = enInt(await appel(rpc, pool, S('tickSpacing()')));
    t(ts !== null && ts === p.tickSpacing, p.symbole + ' pool tick spacing is ' + p.tickSpacing, ts === null ? 'not read' : String(ts));
    const gp = enAdr(await appel(rpc, clf, S('getPool(address,address,int24)') + addrWord(usdc) + addrWord(stock) + word(p.tickSpacing)));
    t(gp !== null && gp === pool, p.symbole + ' pool is the CL factory\'s own pool for this pair', gp || 'not read');
    const cs = await rpc('eth_getCode', [stock, 'latest']).catch(() => null);
    t(bas(cs) === '0xef', p.symbole + ' stock is a tokenized stock (its code is the 0xef marker)', cs == null ? 'not read' : (bas(cs) === '0xef' ? '0xef' : ((String(cs).length - 2) / 2) + ' bytes'));
  }
  if (!keeper) { t(false, 'Keeper address', 'not entered yet'); return { ok: false, lignes, gaz, keeperSolde }; }
  const ck = controleKeeper(D, keeper, { compte: from });
  t(ck.ok, 'Keeper address is a separate address (not your wallet, not a contract of this list)', ck.ok ? keeper : ck.pourquoi.join('; '));
  if (!ck.ok) return { ok: false, lignes, gaz, keeperSolde };
  const kc = await rpc('eth_getCode', [keeper, 'latest']).catch(() => null);
  t(kc != null && sansCode(kc), 'Keeper address has no code (a plain key, not a contract)', kc == null ? 'not read' : sansCode(kc) ? 'no code' : ((kc.length - 2) / 2) + ' bytes of code');
  try { const b = await rpc('eth_getBalance', [keeper, 'latest']); keeperSolde = BigInt(b); } catch (_) { keeperSolde = null; }
  if (from) {
    const data = creationAvec(D, keeper);
    let nonce = null; try { nonce = BigInt(await rpc('eth_getTransactionCount', [from, 'latest'])); } catch (_) { nonce = null; }
    const prevue = nonce === null ? null : createAddress(from, nonce);
    let sim = null, err = null;
    try { sim = await rpc('eth_call', [{ from, data }, 'latest']); } catch (e) { err = String((e && e.message) || e).slice(0, 160); }
    const ko = err ? ['reverts: ' + err] : prevue === null ? ['your wallet\'s nonce was not read'] : controleRuntime(D, sim, motsImmutables(D, keeper, prevue));
    t(ko.length === 0, 'Simulated deploy gives the reviewed factory code, every fixed value as shown', ko.join(' · ') || D.runtimeOctets + ' bytes' + (prevue ? ', factory would be at ' + prevue : ''));
    let est = null, prix = null, eg = null;
    try { est = BigInt(await rpc('eth_estimateGas', [{ from, data }])); } catch (e) { eg = String((e && e.message) || e).slice(0, 160); }
    try { prix = BigInt(await rpc('eth_gasPrice', [])); } catch (_) { prix = null; }
    if (est !== null) gaz = { estime: est, prix, coutWei: prix === null ? null : est * prix };
    t(est !== null, 'Gas estimate for the deploy', est === null ? 'not estimated: ' + (eg || 'no answer')
      : est.toString() + ' gas' + (prix === null ? ' (gas price not read)' : ' x ' + prix.toString() + ' wei = ' + enEth(est * prix) + ' ETH'));
  }
  return { ok: lignes.every((l) => l.ok), lignes, gaz, keeperSolde };
}

/** the getter reads after the receipt: [signature, data] (pairAt(i) built by the caller with lecturePaire) */
export const LECTURES = Object.freeze(['USDC()', 'CL_FACTORY()', 'KEEPER()', 'STOCK_CODEHASH()', 'INIT_CODE_HASH()', 'VAULT_CODE()', 'pairCount()']
  .map((s) => Object.freeze([s, selecteur(s)])));
export const lecturePaire = (i) => selecteur('pairAt(uint256)') + word(i);

/** compares what the chain holds to what was shown and signed: { bon, lignes }.
 *  recu = the receipt; tx = eth_getTransactionByHash; code = eth_getCode(factory); lu = { 'USDC()': word, ... }; paires = [pairAt(i) raw];
 *  codeVault = eth_getCode(VAULT_CODE()); keeper = the keeper this page signed with (lowercase); compte = the connected wallet. */
export function verifierRelecture(D, { recu, tx, code, lu, paires, codeVault, keeper, compte }) {
  const lignes = [];
  const t = (ok, quoi, vu = '') => { lignes.push({ ok: !!ok, quoi, vu: String(vu) }); };
  const usine = recu && ADR.test(bas(recu.contractAddress)) ? bas(recu.contractAddress) : null;
  const k = ADR.test(bas(keeper)) ? bas(keeper) : null;
  t(!!recu && bas(recu.status) === '0x1', 'Receipt status is success (1)', recu ? recu.status : 'receipt not read');
  t(!!usine, 'Factory address taken from the receipt', usine || 'none');
  t(!!tx && bas(tx.from) === bas(compte), 'Signed by the connected wallet', tx ? tx.from : 'transaction not read');
  t(!!tx && tx.to == null, 'A contract creation (no recipient)', tx ? (tx.to || 'none') : 'transaction not read');
  let creation = null; try { creation = k ? creationAvec(D, k) : null; } catch (_) { creation = null; }
  t(!!tx && !!creation && bas(tx.input || tx.data) === creation, 'The signed data is exactly the data shown on this page (keeper included)', tx ? ((String(tx.input || tx.data || '').length - 2) / 2) + ' bytes' : 'transaction not read');
  let cree = null; try { cree = tx && /^0x[0-9a-f]+$/i.test(String(tx.nonce)) ? createAddress(tx.from, BigInt(tx.nonce)) : null; } catch (_) { cree = null; }
  t(!!usine && cree === usine, 'Factory address = CREATE(your wallet, its nonce)', cree || 'nonce not read');
  t(!!k && k !== bas(compte), 'Keeper is not the signing wallet', k || 'no keeper');
  const kr = usine && k ? controleRuntime(D, code, motsImmutables(D, k, usine)) : ['not checked'];
  t(kr.length === 0, 'Deployed code is the reviewed factory, all six fixed values as signed', kr.join(' · ') || D.runtimeOctets + ' bytes');
  const L = lu || {};
  const vAdr = (s, att) => { const v = enAdr(L[s]); t(v !== null && v === att, s + ' = ' + att, v || 'not read'); };
  vAdr('USDC()', bas(D.usdc.valeur));
  vAdr('CL_FACTORY()', bas(D.clFactory.valeur));
  vAdr('KEEPER()', k || '(no keeper)');
  { const v = L['STOCK_CODEHASH()'] ? '0x' + h0(L['STOCK_CODEHASH()']).slice(0, 64) : null; t(v === D.stockCodehash, 'STOCK_CODEHASH() = keccak(0xef)', v || 'not read'); }
  { const v = L['INIT_CODE_HASH()'] ? '0x' + h0(L['INIT_CODE_HASH()']).slice(0, 64) : null; t(v === D.vaultInitKeccak, 'INIT_CODE_HASH() = keccak of the reviewed vault code', v || 'not read'); }
  const blob = usine ? createAddress(usine, 1) : null;
  vAdr('VAULT_CODE()', blob || '(no factory)');
  const n = enNb(L['pairCount()']);
  t(n !== null && n === BigInt(D.paires.length), 'pairCount() = ' + D.paires.length, n === null ? 'not read' : String(n));
  D.paires.forEach((p, i) => {
    const w = (paires || [])[i];
    const s = w ? adrMot(w, 0) : null, pl = w ? adrMot(w, 1) : null, ts = w ? enInt(w, 2) : null;
    t(s === bas(p.stock) && pl === bas(p.pool) && ts === p.tickSpacing, 'pairAt(' + i + ') = ' + p.symbole + ' ' + p.stock + ' / ' + p.pool + ' / ' + p.tickSpacing,
      w ? s + ' / ' + pl + ' / ' + ts : 'not read');
  });
  const cv = codeVault == null ? null : bas(codeVault);
  t(cv !== null && (cv.length - 2) / 2 === D.vaultInitOctets + 1 && cv.startsWith('0x00') && kHex(cv) === D.vaultBlobKeccak,
    'VAULT_CODE holds 0x00 followed by the reviewed vault code', cv === null ? 'not read' : ((cv.length - 2) / 2) + ' bytes, keccak ' + (cv.length > 2 ? kHex(cv) : '-'));
  return { bon: lignes.every((l) => l.ok), lignes };
}

/** the exact three lines for agent-vault-deploiement.js, from the RECEIPT (addresses lowercase, block as a number) */
export function lignesDeploiement(usine, blocHex, keeper) {
  const a = bas(usine), k = bas(keeper);
  if (!ADR.test(a) || a === ZERO) throw new Error('lignesDeploiement: not a whole factory address');
  if (!ADR.test(k) || k === ZERO) throw new Error('lignesDeploiement: not a whole keeper address');
  const b = typeof blocHex === 'number' ? blocHex : parseInt(String(blocHex), 16);
  if (!Number.isSafeInteger(b) || b <= 0) throw new Error('lignesDeploiement: no block number');
  return ["export const AGENT_VAULT_FACTORY = '" + a + "';", 'export const AGENT_VAULT_FACTORY_BLOCK = ' + b + ';', "export const AGENT_VAULT_KEEPER = '" + k + "';"];
}

/** the second, independent check (run by the owner in D:\tmp\forge-agentvault) */
export function commandeVerification(usine, keeper, tx) {
  if (!ADR.test(bas(usine)) || !ADR.test(bas(keeper)) || !/^0x[0-9a-f]{64}$/.test(bas(tx))) throw new Error('commandeVerification: malformed');
  return 'node scripts/check-deploy.mjs ' + bas(usine) + ' --keeper ' + bas(keeper) + ' --deploy-tx ' + bas(tx);
}
