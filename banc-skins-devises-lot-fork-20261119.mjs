/* banc-skins-devises-lot-fork-20261119.mjs — THE OWNER'S BATCH ON A FORK: admit the remaining candidate stocks on the ACTIVE skins contract
 * with the page's own code (lireAdmissionsSkin -> lotAdmettre -> envoyerLotAtomique), then LIST A SKIN priced in a newly admitted stock.
 * (2026-11-19, the owner: « more tokenized stocks usable as currencies when a skin is resold ».)
 * Judged on chain reads (currencyAllowed, skinsPage via lireSkins, receipt status), never on an event:
 *   0. witnesses: a non-owner's setCurrency reverts; a listing in a not-yet-admitted stock reverts;
 *   1. the batch = the candidates read false, sent through envoyerLotAtomique (the page's helper, no v1 fallback);
 *   2. after it, every candidate reads allowed, and lireDevisesSkin offers the new stock with its decimals read;
 *   3. a skin holder lists a skin priced in that stock: status 0x1, and the showcase reads it for sale in that stock at that price.
 * ⛔ BOUNDS: a fork (base-anvil), the owner IMPERSONATED on the fork only, no key. The wallet is a shim: its wallet_sendCalls sends the
 *   calls one after another from the impersonated owner — it proves the calls and their effect, NOT a real wallet's atomic batch.
 *   Snapshot reverted at the end. Usage: node banc-skins-devises-lot-fork-20261119.mjs [fork url] */
import * as S from './blockskins.js';
import { envoyerLotAtomique } from './envoi.js';
import { selecteur } from './encodeur.js';
const URL_FORK = /^https?:/.test(process.argv[2] || '') ? process.argv[2] : 'http://127.0.0.1:9562';
let n = 0, ko = 0, id = 0;
const ok = (c, m) => { n += 1; if (c) console.log('ok  ' + m); else { ko += 1; console.log('KO  ' + m); } return c; };
const rpc = async (method, params) => {
  const r = await (await fetch(URL_FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json();
  if (r.error) throw new Error(r.error.message);
  return r.result;
};
const hex = (v) => '0x' + BigInt(v).toString(16);
const recuDe = async (h) => { for (let i = 0; i < 200; i += 1) { const r = await rpc('eth_getTransactionReceipt', [h]); if (r) return r; await new Promise((o) => setTimeout(o, 50)); } throw new Error('no receipt ' + h); };
const envoyer = async (de, tx) => recuDe(await rpc('eth_sendTransaction', [{ from: de, to: tx.to, data: tx.data, value: tx.value || '0x0', gas: hex(3000000) }]));
const impersoner = async (a) => { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, hex(10n ** 18n)]); };

