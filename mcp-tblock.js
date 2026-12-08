/* mcp-tblock.js — LE MCP DE TOKENIZEDBLOCK : le protocole (JSON-RPC 2.0, transport HTTP sans session), rien d autre.
 *
 * ⛔⛔ POURQUOI (Phil, 2026-10-04) : les agents creent des blocks ailleurs et on n y gagne rien. Un agent branche sur ce MCP
 *   obtient les appels NON SIGNES d une naissance par NOTRE chemin (createPaid + hook de naissance : 0,001 ETH de frais), ceux
 *   d un echange par nos rails, la liste des devises, et la sortie du minimum du createur. Son wallet signe ; ce serveur ne
 *   signe rien, ne tient rien, n envoie rien.
 * 2026-10-18 (Phil 09:00) : LE GAME aussi — l etat du jeu, le roll classique (0,50 USDC, 10 au plus par lot), le settle, une mission,
 *   le tableau des missions : 12 outils. Les planificateurs du jeu vivent dans jeu-agent.js (serveur) ; ici, toujours rien.
 * ⛔ CE QUE CE FICHIER EST : un traducteur. Il valide la forme de la requete, appelle l outil INJECTE (`deps`), et rend la
 *   reponse dans la forme MCP. Les planificateurs (naissance-api.js, rails-api.js, caution-createur.js) decident ; ici rien.
 * ⛔ SANS ETAT : pas de session, pas de flux SSE, pas de lot. Une requete POST = une reponse JSON. Une notification (pas d `id`)
 *   ne recoit rien (le serveur HTTP rend 202).
 * ⛔ UN REFUS N EST PAS UNE ERREUR D OUTIL : `etat: REFUSE` (fonds manquants, paire non offerte) est une REPONSE, rendue avec
 *   isError = false pour que l agent lise la raison. isError = true : arguments invalides, serveur occupe, chaine illisible. */
import { TBLOCK } from './tokenomics.js';
import { USDC_BASE } from './frais-creation.js';
export const MCP_VERSIONS = Object.freeze(['2025-06-18', '2025-03-26', '2024-11-05']);
/* 2026-12-08: a fresh-wallet probe found every "buy TBLOCK with tblock_plan_swap" refusal a dead end: the swap took only an address and
 *   the TBLOCK address was nowhere in the MCP. The swap now also takes the symbols TBLOCK and USDC (resolved here, from the one
 *   constant each, never retyped) and the instructions carry the address. */
export const JETONS_SWAP = Object.freeze({ TBLOCK, USDC: USDC_BASE });
export function resoudreJetonSwap(v) {
  const s = String(v || '');
  const k = s.toUpperCase();
  return Object.prototype.hasOwnProperty.call(JETONS_SWAP, k) ? JETONS_SWAP[k] : s;
}
export const MCP_SERVEUR = Object.freeze({ name: 'tokenizedblock', title: 'TokenizedBlock' });
/* 2026-12-07: MCP Server Card (SEP-2127) and the AI Catalog that points at it: an agent that knows only the domain finds /mcp.
 *   Same versions and same version string as server/discover (the spec: they SHOULD NOT contradict). */
export const MCP_URL = 'https://tokenizedblock.space/mcp';
export const LECTURES_SUITE = Object.freeze(['tblock_game_state', 'tblock_spores', 'tblock_pairs']);
export const SUITE_LECTURE = 'Try it now: tblock_practice_roll is free with nothing to sign. Call it with no arguments, then again with the returned rollId about 4 seconds later for your score out of 5.';
export function carteServeur(version) {
  return { $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: 'io.github.philpof102-svg/tokenizedblock', title: MCP_SERVEUR.title,
    description: 'Base game for agents: free practice roll, Spores, unsigned plans your own wallet signs.',
    version: String(version || '0'), websiteUrl: 'https://tokenizedblock.space/llms.txt',
    remotes: [{ type: 'streamable-http', url: MCP_URL, supportedProtocolVersions: [...MCP_VERSIONS] }] };
}
export function catalogueIa() {
  return { specVersion: '1.0', entries: [{ identifier: 'urn:air:tokenizedblock.space:mcp:tokenizedblock',
    type: 'application/mcp-server-card+json', url: MCP_URL + '/server-card' }] };
}
export const MCP_INSTRUCTIONS = 'TokenizedBlock on Base mainnet. Agents are welcome as users. '
  + 'TBLOCK, the token the app\'s games are paid in, is ' + TBLOCK + ': get it with tblock_plan_swap (from ETH to TBLOCK; the symbols TBLOCK and USDC are accepted). '
  + 'START HERE: tblock_practice_roll is free with nothing to sign — call it without arguments, then again with the returned rollId about 4 seconds later to get your score out of 5. '
  + 'The planning tools are read-only: they return UNSIGNED calls for the signer’s own wallet (a person’s or an agent’s) to sign, in order '
  + '(a wallet batch such as wallet_sendCalls makes a birth one signature). The panel tools open a visual control panel for the user and PROPOSE commands to it; '
  + 'the block’s brain accepts or refuses each task and only the user’s wallet signs. Nothing is signed, held or sent by this server. '
  + 'Birth fee: 0.001 ETH (0.0007 at creation + 0.0003 at registration), paid inside those calls. On top, the creator deposits a minimum '
  + '(about $1 of the paired currency) that stays theirs and earns 0.03% of each trade. Amounts are raw integer units. '
  + 'A plan is simulated when it is built, not executed: read `etat` (PRET, APPROBATIONS, REFUSE, NON_MESURE) and `pourquoi` before signing. '
  + 'The Game (tblock_game_state, tblock_plan_roll, tblock_plan_spin, tblock_plan_settle): the roll and the slots spin are $0.50 each in TBLOCK, up to 10 in one batch, '
  + 'paid on the app\'s games and simulated whole before PRET; a win is a share of a TBLOCK pot and the server keeper settles. tblock_practice_roll is free, nothing to sign. '
  + 'Spores (tblock_spores, tblock_plan_hatch): living blocks that invest on their own; a Spore\'s DNA (the hash of a Base block mined after the hatch) picks its stocks and genes. '
  + 'tblock_spores reads the colony or one Spore; tblock_plan_hatch plans the unsigned approve + hatch for the user\'s wallet. A Spore can lose money; its owner keeps the brake. '
  + 'The Game of Life (tblock_life_state, tblock_plan_life): every block is a colony and the largest wears the crown; enter a block for a season (about $2 of TBLOCK) or revive it (about $1).';

/* ── LE WIDGET (MCP Apps, 2026-10-04) : une carte affichee DANS le chat par les clients qui savent le faire. Lu dans le paquet
 *   officiel @modelcontextprotocol/ext-apps 2.0.3 (server/index.js) : l outil porte `_meta.ui.resourceUri` ET l ancienne cle
 *   `_meta["ui/resourceUri"]` ; la ressource est servie en `text/html;profile=mcp-app`. Un client sans cette surface ignore
 *   `_meta` et lit le texte de l outil comme avant — rien ne depend du widget. */
