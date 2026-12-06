/**
 * ⛔⛔ UN REPLI POUR LES `eth_getLogs` DU SCAN DES CREATIONS — 2026-10-09, mesure a l appui.
 *
 * Symptome (Phil, capture du 2026-10-09) : « t as plus de blocks affiches sur la map ». La Map ne pose,
 * apres elagage, que les blocks de `/api/trending` ; ce jour-la la prod en rendait 39 lignes, dont 26
 * actions de l emetteur et 13 blocks — la plus recente paire datait du 2026-10-06 14:37 UTC.
 *
 * Cause mesuree : `mainnet.base.org` repond `429 « request limit reached »` a TOUT `eth_getLogs` (meme
 * 10 blocs), pendant qu il sert `eth_blockNumber`, `eth_getCode`, `eth_getBalance` ; son jumeau
 * `developer-access-mainnet.base.org` repond `503`. Ce sont les DEUX seuls noeuds de `rpcServeur`.
 * Le scan des creations rendait donc `fenetresRatees: 40` (≈ 80 000 blocs, ≈ 44 h) et n avancait plus :
 * aucun block ne d apres le 2026-10-07 n entrait dans l index, donc jamais dans le classement, donc
 * jamais sur la Map. Sur les seuls ~10 000 derniers blocs, 23 blocks avaient un marche passant le
 * filtre du classement (liquidite >= 500 $, volume 24 h > 0) — 0 sur 23 etaient servis.
 *
 * Le repli : si le lecteur principal JETTE sur un `eth_getLogs`, on demande au(x) noeud(s) de repli.
 *   ⛔ SEULEMENT `eth_getLogs` : les autres methodes passent deja par le principal.
 *   ⛔ SEULEMENT UN TABLEAU EST UNE REPONSE. Un repli qui rendrait autre chose (null, objet, `0x`)
 *     est une ERREUR, jamais « aucune creation » — une liste vide inventee se confondrait avec une
 *     fenetre calme, et c est exactement la faute que le pin de la factory (app.html) redoutait.
 *   ⛔ L ERREUR DU PRINCIPAL N EST PAS AVALEE : si tous les replis echouent aussi, c est elle qui part,
 *     et la fenetre reste « ratee » chez `listerCreations` — nommee, jamais vide.
 *   ⛔⛔ SAUF QUAND UN REPLI REFUSE PAR BUDGET (2026-10-09) : le noeud d archive est le DERNIER repli de
 *     `rpcServeur` (serveur-web.js) et, budget du jour epuise, il refuse sans appel (« archive node daily
 *     budget reached »). Ce refus etait avale ici et c est l erreur de base.org qui sortait : un refus
 *     certain jusqu a 00 h UTC se lisait comme un debit passager, et `refusDeBudget` ne pouvait le voir.
 *     Le budget ouvre donc le message (un journal tronque le garde), celui du principal suit ; l erreur
 *     du principal reste en `cause`. Sans refus de budget, rien ne change : c est elle qui part.
 *   ⚠️ CE QUE LE REPLI NE FAIT PAS : l archive. publicnode sert un getLogs a -6 000 blocs et repond
 *     `403 « Archive requests require a personal token »` des -9 000 (mesure du 2026-10-09). Une
 *     fenetre plus profonde reste donc ratee — et le dit. Le scan incremental (toutes les 5 min, ~150
 *     blocs) est, lui, toujours dans la profondeur servie.
 */
/* ⛔ JUMEAU de RE_BUDGET_ARCHIVE (serveur-web.js) — test-rpc-archive-20261009.mjs D1 les lie bout a bout */
const RE_BUDGET_ARCHIVE = /archive node daily budget reached/;
export function avecRepliLogs(principal, replis) {
  const liste = Array.isArray(replis) ? replis.filter((f) => typeof f === 'function') : [];
  return async function rpcAvecRepli(methode, params) {
    try {
      return await principal(methode, params);
    } catch (e) {
      if (methode !== 'eth_getLogs' || !liste.length) throw e;
      let budget = null;
      for (const repli of liste) {
        try {
          const r = await repli(methode, params);
          if (Array.isArray(r)) return r;
        } catch (x) { /* repli suivant — mais un refus de BUDGET est retenu */
          const m = String((x && x.message) || x);
          if (budget === null && RE_BUDGET_ARCHIVE.test(m)) budget = m;
        }
      }
      if (budget !== null) throw new Error(budget + ' (primary node: ' + String((e && e.message) || e) + ')', { cause: e });
      throw e;
    }
  };
}

/**
 * L ISSUE D UNE REQUETE JSON-RPC ENVOYEE, en quatre classes publiables (2026-10-10, compteurs par hote de serveur-web.js) :
 *   'ok'     un `result` rendu (meme `null` ou `0x` : le noeud a REPONDU — ce qu en fait l appelant est son affaire) ;
 *   'limite' HTTP 429, ou une erreur de debit / de plafond (rate, limit, too many, capacity) ;
 *   'erreur' toute autre reponse (403 archive, 413, 5xx, corps illisible, erreur JSON-RPC) ;
 *   'reseau' rien de recu : coupure, delai depasse (`reseau` vrai — c est l appelant qui sait que fetch a leve).
 * ⛔ Pure, ne leve jamais : un compteur ne doit pas casser une lecture.
 */
export function classeEnvoi(statut, corps, reseau = false) {
  if (reseau) return 'reseau';
  const err = corps && typeof corps === 'object' && corps.error ? String(corps.error.message || '') : '';
  if (statut === 429 || /rate|limit|429|too many|capacity/i.test(err)) return 'limite';
  if (corps && typeof corps === 'object' && !corps.error && corps.result !== undefined && statut >= 200 && statut < 300) return 'ok';
  return 'erreur';
}

