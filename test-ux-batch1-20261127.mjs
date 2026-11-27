/* test-ux-batch1-20261127.mjs -- UX batch 1 (Phil 2026-11-26 "je valide de fou"): Predictions rename, no Auto-bet, the Flow Rail, the motion layer,
 *   first-visit-only tours and the phone bar (5 tabs + More).
 * CHECKS: (1) flow-rail.js is pure and says the right words: setupDone from chain facts, railView chips/caption (a refresh mid-flow says
 *   "waiting", never an empty form), buttonView per phase, isRejection (4001 = silent), failText, txUrl; (2) ux-motion.js: no colour literal,
 *   no #v-map rule (the Map stays visually unchanged), a prefers-reduced-motion block, BUSY_RE, topThirdY; (3) the server serves both new
 *   modules; (4) prediction.html: Predictions title, no Auto-bet control, autoTick can only switch Off, the rail and the 24/7 agent copy;
 *   (5) betvault-page.js wires the rail and keeps a rejection silent; (6) app.html: tenter auto-start gone, the tour gate refuses the Map,
 *   More sheet and the 5-tab phone bar, data-build stamped.
 * DOES NOT PROVE: the look in a browser, a real wallet, the calldata (the mocked-wallet old-vs-new run does, see the commit message). */
import { readFileSync } from 'node:fs';
import * as R from './flow-rail.js';
import * as M from './ux-motion.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');

/* (1) the rail */
t('SETUP_STEPS order: vault, admit, create, deposit', R.SETUP_STEPS.map((s) => s.id).join() === 'vault,admit,create,deposit');
t('first three share the create button, deposit has its own', R.SETUP_STEPS.filter((s) => s.group === 'create').length === 3 && R.SETUP_STEPS[3].group === 'deposit');
t('setupDone: nothing on chain -> nothing done', Object.values(R.setupDone({})).every((v) => v === false));
t('setupDone: a vault implies vault+admit+create', (() => { const d = R.setupDone({ hasVault: true }); return d.vault && d.admit && d.create && !d.deposit; })());
t('setupDone: balance > 0 ticks deposit only with a vault', R.setupDone({ hasVault: true, bal: 5n }).deposit === true && R.setupDone({ bal: 5n }).deposit === false);
t('setupDone: agent vault + offer, no BetVault -> step 3 is next', (() => { const d = R.setupDone({ hasAgentVault: true, offered: true }); return d.vault && d.admit && !d.create; })());
{
  const v = R.railView({ done: R.setupDone({}) });
  t('railView: fresh -> "Step 1 of 4 · Agent vault", chip 1 current', v.caption === 'Step 1 of 4 \u00b7 Agent vault' && v.chips[0].state === 'cur' && v.chips[1].state === 'todo' && v.group === 'create');
  const w = R.railView({ done: R.setupDone({ hasAgentVault: true, offered: true }) });
  t('railView: refresh mid-flow (no session) says waiting', /^Step 3 of 4 is waiting: Create the agent\.$/.test(w.caption), w.caption);
  const w2 = R.railView({ done: R.setupDone({ hasAgentVault: true, offered: true }), session: true });
  t('railView: same state in the session that ran the steps does not say waiting', w2.caption === 'Step 3 of 4 \u00b7 Create the agent', w2.caption);
  const f = R.railView({ done: R.setupDone({ hasAgentVault: true }), phase: 'fail', fail: 'Failed on chain: x' });
  t('railView: a failure puts the reason in the caption and the chip in fail', f.caption === 'Failed on chain: x' && f.chips[1].state === 'fail');
  const d = R.railView({ done: R.setupDone({ hasVault: true, bal: 1n }) });
  t('railView: all done', d.caption === 'All steps done.' && d.current === -1 && d.group === null && d.chips.every((c) => c.state === 'done'));
}
t('buttonView: idle keeps the page verb', R.buttonView({ idle: 'Create my agent' }).text === 'Create my agent' && !R.buttonView({ idle: 'x' }).disabled);
t('buttonView: sign says "2 of 3" for a group', R.buttonView({ phase: 'sign', group: { i: 2, n: 3 } }).text === 'Confirm in your wallet (2 of 3)');
t('buttonView: sign with one step has no counter', R.buttonView({ phase: 'sign', group: { i: 1, n: 1 } }).text === 'Confirm in your wallet');
t('buttonView: check/wait are disabled', R.buttonView({ phase: 'check' }).disabled && R.buttonView({ phase: 'wait' }).text === 'Confirming on Base\u2026');
t('buttonView: fail offers Try again, enabled', (() => { const b = R.buttonView({ phase: 'fail' }); return b.text === 'Try again' && !b.disabled; })());
t('buttonView: blocked wins over the phase', (() => { const b = R.buttonView({ phase: 'sign', blocked: 'Add USDC first' }); return b.state === 'blocked' && b.disabled && b.text === 'Add USDC first'; })());
t('isRejection: 4001, ACTION_REJECTED, wallet texts', R.isRejection({ code: 4001 }) && R.isRejection({ code: 'ACTION_REJECTED' }) && R.isRejection(new Error('User rejected the request.')) && R.isRejection({ message: 'MetaMask Tx Signature: User denied transaction signature.' }));
t('isRejection: a revert, null, a timeout are not rejections', !R.isRejection(null) && !R.isRejection(new Error('execution reverted: cap')) && !R.isRejection({ code: -32603 }) && !R.isRejection(new Error('timeout')));
t('failText: a revert in the pre-send check says nothing was signed and keeps the reason', /^Nothing was signed: the check says it would fail\. cap/.test(R.failText(new Error('execution reverted: cap'))));
t('failText: a failed receipt names the gas-only consequence', /^The transaction failed on chain: nothing moved but the gas\./.test(R.failText(new Error('the transaction failed on chain'))));
t('failText: empty -> "Not done."; long text is cut', R.failText(null) === 'Not done.' && R.failText('x'.repeat(500)).length <= 160);
const H = '0x' + 'AB'.repeat(32);
t('txUrl: basescan link, lower-cased; junk -> null', R.txUrl(H) === 'https://basescan.org/tx/' + H.toLowerCase() && R.txUrl('0x12') === null && R.txUrl(undefined) === null);

