/* test-deployer-skins-tblock-20261122.mjs -- the page deployer-skins-tblock.html, its record (skins-tblock-deploiement.js) and its pure
 *   checks (skins-tblock-deployer.js), WITHOUT network, wallet or key.
 * A. the record: creation code = the forge artifact (sha256 AND keccak of the bytes), the artifact built from the reviewed source (sha256
 *    efc6d60d...6791592, DEPLOY.md), the masked runtime, the constructor; the SEVEN arguments re-read here from the file:line DEPLOY.md
 *    section 1 cites (parsed from DEPLOY.md itself, not from the record) and equal to its value column; the generator regenerates the record
 *    byte for byte.
 * B. skins-tblock-deployer.js (executed): creationAvec (independent abi encoding), verifierFiche, controleRuntime, controlesAvant (each
 *    DEPLOY.md section 2 failure, the age bound at 21600 / 21601), verifierRelecture (each section 4 value, the transaction), lignesApp
 *    (applied to a COPY of skins-tblock.js: the module then answers active), selectors = the compiled ABI.
 * C. the page EXECUTED in a fake DOM with a fake wallet counting eth_sendTransaction: button off until every check holds; ONE send of
 *    exactly { from, data: creationAvec(D) }, no `to`, no value; double press, late receipt, reload, refusal, stale price right before the
 *    wallet opens; the read-backs and the two lines; no fee address ever rendered.
 * D. served (SERVIS, with every import), robots Disallow.
 * MUTANTS on copies of skins-tblock-deployer.js and of the page: each must turn at least one assertion red.
 * ⛔ BOUNDS: no network, no wallet, no key. Does NOT prove: a real wallet, a real deploy on Base. ⛔ PORTABLE: process.exitCode. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ICI = path.dirname(fileURLToPath(import.meta.url));
const abs = (m) => pathToFileURL(path.join(ICI, m)).href;
const lire = (f) => fs.readFileSync(path.isAbsolute(f) ? f : path.join(ICI, f), 'utf8').replace(/\r\n/g, '\n');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const pause = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const FORGE = process.env.FORGE_PROJET || 'D:/tmp/forge-skins-tblock';
const REVU = 'efc6d60d41a019f65b3f39f5db8323091c4e576ab1c838e923c4743ee6791592'; /* the reviewed file, as the task and DEPLOY.md name it */
const { SKINS_TBLOCK_DEPLOIEMENT: D } = await import(abs('skins-tblock-deploiement.js'));
const { keccak256Hex, selecteur } = await import(abs('keccak.js'));
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-skins-tblock-'));
const R = {};
const t = (c, m) => { R[m] = !!c; };

