/* test-spore-decouverte-memoire-20261208.mjs -- game926: a Spore keeper's restart reads only the factory blocks it has not read yet.
 *   Prod 07/12 23:29 UTC: after game925's deploy, with the archive node's day spent, every Spore keeper read 0 Spore (/api/spores empty)
 *   until the next UTC day: the factory history (Hatched / Bred / Migrated) was re-read from the factory block at each restart.
 * AFFIRME (EXECUTES the real slice of spore-keeper.js, from `let rattrape = false;` to the end of decouvrirFenetres()):
 *   - first life: the history is read from the factory block, then written (cursor, Spores, birth blocks, moves);
 *   - W after a restart: the Spores are back at once and getLogs starts at the saved cursor (0 window under it);
 *   - the set is the keeper's send allowlist: a file with ONE Spore the factory denies (isSpore false), or whose isSpore read fails,
 *     a malformed address, another factory, or a cursor not past the factory block is IGNORED WHOLE (history from the factory block);
 *   - a memory that throws on read: as before.
 * MUTANT: drop the isSpore check -> RED. NE PROUVE PAS: the volume in prod (after the NEXT deploy: /api/spores lists the Spores in the
 *   first round, /sante sporeKeeper*.compteurs.reprisDuDisque > 0, archive refusParQui 'spore-keeper.js:decouvrir' ~0). */
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + d : '')); } };
const SRC = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const i = SRC.indexOf('  let rattrape = false;'), f0 = SRC.indexOf('async function decouvrirFenetres(', i), j = f0 < 0 ? -1 : f0 + SRC.slice(f0).search(/\r?\n {2}\}\r?\n/); /* CRLF-safe */
if (i < 0 || f0 < 0 || j <= f0) throw new Error('slice not found');
const slice = SRC.slice(i, j) + '\n  }\n';
const { selecteur } = await import('./keccak.js');
const { SP_TOPIC } = await import('./spore.js');
const low = (x) => String(x || '').toLowerCase(), ADR = /^0x[0-9a-f]{40}$/;
const w = (hex, k = 0) => { const m = low(hex).replace(/^0x/, '').slice(64 * k, 64 * (k + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };
const adr = (hex, k = 0) => { const v = w(hex, k); return v === null ? null : '0x' + v.toString(16).padStart(40, '0'); };
const FAC = '0x0f882e1e2e22fba9f318a1e668dfd5637c8b470e', FB = 1000, PAS = 100, HEAD = 1450;
const S1 = '0x8ecfc4df526a959162df7f52fd57a5190b0132b6', S2 = '0xebaf235e69080c69b2220df04918eb7a1fb5a7b5';
const word = (a) => '0x' + a.slice(2).padStart(64, '0');
const LOGS = [{ topics: [SP_TOPIC.Hatched, word('0x' + '9'.repeat(40))], data: word(S1) + '0'.repeat(64), blockNumber: '0x' + (1100).toString(16) },
  { topics: [SP_TOPIC.Hatched, word('0x' + '9'.repeat(40))], data: word(S2) + '0'.repeat(64), blockNumber: '0x' + (1300).toString(16) }];
function monter(memoireDecouverte, { refuse = new Set(), casse = false } = {}) {
  const fenetres = [];
  const rpc = async (m, p) => { if (m !== 'eth_getLogs') throw new Error(m); const a = Number(p[0].fromBlock), b = Number(p[0].toBlock); fenetres.push(a); return LOGS.filter((l) => Number(l.blockNumber) >= a && Number(l.blockNumber) <= b); };
  const call = async (to, data) => { if (casse) throw new Error('node'); const s = '0x' + data.slice(-40); return low(to) === FAC && !refuse.has(s) ? word('0x1') : word('0x0'); };
  const st = { curseur: FB, compteurs: {} }, spores = new Set(), nes = new Map(), deplaces = new Map();
  const k = new Function('low', 'ADR', 'w', 'adr', 'selecteur', 'call', 'rpc', 'FAC', 'factoryBlock', 'maxSpores', 'spores', 'nes', 'deplaces', 'st', 'SP_TOPIC', 'pasLogs', 'fenetresParTour', 'maintenant', 'memoireDecouverte',
    '"use strict";\n' + slice + '\nreturn { decouvrir };')(low, ADR, w, adr, selecteur, call, rpc, FAC, FB, 5000, spores, nes, deplaces, st, SP_TOPIC, PAS, 10, () => Date.now(), memoireDecouverte);
  return { ...k, st, spores, nes, fenetres };
}
const disque = { v: null, lire() { return this.v; }, ecrire(o) { this.v = JSON.parse(JSON.stringify(o)); } };
const a = monter(disque); await a.decouvrir(HEAD);
t('first life: history from the factory block, both Spores found', a.fenetres[0] === FB && a.spores.has(S1) && a.spores.has(S2), JSON.stringify(a.fenetres));
t('and written: cursor past the head, Spores, birth blocks', disque.v && disque.v.curseur === HEAD + 1 && disque.v.spores.length === 2 && disque.v.nes[S1] === 1100 && disque.v.factory === FAC, JSON.stringify(disque.v));
const b = monter(disque); await b.decouvrir(HEAD + 120);
t('W restart: the Spores are back at once, births too', b.spores.has(S1) && b.spores.has(S2) && b.nes.get(S2) === 1300);
t('W restart: no window under the saved cursor (reads only the new blocks)', b.fenetres.length > 0 && Math.min(...b.fenetres) === HEAD + 1, JSON.stringify(b.fenetres));
t('it says how many came from the disk', b.st.compteurs.reprisDuDisque === 2);
const ignore = async (nom, mem, opts) => { const x = monter(mem, opts); await x.decouvrir(HEAD); t(nom, x.fenetres[0] === FB && x.st.compteurs.reprisDuDisque === undefined, JSON.stringify(x.fenetres.slice(0, 2))); };
await ignore('a Spore the factory denies (isSpore false): the file is ignored whole', disque, { refuse: new Set([S2]) });
await ignore('isSpore not readable: ignored whole', disque, { casse: true });
const v0 = disque.v;
await ignore('a malformed address: ignored', { lire: () => ({ ...v0, spores: [S1, '0xnope'] }) });
await ignore('another factory: ignored', { lire: () => ({ ...v0, factory: '0x' + '2'.repeat(40) }) });
await ignore('a cursor not past the factory block: ignored', { lire: () => ({ ...v0, curseur: FB }) });
await ignore('a memory that throws: as before', { lire() { throw new Error('volume'); }, ecrire() {} });
const S = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('the server gives each factory its own file', /memoireDecouverte: surVolume\('spore-seen-' \+ String\(factory\)/.test(S));
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exitCode = ko ? 1 : 0;
