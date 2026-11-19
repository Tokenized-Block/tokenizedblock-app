/* pack-v3.js — the ONE place that turns the frozen holders vault V3 pack record (economie-v3-pack-deploiement.js) into transactions
 *   and judges what the chain did with them. Pure: no DOM, no wallet; reads go through an injected rpc(method, params). Used by
 *   deployer-pack-v3.html (browser, rpc = the wallet provider), contracts/noter-deploiement-pack-v3.mjs (node, rpc = two Base nodes)
 *   and contracts/repetition-pack-v3-fork.mjs (node, rpc = a Base fork).
 * ⛔ NOTHING HERE SIGNS OR SENDS. The page asks the CONNECTED wallet to sign; this module only builds data and reads.
 * ⛔ THE NONCE IS FROZEN. Unlike the economy v2 pack, the V3 record carries nonceN: the vault V3 pins the RUNTIME code hash of its two
 *   reserved slot games, and those hashes depend on the vault's own address (an immutable of each slot game) = CREATE(deployer, N+4).
 *   So every pack address is PREDICTED from (deployer, nonceN) at prepare time, every creation is frozen with its sha256, and a live
 *   nonce that is not nonceN refuses the pack (re-prepare: new N, new vault address, new slot hashes).
 * ⛔ ADDRESSES ARE NEVER TYPED: existing ones come from the repo's deployment records (the preparer), the pack's own from CREATE. */
import { keccak256, selecteur } from './keccak.js';
import { adresseCreate, adresse, sha256Hex, codeMasque } from './pack-economie-v2.js';

export { adresseCreate, adresse, sha256Hex, codeMasque };

/* deploy order (one deployer, nonces N..N+6): the four games that name the PREDICTED vault, the vault, then the two contracts built on it */
export const LETTRES = Object.freeze(['T', 'K', 'E', 'Rv', 'V', 'Wk', 'G']);
/* UI copy rule (Phil 2026-11-12): every line the page can show names the PRODUCT, never a contract version (e.nom stays in the record) */
export const PRODUIT = Object.freeze({ T: 'TAM art', K: 'Skins', E: 'Life entry ($2)', Rv: 'Life revive ($1)', V: 'Holders vault',
  Wk: 'Weekly lock rewards', G: 'Claim guarantee' });
const produit = (e) => (e && PRODUIT[e.lettre]) || (e && e.nom) || '?';
const REFS = LETTRES.map((l) => '@' + l);
/** the week the vault V3 starts paying: owner order 2026-11-19, the CURRENT hearts week, which began Wednesday 2026-11-18 00:00 UTC
 *  (epoch 1). The vault must be deployed before that week ends (2026-11-25 00:00 UTC): its constructor refuses a START already past. */
export const START_UTC = Date.UTC(2026, 10, 18) / 1000;
/** the end of the START week: the deadline for step 5 (the vault), and the moment week 1 can be closed */
export const START_FIN_UTC = START_UTC + 7 * 86400;
/** the two slot games deploy through the deterministic CREATE2 deployer (lead order 2026-11-19: no fresh slot-deployer wallet). Any
 *  wallet may send its deploy later; the address = CREATE2(proxy, salt, keccak256(initcode)) is fixed by the bytes, not by any nonce.
 *  Its runtime, READ on Base on two nodes (mainnet.base.org, base-rpc.publicnode.com) on 2026-11-19: 69 bytes, kept here byte for byte. */
export const CREATE2_PROXY = '0x4e59b44847b379578588920ca78fbf26c0b4956c';
export const CREATE2_PROXY_CODE = '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3';
/** CREATE2 address: keccak256(0xff ++ deployer ++ salt ++ keccak256(initcode))[12:] */
export function adresseCreate2(deployer, salt, initHash) {
  const s = String(salt).replace(/^0x/, '').toLowerCase(), h = String(initHash).replace(/^0x/, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(s) || !/^[0-9a-f]{64}$/.test(h)) throw new Error('salt and init code hash are 32 bytes');
  return '0x' + keccakHex('ff' + adresse(deployer).slice(2) + s + h).slice(24);
}
/** the calldata the proxy takes: salt (32 bytes) then the init code; the proxy CREATE2s it and returns the address */
export function donneesSlot(s) { return '0x' + String(s.salt).replace(/^0x/, '').toLowerCase() + String(s.initcode).replace(/^0x/, '').toLowerCase(); }
/** keccak256 of the empty code: a slot pinned to it would arm on an address with no code (the vault refuses it, so does this module) */
export const HASH_VIDE = 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470';
const hexA = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
const octets = (hex) => { const h = String(hex).replace(/^0x/, ''); if (h.length % 2 || /[^0-9a-f]/i.test(h)) throw new Error('bad hex'); const o = new Uint8Array(h.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16); return o; };
export const keccakHex = (hex) => hexA(keccak256(octets(hex)));
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => adresse(a).slice(2).padStart(64, '0');
const essai = (f) => { try { return f(); } catch (_) { return null; } };

/** the seven pack addresses for a deployer whose FIRST pack deploy uses nonce N */
export function predire(wallet, N) {
  const o = {};
  LETTRES.forEach((l, k) => { o[l] = adresseCreate(wallet, BigInt(N) + BigInt(k)); });
  return o;
}

/** the START epoch from the hearts' GENESIS and EPOCH (read on chain by the preparer and the verifier); throws unless a week of the
 *  hearts begins EXACTLY at START_UTC */
export function epoqueStart(genesis, epoch) {
  const g = BigInt(genesis), ep = BigInt(epoch), t = BigInt(START_UTC);
  if (ep !== 604800n) throw new Error('the hearts epoch is not 7 days: ' + ep);
  if (t <= g || (t - g) % ep !== 0n) throw new Error('no week of the hearts begins at 2026-11-18 00:00 UTC (genesis ' + g + ')');
  return (t - g) / ep;
}