/* ── A. the record ── */
const ART_F = path.join(FORGE, 'out/BlockSkinsTB.sol/BlockSkinsTB.json');
const art = fs.existsSync(ART_F) ? JSON.parse(fs.readFileSync(ART_F, 'utf8')) : null;
t(!!art, 'A0 the forge artifact exists (' + ART_F + ')');
const RUNTIME = art ? String(art.deployedBytecode.object).toLowerCase() : null;
{
  const o = Buffer.from(D.code.slice(2), 'hex');
  t(sha(o) === D.sha256Code && keccak256Hex(new Uint8Array(o)) === D.keccakCode && o.length === D.octetsCode, 'A1 sha256 and keccak of the record bytes recomputed (' + D.octetsCode + ' bytes, sha256 ' + D.sha256Code.slice(0, 12) + '...)');
  if (art) {
    const ab = Buffer.from(String(art.bytecode.object).slice(2), 'hex');
    t(String(art.bytecode.object).toLowerCase() === D.code && sha(ab) === D.sha256Code && keccak256Hex(new Uint8Array(ab)) === D.keccakCode, 'A2 the record code IS the artifact bytecode (sha256 and keccak equal)');
    const src = fs.readFileSync(path.join(FORGE, 'contracts/BlockSkinsTB.sol'));
    const dep = lire(path.join(FORGE, 'DEPLOY.md'));
    t(sha(src) === REVU && D.sha256Source === REVU && dep.includes('sha256 `' + REVU + '`'), 'A3 contracts/BlockSkinsTB.sol hashes to the reviewed sha256 (record and DEPLOY.md say the same)');
    const meta = typeof art.metadata === 'string' ? JSON.parse(art.metadata) : art.metadata;
    t(meta.sources['contracts/BlockSkinsTB.sol'].keccak256 === keccak256Hex(new Uint8Array(src)) && D.keccakSourceMeta === meta.sources['contracts/BlockSkinsTB.sol'].keccak256, 'A4 the artifact was built from that source (metadata keccak)');
    t(meta.compiler.version === D.compilateur && meta.settings.optimizer.runs === 200 && meta.settings.evmVersion === 'cancun', 'A5 compiler 0.8.24, 200 runs, cancun (foundry.toml)');
    const imm = Object.values(art.deployedBytecode.immutableReferences).flat().map((r) => [r.start, r.length]).sort((a, b) => a[0] - b[0]);
    let m = RUNTIME.slice(2); for (const [s, l] of imm) m = m.slice(0, 2 * s) + '0'.repeat(2 * l) + m.slice(2 * (s + l));
    t(JSON.stringify(imm) === JSON.stringify(D.immutables) && keccak256Hex(new Uint8Array(Buffer.from(m, 'hex'))) === D.runtimeKeccakMasque && (RUNTIME.length - 2) / 2 === D.runtimeOctets, 'A6 masked runtime and immutable slots = the artifact');
    const ctor = art.abi.find((x) => x.type === 'constructor').inputs.map((i) => i.type + ' ' + i.name).join();
    t(ctor === 'address tblock,address likes,address feeWallet,address dest,uint256 mintUsdE18,uint256 maxPriceAge,uint256 feeBps' && D.parametres.map((p) => p.type + ' ' + p.nom).join() === ctor, 'A7 constructor = the seven fields of DEPLOY.md, in order');
    /* the seven arguments, from DEPLOY.md's own table: its value column, and the file:line its source column cites, re-read HERE */
    const val = (k) => { const p = D.parametres.find((x) => x.nom === k); return p ? p.valeur : null; };
    const rangee = (i, nom) => (dep.match(new RegExp('^\\| ' + i + ' \\| ' + nom + ' \\|.*$', 'm')) || [''])[0];
    const premier = (s) => ((s.match(/`(0x[0-9a-fA-F]{40}|\d+)`/) || [])[1] || '').toLowerCase();
    const cite = (s) => { const m = s.match(/`D:\\tmp\\wt-tblock\\([\w.-]+):(\d+)`/); return m ? [m[1], Number(m[2])] : null; };
    const aLigne = ([f, n]) => { const l = lire(f).split('\n')[n - 1] || ''; return ((l.match(/(0x[0-9a-fA-F]{40})/) || l.match(/(\d{3,})/) || [])[1] || '').toLowerCase(); };
    const noms = ['tblock', 'likes', 'feeWallet', 'dest', 'mintUsdE18', 'maxPriceAge', 'feeBps'];
    noms.forEach((nom, i) => {
      const r = rangee(i + 1, nom), c = cite(r), v = val(nom);
      const deDeploy = premier(r);
      if (c) t(v && deDeploy === v && aLigne(c) === v, 'A8.' + (i + 1) + ' ' + nom + ' = ' + v + ' = DEPLOY.md value = ' + c.join(':') + ' re-read here');
      else t(v && deDeploy === v, 'A8.' + (i + 1) + ' ' + nom + ' = ' + v + ' = DEPLOY.md value (' + (r.match(/SPEC\.md D\d+/) || ['?'])[0] + ')');
    });
    const spec = lire(path.join(FORGE, 'SPEC.md'));
    t(spec.includes('| mintUsdE18 | `' + val('mintUsdE18') + '` ($1) | D1 |') && spec.includes('| feeBps | `' + val('feeBps') + '` | D5 |'),'A9 mintUsdE18 and feeBps = the SPEC.md deploy table (D1, D5)');
    t(/export const TBLOCK = '0xb200000000000000000000ba9bf8330307f8830e';/.test(lire('economie.js')) && lire('economie.js').includes("export const TBLOCK = '" + val('tblock') + "'")
      && lire('frais-creation.js').includes("export const FEE_WALLET = '" + val('feeWallet') + "'") && lire('blockskins.js').includes('export const SKIN_FRAIS_BPS = ' + val('feeBps') + 'n;'), 'A10 cross-checks: economie.js TBLOCK, frais-creation.js FEE_WALLET, blockskins.js SKIN_FRAIS_BPS');
    const { ADRESSES_PACK_V3 } = await import(abs('economie-v3-pack-deploye.js'));
    t(ADRESSES_PACK_V3.V === val('dest') && lire('economie-v3-pack-deploye.js').split('\n')[14].includes("lettre: 'V', adresse: '" + val('dest') + "'"), 'A11 dest = the holders vault V3 (economie-v3-pack-deploye.js:15, letter V)');
    const tmp = path.join(DOSSIER, 'fiche.js');
    try {
      execFileSync(process.execPath, ['preparer-deploiement-skins-tblock.mjs'], { cwd: path.join(ICI, 'contracts'), env: { ...process.env, SORTIE: tmp, FORGE_PROJET: FORGE }, stdio: ['ignore', 'pipe', 'pipe'] });
      t(fs.readFileSync(tmp, 'utf8').replace(/\r\n/g, '\n') === lire('skins-tblock-deploiement.js'), 'A12 the generator, run again, writes the record byte for byte');
    } catch (e) { t(false, 'A12 the generator: ' + String(e.stderr || e.message).slice(0, 160)); }
  }
  t(D.chaine === 8453 && D.contrat === 'BlockSkinsTB' && D.adresse === null && D.bloc === null && Object.isFrozen(D) && Object.isFrozen(D.parametres) && o.length + 224 <= 49152, 'A13 Base, BlockSkinsTB, not deployed, frozen, creation under EIP-3860');
}

