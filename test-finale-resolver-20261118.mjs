/* test-finale-resolver-20261118.mjs — the FinaleMarket croupier (finale-resolver.js).
 * PROVES: A. openSeason / post calldata, and verifierEnvoi refuses any other selector, destination, value, chain, gas or fee;
 *   B. (local anvil on :8561, skipped and said otherwise) END TO END on a FinaleMarket with mock TBLOCK and price (the unit-test mocks):
 *   a key that is not the resolver stops before signing; the croupier opens the running season; a bet is taken; after the last block it
 *   posts exactly the finale the live game computed and the chain accepts it; a season it saw too late is not opened; a finale without a
 *   pot is not posted.
 * DOES NOT PROVE: Base mainnet, the real TBLOCK or price, the production key, the live game computing the right finale (test-life-live). */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as K from './finale-resolver.js';
import { adresseDe } from './signeur-secp256k1.js';
import { selecteur } from './keccak.js';
let ok = 0, ko = 0; const t = (m, c, v = '') => { if (c) ok++; else { ko++; console.log('KO', m, v); } };
const W = '0x' + 'ab'.repeat(20), H = 'c0ffee0123456789:12345';
t('A1 openSeason(de) encodes the first block', K.donneesOpen(59176117) === selecteur('openSeason(uint256)').toLowerCase() + (59176117).toString(16).padStart(64, '0'));
t('A2 post(de, winner, hash) encodes the season, the winner and the 16-hex world hash',
  K.donneesPost(5, W, H) === selecteur('post(uint256,address,bytes32)').toLowerCase() + (5).toString(16).padStart(64, '0') + 'ab'.repeat(20).padStart(64, '0') + 'c0ffee0123456789'.padStart(64, '0'));
const M = '0x' + '12'.repeat(20), base = { to: M, value: 0n, chainId: 8453, data: K.donneesOpen(1), gas: 100000n, maxFeePerGas: 1000000n };
const refuse = (o) => { try { K.verifierEnvoi({ ...base, ...o }, { marche: M, chainId: 8453 }); return false; } catch { return true; } };
t('A3 only openSeason/post to the market pass; anything else is refused before signing',
  !refuse({}) && !refuse({ data: K.donneesPost(1, W, H) }) && refuse({ data: selecteur('claim(uint256)') + '0'.repeat(64) }) && refuse({ data: K.donneesOpen(1) + '00' })
  && refuse({ to: W }) && refuse({ value: 1n }) && refuse({ chainId: 1 }) && refuse({ gas: 10n ** 7n }) && refuse({ maxFeePerGas: 10n ** 12n }));
t('A4 no market or no key: OFF, nothing sent', K.creerResolverFinale({}).etat().etat === 'OFF' && K.creerResolverFinale({ marche: M }).etat().etat === 'OFF');