/** the creation data of step i with the pack addresses substituted; throws if one it needs is missing */
export function creationEtape(rec, i, adr) {
  const e = rec.etapes[i];
  if (!e) throw new Error('no step ' + i);
  return e.init + e.args.map((x) => {
    if (x[0] !== '@') return x;
    const a = adr && adr[x.slice(1)];
    if (!a) throw new Error(produit(e) + ' needs ' + x.slice(1));
    return wa(a);
  }).join('');
}

/** the addresses every step's creation is built with: all PREDICTED from the frozen deployer and nonceN */
export function adressesPack(rec) { return predire(rec.deployeur, BigInt(rec.nonceN)); }

/**
 * The wiring the pack must carry; [] = right. Pure: it reads the record only (existants and parametres were read from the repo's
 * deployment records and from the chain by the preparer; the verifier reads the chain again after the deploy).
 *   - every game (T, K, E, Rv) names @V, once, at its vault argument, and nothing else of the pack;
 *   - the vault lists EXACTLY router games [@T, @K] and direct games [@E, @Rv], and the two reserved slots with their predicted
 *     addresses (CREATE2(the deterministic deployer, salt, keccak256(init code)), never a pack address; the init code names the
 *     router, the predicted vault, TBLOCK and USDC) and their pinned runtime code hashes;
 *   - Weekly and the Guarantee point at @V;
 *   - START = the hearts' epoch that begins 2026-11-18 00:00 UTC (the current week, owner order 2026-11-19), from GENESIS / EPOCH.
 */
