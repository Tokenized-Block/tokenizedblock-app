// test-stocks-semaine-20261119.mjs — THE STOCKS ANNOUNCED « COMING TO BASE THIS WEEK » (week of 2026-11-16) ENTER THE APP, PROVEN.
// ================================================================================================
// WHAT WAS ASKED (lead, 2026-11-19): ANTc WDCc BRK.Bc KOc MCDc WMTc ADBEc GMEc NOWc UBERc SNOWc. GMEc and MCDc were already in the
//   registry. Each other one enters only PROVEN on chain (actions-chaine.js prouverAction: code === 0xef, the factory's B20Created log
//   in a status 0x1 receipt, tx.from = the issuer's creator), on two nodes; a stock whose pool passes the app's rule (stock-census.js,
//   the route pass's own code) joins ACTIONS_COINBASE (Buy through the existing route code), every other one is DISPLAY-ONLY.
// THE RECORDED READS: mesures/stocks-semaine-20261119.json — the /api/trending actionsChaine.liste rows read (x-ms-monitor: 1), the
//   two proofs per stock (base-rpc.publicnode.com, mainnet.base.org) and the two census reads (blocks 59 534 617 / 59 534 921).
// WHAT THIS TEST PROVES:
//   A. each added address in paires.js (and index.html for the registry two) EQUALS the proven address of the fixture, with the
//      company name asked; the served address equals it where the server listed one; both proofs say PROUVE for that address and tx.
//   B. Buy vs display-only follows the census: WDCc and KOc pass on both reads (registry); the 7 others have 0 units or fail (display).
//   C. the two « ANTc » look-alikes (other creators, refused) are nowhere; no « real stock » wording on the card.
//   D. live (TB_OFFLINE=1 skips, said): prouverAction re-run now on one public node for each of the 9, read-only.
//   E. mutants: each altered input must turn the judge red.
import { indexEol, finEol, incluEol } from './eol.mjs'; /* 2026-12-04: CRLF-proof anchors (test-tests-portables) */
import { readFileSync } from 'node:fs';

let ok = 0, ko = 0, skipped = 0;
const check = (cond, what, seen) => {
  if (cond) { ok += 1; console.log('  ok  ' + what); }
  else { ko += 1; console.log('  KO  ' + what + (seen === undefined ? '' : '\n        seen: ' + String(seen).slice(0, 400))); }
};
const read = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const P = await import('./paires.js');
const AC = await import('./actions-chaine.js');
const FIX = JSON.parse(read('mesures/stocks-semaine-20261119.json'));
const INDEX = read('index.html');

const NAMES = { ANTc: 'Anthropic', WDCc: 'Western Digital', 'BRK.Bc': 'Berkshire Hathaway', KOc: 'Coca-Cola', WMTc: 'Walmart', ADBEc: 'Adobe',
  NOWc: 'ServiceNow', UBERc: 'Uber', SNOWc: 'Snowflake' };
/* 2026-11-21: ANTc moved to the registry on a NEW two-node census (mesures/census-ant-brk-20261121.json: PASS on both, $668,956);
 *   BRK.Bc measured the same day ($0, ECART on both) stays display-only. The judge reads ANTc's census from that newer fixture. */
const REGISTRY = ['WDCc', 'KOc', 'ANTc'];
const DISPLAY = ['BRK.Bc', 'WMTc', 'NOWc', 'UBERc', 'SNOWc', 'ADBEc'];
const FIX21 = JSON.parse(read('mesures/census-ant-brk-20261121.json'));
for (const s of Object.keys(FIX21.stocks)) if (FIX.stocks[s] && FIX.stocks[s].adr === FIX21.stocks[s].adr) FIX.stocks[s].census = FIX21.stocks[s].census;
const NODES = ['publicnode', 'baseorg'];

/** index.html STOCKS_BASE_REGISTRY rows { symbol, nom, adr } (the literal lines; asserted found) */
function indexRows(src) {
  const i = src.indexOf('const STOCKS_BASE_REGISTRY = [');
  if (i < 0) return null;
  const body = src.slice(i, indexEol(src, '\n];', i));
  return [...body.matchAll(/\{ symbol: '([^']+)', nom: '([^']+)', adr: '(0x[0-9a-f]{40})' \}/g)].map((m) => ({ symbol: m[1], nom: m[2], adr: m[3] }));
}

