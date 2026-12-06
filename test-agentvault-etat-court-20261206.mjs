/* test-agentvault-etat-court-20261206.mjs -- live 06/12: the agent vault keepers logged "round failed: short answer" 3 times in 8 min: ONE
 *   vault whose state() came back short failed the whole round, and the vaults after it in the rotation waited. Now that vault is skipped
 *   for a minute (counted, named in etat().dernierNonLu) and the round serves the next one; a failure elsewhere names the vault it was on.
 *   Scripted rounds of keeper-agentvault.js on a fake chain, two vaults; a TEST key made here, holding nothing.
 *   DOES NOT PROVE: why the node answered short (not reproduced; the new etat() field is there to tell). */
import * as V from './agent-vault.js';
import * as K from './keeper-agentvault.js';
import * as D from './agent-vault-deploiement.js';
import { adresseDe } from './signeur-secp256k1.js';
import { parseTx } from './fly-tx.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const w = (n) => BigInt.asUintN(256, BigInt(n)).toString(16).padStart(64, '0');
const wa = (a) => a.slice(2).toLowerCase().padStart(64, '0');
const adr = (i) => '0x' + i.toString(16).padStart(40, '0');
const NOW = 1795000000000, STOCK = D.AGENT_VAULT_STOCKS[0], F = adr(0xf1), POOL = adr(0x9001);
const CLE = '0x' + '4b'.repeat(32), MOI = adresseDe(CLE).toLowerCase();
const O1 = adresseDe('0x' + 'a1'.repeat(32)).toLowerCase(), O2 = adresseDe('0x' + 'a2'.repeat(32)).toLowerCase();
const VA = V.create2Address(F, V.saltOf(O1, STOCK), '0x' + '11'.repeat(32)), VB = V.create2Address(F, V.saltOf(O2, STOCK), '0x' + '11'.repeat(32));
const etatMot = () => {
  const s = { status: 1, perTrade: 5e6, vol: 200e6, perDay: 24, stop: 1100, slip: 100, cd: 3600, rev: 3600, keeper: MOI, base: 100e6, usdc: 100e6, stock: 0, priced: 1, value: 100e6, twap: -12481,
    last: 0, lastDir: 0, today: 0, v24: 0, next: Math.floor(NOW / 1000) - 10, count: 0, nextRev: Math.floor(NOW / 1000) - 10, longPriced: 1, long: -12481, anchored: 1, anchor: -12481 };
  return '0x' + [s.status, s.perTrade, s.vol, s.perDay, s.stop, s.slip, s.cd, s.rev].map(w).join('') + wa(s.keeper) + [s.base, s.usdc, s.stock, s.priced, s.value, s.twap, s.last, s.lastDir, s.today, s.v24, s.next, s.count, s.nextRev, s.longPriced, s.long, s.anchored, s.anchor].map(w).join('');
};
const cree = (o, v, li) => ({ address: F, topics: [V.TOPIC.VaultCreated, '0x' + wa(o), '0x' + wa(STOCK)], data: '0x' + wa(v) + wa(POOL), blockNumber: '0x10', logIndex: '0x' + li.toString(16), transactionHash: '0x' + String(li + 1).padStart(64, '0') });
async function run(etatA) {
  const sent = [], lusEtat = [];
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_blockNumber') return '0x64';
    if (m === 'eth_getBalance') return '0x' + (10n ** 16n).toString(16);
    if (m === 'eth_getLogs') return p[0].address === F ? [cree(O1, VA, 0), cree(O2, VB, 1)] : [];
    if (m === 'eth_call') {
      const { to, data, from } = p[0];
      if (to === F && data === V.SEL.KEEPER) return '0x' + wa(MOI);
      if (data === V.SEL.state && (to === VA || to === VB)) { lusEtat.push(to); return to === VA ? etatA() : etatMot(); }
      if (from === MOI) return '0x' + w(1);
      throw new Error('unexpected eth_call');
    }
    if (m === 'eth_estimateGas') return '0x30000';
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + Math.floor(NOW / 1000).toString(16), baseFeePerGas: '0x1000000' };
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x7';
    if (m === 'eth_sendRawTransaction') { sent.push(p[0]); return '0x'; }
    if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
    throw new Error('unexpected ' + m);
  };
  const marche = async () => ({ lignes: [{ adr: STOCK, sym: 'AAPLc', prix: 100, liq: 133443, ch1: 2.5, ch24: 1.2, vol24: 50000, agent: false }], achetables: new Set([STOCK]) });
  const k = K.creerKeeperAgentVault({ cle: CLE, factory: F, index: K.creerIndexAgentVault({ factory: F, factoryBlock: 16, pas: 999 }), rpc, marche, maintenant: () => NOW, journal: () => {} });
  const r = await k.tour();
  return { r, sent: sent.map((x) => parseTx(x)), lusEtat, etat: k.etat() };
}
{
  const ok2 = await run(etatMot);
  t('W WITNESS: both vaults healthy -> the round reads them and trades on the first one', ok2.sent.length === 1 && ok2.lusEtat[0] === VA, JSON.stringify({ r: ok2.r, lus: ok2.lusEtat }));
}
{
  const x = await run(() => '0x');
  t('S1 the first vault answers "0x": the round does NOT fail', !(x.etat.erreurs || []).some((e) => /round failed/.test(e.t)) && x.r.pourquoi !== 'round failed', JSON.stringify(x.r));
  t('S2 the round goes on to the next vault and trades there', x.sent.length === 1 && x.sent[0].to.toLowerCase() === VB.toLowerCase() && x.lusEtat.includes(VB), JSON.stringify({ lus: x.lusEtat, to: x.sent.map((s) => s.to) }));
  t('S3 the short vault is counted and named (etat().dernierNonLu)', x.etat.compteurs.etatsNonLus === 1 && x.etat.dernierNonLu && x.etat.dernierNonLu.vault === VA && /short answer/.test(x.etat.dernierNonLu.why), JSON.stringify(x.etat.dernierNonLu));
}
{
  const x = await run(() => '0x' + '00'.repeat(40));
  t('S4 a half-length answer: the same (skipped, the next vault served)', x.sent.length === 1 && x.sent[0].to.toLowerCase() === VB.toLowerCase() && x.etat.compteurs.etatsNonLus === 1);
}
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
