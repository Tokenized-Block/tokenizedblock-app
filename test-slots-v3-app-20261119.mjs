/* test-slots-v3-app-20261119.mjs — THE SLOTS CARD WITH BlockSlotsV3 SERVED (/api/slots version 3), on the REAL slots block of app.html,
 *   executed against a fake chain (the harness of test-slots-carte-20261024.mjs), and envoi.js's gas headroom (2026-11-19).
 *   A. paint: the tile, the rule, the fold and the table say a SHARE of a TBLOCK pot (15 reachable rows (14 is impossible and omitted): share, "Wins now" = pot x share, TBLOCK);
 *      the pay line comes from slots-v3-pay.js ("Pay with: USDC → TBLOCK…") and the TBLOCK fund row shows; a USD estimate is said ONLY when
 *      /api/tblock/hold serves a measured price; no Accept, no "short", no fixed USDC prize anywhere;
 *   B. Spin: ONE batch = approve EXACTLY 0.50 USDC to the pay router + ROUTER.pay(game, 0.50 USDC, quote x 0.99, deadline, "") carrying
 *      margeGazBps 13000; never a token swap first (even with a token chosen); the receipt's RouterPaid is said (TBLOCK to the pot / vault);
 *      a quote not read = nothing asked;
 *   C. Settle on a pot that a USDC table would call short: the button says the share in TBLOCK, Accept stays hidden, Settle sends
 *      settleMany([id]) and the receipt line says TBLOCK, never "short";
 *   D. fund: approve EXACTLY the TBLOCK amount to the game, then fund(amount); a bad amount asks nothing;
 *   E. the live Spin (no version): its lines keep USDC, the V3 rows stay hidden;
 *   A2 (audit fixes, 2026-11-19): the V3 window is the served SETTLE_WINDOW (8000): the rule says it, a spin 1000 blocks old is still
 *      settled, the first read of the spins goes back over the whole window in slices of at most 999 blocks; "Add to the pot" shows ONLY
 *      when wired() reads true (and fund asks nothing otherwise); the idle line shows only with an empty pot after SWEEP_IDLE unpaid;
 *   F. envoi.js: envoyerDepuisWallet sends estimate x 1.30 with margeGazBps 13000, x 1.25 without, x 1.25 for an out-of-range value;
 *   G. mutants (in memory, on copies of the block / envoi.js): each must turn the test red.
 * DOES NOT PROVE: the browser rendering (pixels), a real wallet (sendCalls passes no per-call gas: a smart wallet estimates itself), a
 *   deployed BlockSlotsV3 (banc-slots-v3-app-fork-20261119.mjs drives this batch on a fork). */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as Slots from './slots-plan.js';
import * as SV3 from './slots-v3-pay.js';
import * as EP from './economie-pack.js';
import { keccak256Hex, selecteur, topic } from './keccak.js';
import { usdcTexte } from './blockskins-actif.js';
import * as JV4 from './jeux-v4.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const APP = fs.readFileSync(path.join(ICI, 'app.html'), 'utf8').replace(/\r\n/g, '\n');
const ENVOI = fs.readFileSync(path.join(ICI, 'envoi.js'), 'utf8');
const entre = (t, a, b) => { const i = t.indexOf(a), j = t.indexOf(b, i + 1); return i >= 0 && j > i ? t.slice(i, j) : ''; };
const BLOC = entre(APP, '/* ══ LES SLOTS (Phil 2026-10-23', '/* ══ EARN (Phil 19:40)');
const GAME = '0x' + '5a'.repeat(20), MOI = '0x' + 'a1'.repeat(20);
const SHARES = ['0', '0', '0', '50', '150', '400', '600', '800', '1000', '1500', '2000', '2500', '3000', '4000', '4000', '5000'];
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => String(a).toLowerCase().slice(2).padStart(64, '0');
const trois = (g) => [0, 1, 2].map((r) => keccak256Hex(Uint8Array.from([...new TextEncoder().encode(g), r])));
const graine = (id, ok) => { for (let i = 0; i < 20000; i++) { const h = trois('app-v3-' + id + '-' + i); if (ok(Slots.points(Slots.facesDuSpin(h, BigInt(id))))) return h; } throw new Error('no seed'); };
const FICHE_V3 = { ok: true, etat: 'OUVERT', version: 3, contrat: GAME, bloc: 900, routeur: EP.ROUTER, usdc: EP.USDC, tblock: String(EP.TBLOCK).toLowerCase(), prixSpin: '500000', devBps: 1000, potShareBps: 5000,
  shareBps: SHARES, esperancePart: { partBpsMillioniemes: '25601154', probGainBps: 2106, potEquilibre: 390.6 }, fenetre: 8000, sweepIdleS: 2592000, delai: 2, contratAvant: null, regleur: { etat: 'OFF', adresse: null, msParBlocMesure: 2000 } };
