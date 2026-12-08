// mcp-octet.js -- "Tokenize an Octet" for agents (08/12, Phil: the app opens to agents first). The same rules as the app card:
// allowed types only, the bytes must be what the type says (magic bytes), 100 KB at most, rights declared in words, a wallet that signs
// its own transactions (EOA or EIP-7702: the block's sheet ties the file to its birth tx.from). Nothing is signed here: the plan
// returns ONE unsigned inscribeFile call, simulated from the agent's wallet. v1 for agents: files that fit one transaction (2 chunks,
// 49,150 bytes); larger files need the chunk pointers from the agent's own receipts and stay app-only for now.
// Then tblock_plan_birth({ ..., inscription: hash }) adds the link to the birth, only once lienDeCompte reads it on chain.
import { INSCRIPTION_FI, SEL_FI, typeSur, TYPES_PERMIS } from './inscription-lecture.js';
import { CHUNK, PAR_TX, LIMITE_V1, gasEstime } from './inscription-preparation.js';
import { sequence } from './inscription-appels.js';
import { compteLisible } from './inscription-flux.js';

export const OCTET_MAX_AGENT = Math.min(LIMITE_V1, CHUNK * PAR_TX);   // 49,150 bytes: one inscribeFile transaction
const ADR = /^0x[0-9a-fA-F]{40}$/, HASH = /^0x[0-9a-fA-F]{64}$/;
const word = (h) => String(h).toLowerCase().replace(/^0x/, '').padStart(64, '0');
const non = (pourquoi) => ({ ok: false, etat: 'REFUSE', pourquoi });
const nonMesure = (pourquoi) => ({ ok: false, etat: 'NON_MESURE', pourquoi });

/** is `hash` inscribed by `compte` on the pinned FI? reads idOf then inscription(id): inscriber and fileHash must match.
 *  -> { ok, id, size } ; a node that does not answer throws (the caller says NON_MESURE, never "not inscribed") */
export async function lienDeCompte({ fi = INSCRIPTION_FI, compte, hash, appeler }) {
  const lu = await appeler({ to: fi, data: SEL_FI.idOf + word(compte) + word(hash) });
  if (typeof lu !== 'string' || !/^0x[0-9a-fA-F]*$/.test(lu) || lu.length < 3) throw new Error('idOf unread');
  const id = BigInt(lu);
  if (id === 0n) return { ok: false, id: 0n, size: null };
  const r = String(await appeler({ to: fi, data: SEL_FI.inscription + word('0x' + id.toString(16)) }) || '');
  if (r.length < 2 + 64 * 4) throw new Error('inscription unread');
  const w = (k) => r.slice(2 + 64 * k, 2 + 64 * (k + 1));
  const ok = ('0x' + w(0).slice(24)) === String(compte).toLowerCase() && ('0x' + w(3)) === String(hash).toLowerCase();
  return { ok, id, size: Number(BigInt('0x' + w(2))) };
}

/**
 * @param {{ file_base64:string, mime:string, rights:string, account:string }} a
 * @param {{ rpc:(m:string,p:any[])=>Promise<any>, fi?:string|null }} d
 */
export async function planOctet(a, { rpc, fi = INSCRIPTION_FI } = {}) {
  if (!fi) return non('Tokenize an Octet is not open yet: its contract is not pinned on this server');
  const compte = String((a && a.account) || '');
  if (!ADR.test(compte)) return non('account must be a whole address');
  const rights = String((a && a.rights) || '').trim();
  if (!rights) return non('rights is required: say in words that you made this file or have the right to inscribe it (it is written on chain with the file)');
  if (Buffer.byteLength(rights, 'utf8') > 600) return non('rights is over 600 bytes');
  const b64 = String((a && a.file_base64) || '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return non('file_base64 must be the file in standard base64');
  const octets = new Uint8Array(Buffer.from(b64, 'base64'));
  if (!octets.length) return non('the file is empty');
  if (octets.length > OCTET_MAX_AGENT) return non('the file is ' + octets.length + ' bytes; agents can inscribe up to ' + OCTET_MAX_AGENT + ' bytes (one transaction) for now. Shrink it (a 512 px WebP is usually 10 to 40 KB)');
  const type = typeSur(String((a && a.mime) || ''), octets);
  if (!type) return non('the bytes are not a ' + String((a && a.mime) || '?') + ' file, or that type is not allowed. Allowed: ' + TYPES_PERMIS.join(', '));
  let code;
  try { code = await rpc('eth_getCode', [compte.toLowerCase(), 'latest']); } catch (_) { code = null; }
  if (typeof code !== 'string') return nonMesure('the wallet could not be read now; try again in a moment, nothing to sign');
  const lis = compteLisible(code);
  if (!lis.ok) return non('a smart-contract wallet cannot tokenize an octet for now: the block\'s birth would be sent by a relay and the file could not be tied to it');
  const s = sequence({ octets, type, rights });
  if (s.calls.length !== 1 || s.calls[0].kind !== 'inscribeFile') return non('this file needs more than one transaction; agents can inscribe one-transaction files only for now');
  const appeler = (c) => rpc('eth_call', [c, 'latest']);
  let avant;
  try { avant = await lienDeCompte({ fi, compte, hash: s.hash, appeler }); } catch (_) { return nonMesure('the contract could not be read now; try again in a moment, nothing to sign'); }
  const suite = 'then call tblock_plan_birth with inscription: "' + s.hash + '" (same account) to create the block that carries this file';
  if (avant.ok) return { ok: true, etat: 'PRET', deja: true, hash: s.hash, size: octets.length, type, fi, calls: [], pourquoi: 'this wallet already inscribed this exact file: nothing to pay again', suite };
  const appel = { to: fi, data: s.calls[0].data, value: '0x0', nom: 'Inscribe the file (inscribeFile)' };
  let gas;
  try { gas = BigInt(await rpc('eth_estimateGas', [{ from: compte.toLowerCase(), to: fi, data: appel.data, value: '0x0' }])); }
  catch (e) { return non('the inscription would revert from this wallet: ' + String((e && e.message) || e).slice(0, 200)); }
  return { ok: true, etat: 'PRET', deja: false, hash: s.hash, size: octets.length, type, fi,
    calls: [{ ...appel, gas: '0x' + (gas * 12n / 10n).toString(16) }],
    cout: { gasEstimated: gas.toString(), gasModel: gasEstime(octets.length), note: 'You pay only Base gas to store the file; no fee to TokenizedBlock. Public and permanent: nobody can delete it from Base' },
    suite };
}
