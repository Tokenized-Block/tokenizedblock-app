// 2026-12-07: a read tool that an outside agent calls points it to the free roll. 07/12 after game897: outside calls to tblock_spores x2,
// plan_swap x1, practice_roll 0 (it is not read-only, careful probes skip it). Pins: game_state / spores / pairs answers carry `next`
// FIRST (seen even in a truncated preview), naming tblock_practice_roll; a refused or unmeasured answer gets none; other tools untouched.
// Bound: proves the answer text; not that an agent follows it (read mcp_appel_tblock_practice_roll live).
import { traiterMcp, SUITE_LECTURE } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };
const appel = (name, corps) => traiterMcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } },
  { version: 't', outils: { [name]: async () => corps } });

for (const n of ['tblock_game_state', 'tblock_spores', 'tblock_pairs']) {
  const r = await appel(n, { ok: true, etat: 'PRET', x: 1 });
  const txt = r.result.content[0].text;
  t(n + ': next first in the text', txt.startsWith('{"next":"') && txt.includes('tblock_practice_roll'));
  t(n + ': next in structuredContent, data kept', r.result.structuredContent.next === SUITE_LECTURE && r.result.structuredContent.x === 1);
}
const refus = await appel('tblock_spores', { ok: false, etat: 'NON_MESURE', pourquoi: 'x' });
t('no next on a failed read', refus.result.structuredContent.next === undefined);
const autre = await appel('tblock_plan_swap', { ok: true, etat: 'PRET' });
t('other tools untouched', autre.result.structuredContent.next === undefined);
t('the hint says free and nothing to sign', /free/.test(SUITE_LECTURE) && /nothing to sign/.test(SUITE_LECTURE));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
