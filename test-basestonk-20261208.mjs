/* 2026-12-08 (Phil: "put a BaseStonk card back, B20 only"): basestonk.js keeps only BaseStonk's B20 launches, the relay serves only that
 *   summary, the card reads it. Rows below are copied from the real API answer read on 08/12 (one v7 row, B20 rows).
 *   PROVES: the pure summary, the server route and the card wiring (text). DOES NOT PROVE: the live page (checked after the deploy). */
import { readFileSync } from 'node:fs';
import { resumerLancementsBS, B20_ADR, BS_LISTE_B20 } from './basestonk.js';

let ok = 0, ko = 0;
const t = (nom, v, d) => { if (v) { ok++; console.log('  ok  ' + nom); } else { ko++; console.log('  KO  ' + nom + (d === undefined ? '' : ' -- ' + d)); } };

const v7 = { chain: 'base', generation: 'v7', address: '0xad253b6b1c2a8a653c8e8587ca5eab3275074222', symbol: 'INFERX', name: 'InferX', impersonating: false, holders: 26 };
const b20 = { chain: 'base', generation: 'b20', address: '0xb2000000000000000000004bae9c7c4eb4154024', symbol: 'QSTONK', name: 'Quantum Stonk', impersonating: false,
  pairToken: '0xb20000000000000000000078ee7ce2fe4908108c', createdBlock: 66871719, marketcapUsd: 3431.7172074517844, volume24hUsd: 73.51828951309484, holders: 9 };
const weth = { ...b20, address: '0xb200000000000000000000eeadd9218a837025ee', symbol: 'BACKER', name: 'AI Backer', pairToken: '0x4200000000000000000000000000000000000006', volume24hUsd: 0, holders: 2 };
const r = resumerLancementsBS({ total: 719, tokens: [v7, b20, weth] });

t('only B20 rows are kept (the v7 one is skipped)', r.lignes.length === 2 && r.lignes.every((l) => B20_ADR.test(l.token)) && r.ecartees === 1, JSON.stringify(r));
t('a row says what it read: symbol, name, holders, block', r.lignes[0].symbole === 'QSTONK' && r.lignes[0].nom === 'Quantum Stonk' && r.lignes[0].detenteurs === 9 && r.lignes[0].bloc === 66871719);
t('pairs: WETH named, a B20 pair said as "a B20"', r.lignes[1].paire === 'WETH' && r.lignes[0].paire === 'a B20');
t('a 0 volume stays 0 (read), an absent cap stays null (not read)', r.lignes[1].volume24hUsd === 0 && resumerLancementsBS({ tokens: [{ ...b20, marketcapUsd: null }] }).lignes[0].capUsd === null);
t('each row links to its contract on Basescan (no guessed BaseStonk URL)', r.lignes[0].lien === 'https://basescan.org/token/' + b20.address);
t('a row tagged generation b20 but not at a B20 address is skipped', resumerLancementsBS({ tokens: [{ ...b20, address: v7.address }] }).lignes.length === 0);
t('a row BaseStonk flags as impersonating is skipped', resumerLancementsBS({ tokens: [{ ...b20, impersonating: true }] }).lignes.length === 0);
t('another chain is skipped', resumerLancementsBS({ tokens: [{ ...b20, chain: 'solana' }] }).lignes.length === 0);
t('texts are cleaned (no markup reaches the page)', !/[<>"]/.test(resumerLancementsBS({ tokens: [{ ...b20, symbol: '<img src=x>', name: '"x"' }] }).lignes[0].symbole));
t('bounded to max (50, one API page)', resumerLancementsBS({ tokens: Array.from({ length: 60 }, () => b20) }).lignes.length === 50);
t('nothing / garbage: empty, no throw', resumerLancementsBS(null).lignes.length === 0 && resumerLancementsBS({ tokens: 'x' }).lignes.length === 0);
t('the list asks the API for B20 only', /generation=b20/.test(BS_LISTE_B20));

const W = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8'), A = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
t('server: /api/bs/list relays only the summary, cached', /chemin === '\/api\/bs\/list'/.test(W) && /resumerLancementsBS\(await r\.json\(\)\)/.test(W) && /bsCache/.test(W));
/* 08/12 (Phil: "no need to show it in Live, just add the B20 blocks on the map") */
t('Live tab: no BaseStonk card any more', !/id="sfBsCarte"/.test(A) && !/id="sfBs"/.test(A) && !/void lireBaseStonk\(\)/.test(A));
const P = (A.match(/async function poserBlocksBaseStonk\(\) \{[\s\S]*?\n\}/) || [''])[0];
t('map: BaseStonk B20 rows are placed from /api/bs/list, B20 addresses only, merged (never a replace)',
  /fetch\('\/api\/bs\/list'/.test(P) && /0xb20\{20\}\[0-9a-f\]\{18\}/.test(P) && /!habitantDe\(l\.token\)/.test(P) && /creerHabitant\(/.test(P) && !/poserBlocks\(/.test(P));
t('map: no BaseStonk label (the tile shows only the symbol)', /creerHabitant\(\{ jeton: l\.token, symbole: l\.symbole, vie: null \}\)/.test(P));
t('map: placed at load and again after a full replace of the map', /await poserBlocksBaseStonk\(\)/.test(A) && /void poserNosBlocks\(r\.fenetre\.a\);\s*void poserBlocksBaseStonk\(\)/.test(A));

console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