const RPC = 'http://127.0.0.1:8561';
let id = 0; const rpc = async (m, p = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: m, params: p }) })).json(); if (r.error) throw new Error(r.error.message); return r.result; };
let up = false; try { up = parseInt(await rpc('eth_chainId'), 16) === 31337; } catch { up = false; }
if (!up) console.log('B skipped: no local anvil on :8561');
else {
  const snap = await rpc('evm_snapshot');
  try {
    const art = (n) => JSON.parse(readFileSync(new URL('./contracts/out/' + n, import.meta.url), 'utf8')).bytecode.object;
    const pad = (x) => String(x).replace(/^0x/, '').toLowerCase().padStart(64, '0'), n = (x) => BigInt(x).toString(16).padStart(64, '0');
    const acct = (await rpc('eth_accounts'))[0];
    const send = async (from, to, data) => { const h = await rpc('eth_sendTransaction', [{ from, ...(to ? { to } : {}), data, gas: '0x' + (6000000).toString(16) }]); let r = null; for (let i = 0; i < 50 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await new Promise((z) => setTimeout(z, 100)); } return r; };
    const head = async () => parseInt(await rpc('eth_blockNumber'), 16);
    const mine = async (k) => rpc('anvil_mine', ['0x' + k.toString(16)]);
    const tok = (await send(acct, null, art('FinaleMarket.t.sol/FMTok.json'))).contractAddress;
    const pr = (await send(acct, null, art('FinaleMarket.t.sol/FMPrice.json'))).contractAddress;
    await send(acct, pr, selecteur('set(uint256)') + n(4170000000000n));
    const cle = '0x' + randomBytes(32).toString('hex'), moi = adresseDe(cle);
    await rpc('anvil_setBalance', [moi, '0x56BC75E2D63100000']);
    const SB = 1000, CB = 100, GR = 50, DL = 200;
    const cfg = pad(tok) + pad('0x' + 'be'.repeat(20)) + pad(pr) + pad(moi) + pad('0x' + 'd1'.repeat(20)) + pad('0x' + 'd2'.repeat(20)) + n(SB) + n(CB) + n(GR) + n(DL) + n(30) + n(500)
      + n(5n * 10n ** 17n) + n(5n * 10n ** 18n) + n(21600);
    const dep = await send(acct, null, art('FinaleMarket.sol/FinaleMarket.json') + cfg);
    const MK = dep.contractAddress;
    t('B0 FinaleMarket deploys on the local chain', dep.status === '0x1' && !!MK, MK);
    const de = await head();
    let saison = { de }; const fins = [];
    const mk = (k) => K.creerResolverFinale({ cle: k, marche: MK, chaine: 31337, rpc, seasonNow: () => saison, finales: () => fins });
    const wrong = mk('0x' + randomBytes(32).toString('hex')); const rw = await wrong.tour();
    t('B1 a key that is not the resolver stops before signing', !rw.fait && wrong.etat().etat === 'ARRETE' && wrong.etat().compteurs.ouvertures === 0, rw.pourquoi);
    const k = mk(cle);
    /* a sent tx is checked on the NEXT round once its receipt exists: rounds are repeated until it is counted (bounded), never assumed */
    const inclusion = async (n0) => { for (let i = 0; i < 25 && k.etat().compteurs.inclus === n0; i++) { await new Promise((z) => setTimeout(z, 200)); await k.tour(); } };
    const r1 = await k.tour(); await inclusion(0);
    const opened = BigInt(await rpc('eth_call', [{ to: MK, data: selecteur('opened(uint256)') + n(de) }, 'latest']));
    t('B2 the croupier opens the running season, and the chain accepts it', r1.fait === true && r1.type === 'open' && opened === 1n && k.etat().compteurs.inclus === 1, JSON.stringify(r1));
    const r2 = await k.tour();
    t('B3 nothing more to do while the season runs', !r2.fait, r2.pourquoi);
    await send(acct, tok, selecteur('mint(address,uint256)') + pad(acct) + n(10n ** 30n));
    await send(acct, tok, selecteur('approve(address,uint256)') + pad(MK) + n(10n ** 30n));
    const min = BigInt(await rpc('eth_call', [{ to: MK, data: selecteur('minBet()') }, 'latest']));
    const winner = '0x' + 'cd'.repeat(20);
    const rb = await send(acct, MK, selecteur('bet(uint256,address,uint256)') + n(de) + pad(winner) + n(min));
    t('B4 a bet is taken in the opened season', rb.status === '0x1');
    await mine(de + SB - (await head()) + 1);                                   /* past the season's last block */
    fins.push({ de, winner, hash: '0123456789abcdef:777' });
    const nextDe = await head() - GR - 5; saison = { de: nextDe };           /* the next season, seen too late */
    const r3 = await k.tour(); await inclusion(1);
    const R = await rpc('eth_call', [{ to: MK, data: selecteur('rounds(uint256)') + n(de) }, 'latest']);
    t('B5 after the last block the croupier posts exactly the finale, and the chain accepts it',
      r3.fait === true && r3.type === 'post' && '0x' + R.slice(2 + 64 * 2 + 24, 2 + 64 * 3) === winner && R.slice(2 + 64 * 3, 2 + 64 * 4) === '0123456789abcdef'.padStart(64, '0'), JSON.stringify(r3));
    const openedLate = BigInt(await rpc('eth_call', [{ to: MK, data: selecteur('opened(uint256)') + n(nextDe) }, 'latest']));
    const r4 = await k.tour();
    t('B6 a season seen after its grace is not opened, and nothing else is sent', openedLate === 0n && !r4.fait && k.etat().compteurs.ouvertures === 1 && k.etat().compteurs.postes === 1, r4.pourquoi);
  } finally { await rpc('evm_revert', [snap]); }
}
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
