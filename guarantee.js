/* guarantee.js -- the ONE place that turns the frozen record guarantee-deploiement.js (TBlockClaimGuarantee, the holders vault's price
 *   guarantee) into the deploy transaction and judges what the chain did with it. Pure: no DOM, no wallet; reads go through an injected
 *   rpc(method, params). Used by deployer-guarantee.html (rpc = the wallet provider) and test-guarantee-20261118.mjs.
 * NOTHING HERE SIGNS OR SENDS. NO ADDRESS IS TYPED HERE: the one constructor word (V) is checked against the pack record it was copied from.
 * Derived from lock-weekly.js (same record shape, same checks), for a 1-word constructor. */
import { selecteur } from './keccak.js';
import { adresse, adresseCreate, codeMasque, sha256Hex } from './pack-economie-v2.js';
import { PACK_ECONOMIE_V2 } from './economie-v2-pack-deploiement.js';
import { ADRESSES_PACK_ECONOMIE_V2 } from './economie-v2-pack-deploye.js';

export const NOM = 'Price guarantee';
/* the contract constants the verifier reads back on chain (TBlockClaimGuarantee.sol; the test reads them from the source) */
export const REGLE = Object.freeze({ photoWindowS: 86400, guaranteeWindowS: 2419200, photoFloorBps: 8000 });
const bas = (x) => String(x == null ? '' : x).toLowerCase();
const unites = (raw, dec = 18) => { const w = BigInt(raw); const e = w / 10n ** BigInt(dec), f = (w % 10n ** BigInt(dec)).toString().padStart(dec, '0').replace(/0+$/, ''); return e.toLocaleString('en-US') + (f ? '.' + f : ''); };
const eth = (wei) => unites(wei) + ' ETH';

/** the record matches its sha256, its constructor word, and the pack records it was copied from; [] = intact */
export async function integrite(rec) {
  const faux = [];
  if (!rec || typeof rec !== 'object') return ['no record'];
  const c = bas(rec.creation), p = rec.parametres || {};
  if (!/^0x[0-9a-f]+$/.test(c)) return ['no creation data'];
  if ((await sha256Hex(c)) !== rec.sha256Creation) faux.push('sha256 of the data signed');
  if ((c.length - 2) / 2 !== rec.octetsCreation) faux.push('size of the data signed');
  let w = null;
  try { w = adresse(p.vault).slice(2).padStart(64, '0'); } catch (e) { faux.push('vault: ' + (e.message || e)); }
  if (w && c.slice(-64) !== w) faux.push('the constructor word at the end of the data is not the vault shown');
  if (Number(rec.chaine) !== 8453) faux.push('network is not Base');
  const eq = (x, y) => { try { return adresse(x) === adresse(y); } catch (_) { return false; } };
  if (!eq(rec.deployeur, PACK_ECONOMIE_V2.deployeur)) faux.push('deployer is not the pack deployer');
  if (!eq(p.vault, ADRESSES_PACK_ECONOMIE_V2.V)) faux.push('vault is not the holders vault');
  if (!(Number(rec.runtimeOctets) > 0) || !/^[0-9a-f]{64}$/.test(String(rec.runtimeSha256Masque)) || !Array.isArray(rec.immutables) || !rec.immutables.length) faux.push('no frozen runtime');
  return faux;
}

/** the parameters in plain words, for the page: [k, v] rows */
export function lignes(rec) {
  return [
    ['what it does', 'A second door next to the holders vault V. On the first day of each week the $15 need is fixed in TBLOCK. After V\'s own claim window has closed, it pays the players V refused only because the price fell, if they still lock that many TBLOCK, with V\'s own arithmetic.'],
    ['never twice', 'Never a player V paid, never above what V reserved for the week and did not pay, only from what was funded for that week.'],
    ['funds', 'Only to claimers, or back to V. No owner, no admin.'],
    ['the holders vault it reads (V)', rec.parametres.vault],
  ];
}

const non = (raison, plus = {}) => ({ pret: false, raison, ...plus });
const enAdr = (h) => { const m = String(h || '').replace(/^0x/, ''); return m.length >= 64 ? '0x' + m.slice(24, 64) : null; };
const enNb = (h) => { const m = String(h || '').replace(/^0x/, ''); return m.length >= 64 ? BigInt('0x' + m.slice(0, 64)) : null; };
async function lire(rpc, to, sig) { try { return await rpc('eth_call', [{ to, data: selecteur(sig) }, 'latest']); } catch (_) { return null; } }

