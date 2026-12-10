/* test-appelant-de-pile-20261206.mjs -- game883: an unlabelled RPC call keeps its caller (file:function) from the stack, 1 in 20. The real
 *   function is extracted from serveur-web.js and run on stacks shaped like Node 24's (ESM file:// URLs, async frames, Windows paths).
 *   DOES NOT PROVE: which callers prod has (read /sante.santeRpc.appelsLecteurs.sansEtiquette after the deploy). */
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + d : '')); } };
const S = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const i = S.indexOf('function appelantDePile('), j = i < 0 ? -1 : i + S.slice(i).search(/\r?\n\}\r?\n/); /* CRLF-safe (test-tests-portables) */
const f = new Function(S.slice(i, j + 2) + '\nreturn appelantDePile;')();
const P = (...l) => 'Error\n' + l.map((x) => '    at ' + x).join('\n');
t('a keeper round: the keeper file and its function', f(P('compterAppel (file:///app/serveur-web.js:511:80)', 'rpcServeurBrut (file:///app/serveur-web.js:1850:3)',
  'rpcAvecRepli (file:///app/repli-logs.js:40:20)', 'rpcServeur (file:///app/serveur-web.js:1830:10)', 'async lire (file:///app/keeper-agentvault.js:120:9)',
  'async tour (file:///app/keeper-agentvault.js:392:11)')) === 'keeper-agentvault.js:lire');
t('Windows paths too', f(P('compterAppel (file:///D:/tmp/wt-tblock/serveur-web.js:511:80)', 'async avancer (file:///D:/tmp/wt-tblock/spore-ledger.js:75:63)')) === 'spore-ledger.js:avancer');
t('an anonymous frame: file and "?"', f(P('compterAppel (file:///app/serveur-web.js:511:80)', 'file:///app/spore-keeper.js:211:30')) === 'spore-keeper.js:?');
t('only server frames: the first one that is not the reader plumbing', f(P('compterAppel (file:///app/serveur-web.js:511:80)', 'rpcServeurBrut (file:///app/serveur-web.js:1850:3)',
  'rpcServeur (file:///app/serveur-web.js:1830:10)', 'async sandboxJeuLu (file:///app/serveur-web.js:1810:30)')) === 'serveur-web.js:sandboxJeuLu');
t('Object. prefix dropped (an object method)', f(P('compterAppel (file:///app/serveur-web.js:511:80)', 'async Object.avancer (file:///app/spore-ledger.js:75:63)')) === 'spore-ledger.js:avancer');
t('game886: a grouped read sent from the multicall timer (no caller left) is named the grouped reader, not "unknown"',
  f(P('compterAppel (file:///app/serveur-web.js:511:80)', 'rpcServeurBrut (file:///app/serveur-web.js:1850:3)', 'file:///app/serveur-web.js:6867:47',
    'flush (file:///app/multicall-reader.js:17:34)', 'Timeout.go [as _onTimeout] (file:///app/multicall-reader.js:21:105)')) === 'multicall-reader.js:grouped (Spore keepers)');
t('nothing readable: "unknown", never a throw', f('garbage') === 'unknown' && f(undefined) === 'unknown');
t('no line number, no value leaves the function', !/\d/.test(f(P('compterAppel (file:///app/serveur-web.js:511:80)', 'async lire (file:///app/keeper-agentvault.js:120:9)'))));
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