export function cablage(rec) {
  const faux = [];
  const e = rec && Array.isArray(rec.etapes) ? rec.etapes : [];
  const X = (rec && rec.existants) || {}, Q = (rec && rec.parametres) || {};
  const par = Object.fromEntries(e.map((s) => [s && s.lettre, s]));
  const A = (l) => (par[l] && Array.isArray(par[l].args) ? par[l].args : []);
  const eq = (got, want) => got !== undefined && want !== null && got === want;
  const mot = (x) => essai(() => wa(x));
  if (e.length !== LETTRES.length || e.some((s, k) => !s || s.lettre !== LETTRES[k])) faux.push('order');
  /* no placeholder except @V in the games, Weekly and the Guarantee, and the four games in the vault */
  for (const s of e) {
    if (!s || !Array.isArray(s.args)) continue;
    const permis = s.lettre === 'V' ? ['@T', '@K', '@E', '@Rv'] : ['@V'];
    for (const x of s.args) if (String(x)[0] === '@' && !permis.includes(x)) faux.push(produit(s) + ' names ' + x);
    for (const x of s.args) if (String(x)[0] !== '@' && !/^[0-9a-f]{64}$/.test(String(x))) faux.push(produit(s) + ': bad word');
  }
  const une = (l, k) => A(l)[k] === '@V' && A(l).filter((x) => x === '@V').length === 1;
  /* games name @V */
  for (const [l, k, champ] of [['T', 2, 'dest'], ['K', 2, 'dest'], ['E', 1, 'vault'], ['Rv', 1, 'vault']]) {
    if (!une(l, k) || ((par[l] || {}).config || {})[champ] !== '@V') faux.push(PRODUIT[l] + ' does not name the vault');
  }
  /* the router games pay through the existing router, the direct games read the existing hearts */
  for (const l of ['T', 'K']) {
    if (!eq(A(l)[0], mot(X.router)) || !eq(A(l)[3], mot(X.tblock)) || !eq(A(l)[4], mot(X.usdc)) || A(l).length !== 5) faux.push(PRODUIT[l] + ': router, TBLOCK or USDC is not the record one');
  }
  if (!eq(A('T')[1], mot(Q.tamDevWallet)) || !eq(A('K')[1], mot(Q.skinsFeeWallet))) faux.push('TAM dev wallet or Skins fee wallet is not the record one');
  for (const [l, usd] of [['E', Q.entryUsdE18], ['Rv', Q.reviveUsdE18]]) {
    if (!eq(A(l)[0], mot(X.tblock)) || !eq(A(l)[2], mot(X.likes)) || A(l).length !== 5) faux.push(PRODUIT[l] + ': TBLOCK or hearts is not the record one');
    if (!eq(A(l)[3], essai(() => w(usd))) || !eq(A(l)[4], essai(() => w(Q.maxPriceAge)))) faux.push(PRODUIT[l] + ': price or max price age is not the record one');
  }
  if (String(Q.entryUsdE18) !== '2000000000000000000' || String(Q.reviveUsdE18) !== '1000000000000000000') faux.push('the entry is not $2 or the revive not $1');
  /* the vault */
  const v = A('V');
  const cfgV = (par.V || {}).config || {};
  const tete = [mot(X.tblock), mot(X.likes), mot(X.contest), mot(X.lock)];
  if (tete.some((x, k) => !eq(v[k], x))) faux.push('vault: TBLOCK, hearts, contest or lock is not the record one');
  if (!eq(v[11], mot(Q.dev)) || !eq(v[12], mot(Q.dev2)) || !eq(v[13], mot(X.prevVault))) faux.push('vault: DEV, DEV2 or the previous vault is not the record one');
  const queue = [w(23 * 32), w(26 * 32), w(2), '@T', '@K', w(2), '@E', '@Rv'];
  if (v.length !== 29 || queue.some((x, k) => v[21 + k] !== x)) faux.push('vault does not list exactly [T, K] + [E, Rv]');
  if (JSON.stringify(cfgV.routerGames) !== '["@T","@K"]' || JSON.stringify(cfgV.directGames) !== '["@E","@Rv"]') faux.push('vault config does not list [T, K] + [E, Rv]');
  /* the two reserved slots: predicted addresses and pinned code hashes */
  const S = rec && Array.isArray(rec.slots) ? rec.slots : [];
  const pack = essai(() => Object.values(adressesPack(rec))) || [];
  if (S.length !== 2) faux.push('two reserved slots are needed');
  S.slice(0, 2).forEach((s, k) => {
    const nom = 'slot ' + (k + 1) + ' (' + ((s && s.nom) || '?') + ')';
    /* CREATE2 through the deterministic deployer: the address follows from the salt and the init code alone */
    if (!s || s.mode !== 'create2' || essai(() => adresse(s.deployeur)) !== CREATE2_PROXY) faux.push(nom + ': not deployed through the CREATE2 deployer ' + CREATE2_PROXY);
    const init = String((s && s.initcode) || '').replace(/^0x/, '').toLowerCase(), args = String((s && s.argsHex) || '').toLowerCase();
    if (!/^[0-9a-f]+$/.test(init) || init.length % 2 || essai(() => '0x' + keccakHex(init)) !== String((s && s.initcodeHash) || '').toLowerCase()) faux.push(nom + ': init code hash is not keccak256 of its init code');
    if (!/^([0-9a-f]{64})+$/.test(args) || !init.endsWith(args)) faux.push(nom + ': its constructor arguments are not the tail of its init code');
    const pv = (essai(() => adressesPack(rec)) || {}).V;
    if (args.slice(0, 64) !== essai(() => wa(X.router)) || args.slice(128, 192) !== (pv && wa(pv)) || args.slice(192, 256) !== essai(() => wa(X.tblock)) || args.slice(256, 320) !== essai(() => wa(X.usdc))) {
      faux.push(nom + ': its arguments do not name the router, the PREDICTED vault, TBLOCK and USDC');
    }
    const pred = essai(() => adresseCreate2(CREATE2_PROXY, s.salt, s.initcodeHash));
    if (!pred || essai(() => adresse(s.adresse)) !== pred) faux.push(nom + ': address is not CREATE2(deployer, its salt, its init code)');
    if (pred && pack.includes(pred)) faux.push(nom + ': address is a pack address');
    if (!eq(v[15 + 2 * k], pred && wa(pred))) faux.push('vault does not reserve ' + nom + ' at its predicted address');
    if (typeof (s && s.direct) !== 'boolean' || !eq(v[16 + 2 * k], w(s.direct ? 1 : 0))) faux.push('vault: kind of ' + nom + ' is not the record one');
    const h = String((s && s.codehash) || '').replace(/^0x/, '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(h) || /^0{64}$/.test(h) || h === HASH_VIDE) faux.push(nom + ': no real code hash (fail closed)');
    else if (!eq(v[19 + k], h)) faux.push('vault does not pin the code hash of ' + nom);
    if (JSON.stringify((cfgV.reserved || [])[k] || null) !== JSON.stringify({ adresse: pred, direct: s && s.direct, codehash: '0x' + h })) faux.push('vault config: ' + nom + ' differs');
  });
  if (S.length === 2 && essai(() => adresse(S[0].adresse)) === essai(() => adresse(S[1].adresse))) faux.push('the two slots share an address');  /* START from the hearts' clock */
  const start = essai(() => epoqueStart(X.likesGenesis, X.likesEpoch));
  if (start === null) faux.push('START: no week of the hearts begins 2026-11-18 00:00 UTC');
  else if (!eq(v[14], w(start)) || String(Q.startEpoch) !== String(start) || String(cfgV.startEpoch) !== String(start)) faux.push('vault START is not the week of 2026-11-18 (' + start + ')');
  /* Weekly and the Guarantee point at V */
  const k = A('Wk');
  if (!une('Wk', 3) || k.length !== 7 || !eq(k[0], mot(X.tblock)) || !eq(k[1], mot(X.wtcoin)) || !eq(k[2], mot(X.lock))) faux.push('Weekly does not point at the vault (or names another TBLOCK, wtCOIN or lock)');
  if (!eq(k[4], mot(Q.guardian)) || !eq(k[5], essai(() => w(Q.maxPotWtcoin))) || !eq(k[6], essai(() => w(Q.maxPotTblock)))) faux.push('Weekly guardian or caps are not the record ones');
  if (A('G').length !== 1 || A('G')[0] !== '@V') faux.push('the Guarantee does not point at the vault');
  /* owner decision 2026-11-19: V3's contest is a NEW hearts contest, deployed through the same CREATE2 deployer (optional step 0,
     any wallet) with the predicted vault in its init code. The vault's CONTEST word is that CREATE2 address. */
  const ct = rec && rec.contest;
  if (ct) {
    const ci = String(ct.initcode || '').replace(/^0x/, '').toLowerCase();
    if (ct.mode !== 'create2' || essai(() => adresse(ct.deployeur)) !== CREATE2_PROXY) faux.push('contest: not deployed through the CREATE2 deployer');
    if (!/^[0-9a-f]+$/.test(ci) || ci.length % 2 || essai(() => '0x' + keccakHex(ci)) !== String(ct.initcodeHash || '').toLowerCase()) faux.push('contest: init code hash is not keccak256 of its init code');
    const ca = essai(() => adresseCreate2(CREATE2_PROXY, ct.salt, ct.initcodeHash));
    if (!ca || essai(() => adresse(ct.adresse)) !== ca) faux.push('contest: address is not CREATE2(deployer, its salt, its init code)');
    if (!eq(v[2], ca && wa(ca)) || essai(() => adresse(X.contest)) !== ca) faux.push('vault CONTEST is not the contest\'s CREATE2 address');
    const pvc = (essai(() => adressesPack(rec)) || {}).V;
    const argsC = String(ct.argsHex || '').toLowerCase();
    if (!/^([0-9a-f]{64})+$/.test(argsC) || !ci.endsWith(argsC) || !pvc || !argsC.match(/.{64}/g).includes(wa(pvc))) faux.push('contest: its constructor arguments do not name the PREDICTED vault');
  }
  return faux;
}
/** the text the pack sha256 is taken on: every step (template / creation), every slot deploy, and the contest deploy when there is one */
export function empreintePack(rec) {
  return rec.etapes.map((e) => e.sha256Modele + '/' + e.sha256Creation).join(',') + '|' + (rec.slots || []).map((s) => s && s.calldataSha256).join(',')
    + (rec.contest ? '|contest:' + rec.contest.calldataSha256 : '');
}
/** the calldata of the optional contest step 0 (salt ++ init code, sent to the CREATE2 deployer) */
export function donneesContest(rec) { return rec && rec.contest ? donneesSlot(rec.contest) : null; }

/** the record matches its own sha256 (each step's template, each step's full creation, the whole pack) and carries the wiring; [] = intact.
 *  A PROVISIONAL slot hash is accepted only in a TEST FIXTURE record (which the page and the noter refuse to deploy or note). */
export async function integrite(rec) {
  const faux = [];
  if (!rec || !Array.isArray(rec.etapes)) return ['no record'];
  let adr = null;
  try { adr = adressesPack(rec); } catch (_) { faux.push('deployer or nonceN'); }
  for (let k = 0; k < rec.etapes.length; k++) {
    const e = rec.etapes[k];
    if ((await sha256Hex(e.init + '|' + e.args.join(','))) !== e.sha256Modele) { faux.push(produit(e)); continue; }
    let c = null;
    try { c = adr && creationEtape(rec, k, adr); } catch (_) { c = null; }
    if (!c || (await sha256Hex(c)) !== e.sha256Creation) faux.push(produit(e) + ' creation');
  }
  /* the slot deploys are part of the pack: the page sends their exact calldata later (any wallet), so each is sealed by its sha256 */
  for (const s of (Array.isArray(rec.slots) ? rec.slots : [])) {
    let d = null;
    try { d = donneesSlot(s); } catch (_) { d = null; }
    if (!d || !s.initcode || (await sha256Hex(d)) !== s.calldataSha256) faux.push((s && s.nom) + ' deploy calldata');
  }
  if (rec.contest) {
    let d = null;
    try { d = donneesContest(rec); } catch (_) { d = null; }
    if (!d || (await sha256Hex(d)) !== rec.contest.calldataSha256) faux.push('contest deploy calldata');
  }
  if ((await sha256Hex(empreintePack(rec))) !== rec.sha256Pack) faux.push('pack');
  const prov = Array.isArray(rec.slots) && rec.slots.some((s) => !s || s.provisoire !== false);
  if (prov && rec.fixtureDeTest !== true) faux.push('a PROVISIONAL slot code hash in a pack that is not a test fixture');
  if (prov !== (rec.provisoire === true)) faux.push('provisional flag');
  faux.push(...cablage(rec));
  return faux;
}

/** what the page must check on step k's transaction and receipt before it may go on; [] = all good */
export function controleEtape(rec, k, tx, recu) {
  const ko = [];
  const e = rec.etapes[k];
  const N = BigInt(rec.nonceN), wallet = adresse(rec.deployeur), pred = adressesPack(rec);
  if (!tx) ko.push('transaction not found');
  if (!recu) ko.push('receipt not found');
  if (!tx || !recu) return ko;
  if (String(recu.status) !== '0x1') ko.push(produit(e) + ' FAILED on chain (status ' + recu.status + ')');
  if (essai(() => adresse(tx.from)) !== wallet) ko.push('signed by ' + tx.from + ', not by ' + wallet);
  if (tx.to) ko.push('not a contract creation (to = ' + tx.to + ')');
  if (BigInt(tx.nonce) !== N + BigInt(k)) ko.push('nonce ' + BigInt(tx.nonce) + ' instead of ' + (N + BigInt(k)) + ': another transaction used a pack nonce');
  const ca = recu.contractAddress ? String(recu.contractAddress).toLowerCase() : null;
  if (ca !== pred[e.lettre]) ko.push(produit(e) + ' deployed at ' + ca + ', predicted ' + pred[e.lettre] + ': STOP');
  let attendu = null;
  try { attendu = creationEtape(rec, k, pred); } catch (x) { ko.push(String(x.message || x)); }
  if (attendu && String(tx.input || tx.data || '').toLowerCase() !== attendu.toLowerCase()) ko.push('the signed data is not the frozen ' + produit(e) + ' creation');
  return ko;
}

/**
 * What the page may do next, decided ONLY from the chain and the hashes of the steps already sent (etat = { hashes }).
 * Returns { pret: true, k, data, nonce, attendu, sha256 } when step k may be signed now, else { pret: false, raison, arret?, fini? }.
 * Refuses: a test fixture or provisional record, a broken record, another network, another wallet than the record's deployer, a pending
 * transaction, a live nonce that is not nonceN + k, a CREATE2 deployer without its known code, other code at a reserved slot address,
 * code already at the next address, any
 * earlier step whose receipt does not match its prediction (STOP: nothing more is offered).
 */
export async function etapeSuivante(rec, rpc, wallet, etat) {
  const non = (raison, plus = {}) => ({ pret: false, raison, ...plus });
  if (rec.fixtureDeTest || rec.provisoire) return non('this record is a TEST FIXTURE (or carries a provisional slot code hash): it must never be signed');
  const faux = await integrite(rec);
  if (faux.length) return non('record integrity MISMATCH: ' + faux.join(', '));
  let wlt;
  try { wlt = adresse(wallet); } catch (_) { return non('no wallet'); }
  if (wlt !== adresse(rec.deployeur)) return non('connected wallet ' + wlt + ' is not the pack deployer ' + rec.deployeur);
  const chaine = await rpc('eth_chainId', []).catch(() => null);
  if (chaine === null || BigInt(chaine) !== BigInt(rec.chaine)) return non('switch the wallet to Base (' + rec.chaine + ')');
  const hashes = (etat && Array.isArray(etat.hashes)) ? etat.hashes : [];
  const k = hashes.length;
  const N = BigInt(rec.nonceN), pred = adressesPack(rec);
  const latest = await rpc('eth_getTransactionCount', [wlt, 'latest']).catch(() => null);
  const pending = await rpc('eth_getTransactionCount', [wlt, 'pending']).catch(() => null);
  if (latest === null || pending === null) return non('nonce not read: try again');
  if (BigInt(latest) !== BigInt(pending)) return non('the wallet has a pending transaction: wait until it is mined (or dropped), send nothing else');
  for (let j = 0; j < k; j++) {
    const tx = await rpc('eth_getTransactionByHash', [hashes[j]]).catch(() => null);
    const recu = await rpc('eth_getTransactionReceipt', [hashes[j]]).catch(() => null);
    if (!recu) return non('step ' + (j + 1) + ' has no receipt yet: wait');
    const ko = controleEtape(rec, j, tx, recu);
    if (ko.length) return non('STOP at step ' + (j + 1) + ': ' + ko.join(' · '), { arret: true });
  }
  if (k >= LETTRES.length) return non('all seven steps are deployed: run the noter', { fini: true });
  if (BigInt(latest) !== N + BigInt(k)) {
    return non(k === 0
      ? 'the wallet nonce is ' + BigInt(latest) + ', this pack is frozen at nonce ' + N + ': the vault address and the slot code hashes depend on it. Prepare the pack again at the live nonce; sign nothing.'
      : 'the wallet nonce is ' + BigInt(latest) + ', step ' + (k + 1) + ' needs ' + (N + BigInt(k)) + ': another transaction used a pack nonce. STOP.', { arret: k > 0 });
  }
  /* the CREATE2 deployer must be there with its exact code; a slot address holds nothing, or already the pinned code (anyone may
     send that same deploy early: the bytes are fixed, so it is the right game) */
  const px = await rpc('eth_getCode', [CREATE2_PROXY, 'latest']).catch(() => null);
  if (px === null) return non('code not read: try again');
  if (String(px).toLowerCase() !== CREATE2_PROXY_CODE) return non('the CREATE2 deployer ' + CREATE2_PROXY + ' does not have its known code on this network: STOP', { arret: true });
  for (const s of rec.slots) {
    const c = await rpc('eth_getCode', [adresse(s.adresse), 'latest']).catch(() => null);
    if (c === null) return non('code not read: try again');
    if (c !== '0x' && c !== '0x0' && '0x' + keccakHex(c) !== String(s.codehash).toLowerCase()) return non('another code is at the reserved address of ' + s.nom + ': STOP', { arret: true });
  }
  const code = await rpc('eth_getCode', [pred[LETTRES[k]], 'latest']).catch(() => null);
  if (code === null) return non('code not read: try again');
  if (code !== '0x' && code !== '0x0') return non('there is already code at ' + pred[LETTRES[k]] + ': STOP', { arret: true });
  const data = creationEtape(rec, k, pred);
  const sha = await sha256Hex(data);
  if (sha !== rec.etapes[k].sha256Creation) return non('step ' + (k + 1) + ': the creation recomputed here does not match its frozen sha256', { arret: true });
  return { pret: true, k, nonce: '0x' + (N + BigInt(k)).toString(16), attendu: pred[LETTRES[k]], data, sha256: sha };
}

/* ---------------- the two slot games: deploy through the CREATE2 deployer, then arm (any wallet, after the pack) ---------------- */

/** the plain rule for the slot cards (review 2026-11-19) */
export const REGLE_SLOTS = 'The reserved games (deploy and arm) must be sent from ANOTHER wallet than the pack wallet, or from the pack wallet only AFTER step 7';
/** the one guard step 0 and the slot cards share: the pack wallet is refused while step 7 (the claim guarantee) has no code; null = go */
async function refusPackWallet(rec, rpc, wallet, regle) {
  if (!wallet || essai(() => adresse(wallet)) !== essai(() => adresse(rec.deployeur))) return null;
  const g = await rpc('eth_getCode', [adressesPack(rec).G, 'latest']).catch(() => null);
  if (g === null) return { pret: false, raison: 'code not read: try again' };
  if (g === '0x' || g === '0x0') return { pret: false, arret: true, raison: regle + '. This wallet IS the pack wallet and step 7 is not mined yet: sending now would take a pack nonce and break the pack. Use another wallet.' };
  return null;
}

/**
 * What may be done for reserved slot k now (any wallet: neither the deploy nor the arm depends on who sends it).
 * { pret: true, quoi: 'deployer', to: CREATE2_PROXY, data, attendu, sha256 } -> send the slot game's deploy (value 0);
 * { pret: true, quoi: 'armer', to: V, data } -> armGame(k); { pret: false, fait: true } -> armed; else { pret: false, raison, arret? }.
 * Refuses: a fixture or provisional record, a broken record, another network, a CREATE2 deployer without its known code, a vault that
 * is not there yet or does not reserve this exact address and code hash, other code at the slot address, a killed slot.
 * ⛔ REGLE_SLOTS (review 2026-11-19): the slot deploy and the arm are offered once V has code, i.e. possibly between steps 5 and 7: from
 *   the pack wallet (`wallet` = the record's deployer) they would burn nonce N+5 / N+6 and stop the pack. Refused until step 7 is mined.
 */
export async function slotSuivant(rec, rpc, k, wallet = null) {
  const non = (raison, plus = {}) => ({ pret: false, raison, ...plus });
  if (rec.fixtureDeTest || rec.provisoire) return non('this record is a TEST FIXTURE (or carries a provisional slot code hash): nothing is offered');
  const faux = await integrite(rec);
  if (faux.length) return non('record integrity MISMATCH: ' + faux.join(', '));
  const pw = await refusPackWallet(rec, rpc, wallet, REGLE_SLOTS);
  if (pw) return pw;
  const s = rec.slots[k];
  if (!s) return non('no slot ' + (k + 1));
  const chaine = await rpc('eth_chainId', []).catch(() => null);
  if (chaine === null || BigInt(chaine) !== BigInt(rec.chaine)) return non('switch the wallet to Base (' + rec.chaine + ')');
  const V = adressesPack(rec).V;
  const px = await rpc('eth_getCode', [CREATE2_PROXY, 'latest']).catch(() => null);
  if (px === null) return non('code not read: try again');
  if (String(px).toLowerCase() !== CREATE2_PROXY_CODE) return non('the CREATE2 deployer does not have its known code: STOP', { arret: true });
  const cv = await rpc('eth_getCode', [V, 'latest']).catch(() => null);
  if (cv === null) return non('code not read: try again');
  if (cv === '0x' || cv === '0x0') return non('the holders vault is not deployed yet: deploy the pack first');
  const r0 = enAdresse(await lire(rpc, V, k === 0 ? 'RESERVED_0()' : 'RESERVED_1()'));
  const h0 = mot(await lire(rpc, V, k === 0 ? 'RESERVED_0_CODEHASH()' : 'RESERVED_1_CODEHASH()'));
  if (r0 !== adresse(s.adresse) || '0x' + h0 !== String(s.codehash).toLowerCase()) return non('the vault does not reserve this address and code hash for slot ' + (k + 1) + ': STOP', { arret: true });
  if (enBool(await lire(rpc, V, 'killed(uint256)', null, k)) === true) return non('slot ' + (k + 1) + ' was killed: it can never count', { arret: true });
  const code = await rpc('eth_getCode', [adresse(s.adresse), 'latest']).catch(() => null);
  if (code === null) return non('code not read: try again');
  if (code === '0x' || code === '0x0') {
    const data = donneesSlot(s);
    const sha = await sha256Hex(data);
    if (sha !== s.calldataSha256) return non('the slot deploy recomputed here does not match its frozen sha256', { arret: true });
    return { pret: true, quoi: 'deployer', to: CREATE2_PROXY, data, attendu: adresse(s.adresse), sha256: sha };
  }
  if ('0x' + keccakHex(code) !== String(s.codehash).toLowerCase()) return non('another code is at the reserved address of ' + s.nom + ': STOP', { arret: true });
  const at = enEntier(await lire(rpc, V, 'armedAt(uint256)', null, k));
  if (at === null) return non('armedAt not read: try again');
  if (BigInt(at) !== 0n) return non(s.nom + ' is armed: it counts in the holders vault', { fait: true });
  return { pret: true, quoi: 'armer', to: V, data: selecteur('armGame(uint256)') + w(k) };
}

/** what the page checks on a slot deploy's transaction, receipt and the code then at the slot address; [] = all good */
export function controleSlot(rec, k, tx, recu, code) {
  const ko = [], s = rec.slots[k];
  if (!tx || !recu) return ['transaction or receipt not found'];
  if (String(recu.status) !== '0x1') ko.push(s.nom + ' deploy FAILED on chain (status ' + recu.status + ')');
  if (essai(() => adresse(tx.to)) !== CREATE2_PROXY) ko.push('not sent to the CREATE2 deployer');
  if (String(tx.input || tx.data || '').toLowerCase() !== donneesSlot(s)) ko.push('the sent data is not the frozen ' + s.nom + ' deploy');
  if (!code || code === '0x' || '0x' + keccakHex(code) !== String(s.codehash).toLowerCase()) ko.push('the code at ' + s.adresse + ' is not the pinned ' + s.nom + ' code');
  return ko;
}

/** the plain rule for step 0 (2026-11-19: the pack wallet sent step 0 at nonce 358 and moved the whole pack to 359) */
export const REGLE_ETAPE0 = 'Step 0 (the contest) must be sent from ANOTHER wallet than the pack wallet, or from the pack wallet only AFTER step 7';
/**
 * The optional step 0 (owner decision 2026-11-19): deploy V3's hearts contest through the CREATE2 deployer (its address does not
 * depend on a nonce; the vault only stores it and calls it from feedContest). { pret: true, to, data, attendu, sha256 } when it may be
 * sent; { pret: false, fait: true } once code is there; else a refusal. A record without a contest has no step 0.
 * ⛔ REGLE_ETAPE0: every transaction of the pack wallet takes a nonce, and the seven steps need nonceN .. nonceN + 6 untouched. So
 *   from the pack wallet (`wallet` = the record's deployer) step 0 is refused until step 7 (the claim guarantee) is mined.
 */
export async function contestSuivant(rec, rpc, wallet = null) {
  const non = (raison, plus = {}) => ({ pret: false, raison, ...plus });
  if (!rec.contest) return non('this pack names an existing contest: there is no step 0');
  const pw = await refusPackWallet(rec, rpc, wallet, REGLE_ETAPE0);
  if (pw) return pw;
  if (rec.fixtureDeTest || rec.provisoire) return non('this record is a TEST FIXTURE (or carries a provisional slot code hash): nothing is offered');
  const faux = await integrite(rec);
  if (faux.length) return non('record integrity MISMATCH: ' + faux.join(', '));
  const chaine = await rpc('eth_chainId', []).catch(() => null);
  if (chaine === null || BigInt(chaine) !== BigInt(rec.chaine)) return non('switch the wallet to Base (' + rec.chaine + ')');
  const px = await rpc('eth_getCode', [CREATE2_PROXY, 'latest']).catch(() => null);
  if (px === null) return non('code not read: try again');
  if (String(px).toLowerCase() !== CREATE2_PROXY_CODE) return non('the CREATE2 deployer does not have its known code: STOP', { arret: true });
  const code = await rpc('eth_getCode', [adresse(rec.contest.adresse), 'latest']).catch(() => null);
  if (code === null) return non('code not read: try again');
  if (code !== '0x' && code !== '0x0') {
    if (rec.contest.codehash && '0x' + keccakHex(code) !== String(rec.contest.codehash).toLowerCase()) return non('another code is at the contest address: STOP', { arret: true });
    return non('the contest is deployed', { fait: true });
  }
  const data = donneesContest(rec);
  return { pret: true, to: CREATE2_PROXY, data, attendu: adresse(rec.contest.adresse), sha256: await sha256Hex(data) };
}
/** what the page checks on the contest deploy; [] = all good (the code must be there; its hash too when the record pins one) */
export function controleContest(rec, tx, recu, code) {
  const ko = [];
  if (!tx || !recu) return ['transaction or receipt not found'];
  if (String(recu.status) !== '0x1') ko.push('contest deploy FAILED on chain (status ' + recu.status + ')');
  if (essai(() => adresse(tx.to)) !== CREATE2_PROXY) ko.push('not sent to the CREATE2 deployer');
  if (String(tx.input || tx.data || '').toLowerCase() !== donneesContest(rec)) ko.push('the sent data is not the frozen contest deploy');
  if (!code || code === '0x') ko.push('no code at the contest address ' + rec.contest.adresse);
  else if (rec.contest.codehash && '0x' + keccakHex(code) !== String(rec.contest.codehash).toLowerCase()) ko.push('the code at the contest address is not the pinned one');
  return ko;
}

/* ---------------- on-chain reads ---------------- */
const mot = (h, i = 0) => String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1));
const enAdresse = (h) => { const m = mot(h); return m.length === 64 ? '0x' + m.slice(24) : null; };
const enEntier = (h) => { const m = mot(h); return m.length === 64 ? BigInt('0x' + m).toString() : null; };
const enBool = (h) => { const m = mot(h); return m.length === 64 ? (BigInt('0x' + m) === 1n ? true : BigInt('0x' + m) === 0n ? false : null) : null; };
async function lire(rpc, to, sig, argAdresse, argEntier) {
  const data = selecteur(sig) + (argAdresse ? adresse(argAdresse).slice(2).padStart(64, '0') : '') + (argEntier !== undefined ? BigInt(argEntier).toString(16).padStart(64, '0') : '');
  try { return await rpc('eth_call', [{ to, data }, 'latest']); } catch (_) { return null; }
}

