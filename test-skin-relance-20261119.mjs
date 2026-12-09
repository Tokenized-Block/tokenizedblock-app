/* test-skin-relance-20261119.mjs — RELIST A SKIN WHOSE AUCTION ENDED WITH NO BID (owner, 2026-11-19, the live auction room:
 *   "Skin #2 dresses UNIT · Auction ended · no bid — it goes back to its seller · anyone can settle it · [Settle ended auction]" and
 *   "there is no button to relaunch the bid on it").
 * AFFIRMS:
 *  A. PURE (skins-marche.js; RL_SKM = a copy): pourquoiPasRelancer / peutRelancer — only an ENDED auction, with NO bid, and only for
 *     its SELLER; every other case says why. appelsRelance = [settle(id), startAuction(id, ...)] or [settle(id), list(id, ...)], both on
 *     the skin's own contract, built by the existing builders of blockskins.js.
 *  B. relectureAvantSigner('RELANCE_*'): the skin READ AGAIN decides (a bid that came, an auction not ended, another wallet = refused).
 *  C. WIRING (app.html; RL_APP = a copy): the row (skmLigne, shared by the Market tab and the auction room) offers the relist form;
 *     bcActionMarche maps it to RELANCE_*, checks the currency and the rules read on chain, states the 90 / 10 split, signs through
 *     bcSignerRelance (envoyerLotAtomique, sansRepliV1) with a fallback to bcSigner only when nothing was sent; 40 px buttons.
 *  D. THE REAL CODE OF THE APP, RUN (skmLigne, bcFormVendreSkin, bcActionMarche, bcSignerRelance extracted from app.html) in a small
 *     simulated DOM, a chain that answers skinsPage, and a wallet double that SENDS NOTHING and records what it is asked.
 *  E. MUTANTS on copies: each must turn this file red; witness: the unmutated run is green.
 * DOES NOT PROVE: a real wallet click, the rendering in a browser at 375 px, a real transaction. The on-chain behaviour (settle + new
 *   auction in one batch, non-seller refused) is proven on a fork by banc-skin-relance-fork-20261119.mjs. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const APP = process.env.RL_APP || path.join(ICI, 'app.html');
const SKM = process.env.RL_SKM || path.join(ICI, 'skins-marche.js');
let n = 0, ko = 0;
const vu = (c, m) => { n += 1; if (c) console.log('ok  ' + m); else { ko += 1; console.log('KO  ' + m); } };

const M = await import(pathToFileURL(SKM).href);
const S = await import(pathToFileURL(path.join(ICI, 'blockskins.js')).href);

const MOI = '0x31e0dbc9038c82184b9fa6a90057a3ed500bde3b', AUTRE = '0x' + '5'.repeat(40), BIDDER = '0x' + '7'.repeat(40);
const UNIT = '0xb2000000000000000000007afa7ed748b0874f27', USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', ETH = S.ETH;
const K = String(S.BLOCKSKINS).toLowerCase();
const rec = { id: 'random', angle: 159, h: [43, 218, 337], cube: 280, noyau: 75, fond: 51 };
const T = Math.floor(Date.now() / 1000);
/* skin #2: an auction that ENDED a minute ago, with NO bid, listed by MOI (the owner's report) */
const sk = (o) => ({ tokenId: 2n, detenteur: MOI, block: UNIT, recette: rec, enVente: true, enchere: true, devise: USDC, prix: 1_000_000n, fin: T - 60, encherisseur: ETH, offre: 0n, ...o });

