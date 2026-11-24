/* banc-prediction-v1-page-20261124.mjs -- the prediction game v1, END TO END ON THE LOCAL FORK ONLY (needs the rings phase of
 *   banc-prediction-v1-fork-20261124.mjs first). What runs, in order:
 *   (1) the EXACT creation bytes of prediction-v1-deploiement.js (sha256 checked) deployed from the owner wallet, impersonated ON THE FORK;
 *   (2) the contract's calendar compared with the opener's JS port (windowTouchesSession / isValidLongSettle on chain);
 *   (3) deployer-prediction-v1.html in a REAL headless browser (Brave, 375 px), fake wallet = the owner (impersonated on the fork):
 *       phase 3 reads the keeper address from the keeper record, signs setOperator(keeper), re-reads operator();
 *   (4) the opener (prediction-keeper.js, unchanged module) with a THROWAWAY key T made in memory (the real keeper key is never used or
 *       read): first while operator() = the recorded keeper (must stay OFF), then after the owner names T operator ON THE FORK (script);
 *   (5) prediction.html in the browser, fake wallet = a fresh vault owner (impersonated on the fork): markets listed, the owner admits
 *       an agent key made in the page (setAgent / acceptAgent), the key bets (exact USDC approve) through the relay;
 *       a second agent bets the other side from this script (not the page); the pool is pushed for the TWAP hour; time warped;
 *   (6) settle via the keeper; claim in the page; leaderboard read. Screenshots at 375 px in prediction-shots/.
 * The local server here is a STAND-IN for serveur-web.js: it serves the repo's files as they are, overrides prediction-v1-deploye.js with
 *   the fork address (in memory only, the repo file stays null), and answers /api/prediction/markets (prediction.js createReader, the
 *   server's own module), /api/prediction/relay (prediction.js relayRefusal, then the fork), /api/fly/account|estimate|receipt (same
 *   shapes as serveur-web.js, minimal). No CSP header is sent (serveur-web.js sends its own).
 * Usage: FORK=http://127.0.0.1:9581 node banc-prediction-v1-page-20261124.mjs   (writes mesures/prediction-v1-fork-20261124.json) */
import './noble-node-resolve.mjs';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PREDICTION_V1 as D } from './prediction-v1-deploiement.js';
import { BUYBACK_VAULT_DEPLOIEMENT } from './tblock-buyback-vault-deploiement.js';
import { AGENT_VAULT_FACTORY, AGENT_VAULT_STOCKS } from './agent-vault-deploiement.js';
import * as G from './prediction.js';
import * as K from './prediction-keeper.js';
import { keeperFromRecord, setOperatorData } from './prediction-deployer.js';
import { calldata as V, SEL as VSEL } from './agent-vault.js';
import { parseTx } from './fly-tx.js';
import { keccak256Hex, selecteur } from './keccak.js';
import { ROUTEUR_AERO_NEUF } from './fly-guard.js';
import { fork, w, aw, verifierFork, deployer, envoyer, balanceOf, lireEtat, ecrireEtat, USDC, PM, slot0 } from './banc-prediction-v1-fork-20261124.mjs';
const { newKeyHex, addressOf, signTx } = await import('./fly-wallet.js');

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(ICI, 'prediction-shots');
const PORT = 9583, CDP = 9223;
const BRAVE = 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe';
const low = (x) => String(x == null ? '' : x).toLowerCase();
const word = (hex, i) => BigInt('0x' + String(hex).slice(2 + 64 * i, 2 + 64 * (i + 1)));
const wait = (ms) => new Promise((o) => setTimeout(o, ms));
let n = 0, ko = 0;
const out = { lu: new Date().toISOString(), cas: [] };
const ok = (c, m, d) => { n++; out.cas.push({ ok: !!c, m, d: d === undefined ? undefined : JSON.parse(JSON.stringify(d, (k, v) => (typeof v === 'bigint' ? v.toString() : v))) }); if (c) console.log('ok  ' + m); else { ko++; console.log('KO  ' + m + (d !== undefined ? ' ' + JSON.stringify(d, (k, v) => (typeof v === 'bigint' ? v.toString() : v)).slice(0, 400) : '')); } };
const call = async (to, data) => fork('eth_call', [{ to, data }, 'latest']);
const now = async () => Number(BigInt((await fork('eth_getBlockByNumber', ['latest', false])).timestamp));

