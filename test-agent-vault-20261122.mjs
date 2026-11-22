/* test-agent-vault-20261122.mjs — the 24/7 agent's off-chain half (agent-vault.js, keeper-agentvault.js, agent-vault-page.js, the wiring in
 *   serveur-web.js / agent-page.js / agent.html, agent-vault-deploiement.js).
 * CHECKS: (1) AGENT_VAULT_FACTORY null = inert: no index, no keeper, no route, the page never loads its vault half (run on the page's own
 *   source with a fake import); (2) P4 refuses a wrong factory / predict / immutable, CREATE2 equals an independent `cast` vector;
 *   (3) the session is rebuilt from synthetic events; (4) the keeper only ever SENDS trade / checkStop (selectors read back from the signed
 *   raw transactions), its guard refuses anything else; (5) backoff: per vault, global, final reverts, the same hour never retried, low gas;
 *   (6) no secret in any log, state or error; (7) the copy (the SPEC 11.1 sentence verbatim, P3, P5, R5-2) and the 8 admitted stocks;
 *   (8) every signature against the forge ABI (D:\tmp\forge-agentvault\out) when that folder exists; (9) P1, P2, and the trade replay.
 * DOES NOT PROVE: anything on chain (no factory is deployed), a browser rendering, a wallet's behaviour, the keeper against a live node. */
import { readFileSync, existsSync } from 'node:fs';
import * as V from './agent-vault.js';
import * as K from './keeper-agentvault.js';
import * as D from './agent-vault-deploiement.js';
import { POOLS_ACTIONS_AERODROME } from './pools-actions-aerodrome.js';
import { FACTORY_AERODROME_CL } from './calldata-aerodrome.js';
import { adresseDe } from './signeur-secp256k1.js';
import { parseTx } from './fly-tx.js';
import { SEUIL_ECART_REFERENCE_BPS } from './reference-action.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const FORGE = 'D:/tmp/forge-agentvault/';
const w = (n) => BigInt.asUintN(256, BigInt(n)).toString(16).padStart(64, '0');
const wa = (a) => a.slice(2).toLowerCase().padStart(64, '0');
const adr = (i) => '0x' + i.toString(16).padStart(40, '0');