/* ── A. PURE ── */
const pq = (s, moi, t = T) => (typeof M.pourquoiPasRelancer === 'function' ? M.pourquoiPasRelancer(s, moi, t) : 'missing');
vu(pq(sk({}), MOI) === null && M.peutRelancer(sk({}), MOI, T) === true, 'A1 ended, no bid, this wallet its seller: it can be relisted');
vu(pq(sk({}), MOI.toUpperCase().replace('0X', '0x')) === null, 'A2 the seller in upper case is recognised');
vu(/Only its seller/.test(pq(sk({}), AUTRE) || '') && M.peutRelancer(sk({}), AUTRE, T) === false, 'A3 another wallet: refused, "Only its seller can relist"');
vu(/has a bid/.test(pq(sk({ offre: 2_000_000n, encherisseur: BIDDER }), MOI) || ''), 'A4 a bid: refused (settling pays the seller, the winner gets the skin)');
vu(/has a bid/.test(pq(sk({ encherisseur: BIDDER }), MOI) || ''), 'A5 a bidder without an amount read: still refused (never guessed as no bid)');
vu(/not ended yet/.test(pq(sk({ fin: T + 3600 }), MOI) || ''), 'A6 a live auction: refused, "not ended yet"');
vu(/not in an auction/.test(pq(sk({ enchere: false }), MOI) || '') && /not in an auction/.test(pq(sk({ enVente: false }), MOI) || ''), 'A7 a fixed price, or a skin not listed: refused');
vu(/Connect the wallet/.test(pq(sk({}), null) || ''), 'A8 no wallet: refused, "Connect the wallet that listed this skin"');
vu(pq(sk({ fin: T }), MOI, T) === null, 'A9 at the exact end second it is ended (the contract: block.timestamp >= end)');
let ar = [], lr = [];
try { ar = M.appelsRelance({ tokenId: 2n, devise: USDC, brut: 2_500_000n, duree: 3600n, enchere: true, contrat: K }); } catch (_) { ar = []; }
try { lr = M.appelsRelance({ tokenId: 2n, devise: USDC, brut: 2_500_000n, enchere: false, contrat: K }); } catch (_) { lr = []; }
vu(ar.length === 2 && ar[0].data === S.appelRegler(2n, K).data && ar[1].data === S.appelOuvrirEnchere(2n, USDC, 2_500_000n, 3600n, K).data, 'A10 new auction: settle(2) THEN startAuction(2, USDC, 2.5, 1 h) — the existing builders');
vu(lr.length === 2 && lr[0].data === S.appelRegler(2n, K).data && lr[1].data === S.appelMettreEnVente(2n, USDC, 2_500_000n, K).data, 'A11 fixed price: settle(2) THEN list(2, USDC, 2.5)');
vu([...ar, ...lr].every((c) => c.to === K && BigInt(c.value) === 0n), 'A12 every call on the skin\'s own contract, no ETH sent');
let refuse8 = false; try { M.appelsRelance({ tokenId: 2n, devise: USDC, brut: 1n, duree: 8n * 86400n, enchere: true, contrat: K }); } catch (_) { refuse8 = true; }
vu(refuse8, 'A13 an auction over 7 days is refused by the builder');

/* ── B. the skin read again decides ── */
const rl = (genre, frais, moi = MOI) => M.relectureAvantSigner({ genre, montre: sk({}), frais, moi, t: T });
vu(rl('RELANCE_ENCHERE', sk({})).ok === true && rl('RELANCE_VENTE', sk({})).ok === true, 'B1 read again unchanged: ok, for both relists');
vu(rl('RELANCE_ENCHERE', sk({ offre: 3_000_000n, encherisseur: BIDDER })).ok === false && /has a bid/.test(rl('RELANCE_ENCHERE', sk({ offre: 3_000_000n, encherisseur: BIDDER })).raison), 'B2 a bid read again: refused, reason stated');
vu(rl('RELANCE_ENCHERE', sk({ fin: T + 600 })).ok === false, 'B3 an end read again in the future: refused');
vu(rl('RELANCE_VENTE', sk({}), AUTRE).ok === false && /Only its seller/.test(rl('RELANCE_VENTE', sk({}), AUTRE).raison), 'B4 another wallet: refused');
vu(rl('RELANCE_ENCHERE', null).code === 'NON_LU' && rl('RELANCE_ENCHERE', sk({ tokenId: 3n })).code === 'NON_LU', 'B5 not read, or another token read: NON_LU, nothing asked');
vu(rl('RELANCE_ENCHERE', sk({ enVente: false, enchere: false, detenteur: MOI })).ok === false, 'B6 already settled by someone (back in the wallet): refused — a second settle would revert');

