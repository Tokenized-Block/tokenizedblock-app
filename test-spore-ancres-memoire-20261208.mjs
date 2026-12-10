/* test-spore-ancres-memoire-20261208.mjs -- game925: a vault's FIRST Started (base0, anchor0) is kept across a restart.
 *   Prod 07/12, game924's named counter: 'spore-keeper.js:ancre' asked the archive node 72 times in the 7 min after a deploy (its 10,000 calls a
 *   day had run out; the keepers then could not read births). The fact never changes; it was kept in memory only.
 * AFFIRME (EXECUTES the real slice of spore-keeper.js, from `const nes = new Map()` to the end of ancre()):
 *   - first life: the log is read from the chain (rpc called) and written to the memory;
 *   - after a "restart" (a new instance reading that memory): the same vault costs 0 rpc calls and gives the same base0 / anchor0;
 *   - a malformed line in the memory is skipped and read from the chain again (never trusted);
 *   - a memory that throws on read starts empty, the keeper still works.
 * MUTANT: drop garderAncres() at the find -> RED. NE PROUVE PAS: the volume in prod (read /sante archive.refusParQui after the NEXT deploy:
 *   'spore-keeper.js:ancre' should be ~0). */
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + d : '')); } };
const SRC = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const i = SRC.indexOf('  const nes = new Map(), ancres = new Map()'), a0 = SRC.indexOf('async function ancre(', i), j = a0 < 0 ? -1 : a0 + SRC.slice(a0).search(/\r?\n {2}\}\r?\n/); /* CRLF-safe */
if (i < 0 || a0 < 0 || j <= a0) throw new Error('slice not found');
const slice = SRC.slice(i, j) + '\n  }\n';
const low = (x) => String(x || '').toLowerCase();
const STARTED = '0x' + 'ab'.repeat(32);
const monter = (memoireAncres, rpc) => new Function('low', 'memoireAncres', 'rpc', 'pasLogs', 'SP_TOPIC', '"use strict";\n' + slice + '\nreturn { ancre, ancres };')(low, memoireAncres, rpc, 1000, { Started: STARTED });
const V = '0x44243bfef0efeb324b1ac74bb1b72513e8c88d6a';
/* the vault's Started log: base0 = 721982, anchor0 = -14091 (int24 in a 32-byte word) */
const word = (n) => (BigInt.asUintN(256, BigInt(n))).toString(16).padStart(64, '0');
const log = { address: V, data: '0x' + word(721982) + word(-14091) };
const disque = { v: null, lire() { return this.v; }, ecrire(o) { this.v = JSON.parse(JSON.stringify(o)); } };
let appels = 0; const rpc = async () => { appels++; return [log]; };

const k1 = monter(disque, rpc);
const r1 = await k1.ancre(V.toUpperCase().replace('0X', '0x'), 100);
t('first life: read from the chain', appels === 1 && r1 && r1.base0 === 721982n && r1.anchor0 === -14091, JSON.stringify({ appels, r1: r1 && { b: String(r1.base0), a: r1.anchor0 } }));
t('and written to the memory', disque.v && disque.v[V] && disque.v[V].base0 === '721982' && disque.v[V].anchor0 === -14091, JSON.stringify(disque.v));
appels = 0;
const k2 = monter(disque, rpc);
const r2 = await k2.ancre(V, 100);
t('W after a restart: 0 rpc calls, same base0 / anchor0', appels === 0 && r2.base0 === 721982n && r2.anchor0 === -14091, appels);
t('even with no birth block known yet (depuis null): served from memory', (await monter(disque, rpc).ancre(V, null)).anchor0 === -14091);
appels = 0;
const mal = { lire: () => ({ [V]: { base0: 'abc', anchor0: -14091 }, '0xnope': { base0: '1', anchor0: 1 }, ['0x' + '1'.repeat(40)]: { base0: '5', anchor0: 9e9 } }), ecrire() {} };
const k3 = monter(mal, rpc);
t('malformed lines are skipped, nothing loaded', k3.ancres.size === 0, k3.ancres.size);
await k3.ancre(V, 100);
t('...and the vault is read from the chain again', appels === 1);
const k4 = monter({ lire() { throw new Error('volume'); }, ecrire() { throw new Error('volume'); } }, rpc);
t('a memory that throws: starts empty and still reads', (await k4.ancre(V, 100)).anchor0 === -14091);
t('no memory at all (null): unchanged behaviour', (await monter(null, rpc).ancre(V, 100)).anchor0 === -14091);
const S = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('the server gives each factory its own file on the volume', /memoireAncres: surVolume\('spore-anchors-' \+ String\(factory\)/.test(S));
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exitCode = ko ? 1 : 0;
