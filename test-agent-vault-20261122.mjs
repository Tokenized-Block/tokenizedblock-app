/* test-agent-vault-20261122.mjs — the 24/7 agent's off-chain half (agent-vault.js, keeper-agentvault.js, agent-vault-page.js, the wiring in
 *   serveur-web.js / agent-page.js / agent.html, agent-vault-deploiement.js).
 * CHECKS: (1) AGENT_VAULT_FACTORY null = inert: no index, no keeper, no route, the page never loads its vault half (run on the page's own
 *   source with a fake import); (2) P4 refuses a wrong factory / predict / immutable, CREATE2 equals an independent `cast` vector;
 *   (3) the session is rebuilt from synthetic events; (4) the keeper only ever SENDS trade / checkStop (selectors read back from the signed
 *   raw transactions), its guard refuses anything else; (5) backoff: per vault, global, final reverts, the same hour never retried, low gas;
 *   (6) no secret in any log, state or error; (7) the copy (the SPEC 11.1 sentence verbatim, P3, P5, R5-2) and the 8 admitted stocks;
 *   (8) every signature against the forge ABI (D:\tmp\forge-agentvault\out) when that folder exists; (9) P1, P2, and the trade replay.
 *   ROUND 7 (REVIEW7 R7-1, R7-2, R7-3, R7-5; SPEC P7): (8) the Caps tuple with uint16 tradesPerDay — create / setCaps selectors and the
 *   CapsSet topic equal `cast` vectors AND forge's methodIdentifiers; LIMITS re-read from AgentVault.sol; a round-7 state() encoded by
 *   `cast abi-encode` decodes; (10) the P7 numbers (F at the fee read and at the 1 % ceiling, the speed floor, T, L), the rules (a pace
 *   faster than one trade an hour refused without the owner's tick or with a 24 h volume above the base; Max per trade against the
 *   pool's depth, the 8 pools REVIEW7 read), the page EXECUTED in a fake DOM (default cadence 3600 / 21600 signed, the refusals, an
 *   existing vault's cadence kept), the keeper at the vault's own cooldown, its reads across 100 vaults, the anchor flag.
 * DOES NOT PROVE: anything on chain (no factory is deployed), a browser rendering, a wallet's behaviour, the keeper against a live node. */
import { indexEol, finEol, incluEol } from './eol.mjs'; /* 2026-12-04: CRLF-proof anchors (test-tests-portables) */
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
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n'); /* 2026-12-04: CRLF checkout (Phil's box) */
const FORGE = 'D:/tmp/forge-agentvault/';
const w = (n) => BigInt.asUintN(256, BigInt(n)).toString(16).padStart(64, '0');
const wa = (a) => a.slice(2).toLowerCase().padStart(64, '0');
const adr = (i) => '0x' + i.toString(16).padStart(40, '0');

