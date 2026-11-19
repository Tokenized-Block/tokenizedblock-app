/* banc-skin-relance-fork-20261119.mjs — RELIST A SKIN WHOSE AUCTION ENDED WITH NO BID, ON A FORK, WITH THE APP'S OWN BATCH.
 * (2026-11-19, the owner, in the live auction room: "Skin #2 dresses UNIT · Auction ended · no bid … there is no button to relaunch the
 *  bid on it".)
 * On the LIVE skins contract (S.BLOCKSKINS = 0x8af3…d1d8, its deployed code checked against the frozen build of
 * contracts/src/BlockSkins1.sol), judged on chain reads (skinsPage via decoderPage, ownerOf, listingOf, receipt status), never on an event:
 *   0. the code on the fork IS the recorded build (runtime sha256 with its immutables masked), its source file is the one read;
 *   1. a skin (an existing unlisted one, moved to a fresh seller on the fork) goes to a 1-hour auction; settle before the end reverts;
 *   2. the fork is mined past the end with no bid;
 *   3. a NON-SELLER: the app refuses before building anything (relectureAvantSigner -> "Only its seller"); and the same two calls sent
 *      from that wallet revert on chain as one batch (settle alone would pass — anyone may settle — but startAuction is NotAllowed);
 *   4. atomicity witness: the seller's batch whose second call is refused (a currency not allowed) reverts WHOLE — the settle is undone;
 *   5. the seller: the skin read again, relectureAvantSigner ok, the calls = appelsRelance (skins-marche.js), sent by envoyerLotAtomique
 *      (envoi.js, sansRepliV1) -> CONFIRME in ONE transaction; then the new auction is live: price, currency, end = that block + 1 h,
 *      no bid, seller = the seller, and ownerOf = the contract (escrow, as _open does);
 *   6. the fallback (a wallet that cannot batch): the same two calls one after the other also relist it (snapshot, then undone).
 * ⛔ BOUNDS: a fork (base-anvil, shared: evm_snapshot / evm_revert, never restarted), accounts IMPERSONATED, no key. The "wallet" is a
 *   shim: its wallet_sendCalls runs the calls through a tiny batch executor put AT the seller's address with anvil_setCode (fork only —
 *   a stand-in for a smart wallet: msg.sender is the seller, one transaction, all or nothing). It proves the calls and their effect, NOT
 *   a real wallet (Base Account / MetaMask) nor the app's DOM (test-skin-relance-20261119 runs that).
 * Usage: node banc-skin-relance-fork-20261119.mjs [fork url, default http://127.0.0.1:9562] */
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as S from './blockskins.js';
import * as M from './skins-marche.js';
import { envoyerLotAtomique } from './envoi.js';
import { selecteur } from './encodeur.js';
import { codeMasque } from './pack-economie-v2.js';
import { SKINS_SPIN_DEPLOIEMENT } from './skins-spin-deploiement.js';