/* ---------------- (1) deploy ---------------- */
const F = await verifierFork();
console.log('fork', F.url, 'forked at block', F.forkBlock, 'upstream', F.upstream);
out.fork = F;
const E = lireEtat();
ok(E.ringsFaits === true, 'rings phase done before (54 recorded calls + real one-second fills)', E.rings && E.rings.remplissage && E.rings.remplissage.map((x) => x.sym + ' ' + x.avant.cardinality + '->' + x.apres.cardinality + ' in ' + x.swaps));
const rings = [];
for (const a of D.assets) rings.push({ sym: a.sym, ...(await slot0(a.pool)) });
ok(rings.every((r) => r.cardinality === 5401 && r.next === 5401), '9/9 rings read observationCardinality = 5401 on the fork (no shim)', rings.map((r) => r.sym + ' ' + r.cardinality));
const dep = await deployer(); /* a fresh contract each run (the owner's next nonce on the fork) */
ecrireEtat({ deploy: dep });
const ADDR = dep.address;
ok(dep.sha === D.creationSha256 && dep.inputIsRecord && dep.from === D.owner, 'creation = the record bytes (sha256 ' + dep.sha.slice(0, 12) + '...), from the owner at its nonce ' + dep.nonce + ', contract ' + ADDR + ', gas ' + dep.gasUsed);
out.deploy = dep;
const opNow = async () => '0x' + String(await call(ADDR, G.read.operator())).slice(26);
ok(low('0x' + String(await call(ADDR, selecteur('owner()'))).slice(26)) === D.owner && (await opNow()) === D.owner && Number(word(await call(ADDR, G.SEL.assetCount), 0)) === 9, 'owner() = operator() = the owner, assetCount() = 9');

/* ---------------- (2) the calendar: JS port vs the contract ---------------- */
{
  const t0 = await now();
  const noH = () => false; /* holiday() reads 0 for these days on the fresh contract (checked below) */
  let accord = 0, total = 0; const desaccords = [];
  for (let k = 0; k < 24 * 12; k++) {
    const t = Math.floor(t0 / 1800) * 1800 + k * 1800;
    const ws = word(await call(ADDR, selecteur('windowTouchesSession(uint256,uint256)') + w(t - 3600) + w(t)), 0) === 1n;
    const dl = word(await call(ADDR, selecteur('isValidLongSettle(uint256,uint8)') + w(t) + w(1)), 0) === 1n;
    const wk = word(await call(ADDR, selecteur('isValidLongSettle(uint256,uint8)') + w(t) + w(2)), 0) === 1n;
    const js = [K.windowTouchesSession(t - 3600, t, noH), K.isValidLongSettle(t, 1, noH), K.isValidLongSettle(t, 2, noH)];
    for (const [i, c] of [ws, dl, wk].entries()) { total++; if (c === js[i]) accord++; else desaccords.push({ t, i, chain: c, js: js[i] }); }
  }
  const hol = [];
  for (let d = K.localDay(t0) - 1; d <= K.localDay(t0) + 11; d++) hol.push(word(await call(ADDR, G.read.holiday(d)), 0));
  ok(accord === total && hol.every((x) => x === 0n), 'calendar: the opener\'s JS port = the contract on ' + total + ' reads (every 30 min over 6 days: session window, daily, weekly); holiday() = 0 on the 13 days read', desaccords.slice(0, 3));
}