/* ═════ (1) inert while AGENT_VAULT_FACTORY is null ═════ */
t('(1) the record says not deployed: AGENT_VAULT_FACTORY, its block and its keeper are null', D.AGENT_VAULT_FACTORY === null && D.AGENT_VAULT_FACTORY_BLOCK === null && D.AGENT_VAULT_KEEPER === null);
{
  let appels = 0; const rpc = async () => { appels++; return '0x'; };
  const k = K.creerKeeperAgentVault({ cle: '0x' + '11'.repeat(32), factory: D.AGENT_VAULT_FACTORY, index: K.creerIndexAgentVault({ factory: null }), rpc, marche: async () => ({}) });
  const r = await k.tour();
  t('(1) keeper with factory null: OFF, demarrer() false, a round makes ZERO RPC calls', k.etat().etat === 'OFF' && k.demarrer() === false && r.fait === false && appels === 0, JSON.stringify(k.etat()));
  const ix = K.creerIndexAgentVault({ factory: null, factoryBlock: null });
  t('(1) index with factory null: not active, advancing reads nothing', ix.actif === false && (await ix.avancer(100, rpc)) === false && appels === 0);
  const k2 = K.creerKeeperAgentVault({ cle: null, factory: adr(0xf1), index: K.creerIndexAgentVault({ factory: adr(0xf1), factoryBlock: 5 }), rpc, marche: async () => ({}) });
  t('(1) keeper without AGENT_KEEPER_KEY: OFF and says why (no key value)', k2.etat().etat === 'OFF' && /no keeper key \(AGENT_KEEPER_KEY, else BUYBACK_KEEPER_KEY\) is set/.test(k2.etat().pourquoi));
}
const srv = lire('serveur-web.js');
t('(1) server: the index exists only with the factory; the keeper only with the index AND a key (AGENT_KEEPER_KEY, else BUYBACK_KEEPER_KEY: owner decision 2026-11-22), under the shared lock',
  /const indexAgentVault = AGENT_VAULT_FACTORY && !ESSAI_SRV\.actif\n\s*\? creerIndexAgentVault\(/.test(srv)
  && /const keeperAgentVault = indexAgentVault && \(process\.env\.AGENT_KEEPER_KEY \|\| process\.env\.BUYBACK_KEEPER_KEY\)\n\s*\? creerKeeperAgentVault\(\{ cle: process\.env\.AGENT_KEEPER_KEY \|\| process\.env\.BUYBACK_KEEPER_KEY, [^\n]*\n[^\n]*exclusif: verrouCleKeeper \}\) : null;/.test(srv));
t('(1) server: the /api/agent-vault/ routes exist only with the factory (otherwise the request falls through as before)', /if \(AGENT_VAULT_FACTORY && chemin\.startsWith\('\/api\/agent-vault\/'\)\) \{/.test(srv));
t('(1) server: /sante shows the keeper only when it exists', /\.\.\.\(keeperAgentVault \? \{ agentVaultKeeper: keeperAgentVault\.etat\(\) \} : \{\}\)/.test(srv));
t('(1) server: the page\'s new files are served (a 404 would only keep the vault mode off)', ["'agent-vault.js', 'agent-vault-deploiement.js', 'agent-vault-page.js'"].every((x) => srv.includes(x)));
t('(1) the key is read from process.env BY NAME only, and only in the keeper\'s creation', (srv.match(/process\.env\.AGENT_KEEPER_KEY/g) || []).length === 2 && !/console\.log\([^)]*AGENT_KEEPER_KEY\b(?!')/.test(srv.replace(/'[^']*'/g, "''")));
const html = lire('agent.html'), js = lire('agent-page.js'), pg = lire('agent-vault-page.js');
t('(1) agent.html: the vault card is hidden by default', /<div class="carte" id="vault" hidden>/.test(html));
{
  /* BEHAVIOUR: the page's own vault block, run with a fake import() */
  const a = js.indexOf('  if (MODE_ACTION) void (async () => {'), b = js.indexOf('  })();\n})();', a);
  const src = js.slice(a, b + '  })();'.length).replace(/await import\(/g, 'await imp(').replace(/^  if \(MODE_ACTION\) void /, 'return ');
  const lancer = async (deploiement, stock) => {
    const charges = []; let monte = 0;
    const imp = async (m) => { charges.push(m); if (m === './agent-vault-deploiement.js') return deploiement; if (m === './pools-actions-aerodrome.js') return { POOLS_ACTIONS_AERODROME }; if (m === './agent-vault-page.js') return { monterVault: () => { monte++; return { lire: () => {} }; } }; throw new Error('unexpected import ' + m); };
    const $ = () => ({ addEventListener: () => {} });
    const f = new Function('imp', 'MODE_ACTION', 'BLOC', 'ADDR_RE', '$', 'nom', 'eth', 'connecter', 'st', 'note', src);
    await f(imp, true, stock, /^0x[0-9a-f]{40}$/, $, 'AAPLc', () => null, () => {}, { account: null }, () => {});
    return { charges, monte };
  };
  const aapl = D.AGENT_VAULT_STOCKS[0];
  const r0 = await lancer(D, aapl);
  t('(1) page, factory null: only the record is read; agent-vault-page.js is NEVER loaded', r0.charges.length === 1 && r0.charges[0] === './agent-vault-deploiement.js' && r0.monte === 0, JSON.stringify(r0));
  const r1 = await lancer({ ...D, AGENT_VAULT_FACTORY: adr(0xf1) }, aapl);
  t('(1) page, factory set + admitted stock: the vault card is mounted', r1.monte === 1 && r1.charges.includes('./agent-vault-page.js'));
  const nvda = [...POOLS_ACTIONS_AERODROME.entries()].find(([, v]) => v.symbole === 'NVDAc')[0];
  const r2 = await lancer({ ...D, AGENT_VAULT_FACTORY: adr(0xf1) }, nvda);
  t('(1) page, factory set + a stock NOT admitted (NVDAc): browser mode only, no vault card', r2.monte === 0 && !r2.charges.includes('./agent-vault-page.js'));
}

/* ═════ (7a) the 8 admitted stocks, their pools, the copied constants ═════ */
{
  const ad = existsSync(FORGE + 'deploy/admitted.json') ? JSON.parse(readFileSync(FORGE + 'deploy/admitted.json', 'utf8')) : null;
  t('(7) 8 admitted stocks; each has a pool in pools-actions-aerodrome.js', D.AGENT_VAULT_STOCKS.length === 8 && D.AGENT_VAULT_STOCKS.every((s) => POOLS_ACTIONS_AERODROME.has(s)));
  if (ad) {
    t('(7) the admitted stocks EQUAL deploy/admitted.json, and the pool table gives its pools and tick spacings', JSON.stringify(D.AGENT_VAULT_STOCKS) === JSON.stringify(ad.stocks)
      && D.AGENT_VAULT_STOCKS.every((s, i) => POOLS_ACTIONS_AERODROME.get(s).pool === ad.pools[i] && POOLS_ACTIONS_AERODROME.get(s).tickSpacing === ad.tickSpacings[i]));
    t('(7) USDC and the CL factory EQUAL admitted.json and their repo sources', V.USDC_VAULT === ad.usdc && V.CL_FACTORY_AERODROME === ad.clFactory && V.CL_FACTORY_AERODROME === FACTORY_AERODROME_CL
      && lire('fly-guard.js').split('\n')[11].includes("'" + V.USDC_VAULT + "'"));
  } else t('(7) deploy/admitted.json not found: admitted set NOT cross-checked', false);
  t('(9) P1 threshold = reference-action.js SEUIL_ECART_REFERENCE_BPS', V.P1_THRESHOLD_BPS === SEUIL_ECART_REFERENCE_BPS);
}

/* ═════ (8) every signature against the forge ABI ═════ */
if (existsSync(FORGE + 'out/AgentVault.sol/AgentVault.json')) {
  const va = JSON.parse(readFileSync(FORGE + 'out/AgentVault.sol/AgentVault.json', 'utf8')), fa = JSON.parse(readFileSync(FORGE + 'out/AgentVaultFactory.sol/AgentVaultFactory.json', 'utf8'));
  const typ = (i) => (i.type.startsWith('tuple') ? '(' + i.components.map(typ).join(',') + ')' + i.type.slice(5) : i.type);
  const sigs = (abi, kind) => new Set(abi.abi.filter((x) => x.type === kind).map((x) => x.name + '(' + x.inputs.map(typ).join(',') + ')'));
  const fns = new Set([...sigs(va, 'function'), ...sigs(fa, 'function')]);
  const erc20 = ['approve', 'allowance', 'balanceOf'];
  const manquants = Object.entries(V.SIG).filter(([k, s]) => !erc20.includes(k) && !fns.has(s.replace(/\(uint8,bool/g, '(uint8,bool')));
  t('(8) every function signature used exists in the vault / factory ABI', manquants.length === 0, JSON.stringify(manquants));
  const ids = { ...va.methodIdentifiers, ...fa.methodIdentifiers };
  const faux = Object.entries(V.SIG).filter(([k, s]) => !erc20.includes(k) && '0x' + ids[s] !== V.SEL[k]);
  t('(8) every selector EQUALS forge\'s methodIdentifiers (an independent keccak)', faux.length === 0, JSON.stringify(faux));
  const evs = new Set([...sigs(va, 'event'), ...sigs(fa, 'event')].map((s) => s.replace(/AgentVault\.StopReason|enum [^,)]+/g, 'uint8')));
  const evAbi = [...va.abi, ...fa.abi].filter((x) => x.type === 'event').map((x) => x.name + '(' + x.inputs.map((i) => (i.internalType && i.internalType.startsWith('enum') ? 'uint8' : typ(i))).join(',') + ')');
  const evManq = Object.values(V.EVENT_SIG).filter((s) => !evAbi.includes(s));
  t('(8) every event signature exists in the ABI (enum = uint8)', evManq.length === 0 && evs.size > 0, JSON.stringify(evManq));
  t('(8) topics EQUAL cast sig-event vectors (Traded, VaultCreated, Stopped)', V.TOPIC.Traded === '0xe07231e729852090bafd3200e653f965906463b5297aa5a696debf02efa68c23'
    && V.TOPIC.VaultCreated === '0x65f3b3eb308975062edaa844d30896caad06d8482fdb020b3e1557f17f5a76c7' && V.TOPIC.Stopped === '0xe0beccce8480e8ef6f7c4c0ffb19feda019519ed991a7721887e135e80fdf5a2');
  const errs = new Set(sigs(va, 'error'));
  const errManq = [...V.ERREURS_FINALES, ...V.ERREURS_ATTENTE, ...V.ERREURS_MARCHE].filter((e) => !errs.has(e));
  t('(8) every vault error classified by the keeper exists in the ABI', errManq.length === 0, JSON.stringify(errManq));
  const stOut = va.abi.find((x) => x.name === 'state').outputs[0].components;
  const plat = stOut.flatMap((c) => (c.components ? c.components.map((d) => d.name) : [c.name]));
  t('(8) state() is ' + plat.length + ' static words, in the order decodeState reads', plat.length === V.STATE_WORDS && plat.join(',') === 'status,perTradeUsdc,volume24hUsdc,tradesPerDay,stopLossBps,slippageBps,cooldown,reverseDelay,keeper,base,usdcBalance,stockBalance,priced,valueAtTwap,twapTick,lastTradeAt,lastDir,tradesToday,volume24h,nextTradeAt,tradeCount,nextReverseAt,longPriced,longTwapTick,anchored,anchorTick', plat.join(','));
} else t('(8) forge ABI not found: signatures NOT checked against the ABI', false);

/* ═════ (2) CREATE2 + P4 ═════ */
const STOCK = D.AGENT_VAULT_STOCKS[0], POOL = POOLS_ACTIONS_AERODROME.get(STOCK).pool, F = adr(0xf1), USER = adr(0xaa), ICH = '0x' + '11'.repeat(32);
t('(2) salt and CREATE2 EQUAL `cast` (keccak(abi.encode(owner, stock)); compute-address --salt --init-code-hash)',
  V.saltOf(USER, STOCK) === '0x871ae4919a0bc111192c20eb9faf2a2b79bdbcf5a11813ca4abcf2ec0faf4be5' && V.create2Address(F, V.saltOf(USER, STOCK), ICH) === '0xdba721c23263d0c7c01edcf811d925dbd4589dbc');
const VAULT = V.create2Address(F, V.saltOf(USER, STOCK), ICH);
const brut = (x = {}) => ({ predict: '0x' + wa(VAULT), initCodeHash: ICH, code: 'present', FACTORY: '0x' + wa(F), OWNER: '0x' + wa(USER), STOCK: '0x' + wa(STOCK), USDC: '0x' + wa(V.USDC_VAULT), CL_FACTORY: '0x' + wa(V.CL_FACTORY_AERODROME), POOL: '0x' + wa(POOL), ...x });
const want = { factory: F, user: USER, stock: STOCK, usdc: V.USDC_VAULT, clFactory: V.CL_FACTORY_AERODROME, pool: POOL };
t('(2) P4 accepts the canonical vault', V.checkP4(brut(), want).ok === true && V.checkP4(brut(), want).vault === VAULT);
t('(2) P4 refuses a vault whose FACTORY() is another factory', V.checkP4(brut({ FACTORY: '0x' + wa(adr(0xf2)) }), want).ok === false);
t('(2) P4 refuses a predict() that is not the CREATE2 address of (user, stock) under the canonical factory', V.checkP4(brut({ predict: '0x' + wa(adr(0xbad)) }), want).ok === false
  && V.checkP4(brut(), { ...want, factory: adr(0xf2) }).ok === false);
t('(2) P4 refuses another OWNER, STOCK, USDC, CL factory, or pool', ['OWNER', 'STOCK', 'USDC', 'CL_FACTORY', 'POOL'].every((k) => V.checkP4(brut({ [k]: '0x' + wa(adr(0x77)) }), want).ok === false));
t('(2) P4: no code at the address = "none" (create offered), never accepted', V.checkP4(brut({ code: '0x' }), want).none === true && V.checkP4(brut({ code: '0x' }), want).ok === false);
t('(2) P4 with no canonical factory refuses', V.checkP4(brut(), { ...want, factory: null }).ok === false);

/* ═════ (3) session rebuilt from synthetic events ═════ */
const lg = (name, data, extra = [], bn = 1, li = 0, address = VAULT) => ({ address, topics: [V.TOPIC[name], ...extra], data: '0x' + data, blockNumber: '0x' + bn.toString(16), logIndex: '0x' + li.toString(16), transactionHash: '0x' + (bn * 100 + li).toString(16).padStart(64, '0') });
const tradeData = (buy, ain, aout, hash = '0x' + '00'.repeat(32)) => w(buy ? 1 : 0) + w(ain) + w(aout) + w(-12481) + w(-12470) + w(-12480) + w(-12481) + w(500) + w(99e6) + hash.slice(2);
const evs = [
  lg('Withdrawn', w(5e6) + w(1) + w(45e6), ['0x' + wa(V.USDC_VAULT)], 9, 0),
  lg('Deposited', w(100e6) + w(100e6), [], 1, 0),
  lg('Started', w(100e6) + w(-12481), [], 2, 0),
  lg('Traded', tradeData(true, 10e6, 2.5e7), [], 3, 1),
  lg('Traded', tradeData(true, 10e6, 2.5e7), [], 3, 1), /* the same log read twice */
  lg('Traded', tradeData(false, 1.25e7, 6e6), [], 5, 0),
  lg('Deposited', w(1) + w(1), [], 4, 0, adr(0xdead)), /* another contract's log */
  lg('Stopped', w(1) + w(1) + w(80e6) + w(100e6), [], 10, 0),
];
const ses = V.rebuildSession(evs, { vault: VAULT, stock: STOCK, usdc: V.USDC_VAULT });
t('(3) sorted by block / log index, duplicates dropped, foreign logs rejected', ses.events.map((e) => e.name).join(',') === 'Deposited,Started,Traded,Traded,Withdrawn,Stopped' && ses.rejected.length === 1, ses.events.map((e) => e.name).join(','));
t('(3) deposited 100, withdrawn 5 USDC, 2 trades, held 0.125 share at a cost of $5 (half sold)', ses.deposited === 100000000n && ses.withdrawnUsdc === 5000000n && ses.trades.length === 2 && ses.held === 12500000n && Math.abs(ses.cost - 5) < 1e-9, JSON.stringify({ d: String(ses.deposited), h: String(ses.held), c: ses.cost }));
t('(3) the last stop is the LOSS stop, measured, value 80', ses.lastStop && ses.lastStop.reason === 'LOSS' && ses.lastStop.measured === true && ses.lastStop.value === 80000000n && ses.status === 'Stopped');
t('(3) a Traded event decodes every field (ticks negative, decisionHash)', ses.trades[0].twapTick === -12481 && ses.trades[0].longTwapTick === -12470 && ses.trades[0].amountOut === 25000000n && /^0x0{64}$/.test(ses.trades[0].decisionHash));
t('(3) the page rebuilds its session from those events (rebuildSession on the route\'s logs)', /st\.session = rebuildSession\(r\.logs, \{ vault: st\.p4\.vault, stock, usdc: USDC_VAULT \}\)/.test(pg));

/* ═════ a fake chain for the keeper ═════ */
const CLE = '0x' + '4b'.repeat(32); /* a TEST key made here, holds nothing */
const MOI = adresseDe(CLE).toLowerCase();
const OWNER = adr(0xa11ce);
const VA = V.create2Address(F, V.saltOf(OWNER, STOCK), ICH);
const NOW = 1795000000000; /* fixed clock (ms) */
const etatMot = (x = {}) => {
  const s = { status: 1, perTrade: 5e6, vol: 20e6, perDay: 4, stop: 1000, slip: 100, cd: 3600, rev: 21600, keeper: MOI, base: 100e6, usdc: 100e6, stock: 0, priced: 1, value: 100e6, twap: -12481,
    last: 0, lastDir: 0, today: 0, v24: 0, next: Math.floor(NOW / 1000) - 10, count: 0, nextRev: Math.floor(NOW / 1000) - 10, longPriced: 1, long: -12481, anchored: 1, anchor: -12481, ...x };
  return '0x' + [s.status, s.perTrade, s.vol, s.perDay, s.stop, s.slip, s.cd, s.rev].map(w).join('') + wa(s.keeper) + [s.base, s.usdc, s.stock, s.priced, s.value, s.twap, s.last, s.lastDir, s.today, s.v24, s.next, s.count, s.nextRev, s.longPriced, s.long, s.anchored, s.anchor].map(w).join('');
};
t('(3) decodeState reads the 26 words (status, caps, keeper, balances, ticks, anchor)', (() => { const s = V.decodeState(etatMot({ anchor: -12000, long: -12470 })); return s.status === 1 && s.caps.stopLossBps === 1000 && s.keeper === MOI && s.usdcBalance === 100000000n && s.longTwapTick === -12470 && s.anchorTick === -12000 && s.anchored === true; })());
function chaine(o = {}) {
  const c = { appels: [], envoyes: [], etat: etatMot(), simul: null, eth: 10n ** 16n, envoiErreur: null, recu: { status: '0x1' }, ...o };
  c.rpc = async (m, p) => {
    c.appels.push(m);
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_blockNumber') return '0x64';
    if (m === 'eth_getBalance') return '0x' + c.eth.toString(16);
    if (m === 'eth_getLogs') {
      const q = p[0];
      if (q.address === F) return [{ address: F, topics: [V.TOPIC.VaultCreated, '0x' + wa(OWNER), '0x' + wa(STOCK)], data: '0x' + wa(VA) + wa(POOL), blockNumber: '0x10', logIndex: '0x0', transactionHash: '0x' + '01'.repeat(32) }];
      return [];
    }
    if (m === 'eth_call') {
      const { to, data, from } = p[0];
      if (to === F && data === V.SEL.KEEPER) return '0x' + wa(c.keeperFactory || MOI);
      if (to === VA && data === V.SEL.state) return c.etat;
      if (from === MOI && to === VA) { if (c.simul) throw c.simul; return '0x' + w(1); }
      throw new Error('unexpected eth_call ' + to + ' ' + data.slice(0, 10));
    }
    if (m === 'eth_estimateGas') return '0x30000';
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + Math.floor(NOW / 1000).toString(16), baseFeePerGas: '0x1000000' };
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x7';
    if (m === 'eth_sendRawTransaction') { if (c.envoiErreur) throw c.envoiErreur; c.envoyes.push(p[0]); return '0x'; }
    if (m === 'eth_getTransactionReceipt') return c.recu;
    throw new Error('unexpected ' + m);
  };
  return c;
}
const ligne = { adr: STOCK, sym: 'AAPLc', prix: 348.35, liq: 133443, ch1: 2.5, ch24: 1.2, vol24: 50000, agent: false };
const marche = async () => ({ lignes: [ligne], achetables: new Set([STOCK]) });
const journaux = [];
const fabrique = (c, horloge = { t: NOW }, bornes = {}) => K.creerKeeperAgentVault({ cle: CLE, factory: F, index: K.creerIndexAgentVault({ factory: F, factoryBlock: 16, pas: 999 }), rpc: c.rpc, marche,
  journal: (x) => journaux.push(x), maintenant: () => horloge.t, bornes });

/* ═════ (4) only trade / checkStop ever leave ═════ */
{
  const c = chaine(), k = fabrique(c);
  const r = await k.tour();
  const tx = c.envoyes.map((raw) => parseTx(raw));
  const d = tx.length ? tx[0].data.toLowerCase() : '';
  t('(4) a Running vault past its next trade time: ONE trade() sent, to the vault, value 0, chain 8453', r.fait === true && tx.length === 1 && d.startsWith(V.SEL.trade) && ('0x' + tx[0].to.replace(/^0x/, '')).toLowerCase() === VA && tx[0].value === 0n && tx[0].chainId === 8453n, JSON.stringify(r));
  const buy = BigInt('0x' + d.slice(10, 74)), amountIn = BigInt('0x' + d.slice(74, 138)), minOut = BigInt('0x' + d.slice(138, 202)), deadline = BigInt('0x' + d.slice(202, 266)), h = '0x' + d.slice(266, 330);
  t('(4) its arguments: a buy within the per-trade cap, a positive minimum, a deadline 5 min ahead', buy === 1n && amountIn >= 1000000n && amountIn <= 5000000n && minOut > 0n && deadline === BigInt(Math.floor(NOW / 1000) + 300), [buy, amountIn, minOut, deadline].join(' '));
  const rec = k.decision(h);
  t('(4) the decisionHash is the keccak of the input it kept; the page\'s replay says MATCH', !!rec && V.decisionHash(rec.input) === h && V.verifyTrade({ buy: true, amountIn, decisionHash: h }, rec).verdict === 'MATCH');
  t('(9) replay: another amount = MISMATCH; no record = UNCHECKED (never shown as proof)', V.verifyTrade({ buy: true, amountIn: amountIn + 1n, decisionHash: h }, rec).verdict === 'MISMATCH' && V.verifyTrade({ buy: true, amountIn, decisionHash: h }, null).verdict === 'UNCHECKED');
  t('(4) the brain is seeded by the vault OWNER (the input names the owner, not the keeper)', rec && rec.input.owner === OWNER);
  /* second round: the tx is mined; the same hour is never decided again */
  const avant = c.appels.filter((m) => m === 'eth_estimateGas').length;
  await k.tour(); await k.tour();
  t('(4) the same hour: no second decision, no second send', c.envoyes.length === 1 && c.appels.filter((m) => m === 'eth_estimateGas').length === avant);
  /* checkStop when the loss rule is met */
  const c2 = chaine({ etat: etatMot({ value: 80e6 }) }), k2 = fabrique(c2);
  await k2.tour();
  const d2 = c2.envoyes.map((raw) => parseTx(raw).data.toLowerCase());
  t('(4) a Running vault under its loss limit: checkStop() (and nothing else) is sent', d2.length === 1 && d2[0] === V.SEL.checkStop, JSON.stringify(d2));
  const toutes = [...c.envoyes, ...c2.envoyes].map((raw) => parseTx(raw).data.toLowerCase().slice(0, 10));
  t('(4) every selector the keeper SENT is trade or checkStop', toutes.length > 0 && toutes.every((s) => V.KEEPER_SELECTORS.includes(s)), toutes.join(','));
  const interdits = [V.calldata.deposit(1), V.calldata.withdrawAll(), V.calldata.withdraw(STOCK, 1), V.calldata.setCaps({ perTradeUsdc: 1, volume24hUsdc: 1, tradesPerDay: 1, stopLossBps: 100, slippageBps: 1, cooldown: 3600, reverseDelay: 21600 }),
    V.SEL.setKeeper + wa(MOI), V.calldata.start(), V.calldata.pause(), V.calldata.approve(MOI, 1), '0xa9059cbb' + wa(MOI) + w(1), V.calldata.trade({ buy: true, amountIn: 1, keeperMinOut: 1, deadline: 1, decisionHash: '0x' + '00'.repeat(32) }) + '00'];
  t('(4) the keeper guard refuses every other call (deposit, withdraw, withdrawAll, setCaps, setKeeper, start, pause, approve, transfer, padded trade)', interdits.every((x) => { try { V.assertKeeperCalldata(x); return false; } catch (_) { return true; } }));
  const base = { chainId: 8453, to: VA, value: 0n, data: V.calldata.checkStop(), gas: 100000n, maxFeePerGas: 1n };
  const refuse = (x) => { try { K.verifierEnvoi({ ...base, ...x }, { vaults: new Set([VA]), chainId: 8453 }); return false; } catch (_) { return true; } };
  t('(4) verifierEnvoi refuses another destination, a value, another chain, too much gas or fee', refuse({ to: adr(0xbeef) }) && refuse({ value: 1n }) && refuse({ chainId: 1 }) && refuse({ gas: 10n ** 7n }) && refuse({ maxFeePerGas: 10n ** 12n }) && !refuse({}));
  const c3 = chaine({ keeperFactory: adr(0x999) }), k3 = fabrique(c3);
  await k3.tour();
  t('(4) a key that is not the factory\'s KEEPER(): stopped, nothing sent', k3.etat().etat === 'ARRETE' && c3.envoyes.length === 0);
  const c4 = chaine({ etat: etatMot({ keeper: adr(0x1234) }) }), k4 = fabrique(c4);
  await k4.tour();
  t('(4) a vault whose keeper was changed (revoked / another): never traded', c4.envoyes.length === 0 && !c4.appels.includes('eth_estimateGas'));
  const c5 = chaine({ etat: etatMot({ status: 2 }) }), k5 = fabrique(c5);
  await k5.tour();
  t('(4) a Paused vault: never traded', c5.envoyes.length === 0);
}

/* ═════ (5) backoff ═════ */
{
  t('(5) recul: 1 h, 2 h, 4 h … capped at 24 h; global 1, 2, 4 … 60 min', K.recul(1, 3600000, 86400000) === 3600000 && K.recul(2, 3600000, 86400000) === 7200000 && K.recul(3, 3600000, 86400000) === 14400000 && K.recul(9, 3600000, 86400000) === 86400000 && K.recul(7, 60000, 3600000) === 3600000);
  const { selecteur } = await import('./keccak.js');
  /* a node's revert as the vault returns it: the error's selector (+ one word), in error.data */
  const revert = (sig) => Object.assign(new Error('execution reverted'), { data: selecteur(sig) + '0'.repeat(64) });
  /* MARKET revert: not sent, not retried in the same hour, tried again the next hour */
  const h = { t: NOW }, c = chaine({ simul: revert('TooLittleOut(uint256,uint256)') }), k = fabrique(c, h);
  await k.tour(); const s1 = c.appels.filter((m) => m === 'eth_call').length; await k.tour();
  const s2 = c.appels.filter((m) => m === 'eth_call').length;
  t('(5) a MARKET revert (TooLittleOut): nothing sent; the same hour: not even its state is read again', c.envoyes.length === 0 && s2 - s1 === 0 && k.etat().compteurs.refusMarche === 1, s1 + ' ' + s2);
  c.simul = null; h.t = NOW + 3600000;
  c.etat = etatMot({ next: Math.floor(h.t / 1000) - 5, nextRev: Math.floor(h.t / 1000) - 5 });
  await k.tour();
  t('(5) …the next hour it is tried again (and sent once the pool allows it)', c.envoyes.length === 1);
  /* FINAL revert: blocked until the vault's state changes */
  const h2 = { t: NOW }, c2 = chaine({ simul: revert('InsufficientBalance()') }), k2 = fabrique(c2, h2);
  await k2.tour(); h2.t += 3600000; c2.etat = etatMot({ next: Math.floor(h2.t / 1000) - 5, nextRev: Math.floor(h2.t / 1000) - 5 }); await k2.tour();
  t('(5) a FINAL revert (InsufficientBalance): one simulation, then never again on the same state (next hour too)', c2.appels.filter((m) => m === 'eth_estimateGas').length === 0 && k2.etat().compteurs.simulations === 1 && k2.etat().compteurs.refusFinaux === 1, JSON.stringify(k2.etat().compteurs));
  c2.simul = null; h2.t += 3600000; c2.etat = etatMot({ usdc: 50e6, next: Math.floor(h2.t / 1000) - 5, nextRev: Math.floor(h2.t / 1000) - 5 }); await k2.tour();
  t('(5) …once the vault changes (a new balance), it is decided again', c2.envoyes.length === 1);
  /* unknown failure: the vault backs off 1 h, then 2 h */
  const h3 = { t: NOW }, c3 = chaine({ simul: new Error('node timeout') }), k3 = fabrique(c3, h3);
  await k3.tour();
  const e1 = k3.etat().erreurs.slice(-1)[0];
  t('(5) an unknown simulation failure backs THAT vault off (60 min)', /backs off 60 min/.test(e1 && e1.t), e1 && e1.t);
  h3.t += 30 * 60000; const n1 = c3.appels.length; await k3.tour();
  t('(5) …inside its backoff the vault is not even read', c3.appels.filter((m, i) => i >= n1 && m === 'eth_call').length === 0);
  /* global: a send refused backs everything off; echecsMax in a row stop the keeper */
  const h4 = { t: NOW }, c4 = chaine({ envoiErreur: new Error('insufficient funds for gas') }), k4 = fabrique(c4, h4, { echecsMax: 2 });
  await k4.tour();
  t('(5) a send refused: global backoff set (1 min), nothing in flight', k4.etat().echecsSuite === 1 && !!k4.etat().reculGlobalJusqua && k4.etat().enVol === null);
  const n4 = c4.appels.length; await k4.tour();
  t('(5) …inside the global backoff no read at all', c4.appels.length === n4);
  h4.t += 2 * 3600000; c4.etat = etatMot({ next: Math.floor(h4.t / 1000) - 5, nextRev: Math.floor(h4.t / 1000) - 5 }); await k4.tour();
  t('(5) echecsMax failures in a row: the keeper STOPS until a restart', k4.etat().etat === 'ARRETE' && /in a row/.test(k4.etat().arret.pourquoi));
  /* a mined revert counts too */
  const h5 = { t: NOW }, c5 = chaine({ recu: { status: '0x0' } }), k5 = fabrique(c5, h5);
  await k5.tour(); await k5.tour();
  t('(5) a mined revert: counted, the vault and the keeper back off', k5.etat().compteurs.reverts === 1 && k5.etat().echecsSuite === 1);
  /* low gas: flag up, nothing sent; refilled: resumes */
  const h6 = { t: NOW }, c6 = chaine({ eth: 1000n }), k6 = fabrique(c6, h6);
  await k6.tour();
  t('(5) keeper ETH low: gasBas flag up, nothing read past the balance, nothing sent', k6.etat().gasBas === true && c6.envoyes.length === 0 && !c6.appels.includes('eth_getLogs'));
  c6.eth = 10n ** 16n; await k6.tour();
  t('(5) …refilled: the flag drops and it trades', k6.etat().gasBas === false && c6.envoyes.length === 1);
  /* read budget */
  const c7 = chaine(), k7 = fabrique(c7, { t: NOW }, { budgetParTour: 4 });
  const r7 = await k7.tour();
  t('(5) a spent read budget ends the round before anything is sent', c7.envoyes.length === 0 && c7.appels.length <= 4 && /budget/.test(r7.pourquoi), c7.appels.length + ' ' + r7.pourquoi);
}

/* ═════ (6) no secret in any log, state or error ═════ */
{
  const nu = CLE.slice(2).toLowerCase();
  const tout = journaux.join('\n').toLowerCase();
  t('(6) the test key appears in NO journal line (' + journaux.length + ' lines)', journaux.length > 0 && !tout.includes(nu));
  const k = fabrique(chaine()); await k.tour();
  t('(6) nor in etat() (what /sante and /api/agent-vault/status publish)', !JSON.stringify(k.etat()).toLowerCase().includes(nu) && JSON.stringify(k.etat()).includes(MOI));
  const mauvais = K.creerKeeperAgentVault({ cle: '0xnotakey', factory: F, index: K.creerIndexAgentVault({ factory: F, factoryBlock: 16 }), rpc: async () => '0x', marche });
  t('(6) a malformed key: OFF, the message never repeats the value', mauvais.etat().etat === 'OFF' && !JSON.stringify(mauvais.etat()).includes('notakey'));
  const src = lire('keeper-agentvault.js');
  t('(6) keeper source: the key is used only to derive the address and to sign (never in a log, a state or a throw)', (src.match(/\bcle\b/g) || []).length <= 8 && !/journal\([^)]*\bcle\b/.test(src) && !/log\([^)]*\bcle\b/.test(src) && !/erreur\([^)]*\bcle\b/.test(src) && /signerEip1559\(tx, cle\)/.test(src) && /adresseDe\(cle\)/.test(src));
}

/* ═════ (7b)(9) copy, P1, P2, P3, P5 ═════ */
{
  const spec = existsSync(FORGE + 'SPEC.md') ? readFileSync(FORGE + 'SPEC.md', 'utf8') : '';
  const phrase = (/> \*\*(You can lose[^*]+)\*\*/.exec(spec) || [])[1];
  t('(7) the loss sentence is SPEC 11.1\'s, verbatim', !!phrase && V.COPY.loss === phrase, phrase);
  const plat = spec.replace(/\s*\r?\n\s*/g, ' ');
  const p5 = (/P5\. [^"]*"([^"]+)"/.exec(plat.slice(plat.indexOf('### 11.3'))) || [])[1], p6 = (/P6\. .*?next to it: "([^"]+)"/.exec(plat.slice(plat.indexOf('### 11.3'))) || [])[1];
  t('(7) the restart warning is SPEC P5\'s (round 5 text), verbatim', !!p5 && V.COPY.restart === p5, p5);
  t('(7) the top-up sentence is SPEC P6\'s (round 5, R5-2), verbatim', !!p6 && V.COPY.ratchet === p6, p6);
  t('(7) R6-1: next to Deposit, a plain transfer is said not to count, and the page tops up only through deposit() (no transfer call built)',
    V.COPY.ratchet.includes('Top up only with Deposit here. Funds sent straight to the vault address are not counted in your stop-loss, and withdrawing them weakens it.')
    && /calldata\.deposit\(/.test(pg) && !/calldata\.transfer\b|\.transfer\(|a9059cbb|sendTransaction\(\s*\{\s*to:\s*st\.p4\.vault[^}]*value/.test(pg));
  t('(7) R6-1 next to the withdraw buttons too: the note sits right after them and says a transfer-funded withdraw weakens the stop-loss',
    /withdrawing it weakens your stop-loss/.test(V.COPY.withdrawNote || '') && /say\('vRetraitNote', COPY\.withdrawNote\)/.test(pg)
    && html.indexOf('id="vRetraitNote"') > html.indexOf('id="vRetirerTout"') && html.indexOf('id="vRetraitNote"') - html.indexOf('id="vRetirerTout"') < 200);
  t('(7) P3: the two limits (stop <= 20 %, 6 h between a buy and a sell) and the three "does not cover" lines', /at most 20 %/.test(V.COPY.limits) && /6 hours/.test(V.COPY.limits) && V.COPY.notCovered.length === 3 && /does not sell/.test(V.COPY.notCovered[0]));
  t('(7) only the owner can withdraw, even paused or with the server down; R5-2 said next to deposit', /Only you can withdraw/.test(V.COPY.ownerOnly) && /paused/.test(V.COPY.ownerOnly) && /down/.test(V.COPY.ownerOnly) && /counts toward your loss limit/.test(V.COPY.ratchet) && /say\('vRatchet', COPY\.ratchet\)/.test(pg) && html.indexOf('id="vRatchet"') > html.indexOf('id="vDeposer"'));
  const textes = JSON.stringify(V.COPY) + pg.split('\n').filter((l) => !/^\s*(\/\*|\*)/.test(l)).join('\n') + html.slice(html.indexOf('id="vault"'), html.indexOf('Its decisions'));
  { const m = textes.replace(/\/\*[\s\S]*?\*\//g, '').match(/.{0,40}\breal\b.{0,20}/gi); if (m) console.log('      "real" found: ' + JSON.stringify(m)); }
  const carte = html.slice(html.indexOf('id="vault"'), html.indexOf('Its decisions')).replace(/<[^>]*>/g, ' ');
  t('(7) never "real" (nor "real money") in the copy, the card or the page\'s strings; never "keeper" in the copy or the card', !/\breal\b/i.test(textes.replace(/\/\*[\s\S]*?\*\//g, '')) && !/keeper/i.test(JSON.stringify(V.COPY) + carte));
  const iPerte = html.indexOf('id="vcPerte"'), iPhrase = html.indexOf('id="vPerte"'), iNon = html.indexOf('id="vNonCouvert"');
  t('(7) the loss sentence sits right after the stop-loss field, with the limits and the three lines', iPerte > 0 && iPhrase > iPerte && iPhrase - iPerte < 500 && iNon > iPhrase && /say\('vPerte', COPY\.loss\)/.test(pg));
  t('(7) stop-loss field capped at 20 %, reversal at >= 6 h (the contract refuses outside, never clamps)', /id="vcPerte" min="1" max="20"/.test(html) && /id="vcInverse" min="6"/.test(html));
  t('(7) withdraw / withdraw all are offered in any status of an accepted vault (no status, server or price check)', /\$\('vRetirerTout'\)\.disabled = st\.occupe \|\| \(s\.usdcBalance === 0n && s\.stockBalance === 0n\);/.test(pg) && /\$\('vRetirerUsdc'\)\.disabled = st\.occupe \|\| s\.usdcBalance === 0n;/.test(pg));
  t('(7) nothing from the server is written as HTML in the vault page', !/innerHTML|insertAdjacentHTML|outerHTML/.test(pg));
  /* P1 */
  const ref = (x = {}) => ({ reference: { etat: 'LU', prixUsd: 345.30, fraicheur: 'A_JOUR', ...x } });
  const tk = -12481; /* the AAPLc pool's 6 h TWAP read 2026-11-22: 100 / 1.0001^-12481 = $348.35 */
  t('(9) price at tick: -12481 is $348.35 per share (USDC token0 6 dec, stock token1 8 dec)', Math.abs(V.usdPerStockAtTick(tk) - 348.35) < 0.01);
  t('(9) P1 offers Start within 3 % of the outside reference', V.checkP1({ longPriced: true, longTwapTick: tk, reference: ref() }).ok === true);
  t('(9) P1 refuses 4 % away, a frozen or stale reference, an unread one, an unpriced pool', !V.checkP1({ longPriced: true, longTwapTick: tk, reference: ref({ prixUsd: 334 }) }).ok
    && !V.checkP1({ longPriced: true, longTwapTick: tk, reference: ref({ fraicheur: 'FIGE_PAUSE' }) }).ok && !V.checkP1({ longPriced: true, longTwapTick: tk, reference: ref({ fraicheur: 'PERIME' }) }).ok
    && !V.checkP1({ longPriced: true, longTwapTick: tk, reference: { reference: { etat: 'NON_LU' } } }).ok && !V.checkP1({ longPriced: false, longTwapTick: tk, reference: ref() }).ok);
  /* P2 / start guards */
  const s0 = V.decodeState(etatMot({ status: 3, stock: 5e7, long: -12481, anchor: -12481 }));
  t('(9) P2: holding stock, 6 h TWAP 1001 ticks from rootAnchor = AnchorMoved said, Withdraw stock offered as the way', V.checkStart(s0, -12481 + 1001).anchorMoved === true && /Withdraw stock/.test(V.checkStart(s0, -12481 + 1001).why) && /nothing is sold/.test(V.checkStart(s0, -12481 + 1001).why));
  t('(9) P2: within 1000 ticks, startable; without stock the anchor is free', V.checkStart(s0, -12481 + 1000).ok === true && V.checkStart(V.decodeState(etatMot({ status: 3, stock: 0 })), 5000).ok === true);
  t('(9) start refused while the value is at or under the loss threshold (LossLimit)', V.checkStart(V.decodeState(etatMot({ status: 3, value: 90e6 })), -12481).lossLimit === true);
  t('(9) the page offers Start only after the start guards AND P1, and shows P5 when holding stock', /\$\('vStart'\)\.disabled = st\.occupe \|\| !proprio \|\| !g\.ok \|\| !\(st\.p1 && st\.p1\.ok\)/.test(pg) && /if \(g\.holdsStock && s\.status !== 1\) \{\n\s*\$\('vRestart'\)\.hidden = false;\n\s*say\('vRestart', COPY\.restart/.test(pg));
  t('(9) the vault mode is only for the 8 admitted stocks (the page checks the record\'s list before loading)', /if \(!D\.AGENT_VAULT_FACTORY \|\| !D\.AGENT_VAULT_STOCKS\.includes\(BLOC\)\) return;/.test(js));
  t('(9) the server read route refuses a stock outside the admitted list', /!AGENT_VAULT_STOCKS\.includes\(stock\)/.test(srv));
}

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
