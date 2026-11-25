/* test-claim-lot8-20261125.mjs -- lot 8 (Phil t995u, GB-16): the claim page's holders vault says each thing once. Static checks on claim.html
 *   plus a syntax check of its module script (node --check). */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const c = fs.readFileSync(new URL('./claim.html', import.meta.url), 'utf8');
let ok = 0, ko = 0; const t = (nom, v) => { if (v) { ok++; console.log('  ok  ' + nom); } else { ko++; console.log('> KO  ' + nom); } };
t('weeks: one table (Week, Game, Played · owed, Claim by, Status), the week sentence only as a tooltip', c.includes("for (const h of ['Week', 'Game', 'Played · owed', 'Claim by', 'Status'])") && c.includes('tr.title = st.texte;') && !c.slice(c.indexOf('let manqueV = 0n;'), c.indexOf('if (manqueV > 0n)')).includes('st.texte))'));
t('weeks: ONE Lock button for the largest shortfall, not one per row', c.includes('s.need - L.moi.locked > manqueV') && (c.match(/then claim here'/g) || []).length === 1);
t('guarantee: one line per week, ONE Lock action only for the current week, said to cover both games', c.includes("String(gs.e) === cette") && c.includes("more TBLOCK (covers both games this week)") && c.includes('One lock covers both games.') && (c.match(/more TBLOCK \(covers/g) || []).length === 1);
t('claim rule said once: the vault rules drop their "To claim a week" sentence, the guarantee subtitle no longer repeats $15', c.includes(".replace(/ To claim a week: [^.]*\\. /, ' ')") && !c.includes('the $15 need is fixed in TBLOCK'));
t('Details + How a week pays: one card titled How a week pays, the 3 steps, no second heading, no duplicated lines', c.includes('<p class="titre">How a week pays</p>') && !c.includes('<p class="titre">Details</p>') && !c.includes("'How a week pays: this wallet'") && c.includes("const DEJA = ['This week', 'Your play this week', 'Your lock factor now', 'Your lock'];"));
t('monthly rules hidden unless read AND a month is owed (no empty fold)', c.includes('<details class="pli" id="pliR" hidden>') && c.includes("$('pliR').hidden = !rR || $('cMois').hidden;"));
t('spaces between a label and its state (no "TAM art and Lifenot played", no "hearts ♥not covered")', c.includes("box.append(g, ' ', pastille(st.cle));") && c.includes("'Month ' + m.k), ' ', pastille") && c.includes("(avant ? ' · earlier rewards' : '')), ' ', pastille") && !c.includes("' · hearts ♥'), pastille"));
const js = c.slice(c.indexOf('<script type="module">') + 22, c.lastIndexOf('</script>'));
const f = path.join(os.tmpdir(), 'claim-lot8-check.mjs'); fs.writeFileSync(f, js);
let syn = true; try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { syn = false; console.log(String(e.stderr)); }
t('the module script still parses', syn);
const a = fs.readFileSync(new URL('./app.html', import.meta.url), 'utf8');
/* lot 13: the stamp moves with every deploy; read the current one instead of pinning game675 */
{ const m = a.match(/data-build="(\d{8}-game\d+)"/); t('build stamp present and shown (' + (m ? m[1] : 'none') + ')', !!m && a.includes('<code>' + m[1] + '</code>')); }
console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
