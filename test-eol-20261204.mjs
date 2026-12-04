/* test-eol-20261204.mjs — eol.mjs: the CRLF-proof searches the portable tests use (test-tests-portables.mjs, "ancre de position").
 * PROVES: the same pattern is found at the same place in an LF and a CRLF text; finEol gives the real end on both; nothing else is
 *   loosened (a lone \r, another character, regex specials are literal); the NEGATIVE WITNESS: plain indexOf misses on CRLF.
 * DOES NOT PROVE: that each test using it is right (each test checks its own facts). */
import { indexEol, finEol, incluEol } from './eol.mjs';
let ok = 0, ko = 0;
const t = (m, c, x = '') => { if (c) ok++; else { ko++; console.log('KO', m, x); } };
const LF = 'function a() {\n  return 1;\n}\nfunction b() {\n  return (x.y + 2) * [3];\n}\n';
const CRLF = LF.replace(/\n/g, '\r\n');
t('negative witness: plain indexOf misses the anchor on CRLF', CRLF.indexOf('\n}\n') === -1 && LF.indexOf('\n}\n') > 0);
t('indexEol finds the same function end on LF and CRLF', indexEol(LF, '\n}\n') === LF.indexOf('\n}\n') && CRLF.slice(indexEol(CRLF, '\n}\n')).startsWith('\r\n}\r\n'));
t('finEol = the real end of the match (LF: +3, CRLF: +5)', finEol(LF, '\n}\n') === LF.indexOf('\n}\n') + 3 && finEol(CRLF, '\n}\n') === indexEol(CRLF, '\n}\n') + 5);
const b = CRLF.indexOf('function b');
t('from: the search starts there, on both', CRLF.slice(b, finEol(CRLF, '\n}\n', b)).endsWith('* [3];\r\n}\r\n') && LF.slice(LF.indexOf('function b'), finEol(LF, '\n}\n', LF.indexOf('function b'))).endsWith('* [3];\n}\n'));
t('regex specials are literal', incluEol(CRLF, '(x.y + 2) * [3];\n}') && !incluEol(LF, '(xay + 2) * [3]'));
t('nothing else is loosened: a lone \\r, a space, or no break do not match', !incluEol('a\r}', '\n}') && !incluEol('a }', '\n}') && !incluEol('a}', '\n}'));
t('not found -> -1, like indexOf', indexEol(LF, '\nnope\n') === -1 && finEol(LF, '\nnope\n') === -1 && indexEol(LF, '\n}\n', LF.length) === -1);
t('a pattern without \\n behaves like indexOf', indexEol(LF, 'return 1;') === LF.indexOf('return 1;') && indexEol(LF, 'return', 20) === LF.indexOf('return', 20));
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
