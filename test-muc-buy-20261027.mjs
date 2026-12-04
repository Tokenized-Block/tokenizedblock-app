// test-muc-buy-20261027 : a tokenized stock with no DexScreener line but a route ACHETABLE read on chain AND a measured table pool
// gets the SAME Buy as the table rows (MUc, prod 2026-10-27 11:59Z). Never on a refused route, never off the table.
// 2026-12-04: since game600 (2026-11-19, owner: "every stock that becomes buyable leaves this list and shows a Buy") the decision is
//   ONE function, achatSansLigne (EXECUTED here, the real line), and the buyable rows are rendered ABOVE the no-buy list with their Buy.
// Bound: static reading of app.html + the real decision evaluated on 6 cases; the click path is the table rows' own (not re-run).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const app = readFileSync(new URL('app.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let n = 0;
const vu = (c, msg) => { assert.ok(c, msg); n += 1; };
const m = app.match(/\n {2}const achatSansLigne = (\(x\) => [^\n]+);\n/);
vu(m, 'the Buy decision of a line-less stock (achatSansLigne) is not found');
const achatSansLigne = new Function('return ' + m[1])();
const adr = '0xb200000000000000000000fd2f87532b90095211';
vu(achatSansLigne({ adr, route: 'ACHETABLE', table: true }) === 'fiche', 'MUc (ACHETABLE + table): Buy');
vu(achatSansLigne({ adr, route: 'ACHETABLE', table: false }) === null, 'off the table: no Buy');
vu(achatSansLigne({ adr, route: 'LIQUIDITE_SOUS_SEUIL', table: true }) === null, 'refused route: no Buy');
vu(achatSansLigne({ adr, route: null, table: true }) === null, 'route not read: no Buy');
vu(achatSansLigne({ adr, route: null, table: false, meilleure: 'aero-new' }) === 'rail', 'the newer Aerodrome factory judged best: the rail Buy');
vu(/const sansLigneAchetables = sansLigneToutes\.filter\(\(x\) => achatSansLigne\(x\)\);/.test(app)
  && /const sansLigneVues0 = sansLigneToutes\.filter\(\(x\) => !achatSansLigne\(x\)\);/.test(app), 'buyable rows are not split from the no-buy list by the same decision');
const rangee = app.slice(app.indexOf('    + sansLigneAchetables.map((x) =>'), app.indexOf("'</button></span></li>').join('')", app.indexOf('    + sansLigneAchetables.map((x) =>')));
vu(/\(achatSansLigne\(x\) === 'rail' \? 'data-acheter-rail' : 'data-acheter'\) \+ '="' \+ enTexte\(x\.adr\) \+ '">Buy/.test(rangee), 'a buyable line-less row has no Buy button');
console.log('test-muc-buy-20261027: ' + n + ' assertions, OK');