const FICHE_V1 = { ok: true, contrat: GAME, prixSpin: '500000', potShareBps: 5000, prizes: ['0', '0', '0', '250000', '750000', '2000000', '3000000', '4000000', '5000000', '5000000', '5000000', '5000000', '5000000', '5000000', '5000000', '5000000'],
  esperanceBrut: '127862', bloc: 900, regleur: { etat: 'OFF', adresse: null, msParBlocMesure: 2000 } };
const DEVIS = 80_000n * 10n ** 18n, PLANCHER = 61_000n * 10n ** 18n;

function faireDom() {
  const els = new Map();
  const el = (id) => { if (!els.has(id)) { const e = { id, innerHTML: '', hidden: true, disabled: false, value: '', dataset: {}, enfants: [], classList: { contains: (c) => (id === 'v-missions' && c === 'on') }, append(x) { this.enfants.push(x); }, setAttribute() {}, addEventListener() {} };
    Object.defineProperty(e, 'textContent', { get() { return this._t || ''; }, set(v) { this._t = String(v); if (v === '') this.enfants = []; } }); els.set(id, e); } return els.get(id); };
  const ths = [0, 1, 2, 3].map((i) => { const t = el('th' + i); t.textContent = ['Points', 'Chance', 'Prize (USDC)', 'Pays now'][i]; return t; });
  const faces = [el('f1'), el('f2'), el('f3')];
  const document = { hidden: false, querySelector: (s) => (s === '.jeuBandeau' ? el('bandeau') : s === '#slotsTable tbody' ? el('tbody') : s.startsWith('#') ? el(s.slice(1)) : null),
    querySelectorAll: (s) => (s === '#slotsFaces .jourFace' ? faces : s === '#slotsTable thead th' ? ths : []), getElementById: (id) => el(id),
    createElement: () => { const o = { dataset: {}, enfants: [], append(x) { this.enfants.push(x); } }; Object.defineProperty(o, 'textContent', { get() { return this._t || ''; }, set(v) { this._t = String(v); } }); return o; } };
  return { el, document, ths, lignesTable: () => el('tbody').enfants.map((tr) => tr.enfants.map((td) => td.textContent)) };
}