export async function controleRuntime(rec, code) {
  const brut = String(code || '0x').replace(/^0x/, '').toLowerCase();
  const ko = [];
  if (brut.length / 2 !== Number(rec.runtimeOctets)) ko.push('runtime size ' + brut.length / 2 + ' bytes, frozen build ' + rec.runtimeOctets);
  else if ((await sha256Hex(codeMasque(brut, rec.immutables))) !== rec.runtimeSha256Masque) ko.push('runtime code is not the frozen build');
  return ko;
}

/** { pret: true, data, gas, ... } or { pret: false, raison }: same refusals as lock-weekly.js planDeploiement */
export async function planDeploiement(rec, rpc, wallet) {
  const faux = await integrite(rec);
  if (faux.length) return non('record integrity MISMATCH: ' + faux.join(', '));
  if (rec.pret !== true) return non('the record is not marked ready: nothing can be signed');
  if (rec.adresse) return non('already deployed at ' + rec.adresse + ': nothing more to sign', { fait: true });
  let w;
  try { w = adresse(wallet); } catch (_) { return non('no wallet'); }
  if (w !== adresse(rec.deployeur)) return non('connected wallet ' + w + ' is not the deployer named in the record ' + rec.deployeur);
  const chaine = await rpc('eth_chainId', []).catch(() => null);
  if (chaine === null || BigInt(chaine) !== BigInt(rec.chaine)) return non('switch the wallet to Base (' + rec.chaine + ')');
  const codeW = await rpc('eth_getCode', [w, 'latest']).catch(() => null);
  if (codeW === null) return non('wallet code not read: try again');
  if (codeW !== '0x' && codeW !== '0x0') return non('this wallet has contract code: use the plain wallet named in the record');
  const latest = await rpc('eth_getTransactionCount', [w, 'latest']).catch(() => null);
  const pending = await rpc('eth_getTransactionCount', [w, 'pending']).catch(() => null);
  if (latest === null || pending === null) return non('nonce not read: try again');
  if (BigInt(latest) !== BigInt(pending)) return non('the wallet has a pending transaction: wait until it is mined (or dropped)');
  const data = bas(rec.creation);
  let sim;
  try { sim = await rpc('eth_call', [{ from: w, data }, 'latest']); } catch (e) { return non('the simulation of the deploy reverts: ' + String((e && e.message) || e).slice(0, 200)); }
  const ko = await controleRuntime(rec, sim);
  if (ko.length) return non('the simulation does not give the frozen build: ' + ko.join(' · '));
  let gas;
  try { gas = BigInt(await rpc('eth_estimateGas', [{ from: w, data }])); } catch (e) { return non('gas not estimated: ' + String((e && e.message) || e).slice(0, 200)); }
  const prix = await rpc('eth_gasPrice', []).then(BigInt).catch(() => null);
  const solde = await rpc('eth_getBalance', [w, 'latest']).then(BigInt).catch(() => null);
  if (prix === null || solde === null) return non('gas price or balance not read: try again');
  const cout = gas * prix;
  if (solde < 2n * cout) return non('the wallet holds ' + eth(solde) + ', less than twice the estimated gas cost ' + eth(cout));
  const prevue = adresseCreate(w, BigInt(latest));
  return { pret: true, data, gas, gasEnvoi: (gas * 12n) / 10n, prix, cout, solde, nonce: BigInt(latest), adressePrevue: prevue,
    raison: 'Simulated: it deploys the frozen build (' + rec.runtimeOctets + ' bytes of code) at ' + prevue + ' for about ' + gas + ' gas (' + eth(cout) + ').' };
}