/* ── C. WIRING ── */
const html = fs.readFileSync(APP, 'utf8').replace(/\r\n/g, '\n');
const echappe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const fonction = (sig) => { const m = new RegExp('^' + echappe(sig), 'm').exec(html); if (!m) return ''; const k = html.slice(m.index).search(/\n\}\n/); return k > 0 ? html.slice(m.index, m.index + k + 2) : ''; };
const ligneDe = (debut) => { const m = new RegExp('^' + echappe(debut) + '[^\\n]*', 'm').exec(html); return m ? m[0] : ''; };
const SRC = {
  bcEl: (/^const bcEl = [\s\S]*?\n\};/m.exec(html) || [''])[0], bcMontantSkin: fonction('function bcMontantSkin('), bcDureeSkin: fonction('function bcDureeSkin('),
  bcFormVendreSkin: fonction('function bcFormVendreSkin('), skmLigne: fonction('function skmLigne('), bcActionMarche: fonction('async function bcActionMarche('),
  bcSignerRelance: fonction('async function bcSignerRelance('), BC_RELANCE_DEMI: ligneDe('const BC_RELANCE_DEMI = '), BC_RIEN_PARTI: ligneDe('const BC_RIEN_PARTI = '),
};
for (const [k, v] of Object.entries(SRC)) vu(v.length > 20, 'C0 extracted: ' + k);
vu(/if \(peutRelancer\(s, moi, t\)\) gestes\.append\([\s\S]*?bcFormVendreSkin\(s, 'Sell at a fixed price', true\)\);/.test(SRC.skmLigne), 'C1 the row offers the relist form to its seller (skmLigne)');
const salle = fonction('function salleLignes(');
vu(/skmLigne\(s, moi, t\)/.test(salle), 'C2 the auction room paints the SAME rows (salleLignes -> skmLigne): the relist is there too');
vu(/relance: relance === true/.test(SRC.bcFormVendreSkin) && /if \(relance\) be\.textContent = 'Start a new auction';/.test(SRC.bcFormVendreSkin), 'C3 the form: "Start a new auction", x.relance passed on');
vu(/if \(x && x\.relance === true && \(genre === 'VENDRE' \|\| genre === 'ENCHERE'\)\) genre = genre === 'VENDRE' \? 'RELANCE_VENTE' : 'RELANCE_ENCHERE';/.test(SRC.bcActionMarche), 'C4 bcActionMarche maps the relist to RELANCE_*');
vu(/if \(nouvelleAnnonce && \(await deviseAdmise\(\{ rpc, devise: x\.devise, contrat: K \}\)\) !== true\)/.test(SRC.bcActionMarche), 'C5 the currency is read admitted on chain for a relist too');
vu(/genre === 'REGLER' \|\| nouvelleAnnonce\)/.test(SRC.bcActionMarche) && /\(genre === 'ENCHERE' \|\| genre === 'RELANCE_ENCHERE'\) && \(BigInt\(x\.duree\) <= 0n \|\| BigInt\(x\.duree\) > rg\.maxAuction\)/.test(SRC.bcActionMarche), 'C6 the fee and the longest auction read on chain are checked for a relist');
vu(/appels = appelsRelance\(\{ tokenId: s\.tokenId, devise: x\.devise, brut: x\.brut, duree: x\.duree, enchere: genre === 'RELANCE_ENCHERE', contrat: K \}\);/.test(SRC.bcActionMarche), 'C7 the calls = appelsRelance on the skin\'s contract K');
vu(/const r = relance \? await bcSignerRelance\(m, appels\) : await bcSignerEnUn\(m, appels, 'skin_vente'\);/.test(SRC.bcActionMarche), 'C8 a relist signs through bcSignerRelance');
vu(/envoyerLotAtomique\(\{[^}]*sansRepliV1: true/.test(SRC.bcSignerRelance) && /await bcPeutGrouper\(appels\)/.test(SRC.bcSignerRelance) && /return bcSigner\(m, appels, 'skin_vente'\);/.test(SRC.bcSignerRelance), 'C9 bcSignerRelance: one batch (no 1.0 retry), else the existing steps');
vu(!/appel(Regler|OuvrirEnchere|MettreEnVente)\(/.test(SRC.bcSignerRelance), 'C10 the signer builds no call itself');
vu(/\.skmRelance \.bouton,\.skmRelance input,\.skmRelance select\{min-height:40px;box-sizing:border-box\}/.test(html) && /\.skmRelance \.bouton\{flex:1 1 140px;min-width:0;white-space:normal\}/.test(html), 'C11 relist buttons and fields 40 px high, wrapping (375 px: no sideways scroll)');

/* ── D. THE REAL CODE, RUN ── */
class Noeud {
  constructor(tag, texte = null) { this.tag = tag; this.kids = []; this.attrs = {}; this.className = ''; this.dataset = {}; this.style = {}; this.on = {}; this.parent = null; this._t = texte; this.value = ''; this.defaultValue = ''; this.hidden = false; this.id = ''; }
  append(...l) { for (const x of l) { const c = typeof x === 'string' ? new Noeud('#text', x) : x; c.parent = this; this.kids.push(c); } }
  replaceChildren(...l) { this.kids = []; this.append(...l); }
  get children() { return this.kids.filter((k) => k.tag !== '#text'); }
  get textContent() { return this.tag === '#text' ? this._t : this.kids.map((k) => k.textContent).join(''); }
  set textContent(v) { this.kids = []; if (String(v) !== '') this.append(String(v)); }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(t, f) { this.on[t] = f; }
  click() { if (this.on.click) return this.on.click(); }
  get classList() { const me = this, l = () => me.className.split(/\s+/).filter(Boolean); return { add: (c) => { if (!l().includes(c)) me.className = [...l(), c].join(' '); }, remove: (c) => { me.className = l().filter((x) => x !== c).join(' '); }, contains: (c) => l().includes(c) }; }
  setCustomValidity(v) { this.invalide = v; } reportValidity() {}
  tous() { const out = []; const f = (x) => { for (const k of x.kids) { if (k.tag !== '#text') { out.push(k); f(k); } } }; f(this); return out; }
  querySelectorAll(sel) { return this.tous().filter((e) => (sel.startsWith('.') ? e.className.split(/\s+/).includes(sel.slice(1)) : e.tag === sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  contains(x) { for (let y = x; y; y = y.parent) if (y === this) return true; return false; }
}
const page = (v) => '0x' + [32n, 1n].map((x) => x.toString(16).padStart(64, '0')).join('') + [
  BigInt(v.tokenId), v.detenteur, v.block, S.packRecette(v.recette), v.enVente ? 1n : 0n, v.enchere ? 1n : 0n, v.devise, BigInt(v.prix), BigInt(v.fin), v.encherisseur, BigInt(v.offre),
].map((x) => (typeof x === 'string' ? String(x).toLowerCase().slice(2).padStart(64, '0') : x.toString(16).padStart(64, '0'))).join('');

/** a world: the chain answers skinsPage with `relue` (the skin read again), the wallet double records and answers `lot` / `etapes` */
function monde({ moi = MOI, relue = sk({}), groupe = true, lot = { etat: 'CONFIRME', hash: '0x' + 'a'.repeat(64), tousConfirmes: true }, etapes = { ok: true, hash: '0x' + 'b'.repeat(64), faits: 2 }, regles = { feeBps: S.SKIN_FRAIS_BPS, maxAuction: S.SKIN_ENCHERE_MAX_S }, admise = true } = {}) {
  const j = { lots: [], sequentiels: [], etapes: [], boutons: null, lectures: 0 };
  const document = { createElement: (t) => new Noeud(t), createElementNS: (ns, t) => new Noeud(t), createTextNode: (t) => new Noeud('#text', String(t)), getElementById: () => null, activeElement: null };
  const devises = { [ETH]: { sym: 'ETH', dec: 18 }, [USDC]: { sym: 'USDC', dec: 6 } };
  const ctx = {
    document, console, BigInt, Number, String, Object, Array, Map, Set, Math, Date, Promise, Error, JSON, RegExp, window: { ethereum: {} },
    compte: moi, CHAINE: 8453, UNIT_APP: UNIT, BLOCKSKINS: S.BLOCKSKINS, ETH_SKIN: ETH, DEVISES_SKIN: S.DEVISES_SKIN, SKIN_FRAIS_BPS: S.SKIN_FRAIS_BPS,
    rpc: async (meth, p) => { if (meth === 'eth_call' && String(p[0].data).startsWith(S.appelPage(2n, 1).slice(0, 10))) { j.lectures += 1; return page(relue); } throw new Error('unexpected rpc ' + meth); },
    $: () => null, bcOuvrirPop() {}, bcMessage: () => new Noeud('div'), bcVue() {}, bcEtape: (m, t, k) => j.etapes.push([t, k || '']), bcAvecWallet: async () => true,
    bcBoutons: (m, l) => { j.boutons = l; }, peindreSkinsMarche: async () => {}, deviseAdmise: async () => admise, bcLireDevisesSkin: async () => {}, bc: {}, salle: {},
    bcReglesSkin: async () => ({ etat: 'LU', ...regles }), bcDevisesSkin: () => devises, bcDevisesOffertes: () => devises, bcTexteDevisesOffertes: () => '',
    BC_DUREES_ENCHERE: [['1 hour', 3600n], ['1 day', 86400n], ['3 days', 259200n], ['7 days', 604800n]], bcUnites: (b, d) => String(b) + 'e-' + d,
    court: (a) => String(a).slice(0, 6) + '…' + String(a).slice(-4), bcResoudre: () => ({ sym: 'UNIT' }), bcUsdSkin: () => '',
    statutSkin: M.statutSkin, detenteurCourt: M.detenteurCourt, tempsRestant: M.tempsRestant, apercuSkinFormes: M.apercuSkinFormes, gestesSkin: M.gestesSkin,
    montantOffre: M.montantOffre, brutVersTexteSkin: M.brutVersTexte, relectureAvantSigner: M.relectureAvantSigner, peutRelancer: M.peutRelancer, appelsRelance: M.appelsRelance,
    offreMinimale: S.offreMinimale, montantVersBrut: S.montantVersBrut, decoderPage: S.decoderPage, appelPage: S.appelPage, partage: S.partage, nomSkin: S.nomSkin, texteSkin: S.texteSkin, detailSkin: S.detailSkin,
    appelApprouver: S.appelApprouver, appelAcheter: S.appelAcheter, appelEncherir: S.appelEncherir, appelRegler: S.appelRegler, appelRetirer: S.appelRetirer,
    appelMettreEnVente: S.appelMettreEnVente, appelOuvrirEnchere: S.appelOuvrirEnchere, appelRetirerCredit: S.appelRetirerCredit, appelCredit: S.appelCredit,
    bcPeutGrouper: async () => groupe, bcBanque: {}, signalerPaye() {}, messageEnvoi: (r) => 'sent: ' + r.etat,
    envoyerLotAtomique: async (o) => { j.lots.push(o); return typeof lot === 'function' ? lot(o) : lot; },
    bcSigner: async (m, appels) => { j.sequentiels.push(appels); return etapes; },
    RESEAUX: { 8453: { explorateur: 'x' } }, mesSkins: {}, lireMesSkins: async () => {}, poserMesSkins() {}, bcPeindreSkinEtat() {}, bcPeindreMarche: async () => {},
  };
  vm.createContext(ctx);
  vm.runInContext([SRC.bcEl, SRC.bcMontantSkin, SRC.bcDureeSkin, SRC.BC_RIEN_PARTI, SRC.BC_RELANCE_DEMI, SRC.bcFormVendreSkin, SRC.skmLigne, SRC.bcActionMarche, SRC.bcSignerRelance,
    'this.__f = { skmLigne, bcActionMarche };'].join('\n'), ctx);
  return { ctx, j, f: ctx.__f };
}
/* the row's click handler is `void bcActionMarche(...)`: let its awaits run out before reading what it did */
const calme = async () => { for (let k = 0; k < 60; k++) await new Promise((r) => setImmediate(r)); };
const attendre = async (j) => { for (let k = 0; k < 40 && !j.boutons; k++) await new Promise((r) => setImmediate(r)); };
const signer = async (w) => { await attendre(w.j); const b = (w.j.boutons || []).find((x) => /^Sign /.test(x[0])); if (b) await b[1](); return b; };
const textes = (w) => w.j.etapes.map((e) => e[0]).join('\n');
/** paint skin #2's row, type a price, choose a currency and a duration, press `bouton` */
async function presser(w, bouton, { prix = '2.5', devise = USDC, duree = '3600' } = {}) {
  const li = w.f.skmLigne(sk({}), w.ctx.compte, T);
  const form = li.querySelectorAll('.skmRelance')[0];
  if (!form) return { li, b: null };
  const champs = form.querySelectorAll('input'), selects = form.querySelectorAll('select');
  champs[0].value = prix; selects[0].value = devise; selects[1].value = duree;
  const b = form.querySelectorAll('button').find((x) => x.textContent === bouton);
  if (b) await b.click();
  return { li, b };
}

/* D1 the row of the owner's report, for its seller */
{
  const w = monde();
  const li = w.f.skmLigne(sk({}), MOI, T), noms = li.querySelectorAll('button').map((b) => b.textContent);
  vu(/Auction ended · no bid — it goes back to its seller/.test(li.textContent), 'D1 the row still says what the contract will do on settle');
  vu(noms.includes('Settle ended auction') && noms.includes('Start a new auction') && noms.includes('Sell at a fixed price'), 'D2 its seller sees Settle, Start a new auction, Sell at a fixed price: ' + noms.join(' / '));
  const form = li.querySelectorAll('.skmRelance')[0];
  vu(!!form && form.querySelectorAll('select').length === 2 && form.querySelectorAll('select')[1].kids.length === 4, 'D3 the form takes a price, a currency (admitted list) and a duration (1 h … 7 days)');
}
/* D4 another wallet, a bid, a live auction: no relist on the row */
{
  const w = monde({ moi: AUTRE });
  const noms = (s, moi) => w.f.skmLigne(s, moi, T).querySelectorAll('button').map((b) => b.textContent);
  vu(!noms(sk({}), AUTRE).includes('Start a new auction') && noms(sk({}), AUTRE).includes('Settle ended auction'), 'D4 another wallet: Settle only (anyone can settle), no relist');
  vu(!noms(sk({ offre: 2_000_000n, encherisseur: BIDDER }), MOI).includes('Start a new auction'), 'D5 a bid: no relist for the seller');
  vu(!noms(sk({ fin: T + 3600 }), MOI).includes('Start a new auction'), 'D6 a live auction: no relist');
}
/* D7 the batch: settle + new auction, one signature */
{
  const w = monde();
  const { b } = await presser(w, 'Start a new auction');
  vu(!!b, 'D7 "Start a new auction" pressed');
  const sg = await signer(w);
  const lot = w.j.lots[0], calls = (lot && lot.calls) || [];
  vu(w.j.lectures === 1, 'D8 the skin was read again on chain before anything was built');
  vu(!!sg && sg[0] === 'Sign 2 steps in my wallet', 'D9 the card asks for 2 steps: ' + (sg && sg[0]));
  vu(w.j.lots.length === 1 && lot.sansRepliV1 === true && w.j.sequentiels.length === 0, 'D10 ONE batch (envoyerLotAtomique, no 1.0 retry), no step-by-step');
  vu(calls.length === 2 && calls[0].to === K && calls[0].data === S.appelRegler(2n, K).data && calls[1].to === K && calls[1].data === S.appelOuvrirEnchere(2n, USDC, 2_500_000n, 3600n, K).data,
    'D11 the batch = settle(2) then startAuction(2, USDC, 2.5 USDC, 1 h) on ' + K);
  const t = textes(w);
  vu(/90 % \(2\.25 USDC/.test(t) && /TokenizedBlock 10 % \(0\.25 USDC\)/.test(t), 'D12 the 90 / 10 split is stated before signing');
  vu(/the skin comes back to your wallet/.test(t) && /new auction from 2\.5 USDC for 1 h/.test(t), 'D13 the card says what each step does');
  vu(/Confirmed — both steps, in one transaction\./.test(t), 'D14 confirmed only on a confirmed batch');
}
/* D15 fixed price */
{
  const w = monde();
  await presser(w, 'Sell at a fixed price', { prix: '4' });
  await signer(w);
  const calls = (w.j.lots[0] && w.j.lots[0].calls) || [];
  vu(calls.length === 2 && calls[0].data === S.appelRegler(2n, K).data && calls[1].data === S.appelMettreEnVente(2n, USDC, 4_000_000n, K).data, 'D15 "Sell at a fixed price": settle(2) then list(2, USDC, 4 USDC)');
  vu(/a fixed price of 4 USDC/.test(textes(w)) && /90 % \(3\.6 USDC\)/.test(textes(w)), 'D16 its split stated: 3.6 USDC to the seller');
}
/* D17 read again: a bid came, another wallet, not ended -> nothing asked, reason stated */
for (const [nom, opts, motif] of [
  ['a bid came since it was shown', { relue: sk({ offre: 1_500_000n, encherisseur: BIDDER }) }, /has a bid/],
  ['the viewer is not the seller', { moi: AUTRE }, /Only its seller/],
  ['the auction was extended on chain (not ended)', { relue: sk({ fin: T + 900 }) }, /not ended yet/],
  ['someone settled it already', { relue: sk({ enVente: false, enchere: false }) }, /not in an auction/],
]) {
  const w = monde(opts);
  await w.f.bcActionMarche('ENCHERE', sk({}), { devise: USDC, brut: 2_500_000n, duree: 3600n, relance: true });
  vu(w.j.lots.length === 0 && w.j.sequentiels.length === 0 && !(w.j.boutons || []).some((x) => /^Sign /.test(x[0])) && motif.test(textes(w)), 'D17 ' + nom + ': nothing asked, said: ' + (w.j.etapes.slice(-1)[0] || [''])[0].slice(0, 90));
}
/* D18 currency not admitted now / auction longer than the contract allows */
{
  const w = monde({ admise: false });
  await presser(w, 'Start a new auction'); await calme();
  vu(w.j.lots.length === 0 && !w.j.boutons && /does not accept USDC/.test(textes(w)), 'D18 a currency no longer admitted (read on chain): nothing asked');
  const w2 = monde({ regles: { feeBps: S.SKIN_FRAIS_BPS, maxAuction: 1800n } });
  await presser(w2, 'Start a new auction'); await calme();
  vu(w2.j.lots.length === 0 && !w2.j.boutons && /lasts 30 min at most|at most \(read on chain\)/.test(textes(w2)), 'D19 longer than MAX_AUCTION read on chain: nothing asked');
  const w3 = monde({ regles: { feeBps: 500n, maxAuction: S.SKIN_ENCHERE_MAX_S } });
  await presser(w3, 'Start a new auction'); await calme();
  vu(w3.j.lots.length === 0 && !w3.j.boutons && /not the 10 %/.test(textes(w3)), 'D20 a fee read on chain that is not 10 %: nothing asked');
}
/* D21 the wallet cancels the batch */
{
  const w = monde({ lot: { etat: 'ECHEC_ENVOI', pourquoi: 'User rejected the request.' } });
  await presser(w, 'Start a new auction'); await signer(w);
  vu(textes(w).split('\n').includes('Cancelled in your wallet: nothing was sent.') && w.j.sequentiels.length === 0, 'D21 cancelled in the wallet: "Cancelled in your wallet: nothing was sent.", nothing reopened');
  vu((w.j.boutons || []).some((x) => x[0] === 'Start again'), 'D22 after a cancel nothing went out: "Start again" is offered');
}
/* D23 a wallet that does not know wallet_sendCalls (nothing sent) -> the same two calls one after the other */
{
  const w = monde({ lot: { etat: 'ECHEC_ENVOI', sendCallsUnsupported: true, pourquoi: 'method not supported' } });
  await presser(w, 'Start a new auction'); await signer(w);
  const seq = w.j.sequentiels[0] || [];
  vu(w.j.lots.length === 1 && seq.length === 2 && seq[0].data === S.appelRegler(2n, K).data && seq[1].data === S.appelOuvrirEnchere(2n, USDC, 2_500_000n, 3600n, K).data, 'D23 batch unknown to the wallet: the same calls, settle first, one after the other (bcSigner)');
}
/* D24 a wallet that does not declare atomic batching -> steps directly, the batch never tried */
{
  const w = monde({ groupe: false });
  await presser(w, 'Start a new auction'); await signer(w);
  vu(w.j.lots.length === 0 && (w.j.sequentiels[0] || []).length === 2 && /one after the other: the settle first/.test(textes(w)), 'D24 no atomic batching declared: two steps, settle first, said so');
}
/* D25 sent but not confirmed / reverted -> never reopened */
for (const etat of ['EN_ATTENTE', 'ANNULE_SUR_CHAINE', 'PARTIEL']) {
  const w = monde({ lot: { etat, hash: '0x' + 'c'.repeat(64) } });
  await presser(w, 'Start a new auction'); await signer(w);
  vu(w.j.sequentiels.length === 0 && /Sent, not confirmed yet/.test(textes(w)) && !(w.j.boutons || []).length, 'D25 ' + etat + ': nothing reopened, "check your wallet"');
}
/* D26 steps: the settle went through, the wallet cancelled the listing */
{
  const w = monde({ groupe: false, etapes: { ok: false, refuse: true, diffusee: false, faits: 1 } });
  await presser(w, 'Start a new auction'); await signer(w);
  vu(textes(w).includes(SRC.BC_RELANCE_DEMI.replace(/^const BC_RELANCE_DEMI = '|';$/g, '')) && !(w.j.boutons || []).length, 'D26 settle confirmed, listing cancelled: said (the skin is back in the wallet), no "Start again", no "nothing was sent"');
}

/* ── E. MUTANTS ── */
if (!process.env.RL_APP && !process.env.RL_SKM) {
  const appSrc = fs.readFileSync(APP, 'utf8'), skmSrc = fs.readFileSync(SKM, 'utf8');
  const mutants = [
    ['app', 'the row offers no relist', /  if \(peutRelancer\(s, moi, t\)\) gestes\.append\([^\n]*\n/, ''],
    ['app', 'the relist form is not marked relance', "bcFormVendreSkin(s, 'Sell at a fixed price', true)", "bcFormVendreSkin(s, 'Sell at a fixed price')"],
    ['app', 'x.relance not mapped (a plain listing)', "if (x && x.relance === true && (genre === 'VENDRE' || genre === 'ENCHERE')) genre =", 'if (false) genre ='],
    ['app', 'a relist signed through bcSigner', 'const r = relance ? await bcSignerRelance(m, appels) : await bcSignerEnUn(m, appels, \'skin_vente\');', "const r = await bcSignerEnUn(m, appels, 'skin_vente');"],
    ['app', 'the batch allows the 1.0 retry', /(async function bcSignerRelance[\s\S]*?)sansRepliV1: true, /, '$1'],
    ['app', 'any failed batch falls back to steps', 'if (r.sendCallsUnsupported !== true) {', "if (r.sendCallsUnsupported === 'never') {"],
    ['app', 'a cancel falls back to steps', /(async function bcSignerRelance[\s\S]*?)if \(r\.etat === 'ECHEC_ENVOI' && \/user rejected/, "$1if (false && /user rejected"],
    ['app', 'the split is not stated', "'. The market contract holds the skin again while it is listed. When it sells you receive 90 % ('", "'. The market contract holds the skin again while it is listed. When it sells you receive ('"],
    ['app', 'the currency is not read admitted for a relist', 'if (nouvelleAnnonce && (await deviseAdmise(', "if ((genre === 'VENDRE' || genre === 'ENCHERE') && (await deviseAdmise("],
    ['app', 'no 40 px on the relist buttons', '.skmRelance .bouton,.skmRelance input,.skmRelance select{min-height:40px;', '.skmRelance .bouton,.skmRelance input,.skmRelance select{'],
    ['skm', 'the seller is not checked', "  if (bas(s.detenteur) !== m) return 'Only its seller", "  if (false) return 'Only its seller"],
    ['skm', 'a bid is not checked', "  if (BigInt(s.offre || 0) !== 0n || bas(s.encherisseur) !== ETH) return", '  if (BigInt(s.offre || 0) < 0n) return'],
    ['skm', 'the end is not checked', '  if (Number(t) < Number(s.fin)) return', '  if (false) return'],
    ['skm', 'the new listing before the settle', 'return [appelRegler(tokenId, contrat), second];', 'return [second, appelRegler(tokenId, contrat)];'],
    ['skm', 'the relist is not read again', 'return pourquoi ? { ok: false, code: \'RELANCE\', raison: pourquoi } : { ok: true, montant: 0n };', "return { ok: true, montant: 0n };"],
  ];
  let tues = 0;
  const temoin = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8', env: { ...process.env, RL_APP: APP, RL_SKM: SKM } });
  vu(temoin.status === 0, 'E0 witness: the unmutated copies run green');
  for (const [quoi, nom, de, vers] of mutants) {
    const src = quoi === 'app' ? appSrc : skmSrc, mute = src.replace(de, vers);
    if (mute === src) { vu(false, 'E mutant "' + nom + '": its pattern was not found'); continue; }
    const f = path.join(ICI, '.mut-relance-' + process.pid + (quoi === 'app' ? '.html' : '.js'));
    fs.writeFileSync(f, mute);
    try {
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8', env: { ...process.env, RL_APP: quoi === 'app' ? f : APP, RL_SKM: quoi === 'skm' ? f : SKM } });
      const tue = r.status !== 0;
      if (tue) tues += 1;
      vu(tue, 'E mutant "' + nom + '": ' + (tue ? 'killed (' + ((r.stdout.match(/^KO /gm) || []).length) + ' KO)' : 'SURVIVED'));
    } finally { fs.unlinkSync(f); }
  }
  console.log('mutants killed: ' + tues + '/' + mutants.length);
}
console.log('test-skin-relance-20261119: ' + (n - ko) + '/' + n + (ko ? ' — RED' : ' — green') + ' ; DOES NOT PROVE a real wallet click, the rendering at 375 px, a real transaction');
process.exit(ko ? 1 : 0);