/* ── B. the pure module ── */
const ACCT = '0x' + 'de'.repeat(20), NEUF = '0x' + '9c'.repeat(20), NOW = 1795339966n;
const A = Object.fromEntries(D.parametres.map((p) => [p.nom, p.valeur]));
const w64 = (x) => BigInt(x).toString(16).padStart(64, '0');
const aw = (a) => '0x' + String(a).toLowerCase().slice(2).padStart(64, '0');
const ENC = D.code + D.parametres.map((p) => (p.type === 'address' ? p.valeur.slice(2).padStart(64, '0') : w64(p.valeur))).join('');
const S = (s) => selecteur(s);
/* a fake chain: answers by (to, selector); `x` overrides */
function chaine(x = {}) {
  const c = { chaine: '0x2105', codes: { [A.tblock]: '0x6001', [A.likes]: '0x6002', [A.dest]: '0x6003' }, likes: { [S('TBLOCK()')]: aw(A.tblock), [S('price()')]: '0x' + w64(6113121154704n), [S('priceSetAt()')]: '0x' + w64(NOW - 7199n) },
    now: NOW, sim: RUNTIME, simErreur: null, neuf: null, ...x };
  c.rpc = async (method, params) => {
    if (method === 'eth_chainId') return c.chaine;
    if (method === 'eth_getCode') return (c.codes[String(params[0]).toLowerCase()] ?? (String(params[0]).toLowerCase() === NEUF ? RUNTIME : '0x'));
    if (method === 'eth_getBlockByNumber') return { timestamp: '0x' + c.now.toString(16) };
    if (method === 'eth_call') {
      const { to, data } = params[0];
      if (!to) { if (c.simErreur) throw new Error(c.simErreur); return c.sim; }
      const s = data.slice(0, 10), m = String(to).toLowerCase() === A.likes ? c.likes : String(to).toLowerCase() === NEUF ? c.neuf : null;
      if (!m || !(s in m)) throw new Error('execution reverted');
      return m[s];
    }
    throw new Error('unexpected ' + method);
  };
  return c;
}
const relus = (x = {}) => ({ 'TBLOCK()': aw(A.tblock), 'LIKES()': aw(A.likes), 'FEE_WALLET()': aw(A.feeWallet), 'DEST()': aw(A.dest), 'MINT_USD_E18()': '0x' + w64(A.mintUsdE18), 'MAX_PRICE_AGE()': '0x' + w64(A.maxPriceAge), 'FEE_BPS()': '0x' + w64(A.feeBps), ...x });
const parSel = (lu) => Object.fromEntries(Object.entries(lu).map(([k, v]) => [S(k), v]));

