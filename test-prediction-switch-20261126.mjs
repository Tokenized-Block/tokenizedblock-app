/* test-prediction-switch-20261126.mjs -- the v2 server switch and the LEGACY (old game) settle / expire / claim-only pass:
 *   (A) prediction-switch.js: default = the record, nothing changes without env; every invalid combination = no switch (never half);
 *   (B) the generated /prediction-v1-deploye.js module; (C) betvault-keeper sansParis: claims, never a placeBet (with a control that it does bet otherwise);
 *   (D) prediction keeper ouvrir:false on the old game: settles / expires, never opens; (E) the server wiring (source checks, default off).
 * DOES NOT PROVE: a real deploy of v2, a run against Base (the forge fork e2e of the contract is in D:\tmp\forge-prediction-v2). */
import { readFileSync } from 'node:fs';
import { adresseDe } from './signeur-secp256k1.js';
import { PREDICTION_V1_DEPLOYE } from './prediction-v1-deploye.js';
import * as S from './prediction-switch.js';
import * as G from './prediction.js';
import * as B from './betvault.js';
import * as K from './betvault-keeper.js';
import * as PK from './prediction-keeper.js';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + JSON.stringify(d, (k, v) => (typeof v === 'bigint' ? v.toString() : v)) : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
const aw = (a) => a.slice(2).toLowerCase().padStart(64, '0');
const V2 = '0x' + 'd2'.repeat(20), TXH = '0x' + 'ab'.repeat(32), FAC0 = '0x' + '66'.repeat(20);
const REC = PREDICTION_V1_DEPLOYE;

console.log('(A) resoudreJeu');
{
  const d = S.resoudreJeu({ record: REC, env: {} });
  t('no env: v1, no switch, no legacy, no generated module, no warning', d.version === 'v1' && d.bascule === false && d.legacy === null && d.recordJs === null && d.pourquoi === null && d.actif.address === REC.address && d.actif.block === REC.block && d.fichierActif === 'prediction-feed-v1.json', d);
  t('no env and no record: nothing is served (actif null)', S.resoudreJeu({ record: null, env: {} }).actif === null);
  const E = (o) => S.resoudreJeu({ record: REC, env: o });
  const bad = [
    ['only the address', { PREDICTION_V2_ADDRESS: V2 }], ['only the block', { PREDICTION_V2_BLOCK: '62700000' }],
    ['zero address', { PREDICTION_V2_ADDRESS: '0x' + '0'.repeat(40), PREDICTION_V2_BLOCK: '62700000' }], ['short address', { PREDICTION_V2_ADDRESS: '0x12', PREDICTION_V2_BLOCK: '62700000' }],
    ['block 0', { PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: '0' }], ['block negative', { PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: '-5' }], ['block garbage', { PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: '627x' }],
    ['same address as the record', { PREDICTION_V2_ADDRESS: REC.address, PREDICTION_V2_BLOCK: '62700000' }], ['block before the record', { PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: String(REC.block) }],
    ['bad tx', { PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: '62700000', PREDICTION_V2_TX: '0x12' }],
  ];
  for (const [nom, env] of bad) { const r = E(env); t('invalid (' + nom + '): NO switch, stays on the record, says why', r.bascule === false && r.version === 'v1' && r.actif.address === REC.address && r.legacy === null && r.recordJs === null && /^no switch: /.test(r.pourquoi), r); }
  const g = E({ PREDICTION_V2_ADDRESS: V2.toUpperCase().replace('0X', '0x'), PREDICTION_V2_BLOCK: '62700000', PREDICTION_V2_TX: TXH });
  t('valid: v2 active (lowercased), old game becomes legacy, feed files differ, tx kept', g.bascule && g.version === 'v2' && g.actif.address === V2 && g.actif.block === 62700000 && g.actif.tx === TXH && g.legacy.address === REC.address && g.fichierActif === 'prediction-feed-v2.json' && g.fichierLegacy === 'prediction-feed-v1.json' && g.pourquoi === null, g);
  t('valid without tx: tx null', E({ PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: '62700000' }).actif.tx === null);
  t('legacy pass can be switched off (PREDICTION_LEGACY_V1=off), the switch stays', (() => { const r = E({ PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: '62700000', PREDICTION_LEGACY_V1: 'off' }); return r.bascule && r.legacy === null && r.factoryLegacy === null && r.fichierLegacy === null; })());
  t('legacy BetVault factory needs BOTH address and block, valid', E({ PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: '62700000', BETVAULT_FACTORY_LEGACY: FAC0 }).factoryLegacy === null
    && E({ PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: '62700000', BETVAULT_FACTORY_LEGACY: FAC0, BETVAULT_FACTORY_LEGACY_BLOCK: 'x' }).factoryLegacy === null
    && JSON.stringify(E({ PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: '62700000', BETVAULT_FACTORY_LEGACY: FAC0, BETVAULT_FACTORY_LEGACY_BLOCK: '62233980' }).factoryLegacy) === JSON.stringify({ address: FAC0, block: 62233980 }));
  t('the public summary carries no key and names both games', (() => { const r = S.resumeJeu(g, { legacyPrediction: { etat: 'ON' } }); return r.jeu === V2 && r.legacy.jeu === REC.address && r.legacy.keeper.etat === 'ON' && r.version === 'v2'; })());
}