/** every check of the pack, read on chain from the seven transaction hashes; returns { ok, lignes: [{ ok, quoi, vu }], adr } */
export async function verifierPack(rec, hashes, rpc) {
  const lignes = [];
  const t = (ok, quoi, vu = '') => { lignes.push({ ok: !!ok, quoi, vu: String(vu) }); return !!ok; };
  const faux = await integrite(rec);
  t(faux.length === 0, 'record integrity (sha256 of every step, every creation and the pack)', faux.join(', ') || rec.sha256Pack);
  t(!rec.fixtureDeTest && !rec.provisoire, 'the record is not a test fixture and pins no provisional slot hash');
  const n = LETTRES.length;
  t(Array.isArray(hashes) && hashes.length === n, 'seven transaction hashes (' + LETTRES.join(', ') + ' in order)', (hashes || []).length);
  if (!(Array.isArray(hashes) && hashes.length === n)) return { ok: false, lignes, adr: {} };
  const chaine = await rpc('eth_chainId', []).catch(() => null);
  t(chaine !== null && BigInt(chaine) === BigInt(rec.chaine), 'network is Base (' + rec.chaine + ')', chaine);
  const pred = adressesPack(rec);
  for (let k = 0; k < n; k++) {
    const tx = await rpc('eth_getTransactionByHash', [hashes[k]]).catch(() => null);
    const recu = await rpc('eth_getTransactionReceipt', [hashes[k]]).catch(() => null);
    const e = rec.etapes[k];
    const ko = controleEtape(rec, k, tx, recu);
    t(ko.length === 0, 'step ' + (k + 1) + ' ' + produit(e) + ': tx.from = deployer, nonce N+' + k + ', the frozen creation data, status 1, at ' + pred[e.lettre], ko.join(' · ') || hashes[k]);
  }
  for (let k = 0; k < n; k++) {
    const e = rec.etapes[k], a = pred[e.lettre];
    const code = await rpc('eth_getCode', [a, 'latest']).catch(() => null);
    const brut = String(code || '0x').replace(/^0x/, '');
    t(brut.length / 2 === e.runtimeOctets, produit(e) + ' runtime size ' + e.runtimeOctets + ' bytes', brut.length / 2);
    t(brut.length > 0 && (await sha256Hex(codeMasque(brut, e.immutables))) === e.runtimeSha256Masque, produit(e) + ' runtime code = the frozen build (immutable slots masked)', a);
  }
  const X = rec.existants, Q = rec.parametres, { T, K, E, Rv, V, Wk, G } = pred;
  const eqA = async (to, sig, attendu, quoi, arg) => { const v = enAdresse(await lire(rpc, to, sig, arg)); return t(v === adresse(attendu), quoi, v); };
  const eqN = async (to, sig, attendu, quoi) => { const v = enEntier(await lire(rpc, to, sig)); return t(v === String(attendu), quoi, v); };
  const eqB = async (to, sig, attendu, quoi, arg) => { const v = enBool(await lire(rpc, to, sig, arg)); return t(v === attendu, quoi, v); };
  const eqH = async (to, sig, attendu, quoi) => { const v = mot(await lire(rpc, to, sig)); return t(v === String(attendu).replace(/^0x/, '').toLowerCase(), quoi, '0x' + v); };
  /* the hearts' clock, read again: START must still be the week of 2026-11-18 */
  const g = enEntier(await lire(rpc, X.likes, 'GENESIS()')), ep = enEntier(await lire(rpc, X.likes, 'EPOCH()'));
  const start = essai(() => epoqueStart(g, ep));
  t(start !== null && String(start) === String(Q.startEpoch), 'START = the hearts week that begins 2026-11-18 00:00 UTC (GENESIS ' + g + ', EPOCH ' + ep + ')', start);
  const cur = enEntier(await lire(rpc, X.likes, 'currentEpoch()'));
  for (const [G0, nom, walSig, wal] of [[T, 'TAM art', 'DEV_WALLET()', Q.tamDevWallet], [K, 'Skins', 'FEE_WALLET()', Q.skinsFeeWallet]]) {
    await eqA(G0, 'ROUTER()', X.router, nom + '.ROUTER() = the live payment router');
    await eqA(G0, 'TBLOCK()', X.tblock, nom + '.TBLOCK() = canonical TBLOCK');
    if (G0 === K) await eqA(G0, 'USDC()', X.usdc, nom + '.USDC()'); /* TAM art keeps no USDC getter: its constructor checked expectedUsdc */
    await eqA(G0, walSig, wal, nom + '.' + walSig.replace('()', '') + ' = the record wallet');
    await eqA(G0, 'DEST()', V, nom + '.DEST() = the vault');
    await eqA(G0, 'VAULT()', V, nom + '.VAULT() = the vault');
    await eqB(V, 'isGame(address)', cur !== null && BigInt(cur) >= BigInt(Q.startEpoch), 'vault.isGame(' + nom + ') = (START has begun)', G0);
  }
  await eqA(K, 'owner()', rec.deployeur, 'Skins.owner() = the deployer (it can only allow currencies)');
  for (const [G0, nom, usd] of [[E, 'Life entry', Q.entryUsdE18], [Rv, 'Life revive', Q.reviveUsdE18]]) {
    await eqA(G0, 'TBLOCK()', X.tblock, nom + '.TBLOCK() = canonical TBLOCK');
    await eqA(G0, 'VAULT()', V, nom + '.VAULT() = the vault');
    await eqA(G0, 'LIKES()', X.likes, nom + '.LIKES() = the hearts (its price)');
    await eqN(G0, 'ENTRY_USD_E18()', usd, nom + '.ENTRY_USD_E18()');
    await eqN(G0, 'MAX_PRICE_AGE()', Q.maxPriceAge, nom + '.MAX_PRICE_AGE()');
  }
  const C = rec.etapes[4].config;
  for (const [sig, val] of [['TBLOCK()', X.tblock], ['LIKES()', X.likes], ['CONTEST()', X.contest], ['LOCK()', X.lock], ['ROUTER()', X.router], ['PREV()', X.prevVault], ['DEV()', Q.dev], ['DEV2()', Q.dev2],
    ['GAME_0()', T], ['GAME_1()', K], ['GAME_2()', E], ['GAME_3()', Rv], ['GAME_4()', '0x0000000000000000000000000000000000000000'],
    ['RESERVED_0()', rec.slots[0].adresse], ['RESERVED_1()', rec.slots[1].adresse]]) await eqA(V, sig, val, 'vault.' + sig.replace('()', '') + ' = ' + val);
  for (const [sig, val] of [['GAME_COUNT()', 4], ['START_EPOCH()', Q.startEpoch], ['closeCursor()', Q.startEpoch], ['REWARD_BPS()', C.rewardBps], ['TOP_BPS()', C.topBps], ['REBATE_BPS()', C.rebateBps],
    ['MAX_EPOCH_BUDGET()', C.maxEpochBudget], ['CLAIM_WINDOW()', C.claimWindow], ['MAX_FEED_PER_CALL()', C.maxFeedPerCall], ['FEED_COOLDOWN()', C.feedCooldown]]) await eqN(V, sig, val, 'vault.' + sig.replace('()', '') + ' = ' + val);
  await eqB(V, 'RESERVED_0_DIRECT()', rec.slots[0].direct, 'vault slot 1 kind = ' + (rec.slots[0].direct ? 'direct' : 'router'));
  await eqB(V, 'RESERVED_1_DIRECT()', rec.slots[1].direct, 'vault slot 2 kind = ' + (rec.slots[1].direct ? 'direct' : 'router'));
  await eqH(V, 'RESERVED_0_CODEHASH()', rec.slots[0].codehash, 'vault slot 1 pinned code hash = the record one (' + rec.slots[0].nom + ')');
  await eqH(V, 'RESERVED_1_CODEHASH()', rec.slots[1].codehash, 'vault slot 2 pinned code hash = the record one (' + rec.slots[1].nom + ')');
  await eqB(V, 'rescueRenounced()', false, 'vault rescue not renounced at deploy (DEV / DEV2 keep the 7-day public rescue)');
  await eqA(Wk, 'VAULT()', V, 'Weekly.VAULT() = the vault');
  await eqA(Wk, 'TBLOCK()', X.tblock, 'Weekly.TBLOCK()');
  await eqA(Wk, 'WTCOIN()', X.wtcoin, 'Weekly.WTCOIN()');
  await eqA(Wk, 'LOCK()', X.lock, 'Weekly.LOCK()');
  await eqA(Wk, 'LIKES()', X.likes, 'Weekly.LIKES() = the hearts (read from the vault)');
  await eqA(Wk, 'guardian()', Q.guardian, 'Weekly.guardian() = the record guardian');
  await eqN(Wk, 'T0()', g, 'Weekly.T0() = the hearts GENESIS');
  await eqN(Wk, 'EPOCH()', 604800, 'Weekly.EPOCH() = 7 days');
  await eqN(Wk, 'MAX_POT_WTCOIN()', Q.maxPotWtcoin, 'Weekly.MAX_POT_WTCOIN()');
  await eqN(Wk, 'MAX_POT_TBLOCK()', Q.maxPotTblock, 'Weekly.MAX_POT_TBLOCK()');
  await eqA(G, 'VAULT()', V, 'Guarantee.VAULT() = the vault');
  await eqA(G, 'LIKES()', X.likes, 'Guarantee.LIKES()');
  await eqA(G, 'LOCK()', X.lock, 'Guarantee.LOCK()');
  await eqA(G, 'TBLOCK()', X.tblock, 'Guarantee.TBLOCK()');
  /* owner order 2026-11-19: the guarantee photographed the deploy week (START) in its constructor */
  const wn = enEntier(await lire(rpc, G, 'weekNeed(uint256)', null, Q.startEpoch));
  t(wn !== null && BigInt(wn) > 0n, 'Guarantee.weekNeed(START) > 0: the deploy week is guaranteed from the deploy on', wn);
  return { ok: lignes.every((x) => x.ok), lignes, adr: pred };
}