let nCopies = 0;
async function chargerModule(src) {
  const f = path.join(DOSSIER, 'skins-tblock-deployer-' + (nCopies += 1) + '.mjs');
  fs.writeFileSync(f, src.split("from './keccak.js'").join("from '" + abs('keccak.js') + "'"));
  return import(pathToFileURL(f).href);
}
async function scenariosB(src) {
  const Q = {};
  const q = (c, m) => { Q[m] = !!c; };
  try {
    const M = await chargerModule(src);
    q(M.creationAvec(D) === ENC && (ENC.length - 2) / 2 === D.octetsCode + 224, 'B1 creationAvec = the frozen code ++ the 7 words (encoded independently here)');
    const bad = (p) => { try { M.creationAvec({ ...D, parametres: p }); return false; } catch (_) { return true; } };
    q(bad(D.parametres.slice(0, 6)) && bad(D.parametres.map((p, i) => (i === 3 ? { ...p, valeur: '0x1234' } : p))) && bad(D.parametres.map((p, i) => (i === 3 ? { ...p, valeur: '0x' + '0'.repeat(40) } : p)))
      && bad([D.parametres[1], D.parametres[0], ...D.parametres.slice(2)]), 'B2 a missing, short, zero or reordered argument is refused');
    q(M.verifierFiche(D, D.sha256Code, D.keccakCode).intacte && !M.verifierFiche(D, '0'.repeat(64), D.keccakCode).intacte && !M.verifierFiche(D, D.sha256Code, '0x' + '0'.repeat(64)).intacte
      && !M.verifierFiche({ ...D, chaine: 84532 }, D.sha256Code, D.keccakCode).intacte && !M.verifierFiche({ ...D, adresse: NEUF }, D.sha256Code, D.keccakCode).intacte, 'B3 verifierFiche: true record accepted; sha256, keccak, chain, already-deployed refused');
    if (RUNTIME) {
      let rempli = RUNTIME.slice(2); for (const [s, l] of D.immutables) rempli = rempli.slice(0, 2 * s) + 'ab'.repeat(l) + rempli.slice(2 * (s + l));
      const autre = RUNTIME.slice(0, 200) + (RUNTIME[200] === '0' ? '1' : '0') + RUNTIME.slice(201);
      q(M.controleRuntime(D, '0x' + rempli).length === 0 && M.controleRuntime(D, autre).length === 1 && M.controleRuntime(D, '0x').length === 1, 'B4 controleRuntime: immutables filled = OK; one changed byte or no code = KO');
    }
    const av = async (x, o = { from: ACCT }) => M.controlesAvant(D, chaine(x).rpc, o);
    const bon = await av();
    q(bon.ok && bon.lignes.length === 8 && bon.lignes.every((l) => l.ok), 'B5 controlesAvant: all good -> 8 lines OK (' + bon.lignes.map((l) => l.vu).join(' | ').slice(0, 90) + ')');
    const k = (r, mot) => !r.ok && r.lignes.some((l) => !l.ok && l.quoi.includes(mot));
    const hb = await av({ chaine: '0x1' });
    q(k(hb, 'Network') && hb.lignes.length === 2, 'B6 wrong chain: KO, the other reads are not run');
    q(k(await av({ likes: { ...chaine().likes, [S('TBLOCK()')]: aw('0x' + '11'.repeat(20)) } }), 'TBLOCK()'), 'B7 likes.TBLOCK() is another token: KO');
    q(k(await av({ likes: { ...chaine().likes, [S('price()')]: '0x' + w64(0) } }), 'price()'), 'B8 price() = 0: KO');
    q((await av({ likes: { ...chaine().likes, [S('priceSetAt()')]: '0x' + w64(NOW - 21600n) } })).ok, 'B9 price exactly 21600 s old: OK (the bound is <=)');
    q(k(await av({ likes: { ...chaine().likes, [S('priceSetAt()')]: '0x' + w64(NOW - 21601n) } }), 'old'), 'B10 price 21601 s old: KO');
    q(k(await av({ likes: { ...chaine().likes, [S('priceSetAt()')]: '0x' + w64(0) } }), 'old'), 'B11 priceSetAt() = 0 (never set): KO');
    for (const [nom, quoi] of [['dest', 'Holders vault'], ['likes', 'Price source (hearts'], ['tblock', 'TBLOCK token has code']]) q(k(await av({ codes: { ...chaine().codes, [A[nom]]: '0x' } }), quoi), 'B12 no code at ' + nom + ': KO');
    q(k(await av({ simErreur: 'execution reverted: BadAddress()' }), 'Simulated') && k(await av({ sim: '0x6000' }), 'Simulated'), 'B13 simulation reverts or gives another code: KO');
    q((await av({}, {})).lignes.length === 7, 'B14 without a connected wallet: no simulation line');
    const rel = (lu = relus(), tx = { from: ACCT, to: null, input: ENC }, code = RUNTIME) => M.verifierRelecture(D, { code, lu, tx, compte: ACCT });
    const rb = rel();
    q(rb.bon && rb.lignes.length === 11, 'B15 verifierRelecture: everything as signed -> 11 lines OK');
    for (const s of ['TBLOCK()', 'LIKES()', 'FEE_WALLET()', 'DEST()']) q(!rel(relus({ [s]: aw('0x' + '22'.repeat(20)) })).bon, 'B16 ' + s + ' differs: KO');
    for (const s of ['MINT_USD_E18()', 'MAX_PRICE_AGE()', 'FEE_BPS()']) q(!rel(relus({ [s]: '0x' + w64(1) })).bon && !rel(relus({ [s]: null })).bon, 'B17 ' + s + ' differs or not read: KO');
    q(!rel(relus(), { from: NEUF, to: null, input: ENC }).bon && !rel(relus(), { from: ACCT, to: NEUF, input: ENC }).bon && !rel(relus(), { from: ACCT, to: null, input: D.code }).bon && !rel(relus(), null).bon, 'B18 another signer, a recipient, other data, no transaction: KO');
    if (RUNTIME) q(!rel(relus(), undefined, '0x').bon, 'B19 no code at the new address: KO');
    const L = M.lignesApp(NEUF.toUpperCase().replace('0X', '0x'), '0x39dc5a8');
    q(L[0] === "export const SKINS_TBLOCK_ADDRESS = '" + NEUF + "';" && L[1] === 'export const SKINS_TBLOCK_BLOCK = 60671400;', 'B20 lignesApp: lowercase address, decimal block');
    const sk = lire('skins-tblock.js');
    const f = path.join(DOSSIER, 'skins-tblock-' + nCopies + '.mjs');
    /* the two lines replace whatever the switch holds today (null before the deploy, the receipt's values after it) */
    /* 2026-11-23 (switch V4): skins-tblock.js imports the V4 receipts record: the copy gets it beside it */
    fs.writeFileSync(path.join(DOSSIER, 'economie-v4-pack-deploye.js'), lire('economie-v4-pack-deploye.js'));
    fs.writeFileSync(f, sk.replace(/^export const SKINS_TBLOCK_ADDRESS = [^;\n]*;$/m, () => L[0]).replace(/^export const SKINS_TBLOCK_BLOCK = [^;\n]*;$/m, () => L[1]));
    const SK = await import(pathToFileURL(f).href);
    q(SK.SKINS_TBLOCK_ADDRESS === NEUF && SK.SKINS_TBLOCK_BLOCK === 60671400 && SK.skinsTblockActif() === true, 'B21 the two lines, put in a COPY of skins-tblock.js: the module answers active');
    if (art) {
      const mi = art.methodIdentifiers;
      q(M.LECTURES.length === 7 && M.LECTURES.every(([s, d]) => '0x' + mi[s] === d), 'B22 the 7 read-back selectors = the compiled ABI');
      const ps = JSON.parse(fs.readFileSync(path.join(FORGE, 'out/BlockSkinsTB.sol/ISkinsPriceSource.json'), 'utf8')).methodIdentifiers;
      q(['TBLOCK()', 'price()', 'priceSetAt()'].every((s) => '0x' + ps[s] === S(s)), 'B23 the price source reads = the compiled interface');
    }
  } catch (e) { Q['B (exception) ' + String(e && e.stack).slice(0, 160)] = false; }
  return Q;
}

