/* test-spore-memory-20261203.mjs -- game816: a Spore not read yet after a restart stays on the pages, for 15 minutes, and only there. */
import { readFileSync } from 'node:fs';
import { createSporeMemory } from './spore-memory.js';
let ok = 0, ko = 0, disk = null, now = 1e12; const t = (m, c, x = '') => { if (c) ok++; else { ko++; console.log('KO', m, x); } };
const o = { lire: () => disk, ecrire: (x) => { disk = JSON.parse(JSON.stringify(x)); }, now: () => now }, s = (a, v = 1) => ({ address: '0x' + a, v }), A = (l) => l.map((x) => x.address).join();
const m = createSporeMemory(o); t('all read: the list as it is', A(m.complete([s('a'), s('b')])) === '0xa,0xb');
now += 1000; const r = createSporeMemory(o);
t('a restart, nothing read yet: both still shown', A(r.complete([])) === '0xa,0xb');
t('one read again: its new reading, the other as it was, none twice', JSON.stringify(r.complete([s('b', 2)])) === JSON.stringify([s('b', 2), s('a')]));
now += 899000; t('just before 15 minutes: still shown', A(r.complete([s('b')])) === '0xb,0xa');
now += 2000; t('past 15 minutes: gone', A(r.complete([s('b')])) === '0xb');
disk = { spores: 'x' }; t('an unreadable file starts empty', createSporeMemory(o).complete([]).length === 0);
t('a full disk does not break the page', createSporeMemory({ now: () => now, ecrire: () => { throw new Error('disk'); } }).complete([s('a')]).length === 1);
const S = readFileSync('serveur-web.js', 'utf8');
t('pages only: the three page routes ask for it (list, story, DNA Atlas); the sale and the MCP server do not', (S.match(/corpsSporesApi\(true\)/g) || []).length === 3 && (S.match(/memoireSpores\./g) || []).length === 3 && S.includes('else if (pages === true) for (const c of corps) { const l = memoireSpores.account(c.address)') &&!/memoireSpores/.test(readFileSync('spore-keeper.js', 'utf8')) && /const corpsVivants = \(\) => \[\.\.\.\(keeperSpore18/.test(S));
{ const q = createSporeMemory(o), l = { worth: '5', result: '1' }; q.account('0xA', l);
  t('the last account stays 15 minutes, whole', q.account('0xa') === l && q.account('0xb') === null); now += 900001; t('then it goes', q.account('0xa') === null); }
{ const { creerRegistre } = await import('./spore-ledger.js'); let fail = false; const R = creerRegistre({ from: 1, lag: 0, now: () => now });
  const rpc = async (m) => { if (fail) throw new Error('busy'); return m === 'eth_blockNumber' ? '0x64' : []; }, sp = [{ address: '0x' + '1'.repeat(40), vaults: [] }];
  t('never read to the end: not recent', R.etat().recent === false); await R.avancer(rpc, sp); t('read to the end', R.etat().complete && R.etat().recent);
  fail = true; await R.avancer(rpc, sp); t('one failed round: not complete, still recent', !R.etat().complete && R.etat().recent);
  now += 900001; t('15 minutes of failures: not recent', R.etat().recent === false); }
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