/** THE JUDGE: every failure, as words (an empty list = green). Pure, so the mutants below feed it altered inputs. */
function judge({ registry, displayOnly, index, fix, cardHtml }) {
  const f = [];
  const idx = indexRows(index);
  if (!idx || idx.length < 70) f.push('index.html STOCKS_BASE_REGISTRY not found');
  for (const s of [...REGISTRY, ...DISPLAY]) {
    const x = fix.stocks[s];
    if (!x || !/^0x[0-9a-f]{40}$/.test(x.adr)) { f.push(s + ': no proven address in the fixture'); continue; }
    for (const n of NODES) {
      const p = x.proofs && x.proofs[n];
      if (!p || p.etat !== 'PROUVE' || p.adr !== x.adr || p.tx !== x.creationTx || p.createur !== AC.CREATEUR_EMETTEUR || p.symbole !== s)
        f.push(s + ': proof on ' + n + ' is not PROUVE for this address, tx, creator and symbol');
    }
    const served = fix.served.liste[s];
    if (served && served.adr !== x.adr) f.push(s + ': the served address differs from the proven one');
    const inReg = registry.filter((r) => r.symbole === s), inDo = displayOnly.filter((r) => r.symbol === s);
    if (REGISTRY.includes(s)) {
      if (inReg.length !== 1 || inReg[0].adr !== x.adr || inReg[0].nom !== NAMES[s]) f.push(s + ': registry row is not the proven address with the name asked');
      if (inDo.length) f.push(s + ': also display-only');
      const ir = (idx || []).filter((r) => r.symbol === s);
      if (ir.length !== 1 || ir[0].adr !== x.adr || ir[0].nom !== NAMES[s]) f.push(s + ': index.html row is not the proven address with the name asked');
      if (!NODES.every((n) => x.census[n].passes === true)) f.push(s + ': in the registry but the census did not pass on both reads');
    } else {
      if (inDo.length !== 1 || inDo[0].adr !== x.adr || inDo[0].name !== NAMES[s] || inDo[0].batch !== '2026-11-19') f.push(s + ': display-only row is not the proven address with the name asked');
      if (inReg.length || registry.some((r) => r.adr === x.adr)) f.push(s + ': in the registry (it would get a Buy)');
      if (NODES.some((n) => x.census[n].passes === true)) f.push(s + ': display-only although a census read passed');
    }
  }
  for (const l of fix.refusedLookalikes) {
    if (l.code !== 'CREATEUR') f.push('look-alike ' + l.adr + ' is not a creator refusal');
    if (registry.some((r) => r.adr === l.adr) || displayOnly.some((r) => r.adr === l.adr) || index.includes(l.adr)) f.push('look-alike ' + l.adr + ' is listed');
  }
  if (/real stock/i.test(cardHtml)) f.push('the card says « real stock »');
  for (const s of DISPLAY) if (!cardHtml.includes('data-display-only="' + fix.stocks[s].adr + '"')) f.push(s + ': not on the display-only card');
  return f;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const card = P.displayOnlyStocksHtml({ escape: esc, short: (a) => a.slice(0, 6) + '…' + a.slice(-4) });
const real = { registry: P.ACTIONS_COINBASE, displayOnly: P.DISPLAY_ONLY_STOCKS, index: INDEX, fix: FIX, cardHtml: card };

console.log('A-C. the added stocks equal the proven addresses; Buy or display-only follows the census');
check(Array.isArray(indexRows(INDEX)) && indexRows(INDEX).length === P.ACTIONS_COINBASE.length,
  'index.html STOCKS_BASE_REGISTRY found, one row per registry stock (' + (indexRows(INDEX) || []).length + ')',
  (indexRows(INDEX) || []).length + ' vs ' + P.ACTIONS_COINBASE.length);
const fails = judge(real);
check(fails.length === 0, 'judge: 9 stocks proven on 2 nodes, 3 registry + 6 display-only, look-alikes absent, no « real stock »', fails.join(' | '));
/* 2026-11-22: + INTCc (supply remeasured above zero, its newer-factory pool passes the app's rule; the reason sits in paires.js and test-paires.mjs) */
check(P.ACTIONS_COINBASE.length === 84 && P.DISPLAY_ONLY_STOCKS.length === 35, 'counts: registry 84 (81 + KOc + ANTc 2026-11-21 + INTCc 2026-11-22; WDCc came in c367f39b), display-only 35 (29 + 7 - ANTc)',
  P.ACTIONS_COINBASE.length + ' / ' + P.DISPLAY_ONLY_STOCKS.length);
check(['GMEc', 'MCDc'].every((s) => P.ACTIONS_COINBASE.filter((r) => r.symbole === s).length === 1), 'GMEc and MCDc stay in the registry, once each');
check(REGISTRY.every((s) => P.hookDeLancementPour(FIX.stocks[s].adr, 8453, { v9: true, h7030: true }) === null),
  'WDCc and KOc open no launch hook (outside 7030, V8, V9)');
check(DISPLAY.every((s) => P.isDisplayOnlyStock(FIX.stocks[s].adr) && !P.pairesProposees(8453).some((p) => String(p.adr).toLowerCase() === FIX.stocks[s].adr)),
  'the 7 display-only are never proposed as a pair');

console.log('D. live re-proof, read-only, one public node');
if (process.env.TB_OFFLINE === '1') { skipped += 1; console.log('  --  TB_OFFLINE=1: NOT MEASURED here'); }
else {
  const urls = ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'];
  const mk = (u) => async (m, p) => {
    for (let k = 0; k < 5; k += 1) {
      try {
        const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: m, params: p }), signal: AbortSignal.timeout(15000) });
        if (r.status === 429) { await new Promise((s) => setTimeout(s, 800 * (k + 1))); continue; }
        const j = await r.json();
        if (j.error) throw new Error(JSON.stringify(j.error).slice(0, 100));
        return j.result;
      } catch (e) { if (k === 4) throw e; await new Promise((s) => setTimeout(s, 500)); }
    }
    throw new Error('429');
  };
  const rpc = AC.lecteurPreuves(urls.map(mk));
  const seen = [];
  for (const s of [...REGISTRY, ...DISPLAY]) {
    const x = FIX.stocks[s];
    const p = await AC.prouverAction({ rpc, adr: x.adr, tx: x.creationTx }).catch((e) => ({ etat: 'NON_MESURE', pourquoi: String(e.message) }));
    seen.push(s + ' ' + p.etat + (p.code ? ' ' + p.code : ''));
  }
  if (seen.some((l) => / NON_MESURE/.test(l)) && !seen.some((l) => / REFUSE/.test(l))) { skipped += 1; console.log('  --  a node did not answer: NOT MEASURED here (' + seen.join(', ') + ')'); }
  else check(seen.every((l) => / PROUVE$/.test(l)), 'prouverAction now: the 9 addresses are PROUVE', seen.join(', '));
}