const URL_FORK = /^https?:/.test(process.argv[2] || '') ? process.argv[2] : 'http://127.0.0.1:9562';
let n = 0, ko = 0, id = 0;
const ok = (c, m) => { n += 1; if (c) console.log('ok  ' + m); else { ko += 1; console.log('KO  ' + m); } return c; };
const rpc = async (method, params) => {
  const r = await (await fetch(URL_FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json();
  if (r.error) { const e = new Error(r.error.message); e.data = r.error.data; throw e; }
  return r.result;
};
const hex = (v) => '0x' + BigInt(v).toString(16);
const w = (v) => BigInt(v).toString(16).padStart(64, '0');
const pad = (a) => String(a).slice(2).toLowerCase().padStart(64, '0');
const K = String(S.BLOCKSKINS).toLowerCase(), USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
/* fork-only batch executor (Solidity 0.8.24, see the header): executeBatch((address,uint256,bytes)[]) callable only by itself */
const BATCH_EXEC_RUNTIME = '0x60806040526004361061001d575f3560e01c806334fcd5be14610021575b5f80fd5b61003b6004803603810190610036919061023f565b61003d565b005b3073ffffffffffffffffffffffffffffffffffffffff163373ffffffffffffffffffffffffffffffffffffffff16146100ab576040517f08c379a00000000000000000000000000000000000000000000000000000000081526004016100a2906102e4565b60405180910390fd5b5f5b828290508110156101d1575f808484848181106100cd576100cc610302565b5b90506020028101906100df919061033b565b5f0160208101906100f091906103bc565b73ffffffffffffffffffffffffffffffffffffffff1685858581811061011957610118610302565b5b905060200281019061012b919061033b565b6020013586868681811061014257610141610302565b5b9050602002810190610154919061033b565b806040019061016391906103e7565b604051610171929190610485565b5f6040518083038185875af1925050503d805f81146101ab576040519150601f19603f3d011682016040523d82523d5f602084013e6101b0565b606091505b5091509150816101c257805160208201fd5b505080806001019150506100ad565b505050565b5f80fd5b5f80fd5b5f80fd5b5f80fd5b5f80fd5b5f8083601f8401126101ff576101fe6101de565b5b8235905067ffffffffffffffff81111561021c5761021b6101e2565b5b602083019150836020820283011115610238576102376101e6565b5b9250929050565b5f8060208385031215610255576102546101d6565b5b5f83013567ffffffffffffffff811115610272576102716101da565b5b61027e858286016101ea565b92509250509250929050565b5f82825260208201905092915050565b7f6f6e6c792073656c6600000000000000000000000000000000000000000000005f82015250565b5f6102ce60098361028a565b91506102d98261029a565b602082019050919050565b5f6020820190508181035f8301526102fb816102c2565b9050919050565b7f4e487b71000000000000000000000000000000000000000000000000000000005f52603260045260245ffd5b5f80fd5b5f80fd5b5f80fd5b5f823560016060038336030381126103565761035561032f565b5b80830191505092915050565b5f73ffffffffffffffffffffffffffffffffffffffff82169050919050565b5f61038b82610362565b9050919050565b61039b81610381565b81146103a5575f80fd5b50565b5f813590506103b681610392565b92915050565b5f602082840312156103d1576103d06101d6565b5b5f6103de848285016103a8565b91505092915050565b5f80833560016020038436030381126104035761040261032f565b5b80840192508235915067ffffffffffffffff82111561042557610424610333565b5b60208301925060018202360383131561044157610440610337565b5b509250929050565b5f81905092915050565b828183375f83830152505050565b5f61046c8385610449565b9350610479838584610453565b82840190509392505050565b5f610491828486610461565b9150819050939250505056fea2646970667358221220d7b1c701e6b40bb5144a844967b762a12cc5025465d7ffd11ee2e9741ad66bf664736f6c63430008180033';
const BATCH_EXEC_SOURCE = 'contract BatchExec { struct Call { address to; uint256 value; bytes data; } function executeBatch(Call[] calldata calls) external payable { require(msg.sender == address(this), "only self"); for (uint256 i = 0; i < calls.length; i++) { (bool ok, bytes memory r) = calls[i].to.call{value: calls[i].value}(calls[i].data); if (!ok) assembly { revert(add(r, 32), mload(r)) } } } }';
const encBatch = (calls) => {
  const tuples = calls.map((c) => { const d = String(c.data).replace(/^0x/, ''), len = d.length / 2; return pad(c.to) + w(BigInt(c.value || 0)) + w(96) + w(len) + d.padEnd(Math.ceil(len / 32) * 64, '0'); });
  const offs = []; let cur = calls.length * 32; for (const t of tuples) { offs.push(w(cur)); cur += t.length / 2; }
  return '0x' + selecteur('executeBatch((address,uint256,bytes)[])') + w(32) + w(calls.length) + offs.join('') + tuples.join('');
};
async function envoyer(de, tx) {
  const h = await rpc('eth_sendTransaction', [{ from: de, to: tx.to, data: tx.data, value: tx.value || '0x0', gas: hex(1500000) }]);
  for (let i = 0; i < 100; i += 1) { const r = await rpc('eth_getTransactionReceipt', [h]); if (r) return r; await new Promise((o) => setTimeout(o, 100)); }
  throw new Error('no receipt ' + h);
}
const impersoner = async (a) => { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, hex(10n ** 18n)]); };
const lireSkin = async (tokenId) => { const s = S.decoderPage(await rpc('eth_call', [{ to: K, data: S.appelPage(tokenId, 1) }, 'latest']))[0] || null; if (s) s.contrat = K; return s; };
const ownerOf = async (tokenId) => '0x' + String(await rpc('eth_call', [{ to: K, data: '0x' + selecteur('ownerOf(uint256)') + w(tokenId) }, 'latest'])).slice(-40);
const listingOf = async (tokenId) => {
  const h = String(await rpc('eth_call', [{ to: K, data: '0x' + selecteur('listingOf(uint256)') + w(tokenId) }, 'latest'])).slice(2), x = (i) => h.slice(i * 64, i * 64 + 64);
  return { seller: '0x' + x(0).slice(24), currency: '0x' + x(1).slice(24), price: BigInt('0x' + x(2)), start: BigInt('0x' + x(3)), end: BigInt('0x' + x(4)), id: BigInt('0x' + x(5)), bidder: '0x' + x(6).slice(24), bid: BigInt('0x' + x(7)) };
};
const horloge = async () => BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp);
/** a wallet shim for envoyerLotAtomique: wallet_sendCalls (2.0.0, atomicRequired) = ONE transaction from `qui` to itself, executeBatch */
const shim = (qui, j) => ({
  async request({ method, params }) {
    if (method === 'eth_chainId') return '0x2105';
    if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [qui];
    if (method === 'wallet_sendCalls') {
      const p = params[0];
      if (p.version !== '2.0.0' || p.atomicRequired !== true) throw new Error('not an atomic 2.0.0 batch');
      j.demandes.push(p.calls);
      j.recu = await envoyer(qui, { to: qui, data: encBatch(p.calls), value: hex(p.calls.reduce((a, c) => a + BigInt(c.value || 0), 0n)) });
      return { id: 'fork-relist-' + j.demandes.length };
    }
    if (method === 'wallet_getCallsStatus') return { version: '2.0.0', atomic: true, status: j.recu && j.recu.status === '0x1' ? 200 : 500, receipts: j.recu ? [j.recu] : [] };
    throw new Error('shim: ' + method);
  },
});