/* ── C. the page, executed ── */
function dom() {
  const els = new Map();
  const el = (sel) => {
    if (!els.has(sel)) {
      const x = { sel, textContent: '', innerHTML: '', hidden: false, disabled: false, className: '', l: {},
        addEventListener(ty, f) { (this.l[ty] = this.l[ty] || []).push(f); },
        async clic() { if (this.disabled || this.hidden) return false; await Promise.all((this.l.click || []).map((f) => f({ target: this }))); return true; } };
      els.set(sel, x);
    }
    return els.get(sel);
  };
  return { els, document: { querySelector: el } };
}
function etatInitial(page, Dm) {
  for (const m of page.matchAll(/<(?:button|dl|div)[^>]*id="(\w+)"[^>]*>/g)) { const e = Dm.document.querySelector('#' + m[1]); e.hidden = /\shidden[\s>]/.test(m[0]); e.disabled = /\sdisabled[\s>]/.test(m[0]); }
}
function wallet(x = {}) {
  const c = chaine(x.chaine || {});
  const w = { envois: [], appels: [], polls: 0, recuApres: 0, statut: '0x1', refuse: null, lu: relus(), apresConnexion: null, ...x, c };
  w.ethereum = {
    on() {},
    async request({ method, params }) {
      w.appels.push(method);
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') { if (w.apresConnexion) { const f = w.apresConnexion; w.apresConnexion = null; setTimeout(f, 0); } return [ACCT]; }
      if (method === 'wallet_switchEthereumChain') return null;
      if (method === 'eth_sendTransaction') {
        if (w.refuse) { const e = new Error('User rejected'); e.code = w.refuse; throw e; }
        w.envois.push(params[0]);
        return '0x' + String(w.envois.length).padStart(2, '0').repeat(32);
      }
      if (method === 'eth_getTransactionReceipt') { w.polls += 1; return w.polls > w.recuApres ? { status: w.statut, contractAddress: w.statut === '0x1' ? NEUF : null, blockNumber: '0x39dc5a8', transactionHash: params[0] } : null; }
      if (method === 'eth_getTransactionByHash') { const e = w.envois[w.envois.length - 1]; return e ? { from: e.from, to: e.to || null, input: e.data, hash: params[0] } : null; }
      if (method === 'eth_call' && String(params[0].to || '').toLowerCase() === NEUF) { c.neuf = parSel(w.lu); }
      return c.rpc(method, params);
    },
  };
  return w;
}
const temporaires = [];
let kp = 0;
async function monter(page, w, store) {
  const script = (page.match(/<script type="module">([\s\S]*?)<\/script>/) || ['', ''])[1];
  const s = script.replace(/creerEnvoiCreation\(\{/g, 'creerEnvoiCreation({ pasMs: 0, essais: 3, ');
  const f = path.join(ICI, '.tmp-skins-tblock-' + process.pid + '-' + (kp += 1) + '.mjs');
  fs.writeFileSync(f, s); temporaires.push(f);
  const Dm = dom(); etatInitial(page, Dm);
  globalThis.document = Dm.document;
  globalThis.window = { ethereum: w.ethereum, localStorage: store, addEventListener() {} };
  await import(pathToFileURL(f).href);
  for (let i = 0; i < 100 && !/ok|ko/.test(Dm.document.querySelector('#dVerif').className); i++) await pause(2);
  return Dm;
}
const magasin = () => { const m = new Map(); return { getItem: (x) => (m.has(x) ? m.get(x) : null), setItem: (x, v) => { m.set(x, String(v)); }, removeItem: (x) => { m.delete(x); } }; };
const LEAK = /a6cf99|0xa6cf|f0f5d4/i;
async function scenariosC(page) {
  const Q = {};
  const q = (c, m) => { Q[m] = !!c; };
  const $ = (Dm, s) => Dm.document.querySelector(s);
  const etat = (Dm) => $(Dm, '#dEtat').textContent;
  const fuite = (Dm) => [...Dm.els.values()].some((e) => LEAK.test(e.textContent) || LEAK.test(e.innerHTML));
  try {
    {
      const w = wallet(); const Dm = await monter(page, w, magasin());
      q($(Dm, '#dVerif').className.includes('ok') && $(Dm, '#bDeployer').disabled === true, 'C1 fingerprint OK in the page; Deploy off before a wallet is connected');
      q(/Destination of the 90 % \(holders vault V3\)/.test($(Dm, '#dParams').innerHTML) && $(Dm, '#dParams').innerHTML.includes(A.dest) && /Fixed forever at deploy/.test($(Dm, '#dParams').innerHTML)
        && $(Dm, '#dParams').innerHTML.includes(D.sha256Code) && $(Dm, '#dParams').innerHTML.includes(D.keccakCode) && $(Dm, '#dParams').innerHTML.includes(A.likes) && $(Dm, '#dParams').innerHTML.includes(A.mintUsdE18), 'C2 the page shows the 7 arguments, dest labelled as the 90 % destination fixed forever, both code hashes');
      await $(Dm, '#bConnecter').clic();
      q(($(Dm, '#dAvant').innerHTML.match(/class="ln ok"/g) || []).length === 8 && $(Dm, '#bDeployer').disabled === false, 'C3 connected: 8 checks shown OK, Deploy on');
      await $(Dm, '#bDeployer').clic();
      const e = w.envois[0] || {};
      q(w.envois.length === 1 && e.from === ACCT && e.data === ENC && !('to' in e) && (!('value' in e) || BigInt(e.value) === 0n), 'C4 ONE send: { from: the connected wallet, data: code ++ the 7 words }, no `to`, no value');
      q($(Dm, '#rAdr').textContent === NEUF && $(Dm, '#rBloc').textContent === '60671400' && ($(Dm, '#rLu').innerHTML.match(/class="ln ok"/g) || []).length === 11 && !/class="ln ko"/.test($(Dm, '#rLu').innerHTML), 'C5 after the receipt: contract address and block from the receipt, 11 read-back lines OK');
      q($(Dm, '#dApp').hidden === false && $(Dm, '#rApp').textContent === "export const SKINS_TBLOCK_ADDRESS = '" + NEUF + "';\nexport const SKINS_TBLOCK_BLOCK = 60671400;", 'C6 the two lines for skins-tblock.js, exactly');
      q($(Dm, '#bDeployer').disabled === true && /every value reads back as signed/.test(etat(Dm)), 'C7 deployed: Deploy off, the page says so');
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1, 'C8 Deploy pressed again after success: still ONE send');
      q(!fuite(Dm), 'C9 the fee wallet address is never rendered (shown by name)');
    }
    {
      const w = wallet(); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic();
      await Promise.all([$(Dm, '#bDeployer').clic(), $(Dm, '#bDeployer').clic()]);
      q(w.envois.length === 1, 'C10 two quick presses: ONE send');
    }
    {
      const w = wallet({ chaine: { likes: { ...chaine().likes, [S('priceSetAt()')]: '0x' + w64(NOW - 21601n) } } }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic();
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 0 && $(Dm, '#bDeployer').disabled === true && /class="ln ko"/.test($(Dm, '#dAvant').innerHTML), 'C11 stale stored price: the KO line shown, Deploy off, nothing sent');
    }
    {
      const w = wallet({ chaine: { chaine: '0x1' } }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic();
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 0 && $(Dm, '#bDeployer').disabled === true && /Network is Base/.test($(Dm, '#dAvant').innerHTML), 'C12 wallet on another chain: Deploy off, nothing sent');
    }
    {
      const w = wallet(); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic();
      w.c.likes = { ...w.c.likes, [S('price()')]: '0x' + w64(0) }; /* the price falls to 0 between the checks and the press */
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 0 && /Nothing was sent/.test(etat(Dm)) && $(Dm, '#bDeployer').disabled === true, 'C13 a check fails right before the wallet opens: nothing sent');
    }
    const st = magasin();
    {
      const w = wallet({ recuApres: 1e9 }); const Dm = await monter(page, w, st); await $(Dm, '#bConnecter').clic();
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1 && $(Dm, '#bDeployer').disabled === true && $(Dm, '#bRevoir').hidden === false && $(Dm, '#rTx').textContent === '0x' + '01'.repeat(32), 'C14 late receipt: ONE send, the hash kept and shown, Deploy off, Check again offered');
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1, 'C15 Deploy pressed again while unconfirmed: nothing sent');
      /* the same browser and wallet, the page reloaded (a page mount replaces the globals: the first page is not used after this) */
      const D2 = await monter(page, w, st); await $(D2, '#bConnecter').clic(); await $(D2, '#bDeployer').clic();
      q(w.envois.length === 1 && $(D2, '#bDeployer').disabled === true && $(D2, '#bRevoir').hidden === false && $(D2, '#rTx').textContent === '0x' + '01'.repeat(32), 'C16 page reloaded after a send (same browser): Deploy off, the hash shown, Check again offered, nothing sent');
      w.recuApres = 0;
      await $(D2, '#bRevoir').clic();
      q(w.envois.length === 1 && /every value reads back as signed/.test(etat(D2)) && $(D2, '#dApp').hidden === false && $(D2, '#rAdr').textContent === NEUF, 'C17 Check again after the reload: receipt and read-backs, the two lines, still ONE send');
    }
    {
      const w = wallet({ refuse: 4001 }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic();
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 0 && /declined/.test(etat(Dm)) && $(Dm, '#bDeployer').disabled === false, 'C18 declined in the wallet: nothing sent, Deploy on again');
    }
    {
      const w = wallet({ lu: relus({ 'DEST()': aw('0x' + '33'.repeat(20)) }) }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic();
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1 && /Do not switch the app/.test(etat(Dm)) && $(Dm, '#dApp').hidden === true && /class="ln ko"/.test($(Dm, '#rLu').innerHTML), 'C19 DEST() reads back another address: KO shown, no lines for the app');
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1, 'C20 after a bad read-back: no second send');
    }
    {
      const w = wallet({ statut: '0x0' }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic();
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1 && /no contract was created/.test(etat(Dm)) && $(Dm, '#dApp').hidden === true, 'C21 receipt status 0: the page says no contract was created, no lines for the app');
    }
    const script = (page.match(/<script type="module">([\s\S]*?)<\/script>/) || ['', ''])[1];
    q(!/eth_sendTransaction/.test(script) && /import \{ creerEnvoiCreation, phraseEnvoi \} from '\.\/envoi-creation\.js';/.test(script) && /creerEnvoiCreation\(\{ eth, chaineHex: CHAINE_HEX, creation, cle: CLE, stockage \}\)/.test(script), 'C22 the page sends only through envoi-creation.js (no eth_sendTransaction of its own)');
    q(!/private|mnemonic|signTypedData|personal_sign|eth_sign\b|\.env\b/i.test(script) && !/real money/i.test(page) && /<meta name="robots" content="noindex">/.test(page) && /<html lang="en">/.test(page), 'C23 no key, no message signature, no "real money", noindex, English');
    q(!/writeFile|skins-tblock\.js'/.test(script), 'C24 the page never imports or writes skins-tblock.js');
  } catch (e) { Q['C (exception) ' + String(e && e.stack).slice(0, 200)] = false; }
  return Q;
}