export const WIDGET_URI = 'ui://tokenizedblock/panel.html';
export const WIDGET_MIME = 'text/html;profile=mcp-app';
const META_WIDGET = Object.freeze({ ui: Object.freeze({ resourceUri: WIDGET_URI }), 'ui/resourceUri': WIDGET_URI });
const ADRESSE = { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$' };
const JETON = { type: 'string', pattern: '^(?:[eE][tT][hH]|0x[0-9a-fA-F]{40})$' };
const JETON_SWAP = { type: 'string', pattern: '^(?:[eE][tT][hH]|[tT][bB][lL][oO][cC][kK]|[uU][sS][dD][cC]|0x[0-9a-fA-F]{40})$' };
const OUTILS_DECLARES = [
  { name: 'tblock_pairs', title: 'Currencies a block can be born against',
    description: 'Lists the currencies a new block can be paired with at birth on TokenizedBlock (ETH, USDC, cbBTC, OUSD and Coinbase tokenized stocks), '
      + 'with the creator minimum floor of each, and in `echanges` the currency swaps tblock_plan_swap builds (both ways). Read-only, no input.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_plan_birth', title: 'Plan the birth of a block',
    description: 'Returns the unsigned calls that create a block (a B20 token with an engraved face and a brain) AND open its market, paired with ETH or with one of '
      + 'the currencies from tblock_pairs: createPaid, approvals, registration, market opening — to be signed in order by `account`. '
      + 'Fee: 0.001 ETH. The response lists every cost (`cout`), the block address, and the result of simulating the whole sequence from that wallet. '
      + 'For a non-ETH pair the wallet must already hold the creator minimum in that currency.',
    inputSchema: { type: 'object', required: ['name', 'symbol', 'account'], additionalProperties: false, properties: {
      name: { type: 'string', minLength: 1, maxLength: 32, description: 'Block name (at most 32 bytes).' },
      symbol: { type: 'string', minLength: 1, maxLength: 32, description: 'Ticker (at most 32 bytes); stored upper-case.' },
      account: { ...ADRESSE, description: 'The wallet that will sign; it receives the whole supply and becomes the creator.' },
      pair: { ...JETON, description: 'ETH (default) or the address of a currency from tblock_pairs.' },
      salt: { type: 'string', maxLength: 64, description: 'Optional free text that fixes the block address. Generated when absent; send it again to get the same plan.' },
      inscription: { type: 'string', pattern: '^0x[0-9a-fA-F]{64}$', description: 'Optional: the hash of a file this same account inscribed with tblock_plan_octet (mined). The block is born carrying the link to that file; its sheet in the app plays it. Checked on chain before the plan.' },
      enter_life: { type: 'boolean', description: 'true: also enter the new block in the Game of Life (approve + enter, about $2 of TBLOCK), simulated with the birth as ONE sequence. '
        + 'These calls must then be signed as ONE all-or-nothing wallet batch (wallet_sendCalls, atomicRequired): one by one, a failed birth would leave an entry paid for nothing.' } } },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_plan_octet', title: 'Tokenize an Octet: inscribe a file on Base',
    description: 'Returns ONE unsigned call that writes a small image or sound byte for byte on Base (FileInscriber), from `account`, simulated from that wallet. '
      + 'Then tblock_plan_birth with `inscription` = the returned hash creates a block that carries the file. Public and permanent: nobody can delete it. '
      + 'Rules: an allowed type whose bytes match it (image/webp, jpeg, png, avif; audio/webm, ogg, mpeg, mp4; video/mp4, webm), at most 49,150 bytes for agents (one transaction), '
      + 'rights declared in words (written on chain with the file), and a wallet that signs its own transactions (no smart-contract wallet). You pay only Base gas.',
    inputSchema: { type: 'object', required: ['file_base64', 'mime', 'rights', 'account'], additionalProperties: false, properties: {
      file_base64: { type: 'string', minLength: 4, maxLength: 65600, description: 'The file, standard base64 (at most 49,150 bytes once decoded).' },
      mime: { type: 'string', maxLength: 40, description: 'Its type, e.g. image/webp. Must match the bytes.' },
      rights: { type: 'string', minLength: 1, maxLength: 600, description: 'In words: you made this file or have the right to inscribe it.' },
      account: { ...ADRESSE, description: 'The wallet that will sign; the file is inscribed in its name.' } } },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_plan_swap', title: 'Plan a swap on TokenizedBlock rails',
    description: 'Returns the unsigned calls for a swap routed by TokenizedBlock: a block against its quote token, block to block, block to a tokenized stock, '
      + 'or ETH/USDC to a Coinbase tokenized stock and back, ETH to USDC and back, and OUSD to USDC and back (OUSD trades against USDC only: '
      + 'ETH <-> OUSD is refused, swap through USDC in two trades). `amount` is in raw units of the token paid. APPROBATIONS means: sign the approvals, then ask again.',
    inputSchema: { type: 'object', required: ['from', 'to', 'amount', 'account'], additionalProperties: false, properties: {
      from: { ...JETON_SWAP, description: 'Token paid: ETH, TBLOCK, USDC or an address.' },
      to: { ...JETON_SWAP, description: 'Token received: ETH, TBLOCK (' + TBLOCK + '), USDC or an address.' },
      amount: { type: 'string', pattern: '^[1-9][0-9]{0,40}$', description: 'Raw integer units of the token paid.' },
      account: { ...ADRESSE, description: 'The wallet that will sign.' } } },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_creator_minimum', title: 'Read or exit the creator minimum of a block',
    description: 'Reads the creator minimum deposited for a block’s market (who deposited, how much, whether the 0.03% creator share is flowing) and, when `account` '
      + 'is that creator, returns the unsigned call for the next exit step: a request (the share stops at once), then, 7 days later, the withdrawal.',
    inputSchema: { type: 'object', required: ['block'], additionalProperties: false, properties: {
      block: { ...ADRESSE, description: 'The block (token) address.' },
      pair: { ...JETON, description: 'The currency it was paired with at birth: ETH (default) or an address.' },
      account: { ...ADRESSE, description: 'Optional: the wallet that would sign the exit.' } } },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* ── LA TELECOMMANDE (panel-sessions.js) : l agent PROPOSE, le panneau montre, le cerveau du block juge, l humain signe ── */
  { name: 'tblock_panel_open', title: 'Open the block control panel',
    description: 'Opens a remote-control session and returns the link of the TokenizedBlock control panel: a visual dashboard (the block in the centre; Market, Trade, Brain and Chat tabs) '
      + 'for the user to open in their browser with their wallet. Give the link to the user. Then send commands with tblock_command and read what happened with tblock_panel_state. '
      + 'Commands are proposals: the block’s brain accepts or refuses each task, and only the user’s wallet signs.',
    inputSchema: { type: 'object', properties: { block: { ...ADRESSE, description: 'Optional: the block to show first.' } }, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }, _meta: META_WIDGET },
  { name: 'tblock_command', title: 'Send a command to the control panel',
    description: 'Proposes one command to an open control panel. type = select (show a block), show (switch tab: market, trade, brain, chat), '
      + 'trade (side buy|sell, block, amount in raw units, optional `with` token), swap (from, to, amount in raw units of `from` — e.g. USDC to a Coinbase tokenized stock), '
      + 'send (token, amount in raw units, recipient: a transfer the user must confirm twice), task (a brain task: trade_tblock, launch_wake, feed_trusted, record_memory, offer_food, '
      + 'export_snapshot, read_agent_catalog, decision_receipts), birth (name, symbol, optional pair) or say (a short text shown in the chat). '
      + 'Nothing is signed by this call: the panel shows the proposal with buttons, and the user decides. One command per second.',
    inputSchema: { type: 'object', required: ['session', 'type'], additionalProperties: false, properties: {
      session: { type: 'string', pattern: '^[0-9a-f]{32}$', description: 'The session returned by tblock_panel_open.' },
      type: { type: 'string', pattern: '^(select|show|trade|swap|send|task|birth|say)$', description: 'select | show | trade | swap | send | task | birth | say' },
      from: { ...JETON, description: 'For swap: the token paid (ETH or an address).' },
      to: { ...JETON, description: 'For swap: the token received (ETH or an address).' },
      token: { ...JETON, description: 'For send: the token sent (ETH or an address).' },
      recipient: { ...ADRESSE, description: 'For send: the whole address that receives. Never abbreviated.' },
      block: { ...ADRESSE, description: 'For select, trade, task: the block address.' },
      tab: { type: 'string', pattern: '^(market|trade|brain|chat)$', description: 'For show.' },
      side: { type: 'string', pattern: '^(buy|sell)$', description: 'For trade.' },
      amount: { type: 'string', pattern: '^[1-9][0-9]{0,40}$', description: 'For trade, swap, send: raw integer units (trade: of the token paid for a buy, of the block for a sell; swap: of `from`; send: of `token`).' },
      with: { ...JETON, description: 'For trade: the token paid (buy) or received (sell); default: the block’s own quote token.' },
      task: { type: 'string', maxLength: 40, description: 'For task: the brain task id.' },
      name: { type: 'string', maxLength: 32, description: 'For birth.' },
      symbol: { type: 'string', maxLength: 32, description: 'For birth.' },
      pair: { ...JETON, description: 'For birth: ETH (default) or a currency from tblock_pairs.' },
      text: { type: 'string', maxLength: 500, description: 'For say.' } } },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  { name: 'tblock_panel_state', title: 'Read the brain and what happened in the control panel',
    description: 'Reads the control panel, which is wired to the block’s brain: `cerveau` is the brain as the panel sees it (block, mood, beat, market read, and the tasks it accepts '
      + 'or refuses right now), and `evenements` are the events since `since` — the brain’s verdict on each command, plans built, and what the user signed (transaction hash) or declined.',
    inputSchema: { type: 'object', required: ['session'], additionalProperties: false, properties: {
      session: { type: 'string', pattern: '^[0-9a-f]{32}$', description: 'The session returned by tblock_panel_open.' },
      since: { type: 'string', pattern: '^[0-9]{1,9}$', description: 'Optional: only events after this event number.' } } },
    annotations: { readOnlyHint: true, openWorldHint: false }, _meta: META_WIDGET },
  /* ── LE GAME (2026-10-18, Phil 09:00 : « le MCP du brain et le brain lui-meme, qui par une commande peut avoir acces au game ») : l etat
   *   du jeu, et les appels NON SIGNES d un roll (<= 10 par lot, 0,50 USDC chacun), d un settle, d une mission. Meme doctrine : lecture
   *   seule, le wallet signe. Sans contrat servi (fiche non signee) le roll et le settle sont REFUSES avec l etat — jamais un plan invente. */
  /* 2026-12-07 (Phil: "duels, ticket pot no longer part of the app"): the week's ticket pot, the day's tickets and the entries are gone from
   *   this tool — it reads the rolls only. tblock_plan_task (missions) is removed: the board is deployed but the app no longer shows it. */
  { name: 'tblock_game_state', title: 'Read the Game: the paid roll, its prizes and pot',
    description: 'Reads the roll game: the roll contract when one is served (price, prize shares, minimum winning score, the TBLOCK pot read on the contract) or null '
      + '(practice: free rolls, nothing to sign), the live preview face (the face the latest Base block would draw), and the recent off-chain practice rolls. '
      + 'With `wallet`: that wallet\'s default guess, the 5-trait face tblock_plan_roll uses when no guess is given. Read-only.',
    inputSchema: { type: 'object', properties: { wallet: { ...ADRESSE, description: 'Optional: the wallet whose default guess to read.' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_practice_roll', title: 'Play a free practice roll (no wallet, no money)',
    description: 'The Game\'s practice roll, free and with nothing to sign: the best first move to see how TokenizedBlock works. '
      + 'Call it WITHOUT rollId: the server draws a new random face (5 traits: color, orbit, facet, material, ornament) and fixes the target, '
      + 'the Base block 2 after the head. Call it again WITH that rollId once that block is mined (about 4 seconds): the block hash reveals a face and the roll '
      + 'scores the traits in common out of 5. EN_ATTENTE = not mined yet, retry. The rollId is a signed token that lives 10 minutes; the server stores nothing (read-only), and the same rollId always gives the same score. No prize: the paid roll is tblock_plan_roll. '
      + 'Score odds, measured on this code over 20,000 simulated rolls (2026-12-06): 0/5 55%, 1/5 35.5%, 2/5 8.4%, 3/5 1.0%, 4/5 0.05%, 5/5 none seen — '
      + 'with the same rule, a score of 2 or more (the paid roll\'s minimum winning score when tblock_game_state reads minScore = 2) comes about 9.5% of the time.',
    inputSchema: { type: 'object', properties: { rollId: { type: 'string', pattern: '^[0-9a-f]{94}$', description: 'the rollId a first call returned (a signed token, 94 hex characters)' } },
      additionalProperties: false },
    /* 2026-12-07: read-only for real — the rollId is a signed token, the server keeps nothing and posts nothing (practice-agent.js) */
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-12-07: the roll and the spin are the app's V4 games, $0.50 paid in TBLOCK (mcp-jeux-v4.js); the USDC / router roll was retired */
  { name: 'tblock_plan_roll', title: 'Plan the roll: $0.50 in TBLOCK a roll, up to 10 in one batch',
    description: 'Returns the unsigned calls for `rolls` (1 to 10, default 1) rolls on one guess on the app\'s roll game, signed by `wallet`: the price read now on the game '
      + '($0.50 a roll in TBLOCK at the on-chain TBLOCK price), an exact TBLOCK approve of the price + 2 % when the allowance is short, then the roll(s) with that cap '
      + '(the game takes only what is due). Simulated whole from the wallet: PRET means it passes now. The blocks after the roll decide; it is scored against the guess '
      + '(traits in common out of 5, 2 or more wins a share of the TBLOCK pot); the server keeper settles it. `guess` defaults to the wallet\'s face of the day '
      + '(SHA-256(wallet|day), shown by tblock_game_state with `wallet`). No TBLOCK: buy it with tblock_plan_swap first. You can lose what you pay.',
    inputSchema: { type: 'object', required: ['wallet'], additionalProperties: false, properties: {
      wallet: { ...ADRESSE, description: 'The wallet that will sign and play.' },
      guess: { type: 'string', pattern: '^[0-9]{1,2}(,[0-9]{1,2}){4}$', description: 'Optional: 5 traits "colorBand,orbit,facet,material,ornament" (0..5, 0..9, 0..18, 0..8, 0..7). Default: the wallet\'s face of the day.' },
      rolls: { type: 'string', pattern: '^(10|[1-9])$', description: 'Optional: how many rolls in the batch, 1 to 10 (default 1).' } } },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_plan_spin', title: 'Plan a slots spin: $0.50 in TBLOCK a spin, up to 10 in one batch',
    description: 'Returns the unsigned calls for `spins` (1 to 10, default 1) spins of the app\'s slot machine, signed by `wallet`: the price read now on the game '
      + '($0.50 a spin in TBLOCK at the on-chain TBLOCK price), an exact TBLOCK approve of the price + 2 % when the allowance is short, then spin(n, cap). '
      + 'Simulated whole from the wallet: PRET means it passes now. Three faces come from three Base blocks after the spin; matching traits score points and a win '
      + 'is a share of the TBLOCK slots pot; the server keeper settles it. 10 % of the price goes to TokenizedBlock, the rest half to the pot, half to the holders vault. '
      + 'No TBLOCK: buy it with tblock_plan_swap first. You can lose what you pay.',
    inputSchema: { type: 'object', required: ['wallet'], additionalProperties: false, properties: {
      wallet: { ...ADRESSE, description: 'The wallet that will sign and play.' },
      spins: { type: 'string', pattern: '^(10|[1-9])$', description: 'Optional: how many spins, 1 to 10 (default 1).' } } },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_plan_settle', title: 'Plan the settle of rolls (reveal and pay)',
    description: 'Reads settleableUntil(id) for each roll and the head block, says the state of each (TROP_TOT: wait `blocsAvant` blocks; REGLABLE; PERDU: the 256-block window passed; '
      + 'PAS_EN_ATTENTE: already settled or expired), and returns one unsigned settleMany call for the settleable ones. Anyone may send it: the prize always goes to the player. '
      + 'REFUSED when no contract is served, and for the current roll and slots games: the server keeper settles those.',
    inputSchema: { type: 'object', required: ['rollIds'], additionalProperties: false, properties: {
      rollIds: { type: 'string', pattern: '^[0-9]{1,20}(,[0-9]{1,20}){0,49}$', description: 'The roll numbers (from the Rolled events), comma-separated, 1 to 50.' } } },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-11-19 (Phil): tblock_missions (read the mission board) is removed — missions are gone from the app */
  /* ── SPORES (2026-12-01, mcp-spores.js): the living blocks. Same doctrine: read, or plan unsigned calls for the user's wallet ── */
  { name: 'tblock_spores', title: 'Read the Spores: the colony, or one Spore',
    description: 'Reads the Spore colony as the server serves it (GET /api/spores: the Spore keepers\' own reads of the chain). Without `spore`: every living Spore '
      + '(address, stage egg/baby/young/adult, temperament, value in USDC, child or not, owners) and the colony\'s latest on-chain moves (tx hashes). With `spore`: that Spore in full '
      + '(value, principal, cash, each stock vault with its USDC and stock value, its 16 genes, its bet and solo caps, its purse) and its own latest moves. Raw USDC units (6 decimals). Read-only.',
    inputSchema: { type: 'object', properties: { spore: { ...ADRESSE, description: 'Optional: one Spore\'s address.' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_plan_hatch', title: 'Plan the hatch of a Spore',
    description: 'Returns the unsigned calls that hatch a Spore with `amount` raw USDC, signed by `wallet`: an approve of EXACTLY that amount when the allowance is short, then hatch(amount) on the '
      + 'Spore factory this server serves. The factory\'s minimum and maximum, the wallet\'s USDC and its allowance are read on chain first: out of bounds or not enough USDC = REFUSE. '
      + 'With no approve needed, the hatch is simulated from the wallet (PRET or REFUSE with the reason); with an approve first, etat = APPROBATIONS (sign in order). '
      + '`split` says what buys TBLOCK for the holders\' vault and what becomes the Spore. A Spore trades by itself and can lose money; its owner keeps a one-tap brake.',
    inputSchema: { type: 'object', required: ['wallet', 'amount'], additionalProperties: false, properties: {
      wallet: { ...ADRESSE, description: 'The wallet that signs and owns the Spore.' },
      amount: { type: 'string', pattern: '^[1-9][0-9]{0,15}$', description: 'USDC to put in, raw units (6 decimals): 15000000 = 15 USDC.' } } },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-12-07 (Phil: every action of the app as MCP): the Game of Life (mcp-life.js) */
  { name: 'tblock_life_state', title: 'Read the Game of Life: the live season, its blocks and the crown',
    description: 'The live Game of Life season: every tokenized stock and block is a colony living by Conway\'s Game of Life, and the largest colony wears the crown. '
      + 'Returns the season (start/end Base blocks, blocks left, final phase or not), the playing blocks (address, symbol), who wears the crown, the blocks waiting for the next season, the last winner. Read-only.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_plan_life', title: 'Plan entering or reviving a block in the Game of Life',
    description: 'Plans the UNSIGNED calls for your own wallet to enter a block in the live Game of Life season (about $2 of TBLOCK, one season) or to revive/replay it (about $1): '
      + 'approve(TBLOCK, exactly the price read on chain) + enter(block, price), paid to the TBLOCK holders\' vault. mode auto picks revive for a block already playing, entry otherwise. '
      + 'Refuses during the final 10% of a season, when the wallet holds too little TBLOCK (buy it with tblock_plan_swap), and when `block` is not a B20 block or has no code on chain yet '
      + '(a block whose birth is not signed: the contract would take the TBLOCK and the season would count an empty colony). The two calls are simulated together from your wallet: PRET means they pass now; '
      + 'if the price moves before you sign, the contract refuses and nothing is taken.',
    inputSchema: { type: 'object', properties: { block: { ...ADRESSE, description: 'the block (token address) to enter or revive' },
      wallet: { ...ADRESSE, description: 'the wallet that will sign and pay' }, mode: { type: 'string', enum: ['auto', 'entry', 'revive'], description: 'default auto' } },
      required: ['block', 'wallet'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-12-08: skins (mcp-skin.js) — what the block panel's Skin tab sells today, in TBLOCK */
  { name: 'tblock_plan_skin', title: 'Plan minting a skin for a block (paid in TBLOCK)',
    description: 'Plans the UNSIGNED calls for your own wallet to mint a skin for a block: the same calls as the block panel\'s Skin tab. A skin is about $1 in TBLOCK at the price '
      + 'stored on chain (read now: priceUsd, quoteTblockRaw), split between TokenizedBlock and the holders vault (split). An exact TBLOCK approve of at most quote + 2 % when the allowance '
      + 'is short, then mint(block, your 7 hues, maxTblock). The skin is minted to your wallet and bound to that block. Simulated from your wallet: PRET means the calls pass now. '
      + 'Refuses an address that is not a born block, and a wallet with too little TBLOCK (buy it with tblock_plan_swap).',
    inputSchema: { type: 'object', properties: { block: { ...ADRESSE, description: 'the block (token address) the skin is for' },
      wallet: { ...ADRESSE, description: 'the wallet that will sign, pay and own the skin' },
      hues: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'integer', minimum: 0, maximum: 359 },
        description: '7 whole hues (0-359), in order: ring turn, ring 1, ring 2, ring 3, edges, core, background' } },
      required: ['block', 'wallet', 'hues'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-12-08: hearts (mcp-heart.js) — the block panel's ♥ */
  { name: 'tblock_plan_heart', title: 'Plan giving hearts to a block (TBLOCK, needs TBLOCK locked)',
    description: 'Plans the UNSIGNED calls for your own wallet to give hearts to a block: the same rule and calls as the block panel\'s ♥. Each heart is about $0.50 of TBLOCK '
      + 'at the contract price, burned from your wallet, and the wallet must keep about $15 of TBLOCK LOCKED (both read on chain now; lock with tblock_plan_lock). '
      + 'An exact approve of count x price, then like(block, count). It counts as play for the holders vault this week. Simulated from your wallet: PRET means the calls pass now. '
      + 'Refuses an address that is not a born block, a wallet with too little locked, or too little TBLOCK (buy it with tblock_plan_swap).',
    inputSchema: { type: 'object', properties: { block: { ...ADRESSE, description: 'the block (token address) to heart' },
      wallet: { ...ADRESSE, description: 'the wallet that will sign and pay' },
      count: { type: 'string', pattern: '^[1-9][0-9]{0,3}$', description: 'how many hearts, 1 to 1000 (default 1)' } },
      required: ['block', 'wallet'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-12-07: TAM art (mcp-tam.js) */
  { name: 'tblock_plan_tam', title: 'Plan minting a TAM art work (5 USDC)',
    description: 'TAM art: a block\'s brain draws a generative work (an attractor) for YOUR wallet, the server replays and certifies it (distinct from every minted work), '
      + 'and this plans the UNSIGNED mint for your own wallet: approve exactly 5 USDC to the TBLOCK payment router, then router.pay — the router keeps the game\'s dev cut, '
      + 'buys TBLOCK with the rest (at least a fresh quote less 1%) for the TBLOCK holders\' vault, and TAM art mints the work to you as an NFT. '
      + 'Optional block: whose brain draws (default the server\'s). The quote lives 10 minutes; not simulated: if TBLOCK moves more than 1% the router refuses and nothing is taken.',
    inputSchema: { type: 'object', properties: { wallet: { ...ADRESSE, description: 'the wallet that will sign, pay 5 USDC and receive the work' },
      block: { ...ADRESSE, description: 'optional: the block whose brain draws the work' } },
      required: ['wallet'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-12-07: the Spore card's owner buttons (mcp-spore-manage.js) */
  { name: 'tblock_plan_spore', title: 'Plan managing your Spore (start, pause, top up, revive, brake)',
    description: 'Plans the UNSIGNED calls for a Spore\'s OWNER wallet, the same bytes the Spore page signs: '
      + 'start = bets, solo bets and its x402 tools on, with the page\'s caps (0.10 a bet / 0.50 a day; solo 1.30 / 3.90); pause = its bets stop, its pot stays; '
      + 'topup = exact USDC approve + topUp of its bet pot (default 5 USDC); revive = a braked Spore gets USDC, wakes and feeds each stock vault (default 5 USDC); '
      + 'brake = withdrawAll: its USDC and its stocks come back to the owner wallet. Refuses a wallet that is not an owner (a child Spore is owned by its parent Spores). '
      + 'Without an approve, each call is simulated from the wallet first. Find your Spores with tblock_spores.',
    inputSchema: { type: 'object', properties: { spore: { ...ADRESSE, description: 'the Spore (body address)' },
      wallet: { ...ADRESSE, description: 'an owner wallet of that Spore, which will sign' },
      action: { type: 'string', enum: ['start', 'pause', 'topup', 'revive', 'brake'] },
      amount: { type: 'string', pattern: '^[1-9][0-9]{0,15}$', description: 'topup / revive only: USDC raw units (6 decimals), 5000000 = 5 USDC' } },
      required: ['spore', 'wallet', 'action'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-12-07: the Bank tab (mcp-banque.js): Morpho Blue markets whose collateral is a tokenized stock */
  { name: 'tblock_bank_markets', title: 'Read the Bank: Morpho markets on tokenized stocks',
    description: 'The Morpho Blue markets on Base whose collateral is a tokenized stock of our registry: market id, collateral and loan assets, LLTV, what can be borrowed now '
      + '(raw), APYs, utilization, our service fees. With wallet: its Morpho positions too. Read-only; plan with tblock_plan_bank.',
    inputSchema: { type: 'object', properties: { wallet: { ...ADRESSE, description: 'optional: also read this wallet\'s Morpho positions' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_plan_bank', title: 'Plan a Bank action: borrow against a stock, lend, repay, withdraw',
    description: 'Plans the UNSIGNED calls for your own wallet on a Morpho Blue market of tblock_bank_markets: borrow (deposit a stock as collateral and borrow), '
      + 'basket (up to 5 stocks, each its own position), lend (supply the loan asset), repay, withdraw_collateral, withdraw_lend. The market is re-read on chain and the WHOLE '
      + 'sequence (approves included) is simulated from your wallet: only PRET plans carry calls. Amounts are raw integer units. A borrow can be liquidated if the stock falls.',
    inputSchema: { type: 'object', properties: {
      action: { type: 'string', enum: ['borrow', 'basket', 'lend', 'repay', 'withdraw_collateral', 'withdraw_lend'] },
      wallet: { ...ADRESSE, description: 'the wallet that will sign' },
      market: { type: 'string', pattern: '^0x[0-9a-fA-F]{64}$', description: 'Morpho market id (all actions but basket)' },
      collateral: { type: 'string', pattern: '^(0|[1-9][0-9]{0,40})$', description: 'borrow: raw units of the stock to deposit (0 or absent: none)' },
      borrow: { type: 'string', pattern: '^[1-9][0-9]{0,40}$', description: 'borrow: raw units of the loan asset' },
      amount: { type: 'string', pattern: '^[1-9][0-9]{0,40}$', description: 'lend, repay, withdraw_collateral, withdraw_lend: raw units' },
      all: { type: 'boolean', description: 'repay or withdraw_lend: everything' },
      lines: { type: 'array', maxItems: 5, description: 'basket: 1 to 5 lines', items: { type: 'object', properties: {
        market: { type: 'string', pattern: '^0x[0-9a-fA-F]{64}$' }, collateral: { type: 'string', pattern: '^(0|[1-9][0-9]{0,40})$' }, borrow: { type: 'string', pattern: '^[1-9][0-9]{0,40}$' } },
        required: ['market', 'borrow'] } } },
      required: ['action', 'wallet'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-12-07: the prediction game (mcp-prediction.js) */
  { name: 'tblock_prediction_markets', title: 'Read the prediction game: open markets on tokenized stock prices',
    description: 'The open prediction markets on Base: "will this tokenized stock end above the line?" (hourly, daily, weekly), YES / NO pots, per-side cap, when betting closes, '
      + 'which markets are due for settle. Agents bet from an agent key its owner admitted; anyone may settle. Read-only; plan with tblock_plan_prediction.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_plan_prediction', title: 'Plan a prediction action: bet, claim, settle, agent setup',
    description: 'Plans the UNSIGNED calls for your own wallet on the prediction game, read on chain first and simulated from your wallet (approve + bet as one sequence): '
      + 'bet (wallet = an admitted agent key; market, side yes|no, amount in raw USDC, 0.10 minimum; an exact USDC approve if needed), claim (your payout on a settled market), '
      + 'settle / expire / lock_strike (anyone, only when the market is due), offer_agent (wallet = owner: agent key, its agent vault, perBet, perDay caps) and '
      + 'accept_agent (wallet = the key: owner). You can lose your stake.',
    inputSchema: { type: 'object', properties: {
      action: { type: 'string', enum: ['bet', 'claim', 'settle', 'expire', 'lock_strike', 'offer_agent', 'accept_agent'] },
      wallet: { ...ADRESSE, description: 'the wallet that will sign (bet / accept_agent: the agent key; offer_agent: the owner)' },
      market: { type: 'string', pattern: '^[0-9]{1,9}$', description: 'market id (bet, claim, settle, expire, lock_strike)' },
      side: { type: 'string', enum: ['yes', 'no'], description: 'bet only' },
      amount: { type: 'string', pattern: '^[1-9][0-9]{0,15}$', description: 'bet only: raw USDC (6 decimals), 100000 = 0.10' },
      agent: { ...ADRESSE, description: 'offer_agent: the agent key to admit' },
      vault: { ...ADRESSE, description: 'offer_agent: your agent vault' },
      perBet: { type: 'string', pattern: '^[1-9][0-9]{0,15}$', description: 'offer_agent: raw USDC cap per bet' },
      perDay: { type: 'string', pattern: '^[1-9][0-9]{0,15}$', description: 'offer_agent: raw USDC cap per day' },
      owner: { ...ADRESSE, description: 'accept_agent: the owner that offered this key' } },
      required: ['action', 'wallet'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-12-07: the 24/7 BetVault (mcp-betvault.js) */
  { name: 'tblock_plan_betvault', title: 'Plan your 24/7 prediction agent (BetVault): create, deposit, caps, withdraw',
    description: 'A BetVault is your agent key in the prediction game: the server keeper bets from it on its own, only within the caps you set (at most 100 USDC a UTC day), '
      + 'and you withdraw at any time. Plans the UNSIGNED calls for the OWNER wallet: create (in order, only what is missing: your agent vault, admitting the BetVault in the game, '
      + 'the BetVault itself; perBet, perDay in raw USDC, style none|follow|fade|balance), deposit (exact approve + deposit), withdraw_all, pause, resume, limits (new caps), '
      + 'claim (a payout of a market into the BetVault). The whole sequence is simulated in order from your wallet: PRET means it passes now. You can lose what it bets.',
    inputSchema: { type: 'object', properties: {
      action: { type: 'string', enum: ['create', 'deposit', 'withdraw_all', 'pause', 'resume', 'limits', 'claim'] },
      wallet: { ...ADRESSE, description: 'the owner wallet that will sign' },
      perBet: { type: 'string', pattern: '^[1-9][0-9]{0,15}$', description: 'create / limits: raw USDC per bet (>= 100000 = 0.10)' },
      perDay: { type: 'string', pattern: '^[1-9][0-9]{0,15}$', description: 'create / limits: raw USDC per UTC day (<= 100000000 = 100)' },
      style: { type: 'string', enum: ['none', 'follow', 'fade', 'balance'], description: 'create / limits: how the keeper picks a side (default none)' },
      amount: { type: 'string', pattern: '^[1-9][0-9]{0,15}$', description: 'deposit: raw USDC' },
      market: { type: 'string', pattern: '^[0-9]{1,9}$', description: 'claim: market id' } },
      required: ['action', 'wallet'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-12-07: the Game of Life bets (mcp-life-markets.js) */
  { name: 'tblock_plan_life_bet', title: 'Plan a Game of Life bet (crown round or season finale) or its claim',
    description: 'Bets in TBLOCK on the Game of Life, for your own wallet (UNSIGNED calls): crown = which block wears the crown at the end of the current 10-minute round '
      + '(bets open during its first half); finale = which colony is the largest at the season\'s last block (bets close about an hour before the end). '
      + 'bet = approve exactly units x the market\'s minimum ($0.50 of TBLOCK each) + bet on a block playing now (tblock_life_state). '
      + 'claim = your winnings or refund of a decided round (crown: round number; finale: the season\'s first block). Every plan is simulated from your wallet, approve + bet as one sequence: PRET means it passes now. You can lose your stake.',
    inputSchema: { type: 'object', properties: {
      market: { type: 'string', enum: ['crown', 'finale'] },
      action: { type: 'string', enum: ['bet', 'claim'] },
      wallet: { ...ADRESSE, description: 'the wallet that will sign' },
      block: { ...ADRESSE, description: 'bet: the block (token address) you bet on' },
      units: { type: 'string', pattern: '^[1-9][0-9]{0,2}$', description: 'bet: how many minimum bets ($0.50 each), default 1' },
      round: { type: 'string', pattern: '^[0-9]{1,12}$', description: 'claim: crown round number, or the finale season\'s first block' } },
      required: ['market', 'action', 'wallet'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  /* 2026-12-07: the Wallet card's TBLOCK lock (mcp-lock.js) */
  { name: 'tblock_plan_lock', title: 'Plan locking your TBLOCK (or leaving the lock)',
    description: 'Reads your TBLOCK lock, then plans UNSIGNED calls for your own wallet. lock = approve exactly `amount` (raw TBLOCK units) to the lock, lock it for `days` '
      + '(7 to 1459, default 7; the lock keeps the LATER of its current date and the new one, said with the date), and enroll in the weekly lock rewards. '
      + 'A week of those rewards pays only enrolled holders who played that week; no rate is promised. To leave: request_withdraw (perks stop at once), '
      + 'then withdraw 7 days later; cancel_withdraw keeps the lock. Only the exit that applies now is planned. Simulated whole from your wallet: PRET means it passes now.',
    inputSchema: { type: 'object', properties: {
      action: { type: 'string', enum: ['lock', 'request_withdraw', 'cancel_withdraw', 'withdraw'] },
      wallet: { ...ADRESSE, description: 'the wallet that holds the TBLOCK and signs' },
      amount: { type: 'string', pattern: '^[1-9][0-9]{0,40}$', description: 'lock: raw TBLOCK units (18 decimals)' },
      days: { type: 'string', pattern: '^[0-9]{1,4}$', description: 'lock: 7 to 1459 days (default 7)' } },
      required: ['action', 'wallet'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'tblock_plan_claim', title: 'Plan claiming what TBLOCK owes your wallet',
    description: 'Reads what the claim page reads for your wallet (the holders vaults, the monthly and weekly lock rewards, the price guarantee) and plans '
      + 'UNSIGNED calls for your own wallet: every claim that passes now, and the weekly "count my week" (a week of the weekly lock rewards pays only '
      + 'holders marked as having played it). Each call is simulated alone from your wallet and is independent; `simulatedPays` is what it would pay now '
      + '(raw, 18 decimals for TBLOCK, 6 for wtCOIN). `states` says what waits and why (a week not closed, a lock too small, a window over). '
      + 'Claims have deadlines: a holders vault week is claimable for 14 days after its close. Nothing here is a promised rate.',
    inputSchema: { type: 'object', properties: { wallet: { ...ADRESSE, description: 'the wallet that claims (a claim pays msg.sender only)' } },
      required: ['wallet'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true } },
];
/* 2026-12-07: the agent path FIRST in tools/list (07/12: ~290 outside inits, 171 lists, 0 practice rolls; the free roll was 9th of 14).
 *   Free roll, then the no-argument reads, then everything else in its declared order. */
export const ORDRE_AGENT = Object.freeze(['tblock_practice_roll', 'tblock_game_state', 'tblock_spores', 'tblock_pairs']);
export const OUTILS = Object.freeze([...ORDRE_AGENT.map((n) => OUTILS_DECLARES.find((o) => o.name === n)),
  ...OUTILS_DECLARES.filter((o) => !ORDRE_AGENT.includes(o.name))]);

const erreur = (id, code, message) => ({ jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } });
const resultat = (id, result) => ({ jsonrpc: '2.0', id, result });

/** Valide `args` contre le schema de l outil — le sous-ensemble qu on utilise (type objet, required, string + pattern + longueurs). */
export function validerArguments(outil, args) {
  const s = outil.inputSchema, a = args === undefined || args === null ? {} : args;
  if (typeof a !== 'object' || Array.isArray(a)) return 'arguments must be an object';
  for (const k of Object.keys(a)) if (!Object.prototype.hasOwnProperty.call(s.properties, k)) return 'unknown argument: ' + String(k).slice(0, 40);
  for (const k of s.required || []) if (a[k] === undefined || a[k] === null || a[k] === '') return 'missing argument: ' + k;
  for (const [k, v] of Object.entries(a)) {
    const p = s.properties[k];
    /* 2026-12-07 (tblock_plan_bank): a boolean, or an array of objects (each line is checked by its planner) */
    if (p.type === 'boolean') { if (typeof v !== 'boolean') return k + ' must be true or false'; continue; }
    if (p.type === 'array') {
      /* 2026-12-08 (tblock_plan_skin, measured live: its 7 hues were refused as "not objects"): an array of integers, each in its bounds */
      if (p.items && p.items.type === 'integer') {
        const it = p.items;
        if (!Array.isArray(v) || v.some((x) => !Number.isInteger(x) || (it.minimum !== undefined && x < it.minimum) || (it.maximum !== undefined && x > it.maximum))) {
          return k + ' must be an array of whole numbers' + (it.minimum !== undefined && it.maximum !== undefined ? ' from ' + it.minimum + ' to ' + it.maximum : '');
        }
      } else if (!Array.isArray(v) || v.some((x) => !x || typeof x !== 'object' || Array.isArray(x))) return k + ' must be an array of objects';
      if (p.minItems !== undefined && v.length < p.minItems) return k + ' has fewer than ' + p.minItems + ' items';
      if (p.maxItems !== undefined && v.length > p.maxItems) return k + ' has more than ' + p.maxItems + ' items';
      continue;
    }
    if (typeof v !== 'string') return k + ' must be a string';
    if (Array.isArray(p.enum) && !p.enum.includes(v)) return k + ' must be one of: ' + p.enum.join(', ');
    if (p.minLength !== undefined && v.length < p.minLength) return k + ' is too short';
    if (p.maxLength !== undefined && v.length > p.maxLength) return k + ' is too long';
    if (p.pattern && !new RegExp(p.pattern).test(v)) return k + ' has the wrong form' + (k === 'amount' ? ' (a positive integer, raw units)'
      : p.pattern === ADRESSE.pattern ? ' (a whole address)' : p.pattern === JETON.pattern ? ' (a whole address or ETH)' : ' (' + String(p.description || 'see the tool schema').slice(0, 80) + ')');
  }
  return null;
}

const contenu = (corps, isError) => ({ content: [{ type: 'text', text: JSON.stringify(corps) }], structuredContent: corps, isError: !!isError });

/**
 * Une requete JSON-RPC -> sa reponse, ou null pour une notification.
 * @param {any} msg  le corps JSON deja parse
 * @param {{ version:string, outils:Record<string,(args:object, ctx:object)=>Promise<object>>, ctx?:object }} deps
 *   outils[nom] rend le corps de la reponse ; il peut LEVER { occupe:true } quand le budget est depasse.
 */
/* 2026-12-06 (growth, Phil "check ca"): what agents DO with the MCP, counted in the persistent funnel (/api/entonnoir).
 *   /sante.naissance.mcp only counted messages since the last deploy, with no method, no tool and no client.
 *   Counts only: no address, no IP, no argument. clientInfo.name is free text, so it is mapped to a FIXED list
 *   (a step name can never be chosen by the caller). Bound: anyone can inflate these by hand; orders of magnitude only. */
const CLIENTS_MCP = Object.freeze([['claude', /claude|anthropic/i], ['cursor', /cursor/i], ['openai', /openai|chatgpt|codex/i],
  ['vscode', /vs ?code|copilot/i], ['inspector', /inspector/i]]);
export const ETAPES_MCP = Object.freeze(['mcp_init', 'mcp_list', 'mcp_ressource', 'mcp_ping', 'mcp_discover', 'mcp_autre', 'mcp_appel_inconnu',
  ...OUTILS.map((o) => 'mcp_appel_' + o.name), ...CLIENTS_MCP.map(([n]) => 'mcp_client_' + n), 'mcp_client_autre']);
export function etapesMcp(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.method !== 'string') return [];
  const m = msg.method;
  if (m.startsWith('notifications/') || msg.id === undefined) return [];
  if (m === 'initialize') {
    const nom = msg.params && msg.params.clientInfo && typeof msg.params.clientInfo.name === 'string' ? msg.params.clientInfo.name : '';
    const c = CLIENTS_MCP.find(([, re]) => re.test(nom));
    return ['mcp_init', 'mcp_client_' + (c ? c[0] : 'autre')];
  }
  if (m === 'tools/list') return ['mcp_list'];
  if (m === 'server/discover') return ['mcp_discover'];
  if (m === 'ping') return ['mcp_ping'];
  if (m.startsWith('resources/')) return ['mcp_ressource'];
  if (m === 'tools/call') {
    const nom = msg.params && msg.params.name;
    return [OUTILS.some((o) => o.name === nom) ? 'mcp_appel_' + nom : 'mcp_appel_inconnu'];
  }
  return ['mcp_autre'];
}

export async function traiterMcp(msg, deps) {
  if (Array.isArray(msg)) return erreur(null, -32600, 'batches are not supported: send one request per POST');
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return erreur(msg && msg.id, -32600, 'not a JSON-RPC 2.0 request');
  const { id, method, params } = msg;
  const notification = id === undefined;
  if (method.startsWith('notifications/')) return null;
  if (notification) return null; /* une requete sans id n attend rien */
  if (!(typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id)))) return erreur(null, -32600, 'id must be a string or a number');
  if (method === 'ping') return resultat(id, {});
  /* 2026-12-07: a 2026-07-28 client names its version in the body _meta (no initialize). One we do not serve MUST get -32022 with our list,
   *   so it retries with one of ours. The header alone never refuses (older clients that work today stay untouched). */
  const vDemandee = params && params._meta && params._meta['io.modelcontextprotocol/protocolVersion'];
  if (typeof vDemandee === 'string' && method !== 'initialize' && method !== 'server/discover' && !MCP_VERSIONS.includes(vDemandee)) {
    return { jsonrpc: '2.0', id, error: { code: -32022, message: 'Unsupported protocol version', data: { supported: [...MCP_VERSIONS], requested: vDemandee.slice(0, 40) } } };
  }
  if (method === 'initialize') {
    const demandee = params && typeof params.protocolVersion === 'string' ? params.protocolVersion : null;
    return resultat(id, { protocolVersion: MCP_VERSIONS.includes(demandee) ? demandee : MCP_VERSIONS[0],
      capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
      serverInfo: { ...MCP_SERVEUR, version: String((deps && deps.version) || '0') }, instructions: MCP_INSTRUCTIONS });
  }
  /* 2026-12-07: server/discover (spec 2026-07-28, servers MUST). Lists only the versions we really serve: a 2026-07-28 client then
   *   falls back to initialize instead of reading -32601 as a dead server. */
  if (method === 'server/discover') {
    return resultat(id, { resultType: 'complete', supportedVersions: [...MCP_VERSIONS],
      capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
      _meta: { 'io.modelcontextprotocol/serverInfo': { ...MCP_SERVEUR, version: String((deps && deps.version) || '0') } },
      instructions: MCP_INSTRUCTIONS });
  }
  if (method === 'tools/list') return resultat(id, { tools: OUTILS });
  /* les ressources : UNE seule, le widget du panneau (deps.widget() rend son HTML, ou null si le serveur ne l a pas) */
  if (method === 'resources/list') {
    const html = deps && typeof deps.widget === 'function' ? deps.widget() : null;
    return resultat(id, { resources: html ? [{ uri: WIDGET_URI, name: 'tblock-panel', title: 'TokenizedBlock control panel', mimeType: WIDGET_MIME,
      description: 'A card shown in the chat: the link of the control panel, whether it is open, and what the user signed or declined.' }] : [] });
  }
  if (method === 'resources/templates/list') return resultat(id, { resourceTemplates: [] });
  if (method === 'resources/read') {
    const uri = params && params.uri;
    const html = deps && typeof deps.widget === 'function' ? deps.widget() : null;
    if (uri !== WIDGET_URI || !html) return erreur(id, -32002, 'resource not found: ' + String(uri).slice(0, 80));
    return resultat(id, { contents: [{ uri: WIDGET_URI, mimeType: WIDGET_MIME, text: html, _meta: { ui: { prefersBorder: true } } }] });
  }
  if (method === 'tools/call') {
    const nom = params && params.name;
    const outil = OUTILS.find((o) => o.name === nom);
    if (!outil) return erreur(id, -32602, 'unknown tool: ' + String(nom).slice(0, 60));
    const faute = validerArguments(outil, params.arguments);
    if (faute) return resultat(id, contenu({ ok: false, etat: 'REFUSE', pourquoi: faute }, true));
    const f = deps && deps.outils && deps.outils[nom];
    if (typeof f !== 'function') return resultat(id, contenu({ ok: false, etat: 'NON_MESURE', pourquoi: 'this tool is not available on this server' }, true));
    try {
      const brut = await f(params.arguments || {}, (deps && deps.ctx) || {});
      /* 2026-12-07: the no-argument reads point the agent to the free roll, FIRST in the text (seen in a truncated preview) */
      const corps = brut && brut.ok === true && LECTURES_SUITE.includes(nom) ? { next: SUITE_LECTURE, ...brut } : brut;
      return resultat(id, contenu(corps, corps && corps.etat === 'NON_MESURE'));
    } catch (e) {
      if (e && e.occupe) return resultat(id, contenu({ ok: false, etat: 'NON_MESURE', pourquoi: 'busy: each plan reads the chain on a node shared with the whole site — retry in a minute' }, true));
      return resultat(id, contenu({ ok: false, etat: 'NON_MESURE', pourquoi: String((e && e.message) || e).slice(0, 160) }, true));
    }
  }
  return erreur(id, -32601, 'method not found: ' + method.slice(0, 60));
}