/* ---------------- the stand-in server ---------------- */
const lecteur = G.createReader({ address: ADDR, fromBlock: dep.block, rpc: fork, syms: D.assets.map((a) => a.sym), ttlMs: 1500 });
const deployeJs = 'export const PREDICTION_V1_DEPLOYE = ' + JSON.stringify({ chain: 8453, address: ADDR, tx: dep.tx, block: dep.block }) + ';\n';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const corps = (req) => new Promise((o) => { let s = ''; req.on('data', (d) => { s += d; if (s.length > 64 * 1024) req.destroy(); }); req.on('end', () => { try { o(JSON.parse(s || 'null')); } catch (_) { o(null); } }); });
const relais = [];
const srv = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), p = u.pathname;
  const json = (code, b) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(b)); };
  try {
    if (p === '/fork-rpc' && req.method === 'POST') { const b = await corps(req); try { json(200, { jsonrpc: '2.0', id: b.id, result: await fork(b.method, b.params || []) }); } catch (e) { json(200, { jsonrpc: '2.0', id: b.id, error: { code: -32000, message: String(e.message) } }); } return; }
    if (p === '/api/prediction/markets') { json(200, await lecteur.read()); return; }
    if (p === '/api/prediction/relay' && req.method === 'POST') {
      const b = await corps(req); let t;
      try { t = parseTx(b.raw); } catch (e) { json(400, { ok: false, why: 'not a signed type-2 transaction' }); return; }
      const refus = G.relayRefusal(t, { contract: ADDR, usdc: USDC, chainId: 8453 });
      relais.push({ to: t.to, sel: String(t.data).slice(0, 10), refus });
      if (refus) { json(403, { ok: false, why: refus }); return; }
      const hash = keccak256Hex(t.bytes);
      try { await fork('eth_sendRawTransaction', [b.raw]); json(200, { ok: true, hash }); } catch (e) { json(200, { ok: false, hash, why: String(e.message).slice(0, 160) }); }
      return;
    }
    if (p.startsWith('/api/fly/account/')) {
      const a = p.slice('/api/fly/account/'.length).toLowerCase();
      const [nonce, blk, eth, usdc] = await Promise.all([fork('eth_getTransactionCount', [a, 'pending']), fork('eth_getBlockByNumber', ['latest', false]), fork('eth_getBalance', [a, 'latest']), balanceOf(USDC, a)]);
      json(200, { ok: true, address: a, nonce: BigInt(nonce).toString(), baseFeePerGas: BigInt(blk.baseFeePerGas).toString(), block: Number(BigInt(blk.number)), eth: BigInt(eth).toString(), usdc: usdc.toString(), stock: null, token: null });
      return;
    }
    if (p === '/api/fly/estimate' && req.method === 'POST') { const b = await corps(req); try { json(200, { ok: true, gas: BigInt(await fork('eth_estimateGas', [{ from: b.from, to: b.to, data: b.data, value: '0x0' }])).toString() }); } catch (e) { json(200, { ok: false, refused: true, why: String(e.message).slice(0, 160) }); } return; }
    if (p.startsWith('/api/fly/receipt/')) { const r = await fork('eth_getTransactionReceipt', [p.slice('/api/fly/receipt/'.length)]); json(200, { ok: true, receipt: r ? { status: r.status, blockNumber: r.blockNumber, gasUsed: r.gasUsed } : null }); return; }
    if (p === '/prediction-v1-deploye.js') { res.writeHead(200, { 'content-type': TYPES['.js'], 'cache-control': 'no-store' }); res.end(deployeJs); return; }
    const f = path.normalize(path.join(ICI, decodeURIComponent(p === '/' ? '/app.html' : p)));
    if (!f.startsWith(ICI) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(fs.readFileSync(f));
  } catch (e) { json(500, { ok: false, why: String(e.message) }); }
});
await new Promise((o) => srv.listen(PORT, '127.0.0.1', o));
const BASEURL = 'http://127.0.0.1:' + PORT;

