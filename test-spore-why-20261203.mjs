/* test-spore-why-20261203.mjs -- game825: the gene behind a move; none is named where none decides. */
import { readFileSync } from 'node:fs';
import { whyOf } from './spore-why.js'; import { genome } from './spore.js';
let ok = 0, ko = 0; const t = (m, c, x = '') => { if (c) ok++; else { ko++; console.log('KO', m, x); } };
const g = genome('0x7463bf8ccb4e50e288dd5245f889fefbd9f5e67bc432a638780c1e310960685d');
t('buy: its cash reserve', whyOf({ kind: 'buy' }, g) === 'In its DNA: it keeps about 19 % in cash and buys with the rest.', whyOf({ kind: 'buy' }, g));
t('sell: both thresholds, and the other reason', whyOf({ kind: 'sell' }, g).includes('−' + g.sellLossPct + ' % or +' + g.takeProfitPct + ' %') && /needs cash/.test(whyOf({ kind: 'sell' }, g)));
t('bet, solo bet, decision about a bet: its weather', [{ kind: 'bet' }, { kind: 'soloBuy' }, { decision: 'wait', about: 'a bet up' }, { decision: 'go', about: 'a solo bet' }].every((x) => /follows the market/.test(whyOf(x, g))) && /goes against/.test(whyOf({ kind: 'bet' }, { ...g, weather: 0.4 })) && /follows/.test(whyOf({ kind: 'bet' }, { ...g, weather: 0.5 })));
t('gift, birth, read, sale of a read, money in: no gene named', ['gift', 'born', 'tool', 'sold', 'putIn', 'betBack', 'soloSell'].every((k) => whyOf({ kind: k }, g) === null) && whyOf({ decision: 'go', about: 'cash into a stock' }, g) === null);
t('no genome, half a genome: nothing', whyOf({ kind: 'buy' }, undefined) === null && whyOf({ kind: 'sell' }, {}) === null && whyOf({ kind: 'bet' }, {}) === null && whyOf(null, g) === null);
t('no gene still asleep is named', !/curios|patien|taste|wish/i.test(readFileSync('spore-why.js', 'utf8').split('*/')[1]));
t('served', /'spore-why[.]js'/.test(readFileSync('serveur-web.js', 'utf8')) && (readFileSync('family.js', 'utf8').match(/whyFor\(x\)/g) || []).length === 2);
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