const tete = parseInt(await rpc('eth_blockNumber', []), 16);
console.log('fork ' + URL_FORK + ' · block ' + tete + ' · skins contract ' + K);
ok(K === '0x8af30a8c49c4a8660df796eb72303963a499d1d8', '0a the app\'s active skins contract is the live one named in the brief');
/* the deployment record of that address (skins-spin-deploiement.js, its `etapes`), found by its address, never by position */
const trouver = (x) => { if (Array.isArray(x)) { for (const y of x) { const r = trouver(y); if (r) return r; } } else if (x && typeof x === 'object') { if (String(x.adresse).toLowerCase() === K && x.runtimeSha256Masque) return x; for (const y of Object.values(x)) { const r = trouver(y); if (r) return r; } } return null; };
const rec = trouver(SKINS_SPIN_DEPLOIEMENT);
const code = await rpc('eth_getCode', [K, 'latest']);
const masque = rec ? crypto.createHash('sha256').update(codeMasque(code, rec.immutables)).digest('hex') : '';
ok(!!rec && masque === rec.runtimeSha256Masque, '0b its code on the fork = the recorded build (masked runtime sha256 ' + masque.slice(0, 12) + '…)');
const srcSha = crypto.createHash('sha256').update(fs.readFileSync(new URL('./contracts/src/BlockSkins1.sol', import.meta.url))).digest('hex');
ok(!!rec && rec.source === 'contracts/src/BlockSkins1.sol' && rec.sha256Source === srcSha, '0c that build is contracts/src/BlockSkins1.sol, the file read (sha256 ' + srcSha.slice(0, 12) + '…)');