/** 2026-12-03: blocks are 0.2 s apart on Base; a window that ends at a head read on another node may be one block early here. Such a refusal is asked
 *  once more after `pauseMs`, on the same node, instead of going on to the paid archive node. Any other error is thrown at once. */
export function patientAtHead(lire, pauseMs = 500) {
  return async (m, p) => { try { return await lire(m, p); } catch (e) {
    if (!/beyond current head/i.test(String((e && e.message) || e))) throw e;
    await new Promise((ok) => setTimeout(ok, pauseMs)); return lire(m, p); } };
}

/** game878 (prod 2026-12-06, game877's instrument): the archive's daily "Invalid params" (63 by 14:44 UTC) are eth_getLogs with
 *  toBlock '0xNaN' -- a caller's arithmetic, sent to every public node and then to the PAID archive. Such a window is malformed for every
 *  node: it is named here and never sent. Returns null when the block fields are well formed (a hex number or a tag), else what is wrong. */
const BLOC_OK = /^(0x[0-9a-f]+|latest|earliest|pending|safe|finalized)$/i; /* lenient on leading zeros: only what no node can read is stopped */
export function blocsMalformes(methode, params) {
  if (methode !== 'eth_getLogs' || !Array.isArray(params) || !params[0] || typeof params[0] !== 'object') return null;
  const q = params[0], faux = [];
  for (const k of ['fromBlock', 'toBlock']) if (k in q && q[k] !== undefined && !BLOC_OK.test(String(q[k]))) faux.push(k + ' ' + String(q[k]).slice(0, 12));
  return faux.length ? faux.join(', ') : null;
}

/** game876 (measured on prod 2026-12-06, the 15 min after the game875 deploy): gateway.tenderly.co/public/base refused 468 log windows
 *  ("invalid params" -- data: "Block range too large: maximum 1000 blocks without an access key"), nearly all in the start-up catch-up, and
 *  each went on to the PAID archive node (537 archive calls in those 15 min, +1 in the next 15). A window wider than `maxBlocs` is now asked
 *  of this node in `maxBlocs` pieces, one after the other, joined in order; wider than `maxBlocs * maxMorceaux` it is NOT sent at all
 *  (thrown at once, the next fallback answers -- no request wasted). Any failed piece fails the window: never half a list.
 *  Only eth_getLogs with numeric fromBlock/toBlock is touched; a blockHash, a tag ('latest') or another method passes through.
 *  `compte` (optional) counts { decoupees, morceaux, nonEnvoyees }. */
export function fenetresBornees(lire, { maxBlocs = 1000, maxMorceaux = 3, compte = null } = {}) {
  const hex = (v) => (typeof v === 'string' && /^0x[0-9a-f]+$/i.test(v) ? BigInt(v) : null);
  return async (m, p) => {
    const q = m === 'eth_getLogs' && Array.isArray(p) && p[0] && typeof p[0] === 'object' ? p[0] : null;
    const de = q && !q.blockHash ? hex(q.fromBlock) : null, a = q && !q.blockHash ? hex(q.toBlock) : null;
    if (de === null || a === null || a < de) return lire(m, p);
    const n = a - de + 1n, max = BigInt(maxBlocs);
    if (n <= max) return lire(m, p);
    if (n > max * BigInt(maxMorceaux)) {
      if (compte) { compte.nonEnvoyees += 1; /* game877: how wide (prod: 427 of 477 refused windows were > 3,000 blocks -- sizes unknown) */
        const b = n <= 10000n ? '<=10k' : n <= 20000n ? '<=20k' : n <= 50000n ? '<=50k' : '>50k';
        compte.tailles = compte.tailles || {}; compte.tailles[b] = (compte.tailles[b] || 0) + 1; }
      throw new Error('window of ' + n + ' blocks too wide for this node, not sent'); }
    if (compte) compte.decoupees += 1;
    const tout = [];
    for (let d = de; d <= a; d += max) {
      const f = d + max - 1n < a ? d + max - 1n : a;
      if (compte) compte.morceaux += 1;
      const r = await lire(m, [{ ...q, fromBlock: '0x' + d.toString(16), toBlock: '0x' + f.toString(16) }, ...p.slice(1)]);
      if (!Array.isArray(r)) throw new Error('not a list');
      tout.push(...r);
    }
    return tout;
  };
}

/** Un lecteur JSON-RPC minimal sur UNE url (pas de rotation : la liste des replis l ordonne).
 *  `surEnvoi(classe)` (2026-10-10, facultatif) : appele UNE fois par requete reellement envoyee, avec son issue (classeEnvoi).
 *  Sans lui, rien ne change. */
export function lecteurUrl(url, { delai = 15000, fetchImpl = globalThis.fetch, surEnvoi = null } = {}) {
  let id = 0;
  const noter = (c) => { if (typeof surEnvoi === 'function') { try { surEnvoi(c); } catch { /* un compteur ne casse jamais une lecture */ } } };
  return async function lire(methode, params) {
    let r;
    try {
      r = await fetchImpl(url, { method: 'POST', signal: AbortSignal.timeout(delai),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: methode, params }) });
    } catch (e) { noter('reseau'); throw e; }
    let j;
    try { j = await r.json(); } catch (e) { noter(classeEnvoi(r.status, null, /abort|timeout/i.test(String(e && e.name)))); throw e; }
    noter(classeEnvoi(r.status, j));
    if (!j || j.error || j.result === undefined) {
      throw new Error(String((j && j.error && j.error.message) || ('HTTP ' + r.status)).slice(0, 120));
    }
    return j.result;
  };
}
