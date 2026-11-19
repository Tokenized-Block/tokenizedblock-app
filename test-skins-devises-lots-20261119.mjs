/* test-skins-devises-lots-20261119.mjs — MORE STOCKS AS SKIN CURRENCIES, READ IN BATCHES, ADMITTED IN ONE OWNER BATCH; and the USD
 * estimate next to a stock-denominated skin price.
 * (2026-11-19, the owner: « more tokenized stocks usable as currencies when a skin is resold »; Grok's real-wallet test: « 0.013 NVDAc »
 *  showed no dollar value.)
 *
 * A. lireParLots (blockskins.js): at most `taille` reads in flight, results in order, a read that fails then answers is retried, one that
 *    keeps failing stays null (never a guess).
 * B. lireDevisesSkin over the 61 candidates: concurrency bounded, only a currency READ true is offered, decimals already read are reused;
 *    garderAdmises: a failed re-read keeps an admitted currency, a read false drops it, a never-read one is never added.
 * C. lotAdmettre: the owner's batch = setCurrency(stock, true) for the candidates read FALSE, nothing else.
 * D. THE PAGE admettre-devises-skins.html, RUN (its own module script, a stub DOM, a fake wallet that records what it is asked):
 *    owner -> ONE wallet_sendCalls with exactly the shown stocks; non-owner -> nothing; list changed since shown -> nothing; owner changed
 *    at the press -> nothing; an unreadable stock is never in the batch; no wallet_sendCalls -> one eth_sendTransaction per stock;
 *    a batch "confirmed" that the contract does not read back -> said, stopped.
 * E. USD estimate (app.html bcMontantSkin / bcUsdSkin, EXTRACTED and run): the Market tab's price source (marcheParAdr.prixUsd),
 *    « ≈ $X estimate » for a stock, « USD not read » without a price, nothing added for ETH / USDC; the sell form shows it by the price.
 * F. MUTANTS on COPIES: each must turn this file red; witness: the unmutated copies are green.
 * NE PROUVE PAS : a real wallet's wallet_sendCalls with 52 calls (Base Account / MetaMask untested), the owner's real signature, the
 *   rendering in a browser. The on-chain admission is proven on a fork by banc-skins-devises-lot-fork-20261119.mjs. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const fichier = (env, f) => process.env[env] || path.join(ICI, f);
const BSK = fichier('TB_DL_BSK', 'blockskins.js'), PAGE = fichier('TB_DL_PAGE', 'admettre-devises-skins.html'), APP = fichier('TB_DL_APP', 'app.html');
const S = await import(pathToFileURL(BSK).href);
const { selecteur } = await import(pathToFileURL(path.join(ICI, 'encodeur.js')).href);
let n = 0, ko = 0;
const vu = (c, m) => { n += 1; if (c) console.log('ok  ' + m); else { ko += 1; console.log('KO  ' + m); } };
const mot = (v) => '0x' + BigInt(v).toString(16).padStart(64, '0');
const SEL_ALLOWED = selecteur('currencyAllowed(address)'), SEL_DEC = selecteur('decimals()'), SEL_OWNER = selecteur('owner()'), SEL_SET = selecteur('setCurrency(address,bool)');
const adrDe = (data) => '0x' + String(data).slice(10 + 24, 10 + 64).toLowerCase();
const dodo = (ms) => new Promise((r) => setTimeout(r, ms));
const C = S.SKIN_ACTIONS_CANDIDATES;

/* ── A. lireParLots ── */
{
  let enVol = 0, max = 0;
  const essais = new Map();
  const r = await S.lireParLots([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], async (x) => {
    enVol += 1; max = Math.max(max, enVol); await dodo(3); enVol -= 1;
    const k = (essais.get(x) || 0) + 1; essais.set(x, k);
    if (x === 5 && k === 1) throw new Error('429');
    if (x === 7) return null;
    return x * 10;
  }, { taille: 4, essais: 3, attente: 1 });
  vu(max === 4, 'A1 at most `taille` reads in flight (measured ' + max + ', expected 4)');
  vu(r[0] === 10 && r[12] === 130 && r.length === 13, 'A2 the answers come back in order');
  vu(r[4] === 50 && essais.get(5) === 2, 'A3 a read that fails (429) is retried and its answer kept (' + essais.get(5) + ' tries)');
  vu(r[6] === null && essais.get(7) === 3, 'A4 a read that keeps failing stays null after `essais` tries (' + essais.get(7) + ')');
  vu(essais.get(1) === 1, 'A5 an answer at the first try is not read again');
}