console.log('E. mutants (each must turn the judge red)');
const flip = (a) => a.slice(0, -1) + (a.slice(-1) === '0' ? '1' : '0');
const clone = (o) => JSON.parse(JSON.stringify(o));
const MUTANTS = [
  ['WDCc address off by one digit in the registry', () => ({ ...real, registry: P.ACTIONS_COINBASE.map((r) => (r.symbole === 'WDCc' ? { ...r, adr: flip(r.adr) } : r)) })],
  ['KOc dropped from index.html', () => ({ ...real, index: INDEX.replace(/\n {2}\{ symbol: 'KOc'[^\n]*/, '') })],
  /* 2026-11-21: ANTc is in the registry now — the look-alike mutants target its REGISTRY row, and WMTc's display row */
  ['ANTc registry row points at a look-alike', () => ({ ...real, registry: P.ACTIONS_COINBASE.map((r) => (r.symbole === 'ANTc' ? { ...r, adr: FIX.refusedLookalikes[0].adr } : r)) })],
  ['WMTc display row points at a look-alike', () => ({ ...real, displayOnly: P.DISPLAY_ONLY_STOCKS.map((r) => (r.symbol === 'WMTc' ? { ...r, adr: FIX.refusedLookalikes[0].adr } : r)) })],
  ['ANTc moved back to the registry with a census that did not pass', () => ({ ...real, fix: { ...FIX, stocks: { ...FIX.stocks, ANTc: { ...FIX.stocks.ANTc, census: { publicnode: { passes: true }, baseorg: { passes: false } } } } } })],
  ['BRK.Bc moved into the registry (it would get a Buy)', () => ({ ...real, registry: [...P.ACTIONS_COINBASE, { symbole: 'BRK.Bc', nom: 'Berkshire Hathaway', adr: FIX.stocks['BRK.Bc'].adr }] })],
  ['ADBEc missing from the display list', () => ({ ...real, displayOnly: P.DISPLAY_ONLY_STOCKS.filter((r) => r.symbol !== 'ADBEc') })],
  ['Coca-Cola renamed', () => ({ ...real, registry: P.ACTIONS_COINBASE.map((r) => (r.symbole === 'KOc' ? { ...r, nom: 'The Coca-Cola Company' } : r)) })],
  ['a proof turned REFUSE in the fixture', () => { const f = clone(FIX); f.stocks.NOWc.proofs.baseorg.etat = 'REFUSE'; return { ...real, fix: f }; }],
  ['a proof by another creator', () => { const f = clone(FIX); f.stocks.UBERc.proofs.publicnode.createur = FIX.refusedLookalikes[0].txFrom; return { ...real, fix: f }; }],
  ['the served address differs', () => { const f = clone(FIX); f.served.liste.WMTc.adr = flip(f.served.liste.WMTc.adr); return { ...real, fix: f }; }],
  ['a registry stock whose census failed', () => { const f = clone(FIX); f.stocks.WDCc.census.baseorg.passes = false; return { ...real, fix: f }; }],
  ['a display-only stock whose census passed', () => { const f = clone(FIX); f.stocks.SNOWc.census.publicnode.passes = true; return { ...real, fix: f }; }],
  ['« real stock » on the card', () => ({ ...real, cardHtml: card + '<p>a real stock</p>' })],
  ['look-alike added to index.html', () => ({ ...real, index: INDEX + FIX.refusedLookalikes[1].adr })],
];
let killed = 0;
for (const [name, make] of MUTANTS) {
  const f = judge(make());
  if (f.length) { killed += 1; console.log('  ok  mutant killed: ' + name + ' (' + f[0] + ')'); }
  else console.log('  KO  mutant SURVIVED: ' + name);
}
check(killed === MUTANTS.length, 'mutants ' + killed + '/' + MUTANTS.length + ' killed');

console.log('\n' + ok + ' ok, ' + ko + ' KO' + (skipped ? ', ' + skipped + ' not measured here' : '') + ' · mutants ' + killed + '/' + MUTANTS.length);
if (ko) process.exit(1);