function chaine({ pot = 0n, tete = 20000, wired = true, lastPaidAt = 1_799_000_000 } = {}) {
  const c = { tete, pot, wired, lastPaidAt, plages: [], spins: new Map(), appels: [], logsSpin: [], prixUsd: 0.0001 };
  c.ajouter = (id, t, h) => { c.spins.set(String(id), { id, t, h, statut: 1 }); };
  c.rpc = async (m, p) => {
    if (m === 'eth_blockNumber') return '0x' + c.tete.toString(16);
    if (m === 'eth_getBlockByNumber') {
      if (p[0] === 'latest') return { number: '0x' + c.tete.toString(16), timestamp: '0x' + (1_800_000_000).toString(16), hash: '0x' + w(c.tete) };
      const b = parseInt(p[0], 16);
      for (const s of c.spins.values()) for (let r = 0; r < 3; r++) if (s.t + r === b) return { number: p[0], hash: s.h[r], timestamp: '0x1' };
      return { number: p[0], hash: '0x' + w(b * 7 + 1), timestamp: '0x' + (1_700_000_000 + b).toString(16) };
    }
    if (m === 'eth_getLogs') {
      const f = p[0];
      const de = parseInt(f.fromBlock, 16), a = parseInt(f.toBlock, 16); c.plages.push([de, a]);
      if (a - de + 1 > 999) throw new Error('a getLogs over more than 999 blocks');
      if (f.topics && f.topics[0] === Slots.TOPIC_SPUN) return [...c.spins.values()].filter((s) => s.t - 2 >= de && s.t - 2 <= a).map((s) => ({ address: GAME, blockNumber: '0x' + (s.t - 2).toString(16), topics: [Slots.TOPIC_SPUN, '0x' + w(s.id), '0x' + wa(MOI)], data: '0x' + w(s.t) + w(450000) + w(50000) }));
      return [];
    }
    if (m === 'eth_call') {
      const { to, data } = p[0], d = String(data).toLowerCase();
      if (d === Slots.appelPot()) return '0x' + w(c.pot);
      if (d.startsWith(Slots.appelSpin(0).slice(0, 10))) { const s = c.spins.get(String(BigInt('0x' + d.slice(10)))); return s ? '0x' + wa(MOI) + w(s.t) + w(s.statut) : '0x' + w(0) + w(0) + w(0); }
      if (d.startsWith(Slots.appelPointsDe(MOI).slice(0, 10)) || d.startsWith(Slots.appelGagneDe(MOI).slice(0, 10))) return '0x' + w(0);
      if (String(to).toLowerCase() === EP.ROUTER && d.startsWith(selecteur('minOutFloor(uint256)'))) return '0x' + w(PLANCHER);
      if (d === selecteur('wired()').toLowerCase()) return '0x' + w(c.wired ? 1 : 0);
      if (d === selecteur('lastPaidAt()').toLowerCase()) return '0x' + w(c.lastPaidAt);
      throw new Error('unexpected eth_call ' + d.slice(0, 10) + ' to ' + to);
    }
    throw new Error('unexpected ' + m);
  };
  return c;
}

function monter(bloc, ch, { fiche = FICHE_V3, prix = 0.0001, devisOk = true, jeton = null } = {}) {
  const dom = faireDom(); const auWallet = []; let recu = [];
  const fetch = async (u) => ({ json: async () => (String(u).startsWith('/api/slots') ? fiche
    : String(u).startsWith('/api/tblock/hold') ? (prix === null ? { ok: false } : { ok: true, priceNow: prix })
      : String(u).startsWith('/api/tblock/devis-routeur') ? (devisOk ? { ok: true, devis: DEVIS.toString() } : { ok: false }) : {}) });
  const ctx = { document: dom.document, Slots, SV3, EP, usdcTexte, compte: MOI, USDC_BASE: EP.USDC, $: (s) => dom.document.querySelector(s), jb: (id, t) => { dom.el(id).textContent = t; },
    rpc: (m, p) => ch.rpc(m, p), fetch, AbortSignal, faceRevelee: () => ({}), logoSvg: () => '<svg/>', paramsLogoDepuisApparence: () => ({}), topicDe: (s) => topic(s),
    phraseNonConfirme: (r, pre) => pre + ': ' + (r && r.pourquoi ? r.pourquoi : 'not confirmed'),
    envoyerAppels: async (appels) => { auWallet.push(appels.map((a) => ({ ...a }))); ch.appels.push(appels); recu = ch.recevoir ? ch.recevoir(appels) : []; return { etat: 'CONFIRME', hash: '0x' + '11'.repeat(32) }; },
    recusLogs: async () => ({ logs: recu, manque: 0, n: 1 }), setInterval: () => 0, jetonChoisi: () => jeton,
    setTimeout: () => 0, clearTimeout: () => {},
    /* 2026-11-23 (switch V4): the V4 helpers live in the rolls part of app.html (outside this block); on a version 3 fiche the slots
     *   only hide the V4 "Pay with" selector (poserPayerV4) — anything else called here on version 3 is a bug and throws */
    JV4, poserPayerV4: () => {}, payerV4: () => 'TBLOCK', usdV4Texte: () => { throw new Error('V4 text on a V3 fiche'); },
    phraseV4: () => { throw new Error('V4 sentence on a V3 fiche'); }, planJeuV4App: async () => { throw new Error('V4 plan on a V3 fiche'); } };
  const noms = Object.keys(ctx);
  const f = new Function(...noms, bloc + '\n;return { peindreSlots, slotsAgir, slotsCfg, slotsFonds };');
  return { ...f(...noms.map((k) => ctx[k])), dom, auWallet };
}
const mot = (hex, i) => BigInt('0x' + hex.slice(i * 64, (i + 1) * 64));

