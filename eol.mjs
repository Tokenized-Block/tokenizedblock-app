/* eol.mjs — searches that do not depend on the checkout's line endings (test-tests-portables.mjs: "ancre de position" -> indexEol()).
 *   A test that looks for '\n}\n' in a file finds it on an LF checkout and MISSES it on a CRLF one (Phil's Windows box): the extraction
 *   comes back empty and the test accuses the code. Here every '\n' of the pattern also matches '\r\n'; nothing else is loosened.
 *   indexEol(text, pattern, from)  -> index of the first match at or after `from`, or -1 (like String.prototype.indexOf)
 *   finEol(text, pattern, from)    -> index just AFTER that match, or -1 (replaces `indexOf(p, from) + p.length`, which is short on CRLF)
 *   incluEol(text, pattern)        -> true when the pattern is in the text (like String.prototype.includes) */
const cache = new Map();
function motif(p) {
  let re = cache.get(p);
  if (!re) {
    re = new RegExp(String(p).split('\n').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\r?\\n'), 'g');
    cache.set(p, re);
  }
  return re;
}
function chercher(texte, p, depuis = 0) {
  const re = motif(p);
  re.lastIndex = Math.max(0, Number(depuis) || 0);
  return re.exec(String(texte));
}
export function indexEol(texte, p, depuis = 0) { const m = chercher(texte, p, depuis); return m ? m.index : -1; }
export function finEol(texte, p, depuis = 0) { const m = chercher(texte, p, depuis); return m ? m.index + m[0].length : -1; }
export function incluEol(texte, p) { return chercher(texte, p, 0) !== null; }