/* ═════ (1) inert while AGENT_VAULT_FACTORY is null ═════ */
/* 2026-11-22: the owner deployed the factory; the record holds the receipt's values (tx 0x14eec57c…6a39, check-deploy "All checks equal") */
t('(1) the record holds the deployed factory, its receipt block and its KEEPER(), lowercase',
  D.AGENT_VAULT_FACTORY === '0xb54f07396ab9b54f3a527a5ead83ce3d4b4224ca' && D.AGENT_VAULT_FACTORY_BLOCK === 60866021 && D.AGENT_VAULT_KEEPER === '0x1f0eb43b99272e78de0077ff0e38787d6c2bd23c');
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
  /* 2026-11-29: the key is read ONCE (CLE_KEEPER_AGENT); a vault's signed rule first, else a Spore vault's genome rule (keeperSpore) */
  && /const keeperAgentVault = indexAgentVault && CLE_KEEPER_AGENT\n\s*\? creerKeeperAgentVault\(\{ cle: CLE_KEEPER_AGENT, /.test(srv)
  && srv.includes('exclusif: verrouCleKeeper,') && srv.includes('strategie: (a) => (strategiesAgentVault && strategiesAgentVault.pourKeeper(a)) || (typeof keeperSpore !== \'undefined\' && keeperSpore && keeperSpore.regleVault ? keeperSpore.regleVault(a) : null) }) : null;'));
t('(1) server: the /api/agent-vault/ routes exist only with the factory (otherwise the request falls through as before)', /if \(AGENT_VAULT_FACTORY && chemin\.startsWith\('\/api\/agent-vault\/'\)\) \{/.test(srv));
t('(1) server: /sante shows the keeper only when it exists', /\.\.\.\(keeperAgentVault \? \{ agentVaultKeeper: keeperAgentVault\.etat\(\) \} : \{\}\)/.test(srv));
t('(1) server: the page\'s new files are served (a 404 would only keep the vault mode off)', ["'agent-vault.js', 'agent-vault-deploiement.js', 'agent-vault-page.js'"].every((x) => srv.includes(x)));
t('(1) the key is read from process.env BY NAME only, and only in the keeper\'s creation', (srv.match(/process\.env\.AGENT_KEEPER_KEY/g) || []).length === 1 /* 2026-11-29: once, into CLE_KEEPER_AGENT */ && srv.includes('const CLE_KEEPER_AGENT = process.env.AGENT_KEEPER_KEY || process.env.BUYBACK_KEEPER_KEY || null;') && !/console\.log\([^)]*AGENT_KEEPER_KEY\b(?!')/.test(srv.replace(/'[^']*'/g, "''")));
const html = lire('agent.html'), js = lire('agent-page.js'), pg = lire('agent-vault-page.js');
/* 2026-11-22 — ONE PANEL (owner: "one panel that does all the auto trade"): the 24/7 mode is no longer a second card; it is an area of
 *   the panel, and a CHOICE ("Where it runs") that shows only when the vault can be mounted */
/* 2026-11-23 (owner: "remove the 'Where it runs' choice"): no choice any more — the vault when it can be mounted, this browser otherwise */
t('(1) agent.html: the 24/7 area is hidden by default, and there is NO choice of where it runs (no radio, one sentence)', /<div id="vault" hidden>/.test(html) && !/id="modeChoix"|id="modeNav"|id="modeVault"|name="mode"/.test(html) && !/id="vault"(?![^>]*hidden)/.test(html)
  && /<p class="note" id="modeNote">This agent trades while this page is open\.<\/p>/.test(html) && !/modeChoix|modeNav|modeVault|CLE_MODE|lireMode/.test(js));
{
  /* BEHAVIOUR: the page's own monterModes(), run with a fake import() and a fake DOM */
  const a = js.indexOf('async function monterModes() {'), b = indexEol(js, '\n}\n', a);
  const src = js.slice(a, b + 2).replace(/await import\(/g, 'await imp(');
  t('(1) witness: monterModes() was found in agent-page.js and is the only place that loads the record and agent-vault-page.js', a > 0 && b > a && (js.match(/import\('\.\/agent-vault-deploiement\.js'\)/g) || []).length === 1 && (js.match(/import\('\.\/agent-vault-page\.js'\)/g) || []).length === 1
    && js.indexOf("import('./agent-vault-page.js')") > a && js.indexOf("import('./agent-vault-page.js')") < b);
  const lancer = async (deploiement, stock, { action = true } = {}) => {
    const charges = []; let monte = 0, deps = null;
    const imp = async (m) => { charges.push(m); if (m === './agent-vault-deploiement.js') return deploiement; if (m === './pools-actions-aerodrome.js') return { POOLS_ACTIONS_AERODROME }; if (m === './agent-vault-page.js') return { monterVault: (d) => { monte++; deps = d; return { lire: () => {} }; } }; throw new Error('unexpected import ' + m); };
    const els = {}; const $ = (id) => (els[id] = els[id] || { hidden: null, textContent: null, checked: false, addEventListener: () => {} });
    const symsTable = Object.fromEntries([...POOLS_ACTIONS_AERODROME.entries()].map(([k, v]) => [k, v.symbole]));
    const f = new Function('imp', 'MODE_ACTION', 'BLOC', 'ADDR_RE', '$', 'nomAgent', 'eth', 'connecter', 'st', 'note', 'say', 'displayShort', 'MODE', 'rendre', src + '; return monterModes();');
    const v = await f(imp, action, stock, /^0x[0-9a-f]{40}$/, $, 'AAPLc', () => null, () => {}, { account: null, symsTable }, () => {}, (id, x) => { $(id).textContent = x; }, (x) => x.slice(0, 6), 'browser', () => {});
    return { charges, monte, v, els, deps };
  };
  const aapl = D.AGENT_VAULT_STOCKS[0];
  const admisNoms = D.AGENT_VAULT_STOCKS.map((s) => POOLS_ACTIONS_AERODROME.get(s).symbole).join(', ');
  const r0 = await lancer({ ...D, AGENT_VAULT_FACTORY: null }, aapl); /* the inert path stays proven on a null copy of the record */
  t('(1) page, factory null: only the record is read; agent-vault-page.js is NEVER loaded', r0.charges.length === 1 && r0.charges[0] === './agent-vault-deploiement.js' && r0.monte === 0 && r0.v === null, JSON.stringify(r0.charges));
  t('(1) page, factory null: ONE sentence (it trades while this page is open), no list of stocks, never "24/7"',
    r0.els.modeNote.textContent === 'This agent trades while this page is open.' && r0.els.modeChoix === undefined, String(r0.els.modeNote.textContent));
  const r1 = await lancer({ ...D, AGENT_VAULT_FACTORY: adr(0xf1) }, aapl);
  t('(1) page, factory set + admitted stock: the 24/7 vault is mounted and the ONE sentence says 24/7 (no choice)', r1.monte === 1 && r1.charges.includes('./agent-vault-page.js') && r1.v !== null && r1.els.modeChoix === undefined
    && r1.els.modeNote.textContent === 'This agent trades 24/7, even when this page is closed, from your own vault on Base. At most about 25 buys a day per wallet; selling never waits for this limit.');
  /* no choice: the mode IS the vault whenever it is mounted, this browser otherwise — the page's own choisirMode(), on fakes */
  { const srcMode = js.slice(js.indexOf('function choisirMode() {'), js.indexOf('/* 2026-11-22: the 24/7 mode is OFFERED'));
    const mode = (vault, s) => { const els = { risk: { checked: true } }; let peints = 0, pv = 0; const st = { s, dit: 'old' };
      const MODE = new Function('VAULT', '$', 'st', 'rendre', "let MODE = 'browser'; " + srcMode + '; choisirMode(); return MODE;')(vault ? { peindre: () => { pv++; } } : null, (id) => els[id], st, () => { peints++; }); return { MODE, risk: els.risk.checked, dit: st.dit, peints, pv }; };
    const mv = mode(true, null), mb = mode(false, { consentAt: 1 }), mb0 = mode(false, null);
    t('(1) no choice: a mounted vault -> the mode is the vault (the risk box unticked: its sentence is the vault\'s); none -> this browser (ticked only for an agent wallet already made here)',
      mv.MODE === 'vault' && mv.risk === false && mv.dit === null && mv.peints === 1 && mv.pv === 1 && mb.MODE === 'browser' && mb.risk === true && mb0.MODE === 'browser' && mb0.risk === false
      && /void monterModes\(\)\.then\(\(v\) => \{ VAULT = v; choisirMode\(\); \}\)/.test(js) && /if \(MODE === 'vault' && VAULT\) \{ st\.dit = null; await VAULT\.lancer\(\); return; \}/.test(js)); }
  t('(1) the mounted vault reads the page\'s ONE risk box only in 24/7 mode, and repaints the page\'s own buttons after each of its paints', r1.deps && typeof r1.deps.risque === 'function' && r1.deps.risque() === false /* the mode is "browser" here */ && typeof r1.deps.repeindre === 'function');
  const nvda = [...POOLS_ACTIONS_AERODROME.entries()].find(([, v]) => v.symbole === 'NVDAc')[0];
  const r2 = await lancer({ ...D, AGENT_VAULT_FACTORY: adr(0xf1) }, nvda);
  t('(1) page, factory set + a stock NOT admitted (NVDAc): this browser only — agent-vault-page.js is not loaded', r2.monte === 0 && !r2.charges.includes('./agent-vault-page.js') && r2.v === null);
  t('(1) …with ONE honest sentence: it trades while this page is open, and the stocks 24/7 is available for (the record\'s 8, by name)',
    r2.els.modeNote.textContent === 'This agent trades while this page is open; 24/7 (from your own vault) is available for: ' + admisNoms + '. Other stocks are not offered 24/7 yet.' && D.AGENT_VAULT_STOCKS.length === 8 && !/0x/.test(r2.els.modeNote.textContent), String(r2.els.modeNote.textContent));
  const r3 = await lancer({ ...D, AGENT_VAULT_FACTORY: adr(0xf1) }, aapl, { action: false });
  t('(1) a block\'s agent (not a stock agent): never the vault, the choice hidden, the same sentence', r3.monte === 0 && r3.v === null && /^This agent trades while this page is open; 24\/7 \(from your own vault\) is available for: .*\. Other stocks are not offered 24\/7 yet\.$/.test(r3.els.modeNote.textContent));
  const r4 = await lancer(null, aapl);
  t('(1) the record unreadable: this browser only, the choice hidden, nothing thrown', r4.monte === 0 && r4.v === null && r4.els.modeNote.textContent === 'This agent trades while this page is open.');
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
  /* ── ROUND 7 (REVIEW7 R7-1): the bytes in out/ are the round-7 ones, and the module speaks to THEM ── */
  const capsAbi = stOut.find((c) => c.name === 'caps').components.map((c) => c.type + ' ' + c.name).join(',');
  t('(8) R7-1 the Caps tuple in out/ is the round-7 one: uint16 tradesPerDay (was uint8), then uint16, uint16, uint32 cooldown, uint32 reverseDelay',
    capsAbi === 'uint128 perTradeUsdc,uint128 volume24hUsdc,uint16 tradesPerDay,uint16 stopLossBps,uint16 slippageBps,uint32 cooldown,uint32 reverseDelay', capsAbi);
  t('(8) R7-1 create / setCaps selectors EQUAL forge\'s methodIdentifiers in out/ AND the `cast sig` vectors 0xe689b05c / 0x0f27515a; the round-5 type string (uint8) is gone',
    V.SEL.create === '0x' + fa.methodIdentifiers[V.SIG.create] && V.SEL.create === '0xe689b05c' && V.SEL.setCaps === '0x' + va.methodIdentifiers[V.SIG.setCaps] && V.SEL.setCaps === '0x0f27515a'
    && !/uint128,uint128,uint8,/.test(lire('agent-vault.js').replace(/\/\*[\s\S]*?\*\//g, '')), V.SEL.create + ' ' + V.SEL.setCaps);
  t('(8) R7-1 the CapsSet topic EQUALS the `cast sig-event` vector for the uint16 tuple', V.TOPIC.CapsSet === '0xf56613aff8a97f0b7b4b0cd320720bea5336fce84545929c7fa1ef105c9d9a0b', V.TOPIC.CapsSet);
  t('(8) every selector in the vault AND factory ABI that the module names is the ABI\'s (all ' + Object.keys(V.SIG).length + ' but the 3 ERC-20 ones)', Object.entries(V.SIG).filter(([k]) => !erc20.includes(k)).every(([k, s]) => ids[s] && '0x' + ids[s] === V.SEL[k]));
  /* the limits, re-read from the Solidity source (never trusted from the module) */
  const sol = readFileSync(FORGE + 'contracts/AgentVault.sol', 'utf8');
  const cst = (n) => { const m = new RegExp('constant ' + n + ' = ([0-9_e]+)( days| hours)?;').exec(sol); if (!m) return null; const x = /e/.test(m[1]) ? Number(m[1]) : Number(m[1].replace(/_/g, '')); return x * (m[2] === ' days' ? 86400 : m[2] === ' hours' ? 3600 : 1); };
  const lim = { MIN_COOLDOWN: 60, MAX_COOLDOWN: 604800, MAX_TRADES_PER_DAY: 1440, MAX_SLIPPAGE_BPS: 300, MIN_STOP_LOSS_BPS: 100, MAX_STOP_LOSS_BPS: 2000, MIN_REVERSE_DELAY: 60, MAX_REVERSE_DELAY: 604800,
    MAX_ANCHOR_DRIFT_TICKS: 1000, MIN_TRADE_USDC: 1e6, STOCK_DUST: 1e6, MAX_POOL_FEE_PPM: 10000, DEPTH_TICKS: 100, MIN_DEPTH_USDC: 100e6, MAX_DEPTH_SHARE_BPS: 2500 };
  const ecarts = Object.entries(lim).filter(([k, v]) => cst(k) !== v || Number(V.LIMITS[k]) !== v).map(([k, v]) => k + ': source ' + cst(k) + ', module ' + V.LIMITS[k] + ', expected ' + v);
  t('(8) R7-1 LIMITS EQUAL the constants of AgentVault.sol library Limits (15 values; cooldown 60 s, reversal 60 s, 1440 trades a day, pool fee ceiling 1 %)', ecarts.length === 0 && Object.keys(V.LIMITS).length === 15, ecarts.join(' | '));
  t('(8) the pool selectors the read route calls are the ones AgentVault.sol calls (slot0 0x3850c7bd, fee 0xddca3f43, liquidity 0x1a686502: `cast sig` vectors)',
    V.POOL_SEL.slot0 === '0x3850c7bd' && V.POOL_SEL.fee === '0xddca3f43' && V.POOL_SEL.liquidity === '0x1a686502' && Object.values(V.POOL_SEL).every((s) => sol.includes('abi.encodeWithSelector(' + s + ')')) && V.SEL.poolOf === '0x' + fa.methodIdentifiers['poolOf(address)']);
} else t('(8) forge ABI not found: signatures NOT checked against the ABI', false);
{
  /* a ROUND-7 state(), encoded by `cast abi-encode "f((uint8,(uint128,uint128,uint16,uint16,uint16,uint32,uint32),address,uint256,uint256,uint256,bool,uint256,
   *   int24,uint64,uint8,uint16,uint256,uint64,uint64,uint64,bool,int24,bool,int24))"` (an encoder that is not this repo's): tradesPerDay 1440 and
   *   tradesToday 1000 do not fit the old uint8, cooldown and reverseDelay are the 60 s floors. */
  const R7 = '0x00000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000001c9c380000000000000000000000000000000000000000000000000000000007735940000000000000000000000000000000000000000000000000000000000000005a000000000000000000000000000000000000000000000000000000000000001f4000000000000000000000000000000000000000000000000000000000000012c000000000000000000000000000000000000000000000000000000000000003c000000000000000000000000000000000000000000000000000000000000003c00000000000000000000000000000000000000000000000000000000000000aa00000000000000000000000000000000000000000000000000000000773594000000000000000000000000000000000000000000000000000000000059682f0000000000000000000000000000000000000000000000000000000000075bcd15000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000769cfd80ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffcf3f000000000000000000000000000000000000000000000000000000006afd86c0000000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000003e800000000000000000000000000000000000000000000000000000000ab9e42a0000000000000000000000000000000000000000000000000000000006afd86fc0000000000000000000000000000000000000000000000000000000000010001000000000000000000000000000000000000000000000000000000006afd86fc0000000000000000000000000000000000000000000000000000000000000001ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffcf4a0000000000000000000000000000000000000000000000000000000000000001ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffd120';
  const s = V.decodeState(R7);
  const attendu = { status: 1, perTradeUsdc: 30000000n, volume24hUsdc: 2000000000n, tradesPerDay: 1440, stopLossBps: 500, slippageBps: 300, cooldown: 60, reverseDelay: 60, keeper: '0x' + '0'.repeat(38) + 'aa', base: 2000000000n,
    usdcBalance: 1500000000n, stockBalance: 123456789n, priced: true, valueAtTwap: 1990000000n, twapTick: -12481, lastTradeAt: 1795000000n, lastDir: 2, tradesToday: 1000, volume24h: 2879275680n, nextTradeAt: 1795000060n,
    tradeCount: 65537n, nextReverseAt: 1795000060n, longPriced: true, longTwapTick: -12470, anchored: true, anchorTick: -12000 };
  const lu = { status: s.status, ...s.caps, keeper: s.keeper, base: s.base, usdcBalance: s.usdcBalance, stockBalance: s.stockBalance, priced: s.priced, valueAtTwap: s.valueAtTwap, twapTick: s.twapTick, lastTradeAt: s.lastTradeAt,
    lastDir: s.lastDir, tradesToday: s.tradesToday, volume24h: s.volume24h, nextTradeAt: s.nextTradeAt, tradeCount: s.tradeCount, nextReverseAt: s.nextReverseAt, longPriced: s.longPriced, longTwapTick: s.longTwapTick, anchored: s.anchored, anchorTick: s.anchorTick };
  const diff = Object.keys(attendu).filter((k) => lu[k] !== attendu[k]);
  t('(8) R7-1 a round-7 state() encoded by `cast` decodes field for field (26 words; tradesPerDay 1440, tradesToday 1000, cooldown 60, reverseDelay 60)', (R7.length - 2) / 64 === V.STATE_WORDS && diff.length === 0 && Object.keys(attendu).length === 26, diff.join(','));
  const c7 = { perTradeUsdc: 30000000n, volume24hUsdc: 2000000000n, tradesPerDay: 1440, stopLossBps: 500, slippageBps: 300, cooldown: 60, reverseDelay: 60 };
  t('(8) R7-1 setCaps / create calldata carry those caps as the 7 words `cast` encoded (words 1-7 of that state), after the round-7 selector',
    V.calldata.setCaps(c7) === '0x0f27515a' + R7.slice(2 + 64, 2 + 64 * 8) && V.calldata.create(D.AGENT_VAULT_STOCKS[0], 10, c7).endsWith(R7.slice(2 + 64, 2 + 64 * 8)) && V.calldata.create(D.AGENT_VAULT_STOCKS[0], 10, c7).length === 10 + 64 * 9);
  const refuse = (x) => { try { V.calldata.setCaps({ ...c7, ...x }); return false; } catch (_) { return true; } };
  t('(8) a caps value that does not fit its type is refused before any calldata exists (tradesPerDay 65536, cooldown 2^32, a negative)', refuse({ tradesPerDay: 65536 }) && refuse({ cooldown: 2 ** 32 }) && refuse({ slippageBps: -1 }) && !refuse({ tradesPerDay: 65535 }));
  const ev = V.decodeLog({ address: adr(0xcafe), topics: [V.TOPIC.CapsSet], data: '0x' + R7.slice(2 + 64, 2 + 64 * 8), blockNumber: '0x1', logIndex: '0x0', transactionHash: '0x' + '00'.repeat(32) });
  t('(8) R7-1 a CapsSet event with those words decodes (tradesPerDay 1440, cooldown 60, reverseDelay 60)', !!ev && ev.name === 'CapsSet' && ev.caps.tradesPerDay === 1440 && ev.caps.cooldown === 60 && ev.caps.reverseDelay === 60 && ev.caps.perTradeUsdc === 30000000n);
}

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
    if (m === 'eth_blockNumber') return c.tete || '0x64';
    if (m === 'eth_getBalance') return '0x' + c.eth.toString(16);
    if (m === 'eth_getLogs') {
      const q = p[0];
      if (q.address === F) return [{ address: F, topics: [V.TOPIC.VaultCreated, '0x' + wa(OWNER), '0x' + wa(STOCK)], data: '0x' + wa(VA) + wa(POOL), blockNumber: '0x10', logIndex: '0x0', transactionHash: '0x' + '01'.repeat(32) }];
      return c.logsVault || [];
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
    /* 2026-11-22 (one panel): the two withdrawals the note is about (USDC only, stock only) are under "More actions"; the note is right after THEM. Withdraw all stays in view, outside the fold */
    && html.indexOf('id="vRetraitNote"') > html.indexOf('id="vRetirerStock"') && html.indexOf('id="vRetirerStock"') > html.indexOf('id="vRetirerUsdc"') && html.indexOf('id="vRetraitNote"') - html.indexOf('id="vRetirerStock"') < 200
    && html.indexOf('id="vRetirerTout"') > 0 && html.indexOf('id="vRetirerTout"') < html.indexOf('<details id="plus">') && html.indexOf('id="vRetirerUsdc"') > html.indexOf('<details id="plus">'));
  t('(7) P3 (round 7 text): the limit "stop <= 20 %" and the three "does not cover" lines; the 6-hour reversal is no longer stated as a limit of the vault (its floor is 60 s), and nothing says "hourly"',
    /at most 20 %/.test(V.COPY.limits) && !/6 hours|always at least/.test(V.COPY.limits) && V.COPY.notCovered.length === 4 && /about 3 to 5\.5 h/.test(V.COPY.notCovered[3]) && /can never withdraw, and no AI/.test(V.COPY.server) && !/picks when and how much/.test(V.COPY.server) && pg.includes('our server applies your signed rules at the pace you set (it can never withdraw)') && /does not sell/.test(V.COPY.notCovered[0]) && !/hourly|each hour/.test(JSON.stringify(V.COPY) + pg.split('\n').filter((l) => !/^\s*(\/\*|\*)/.test(l)).join('\n')));
  t('(7) only the owner can withdraw, even paused or with the server down; R5-2 said next to deposit', /Only you can withdraw/.test(V.COPY.ownerOnly) && /paused/.test(V.COPY.ownerOnly) && /down/.test(V.COPY.ownerOnly) && /counts toward your loss limit/.test(V.COPY.ratchet) && /say\('vRatchet', COPY\.ratchet\)/.test(pg) && html.indexOf('id="vRatchet"') > html.indexOf('id="vDeposer"'));
  const textes = JSON.stringify(V.COPY) + pg.split('\n').filter((l) => !/^\s*(\/\*|\*)/.test(l)).join('\n') + html.slice(html.indexOf('id="vault"'), html.indexOf('Its decisions'));
  { const m = textes.replace(/\/\*[\s\S]*?\*\//g, '').match(/.{0,40}\breal\b.{0,20}/gi); if (m) console.log('      "real" found: ' + JSON.stringify(m)); }
  const carte = html.slice(html.indexOf('id="vault"'), html.indexOf('Its decisions')).replace(/<[^>]*>/g, ' ');
  t('(7) never "real" (nor "real money") in the copy, the card or the page\'s strings; never "keeper" in the copy or the card', !/\breal\b/i.test(textes.replace(/\/\*[\s\S]*?\*\//g, '')) && !/keeper/i.test(JSON.stringify(V.COPY) + carte));
  /* 2026-11-23 (Phil, mission UX #5): the vault's sentences, placed where they are needed. IN VIEW in the last step (Review & start, before
   *   the ONE Start) — the loss sentence (SPEC 11.1), the restart warning (P5), why a limit or a Start is refused; IN VIEW on the dashboard
   *   — the price alert; FOLDED under "Details", word for word — the intro, the server line, the P7 pace sentence, the owner-only sentence,
   *   the limits line, the pace rule, the three "does not cover" lines; under "More", next to the buttons they are about — the Deposit
   *   sentence (ratchet) and the withdraw note. Every one is still filled from COPY. */
  const sect = (a) => html.slice(html.indexOf(a), html.indexOf('</section>', html.indexOf(a)));
  const revue = html.slice(html.indexOf('<div class="etape" id="etape4"'), html.indexOf('</section>', html.indexOf('<div class="etape" id="etape4"')));
  const tableauH = sect('<section class="carte" id="tableau"');
  const details = html.slice(html.indexOf('<details class="carte" id="details">'), html.indexOf('<details class="carte" id="commentCaMarche">'));
  t('(7) the loss sentence, the restart warning and why a limit or a Start is refused are IN VIEW in the last step, before the ONE Start; the price alert is IN VIEW on the dashboard (none inside a fold)',
    !/<details/.test(revue) && ['vPerte', 'vRestart', 'vCadencePourquoi', 'vStartPourquoi'].every((id) => revue.includes('id="' + id + '"') && revue.indexOf('id="' + id + '"') < revue.indexOf('id="start"'))
    && /<p class="note danger"><b id="vPerte"><\/b><\/p>/.test(revue) && tableauH.includes('id="vAlerte"') && tableauH.indexOf('id="vAlerte"') < tableauH.indexOf('<details') && /say\('vPerte', COPY\.loss\)/.test(pg));
  t('(7) under "Details": the intro, the server line, the pace sentence, the owner-only sentence, the limits line, the pace rule and the three "does not cover" lines, still filled from COPY (nothing a review required is gone from the page)',
    ['vIntro', 'vServeur', 'vCadence', 'vRapideDit', 'vDepuis', 'vProprio', 'vLimitesVault', 'vLimites', 'vCadenceDefaut', 'vNonCouvert'].every((id) => details.includes('id="' + id + '"')) && /<summary>Details<\/summary>/.test(details)
    && /say\('vLimites', COPY\.limits\)/.test(pg) && /say\('vCadenceDefaut', COPY\.cadenceDefault\)/.test(pg) && /for \(const l of COPY\.notCovered\)/.test(pg)
    && /say\('vProprio', COPY\.ownerOnly\)/.test(pg) && /say\('vRestart', COPY\.restart \+/.test(pg) && /COPY\.priceAlert\.replace/.test(pg) && /say\('vCadence', cad\.p7 \? cadenceSentence\(cad\.p7\) : ''\)/.test(pg)
    && ['vIntro', 'vServeur', 'vPerte', 'vLimites', 'vProprio', 'vRatchet', 'vRetraitNote', 'vCadenceDefaut', 'vNonCouvert', 'vCadence', 'vCadencePourquoi', 'vAlerte', 'vRestart', 'vStartPourquoi', 'vDepuis', 'vEtat', 'vSession'].every((id) => (html.match(new RegExp('id="' + id + '"', 'g')) || []).length === 1));
  /* the stop-loss and the pace come from the page's ONE grid (agent-vault.js capsFromPanel, pure) */
  const champ = (id) => Number((new RegExp('<input type="number" id="' + id + '"[^>]*value="([^"]*)"').exec(html) || [])[1]);
  const defaut = V.capsFromPanel({ budget: champ('budget'), perTrade: champ('cap'), tradesPerDay: champ('day'), volume24h: champ('vol'), stopLossPct: champ('loss'), paceMin: champ('pace'), slippagePct: champ('vcSlip'), reverseDelay: champ('vcInverse'), refUsdc: BigInt(champ('budget')) * 1000000n });
  t('(7) the page\'s own default fields give a vault that STARTS at the conservative pace: 3600 s between trades, at most 24 trades a day, not a fast pace, a stop-loss within 20 % — and (2026-11-23, Buy and hold) 300 s between a buy and a sell',
    defaut.caps.cooldown === 3600 && defaut.caps.reverseDelay === V.HOLD_CADENCE.reverseDelay && V.HOLD_CADENCE.reverseDelay === 300 && defaut.caps.tradesPerDay <= V.CADENCE_DEFAULT.tradesPerDay && defaut.fast === false && defaut.caps.stopLossBps <= V.LIMITS.MAX_STOP_LOSS_BPS && defaut.said.length === 0
    && /id="pace" min="1" max="60" step="1" value="60"/.test(html) && /id="vcInverse" min="60" max="604800" step="1" value="300"/.test(html)
    && V.CADENCE_DEFAULT.cooldown === 3600 && V.CADENCE_DEFAULT.reverseDelay === 21600 && V.CADENCE_DEFAULT.tradesPerDay === 24, JSON.stringify(defaut.caps, (k, v) => (typeof v === 'bigint' ? String(v) : v)));
  {
    const P = (x = {}) => V.capsFromPanel({ budget: 10, perTrade: 3, tradesPerDay: 200, volume24h: 20, stopLossPct: 30, paceMin: 5, slippagePct: 1, reverseDelay: 21600, refUsdc: 10000000n, ...x });
    const a = P();
    t('(7) ONE grid feeds the vault: per trade 3, 200 a day, 5 minutes -> 300 s, slippage 1 % -> 100, 21600 s kept; the deposit is the budget (10 USDC)',
      a.caps.perTradeUsdc === 3000000n && a.caps.tradesPerDay === 200 && a.caps.cooldown === 300 && a.caps.slippageBps === 100 && a.caps.reverseDelay === 21600 && a.deposit === 10000000n && a.fast === true);
    t('(7) the two contract rules are applied AND said: a stop of 30 % becomes 20 % (the most a vault allows); at a pace under one hour the 24 h volume (20) becomes the deposit (10)',
      a.caps.stopLossBps === 2000 && a.caps.volume24hUsdc === 10000000n && a.said.length === 2 && a.said[0] === V.COPY.fromAboveStop && a.said[1] === 'Its 24 h volume is $10, your deposit: a pace under one hour needs it.');
    const b = P({ paceMin: 60, stopLossPct: 15 });
    t('(7) at one trade an hour and a stop within 20 %, nothing is changed and nothing is said: the vault gets the grid\'s numbers as they are', b.caps.cooldown === 3600 && b.caps.volume24hUsdc === 20000000n && b.caps.stopLossBps === 1500 && b.said.length === 0 && b.fast === false);
    const c = P({ refUsdc: 99370000n, volume24h: 500, budget: 10 });
    t('(7) on a vault that already has a reference ($99.37), the fast-pace volume is held to THAT reference, to the cent (never rounded above it)', c.caps.volume24hUsdc === 99370000n && /\$99\.37/.test(c.said.join(' ')));
    const d = P({ paceMin: NaN }), e = P({ perTrade: NaN }), g = P({ paceMin: 0 }), h = P({ budget: NaN });
    t('(7) nothing is clamped to a contract floor: an empty pace gives no pace (NaN, refused by checkCadence), 0 minutes gives 0 s (refused), an empty amount gives no limits at all; an empty budget gives no deposit',
      Number.isNaN(d.caps.cooldown) && d.fast === false && e.caps === null && g.caps.cooldown === 0 && h.deposit === null
      && V.checkCadence({ caps: d.caps, baseUsdc: 10000000n, depthUsdc: 1000000000n, fastAllowed: d.fast }).ok === false && V.checkCadence({ caps: g.caps, baseUsdc: 10000000n, depthUsdc: 1000000000n, fastAllowed: g.fast }).ok === false);
    t('(7) the limits in plain words (what a vault holds, what the page would sign), and the comparison of two sets of limits',
      V.capsSentence(b.caps) === '$3 a trade, $20 in 24 hours, 200 trades a day, stop at a loss of 15 %, at least 60 minutes between two trades and 6 hours between a buy and a sell, 1 % price slippage'
      && V.sameCaps(b.caps, { ...b.caps }) === true && V.sameCaps(b.caps, { ...b.caps, cooldown: 300 }) === false && V.sameCaps(b.caps, { ...b.caps, perTradeUsdc: 4000000n }) === false && V.sameCaps(b.caps, null) === false, V.capsSentence(b.caps));
  }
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
  /* 2026-11-22 (one panel): the same condition, in monterModes() — executed above, (1): NVDAc is not mounted */
  t('(9) the vault mode is only for the 8 admitted stocks (the page checks the record\'s list before loading)', /if \(MODE_ACTION && D\.AGENT_VAULT_STOCKS\.includes\(BLOC\)\) \{/.test(js)
    && js.indexOf('if (MODE_ACTION && D.AGENT_VAULT_STOCKS.includes(BLOC)) {') < js.indexOf("await import('./agent-vault-page.js')") && js.indexOf('if (D.AGENT_VAULT_FACTORY) {') < js.indexOf('if (MODE_ACTION && D.AGENT_VAULT_STOCKS.includes(BLOC)) {'));
  t('(9) the server read route refuses a stock outside the admitted list', /!AGENT_VAULT_STOCKS\.includes\(stock\)/.test(srv));
}

/* ═════ (10) ROUND 7: the cadence (SPEC 11.3 P7, 11.4; REVIEW7 R7-1, R7-2, R7-3, R7-5) ═════ */
{
  const pres = (a, b, e = 5e-6) => Math.abs(a - b) <= e;
  /* F, by hand: 1.0001^1001 = 1.105276 (exp(1001 x ln 1.0001)) */
  const facteur = (fee, slip) => Math.exp(1001 * Math.log(1.0001)) - (1 - fee) * (1 - slip);
  const f1 = V.lossFactor({ feePpm: 500, slippageBps: 100 }), f3 = V.lossFactor({ feePpm: 500, slippageBps: 300 }), fMax = V.lossFactor({ feePpm: 10000, slippageBps: 300 }), fNon = V.lossFactor({ feePpm: null, slippageBps: 300 });
  t('(10) R7-2 F = 1.0001^1001 - (1 - fee)(1 - slippage): 11.58 % at fee 0.05 % / slippage 1 %, 13.58 % at 3 %, and the hard maximum 14.50 % at the 1 % fee ceiling',
    pres(f1.F, facteur(0.0005, 0.01), 1e-12) &&(f1.F * 100).toFixed(2) === '11.58' && (f3.F * 100).toFixed(2) === '13.58' && (fMax.F * 100).toFixed(2) === '14.50', [f1.F, f3.F, fMax.F].join(' '));
  t('(10) R7-2 a pool fee that was not read, is not a number, or is above the 1 % ceiling: the CEILING is used and said (feeRead false), never a remembered 0.05 %',
    fNon.F === fMax.F && fNon.feeRead === false && fNon.feePpm === 10000 && V.lossFactor({ feePpm: 'x', slippageBps: 300 }).F === fMax.F && V.lossFactor({ feePpm: 10001, slippageBps: 300 }).feeRead === false && V.lossFactor({ feePpm: undefined, slippageBps: 300 }).feeRead === false
    && f3.feeRead === true && V.lossFactor({ feePpm: 0, slippageBps: 300 }).feeRead === true);
  const caps = (x = {}) => ({ perTradeUsdc: 30000000n, volume24hUsdc: 2000000000n, tradesPerDay: 1440, stopLossBps: 500, slippageBps: 300, cooldown: 60, reverseDelay: 60, ...x });
  const B = 2000000000n;
  const p25 = V.cadenceP7({ baseUsdc: B, caps: caps(), feePpm: 500 }), p23 = V.cadenceP7({ baseUsdc: B, caps: caps(), feePpm: null });
  t('(10) R7-2 the speed floor for a 5 % stop at 2000 / 30 / slippage 3 %: 25 trades at fee 0.05 % (REVIEW7 measured 30), 23 at the 1 % ceiling; T = 60 s x (trades - 1)',
    p25.floorTrades === 25 && p25.T === 24 * 60 && p23.floorTrades === 23 && p23.T === 22 * 60 && p23.feeRead === false, JSON.stringify([p25, p23]));
  const p29 = V.cadenceP7({ baseUsdc: B, caps: caps({ slippageBps: 100 }), feePpm: 500 }), p116 = V.cadenceP7({ baseUsdc: B, caps: caps({ slippageBps: 100, stopLossBps: 2000 }), feePpm: 500 });
  t('(10) SPEC 11.4\'s own numbers: slippage 1 %, 29 trades for a 5 % stop (28 min at 60 s), 116 for a 20 % stop (1 h 55 min)', p29.floorTrades === 29 && p29.T === 28 * 60 && p116.floorTrades === 116 && p116.T === 115 * 60);
  t('(10) L = min(base x stop + perTrade x F, volume24h x F): 104.07 USDC with the volume open to the whole base x F, 81.46 with a 600 USDC volume limit (SPEC 11.4 measured table: 104.072826, 81.456545)',
    pres(p25.L, 104.072826, 5e-6) && pres(V.cadenceP7({ baseUsdc: B, caps: caps({ volume24hUsdc: 600000000n }), feePpm: 500 }).L, 81.456545, 5e-6), String(p25.L));
  const def = V.cadenceP7({ baseUsdc: B, caps: caps({ ...V.CADENCE_DEFAULT, slippageBps: 100 }), feePpm: 500 });
  t('(10) N = min(tradesPerDay, 86400 / cooldown): 24 at the default pace, 1440 at 60 s, 100 when the day limit is 100; at the default pace the 5 % stop is at least 28 hours away', def.N === 24 && p25.N === 1440 && V.cadenceP7({ baseUsdc: B, caps: caps({ tradesPerDay: 100 }), feePpm: 500 }).N === 100
    && V.cadenceP7({ baseUsdc: B, caps: caps({ cooldown: 7200, tradesPerDay: 24 }), feePpm: 500 }).N === 12 && def.T === 28 * 3600);
  const ph = V.cadenceSentence(p25), phNon = V.cadenceSentence(p23), phVide = V.cadenceSentence(V.cadenceP7({ baseUsdc: 0n, caps: caps(), feePpm: 500 }));
  t('(10) the P7 sentence with the owner\'s numbers: N, "no sooner than 24 minutes", "$104.07 in any 24 hours", and the fee it was computed with (read: 0.05 %; not read: the 1 % ceiling)',
    ph === 'Up to 1440 trades a day. Your loss limit does not change: your stop-loss plus about one trade. A faster pace only changes how quickly that limit can be reached if our server misbehaves: no sooner than 24 minutes, and no more than $104.07 in any 24 hours. Computed with the pool fee read now (0.05 %).'
    && /no sooner than 22 minutes, and no more than \$104\.35 in any 24 hours\. The pool fee was not read: computed with the highest fee the vault accepts \(1 %\)\.$/.test(phNon), ph + ' // ' + phNon);
  t('(10) with no amount known yet the sentence gives N and asks for the deposit, it invents no time and no dollar figure', /^Up to 1440 trades a day\./.test(phVide) && /Enter the amount you will deposit/.test(phVide) && !/\$|no sooner/.test(phVide));
  {
    const spec = existsSync(FORGE + 'SPEC.md') ? readFileSync(FORGE + 'SPEC.md', 'utf8').replace(/\s*\r?\n\s*/g, ' ') : '';
    const p7 = (/P7\. .*?filled in: "([^"]+)"/.exec(spec.slice(spec.indexOf('### 11.3'))) || [])[1] || '';
    const gabarit = p7.replace('Up to N trades', 'Up to 1440 trades').replace('no sooner than T', 'no sooner than 24 minutes').replace('no more than L in', 'no more than $104.07 in');
    t('(10) that sentence is SPEC P7\'s, verbatim around the three numbers (and SPEC P7 says "our server", never "keeper", on screen)', !!p7 && ph.startsWith(gabarit) && !/keeper/i.test(p7), p7);
  }
  /* the rules */
  const DEPTH = 297110914n; /* AAPLc, REVIEW7 probe */
  const ck = (c, o = {}) => V.checkCadence({ caps: c, baseUsdc: B, depthUsdc: DEPTH, fastAllowed: false, ...o });
  const lent = caps({ ...V.CADENCE_DEFAULT, perTradeUsdc: 5000000n });
  t('(10) the default pace (3600 s, 21600 s, 24 a day) is offered without any tick, whatever the 24 h volume limit', ck(lent).ok === true && ck(lent).fast === false && ck(caps({ ...V.CADENCE_DEFAULT, perTradeUsdc: 5000000n, volume24hUsdc: 10n ** 13n })).ok === true);
  const rapide = caps({ perTradeUsdc: 5000000n, cooldown: 60 });
  t('(10) P7: a pace faster than one trade an hour is REFUSED without the owner\'s explicit tick (3599 s too); 3600 s is not fast',
    !ck(rapide).ok && /explicit choice/.test(ck(rapide).why.join()) && !ck(caps({ perTradeUsdc: 5000000n, cooldown: 3599 })).ok && ck(caps({ perTradeUsdc: 5000000n, cooldown: 3600, tradesPerDay: 24 })).ok && ck(rapide).fast === true);
  t('(10) P7: ticked, a fast pace is still REFUSED with a 24 h volume limit above the base (base + 1 unit, 10 x base, the uint128 maximum): never an open volume',
    [B + 1n, B * 10n, (1n << 128n) - 1n].every((v) => { const r = ck(caps({ perTradeUsdc: 5000000n, volume24hUsdc: v }), { fastAllowed: true }); return !r.ok && /24 h volume limit must be at most/.test(r.why.join()); }));
  t('(10) P7: ticked, with the 24 h volume limit at or under the base: offered', ck(caps({ perTradeUsdc: 5000000n, volume24hUsdc: B }), { fastAllowed: true }).ok === true && ck(caps({ perTradeUsdc: 5000000n, volume24hUsdc: 600000000n }), { fastAllowed: true }).ok === true);
  t('(10) P7: a fast pace with no amount known (base 0) is refused: the volume limit has nothing to be set against', (() => { const r = ck(caps({ perTradeUsdc: 5000000n, volume24hUsdc: 5000000n }), { fastAllowed: true, baseUsdc: 0n }); return !r.ok && /enter your deposit first/.test(r.why.join()); })());
  t('(10) outside the contract\'s limits = refused with the reason, never clamped: cooldown 59 / 604801 / 60.5 / NaN, reversal 59, 0 or 1441 trades a day, stop 0.5 % / 21 %, slippage 0 / 3.01 %, volume under Max per trade, under 1 USDC',
    [{ cooldown: 59 }, { cooldown: 604801 }, { cooldown: 60.5 }, { cooldown: NaN }, { reverseDelay: 59 }, { tradesPerDay: 0 }, { tradesPerDay: 1441 }, { stopLossBps: 50 }, { stopLossBps: 2100 }, { slippageBps: 0 }, { slippageBps: 301 },
      { volume24hUsdc: 4000000n }, { perTradeUsdc: 999999n }].every((x) => ck({ ...lent, ...x }, { fastAllowed: true }).ok === false)
    && ck({ ...lent, cooldown: 60, reverseDelay: 60, tradesPerDay: 1440, volume24hUsdc: B }, { fastAllowed: true }).ok === true && ck({ ...lent, cooldown: 604800, reverseDelay: 604800 }).ok === true);
  /* R7-5: Max per trade against the pool's depth */
  const sondes = [[31677226538n, -12533, 297110914n], [477682143169n, -9349, 3820975360n], [24633310007n, -10102, 204601292n], [30316802957n, -17471, 363979398n], [75791038040n, 1975, 344165904n],
    [19235681768n, -18880, 247796690n], [27010543774n, -2648, 154548739n], [20273468376n, -12753, 192254498n]];
  const pires = sondes.map(([L, tk, d]) => Math.abs(Number(V.poolDepthUsdc(L, tk) - d)) / Number(d));
  t('(10) R7-5 the depth the page computes = the contract\'s own measure on the 8 admitted pools as REVIEW7 read them (fork block 60805497), each within 0.01 %', pires.every((e) => e < 1e-4), pires.map((e) => e.toExponential(1)).join(' '));
  t('(10) R7-5 the page keeps Max per trade at 10 % of that depth, 2.5 times under the contract\'s 25 % (PoolShareCap)', V.PAGE_DEPTH_SHARE_BPS === 1000 && V.PAGE_DEPTH_SHARE_BPS * 2.5 === V.LIMITS.MAX_DEPTH_SHARE_BPS && V.maxPerTradeForDepth(154548739n) === 15454873n && V.maxPerTradeForDepth(null) === null);
  t('(10) R7-5 on the thinnest pool (SPCXc, depth 154.55 USDC) the 30 USDC per trade REVIEW7 saw refused on chain is refused by the page, with the figure to use; 15 USDC is offered; at exactly the limit offered, one unit above refused',
    (() => { const r = ck({ ...lent, perTradeUsdc: 30000000n }, { depthUsdc: 154548739n }); return !r.ok && /lower it to \$15\.45 or less/.test(r.why.join()); })() && ck({ ...lent, perTradeUsdc: 15000000n }, { depthUsdc: 154548739n }).ok
    && ck({ ...lent, perTradeUsdc: 15454873n }, { depthUsdc: 154548739n }).ok && !ck({ ...lent, perTradeUsdc: 15454874n }, { depthUsdc: 154548739n }).ok);
  t('(10) R7-5 a depth that was not read: no limits are offered (refused, said), never assumed deep', (() => { const r = ck(lent, { depthUsdc: null }); return !r.ok && /depth could not be read/.test(r.why.join()); })() && V.poolDepthUsdc(0n, -100) === null && V.poolDepthUsdc('zz', 1) === null && V.poolDepthUsdc(5n, NaN) === null);
  /* R7-3: the anchor flag */
  const sA = (x) => V.decodeState(etatMot(x));
  t('(10) R7-3 flag when either TWAP of a Running vault is more than 500 ticks from its anchor (501 yes, 500 no; the 6 h one alone counts; not Running or not anchored: no flag)',
    V.ANCHOR_ALERT_TICKS === 500 && V.anchorAlert(sA({ twap: -12481 + 501 })).alert === true && V.anchorAlert(sA({ twap: -12481 + 501 })).ticks === 501 && V.anchorAlert(sA({ twap: -12481 + 500 })).alert === false
    && V.anchorAlert(sA({ long: -12481 - 600 })).alert === true && V.anchorAlert(sA({ twap: -11000, status: 2 })).alert === false && V.anchorAlert(sA({ twap: -11000, anchored: 0 })).alert === false
    && V.anchorAlert(sA({ twap: 0, priced: 0, long: -12481 })).alert === false && V.anchorAlert(null).alert === false);

  /* ── the page, EXECUTED in a fake DOM (no browser, no wallet: a fake provider that counts what it is asked to sign) ── */
  const { monterVault } = await import('./agent-vault-page.js');
  const TS = POOLS_ACTIONS_AERODROME.get(STOCK).tickSpacing;
  const poolBrut = { pool: POOL, poolFee: '0x' + w(500), poolLiquidity: '0x' + w(31677226538n), poolSlot0: '0x' + w(1) + w(-12533) + w(0) + w(2400) };
  /* 2026-11-22 — ONE PANEL: the vault has no fields of its own but its two advanced settings; its limits are the page's ONE grid
   *   (budget, cap, day, vol, loss, pace), read as typed. The cases below were written for a stop of 10 %: they say so in the grid
   *   (loss = 10), as an owner would. `risque`: the page's ONE risk box, ticked for the 24/7 sentence. `surEnvoi`: what the chain
   *   becomes after a transaction is mined (the next read of the vault answers `etat.lu`). */
  /* 2026-11-23: the stop must be 3 points over the sell-loss: a 10 % stop goes with a 7 % sell-loss here (the 11b pages use an 11 % stop and the panel's 8 %) */
  async function page(lu, { champs = { loss: 10, sellLoss: 7 }, risque = false, surEnvoi = null } = {}) {
    const etat = { lu, risque }; let peintsPage = 0;
    const els = new Map();
    const $ = (id) => { if (!els.has(id)) els.set(id, { id, value: '', textContent: '', hidden: false, disabled: false, checked: false, l: {}, onclick: null, addEventListener(ty, f) { (this.l[ty] = this.l[ty] || []).push(f); }, append() {} }); return els.get(id); };
    for (const m of html.matchAll(/<input type="number" id="(\w+)"[^>]*value="([^"]*)"/g)) $(m[1]).value = m[2];
    for (const m of html.matchAll(/<(?:p|div)[^>]*id="(\w+)"[^>]*\shidden>/g)) $(m[1]).hidden = true;
    for (const [k, v] of Object.entries(champs)) $(k).value = String(v);
    const envois = [];
    /* 2026-11-23: the owner's wallet also signs the sell rules (personal_sign: a message, NOT a transaction — never in `envois`), and the
     *   page posts them to /api/agent-vault/strategy; `ordre` records both kinds of request in the order they came */
    const signes = [], ordre = [];
    const eth = { request: async ({ method, params }) => { if (method === 'eth_chainId') return '0x2105'; if (method === 'personal_sign') { signes.push(params); ordre.push('sign'); return '0x' + '11'.repeat(64) + '1b'; } if (method === 'eth_sendTransaction') { envois.push(params[0]); ordre.push(params[0].data.slice(0, 10)); if (surEnvoi) surEnvoi(params[0], etat, envois.length); return '0x' + 'ab'.repeat(32); } if (method === 'eth_getTransactionReceipt') return { status: '0x1' };
      /* 2026-11-23 (mission #8): the two chain reads before a create (vaultSurChaine) — the factory's predict(), the code at that address — answered from the chain as it is NOW (etat.lu) */
      if (method === 'eth_call' && params[0].to === F && params[0].data.startsWith(V.SEL.predict)) { ordre.push('predict'); return etat.lu.predict; }
      if (method === 'eth_getCode') { ordre.push('getCode'); return etat.lu.code || '0x'; }
      /* 2026-12-09: the deposit first offers approval + deposit as ONE batch (lot-wallet.js enUnOuEtapes). This wallet answers like a real
       *   wallet without batches (-32601 method not found), so the chain below stays the step-by-step one it checks. */
      if (method === 'wallet_sendCalls') { ordre.push('sendCalls?'); throw Object.assign(new Error('the method wallet_sendCalls does not exist'), { code: -32601 }); }
      throw new Error('unexpected ' + method); } };
    const avant = { doc: globalThis.document, fetch: globalThis.fetch, si: globalThis.setInterval };
    globalThis.document = { createElement: () => ({ textContent: '', className: '', append() {} }), visibilityState: 'visible' };
    globalThis.setInterval = () => 0;
    globalThis.fetch = async (u, o) => ({ json: async () => (String(u) === '/api/agent-vault/strategy' && o && o.method === 'POST' ? (() => { const b = JSON.parse(o.body); const x = V.parseStrategyMessage(b.message); etat.regle = { ...x, message: b.message, signature: b.signature }; ordre.push('post'); return { ok: true, rules: etat.regle }; })()
      : String(u).startsWith('/api/agent-vault/strategy?vault=') ? { ok: true, rules: etat.regle || null }
      : String(u).startsWith('/api/agent-vault/read') ? etat.lu : String(u).startsWith('/api/agent-vault/status') ? { ok: true, keeper: { etat: 'ON', gasBas: false } }
      : String(u).startsWith('/api/actions/reference/') ? { reference: { etat: 'LU', prixUsd: 345.30, fraicheur: 'A_JOUR' } } : { ok: false }) });
    const v = monterVault({ $, stock: STOCK, sym: 'AAPLc', pool: POOL, tickSpacing: TS, factory: F, keeperAttendu: MOI, eth: () => eth, connecter: async () => {}, compte: () => USER, note: () => {},
      risque: () => etat.risque, repeindre: () => { peintsPage++; }, attendre: async () => {} });
    await v.lire();
    const saisir = (id, val) => { $(id).value = String(val); for (const f of $(id).l.input || []) f(); };
    /* the page's ONE risk box: agent-page.js calls peindre() when it changes */
    const cocher = (on) => { etat.risque = on; v.peindre(); };
    const clic = async (id) => { if ($(id).disabled) return false; await $(id).onclick(); return true; };
    /* the page's ONE "Start trading" in 24/7 mode: off when the vault says so (etat().autoOff), else the vault's own chain */
    const demarrer = async () => { if (v.etat().autoOff) return false; await v.lancer(); return true; };
    const fin = () => { globalThis.document = avant.doc; globalThis.fetch = avant.fetch; globalThis.setInterval = avant.si; };
    return { $, envois, signes, ordre, saisir, cocher, clic, demarrer, fin, etat, v, peints: () => peintsPage, relire: () => v.lire() };
  }
  const capsDe = (data, depuis) => { const x = data.slice(depuis); return [0, 1, 2, 3, 4, 5, 6].map((k) => BigInt('0x' + x.slice(64 * k, 64 * (k + 1)))); };
  const aucun = { ok: true, ...brut({ code: '0x' }), ownerUsdc: '0x' + w(1000e6), allowance: '0x' + w(0), logs: [], indexAjour: true, ...poolBrut };
  {
    const P = await page(aucun, { risque: true });
    t('(10) page, no vault yet, fields untouched: Create is offered, the P7 sentence shows the fields\' own pace (4 trades a day), nothing is refused',
      P.$('vCreer').disabled === false && P.$('vCadencePourquoi').hidden === true && /^Up to 4 trades a day\. Your loss limit does not change/.test(P.$('vCadence').textContent) && /Computed with the pool fee read now \(0\.05 %\)\.$/.test(P.$('vCadence').textContent), P.$('vCadence').textContent + ' | ' + P.$('vCadencePourquoi').textContent);
    await P.clic('vCreer');
    const d = P.envois.length === 1 ? P.envois[0].data : '', c = d ? capsDe(d, 10 + 128) : [];
    t('(10) R7-1 page: the Create it offers to the wallet is create() of round 7 to the factory, with cooldown 3600 s — NOT the contract\'s 60 s floor — Buy and hold\'s 300 s reversal, and 4 trades a day',
      P.envois.length === 1 && P.envois[0].to === F && d.startsWith('0xe689b05c') && d.length === 10 + 64 * 9 && c[5] === 3600n && c[6] === 300n && c[2] === 4n && c[0] === 5000000n && c[1] === 20000000n && c[3] === 1000n && c[4] === 100n
      && d === V.calldata.create(STOCK, TS, { perTradeUsdc: 5000000n, volume24hUsdc: 20000000n, tradesPerDay: 4, stopLossBps: 1000, slippageBps: 100, cooldown: 3600, reverseDelay: 300 }), d.slice(0, 10) + ' ' + c.join(','));
    P.fin();
  }
  {
    const P = await page(aucun, { risque: true });
    /* 2026-11-22 — ONE PANEL: a pace under one hour is typed in the page's own pace field (minutes): that IS the owner's explicit choice,
     *   and the page says it back (COPY.fastSaid). The volume rule that goes with it is no longer left to a refusal alone: the vault's
     *   24 h volume is HELD to the deposit and that is said; with no deposit to hold it to, it is refused. */
    const lent = P.$('vRapideDit').hidden === true;
    P.saisir('budget', ''); P.saisir('pace', 1);
    const r1 = P.$('vCreer').disabled === true && /enter your deposit first/.test(P.$('vCadencePourquoi').textContent) && P.$('vCadencePourquoi').hidden === false && P.v.etat().autoOff === true;
    const n0 = P.envois.length; await P.clic('vCreer'); await P.$('vCreer').onclick(); await P.demarrer(); await P.v.lancer();
    t('(10) P7 page: one trade a minute with NO deposit typed (nothing to hold the 24 h volume to): Create and Start trading are off, the reason is shown, and even the handlers called directly offer nothing to the wallet', r1 && P.envois.length === n0, P.$('vCadencePourquoi').textContent);
    P.saisir('budget', 10);
    t('(10) P7 page: one trade a minute with a deposit of 10 and a 24 h volume of 20: the vault\'s volume is HELD to the deposit ($10), said in plain words, and the fast pace is said back as the owner\'s choice',
      lent && P.$('vCreer').disabled === false && /24 h volume is \$10, your deposit: a pace under one hour needs it\./.test(P.$('vDepuis').textContent) && P.$('vRapideDit').hidden === false && P.$('vRapideDit').textContent === V.COPY.fastSaid && P.$('vol').value === '20' /* the grid is not rewritten */, P.$('vDepuis').textContent + ' | ' + P.$('vCadencePourquoi').textContent);
    P.saisir('day', 1440);
    /* by hand: base 10, stop 10 % = 1; one trade 5 x 11.5766 % = 0.5788; ceil(1 / 0.5788) = 2 trades -> 60 s x 1; L = min(1.5788, 10 x 0.115766) = 1.16 */
    t('(10) P7 page: with the 24 h volume at the deposit (10): offered, and the sentence carries the owner\'s numbers: 1440 a day, no sooner than 60 seconds, $1.16 in any 24 hours',
      P.$('vCreer').disabled === false && P.$('vCadencePourquoi').hidden === true && /^Up to 1440 trades a day\..* no sooner than 60 seconds, and no more than \$1\.16 in any 24 hours\./.test(P.$('vCadence').textContent), P.$('vCadence').textContent);
    await P.clic('vCreer');
    const c = P.envois.length === 1 ? capsDe(P.envois[0].data, 10 + 128) : [];
    t('(10) P7 page: that explicit fast choice is what is signed (cooldown 60, 1440 a day, volume 10 USDC — the deposit, not the 20 typed)', c[5] === 60n && c[2] === 1440n && c[1] === 10000000n && c[6] === 300n, c.join(','));
    P.saisir('cap', 30); P.saisir('vol', 30); P.saisir('budget', 100);
    t('(10) R7-5 page: Max per trade 30 on a pool of depth 297.11 USDC: refused, "lower it to $29.71 or less"; 29: offered', P.$('vCreer').disabled === true && /lower it to \$29\.71 or less/.test(P.$('vCadencePourquoi').textContent)
      && (P.saisir('cap', 29), P.$('vCreer').disabled === false), P.$('vCadencePourquoi').textContent);
    P.saisir('pace', ''); const vide = P.$('vCreer').disabled === true && P.$('pace').value === '';
    P.saisir('pace', 0); const zero = P.$('vCreer').disabled === true && P.$('pace').value === '0' && /wait between trades must be between 60 seconds and 7 days/.test(P.$('vCadencePourquoi').textContent);
    P.saisir('pace', 1); P.saisir('vcInverse', 59); const bas59 = P.$('vCreer').disabled === true && P.$('vcInverse').value === '59';
    P.saisir('vcInverse', ''); const inverseVide = P.$('vCreer').disabled === true;
    const n1 = P.envois.length; await P.$('vCreer').onclick();
    t('(10) page: an empty pace, a pace of 0, 59 s between a buy and a sell or that field empty are refused, the fields are left as typed (never clamped to 60, never defaulted to the floor), and nothing is offered to the wallet', vide && zero && bas59 && inverseVide && P.envois.length === n1);
    P.fin();
  }
  {
    const P = await page({ ...aucun, poolFee: null }, { risque: true });
    t('(10) R7-2 page: the pool fee not read: the sentence is computed with, and says, the 1 % ceiling', /The pool fee was not read: computed with the highest fee the vault accepts \(1 %\)\.$/.test(P.$('vCadence').textContent), P.$('vCadence').textContent);
    P.fin();
    const P2 = await page({ ...aucun, poolLiquidity: null }, { risque: true });
    const P3 = await page({ ...aucun, pool: adr(0xbad) }, { risque: true });
    t('(10) R7-5 page: the depth not read, or read for another pool than this stock\'s: Create is off and says why; the fee of another pool is not used either',
      P2.$('vCreer').disabled === true && /depth could not be read/.test(P2.$('vCadencePourquoi').textContent) && P3.$('vCreer').disabled === true && /highest fee the vault accepts/.test(P3.$('vCadence').textContent));
    P2.fin(); P3.fin();
  }
  {
    /* an existing vault whose owner chose 120 s: the page shows it, keeps it, and never rewrites it to another pace */
    const VU = V.create2Address(F, V.saltOf(USER, STOCK), ICH);
    const existant = (x = {}) => ({ ok: true, ...brut(), ownerUsdc: '0x' + w(0), allowance: '0x' + w(0), logs: [], indexAjour: true, ...poolBrut, rootAnchor: '0x' + w(-12481),
      state: etatMot({ keeper: MOI, cd: 120, rev: 300, perDay: 720, vol: 20e6, ...x }) });
    /* 2026-11-22 — ONE PANEL: the page's grid is also the browser agent's, so an existing vault's limits are no longer WRITTEN into
     *   fields: they are SAID, read on chain, next to the grid — and the vault KEEPS them until its owner presses Save limits, which
     *   signs the grid's numbers (said beside, before the press). Its two own settings (slippage, buy-sell wait) do go in their fields. */
    const P = await page(existant(), { risque: true });
    const dit = P.$('vLimitesVault').textContent;
    t('(10) page, existing vault at 120 s / 300 s / 720 a day: its OWN limits are said as read on chain (720 a day, 2 minutes between two trades, 5 minutes between a buy and a sell); and (2026-11-23, mission #8: in 24/7 mode the panel IS the vault\'s) the whole grid shows the vault\'s own limits read on chain — 720 a day, a 2-minute pace, its stop — never an old browser agent\'s',
      dit.startsWith('Your vault’s limits now: $5 a trade, $20 in 24 hours, 720 trades a day, stop at a loss of 10 %, at least 2 minutes between two trades and 5 minutes between a buy and a sell, 1 % price slippage.')
      && !/different/.test(dit) && P.$('vcInverse').value === '300' && P.$('vcSlip').value === '1' && P.$('pace').value === '2' && P.$('day').value === '720' && P.$('cap').value === '5' && P.$('vol').value === '20' && P.$('loss').value === '10', dit);
    P.saisir('day', 4); P.saisir('pace', 60);
    const dit2 = P.$('vLimitesVault').textContent;
    t('(10) …and since the grid says something else (4 a day, one trade an hour), the page says the vault KEEPS ITS OWN until Save limits, and what Save limits would write; Start trading on a vault that is trading is off (nothing is re-signed)',
      /The limits above are different \(\$5 a trade, \$20 in 24 hours, 4 trades a day, stop at a loss of 10 %, at least 60 minutes between two trades and 5 minutes between a buy and a sell, 1 % price slippage\): your vault keeps its own until you press Save limits, under More actions\.$/.test(dit2)
      && P.$('vLimitesSauver').disabled === false && P.v.etat().autoOff === true && P.v.etat().existe === true && P.v.etat().enCours === true && (await P.demarrer()) === false && P.envois.length === 0, dit2);
    P.saisir('sellLoss', 2);
    P.saisir('loss', 5);
    await P.clic('vLimitesSauver');
    const d = P.envois.length === 1 ? P.envois[0].data : '', c = d ? capsDe(d, 10) : [];
    t('(10) R7-1 page: Save limits signs setCaps() of round 7 on the vault with the numbers the page SAID (the grid: one trade an hour — never a floor —, 4 a day, stop 5 %), and the vault\'s own buy-sell wait KEPT (300 s)',
      P.envois.length === 1 && P.envois[0].to === VU && d.startsWith('0x0f27515a') && d.length === 10 + 64 * 7 && c[5] === 3600n && c[6] === 300n && c[2] === 4n && c[3] === 500n && c[0] === 5000000n && c[1] === 20000000n && c[4] === 100n, d.slice(0, 10) + ' ' + c.join(','));
    P.saisir('vcInverse', 7200);
    await P.relire();
    const garde = P.$('vcInverse').value === '7200';
    P.etat.lu = { ...P.etat.lu, state: etatMot({ keeper: MOI, cd: 900, rev: 900, perDay: 96, vol: 20e6 }) };
    await P.relire();
    t('(10) page: a refresh does not erase what the owner is typing; when the vault\'s limits CHANGE on chain, what the page says of them follows (15 minutes, 96 a day) and its buy-sell wait field follows (900 s); (mission #8) the grid follows the vault\'s new limits too (15-minute pace, 96 a day, its 10 % stop)',
      garde && P.$('vcInverse').value === '900' && /96 trades a day, stop at a loss of 10 %, at least 15 minutes between two trades and 15 minutes between a buy and a sell/.test(P.$('vLimitesVault').textContent) && P.$('pace').value === '15' && P.$('day').value === '96' && P.$('loss').value === '10', P.$('vLimitesVault').textContent);
    const meme = await page(existant({ cd: 3600, rev: 21600, perDay: 4 }), { risque: true });
    t('(10) page: a vault whose limits ARE the grid\'s: its limits are said, and no "different" sentence', /^Your vault’s limits now: .* 1 % price slippage\.$/.test(meme.$('vLimitesVault').textContent) && !/different/.test(meme.$('vLimitesVault').textContent), meme.$('vLimitesVault').textContent);
    meme.fin();
    P.fin();
    const P0 = await page(existant(), { risque: true });
    t('(10) R7-3 page: no flag while the pool price is at the reference', P0.$('vAlerte').hidden === true && P0.$('vAlerte').textContent === '');
    P0.fin();
    const PA = await page(existant({ twap: -12481 + 600 }), { risque: true });
    t('(10) R7-3 page: a trading vault whose pool price is 600 ticks from its reference shows the flag in plain words (about 6.2 %, the reference in dollars, Pause, withdrawing always works)',
      PA.$('vAlerte').hidden === false && /about 6\.2 % away from your reference price \(\$348\.3\d\)/.test(PA.$('vAlerte').textContent) && /press Pause: withdrawing always works/.test(PA.$('vAlerte').textContent), PA.$('vAlerte').textContent);
    PA.fin();
    const PV = await page(existant({ vol: 200e6 }), { risque: true });
    PV.saisir('pace', 2); PV.saisir('vol', 200);
    const ditV = PV.$('vDepuis').textContent;
    await PV.clic('vLimitesSauver');
    const cV = PV.envois.length === 1 ? capsDe(PV.envois[0].data, 10) : [];
    t('(10) P7 page: on an existing vault (reference $100), a fast pace typed with a 24 h volume of 200: what Save limits signs holds the volume to the vault\'s reference (100 USDC, never 200), and the page said so before the press',
      /24 h volume is \$100, your deposit: a pace under one hour needs it\./.test(ditV) && PV.envois.length === 1 && cV[1] === 100000000n && cV[5] === 120n, ditV + ' | ' + cV.join(','));
    PV.fin();
  }
  const pgCode = pg.replace(/\/\*[\s\S]*?\*\//g, '');
  /* 2026-11-22 — ONE PANEL (owner: "one panel that does all the auto trade"): (11a) the page's ONE grid is what the vault signs, with the
   *   two contract rules applied and said; (11b) the page's ONE "Start trading" runs the vault's chain create -> deposit -> start: each
   *   step only after the vault was READ BACK and accepted, the chain STOPS at the first step not done, with its reason, nothing more sent */
  {
    const P = await page(aucun, { champs: { pace: 5, budget: 10, cap: 3, day: 200, vol: 20, loss: 30 }, risque: true });
    const f = (id) => P.$(id).value;
    t('(11a) the grid is read, never rewritten: the page\'s fields stay as the owner typed them (30 %, 20 USDC, 5 minutes)', f('loss') === '30' && f('vol') === '20' && f('pace') === '5' && f('cap') === '3' && f('day') === '200' && f('budget') === '10' && f('vcInverse') === '300');
    t('(11a) the two contract rules are applied AND said: stop 30 % -> 20 %, a 5-minute pace -> 24 h volume 10 (the deposit), not 20',
      /20 %, the most a vault allows/.test(P.$('vDepuis').textContent) && /24 h volume is \$10, your deposit/.test(P.$('vDepuis').textContent) && P.$('vDepuis').textContent.startsWith(V.COPY.fromAbove) && P.$('vCreer').disabled === false && P.$('vRapideDit').hidden === false, P.$('vDepuis').textContent + ' | ' + P.$('vCadencePourquoi').textContent);
    P.saisir('pace', 30);
    const n0 = P.envois.length; const lance = await P.demarrer();
    const c = P.envois.length === n0 + 1 ? capsDe(P.envois[n0].data, 10 + 128) : [];
    t('(11a) ONE grid feeds the vault: what Start trading offers to the wallet is create() with the GRID\'s numbers — 3 USDC a trade, 200 a day, the pace just typed (30 min -> 1800 s), stop 20 %, volume 10 — and 300 s between a buy and a sell',
      lance === true && c[0] === 3000000n && c[1] === 10000000n && c[2] === 200n && c[3] === 2000n && c[4] === 100n && c[5] === 1800n && c[6] === 300n
      && P.envois[n0].data === V.calldata.create(STOCK, TS, V.capsFromPanel({ budget: 10, perTrade: 3, tradesPerDay: 200, volume24h: 20, stopLossPct: 30, paceMin: 30, slippagePct: 1, reverseDelay: 300, refUsdc: 10000000n }).caps), c.join(','));
    t('(11b) Start trading on no vault: ONE transaction (create, to the factory); the vault is not read back as created here, so the chain STOPS with why and sends nothing more (no deposit, no start)',
      P.envois.length === n0 + 1 && P.envois[n0].to === F && P.envois[n0].data.startsWith('0xe689b05c') && /^Not done: the vault was not read after its creation/.test(P.$('vEtat').textContent), P.$('vEtat').textContent);
    P.fin();
  }
  {
    const P = await page(aucun, { risque: false });
    const off = P.v.etat().autoOff === true && P.$('vCreer').disabled === true;
    const n0 = P.envois.length; await P.v.lancer();
    t('(11b) Start trading is off until the ONE risk box is ticked — and the chain called directly without it sends nothing and says to tick it', off && P.envois.length === n0 && /^Not done: tick the box first/.test(P.$('vEtat').textContent), P.$('vEtat').textContent);
    P.cocher(true);
    t('(11b) ticking the box (the page repaints the vault) offers Start trading and Create; the page\'s own buttons are repainted after each paint of the vault', P.v.etat().autoOff === false && P.$('vCreer').disabled === false && P.peints() >= 2);
    P.fin();
  }
  {
    /* the whole chain, on a chain that answers: after create the vault exists, empty and idle; after the deposit it holds the budget */
    const VU = V.create2Address(F, V.saltOf(USER, STOCK), ICH);
    const vide = (x = {}) => ({ ok: true, ...brut(), ownerUsdc: '0x' + w(1000e6), allowance: '0x' + w(0), logs: [], indexAjour: true, ...poolBrut, rootAnchor: '0x' + w(0),
      state: etatMot({ status: 0, base: 0, usdc: 0, stock: 0, value: 0, anchored: 0, anchor: 0, stop: 1100, ...x }) }); /* stop 11 %: 3 points over the 8 % sell-loss */
    const selDe = (e) => e.data.slice(0, 10);
    const suite = (apresCreation, apresDepot) => (tx, etat) => { if (tx.to === F) etat.lu = apresCreation; else if (selDe(tx) === V.SEL.deposit) etat.lu = apresDepot; };
    const P = await page(aucun, { champs: { loss: 11 }, risque: true, surEnvoi: suite(vide(), vide({ usdc: 10e6, base: 0 })) });
    const fait = await P.demarrer();
    const e = P.envois;
    t('(11b) Start trading, whole chain: FOUR transactions in order — create (factory), USDC approval of exactly the budget (to USDC, for the vault), deposit of the budget (vault), start (vault) — each one a separate request to the owner\'s wallet',
      fait === true && e.length === 4 && e[0].to === F && selDe(e[0]) === V.SEL.create && e[1].to === V.USDC_VAULT && e[1].data === V.calldata.approve(VU, 10000000n) && e[2].to === VU && e[2].data === V.calldata.deposit(10000000n)
      && e[3].to === VU && e[3].data === V.calldata.start() && e.every((x) => x.from === USER && x.value === '0x0'), e.map((x) => x.to.slice(0, 8) + ':' + selDe(x)).join(' '));
    /* 2026-11-23: Buy and hold's sell rules are signed ONCE, right before the start (a message, not a transaction), posted, then the start */
    const sx = P.signes.length === 1 ? V.parseStrategyMessage(new TextDecoder().decode(Uint8Array.from(P.signes[0][0].slice(2).match(/../g).map((h) => parseInt(h, 16))))) : null;
    t('(11b) the owner\'s wallet signs the sell rules ONCE, right before start (sign, post, then start): the vault, Buy and hold, the panel\'s 8 % / 9 %, signed by the owner\'s account',
      !!sx && sx.vault === VU && sx.strategy === 'hold' && sx.sellLossPct === 8 && sx.takeProfitPct === 9 && P.signes[0][1] === USER && P.ordre.slice(-3).join(',') === 'sign,post,' + V.SEL.start, P.ordre.join(','));
    /* 2026-11-23 (mission UX #5): the review sentence the owner reads before Start is computed from the SAME caps the wallet is asked to
     *   sign (agent-ux.js capsDesChamps = agent-vault.js capsFromPanel): its numbers are the create() words, the approval, the deposit and
     *   the signed sell rules — never a second copy of the limits */
    {
      const U = await import('./agent-ux.js');
      const f = Object.fromEntries(['budget', 'cap', 'day', 'vol', 'loss', 'pace', 'vcSlip', 'vcInverse', 'sellLoss', 'gain'].map((k) => [k, P.$(k).value]));
      const cx = U.capsDesChamps(f), r = U.recapPhrase({ sym: 'STOCK', caps: cx.caps, deposit: cx.deposit, sellLoss: f.sellLoss, gain: f.gain, mode: 'vault' });
      const wds = e[0] ? e[0].data.slice(10 + 128) : '', c = [0, 1, 2, 3, 4, 5, 6].map((k) => (wds.length >= 64 * 7 ? BigInt('0x' + wds.slice(64 * k, 64 * (k + 1))) : -1n));
      const dep = r ? BigInt(Math.round(r.nombres.budget * 1e6)) : -1n;
      t('(11b) UX #5: the review sentence says the caps SENT to the wallet: its chunk is create()\'s perTrade, its stop is create()\'s stopLossBps, its amount is the USDC approved and deposited, its -% / +% are the sell rules signed',
        !!r && BigInt(Math.round(r.nombres.part * 1e6)) === c[0] && BigInt(Math.round(r.nombres.stop * 100)) === c[3] && e[1].data === V.calldata.approve(VU, dep) && e[2].data === V.calldata.deposit(dep)
          && !!sx && sx.sellLossPct === r.nombres.sellLoss && sx.takeProfitPct === r.nombres.gain
          && r.texte.startsWith('Buys $' + r.nombres.budget + ' of STOCK in chunks of $' + r.nombres.part + ', holds, sells at -' + r.nombres.sellLoss + ' % or +' + r.nombres.gain + ' %, stops at -' + r.nombres.stop + ' %.'),
        r ? r.texte + ' | words ' + c.join(',') : 'no sentence');
    }
    P.fin();
    /* stops at the deposit: the owner's wallet holds less USDC than the budget */
    const P2 = await page(aucun, { champs: { loss: 11 }, risque: true, surEnvoi: suite({ ...vide(), ownerUsdc: '0x' + w(3e6) }, vide()) });
    await P2.demarrer();
    t('(11b) the chain STOPS at the deposit when the owner holds less USDC than the budget: one transaction (create), no approval, no deposit, no start, and the reason stays on the status line',
      P2.envois.length === 1 && P2.envois[0].to === F && /^Not done: your wallet holds less USDC than that/.test(P2.$('vEtat').textContent), P2.$('vEtat').textContent);
    P2.fin();
    /* stops at the start: the pool's 6-hour price is not read after the deposit (the start() guard), then: the outside reference too far (P1) */
    const P3 = await page(aucun, { champs: { loss: 11 }, risque: true, surEnvoi: suite(vide(), vide({ usdc: 10e6, longPriced: 0 })) });
    await P3.demarrer();
    t('(11b) the chain STOPS before start when the vault\'s own start check fails (the pool\'s 6-hour price not read): create, approval, deposit — and NO start; the reason is said',
      P3.envois.length === 3 && !P3.envois.some((x) => x.data === V.calldata.start()) && /^Not done: the pool's 6-hour price cannot be read right now/.test(P3.$('vEtat').textContent), P3.$('vEtat').textContent);
    P3.fin();
    const P4 = await page(aucun, { champs: { loss: 11 }, risque: true, surEnvoi: suite(vide(), vide({ usdc: 10e6, long: -12481 + 600 })) });
    await P4.demarrer();
    t('(11b) the chain STOPS before start when the pool\'s price is too far from the outside reference (P1): NO start is offered to the wallet; the reason is said',
      P4.envois.length === 3 && !P4.envois.some((x) => x.data === V.calldata.start()) && /^Not done: the pool's price .* away from the outside reference/.test(P4.$('vEtat').textContent), P4.$('vEtat').textContent);
    P4.fin();
    /* stops at the creation: after create(), the address answers a vault that is NOT the factory's (P4) */
    const P5 = await page(aucun, { champs: { loss: 11 }, risque: true, surEnvoi: suite({ ...vide(), ...brut({ FACTORY: '0x' + wa(adr(0xbad)) }) }, vide()) });
    await P5.demarrer();
    t('(11b) the chain STOPS after the creation when the vault read back is not accepted (P4: not made by the app\'s factory): no USDC approval, no deposit — nothing more is sent',
      P5.envois.length === 1 && /^Not done: the vault was not read after its creation/.test(P5.$('vEtat').textContent) && P5.v.etat().autoOff === true, P5.$('vEtat').textContent);
    P5.fin();
    /* a vault that exists, funded and idle: Start trading signs the start alone — with ITS OWN limits (nothing is re-created, nothing deposited) */
    const P6 = await page(vide({ usdc: 10e6 }), { champs: { loss: 11 }, risque: true });
    await P6.demarrer();
    t('(11b) on a vault that exists, is funded and is not trading, Start trading signs ONE transaction: start (no second create, no second deposit)', P6.envois.length === 1 && P6.envois[0].to === VU && P6.envois[0].data === V.calldata.start());
    /* 2026-11-23 (Claude's review): the panel says how long selling everything takes, and the stop must be 3 points over the sell-loss */
    t('(11b) the panel says the full exit time at the VAULT\'s own limits ($5 parts of $10, one an hour: 3 sales, about 2 h; its 21600 s: 6 h after the last buy), and no stop warning at an 11 % stop',
      P6.$('vSortie').textContent === 'A full exit takes about 120 min: 3 sales, one every 60 min. The first sale can come 6 h after the last buy.', P6.$('vSortie').textContent);
    const P7 = await page(vide({ usdc: 10e6, stop: 1000 }), { champs: { loss: 11 }, risque: true });
    await P7.demarrer();
    t('(11b) a vault whose stop (10 %) is not 3 points over the 8 % sell-loss: NO signature, NO start, and the panel says why (raise the stop to 11 % or more)',
      P7.envois.length === 0 && P7.signes.length === 0 && /at least 3 points above the sell-loss/.test(P7.$('vEtat').textContent) && /at least 3 points above the sell-loss/.test(P7.$('vSortie').textContent), P7.$('vEtat').textContent + ' | ' + P7.$('vSortie').textContent);
    P7.fin();
    P6.fin();
  }
  t('(11) the deposit runs only on a vault accepted by P4 and read (never USDC to the predicted address before its code exists)', /if \(!\(st\.p4 && st\.p4\.ok && st\.s\)\) throw new Error\('your vault is not read yet: nothing sent'\);/.test(pgCode));
  t('(11) the chain is the SAME checks as before the one panel, in the same order: P4 read back after create, P4 before the deposit, checkStart then P1 before start, then (2026-11-23) the signed sell rules right before start', (() => {
    const a = pgCode.indexOf('const lancer = () => action(async () => {'), b = pgCode.indexOf("$('vLimitesSauver').onclick"), c = pgCode.slice(a, b);
    const ordre = ["if (!risque()) throw", "if (st.p4 && st.p4.none) await creerUneFois();", "if (!(st.p4 && st.p4.ok && st.s)) throw new Error('the vault was not read after its creation",
      'if (st.s.usdcBalance === 0n && st.s.stockBalance === 0n) { await deposer(); await lire(); }', "if (!(st.p4 && st.p4.ok && st.s)) throw new Error('the vault was not read after the deposit", 'if (st.s.status === 1) { await signerRegle({ siChange: true }); return; }',
      'const g = checkStart(st.s, st.root);', 'if (!g.ok) throw new Error(g.why);', 'if (!(st.p1 && st.p1.ok)) throw new Error(', 'await signerRegle({ siChange: true });\n    await signer(st.p4.vault, calldata.start(), \'Start\');'].map((x) => c.indexOf(x));
    return a > 0 && b > a && ordre.every((v, i) => v >= 0 && (i === 0 || v > ordre[i - 1])); })());
  t('(10) R7-1 page source: no caps are ever built from LIMITS.MIN_COOLDOWN / MIN_REVERSE_DELAY (page and capsFromPanel), and the pace is read from the fields as typed', !/LIMITS\.MIN_(COOLDOWN|REVERSE_DELAY)/.test(pgCode)
    && /paceMin: champ\('pace'\),\s*slippagePct: champ\('vcSlip'\), reverseDelay: champ\('vcInverse'\)/.test(pgCode) && (() => { const s = lire('agent-vault.js'); const x = s.slice(s.indexOf('export function capsFromPanel('), s.indexOf('/** the seven limits in plain words')); return x.length > 200 && !/LIMITS\.MIN_|Math\.max\(/.test(x) && /const cooldown = Number\.isFinite\(p\) \? Math\.round\(p\) \* 60 : NaN;/.test(x); })()
    && /const caps = capsASigner\(\);[\s\S]{0,400}calldata\.create\(stock, tickSpacing, caps\)/.test(pgCode) && /calldata\.setCaps\(capsASigner\(\)\)/.test(pgCode) && (pgCode.match(/calldata\.(create|setCaps)\(/g) || []).length === 2
    && (pgCode.match(/calldata\.create\(/g) || []).length === 1 /* 2026-11-23 (mission #8): ONE create site, creerUneFois — Create and the page's one Start trading both go through it */);
  { const vis = html.slice(html.indexOf('id="vault"'), html.indexOf('Its decisions')).replace(/<[^>]*>/g, ' ') + JSON.stringify(V.COPY) + V.cadenceSentence(p25) + V.cadenceSentence(p23) + ck(rapide).why.join(' ') + ck({ ...lent, cooldown: 59, perTradeUsdc: 30000000n }, { depthUsdc: 1n }).why.join(' ');
    t('(10) no "keeper", "cooldown", "V7", "R7-", "TWAP", "anchor" or "real" in what the visitor reads (the card, the copy, the cadence sentences and refusals)', !/keeper|cooldown|\bV7\b|R7-|twap|anchor|\breal\b/i.test(vis), (vis.match(/.{0,30}(keeper|cooldown|\bV7\b|R7-|twap|anchor|\breal\b).{0,20}/i) || [''])[0]); }

  /* ── the keeper at the vault's own cadence ── */
  {
    /* a vault whose owner chose 60 s */
    const h = { t: NOW }, sec = () => Math.floor(h.t / 1000);
    const c = chaine({ etat: etatMot({ cd: 60, rev: 60, perDay: 1440 }), simul: Object.assign(new Error('execution reverted'), { data: (await import('./keccak.js')).selecteur('TooLittleOut(uint256,uint256)') + '0'.repeat(128) }) });
    const k = fabrique(c, h);
    await k.tour();
    const d1 = k.etat().compteurs.decisions, l1 = k.etat().compteurs.lus;
    h.t += 30000; c.etat = etatMot({ cd: 60, rev: 60, perDay: 1440, next: sec() - 5, nextRev: sec() - 5 }); await k.tour();
    t('(10) keeper: a 60 s vault refused by the pool is decided ONCE; 30 s later it is not decided again, not even read', d1 === 1 && k.etat().compteurs.decisions === 1 && k.etat().compteurs.lus === l1 && c.envoyes.length === 0, JSON.stringify(k.etat().compteurs));
    h.t += 30000; c.simul = null; c.etat = etatMot({ cd: 60, rev: 60, perDay: 1440, next: sec() - 5, nextRev: sec() - 5 }); await k.tour();
    t('(10) keeper: 60 s after that decision (the vault\'s own cooldown, not an hour) it decides again and sends', k.etat().compteurs.decisions === 2 && c.envoyes.length === 1, JSON.stringify(k.etat().compteurs));
    /* the same timeline for a vault whose owner kept 3600 s: no second decision before the hour */
    const h2 = { t: NOW }, c2 = chaine({ simul: Object.assign(new Error('execution reverted'), { data: (await import('./keccak.js')).selecteur('TooLittleOut(uint256,uint256)') + '0'.repeat(128) }) }), k2 = fabrique(c2, h2);
    await k2.tour();
    for (const dt of [60000, 600000, 2939000]) { h2.t += dt; c2.etat = etatMot({ next: Math.floor(h2.t / 1000) - 5, nextRev: Math.floor(h2.t / 1000) - 5 }); await k2.tour(); }
    const avant = k2.etat().compteurs.decisions;
    h2.t += 1000; c2.simul = null; c2.etat = etatMot({ next: Math.floor(h2.t / 1000) - 5, nextRev: Math.floor(h2.t / 1000) - 5 }); await k2.tour();
    t('(10) keeper: a 3600 s vault is decided once in its first 3599 s (3 more rounds: 0 decisions) and again at 3600 s', avant === 1 && k2.etat().compteurs.decisions === 2 && c2.envoyes.length === 1, avant + ' ' + JSON.stringify(k2.etat().compteurs));
    {
      /* a new event of the vault (its owner deposits) makes it due at once: it is READ again, but its one decision per cooldown stands */
      const h3 = { t: NOW }, c3 = chaine({ simul: Object.assign(new Error('execution reverted'), { data: (await import('./keccak.js')).selecteur('TooLittleOut(uint256,uint256)') + '0'.repeat(128) }) }), k3 = fabrique(c3, h3);
      await k3.tour();
      const l0 = k3.etat().compteurs.lus;
      h3.t += 60000; c3.tete = '0x200'; c3.logsVault = [lg('Deposited', w(1e6) + w(101e6), [], 0x150, 0, VA)];
      c3.etat = etatMot({ base: 101e6, usdc: 101e6, next: Math.floor(h3.t / 1000) - 5, nextRev: Math.floor(h3.t / 1000) - 5 }); await k3.tour();
      const lu1 = k3.etat().compteurs.lus - l0, d1 = k3.etat().compteurs.decisions;
      h3.t += 60000; await k3.tour();
      const lu2 = k3.etat().compteurs.lus - l0;
      h3.t = NOW + 3600000; c3.simul = null; c3.etat = etatMot({ base: 101e6, usdc: 101e6, next: Math.floor(h3.t / 1000) - 5, nextRev: Math.floor(h3.t / 1000) - 5 }); await k3.tour();
      t('(10) keeper: a new event of the vault inside its cooldown makes it READ again at once (1 read), not DECIDED again (still 1 decision, nothing simulated twice); no further read until the cooldown ends, then it decides',
        lu1 === 1 && d1 === 1 && lu2 === 1 && k3.etat().compteurs.simulations === 2 && k3.etat().compteurs.decisions === 2 && c3.envoyes.length === 1, [lu1, d1, lu2, JSON.stringify(k3.etat().compteurs)].join(' '));
    }
    t('(10) keeper: pasDuVault is the vault\'s own cooldown, never under the contract\'s 60 s floor (a state reading 0 or 5 s is treated as slower, not faster)',
      K.pasDuVault(V.decodeState(etatMot({ cd: 60 }))) === 60000 && K.pasDuVault(V.decodeState(etatMot({ cd: 3600 }))) === 3600000 && K.pasDuVault(V.decodeState(etatMot({ cd: 5 }))) === 60000 && K.pasDuVault(V.decodeState(etatMot({ cd: 0 }))) === 604800000);
  }
  {
    /* a vault not yet allowed by its own clock: read once, then not before its next trade time; a new event of the vault makes it due at once */
    const h = { t: NOW }, c = chaine({ etat: etatMot({ cd: 600, next: Math.floor(NOW / 1000) + 600, nextRev: Math.floor(NOW / 1000) + 600 }) }), k = fabrique(c, h);
    await k.tour();
    const l1 = k.etat().compteurs.lus;
    for (let i = 0; i < 9; i++) { h.t += 60000; await k.tour(); }
    t('(10) keeper: a vault whose next trade is 10 min away is read once, then not during the 9 rounds before that time (0 state reads), and nothing is decided', l1 === 1 && k.etat().compteurs.lus === 1 && k.etat().compteurs.decisions === 0);
    h.t += 60000; c.etat = etatMot({ cd: 600, next: Math.floor(h.t / 1000) - 1, nextRev: Math.floor(h.t / 1000) - 1 }); await k.tour();
    t('(10) keeper: …and at that time it is read, decided and sent', k.etat().compteurs.lus === 2 && k.etat().compteurs.decisions === 1 && c.envoyes.length === 1);
    const h3 = { t: NOW }, c3 = chaine({ etat: etatMot({ status: 2 }) }), k3 = fabrique(c3, h3);
    await k3.tour(); h3.t += 60000; await k3.tour();
    const lusPause = k3.etat().compteurs.lus;
    h3.t += 4 * 60000; c3.etat = etatMot({ next: Math.floor(h3.t / 1000) - 1, nextRev: Math.floor(h3.t / 1000) - 1 }); await k3.tour();
    t('(10) keeper: a Paused vault is read again only every 5 minutes (1 read in its first 2 rounds); once Running at that read, it is traded', lusPause === 1 && k3.etat().compteurs.lus === 2 && c3.envoyes.length === 1, lusPause + ' ' + JSON.stringify(k3.etat().compteurs));
  }
  {
    /* 100 vaults at 60 s, none allowed for another 10 minutes: the state reads of each round, and the budget */
    const N = 100, owners = Array.from({ length: N }, (_, i) => adr(0x5000 + i)), vs = owners.map((o) => V.create2Address(F, V.saltOf(o, STOCK), ICH));
    const h = { t: NOW }, appels = [];
    const etat = () => etatMot({ cd: 60, rev: 60, perDay: 1440, next: Math.floor(NOW / 1000) + 600, nextRev: Math.floor(NOW / 1000) + 600 });
    const rpc = async (m, p) => {
      appels.push(m + (m === 'eth_call' && p[0].data === V.SEL.state ? ':state' : ''));
      if (m === 'eth_chainId') return '0x2105';
      if (m === 'eth_blockNumber') return '0x64';
      if (m === 'eth_getBalance') return '0x' + (10n ** 16n).toString(16);
      if (m === 'eth_getLogs') return p[0].address === F ? vs.map((v, i) => ({ address: F, topics: [V.TOPIC.VaultCreated, '0x' + wa(owners[i]), '0x' + wa(STOCK)], data: '0x' + wa(v) + wa(POOL), blockNumber: '0x10', logIndex: '0x' + i.toString(16), transactionHash: '0x' + (i + 1).toString(16).padStart(64, '0') })) : [];
      if (m === 'eth_call') { if (p[0].to === F) return '0x' + wa(MOI); if (vs.includes(p[0].to) && p[0].data === V.SEL.state) return etat(); }
      throw new Error('unexpected ' + m);
    };
    const k = K.creerKeeperAgentVault({ cle: CLE, factory: F, index: K.creerIndexAgentVault({ factory: F, factoryBlock: 16, pas: 999 }), rpc, marche, journal: (x) => journaux.push(x), maintenant: () => h.t });
    const parTour = [], total = [];
    let decisionsAvant = null;
    for (let r = 0; r < 11; r++) { if (r === 10) decisionsAvant = k.etat().compteurs.decisions; const a = appels.length; await k.tour(); parTour.push(appels.slice(a).filter((x) => x === 'eth_call:state').length); total.push(appels.length - a); h.t += 60000; }
    t('(10) keeper, 100 vaults at 60 s not yet due: 20 state reads a round for 5 rounds (each vault read ONCE), then 0 a round and 2 reads in all (ETH balance, head) for the 5 rounds before they are due; no decision before minute 10; due at minute 10: 20 are read again; never above the budget of ' + K.BORNES_DEFAUT.budgetParTour + ' reads',
      parTour.slice(0, 5).join() === '20,20,20,20,20' && parTour.slice(5, 10).every((x) => x === 0) && total.slice(5, 10).every((x) => x === 2) && decisionsAvant === 0 && parTour[10] === 20 && Math.max(...total) <= K.BORNES_DEFAUT.budgetParTour && k.etat().compteurs.budgetEpuise === 0, parTour.join() + ' / ' + total.join());
  }
  {
    /* the anchor flag in the keeper's published state */
    const h = { t: NOW }, c = chaine({ etat: etatMot({ twap: -12481 + 600, next: Math.floor(NOW / 1000) + 600, nextRev: Math.floor(NOW / 1000) + 600 }) }), k = fabrique(c, h);
    const n0 = journaux.length; await k.tour();
    const a = k.etat().alertesAncre;
    t('(10) R7-3 keeper: a Running vault 600 ticks from its anchor is listed in etat().alertesAncre (vault, ticks, since when) and said once in the journal; it sends nothing for it',
      a.length === 1 && a[0].vault === VA && a[0].ticks === 600 && !!a[0].depuis && journaux.slice(n0).filter((x) => /600 ticks from its anchor/.test(x)).length === 1 && c.envoyes.length === 0, JSON.stringify(a));
    h.t += 3600000; c.etat = etatMot({ twap: -12481 + 100, next: Math.floor(h.t / 1000) + 600, nextRev: Math.floor(h.t / 1000) + 600 }); await k.tour();
    t('(10) R7-3 keeper: back within 500 ticks at the next read, the flag is gone', k.etat().alertesAncre.length === 0);
    const sain = fabrique(chaine()); await sain.tour();
    t('(10) R7-3 keeper: no flag for a vault at its anchor', sain.etat().alertesAncre.length === 0);
  }
  {
    /* the read route gives the page the pool's fee, liquidity and slot0 of the factory's own pool for that stock */
    const vus = [];
    const rpc = async (m, p) => {
      if (m === 'eth_getCode') return '0x';
      const { to, data } = p[0]; vus.push(to + ':' + data.slice(0, 10));
      if (to === F && data.startsWith(V.SEL.predict)) return '0x' + wa(VAULT);
      if (to === F && data === V.SEL.INIT_CODE_HASH) return ICH;
      if (to === F && data === V.SEL.KEEPER) return '0x' + wa(MOI);
      if (to === F && data === V.SEL.poolOf + wa(STOCK)) return '0x' + wa(POOL) + w(10);
      if (to === POOL && data === V.POOL_SEL.fee) return '0x' + w(500);
      if (to === POOL && data === V.POOL_SEL.liquidity) return '0x' + w(31677226538n);
      if (to === POOL && data === V.POOL_SEL.slot0) throw new Error('node timeout');
      if (to === V.USDC_VAULT) return '0x' + w(7);
      throw new Error('unexpected ' + to + ' ' + data.slice(0, 10));
    };
    const r = await K.lirePourPage({ rpc, factory: F, index: null, owner: USER, stock: STOCK, usdc: V.USDC_VAULT });
    t('(10) read route: poolOf(stock) on the factory, then fee() and liquidity() of THAT pool are returned raw; a pool read that fails is a null, the rest of the answer stands',
      r.ok === true && r.pool === POOL && r.poolFee === '0x' + w(500) && r.poolLiquidity === '0x' + w(31677226538n) && r.poolSlot0 === null && r.code === '0x' && vus.includes(F + ':' + V.SEL.poolOf), JSON.stringify({ pool: r.pool, fee: r.poolFee, s0: r.poolSlot0 }));
  }
}

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
