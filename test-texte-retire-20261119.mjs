/* test-texte-retire-20261119.mjs — 2026-11-19 (Phil: "I must not have to re-check behind you"). The features removed today (missions and
 *   tasks, the older TicketPot pot, duels, the bot loop, the Bridge, "Rolls on UNIT", BaseStonk as the in-app buy, the profile's internal
 *   jargon) must not come back as text a person can SEE: the markup outside comments, title / aria-label / placeholder / alt attributes,
 *   and every string literal of the page script and of the served modules named here (code comments are ignored).
 * Each phrase is checked in the files where it used to be shown. The extractor is proven first on four witnesses (markup and a string
 *   are seen; an HTML comment and a JS comment are not), then on a mutant: the real app.html with one removed phrase put back must fail. */
import fs from 'node:fs';
import assert from 'node:assert/strict';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

/** the string literals of a script, comments skipped (a regex literal is skipped too) */
export function chainesJs(src) {
  const out = []; let i = 0; const L = src.length; let prev = '';
  while (i < L) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { const j = src.indexOf('\n', i); i = j < 0 ? L : j; continue; }
    if (c === '/' && d === '*') { const j = src.indexOf('*/', i + 2); i = j < 0 ? L : j + 2; continue; }
    if (c === '/' && /^[(,=:[!&|?{};+\-*%<>~^]$|^$|^return$|^typeof$/.test(prev)) {
      let j = i + 1, cls = false;
      while (j < L && src[j] !== '\n') { const x = src[j]; if (x === '\\') { j += 2; continue; } if (x === '[') cls = true; else if (x === ']') cls = false; else if (x === '/' && !cls) break; j++; }
      i = j + 1; prev = 'r'; continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1, s = '';
      while (j < L && src[j] !== c) {
        if (src[j] === '\\') { s += src[j + 1] === 'n' ? ' ' : src[j + 1]; j += 2; continue; }
        if (c === '`' && src[j] === '$' && src[j + 1] === '{') { let p = 1; j += 2; while (j < L && p) { if (src[j] === '{') p++; else if (src[j] === '}') p--; j++; } s += ' '; continue; }
        if (c !== '`' && src[j] === '\n') break;
        s += src[j]; j++;
      }
      out.push(s); i = j + 1; prev = 's'; continue;
    }
    if (!/\s/.test(c)) prev = /[A-Za-z0-9_$]/.test(c) ? (/[A-Za-z0-9_$]$/.test(prev) ? prev + c : c) : c;
    i++;
  }
  return out;
}
/** what a person can read in an HTML file: text outside comments / styles, the four attributes, the strings of its scripts */
export function texteHtml(html) {
  const parts = [];
  let h = html.replace(/<!--[\s\S]*?-->/g, ' ');
  h = h.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, (_, js) => { parts.push(...chainesJs(js)); return ' '; });
  h = h.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  h.replace(/\s(?:title|aria-label|placeholder|alt)="([^"]*)"/gi, (_, v) => { parts.push(v); return ''; });
  parts.unshift(h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' '));
  return parts.join('\n');
}
const visible = (f, src = fs.readFileSync(f, 'utf8')) => (/\.html$/.test(f) ? texteHtml(src) : chainesJs(src).join('\n'));

/* ── the extractor, proven on its own witnesses ── */
ok(texteHtml('<p>Rolls on UNIT</p>').includes('Rolls on UNIT'), 'markup text is seen');
ok(!texteHtml('<!-- Rolls on UNIT --><p>x</p>').includes('Rolls on UNIT'), 'an HTML comment is not seen');
ok(texteHtml('<script>const a = "x" + \'Rolls on UNIT\';</script>').includes('Rolls on UNIT'), 'a script string is seen');
ok(!texteHtml('<script>/* Rolls on UNIT */ const a = 1; // Rolls on UNIT\n</script>').includes('Rolls on UNIT'), 'a script comment is not seen');
ok(texteHtml('<button title="Rolls on UNIT">x</button>').includes('Rolls on UNIT'), 'a title attribute is seen');
ok(chainesJs("const r = /'/g; const t = 'Rolls on UNIT';").includes('Rolls on UNIT'), 'a regex literal with a quote does not hide the next string');