const tete = parseInt(await rpc('eth_blockNumber', []), 16);
console.log('fork ' + URL_FORK + ' · block ' + tete + ' · skins contract ' + S.BLOCKSKINS + ' · ' + S.SKIN_ACTIONS_CANDIDATES.length + ' candidates');
const owner = '0x' + String(await rpc('eth_call', [{ to: S.BLOCKSKINS, data: '0x' + selecteur('owner()') }, 'latest'])).slice(-40).toLowerCase();
ok(/^0x[0-9a-f]{40}$/.test(owner) && owner !== '0x' + '0'.repeat(40), 'owner() read on the fork: ' + owner);
const snap = await rpc('evm_snapshot', []);
try {
  await impersoner(owner);
  const C = S.SKIN_ACTIONS_CANDIDATES;
  const avant = await S.lireAdmissionsSkin({ rpc, devises: C.map((c) => c.adr), attente: 50 });
  ok(avant.every((v) => v === true || v === false), 'every candidate read (no null): ' + avant.filter((v) => v === true).length + ' allowed, ' + avant.filter((v) => v === false).length + ' not yet');
  const lot = S.lotAdmettre(C, avant);
  ok(lot.stocks.length > 0, 'the batch the page would show: ' + lot.stocks.length + ' stocks (' + lot.stocks.slice(0, 5).map((c) => c.sym).join(', ') + (lot.stocks.length > 5 ? ', …' : '') + ')');
  const neuve = lot.stocks[0];
  /* a skin of the ACTIVE contract, not for sale, and its holder */
  const v0 = await S.lireSkins({ rpc });
  const skin = v0.etat === 'LU' ? v0.skins.find((s) => s.contrat === S.BLOCKSKINS && !s.enVente) : null;
  ok(!!skin, 'a skin of the active contract, not listed: ' + (skin ? '#' + skin.tokenId + ' held by ' + skin.detenteur : 'none (' + v0.etat + ')'));
  if (!skin) throw new Error('no skin to list');
  await impersoner(skin.detenteur);
  const prix = 1300000n; /* 0.013 of an 8-decimal stock */
  /* 0. witnesses */
  const intrus = '0x' + '5c1a'.padEnd(40, '9');
  await impersoner(intrus);
  ok((await envoyer(intrus, S.appelAdmettre(neuve.adr))).status === '0x0', 'WITNESS: setCurrency from a non-owner reverts');
  ok((await envoyer(skin.detenteur, S.appelMettreEnVente(skin.tokenId, neuve.adr, prix))).status === '0x0', 'WITNESS: listing in ' + neuve.sym + ' before it is admitted reverts');
  /* 1. the batch, through the page's helper, with a shim wallet = the impersonated owner */
  const recus = [];
  const shim = {
    async request({ method, params }) {
      if (method === 'eth_chainId') return '0x2105';
      if (method === 'eth_accounts') return [owner];
      if (method === 'wallet_sendCalls') {
        if (params[0].version !== '2.0.0' || params[0].atomicRequired !== true) throw new Error('not an atomic 2.0.0 batch');
        for (const c of params[0].calls) recus.push(await envoyer(owner, c));
        return { id: 'fork-lot' };
      }
      if (method === 'wallet_getCallsStatus') return { status: recus.every((r) => r.status === '0x1') ? 200 : 500, receipts: recus };
      throw new Error('shim: ' + method);
    },
  };
  const r = await envoyerLotAtomique({ eth: shim, rpc, chaineAttendue: 8453, compte: owner, calls: lot.calls, sansRepliV1: true, delai: 50 });
  const gaz = recus.reduce((a, x) => a + BigInt(x.gasUsed), 0n);
  ok(r.etat === 'CONFIRME' && recus.length === lot.stocks.length && recus.every((x) => x.status === '0x1'),
    'envoyerLotAtomique: CONFIRME, ' + recus.length + ' setCurrency calls, all status 0x1 (gas used in total ' + gaz + ', largest ' + recus.reduce((a, x) => (BigInt(x.gasUsed) > a ? BigInt(x.gasUsed) : a), 0n) + ')');
  /* 2. read back */
  const apres = await S.lireAdmissionsSkin({ rpc, devises: C.map((c) => c.adr), attente: 50 });
  ok(apres.every((v) => v === true), 'after the batch, all ' + C.length + ' candidates read allowed on chain');
  const dv = await S.lireDevisesSkin({ rpc, attente: 50 });
  ok(dv.admises[neuve.adr] && dv.admises[neuve.adr].sym === neuve.sym && Number.isInteger(dv.admises[neuve.adr].dec) && dv.nonLues.length === 0,
    'lireDevisesSkin offers ' + neuve.sym + ' (decimals read: ' + (dv.admises[neuve.adr] && dv.admises[neuve.adr].dec) + '), ' + Object.keys(dv.admises).length + ' currencies offered, 0 not read');
  /* 3. list a skin in the new stock */
  const vente = await envoyer(skin.detenteur, S.appelMettreEnVente(skin.tokenId, neuve.adr, prix));
  ok(vente.status === '0x1', 'the holder lists skin #' + skin.tokenId + ' at 0.013 ' + neuve.sym + ': status 0x1');
  const v1 = await S.lireSkins({ rpc });
  const lue = v1.skins.find((s) => s.contrat === S.BLOCKSKINS && s.tokenId === skin.tokenId);
  ok(lue && lue.enVente && !lue.enchere && lue.devise === neuve.adr && lue.prix === prix && lue.detenteur === skin.detenteur,
    'the showcase reads it: for sale, fixed price, in ' + neuve.sym + ', ' + (lue && lue.prix) + ' raw units, seller = the holder');
} finally { await rpc('evm_revert', [snap]); }
console.log(n + ' assertions, ' + ko + ' KO');
process.exitCode = ko ? 1 : 0;