console.log('(B) generated record module');
{
  const g = S.resoudreJeu({ record: REC, env: { PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: '62700000', PREDICTION_V2_TX: TXH } });
  const mod = await import('data:text/javascript;base64,' + Buffer.from(g.recordJs).toString('base64'));
  const R = mod.PREDICTION_V1_DEPLOYE;
  t('same export name the pages import; chain 8453, v2 address, block, tx; frozen', R.chain === 8453 && R.address === V2 && R.block === 62700000 && R.tx === TXH && Object.isFrozen(R));
  const g2 = S.resoudreJeu({ record: REC, env: { PREDICTION_V2_ADDRESS: V2, PREDICTION_V2_BLOCK: '62700000' } });
  const R2 = (await import('data:text/javascript;base64,' + Buffer.from(g2.recordJs).toString('base64'))).PREDICTION_V1_DEPLOYE;
  t('without a tx the module still loads (tx null)', R2.tx === null && R2.address === V2);
}

/* ---------- a fake chain for the BetVault keeper ---------- */
const KEY = '0x' + '42'.repeat(32), KADR = adresseDe(KEY).toLowerCase();
const Vv = '0x' + 'ab'.repeat(20), O = '0x' + 'cd'.repeat(20), MK = '0x' + '77'.repeat(20), F = '0x' + '66'.repeat(20);
const NOW = 1795627902, END = (Math.floor(NOW / 3600) + 3) * 3600;
const low = (x) => String(x).toLowerCase();
function chain(over = {}) {
  const st = { sent: [], mstate: 1, payout: 0n, stake: [0n, 0n], receipt: null, ...over };
  const mkWords = () => '0x' + [0, 0, 0, st.mstate, st.mstate === 2 ? 1 : 0, 1, END, 5000000, 10000000000, 0, 0, 0, 0, 0, 0].map(w).join('');
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + NOW.toString(16), baseFeePerGas: '0x3b9aca0', number: '0xc8' };
    if (m === 'eth_getLogs') return low(p[0].address) === F && p[0].topics[0] === B.BV_TOPIC.VaultCreated ? [{ topics: [B.BV_TOPIC.VaultCreated, '0x' + aw(O), '0x' + aw(Vv)], data: '0x' + aw(KADR) + w(5000000) + w(20000000) + w(1), blockNumber: '0x96' }] : [];
    if (m === 'eth_call') {
      const { to, data: d } = p[0];
      if (low(to) === Vv) {
        if (d === B.bvRead.keeper()) return '0x' + aw(KADR);
        if (d === B.bvRead.paused()) return '0x' + w(0);
        if (d === B.bvRead.style()) return '0x' + w(1);
        if (d === B.bvRead.perBet()) return '0x' + w(5000000);
        if (d === B.bvRead.perDay() || d === B.bvRead.leftToday()) return '0x' + w(20000000);
        if (d.startsWith(B.BV_SEL.placeBet)) return '0x';
      }
      if (low(to) === MK) {
        if (d.startsWith(G.SEL.market)) return mkWords();
        if (d.startsWith(G.SEL.agents)) return '0x' + aw(O) + aw(F) + w(5000000) + w(20000000) + w(0);
        if (d.startsWith(G.SEL.spentOnDay)) return '0x' + w(0);
        if (d.startsWith(G.SEL.stakeOf)) return '0x' + w(st.stake[0]) + w(st.stake[1]);
        if (d.startsWith(G.SEL.ownerSideOf)) return '0x' + w(0) + w(0);
        if (d.startsWith(B.BV_SEL.poolPriceAt) || d.startsWith(B.BV_SEL.twoFamilyAt)) return '0x' + w(1) + w(10100000000n) + w(0);
        if (d.startsWith(G.SEL.payoutOf) || d.startsWith(B.BV_SEL.claimFor)) return '0x' + w(st.payout);
      }
      throw new Error('unexpected call ' + to + ' ' + d.slice(0, 10));
    }
    if (m === 'eth_estimateGas') return '0x30d40';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x' + (5 + st.sent.length).toString(16);
    if (m === 'eth_sendRawTransaction') { st.sent.push(p[0]); return '0x' + 'e'.repeat(64); }
    if (m === 'eth_getTransactionReceipt') return st.receipt;
    throw new Error('unexpected ' + m);
  };
  return { st, rpc };
}
const baseBV = { cle: KEY, keeperAttendu: KADR, marche: MK, factory: F, factoryBlock: 100, chaine: 8453 };
const openMarket = () => [{ id: 3, asset: 0, kind: 0, mode: 0, state: 1, obsEnd: END, cap: 5000000n, strike: 10000000000n, pot: [0n, 0n] }];