async function verifier(bloc) {
  const e = [];
  const v = (c, m) => { if (!c) e.push(m); };
  /* A */
  const ch = chaine({ pot: 1000n * 10n ** 18n });
  const a = monter(bloc, ch);
  await a.peindreSlots(true);
  const T = (id) => a.dom.el(id).textContent;
  v(T('jbSlots') === '0.5 USDC' && T('jbSlotsTxt') === 'three faces · up to 500 TBLOCK now', 'A: the tile says the top share of the pot in TBLOCK (' + T('jbSlotsTxt') + ')');
  v(/paid through the TBLOCK payment router: 0\.05 USDC goes to TokenizedBlock and 0\.45 USDC buys TBLOCK\. 50% of that TBLOCK stays in the slots pot and 50% goes to the holders vault/.test(T('slotsRegle')), 'A: the rule says where the USDC goes (' + T('slotsRegle').slice(0, 160) + ')');
  v(/from 0 to 50% of the pot a spin, never the whole pot/.test(T('slotsRegle')) && !/fixed prize/.test(T('slotsRegle')), 'A: a win is a share, never a fixed prize');
  v(/21\.06% of spins get a share of the pot/.test(T('slotsComment')) && /Past average \(not a promise\): a settled spin has won 0\.2560% of the pot — 2\.56 TBLOCK \(under \$0\.01\) at the pot read now/.test(T('slotsComment')), 'A: the fold says the odds and the average share, computed (' + T('slotsComment').slice(-260) + ')');
  const rows = a.dom.lignesTable();
  v(rows.length === 15 && rows[3][2] === '0.5%' && rows[3][3] === '5 TBLOCK' && rows[14][0] === '15' && rows[14][2] === '50%' && rows[14][3] === '500 TBLOCK' && rows.every((r) => r[0] !== '14'), 'A: 15 reachable rows: share and wins now (' + JSON.stringify(rows[3]) + ')');
  v(a.dom.ths.map((t) => t.textContent).join('|') === 'Points|Chance|Share of the pot|Wins now', 'A: the table header says shares');
  v(T('slotsTableNote').includes('1,000 TBLOCK (about $0.10) in the pot now') && !/short|Accept/.test(T('slotsTableNote')), 'A: the note: the pot in TBLOCK with a measured estimate, no short / Accept (' + T('slotsTableNote').slice(0, 140) + ')');
  v(a.dom.el('slotsPayeV3').hidden === false && T('slotsPayeV3') === SV3.PAY_WITH_ROUTER, 'A: the router pay line shows');
  v(a.dom.el('slotsFondsV3').hidden === false && a.dom.el('slotsFondsBouton').hidden === false, 'A: the TBLOCK fund row shows');
  v(/Prizes are paid in TBLOCK/.test(T('slotsPayer')) && !/Prizes are always paid in USDC/.test(T('slotsPayer')), 'A: prizes in TBLOCK');
  v(T('slotsMoi').includes('won 0 TBLOCK') && T('slotsMoi').includes('pot 1,000 TBLOCK (about $0.10)'), 'A: your line in TBLOCK (' + T('slotsMoi') + ')');
  const a2 = monter(bloc, chaine({ pot: 1000n * 10n ** 18n }), { prix: null });
  await a2.peindreSlots(true);
  v(!/\$/.test(a2.dom.el('slotsTableNote').textContent + a2.dom.el('slotsMoi').textContent + a2.dom.el('slotsComment').textContent), 'A: no measured price: no USD estimate anywhere');
  /* A2 */
  v(/A spin left unsettled for 8000 blocks after its first face block is lost/.test(T('slotsRegle')) && !/\b256\b/.test(T('slotsRegle')), 'A2: the rule says the served 8000-block window, never 256 (' + T('slotsRegle').slice(330, 520) + ')');
  const chW = chaine({ pot: 10n ** 21n }); chW.ajouter(30, 20000 - 1000, graine(30, (p) => p === 4));
  const aw = monter(bloc, chW);
  await aw.peindreSlots(true);
  v(aw.dom.el('slotsRegler').hidden === false && aw.dom.el('slotsRegler').textContent === 'Settle spin #30 · 15 TBLOCK', 'A2: a spin 1000 blocks old is still settled (' + aw.dom.el('slotsRegler').textContent + ')');
  const sp = chW.plages.filter(([de]) => de < 20000);
  v(sp.length >= 8 && sp.every(([de, a]) => a - de + 1 <= 999) && Math.min(...sp.map(([de]) => de)) <= 20000 - 8000 - 2, 'A2: the first read covers the 8000-block window in slices of at most 999 blocks (' + sp.length + ' slices)');
  const an = monter(bloc, chaine({ pot: 10n ** 21n, wired: false }));
  await an.peindreSlots(true);
  v(an.dom.el('slotsFondsV3').hidden === true && an.dom.el('slotsFondsBouton').hidden === true, 'A2: not wired: no "Add to the pot"');
  an.dom.el('slotsFondsMontant').value = '5';
  await an.slotsFonds();
  v(an.auWallet.length === 0 && /has not opened this game/.test(an.dom.el('slotsFondsEtat').textContent), 'A2: not wired: fund asks nothing');
  const ai = monter(bloc, chaine({ pot: 0n, lastPaidAt: 1_800_000_000 - 2592000 - 5 }));
  await ai.peindreSlots(true);
  v(/No spin has been paid for 30 days and the pot is empty: after that long without a paid spin, anyone can send what the pot holds to the holders vault\./.test(ai.dom.el('slotsRegle').textContent), 'A2: empty pot after 30 idle days: the plain line');
  const ai2 = monter(bloc, chaine({ pot: 10n ** 18n, lastPaidAt: 1_800_000_000 - 2592000 - 5 }));
  await ai2.peindreSlots(true);
  const ai3 = monter(bloc, chaine({ pot: 0n, lastPaidAt: 1_800_000_000 - 60 }));
  await ai3.peindreSlots(true);
  v(!/No spin has been paid/.test(ai2.dom.el('slotsRegle').textContent + ai3.dom.el('slotsRegle').textContent) && !/No spin has been paid/.test(T('slotsRegle')), 'A2: no idle line with a pot, or before 30 days');
  /* B */
  const chB = chaine({ pot: 10n ** 18n });
  chB.recevoir = (appels) => [{ address: GAME, topics: [Slots.TOPIC_SPUN, '0x' + w(1), '0x' + wa(MOI)], data: '0x' + w(20003) + w(450000) + w(50000) },
    { address: GAME, topics: [topic(SV3.EV_ROUTER_PAID), '0x' + wa(MOI), '0x' + w(1)], data: '0x' + [500000n, 50000n, 80n * 10n ** 18n, 40n * 10n ** 18n, 40n * 10n ** 18n, 40n * 10n ** 18n].map(w).join('') }];
  const b = monter(bloc, chB, { jeton: { jeton: '0x' + '99'.repeat(20) } });
  await b.peindreSlots(true);
  await b.slotsAgir('spin');
  const lot = b.auWallet[0] || [];
  v(lot.length === 2, 'B: one batch of 2 calls (' + lot.length + ')');
  if (lot.length === 2) {
    const [ap, pay] = lot;
    v(ap.to.toLowerCase() === EP.USDC && ap.data.startsWith(selecteur('approve(address,uint256)')) && mot(ap.data.slice(10), 0) === BigInt(EP.ROUTER) && mot(ap.data.slice(10), 1) === 500000n, 'B: approve EXACTLY 0.50 USDC to the router');
    v(pay.to.toLowerCase() === EP.ROUTER && pay.data.startsWith(selecteur('pay(address,uint256,uint256,uint256,bytes)')) && mot(pay.data.slice(10), 0) === BigInt(GAME) && mot(pay.data.slice(10), 1) === 500000n, 'B: pay(game, 0.50 USDC) on the router');
    v(mot(pay.data.slice(10), 2) === (DEVIS * 9900n) / 10000n && mot(pay.data.slice(10), 3) === 1_800_000_600n, 'B: minOut = quote x 0.99, deadline = chain time + 600 s');
    v(pay.margeGazBps === 13000, 'B: the pay() carries +30 % gas headroom');
  }
  v(/Your USDC bought 80 TBLOCK: 40 to the slots pot, 40 to the holders vault/.test(b.dom.el('slotsEtat').textContent), 'B: the receipt says what the router bought (' + b.dom.el('slotsEtat').textContent.slice(0, 200) + ')');
  const b2 = monter(bloc, chaine({ pot: 10n ** 18n }), { devisOk: false });
  await b2.peindreSlots(true);
  await b2.slotsAgir('spin');
  v(b2.auWallet.length === 0 && /quote could not be read just now\. Nothing was asked/.test(b2.dom.el('slotsEtat').textContent), 'B: quote not read: nothing asked');
  /* C */
  const chC = chaine({ pot: 10n });
  chC.ajouter(1, 19900, graine(1, (p) => p === 3));
  chC.recevoir = () => [{ address: GAME, topics: [topic(Slots.EV_SETTLED), '0x' + w(1), '0x' + wa(MOI)], data: '0x' + chC.spins.get('1').h.map((x) => x.slice(2)).join('') + new Array(15).fill(0).map(w).join('') + w(3) + w(0) + w(10) + w(3) }];
  const c = monter(bloc, chC);
  await c.peindreSlots(true);
  v(c.dom.el('slotsRegler').hidden === false && /^Record spin #1's points \(no prize\)$|^Settle spin #1 · /.test(c.dom.el('slotsRegler').textContent), 'C: Settle offered on a pot a USDC table would call short (' + c.dom.el('slotsRegler').textContent + ')');
  v(c.dom.el('slotsAccepter').hidden === true, 'C: no Accept');
  const liste = c.dom.el('slotsListe').enfants.map((x) => x.textContent).join(' ');
  v(/0\.5% of the pot, which pays nothing at the pot read now/.test(liste) && !/short|USDC/.test(liste), 'C: the line says the share, never short / USDC (' + liste + ')');
  await c.slotsAgir('settle');
  const env = c.auWallet[0] || [];
  v(env.length === 1 && env[0].to.toLowerCase() === GAME && env[0].data === Slots.planSettleMany({ contrat: GAME, spinIds: ['1'] }).appels[0].data, 'C: settleMany([1]) sent');
  v(!/short|USDC/.test(c.dom.el('slotsEtat').textContent) && /Spin #1: 3 points, no prize\./.test(c.dom.el('slotsEtat').textContent), 'C: the receipt line (' + c.dom.el('slotsEtat').textContent + ')');
  const chC2 = chaine({ pot: 10n ** 21n }); chC2.ajouter(2, 19900, graine(2, (p) => p === 4));
  const c2 = monter(bloc, chC2);
  await c2.peindreSlots(true);
  v(c2.dom.el('slotsRegler').textContent === 'Settle spin #2 · 15 TBLOCK', 'C: Settle says 1.5 % of a 1,000 TBLOCK pot (' + c2.dom.el('slotsRegler').textContent + ')');
  /* D */
  const chD = chaine({ pot: 0n });
  const d = monter(bloc, chD);
  await d.peindreSlots(true);
  d.dom.el('slotsFondsMontant').value = '12.5';
  await d.slotsFonds();
  const fd = d.auWallet[0] || [];
  v(fd.length === 2 && fd[0].to.toLowerCase() === String(EP.TBLOCK).toLowerCase() && mot(fd[0].data.slice(10), 0) === BigInt(GAME) && mot(fd[0].data.slice(10), 1) === 125n * 10n ** 17n
    && fd[1].to.toLowerCase() === GAME && fd[1].data === '0x' + selecteur('fund(uint256)').slice(2) + w(125n * 10n ** 17n), 'D: fund = approve EXACTLY 12.5 TBLOCK to the game, then fund');
  d.dom.el('slotsFondsMontant').value = '1e9';
  await d.slotsFonds();
  v(d.auWallet.length === 1 && /Type a TBLOCK amount/.test(d.dom.el('slotsFondsEtat').textContent), 'D: a bad amount asks nothing');
  /* E */
  const chE = chaine({ pot: 10n ** 9n }); chE.ajouter(3, 19900, graine(3, (p) => p === 3));
  const ev1 = monter(bloc, chE, { fiche: FICHE_V1 });
  await ev1.peindreSlots(true);
  v(!/No spin has been paid/.test(ev1.dom.el('slotsRegle').textContent) && /Settle within 256 blocks/.test(ev1.dom.el('slotsRegle').textContent), 'E: the live Spin keeps its 256-block rule and no idle line');
  v(ev1.dom.el('slotsRegler').textContent === 'Settle spin #3 · 0.25 USDC' && ev1.dom.el('slotsPayeV3').hidden === true && ev1.dom.el('slotsFondsV3').hidden === true && ev1.dom.el('slotsFondsBouton').hidden === true, 'E: the live Spin keeps USDC, V3 rows hidden (' + ev1.dom.el('slotsRegler').textContent + ')');
  v(/fixed prize per points/.test(ev1.dom.el('slotsRegle').textContent) && ev1.dom.ths[2].textContent === 'Prize (USDC)', 'E: the live rule and table unchanged');
  return e;
}

async function verifierEnvoi(M) {
  const e = [];
  const v = (c, m) => { if (!c) e.push(m); };
  const essai = async (marge) => {
    let gaz = null;
    const eth = { request: async ({ method, params }) => { if (method === 'eth_chainId') return '0x2105'; if (method === 'eth_accounts') return [MOI]; if (method === 'eth_sendTransaction') { gaz = BigInt(params[0].gas); return '0x' + 'ab'.repeat(32); } throw new Error(method); } };
    const rpc = async (m) => { if (m === 'eth_estimateGas') return '0x' + (100000).toString(16); if (m === 'eth_getTransactionReceipt') return { status: '0x1', logs: [] }; throw new Error(m); };
    await M.envoyerDepuisWallet({ eth, rpc, chaineAttendue: 8453, compte: MOI, to: EP.ROUTER, data: '0x12345678', delai: 0, essais: 1, ...(marge === undefined ? {} : { margeGazBps: marge }) });
    return gaz;
  };
  v(await essai(13000) === 130000n, 'F: margeGazBps 13000 = estimate x 1.30');
  v(await essai(undefined) === 125000n, 'F: no margin asked = x 1.25 as before');
  v(await essai(99999) === 125000n && await essai(1) === 125000n, 'F: an out-of-range margin = x 1.25');
  return e;
}

let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
vu(BLOC.length > 5000, 'the slots block is found in app.html');
const e0 = await verifier(BLOC);
vu(e0.length === 0, 'A-E on the slots block: ' + (e0.join(' | ') || 'all green'));
const charger = async (src) => { const f = path.join(ICI, 'zz-mut-envoi-v3-' + process.pid + '-' + n + '.mjs'); fs.writeFileSync(f, src); try { return await import(pathToFileURL(f).href + '?t=' + Date.now()); } finally { fs.rmSync(f, { force: true }); } };
const f0 = await verifierEnvoi(await import('./envoi.js'));
vu(f0.length === 0, 'F on envoi.js: ' + (f0.join(' | ') || 'all green'));

const MUT = [
  ['bloc', 'V3 table: the USDC prize table', '  if (slotsV3(j)) { remplirTableSlotsV3(j, pot); return; }\n', ''],
  ['bloc', 'V3 rule: the live rule', '  if (v3) await peindreTextesSlotsV3(j, pot, prix, reg, msB, contrat); else {', '  if (false) await peindreTextesSlotsV3(j, pot, prix, reg, msB, contrat); else {'],
  ['bloc', 'V3 spin: the USDC spin()', "    if (quoi === 'spin' && v3) { plan = await planSpinV3(j, dit); if (!plan) return; }", '    if (false) { }'],
  ['bloc', 'V3 spin: a token swap first', "    const jt = quoi === 'spin' && !v3 ? jetonChoisi() : null;", "    const jt = quoi === 'spin' ? jetonChoisi() : null;"],
  ['bloc', 'V3 settle: the prize rule (Accept, short)', '  const plan = Slots.planReglement({ spins, pot, table, tete, marge, parts: v3, fenetre: slotsFenetre(j) });', '  const plan = Slots.planReglement({ spins, pot, table, tete, marge, fenetre: slotsFenetre(j) });'],
  ['bloc', 'V3 amounts said in USDC', "const slotsFmt = (x) => (slotsV3() ? SV3.tblockTexte(x) : Slots.usdcPrecis(x));", 'const slotsFmt = (x) => Slots.usdcPrecis(x);'],
  ['bloc', 'USD estimate without a measured price', "slotsPrixTb.usd = Number.isFinite(v) && v > 0 ? v : null;", 'slotsPrixTb.usd = Number.isFinite(v) && v > 0 ? v : 0.0001;'],
  ['bloc', 'quote not read: a batch anyway', "  if (!q || !q.ok || plancher === null) { dit('Not spun: the TBLOCK quote could not be read just now. Nothing was asked.'); return null; }", "  if (!q || !q.ok) q = { devis: '1' }; if (plancher === null) plancher = 0n;"],
  ['bloc', 'V3 rows shown on the live Spin', "  if (slotsV3(j)) { remplirTableSlotsV3(j, pot); return; }", "  if (slotsV3(j)) { remplirTableSlotsV3(j, pot); return; } { const f = $('#slotsFondsV3'); if (f) f.hidden = false; }"],
  ['bloc', 'V3 window: the live 256', "const slotsFenetre = (j = slotsCfg.j) => (slotsV3(j) && Number.isSafeInteger(j.fenetre) && j.fenetre >= 3 ? j.fenetre : Slots.FENETRE);", 'const slotsFenetre = () => Slots.FENETRE;'],
  ['bloc', 'V3 first read: one getLogs over the window', "a <= tr.jusqua; a += Slots.PLAGE_LOGS) logs.push(...(await rpc('eth_getLogs', [Slots.filtreSpunDe({ contrat, joueur: moi, de: a, jusqua: Math.min(tr.jusqua, a + Slots.PLAGE_LOGS - 1) })]) || []));", "a <= tr.jusqua; a = tr.jusqua + 1) logs.push(...(await rpc('eth_getLogs', [Slots.filtreSpunDe({ contrat, joueur: moi, de: a, jusqua: tr.jusqua })]) || []));"],
  ['bloc', 'V3 first read: only 999 blocks', "const de0 = fenS && slotsCfg.scanne === null ? Math.max(Number(j.bloc) || 0, tete - fenS - Slots.DELAI_CIBLE - 40) : tr.de;", 'const de0 = tr.de;'],
  ['bloc', 'fund row shown without wired()', "ouvert = etatV3.wired === true;", 'ouvert = true;'],
  ['bloc', 'fund sent without wired()', "  if (ev3.wired !== true) { dit(", "  if (false) { dit("],
  ['bloc', 'idle line with a pot', "if (rg && pot === 0n && etatV3.lastPaidAt", "if (rg && etatV3.lastPaidAt"],
  ['bloc', 'idle line before the delay', "etatV3.maintenant >= etatV3.lastPaidAt + idle)", "etatV3.maintenant >= etatV3.lastPaidAt)"],
  ['bloc', 'fund approves the router', "  const p = SV3.planFundTblock({ d: slotsRecV3(j), montant: brut });", "  const p = { ok: true, appels: [{ to: EP.USDC, data: '0x' }, { to: EP.ROUTER, data: '0x' }] };"],
  ['envoi', 'gas headroom ignored', "  const gaz = estimation * marge / 10000n;", '  const gaz = estimation * 125n / 100n;'],
  ['envoi', 'any margin accepted', " && Number(margeGazBps) > 12500 && Number(margeGazBps) <= 20000 ?", ' ?'],
];
let tues = 0;
for (const [cle, nom, de, vers] of MUT) {
  const src = cle === 'bloc' ? BLOC : ENVOI;
  vu(src.split(de).length === 2, 'mutant "' + nom + '": unique anchor');
  let e; try { e = cle === 'bloc' ? await verifier(src.replace(de, () => vers)) : await verifierEnvoi(await charger(src.replace(de, () => vers))); } catch (err) { e = ['thrown: ' + err.message]; }
  vu(e.length > 0, 'MUTANT "' + nom + '" turns red');
  if (e.length > 0) tues += 1;
}
console.log('ok slots-v3-app - ' + n + ' assertions, ' + tues + '/' + MUT.length + ' mutants killed; DOES NOT PROVE the browser rendering, a real wallet (sendCalls passes no per-call gas), a deployed BlockSlotsV3');