/* ---------------- the headless browser (CDP over WebSocket) ---------------- */
fs.mkdirSync(SHOTS, { recursive: true });
const profil = fs.mkdtempSync(path.join(process.env.TEMP || 'D:/tmp', 'pred-brave-'));
const nav = spawn(BRAVE, ['--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + profil, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=375,812', 'about:blank'], { stdio: 'ignore' });
let ver = null;
for (let i = 0; i < 60 && !ver; i++) { await wait(500); ver = await fetch('http://127.0.0.1:' + CDP + '/json/version').then((x) => x.json()).catch(() => null); }
if (!ver) throw new Error('headless browser did not start');
const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((o, x) => { ws.onopen = o; ws.onerror = x; });
let cid = 0; const attente = new Map(), consoleLog = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && attente.has(m.id)) { const { o, x } = attente.get(m.id); attente.delete(m.id); m.error ? x(new Error(m.error.message)) : o(m.result); return; }
  if (m.method === 'Page.javascriptDialogOpening') { consoleLog.push('dialog: ' + m.params.message); cdp('Page.handleJavaScriptDialog', { accept: true }, m.sessionId).catch(() => null); }
  if (m.method === 'Runtime.consoleAPICalled') consoleLog.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  if (m.method === 'Runtime.exceptionThrown') consoleLog.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 300));
};
function cdp(method, params = {}, sessionId) { const id = ++cid; ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); return new Promise((o, x) => attente.set(id, { o, x })); }
const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
const { sessionId: S } = await cdp('Target.attachToTarget', { targetId, flatten: true });
const page = (m, p) => cdp(m, p, S);
await page('Page.enable'); await page('Runtime.enable');
await page('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
let scriptId = null;
async function ouvrir(url, compte) {
  if (scriptId) await page('Page.removeScriptToEvaluateOnNewDocument', { identifier: scriptId });
  /* the fake wallet: accounts = the impersonated fork account; every other call goes to the fork through /fork-rpc */
  const src = '(() => { const A = ' + JSON.stringify(compte) + '; let id = 0; window.ethereum = { isFake: true, request: async ({ method, params }) => {'
    + ' if (method === "eth_requestAccounts" || method === "eth_accounts") return [A]; if (method === "eth_chainId") return "0x2105";'
    + ' const r = await fetch("/fork-rpc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params: params || [] }) }).then((x) => x.json());'
    + ' if (r.error) throw new Error(r.error.message); return r.result; } }; })();';
  scriptId = (await page('Page.addScriptToEvaluateOnNewDocument', { source: src })).identifier;
  await page('Page.navigate', { url });
  await wait(1500);
}
const evalP = async (expr) => { const r = await page('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('page: ' + JSON.stringify(r.exceptionDetails).slice(0, 300)); return r.result.value; };
const texte = (sel) => evalP('(document.querySelector(' + JSON.stringify(sel) + ') || {}).innerText || ""');
async function attendre(sel, re, ms = 90000) { const t0 = Date.now(); let s = ''; while (Date.now() - t0 < ms) { s = await texte(sel); if (re.test(s)) return s; await wait(500); } throw new Error('timeout waiting for ' + sel + ' ' + re + ' (last: ' + s.slice(0, 200) + ')'); }
const clic = (sel) => evalP('(() => { const b = document.querySelector(' + JSON.stringify(sel) + '); if (!b) return "missing"; if (b.disabled) return "disabled"; b.click(); return "clicked"; })()');
async function photo(nom) {
  const m = await page('Page.getLayoutMetrics');
  const h = Math.ceil(m.cssContentSize ? m.cssContentSize.height : m.contentSize.height);
  const r = await page('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: 375, height: Math.min(h, 6000), scale: 1 } });
  fs.writeFileSync(path.join(SHOTS, nom), Buffer.from(r.data, 'base64'));
  const sw = await evalP('document.documentElement.scrollWidth');
  out.shots = [...(out.shots || []), { nom, hauteur: h, scrollWidth: sw }];
  return sw;
}

let fini = false;
try {
  /* ---------------- (3) deploy page, phase 3, as the owner ---------------- */
  const KEEP = keeperFromRecord(BUYBACK_VAULT_DEPLOIEMENT);
  await fork('anvil_impersonateAccount', [D.owner]);
  await ouvrir(BASEURL + '/deployer-prediction-v1.html', D.owner);
  await attendre('#rec', /integrity/);
  await clic('#connect');
  await attendre('#opState', /Ready\.|Done/);
  const checks = await texte('#opChecks');
  ok(/ok The keeper address comes from the keeper record/.test(checks) && (await texte('#opInfo')).toLowerCase().includes(KEEP), 'deploy page phase 3: shows the keeper ' + KEEP + ' read from the keeper record; checks pass for the owner', checks.split('\n'));
  ok((await clic('#operator')) === 'clicked', 'deploy page: "Let our server open the markets" clicked (the fake wallet = owner, impersonated on the fork)');
  const opMsg = await attendre('#opState', /operator\(\) now reads|STOP|Failed|Not sent|could not/);
  ok(/operator\(\) now reads/.test(opMsg) && opMsg.toLowerCase().includes(KEEP) && (await opNow()) === KEEP, 'deploy page: after the signature it re-reads operator() = the keeper; the chain agrees', opMsg);
  const sw1 = await photo('01-deploy-phase3-setOperator-375.png');
  ok(sw1 <= 375, 'deploy page at 375 px: no horizontal scroll (scrollWidth ' + sw1 + ')');

  /* ---------------- (4) the opener ---------------- */
  const T = newKeyHex(), TA = addressOf(T).toLowerCase();
  await fork('anvil_setBalance', [TA, '0x' + (10n ** 17n).toString(16)]);
  const keeper = K.creerKeeperPrediction({ cle: T, contrat: ADDR, chaine: 8453, keeperAttendu: TA, rpc: fork, lireMarches: async () => { await lecteur.read(); return lecteur.markets(); }, journal: () => {} });
  const r0 = await keeper.tour();
  ok(r0.fait === false && keeper.etat().ouvreur.etat === 'OFF' && keeper.etat().ouvreur.operateur === KEEP, 'opener with a key that is NOT operator() (operator = the recorded keeper, the key = throwaway T): OFF, nothing sent', keeper.etat().ouvreur);
  /* the recorded keeper's key is never handled: ON THE FORK the owner names T operator (script, impersonated owner) */
  await envoyer({ from: D.owner, to: ADDR, data: setOperatorData(TA) });
  ok((await opNow()) === TA, 'fork only: owner setOperator(T) (stand-in for the gas-only keeper key, which is never used here)');
  const ouverts = [], refuses = [];
  for (let i = 0; i < 40; i++) {
    const r = await keeper.tour();
    if (r.fait) { ouverts.push(r); await fork('evm_mine'); }
    else if (/nothing to settle or open|budget|not read/.test(r.pourquoi) && !keeper.etat().enVol) { if (i > 18) break; } /* 3 simulations a round: 18 refused types need 6 rounds */
    else if (r.pourquoi !== 'waiting for the transaction in flight') refuses.push(r.pourquoi);
  }
  await keeper.tour(); /* the last one in flight */
  const cnt = Number(word(await call(ADDR, G.SEL.marketCount), 0));
  const mk = []; for (let i = 0; i < cnt; i++) mk.push(G.decodeMarket(await call(ADDR, G.read.market(i)), i));
  const opens = mk.map((m) => K.cleOuverture(m.asset, m.kind, m.obsEnd));
  const rc = []; for (const o of ouverts) rc.push(await fork('eth_getTransactionReceipt', [o.hash]));
  const gasOpen = rc.map((r) => Number(BigInt(r.gasUsed)));
  out.opener = { ouverts: ouverts.map((o) => o.quoi), gasOpen, compteurs: keeper.etat().compteurs, ouvreur: keeper.etat().ouvreur, marches: mk.map((m) => ({ id: m.id, asset: m.asset, kind: m.kind, mode: m.mode, obsEnd: m.obsEnd, cap: m.cap, strike: m.strike, venues: m.venues })) };
  ok(cnt >= 1 && cnt === ouverts.length && new Set(opens).size === opens.length, 'opener: ' + cnt + ' market(s) opened by the keeper on the fork, no (asset, kind, obsEnd) twice; openMarket gas ' + Math.min(...gasOpen) + '..' + Math.max(...gasOpen), out.opener.ouverts.slice(0, 12));
  const tNow = await now();
  const plan = K.planOuvertures({ nowS: tNow, actifs: D.assets.map((a, i) => ({ id: i, feed: a.feed, capOff: BigInt(a.capOff), capSession: BigInt(a.capSession), capLong: BigInt(a.capLong) })), existants: new Set(opens) });
  ok(mk.every((m) => m.strike > 0n && m.state === 1), 'every opened market has a K > 0 read by the contract (the keeper sent no price): ' + mk.slice(0, 3).map((m) => D.assets[m.asset].sym + ' K ' + G.fmtE8(m.strike)).join(', '));
  ok(mk.filter((m) => m.kind === 0).length === 9 && mk.filter((m) => m.kind === 0).every((m) => m.mode === 0 && BigInt(m.cap) === BigInt(D.assets[m.asset].capOff)), 'hourly: 9 POOL_ONLY markets (off-hours on the fork clock) with the off-hours caps of the record');
  out.opener.restant = plan.map((o) => K.cleOuverture(o.assetId, o.kind, o.obsEnd));
  out.opener.refusOuverture = keeper.etat().compteurs.refusOuverture;
  console.log('   opener: still planned but refused by the chain (simulation): ' + plan.length + ' (' + keeper.etat().compteurs.refusOuverture + ' refusals counted) · last reason: ' + keeper.etat().ouvreur.pourquoi);
  const r2 = await keeper.tour();
  ok(r2.fait === false && Number(word(await call(ADDR, G.SEL.marketCount), 0)) === cnt, 'opener run again right away: nothing re-opened (marketCount still ' + cnt + ')');

  /* ---------------- (5) agents ---------------- */
  /* the vault: a fresh vault owner (impersonated on the fork) creates an AgentVault from the LIVE factory for a stock that is both
   *   admitted by the factory and one of the game's 9 stocks (the page lists the game's stocks) */
  const gameStocks = [];
  for (let i = 0; i < 9; i++) gameStocks.push(low('0x' + String(await call(ADDR, G.read.assetInfo(i))).slice(26, 66)));
  const stock = gameStocks.find((s) => AGENT_VAULT_STOCKS.map(low).includes(s));
  ok(!!stock, 'a game stock admitted by the agent vault factory: ' + stock + ' (' + D.assets[gameStocks.indexOf(stock)].sym + ')');
  const mkOwner = async () => { const o = addressOf(newKeyHex()).toLowerCase(); await fork('anvil_impersonateAccount', [o]); await fork('anvil_setBalance', [o, '0x' + (10n ** 18n).toString(16)]); return o; };
  const poolOfR = await call(AGENT_VAULT_FACTORY, VSEL.poolOf + aw(stock)); /* (pool, tickSpacing) */
  const tsV = Number(BigInt.asIntN(24, word(poolOfR, 1)));
  const caps = { perTradeUsdc: 5000000n, volume24hUsdc: 20000000n, tradesPerDay: 4, stopLossBps: 1000, slippageBps: 100, cooldown: 3600, reverseDelay: 300 };
  const vaultFor = async (o) => { const { r } = await envoyer({ from: o, to: AGENT_VAULT_FACTORY, data: V.create(stock, tsV, caps), gas: '0x7a1200' }); if (r.status !== '0x1') throw new Error('vault create failed'); return low('0x' + String(await call(AGENT_VAULT_FACTORY, V.predict(o, stock))).slice(26)); };
  const O1 = await mkOwner(), V1 = await vaultFor(O1), O2 = await mkOwner(), V2 = await vaultFor(O2);
  ok(word(await call(ADDR, G.read.isFactoryVault(V1, O1)), 0) === 1n && word(await call(ADDR, G.read.isFactoryVault(V2, O2)), 0) === 1n, 'two fresh owners each created an AgentVault from the live factory (fork); isFactoryVault = true for both');
  /* the market the agents play: the first hourly one (GOOGL ... whichever comes first), betting open */
  const M0 = mk.find((m) => m.kind === 0);
  const fund = async (a, usdc) => {
    await fork('anvil_setBalance', [a, '0x' + (10n ** 16n).toString(16)]);
    await fork('anvil_impersonateAccount', [PM]); await fork('anvil_setBalance', [PM, '0x' + (10n ** 18n).toString(16)]);
    await envoyer({ from: PM, to: USDC, data: selecteur('transfer(address,uint256)') + aw(a) + w(usdc) }); await fork('anvil_stopImpersonatingAccount', [PM]);
  };

  /* the page, as owner O1 */
  await ouvrir(BASEURL + '/prediction.html', O1);
  await attendre('#status', /Live/);
  const openTxt = await texte('#open');
  ok(new RegExp(D.assets[M0.asset].sym + ' · Hourly · K = ' + G.fmtE8(M0.strike).replace('.', '\\.')).test(openTxt) && (openTxt.match(/Hourly/g) || []).length >= 9, 'page: the open markets are listed (' + (openTxt.match(/· (Hourly|Daily|Weekly) ·/g) || []).length + ' cards), K as read on chain', openTxt.slice(0, 200));
  const sw2 = await photo('02-markets-listed-375.png');
  ok(sw2 <= 375, 'game page at 375 px: no horizontal scroll (scrollWidth ' + sw2 + ')');
  await clic('#connect');
  await attendre('#who', /Connected/);
  await evalP('(async () => { const s = document.querySelector("#stock"); for (let i = 0; i < 100 && s.options.length < 9; i++) await new Promise((o) => setTimeout(o, 200)); s.value = ' + JSON.stringify(stock) + '; s.dispatchEvent(new Event("change")); })()');
  await attendre('#vaultInfo', /Agent vault 0x/);
  ok((await texte('#vaultInfo')).toLowerCase().includes(V1), 'page: the owner\'s vault found by the page (factory predict + isFactoryVault): ' + V1);
  await clic('#newKey');
  const info = await attendre('#agentInfo', /Agent key 0x[0-9a-fA-F]{40}/);
  const A1 = low(/Agent key (0x[0-9a-fA-F]{40})/.exec(info)[1]);
  await fund(A1, 3000000n);
  await evalP('document.querySelector("#perBet").value = "1"; document.querySelector("#perDay").value = "5"; true');
  await clic('#offer');
  await attendre('#ownerState', /Done\. Next|Not sent|Not confirmed/);
  await clic('#accept');
  const acc = await attendre('#ownerState', /Accepted\.|refuses|not sent|no gas|failed/i);
  const ag1 = G.decodeAgent(await call(ADDR, G.read.agents(A1)));
  ok(/Accepted\./.test(acc) && ag1.owner === O1 && ag1.vault === V1 && ag1.perBet === 1000000n && ag1.perDay === 5000000n, 'page: owner signed setAgent, the agent key accepted (acceptAgent through the relay): agents(key) = owner, vault, 1 / 5 USDC', ag1);
  await photo('03-agent-admitted-375.png');
  await evalP('(async () => { const s = document.querySelector("#mkt"); for (let i = 0; i < 100 && ![...s.options].some((o) => o.value === "' + M0.id + '"); i++) await new Promise((o) => setTimeout(o, 200)); s.value = "' + M0.id + '"; document.querySelector("#side").value = "0"; document.querySelector("#amt").value = "1.00"; })()');
  await clic('#bet');
  const bet = await attendre('#ownerState', /Bet placed|Not offered|refuses|not sent|failed/i, 120000);
  const stake1 = await call(ADDR, G.read.stakeOf(M0.id, A1));
  const allowAfter = word(await call(USDC, G.read.allowance(A1, ADDR)), 0);
  const approves = relais.filter((x) => x.sel === G.SEL.approve);
  ok(/Bet placed/.test(bet) && word(stake1, 0) === 1000000n && allowAfter === 0n && approves.length === 1, 'page: the agent key bet 1.00 USDC YES on market #' + M0.id + ' (approve = the stake exactly: allowance after = 0)', { bet, allowAfter, approves });
  await photo('04-bet-placed-375.png');
  /* the second agent, from this script (NOT the page): owner O2 admits key B, B bets NO 1.00 */
  const B = newKeyHex(), BA = addressOf(B).toLowerCase();
  await fund(BA, 3000000n);
  await envoyer({ from: O2, to: ADDR, data: G.data.setAgent(BA, V2, 1000000n, 5000000n) });
  const signeEnvoie = async (to, data) => {
    const nonce = BigInt(await fork('eth_getTransactionCount', [BA, 'pending'])), base = BigInt((await fork('eth_getBlockByNumber', ['latest', false])).baseFeePerGas);
    const s = signTx({ chainId: 8453, nonce, maxPriorityFeePerGas: 1000000n, maxFeePerGas: base * 2n + 1000000n, gas: 400000n, to, value: 0n, data }, B);
    if (G.relayRefusal(parseTx(s.raw), { contract: ADDR, usdc: USDC })) throw new Error('relay rule refuses');
    await fork('eth_sendRawTransaction', [s.raw]); for (let i = 0; i < 50; i++) { const r = await fork('eth_getTransactionReceipt', [s.hash]); if (r) { if (r.status !== '0x1') throw new Error('failed'); return; } await wait(100); }
  };
  await signeEnvoie(ADDR, G.data.acceptAgent(O2));
  await signeEnvoie(USDC, G.data.approve(ADDR, 1000000n));
  await signeEnvoie(ADDR, G.data.bet(M0.id, 1, 1000000n));
  const m1 = G.decodeMarket(await call(ADDR, G.read.market(M0.id)), M0.id);
  ok(m1.pot[0] === 1000000n && m1.pot[1] === 1000000n, 'script: a second agent (owner 2) bet 1.00 NO: pots YES 1.00 / NO 1.00');

  /* ---------------- (6) the hour: push the pool price for the whole TWAP window, settle via the keeper, claim in the page ---------------- */
  const A0 = D.assets[M0.asset];
  ok((await now()) < M0.obsEnd - 3600, 'the bets were placed before betting closed (fork clock ' + (await now()) + ' < ' + (M0.obsEnd - 3600) + ')');
  await fork('evm_setNextBlockTimestamp', [M0.obsEnd - 3600 + 2]);
  const s0 = await slot0(A0.pool);
  const [dev] = await fork('eth_accounts');
  const tok0 = low('0x' + String(await call(A0.pool, selecteur('token0()'))).slice(26)), tok1 = low('0x' + String(await call(A0.pool, selecteur('token1()'))).slice(26));
  const stockTok = tok0 === USDC ? tok1 : tok0;
  const tsP = Number(BigInt.asIntN(24, word(await call(A0.pool, selecteur('tickSpacing()')), 0)));
  /* buying the stock with USDC moves its USD price UP by ~1 % (100 ticks); YES = above K */
  const cible = tok0 === USDC ? s0.tick - 100 : s0.tick + 100;
  const sq = (t) => BigInt(Math.floor(Math.pow(1.0001, t / 2) * 2 ** 40)) * 2n ** 56n;
  const SEL_EIS = selecteur('exactInputSingle((address,address,int24,address,uint256,uint256,uint256,uint160))').toLowerCase();
  await envoyer({ from: dev, to: ROUTEUR_AERO_NEUF, data: SEL_EIS + aw(USDC) + aw(stockTok) + w(BigInt.asUintN(256, BigInt(tsP))) + aw(dev) + w(4102444800n) + w(20000n * 10n ** 6n) + w(0) + w(sq(cible + 0.5)), gas: '0x7a1200' });
  const s1 = await slot0(A0.pool);
  ok(Math.abs(s1.tick - s0.tick) >= 90, 'fork: ' + A0.sym + ' pool held ~1 % up for the TWAP hour (tick ' + s0.tick + ' -> ' + s1.tick + ')');
  await fork('evm_setNextBlockTimestamp', [M0.obsEnd + 30]); await fork('evm_mine');
  const settleR = [];
  for (let i = 0; i < 6; i++) { const r = await keeper.tour(); settleR.push(r.quoi || r.pourquoi); if (r.fait && /settle market/.test(r.quoi)) { await fork('evm_mine'); await keeper.tour(); break; } }
  const m2 = G.decodeMarket(await call(ADDR, G.read.market(M0.id)), M0.id);
  ok(m2.state === 2 && m2.outcome === 1 && m2.fee === 60000n, 'keeper: settle(' + M0.id + ') sent and mined: SETTLED, YES won at ' + G.fmtE8(m2.price) + ' vs K ' + G.fmtE8(m2.strike) + ', fee 0.06 USDC', { settleR, state: m2.state, outcome: m2.outcome, price: m2.price, strike: m2.strike });
  const before = await balanceOf(USDC, A1);
  await ouvrir(BASEURL + '/prediction.html', O1);
  await attendre('#history', /YES won/);
  await clic('#connect');
  await attendre('#agentInfo', /Admitted for/);
  await clic('#claim');
  const cl = await attendre('#ownerState', /claim\(s\) done|Nothing to claim|failed|not sent/i, 120000);
  const after = await balanceOf(USDC, A1);
  ok(/1 claim\(s\) done/.test(cl) && after - before === 1940000n, 'page: the agent claimed its payout 1.94 USDC (stake 1.00 + 0.94 from the loser, after the 3 % fee)', { cl, gained: (after - before).toString() });
  await wait(2000);
  await ouvrir(BASEURL + '/prediction.html', O1);
  const board = await attendre('#board', /USDC/);
  ok(board.toLowerCase().includes(A1) && /\+0\.94 USDC/.test(board) && /100 % hits/.test(board) && /-1\.00 USDC/.test(board) && /0 % hits/.test(board), 'page: leaderboard updated: the page agent +0.94 USDC, 100 % hits; the other -1.00, 0 % hits', board.split('\n').slice(0, 8));
  const sw5 = await photo('05-settled-claimed-leaderboard-375.png');
  ok(sw5 <= 375, 'game page after settle at 375 px: no horizontal scroll (scrollWidth ' + sw5 + ')');
  out.relais = relais;
  ok(relais.every((x) => !x.refus) && JSON.stringify(relais.map((x) => x.sel)) === JSON.stringify([G.SEL.acceptAgent, G.SEL.approve, G.SEL.bet, G.SEL.claim]),
    'relay: carried exactly the page agent\'s 4 calls (acceptAgent, approve, bet, claim) and refused none', relais);
  fini = true;
} catch (e) {
  ok(false, 'run stopped: ' + String(e.message).slice(0, 400) + ' | ' + String(e.stack).split('\n').slice(1, 4).join(' | '));
  await photo('zz-error-375.png').catch(() => null);
} finally {
  out.console = consoleLog.slice(-40);
  out.ok = n - ko; out.ko = ko;
  fs.mkdirSync(path.join(ICI, 'mesures'), { recursive: true });
  fs.writeFileSync(path.join(ICI, 'mesures', 'prediction-v1-fork-20261124.json'), JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? v.toString() : v), 1));
  try { ws.close(); } catch (_) { /* closed */ }
  nav.kill();
  srv.close();
  console.log('\n' + (n - ko) + ' ok, ' + ko + ' KO' + (fini ? '' : ' (run stopped early)'));
  process.exit(ko ? 1 : 0);
}