/* (2) the motion layer */
const css = M.UX_CSS.replace(/\/\*[\s\S]*?\*\//g, '');
const cssNoMapGuard = css.replace(/:not\(#v-map\)/g, '');
t('UX_CSS: no hex/rgb/hsl colour literal (theme colours only)', !/#[0-9a-fA-F]{3,8}\b(?![\w-])/.test(css.replace(/#v-[\w-]+|#[a-z][\w-]*/g, (s) => (/^#[0-9a-fA-F]{3,8}$/.test(s) ? s : ''))) && !/\brgba?\(|\bhsla?\(/.test(css));
t('UX_CSS: glow is derived from the theme (color-mix of var)', /color-mix\(in srgb,\s*var\(--/.test(css));
t('UX_CSS: nothing targets the Map', !/#v-map|surMap/.test(cssNoMapGuard) && /:not\(#v-map\)/.test(css));
t('UX_CSS: has a prefers-reduced-motion block that stops animation', /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*animation:\s*none/.test(css));
t('UX_CSS: reduced motion never touches the Map either', (() => { const i = css.indexOf('prefers-reduced-motion'); return i > 0 && !/#v-map/.test(cssNoMapGuard.slice(cssNoMapGuard.indexOf('prefers-reduced-motion'))); })());
t('BUSY_RE: "Reading X…" is busy, a finished line is not', M.BUSY_RE.test('Reading your agent\u2026') && M.BUSY_RE.test('Reading...') && !M.BUSY_RE.test('Reading done: 5 USDC') && !M.BUSY_RE.test('Your agent'));
t('topThirdY: puts the step in the top third, never negative', M.topThirdY(900, 100, 900) === 700 && M.topThirdY(10, 0, 900) === 0);
t('prefersReducedMotion: no matchMedia -> false; reduce -> true', M.prefersReducedMotion({}) === false && M.prefersReducedMotion({ matchMedia: () => ({ matches: true }) }) === true);
{
  const els = []; const doc = { getElementById: (i) => els.find((e) => e.id === i) || null, createElement: () => ({ set textContent(v) { this.t = v; }, get textContent() { return this.t; }, set id(v) { this._id = v; }, get id() { return this._id; } }), head: { appendChild: (e) => els.push(e) }, documentElement: { appendChild: (e) => els.push(e) } };
  let threw = false; try { M.installMotion(doc); M.installMotion(doc); } catch (e) { threw = true; }
  t('installMotion: runs on a minimal document and adds the style once', !threw && els.length === 1, 'els=' + els.length);
}

/* (3) the server serves the modules */
const srv = lire('serveur-web.js');
t('serveur-web.js serves ux-motion.js and flow-rail.js', /'ux-motion\.js'/.test(srv) && /'flow-rail\.js'/.test(srv));

/* (4) prediction.html */
const pred = lire('prediction.html');
t('prediction.html: title and h1 say Predictions', /<title>[^<]*Predictions/.test(pred) && /<h1[^>]*>[^<]*Predictions/.test(pred));
t('prediction.html: no Auto-bet card, handler or button', !/id="autoCard"|id="autoGo"|id="autoStyle"|id="autoState"|>\s*Auto-bet\s*</i.test(pred) && !/getElementById\('auto(Go|Style|Card)'\)/.test(pred));
t('prediction.html: "Your 24/7 agent" card with Not audited yet', /Your 24\/7 agent/.test(pred) && /Not audited yet/.test(pred));
t('prediction.html: the rail list and the create button', /id="bvRail"/.test(pred) && /class="uxRail"/.test(pred) && /Create my agent/.test(pred));
t('prediction.html: the old-key panel is a collapsed rescue <details>, hidden until a key exists', /<details[^>]*id="owner"[^>]*hidden/.test(pred));
t('prediction.html: autoTick can only switch a stored On to Off', (() => { const m = /async function autoTick\s*\(\)\s*\{[\s\S]*?\n  \}/.exec(pred); return !!m && /on: false/.test(m[0]) && !/placeBet|sendTx|eth_sendTransaction/.test(m[0]); })());
t('prediction.html: loads the motion layer', /ux-motion\.js/.test(pred));

/* (5) the page wiring */
const bvp = lire('betvault-page.js');
t('betvault-page.js: uses the rail, the motion layer and agent-vault builders', /flow-rail\.js/.test(bvp) && /ux-motion\.js/.test(bvp) && /agent-vault\.js/.test(bvp));
t('betvault-page.js: a rejection is silent (isRejection before any message)', /isRejection\(/.test(bvp));
t('betvault-page.js: the transaction link is shown after a send', /txUrl\(/.test(bvp));
t('betvault-page.js: no localStorage progress (the chain is the memory)', !/localStorage\.setItem\([^)]*(rail|step|progress)/i.test(bvp));
const bv = lire('betvault.js');
t('betvault.js: copy says 24/7, not Auto-bet', !/Auto-bet/i.test(bv) && /24\/7/.test(bv));

/* (6) app.html */
const app = lire('app.html');
t('app.html: the 15-step tour no longer auto-starts (tenter block gone)', !/addEventListener\('tenter'/.test(app) && /the 15-step tour no longer opens by itself/.test(app));
t('app.html: the per-tab tour is refused over the Map', /classList\.contains\('surMap'\)/.test(app) && /tourDejaVu\(/.test(app));
t('app.html: a real click on the nav closes an open tour', /isTrusted/.test(app) && /tbTour/.test(app));
t('app.html: More button and sheet exist', /id="navMore"/.test(app) && /sheet\.id = 'navSheet'/.test(app));
t('app.html: phone bar hides all but 5 tabs under 600px and shows More', /@media \(max-width:\s*600px\)[\s\S]*?\.navMore/.test(app));
t('app.html: the nav handler is keyed on data-volet', /\.navB\[data-volet\]/.test(app));
t('app.html: the motion layer is installed', /installMotion\(/.test(app) && /watchBusy\(/.test(app));
t('app.html: data-build stamped for this batch', /data-build="20261127-game700"/.test(app));

console.log('\n' + ok + ' ok, ' + ko + ' ko');
process.exit(ko ? 1 : 0);