/* ── B. lireDevisesSkin over the 61 ── */
const ETH = S.ETH, USDC = Object.keys(S.DEVISES_SKIN).find((a) => a !== ETH);
vu(C.length === 61, 'B0 61 candidates (registry stocks with units on Base)');
const ADMIS = new Set([ETH, USDC, ...S.SKIN_ACTIONS_PREMIERES.map((c) => c.adr), C[20].adr]);
const ILLISIBLE = new Set([C[3].adr, C[30].adr]); /* GOOGLc (admitted) and one other: their currencyAllowed read fails every time */
let enVol = 0, maxVol = 0, lecturesDec = 0;
const rpcB = async (m, p) => {
  enVol += 1; maxVol = Math.max(maxVol, enVol);
  try {
    await dodo(1);
    const to = String(p[0].to).toLowerCase(), data = String(p[0].data);
    if (to === S.BLOCKSKINS && data.startsWith('0x' + SEL_ALLOWED)) { const a = adrDe(data); if (ILLISIBLE.has(a)) throw new Error('429'); return mot(ADMIS.has(a) ? 1 : 0); }
    if (data === '0x' + SEL_DEC) { lecturesDec += 1; return mot(8); }
    throw new Error('unexpected ' + data.slice(0, 10));
  } finally { enVol -= 1; }
};
const d1 = await S.lireDevisesSkin({ rpc: rpcB, attente: 1 });
const cles = (o) => Object.keys(o).sort().join(',');
const attendues = [...ADMIS].filter((a) => !ILLISIBLE.has(a));
vu(cles(d1.admises) === attendues.sort().join(','), 'B1 offered = exactly the currencies READ true (' + Object.keys(d1.admises).length + ')');
vu(!d1.admises[C[3].adr] && !d1.admises[C[30].adr] && d1.nonLuesAdr.includes(C[3].adr) && d1.nonLuesAdr.includes(C[30].adr) && d1.nonLues.includes(C[3].sym), 'B2 an unread currency is never offered, and it is named as not read');
vu(maxVol <= 6 && maxVol > 1, 'B3 reads in parallel, never more than 6 at once (measured ' + maxVol + ')');
vu(lecturesDec === attendues.length - 2, 'B4 decimals read once per stock read true (' + lecturesDec + ')');
lecturesDec = 0;
const d2 = await S.lireDevisesSkin({ rpc: rpcB, attente: 1, connues: d1.devises });
vu(lecturesDec === 0 && cles(d2.admises) === cles(d1.admises), 'B5 on a re-read, decimals already read are reused (0 decimals read), currencyAllowed is read again');
/* garderAdmises: before = d1 PLUS GOOGLc read true on an earlier read */
const avant = { ...d1.admises, [C[3].adr]: { sym: C[3].sym, dec: 8 }, [C[40].adr]: { sym: C[40].sym, dec: 8 } };
const g = S.garderAdmises(avant, d2);
vu(!!g[C[3].adr], 'B6 a currency admitted before whose re-read FAILED stays offered (GOOGLc, 429)');
vu(!g[C[40].adr], 'B7 a currency admitted before and read FALSE now is dropped (the owner\'s switch)');
vu(!g[C[30].adr], 'B8 a currency never read true is never offered, even when its read failed');
vu(cles(S.garderAdmises({}, d2)) === cles(d2.admises), 'B9 nothing before: exactly what this read says');