/* ── the phrases, each in the files where it was shown ── */
const APP = ['app.html'];
const INTERDITS = [
  // Game tab (How it works, the strip, Earn, the level perk, the week pass)
  ["THE WEEK'S POT", APP], ['04 · MISSIONS', APP], ['06 · DUELS', APP], ['Rolls on UNIT', APP], ['Mission rewards', APP],
  ["This week's reward pot", APP], ['in this week\'s older pot (TicketPot)', APP], ['days with tasks open', APP], ['Tasks today:', APP],
  ['task credit', ['holders-vue.js']], ['older pot (TicketPot)', ['holders-vue.js']],
  ['not a way to pay here', APP], ['Buy TBLOCK on BaseStonk', APP], ['Buy on BaseStonk', APP],
  ['A skin minted or held also opens that', APP],
  // Help sheet
  ['Give it a look with a skin', APP], ['New here? Start with these 3<', []],
  // Feed, Create, Tokenized, profile, Brain
  ['each one burns TBLOCK', APP], ['a post from X, your store', APP], ['the same 0.001 ETH Birth fee as any block', APP],
  ['glued facts', APP], ['∛(USD cap)', APP], ['Mood = fly brain', APP], ['Bot loop · Option A', []], ['Option A: it proposes', APP],
  // Fees & risks
  ['Mission reward', ['frais-risques.js']], ['Day credit for tasks', ['frais-risques.js']], ["Week\\'s reward pot", []],
  ['Skin and tasks', ['frais-risques.js']], ['Who controls the week', ['frais-risques.js']], ['a missions verifier', ['frais-risques.js']],
  ['bonus entries in that week', ['frais-risques.js']], ['joined duels', ['frais-risques.js']],
  // Control panel
  ['Post a task', ['commandes-panel.js', 'panneau-commandes.js']], ['today’s tasks', ['commandes-panel.js', 'panneau-commandes.js']],
  ['the week-pot perk', ['commandes-panel.js']], ['Duels — open challenges', ['commandes-panel.js']],
  // TAM, MCP
  ['TAM minting is coming soon', ['tam-onglet.js']], ['tblock_missions', ['mcp-tblock.js']], ['Read the mission board', ['mcp-tblock.js']],
];
const cache = new Map();
const lire = (f) => { if (!cache.has(f)) cache.set(f, visible(f)); return cache.get(f); };
for (const [phrase, fichiers] of INTERDITS) for (const f of fichiers) ok(!lire(f).includes(phrase), f + ' still shows « ' + phrase + ' »');
/* the markup itself: the Feed placeholder card's title and the removed Create / Brain blocks are gone or hidden */
const app = fs.readFileSync('app.html', 'utf8');
ok(!/<p class="titre">Who bought, and at what price<\/p>/.test(app), 'the Feed "Who bought" card is gone');
ok(!/id="cGoBridge"/.test(app) && !/id="cBridgeRetarget"/.test(app), 'the Create Bridge link is gone');
ok(/<details class="bDetail" id="tbTasksDetails"[^>]*\shidden>/.test(app), 'the Brain "Tasks · on-chain tools" block is hidden');
ok(/<div class="carte" id="bBotLoopCarte" hidden>/.test(app) && /<details class="bcBot" hidden>/.test(app), 'the bot loop is hidden');
ok(/<summary class="titre">After your first block<\/summary>/.test(app), 'the second "New here" heading is renamed');
ok(/const DUELS_RETIRES = true;/.test(app) && /on = !DUELS_RETIRES && !!contrat/.test(app), 'duels never show, whatever /api/duels serves');

/* ── the mutant: the real app.html with one removed phrase put back as markup must be caught ── */
const mutant = app.replace('<p class="sous phraseJeux" id="tirSous"', '<p class="note">Rolls on UNIT</p><p class="sous phraseJeux" id="tirSous"');
ok(mutant !== app && texteHtml(mutant).includes('Rolls on UNIT'), 'mutant (a removed line put back in the Game tab) is caught');
const mutant2 = app.replace("lignes.push('<b>Holders vault</b>", "lignes.push('<b>Mission rewards</b>: x'); lignes.push('<b>Holders vault</b>");
ok(mutant2 !== app && texteHtml(mutant2).includes('Mission rewards'), 'mutant (a removed Earn line put back in the script) is caught');

console.log('test-texte-retire-20261119: ' + n + ' checks OK');
