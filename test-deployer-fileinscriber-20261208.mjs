// The FileInscriber deploy page: the code it sends is the forge artifact's, its hash is the one it shows,
// and its CREATE-address fallback (Rabby receipts without contractAddress) matches cast compute-address.
// Bound: this proves the page's pure parts; the wallet path is proven only when Phil signs.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { FILEINSCRIBER_KIT as K } from './fileinscriber-kit.js';
import { keccak256Hex } from './keccak.js';

let ok = 0, ko = 0;
const t = (nom, v) => { if (v) ok++; else { ko++; console.log('RED', nom); } };

t('kit sha256 = sha256(data)', createHash('sha256').update(K.data).digest('hex') === K.sha256);
const art = JSON.parse(readFileSync('D:/tmp/forge-inscriber/out/FileInscriber.sol/FileInscriber.json', 'utf8'));
t('kit data = forge artifact bytecode', K.data.toLowerCase() === art.bytecode.object.toLowerCase());
t('chain 8453', K.chaine === 8453);
t('count() selector', K.methodIdentifiers['count()'] === '06661abd');
t('isAllowedMime selector', K.methodIdentifiers['isAllowedMime(string)'] === '8dcb2e69');

const html = readFileSync('deployer-fileinscriber.html', 'utf8');
const src = html.match(/const hx = [\s\S]*?\n(function adresseCreate[\s\S]*?\n})/);
t('fallback found in page', !!src);
const corps = html.match(/(const hx = .*\n)/)[1] + src[1] + '\nreturn adresseCreate;';
const adresseCreate = new Function('keccak256Hex', corps)(keccak256Hex);
const from = '0x0000000000000000000000000000000000c0ffee';
for (const n of [0, 1, 127, 128, 255, 256, 70000, 16777216]) {
  const attendu = execFileSync('cast', ['compute-address', from, '--nonce', String(n)], { encoding: 'utf8' }).match(/0x[0-9a-fA-F]{40}/)[0].toLowerCase();
  t('create address nonce ' + n, adresseCreate(from, '0x' + n.toString(16)) === attendu);
}
t('page refuses above 1.6M gas', /gas < 1600000n/.test(html));
t('page says do NOT send again', /do NOT send again/.test(html));
t('page sends value 0', /value: '0x0'/.test(html));
t('page checks chain before sending', /if \(id !== K\.chaine\)/.test(html));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