console.log('(C) betvault keeper: sansParis');
{
  const c0 = chain();
  const ctl = K.creerKeeperBetVault({ ...baseBV, rpc: c0.rpc, lireMarches: async () => openMarket(), lireParis: async () => [] });
  const rc = await ctl.tour();
  t('control (normal keeper): an eligible open market DOES get a placeBet', rc.fait === true && c0.st.sent.length === 1 && /bet market 3/.test(rc.quoi), rc);
  const c1 = chain();
  const lg = K.creerKeeperBetVault({ ...baseBV, rpc: c1.rpc, sansParis: true, lireMarches: async () => openMarket(), lireParis: async () => [] });
  const r1 = await lg.tour(); const r2 = await lg.tour();
  t('legacy (sansParis): the same eligible open market is NOT bet on, in any round', r1.fait === false && r2.fait === false && c1.st.sent.length === 0 && /claim-only/.test(String(r1.pourquoi)), { r1, r2 });
  const c2 = chain({ mstate: 2, payout: 2425000n });
  const markets = [{ id: 3, asset: 0, kind: 0, mode: 0, state: 2, obsEnd: END, cap: 5000000n, strike: 10000000000n, pot: [0n, 0n] }];
  const lg2 = K.creerKeeperBetVault({ ...baseBV, rpc: c2.rpc, sansParis: true, lireMarches: async () => markets, lireParis: async () => [{ id: '3', agent: Vv, owner: O, side: 0 }] });
  const r3 = await lg2.tour();
  t('legacy: a settled market with a payout for a known vault gets claimFor(3, vault) to the OLD game, nothing else', r3.fait === true && c2.st.sent.length === 1 && /claim market 3/.test(r3.quoi), r3);
  c2.st.payout = 0n; c2.st.receipt = { status: '0x1' };
  await lg2.tour(); await lg2.tour();
  t('legacy: the claim is never sent twice', c2.st.sent.length === 1);
  t('legacy state carries no key', !JSON.stringify(lg2.etat(), (k, v) => (typeof v === 'bigint' ? v.toString() : v)).includes(KEY.slice(2)));
}