/* ── D. served ── */
{
  const srv = lire('serveur-web.js');
  const bloc = srv.match(/const SERVIS\s*=\s*\[([\s\S]*?)\];/);
  const servis = new Set(bloc ? [...bloc[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : []);
  const importsDe = (x) => [...x.matchAll(/(?:^|\s)import\s+(?:[^'";]*?from\s*)?['"](\.\/[^'"]+)['"]/g)].map((m) => m[1].slice(2));
  const vus = new Set(), manquants = [];
  const suivre = (f, depuis) => { if (!servis.has(f)) { manquants.push(f + ' (imported by ' + depuis + ')'); return; } if (vus.has(f)) return; vus.add(f); for (const i of importsDe(lire(f))) suivre(i, f); };
  suivre('deployer-skins-tblock.html', 'witness');
  t(manquants.length === 0 && ['skins-tblock-deploiement.js', 'skins-tblock-deployer.js', 'envoi-creation.js', 'keccak.js', 'frais-creation.js'].every((f) => vus.has(f)), 'D1 deployer-skins-tblock.html and its ' + (vus.size - 1) + ' modules are served' + (manquants.length ? ' -- MISSING: ' + manquants.join(', ') : ''));
  const avant = manquants.length; suivre('no-such-module.js', 'witness');
  t(manquants.length === avant + 1, 'D2 witness: a module missing from the list IS reported');
  t(/'Disallow: \/deployer-skins-tblock\.html'/.test(srv), 'D3 robots.txt: Disallow /deployer-skins-tblock.html');
}

let n = 0, ko = 0;
const SRC = lire('skins-tblock-deployer.js'), PAGE = lire('deployer-skins-tblock.html');
try {
  Object.assign(R, await scenariosB(SRC), await scenariosC(PAGE));
  for (const [k, v] of Object.entries(R)) { n += 1; if (v) console.log('ok  ' + k); else { ko += 1; console.log('KO  ' + k); } }
  const remplacer = (s, a, b) => { if (!s.includes(a)) throw new Error('mutant without a target: ' + a.slice(0, 60)); return s.split(a).join(b); };
  const MUTANTS = [
    ['module', 'address encoded on 20 bytes', "return v.slice(2).padStart(64, '0');", 'return v.slice(2);'],
    ['module', 'chain not checked', 'if (!t(base, ', 'if (!t(true, '],
    ['module', 'likes.TBLOCK() not compared', 'tb !== null && tb === A.tblock', 'tb !== null'],
    ['module', 'price 0 accepted', 'prix !== null && prix > 0n', 'prix !== null'],
    ['module', 'age bound < instead of <=', 'age <= max', 'age < max'],
    ['module', 'age not checked', 'age >= 0n && age <= max', 'age >= 0n'],
    ['module', 'dest code not read', "['dest', 'Holders vault (V3) has code']", "['tblock', 'Holders vault (V3) has code']"],
    ['module', 'simulation ignored', "const ko = err ? ['reverts: ' + err] : controleRuntime(D, sim);", 'const ko = [];'],
    ['module', 'signed data not compared', "bas(tx.input || tx.data) === creation", 'true'],
    ['module', 'signer not compared', 'bas(tx.from) === bas(compte)', 'true'],
    ['module', 'address read-backs not compared', 't(v !== null && v === A[n], s', 't(v !== null, s'],
    ['module', 'number read-backs not compared', 't(v !== null && v === BigInt(A[n]), s', 't(v !== null, s'],
    ['module', 'runtime not compared', "return keccak256Hex(octetsDe(h)) === D.runtimeKeccakMasque ? [] : ['the code is not the frozen build'];", 'return [];'],
    ['module', 'fingerprint ignored', "if (sha256Code !== D.sha256Code) pourquoi.push('sha256 fingerprint differs');", ''],
    ['page', 'Deploy not gated on the checks', '$(\'#bDeployer\').disabled = !compte || !intacte || !avantOk ||', '$(\'#bDeployer\').disabled = !compte || !intacte ||'],
    ['page', 'no re-check before the wallet opens', "if (!c.ok) { dire('A check does not hold any more (see above). Nothing was sent.', 'note ko'); return; }", ''],
    ['page', 'lines for the app shown before a good read-back', 'if (v.bon) {\n    adresse = a;', '{\n    adresse = a;'],
    ['page', 'fee wallet shown raw', 'const vis = (x) => esc(maskFeeAddresses(x));', 'const vis = (x) => esc(x);'],
    ['page', 'block typed, not from the receipt', "lignesApp(a, r.recu.blockNumber)", "lignesApp(a, '0x1')"],
  ];
  let tues = 0;
  for (const [ou, nom, a, b] of MUTANTS) {
    let rouges = [];
    try {
      const Rm = ou === 'module' ? await scenariosB(remplacer(SRC, a, b)) : await scenariosC(remplacer(PAGE, a, b));
      rouges = Object.entries(Rm).filter(([, v]) => !v).map(([k]) => k);
    } catch (e) { rouges = ['(load) ' + String(e && e.message).slice(0, 80)]; }
    n += 1;
    if (rouges.length) { tues += 1; console.log('ok  mutant killed: ' + nom + ' -> ' + rouges.slice(0, 2).join(', ').slice(0, 140)); } else { ko += 1; console.log('KO  mutant ALIVE: ' + nom); }
  }
  console.log((ko ? 'FAIL ' : 'OK ') + (n - ko) + '/' + n + ', mutants ' + tues + '/' + MUTANTS.length + ' killed - does NOT prove the page in a real browser, a real wallet, nor a deploy on Base');
} finally {
  for (const f of temporaires) fs.rmSync(f, { force: true });
  try { fs.rmSync(DOSSIER, { recursive: true, force: true }); } catch (_) { /* temp dir */ }
  delete globalThis.document; delete globalThis.window;
}
if (ko) process.exitCode = 1;