/* ── C. lotAdmettre ── */
{
  const adm = C.map((c, i) => (i < 9 ? true : i === 10 ? null : false));
  const l = S.lotAdmettre(C, adm);
  vu(l.stocks.length === 51 && !l.stocks.some((c) => c.adr === C[10].adr) && !l.stocks.some((c, i) => S.SKIN_ACTIONS_PREMIERES.some((p) => p.adr === c.adr)), 'C1 the batch = the 51 read false; not one read true, not the unread one');
  vu(l.calls.length === l.stocks.length && l.calls.every((x, i) => x.to === S.BLOCKSKINS && x.value === '0x0' && x.data === '0x' + SEL_SET + l.stocks[i].adr.slice(2).padStart(64, '0') + mot(1).slice(2)),
    'C2 each call = setCurrency(that stock, true) to the skins contract, no value, in the shown order');
  vu(S.lotAdmettre(C, null).stocks.length === 0, 'C3 nothing read: an empty batch');
}

/* ── D. THE PAGE, RUN ── */
const html = fs.readFileSync(PAGE, 'utf8').replace(/\r\n/g, '\n');
const script = (html.match(/<script type="module">([\s\S]*?)<\/script>/) || ['', ''])[1];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skdl-'));
const abs = (f) => pathToFileURL(path.join(ICI, f)).href;
const modPage = path.join(tmp, 'page.mjs');
fs.writeFileSync(modPage, script.replace("from './blockskins.js'", "from '" + pathToFileURL(BSK).href + "'").replace(/from '\.\/([a-z-]+\.js)'/g, (_, f) => "from '" + abs(f) + "'"));
class El {
  constructor(id) { this.id = id; this.textContent = ''; this.className = ''; this.hidden = false; this.disabled = false; this.enfants = []; this.ecoute = {}; }
  append(...e) { this.enfants.push(...e); } addEventListener(t, f) { this.ecoute[t] = f; }
}
let visite = 0;
async function scenario({ owner, compte, admis, illisibles = new Set(), sendCalls = true, honnete = true, avantAppui = null }) {
  const ids = {}, els = (id) => (ids[id] = ids[id] || new El(id));
  globalThis.document = { querySelector: (s) => els(s.replace(/^#/, '')), createElement: (t) => new El(t) };
  const journal = { sendCalls: [], sendTx: [] }, etat = new Map(admis);
  const appliquer = (data) => { if (honnete && String(data).startsWith('0x' + SEL_SET)) etat.set(adrDe(data), BigInt('0x' + String(data).slice(74, 138)) === 1n); };
  const recu = { status: '0x1', logs: [], transactionHash: '0x' + 'ab'.repeat(32) };
  const w = {
    owner,
    async request({ method, params }) {
      if (method === 'eth_chainId') return '0x2105';
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [compte];
      if (method === 'wallet_switchEthereumChain') return null;
      if (method === 'eth_call') {
        const to = String(params[0].to).toLowerCase(), data = String(params[0].data);
        if (to !== S.BLOCKSKINS) throw new Error('unexpected call to ' + to);
        if (data === SEL_OWNER || data === '0x' + SEL_OWNER) return mot(BigInt(w.owner));
        if (data.replace(/^0x/, '').startsWith(SEL_ALLOWED)) { const a = '0x' + data.replace(/^0x/, '').slice(8 + 24, 8 + 64); if (illisibles.has(a)) throw new Error('429'); return mot(etat.get(a) ? 1 : 0); }
        throw new Error('unexpected eth_call ' + data.slice(0, 10));
      }
      if (method === 'wallet_sendCalls') {
        if (!sendCalls) { const e = new Error('Method not supported'); e.code = -32601; throw e; }
        journal.sendCalls.push(params[0]); for (const c of params[0].calls) appliquer(c.data); return { id: 'lot1' };
      }
      if (method === 'wallet_getCallsStatus') return { status: 200, receipts: [recu] };
      if (method === 'eth_getTransactionReceipt') return recu;
      if (method === 'eth_sendTransaction') { journal.sendTx.push(params[0]); appliquer(params[0].data); return recu.transactionHash; }
      throw new Error('unexpected method ' + method);
    },
  };
  globalThis.window = { ethereum: w };
  visite += 1;
  await import(pathToFileURL(modPage).href + '?v=' + visite);
  await els('bConnecter').ecoute.click();
  const montre = { lot: els('dLot').textContent, bouton: els('bAdmettre').textContent, desactive: els('bAdmettre').disabled, liste: els('dEtatListe').textContent };
  if (avantAppui) avantAppui({ etat, w });
  await els('bAdmettre').ecoute.click();
  return { journal, montre, dit: els('dEtat').textContent, etat };
}
const OWNER = '0x31e0dbc9038c82184b9fa6a90057a3ed500bde3b', AUTRE = '0x' + '5'.repeat(40);
const neufAdmis = () => new Map(C.map((c, i) => [c.adr, i < 9]));
const symDe = (cs) => cs.map((c) => c.sym).join(', ');
{ /* D1 the owner: one batch, the shown stocks */
  const r = await scenario({ owner: OWNER, compte: OWNER, admis: neufAdmis() });
  const restantes = C.slice(9);
  vu(r.montre.lot === 'The batch allows exactly these 52 stocks: ' + symDe(restantes) + '.' && r.montre.bouton === 'Allow the 52 remaining stocks in one batch' && !r.montre.desactive,
    'D1a before the press: the 52 stocks of the batch are shown, by name');
  const lot = r.journal.sendCalls[0];
  vu(r.journal.sendCalls.length === 1 && r.journal.sendTx.length === 0 && lot.atomicRequired === true && lot.version === '2.0.0' && lot.calls.length === 52,
    'D1b ONE wallet_sendCalls (2.0.0, atomic) with 52 calls; no single transaction');
  vu(lot.calls.every((c, i) => c.to === S.BLOCKSKINS && c.value === '0x0' && c.data.startsWith('0x' + SEL_SET + restantes[i].adr.slice(2).padStart(64, '0') + mot(1).slice(2))),
    'D1c each call = setCurrency(the shown stock, true), in the shown order');
  vu(/^Done\. Each stock was read back as allowed on chain/.test(r.dit) && C.every((c) => r.etat.get(c.adr) === true), 'D1d after the receipt, every stock is read back allowed: « Done »');
}
{ /* D2 not the owner */
  const r = await scenario({ owner: OWNER, compte: AUTRE, admis: neufAdmis() });
  vu(r.montre.desactive && r.journal.sendCalls.length === 0 && r.journal.sendTx.length === 0, 'D2 another wallet: the button is off and nothing is asked');
}
{ /* D3 the list changes between what is shown and the press */
  const r = await scenario({ owner: OWNER, compte: OWNER, admis: neufAdmis(), avantAppui: ({ etat }) => etat.set(C[12].adr, true) });
  vu(r.journal.sendCalls.length === 0 && r.journal.sendTx.length === 0 && /The list changed since it was shown/.test(r.dit), 'D3 the list changed since it was shown: nothing is asked, it is said');
}
{ /* D4 the owner changes between the paint and the press */
  const r = await scenario({ owner: OWNER, compte: OWNER, admis: neufAdmis(), avantAppui: ({ w }) => { w.owner = AUTRE; } });
  vu(r.journal.sendCalls.length === 0 && /not the owner/.test(r.dit), 'D4 owner() read again at the press: another owner -> nothing is asked');
}
{ /* D5 an unreadable stock */
  const r = await scenario({ owner: OWNER, compte: OWNER, admis: neufAdmis(), illisibles: new Set([C[15].adr]) });
  const lot = r.journal.sendCalls[0];
  vu(lot && lot.calls.length === 51 && !lot.calls.some((c) => c.data.includes(C[15].adr.slice(2))) && /1 could not be read: they are not in the batch/.test(r.montre.liste),
    'D5 a stock whose read fails is never in the batch (51), and the page says so');
}
{ /* D6 a wallet without wallet_sendCalls: one transaction each (3 left, to keep the bench short) */
  const admis = new Map(C.map((c, i) => [c.adr, i < 58]));
  const r = await scenario({ owner: OWNER, compte: OWNER, admis, sendCalls: false });
  vu(r.journal.sendCalls.length === 0 && r.journal.sendTx.length === 3 && r.journal.sendTx.every((t, i) => t.to === S.BLOCKSKINS && t.data === S.appelAdmettre(C[58 + i].adr).data && t.value === undefined)
    && /^Done\./.test(r.dit), 'D6 no wallet_sendCalls: one eth_sendTransaction per stock (3), each read back, then « Done »');
}
{ /* D7 the wallet says confirmed, the contract does not read it */
  const r = await scenario({ owner: OWNER, compte: OWNER, admis: neufAdmis(), honnete: false });
  vu(r.journal.sendCalls.length === 1 && /^Confirmed, but the contract does not read these as allowed: AMDc/.test(r.dit), 'D7 a batch not read back as allowed: said, stopped (never « Done »)');
}

/* ── E. USD estimate (app.html) ── */
const app = fs.readFileSync(APP, 'utf8').replace(/\r\n/g, '\n');
const fonction = (sig) => { const i = app.indexOf(sig); if (i < 0) return ''; const k = app.slice(i).search(/\n\}\n/); return k > 0 ? app.slice(i, i + k + 2) : ''; };
const srcUsd = ['function bcMontantSkin(', 'function bcPrixUsdStock(', 'function bcTexteUsd(', 'function bcUsdSkin('].map(fonction);
vu(srcUsd.every((x) => x.length > 20), 'E0 the four USD functions are in app.html');
{
  const NV = S.SKIN_ACTIONS_PREMIERES[0], AM = S.SKIN_ACTIONS_PREMIERES[1];
  const devises = { ...S.DEVISES_SKIN, [NV.adr]: { sym: 'NVDAc', dec: 8 }, [AM.adr]: { sym: 'AMZNc', dec: 8 } };
  const M = await import(pathToFileURL(path.join(ICI, 'skins-marche.js')).href);
  const ctx = { BigInt, Number, String, Map, DEVISES_SKIN: S.DEVISES_SKIN, bcDevisesSkin: () => devises, brutVersTexteSkin: M.brutVersTexte, court: (a) => String(a).slice(0, 6),
    marcheParAdr: new Map([[NV.adr, { prixUsd: 154 }], [AM.adr, { prixUsd: 0 }]]) };
  vm.createContext(ctx);
  vm.runInContext(srcUsd.join('\n'), ctx);
  const t = (brut, dv) => vm.runInContext('bcMontantSkin(' + brut + 'n, ' + JSON.stringify(dv) + ')', ctx);
  vu(t(1300000, NV.adr) === '0.013 NVDAc (≈ $2.00 estimate)', 'E1 0.013 NVDAc at the Market tab\'s $154: « 0.013 NVDAc (≈ $2.00 estimate) » — ' + t(1300000, NV.adr));
  vu(t(100000000, AM.adr) === '1 AMZNc (USD not read)', 'E2 a stock without a price read: « USD not read », never a number — ' + t(100000000, AM.adr));
  vu(t(10n ** 15n, ETH) === '0.001 ETH' && t(2000000, USDC) === '2 USDC', 'E3 ETH and USDC: nothing added');
  vu(t(1000, NV.adr) === '0.00001 NVDAc (≈ $0.0015 estimate)', 'E4 under $1: two significant digits — ' + t(1000, NV.adr));
  ctx.marcheParAdr.delete(NV.adr);
  vu(t(1300000, NV.adr) === '0.013 NVDAc (USD not read)', 'E5 no row in the Market tab\'s map: « USD not read »');
}
{
  const form = fonction('function bcFormVendreSkin(');
  vu(/bcEl\('div', \{ cls: 'bcVendre' \}, \[prix, usd, dev, duree, bv, be\]\)/.test(form) && /prix\.addEventListener\('input', majUsd\); dev\.addEventListener\('change', majUsd\);/.test(form) && /usd\.textContent = b === null \? '' : bcUsdSkin\(b, dev\.value\);/.test(form),
    'E6 the sell form: the estimate sits next to the price input and follows what is typed and the currency chosen');
  vu(/function bcPrixUsdStock\(devise\) \{\n  const mk = marcheParAdr\.get\(/.test(app) && /\$\('#bcPrix'\)\.textContent = mk && Number\(mk\.prixUsd\) > 0/.test(app), 'E7 the source is the Market panel\'s own price (marcheParAdr prixUsd), no new feed');
  vu((app.match(/\+ '\|' \+ bcCleUsd\(s\.devise\), ancien = /g) || []).length === 2, 'E8 the Market tab rows and the auction room rows repaint when a stock price arrives');
}

/* ── F. MUTANTS ── */
if (!process.env.TB_DL_SANS_MUTANTS) {
  const srcBsk = fs.readFileSync(path.join(ICI, 'blockskins.js'), 'utf8').replace(/\r\n/g, '\n').replace(/from '\.\/([a-z-]+\.js)'/g, (_, f) => "from '" + abs(f) + "'");
  const srcPage = html, srcApp = app;
  const MUTANTS = [
    ['bsk', 'an unread stock goes in the owner batch', 'filter((c, i) => admissions && admissions[i] === false)', 'filter((c, i) => admissions && admissions[i] !== true)'],
    ['bsk', 'an unread currency is offered', 'const admisLu = (i) => lus[bases.length + i] === true;', 'const admisLu = (i) => lus[bases.length + i] !== false;'],
    ['bsk', 'a failed re-read drops an admitted currency', 'if (!admises[adr] && rates.has(bas(adr))) admises[adr] = dv;', ''],
    ['bsk', 'a failed re-read keeps a currency read false', 'if (!admises[adr] && rates.has(bas(adr)))', 'if (!admises[adr])'],
    ['bsk', 'no retry', 'for (let t = 0; t < k; t += 1) {', 'for (let t = 0; t < 1; t += 1) {'],
    ['bsk', 'unbounded parallel reads', 'for (let i = 0; i < liste.length; i += n) {\n    const part = await Promise.all(liste.slice(i, i + n)', 'for (let i = 0; i < liste.length; i += liste.length) {\n    const part = await Promise.all(liste.slice(i)'],
    ['page', 'the batch is not compared with what was shown', "if (cleLot(lot) !== montre) {", 'if (false) {'],
    ['page', 'owner() not read again at the press', "dire('Reading the contract again before asking your wallet…');\n    await lireProprietaire(); await lireAdmises();", "dire('Reading the contract again before asking your wallet…');\n    await lireAdmises();"],
    ['page', 'no read-back after the batch', "      await lireAdmises(lot.stocks);\n      const pas =", '      const pas ='],
    ['app', 'a missing price becomes a number', "if (!d || p === null) return 'USD not read';", "if (!d) return 'USD not read';"],
  ];
  const fBsk = path.join(tmp, 'blockskins.js'), fPage = path.join(tmp, 'page.html'), fApp = path.join(tmp, 'app.html');
  const poser = (cible, de, vers) => {
    fs.writeFileSync(fBsk, cible === 'bsk' ? srcBsk.replace(de, vers) : srcBsk);
    fs.writeFileSync(fPage, cible === 'page' ? srcPage.replace(de, vers) : srcPage);
    fs.writeFileSync(fApp, cible === 'app' ? srcApp.replace(de, vers) : srcApp);
  };
  const lancer = () => spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, TB_DL_SANS_MUTANTS: '1', TB_DL_BSK: fBsk, TB_DL_PAGE: fPage, TB_DL_APP: fApp }, encoding: 'utf8' });
  let tues = 0;
  for (const [cible, nom, de, vers] of MUTANTS) {
    const src = { bsk: srcBsk, page: srcPage, app: srcApp }[cible];
    if (src.split(de).length !== 2) { vu(false, 'F mutant « ' + nom + ' »: pattern not found or not unique'); continue; }
    poser(cible, de, vers);
    const r = lancer(), rouges = (r.stdout.match(/^KO /gm) || []).length;
    if (r.status !== 0) tues += 1;
    vu(r.status !== 0, 'F mutant « ' + nom + ' » turns red (' + (rouges ? rouges + ' KO' : 'crash: ' + String(r.stderr).split('\n').find((l) => /Error/.test(l))) + ')');
  }
  poser('', '', '');
  const t = lancer();
  vu(t.status === 0, 'F witness: the unmutated copies are green' + (t.status ? ' — ' + (t.stdout.match(/^KO .*/gm) || []).slice(0, 2).join(' | ') + String(t.stderr).slice(0, 200) : ''));
  console.log('mutants killed: ' + tues + '/' + MUTANTS.length);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(n + ' assertions, ' + ko + ' KO' + (process.env.TB_DL_SANS_MUTANTS ? ' (no mutants)' : '') + ' ; does NOT prove a real wallet batch nor the browser rendering');
process.exit(ko ? 1 : 0);