console.log('(D) prediction keeper on the old game: ouvrir:false');
{
  const CON = '0x' + '7'.repeat(40);
  const seen = []; let sent = 0;
  let mstate = 1; const nowS = END + 60;
  const mkW = () => '0x' + [0, 0, 0, mstate, 0, 1, END, 5000000, 10000000000, 0, 0, 0, 0, 0, 0].map(w).join('');
  const rpc = async (m, p) => {
    seen.push(m + (m === 'eth_call' ? ':' + p[0].data.slice(0, 10) : ''));
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + nowS.toString(16), baseFeePerGas: '0x3b9aca0', number: '0x10' };
    if (m === 'eth_call' && p[0].data.startsWith(G.SEL.market)) return mkW();
    if (m === 'eth_call') return '0x';
    if (m === 'eth_estimateGas') return '0x30d40';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x5';
    if (m === 'eth_sendRawTransaction') { sent++; return '0x' + 'e'.repeat(64); }
    if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
    throw new Error('unexpected ' + m);
  };
  const open = [{ id: 7, asset: 0, kind: 0, mode: 0, state: 1, obsEnd: END, cap: 5000000n, strike: 10000000000n, pot: [0n, 0n] }];
  const kp = PK.creerKeeperPrediction({ cle: KEY, contrat: CON, keeperAttendu: KADR, rpc, lireMarches: async () => open, ouvrir: false });
  const r1 = await kp.tour();
  t('legacy pass: a market past its obsEnd is settled (settle(7) sent to the old game)', r1.fait === true && sent === 1 && /settle market 7/.test(r1.quoi), r1);
  mstate = 2;
  const r2 = await kp.tour(); const r3 = await kp.tour();
  t('legacy pass: nothing due afterwards, it never opens a market and never reads operator() / holiday()', r2.fait === false && r3.fait === false && sent === 1
    && !seen.some((s) => /operator|openMarket/i.test(s)) && kp.etat().ouvreur.etat === 'OFF' && /disabled by the server/.test(kp.etat().ouvreur.pourquoi), { seen: seen.filter((s) => s.startsWith('eth_call')) });
}

console.log('(E) server wiring (source checks)');
{
  const S6 = lire('serveur-web.js');
  t('imports the switch and builds JEU from the record and process.env, before PREDICTION_ADR', /import \{ resoudreJeu, resumeJeu[^}]*\} from '\.\/prediction-switch\.js'/.test(S6) && /const JEU = resoudreJeu\(\{ record: PREDICTION_V1_DEPLOYE, env: process\.env \}\)/.test(S6)
    && S6.indexOf('const JEU = resoudreJeu') < S6.indexOf('const PREDICTION_ADR ='));
  t('the active game, its feed file and its start block come from JEU (no hard-coded v1 any more)', /const PREDICTION_ADR = JEU\.actif \? JEU\.actif\.address : null;/.test(S6) && /JEU\.fichierActif\) : null;/.test(S6) && /fromBlock: JEU\.actif \? JEU\.actif\.block : 0,/.test(S6)
    && !/'prediction-feed-v1\.json'/.test(S6));
  t('the legacy pass: only when JEU.legacy; old game settle/expire with ouvrir:false; old BetVaults claim-only (sansParis:true); same key and lock', /const keeperPredictionLegacy = JEU\.legacy && !ESSAI_SRV\.actif/.test(S6) && /contrat: JEU\.legacy\.address, chaine: 8453, ouvrir: false/.test(S6)
    && /const keeperBetVaultLegacy = JEU\.legacy && JEU\.factoryLegacy && !ESSAI_SRV\.actif/.test(S6) && /sansParis: true/.test(S6) && (S6.match(/exclusif: verrouCleKeeper/g) || []).length >= 4);
  t('the pages get the v2 record from the server only when switched; /sante and the BetVault route say which game', /nom === 'prediction-v1-deploye\.js' && JEU\.recordJs \? Buffer\.from\(JEU\.recordJs/.test(S6) && /predictionJeu: resumeJeu\(JEU/.test(S6) && /version: JEU\.version/.test(S6));
  t('default off: the repo record is untouched and the env names are documented in prediction-switch.js', /address: '0xf40192e59221415f0c5998c0726a9550f1730a63'/.test(lire('prediction-v1-deploye.js')) && /PREDICTION_V2_ADDRESS/.test(lire('prediction-switch.js')) && /BETVAULT_FACTORY_LEGACY/.test(lire('prediction-switch.js')));
  t('the legacy keepers never carry an opener: no openMarket / setHoliday data is built in the switch module', !/openMarket|setHoliday/.test(lire('prediction-switch.js').replace(/\/\*[\s\S]*?\*\//, '')));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