const snap = await rpc('evm_snapshot', []);
try {
  /* 1. a skin: an existing one not listed, held by an account without code, moved to a fresh seller (fork only) */
  const v = await S.lireSkins({ rpc });
  let pris = null;
  for (const s of (v.etat === 'LU' ? v.skins : []).filter((x) => x.contrat === K && !x.enVente)) {
    if ((await rpc('eth_getCode', [s.detenteur, 'latest'])) === '0x') { pris = s; break; }
  }
  if (!ok(!!pris, '1a an unlisted skin of the live contract to use: #' + (pris && pris.tokenId) + ' (held by an account without code)')) throw new Error('no skin');
  const T = pris.tokenId, VENDEUR = '0x5e11e700000000000000000000000000000a11ce', INTRUS = '0x5e11e700000000000000000000000000000ba0bb';
  await impersoner(pris.detenteur); await impersoner(VENDEUR); await impersoner(INTRUS);
  ok((await envoyer(pris.detenteur, { to: K, data: '0x23b872dd' + pad(pris.detenteur) + pad(VENDEUR) + w(T) })).status === '0x1' && (await ownerOf(T)) === VENDEUR, '1b skin #' + T + ' moved to a fresh seller (fork only)');
  ok((await S.deviseAdmise({ rpc, devise: USDC })) === true, '1c USDC is an admitted currency (currencyAllowed read on chain)');
  const P1 = 1_000_000n;
  const r1 = await envoyer(VENDEUR, S.appelOuvrirEnchere(T, USDC, P1, 3600n, K));
  const t1 = BigInt((await rpc('eth_getBlockByNumber', [r1.blockNumber, false])).timestamp);
  const l1 = await listingOf(T);
  ok(r1.status === '0x1' && l1.seller === VENDEUR && l1.end === t1 + 3600n && l1.bidder === S.ETH && (await ownerOf(T)) === K, '1d a 1-hour auction from 1 USDC: listed, ends at its block + 3600 s, the contract holds the skin');
  ok((await envoyer(INTRUS, S.appelRegler(T, K))).status === '0x0', '1e WITNESS: settle before the end reverts (NotEnded)');
  /* 2. mined past the end, no bid */
  await rpc('evm_increaseTime', [3601]); await rpc('evm_mine', []);
  const fin = await lireSkin(T), maintenant = Number(await horloge());
  ok(fin && fin.enVente && fin.enchere && fin.offre === 0n && fin.encherisseur === S.ETH && maintenant >= fin.fin, '2a past its end, no bid: read again, the auction is ended with no bid');
  ok(M.peutRelancer(fin, VENDEUR, maintenant) === true && M.peutRelancer(fin, INTRUS, maintenant) === false, '2b the app offers the relist to its seller only (peutRelancer)');
  /* 3. a non-seller */
  const rlI = M.relectureAvantSigner({ genre: 'RELANCE_ENCHERE', montre: fin, frais: fin, moi: INTRUS, t: maintenant });
  ok(rlI.ok === false && /Only its seller/.test(rlI.raison), '3a the app refuses a non-seller before building anything: "' + rlI.raison.slice(0, 60) + '…"');
  const appelsI = M.appelsRelance({ tokenId: T, devise: USDC, brut: 2_500_000n, duree: 3600n, enchere: true, contrat: K });
  await rpc('anvil_setCode', [INTRUS, BATCH_EXEC_RUNTIME]);
  const jI = { demandes: [] };
  const rI = await envoyerLotAtomique({ eth: shim(INTRUS, jI), rpc, chaineAttendue: 8453, compte: INTRUS, calls: appelsI, sansRepliV1: true, delai: 50 });
  const apresI = await listingOf(T);
  /* the probe accuses itself: WHY did it revert? the batch replayed as a call must answer the contract's NotAllowed() (startAuction:
   *   _ownerOf != msg.sender after a settle that gave the skin back to its seller) — not the executor, not the settle */
  let raisonI = '';
  try { await rpc('eth_call', [{ from: INTRUS, to: INTRUS, data: encBatch(appelsI) }, 'latest']); } catch (e) { raisonI = String((e && e.data) || ''); }
  ok(raisonI.toLowerCase().startsWith('0x' + selecteur('NotAllowed()')), '3c the revert is the contract\'s NotAllowed() on startAuction (' + raisonI.slice(0, 10) + '), the settle alone would have passed');
  let settleSeul = '';
  try { settleSeul = await rpc('eth_call', [{ from: INTRUS, to: K, data: S.appelRegler(T, K).data }, 'latest']); } catch (e) { settleSeul = 'reverted'; }
  ok(settleSeul === '0x', '3d settle alone from the non-seller succeeds as a call (anyone may settle; the skin would go back to its seller)');
  ok(rI.etat !== 'CONFIRME' && jI.recu && jI.recu.status === '0x0' && apresI.seller === VENDEUR && apresI.start === l1.start && (await ownerOf(T)) === K,
    '3b the same batch from a non-seller reverts on chain (' + rI.etat + '): the ended auction is untouched, the contract still holds the skin');
  /* 4. atomicity witness: second call refused -> the settle is undone too */
  await rpc('anvil_setCode', [VENDEUR, BATCH_EXEC_RUNTIME]);
  const PAS_ADMISE = '0x' + '00'.repeat(19) + '01';
  const jW = { demandes: [] };
  const rW = await envoyerLotAtomique({ eth: shim(VENDEUR, jW), rpc, chaineAttendue: 8453, compte: VENDEUR, calls: [S.appelRegler(T, K), { to: K, data: '0x' + selecteur('startAuction(uint256,address,uint256,uint256)') + w(T) + pad(PAS_ADMISE) + w(1) + w(3600), value: '0x0' }], sansRepliV1: true, delai: 50 });
  const apresW = await listingOf(T);
  let raisonW = '';
  try { await rpc('eth_call', [{ from: VENDEUR, to: VENDEUR, data: encBatch(jW.demandes[0]) }, 'latest']); } catch (e) { raisonW = String((e && e.data) || ''); }
  ok(raisonW.toLowerCase().startsWith('0x' + selecteur('NotAllowed()')), '4b that revert is the contract\'s NotAllowed() on the currency (' + raisonW.slice(0, 10) + ')');
  ok(rW.etat !== 'CONFIRME' && jW.recu.status === '0x0' && apresW.start === l1.start && apresW.seller === VENDEUR && (await ownerOf(T)) === K, '4 WITNESS: a batch whose 2nd call is refused reverts WHOLE — the settle is undone, the old auction stays');
  /* 6 (before 5, on a nested snapshot): the fallback, two transactions one after the other */
  const snap2 = await rpc('evm_snapshot', []);
  const seq = M.appelsRelance({ tokenId: T, devise: USDC, brut: 3_000_000n, enchere: false, contrat: K });
  const s1 = await envoyer(VENDEUR, seq[0]), mid = await ownerOf(T), s2 = await envoyer(VENDEUR, seq[1]), apresS = await lireSkin(T);
  ok(s1.status === '0x1' && mid === VENDEUR && s2.status === '0x1' && apresS.enVente && !apresS.enchere && apresS.prix === 3_000_000n && apresS.devise === USDC && (await ownerOf(T)) === K,
    '6 fallback (one after the other): settle gives the skin back to the seller, then list(3 USDC) escrows it again — no approval needed');
  ok((await envoyer(INTRUS, S.appelRegler(T, K))).status === '0x0', '6b a second settle is refused (the skin is not in an auction any more): nothing can run twice');
  await rpc('evm_revert', [snap2]);
  /* 5. the seller's batch */
  const frais = await lireSkin(T), t5 = Number(await horloge());
  const rl = M.relectureAvantSigner({ genre: 'RELANCE_ENCHERE', montre: fin, frais, moi: VENDEUR, t: t5 });
  ok(rl.ok === true, '5a the skin read again: relectureAvantSigner lets its seller relist');
  const appels = M.appelsRelance({ tokenId: T, devise: USDC, brut: 2_500_000n, duree: 3600n, enchere: true, contrat: K });
  ok(appels.length === 2 && appels[0].data === S.appelRegler(T, K).data && appels[1].data === S.appelOuvrirEnchere(T, USDC, 2_500_000n, 3600n, K).data, '5b the calls = settle(#' + T + ') then startAuction(#' + T + ', USDC, 2.5 USDC, 1 h)');
  const j = { demandes: [] };
  const r = await envoyerLotAtomique({ eth: shim(VENDEUR, j), rpc, chaineAttendue: 8453, compte: VENDEUR, calls: appels, sansRepliV1: true, delai: 50 });
  ok(r.etat === 'CONFIRME' && r.tousConfirmes === true && j.demandes.length === 1 && j.demandes[0].length === 2 && j.recu.status === '0x1', '5c envoyerLotAtomique (sansRepliV1): CONFIRME, ONE wallet request of 2 calls, ONE transaction, status 0x1 (gas ' + BigInt(j.recu.gasUsed) + ')');
  const tB = BigInt((await rpc('eth_getBlockByNumber', [j.recu.blockNumber, false])).timestamp);
  const l5 = await listingOf(T), s5 = await lireSkin(T);
  ok(l5.seller === VENDEUR && l5.currency === USDC && l5.price === 2_500_000n && l5.start === tB && l5.end === tB + 3600n && l5.bidder === S.ETH && l5.bid === 0n && l5.id > l1.id,
    '5d the new auction is live: seller, USDC, 2.5 USDC, start = its block, end = +3600 s, no bid, a NEW listing id (' + l1.id + ' -> ' + l5.id + ')');
  ok((await ownerOf(T)) === K && s5.detenteur === VENDEUR && s5.enVente && s5.enchere && Number(await horloge()) < s5.fin, '5e the contract holds the skin in escrow, the showcase names the seller, the auction has not ended');
  ok(M.peutRelancer(s5, VENDEUR, Number(await horloge())) === false, '5f the row no longer offers a relist (a live auction)');
} finally { await rpc('evm_revert', [snap]); }
console.log('executor source (fork only): ' + BATCH_EXEC_SOURCE.length + ' chars, runtime ' + (BATCH_EXEC_RUNTIME.length - 2) / 2 + ' bytes');
console.log(n + ' assertions, ' + ko + ' KO');
process.exitCode = ko ? 1 : 0;