export function controleEnvoi(rec, wallet, tx, recu) {
  const ko = [];
  if (!tx) ko.push('transaction not found');
  if (!recu) ko.push('receipt not found');
  if (!tx || !recu) return ko;
  if (String(recu.status) !== '0x1') ko.push(NOM + ' FAILED on chain (status ' + recu.status + ')');
  let w = null;
  try { w = adresse(wallet); } catch (_) { ko.push('no wallet'); }
  if (w && bas(tx.from) !== w) ko.push('signed by ' + tx.from + ', not by ' + w);
  if (bas(tx.from) !== bas(rec.deployeur)) ko.push('signed by ' + tx.from + ', not by the deployer named in the record ' + rec.deployeur);
  if (tx.to) ko.push('not a contract creation (to = ' + tx.to + ')');
  if (bas(tx.input || tx.data) !== bas(rec.creation)) ko.push('the signed data is not the frozen creation');
  const ca = recu.contractAddress ? bas(recu.contractAddress) : null;
  if (!ca) ko.push('the receipt names no contract address');
  else if (tx.from && tx.nonce !== undefined && ca !== adresseCreate(tx.from, BigInt(tx.nonce))) ko.push('contract address is not the CREATE address of the signer and its nonce');
  return ko;
}

/** every check of the deployed contract, from its transaction hash: { ok, lignes, adresse }. Reads only. */
export async function verifierGarantie(rec, hash, rpc) {
  const lignes = [];
  const t = (ok, quoi, vu = '') => { lignes.push({ ok: !!ok, quoi, vu: String(vu) }); return !!ok; };
  const faux = await integrite(rec);
  t(faux.length === 0, 'record integrity', faux.join(', ') || rec.sha256Creation);
  const chaine = await rpc('eth_chainId', []).catch(() => null);
  t(chaine !== null && BigInt(chaine) === BigInt(rec.chaine), 'network is Base', chaine);
  const tx = await rpc('eth_getTransactionByHash', [bas(hash)]).catch(() => null);
  const recu = await rpc('eth_getTransactionReceipt', [bas(hash)]).catch(() => null);
  t(!!tx && bas(tx.from) === bas(rec.deployeur), 'tx.from = the deployer named in the record', tx ? tx.from : 'no transaction');
  const ko = controleEnvoi(rec, rec.deployeur, tx, recu);
  t(ko.length === 0, 'status 1, a creation with exactly the frozen data, at the CREATE address', ko.join(' · ') || (recu && recu.contractAddress));
  const a = recu && recu.contractAddress ? bas(recu.contractAddress) : null;
  if (!a) return { ok: false, lignes, adresse: null };
  const code = await rpc('eth_getCode', [a, 'latest']).catch(() => null);
  const kr = await controleRuntime(rec, code);
  t(kr.length === 0, 'runtime code = the frozen build', kr.join(' · ') || a);
  const V = adresse(rec.parametres.vault);
  const eqA = async (sig, attendu, quoi) => { const v = enAdr(await lire(rpc, a, sig)); return t(attendu && v === adresse(attendu), quoi, v); };
  const deV = async (sig) => enAdr(await lire(rpc, V, sig));
  const eqN = async (sig, attendu, quoi) => { const v = enNb(await lire(rpc, a, sig)); return t(v !== null && v === BigInt(attendu), quoi, v); };
  await eqA('VAULT()', V, 'VAULT() = the holders vault V');
  await eqA('LIKES()', await deV('LIKES()'), 'LIKES() = V.LIKES()');
  await eqA('LOCK()', await deV('LOCK()'), 'LOCK() = V.LOCK()');
  await eqA('TBLOCK()', await deV('TBLOCK()'), 'TBLOCK() = V.TBLOCK()');
  for (const k of ['TOP_BPS', 'REBATE_BPS', 'MIN_COMMIT', 'MAX_FACTOR', 'TIME_BONUS', 'TIME_FULL']) {
    const v = enNb(await lire(rpc, V, k + '()'));
    await eqN(k + '()', v === null ? -1n : v, k + '() = V.' + k + '()');
  }
  const cw = enNb(await lire(rpc, V, 'CLAIM_WINDOW()'));
  await eqN('V_CLAIM_WINDOW()', cw === null ? -1n : cw, 'V_CLAIM_WINDOW() = V.CLAIM_WINDOW()');
  await eqN('PHOTO_WINDOW()', REGLE.photoWindowS, 'PHOTO_WINDOW() = 1 day');
  await eqN('GUARANTEE_WINDOW()', REGLE.guaranteeWindowS, 'GUARANTEE_WINDOW() = 28 days');
  await eqN('PHOTO_FLOOR_BPS()', REGLE.photoFloorBps, 'PHOTO_FLOOR_BPS() = 80 %');
  await eqN('committed()', 0, 'committed() = 0 (nothing funded yet)');
  return { ok: lignes.every((x) => x.ok), lignes, adresse: a };
}
