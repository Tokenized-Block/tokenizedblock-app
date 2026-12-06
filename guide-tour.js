/* guide-tour.js — 2026-11-21 (Phil: "newcomers get too much at once, they are lost and don't know what to do; keep the map first and
 *   the words as they are, just make it intuitive"). Rewritten the same day (Phil: "a bubble that talks about TAM art while the camera
 *   shows the Game tab helps nobody — each card must GO where the thing is and SHOW it: open the tab, open the panel, light the real
 *   button; cover the lock, the control panel, the fly page and Life Block; forget nothing").
 * A card = { cible, titre, texte, preparer? }:
 *   cible     a CSS selector, or a list of them: the first one VISIBLE is lit (a fallback when a part is not shown yet)
 *   preparer  a key the page turns into a gesture BEFORE the card (open a tab, open a block's panel, pick a sub-tab); the card waits
 *             for the screen to settle, then measures — the light always lands on what the text talks about
 * Tours: TOUR_APP (the first visit: the whole journey), TOURS_SECTIONS (each tab's own, on its first visit), TOUR_PANNEAU (the control
 *   panel, on its first opening), TOUR_FLY (fly-brain.html), TOUR_LIFE (life-block/), TOUR_AGENT (agent.html, 2026-11-22). Each has its own "seen" key; the ? sheet / a
 *   Guide tour button replays them. Counted through the caller's compter (counts only, no address).
 * The pure parts (cards, prochaineEtape, positionCarte, premierVisible) are tested by test-guide-tour-20261121.mjs. Nothing here signs. */
import { PHRASE_JEUX as PHRASE_JEUX_V3 } from './v3-live.js';
/* 2026-11-22: skins paid in TBLOCK (skins-tblock.js). While SKINS_TBLOCK_ADDRESS is null every sentence below is today's, unchanged;
 *   once it is set, the skin cards say skins are paid in TBLOCK and "a skin" leaves what counts as play (that contract is no game of
 *   the holders vault). */
import { skinsTblockActif, phrasePaiementSkin, phraseJeuxAvecSkins } from './skins-tblock.js';
const SKINS_TB = skinsTblockActif();
const PHRASE_JEUX = phraseJeuxAvecSkins(PHRASE_JEUX_V3, SKINS_TB);
const avecPaiement = (t) => (SKINS_TB ? t + ' ' + phrasePaiementSkin(true) : t);

export const CLE_TOUR_VU = 'tb.tour.vu';
const carte = (cible, titre, texte, preparer = null) => Object.freeze({ cible, titre, texte, ...(preparer ? { preparer } : {}) });

/** the first visit: the whole journey IN THE ORDER OF UNDERSTANDING (Phil 2026-11-21: "explain in the order you understand it") —
 *  see the world, meet a block, create yours, lock TBLOCK, dress it, play, then the weekly contest; each card where its thing is */
/* 2026-11-21 (Phil, 3rd pass: "you go back and forth into the control panel — explain everything in it at once"; "dress your block
 *   belongs HERE", the panel's Skin tab): the panel's cards come in one run (cards 2-6), then the rest of the journey */
export const TOUR_APP = Object.freeze([
  carte('#map', '1 · The map', 'Every living block on Base, moving in real time. Tap any block to meet it.', 'map'),
  carte(['#bcPop', '#map'], '2 · Meet a block', 'Tapping a block opens its control panel: its face, its price and market, its brain, and the commands you can give it.', 'panneau'),
  carte(['.bcOnglets', '#bcPop'], '3 · Its five parts', 'Chat to talk to it and give it commands · Market for its live market · Trade, a mini market with its chart and one Buy / Sell button · Skin for its looks · Bank for your positions.', 'bcChat'),
  carte(['#bcLikeBtn', '#bcPop'], '4 · Hearts ♥', 'Give a heart to the blocks you like: it asks for a small TBLOCK lock, counts as play, and the most loved holders’ block of the week wins.', 'bcChat'),
  carte(['.bcSkin', '.bcOnglets [data-bc="brain"]', '#bcPop'], '5 · Dress your block', avecPaiement('In Skin, the + opens the skins: the look your block wears on the map. Mint one, wear it, resell it.'), 'bcSkin'),
  carte(['#bcPartager', '#bcPop'], '6 · Share', 'Share a block’s own link: it opens with its face.', 'bcChat'),
  /* 2026-11-22 (owner: "add the autonomous agent to the guide tour, and point at it in the control panel"): still inside the panel's
   *   one run — its Autonomy button, lit where it is */
  carte(['#bcAutonomie', '#bcPop'], '7 · Spore', 'Spore opens the Spore Block page: a living block that invests in tokenized stocks on its own. You keep the brake; it can lose money.', 'bcChat'),
  carte('#mapCta', '8 · Create your Block', 'Your own living block on Base, with its market. Its face and brain are engraved at birth.', 'map'),
  carte(['#wVaultSeg [data-v="lock"]', '#wSeg', '#v-wallet'], '9 · Lock TBLOCK', 'The lock: a wallet that locks TBLOCK has its play counted for the holders vault, which shares rewards every week.', 'walletLock'),
  carte('.jeuBandeau', '10 · Play', 'Rolls, slots, skins and Game of Life Block. ' + PHRASE_JEUX, 'missions'),
  /* measured locally: a[href="/life-block/"] matched an earlier hidden link first — the tile has its own id */
  carte(['#jbLifeTuile', '.jeuBandeau'], '11 · Game of Life Block', 'Blocks become colonies on a living grid; the longest-reigning king wins. Anyone can replay it from Base.', 'missions'),
  carte('#v-tam', '12 · TAM', 'Mathematical art drawn from blocks. Minting a TAM art counts as play too.', 'tam'),
  /* Wallet > Autonomous, opened (its card is hidden until its section is chosen); the contest card after it brings Holders back */
  carte(['#wAutoCarte', '#wSeg [data-w="auto"]', '#v-wallet'], '13 · Spore Blocks', 'A Spore Block invests on its own: its DNA picks its stocks, it reads before it acts, and it can have children. Hatch one from here and watch its family live. It can lose money. Older agents are folded below.', 'walletAuto'),
  carte(['#wVaultSeg [data-v="rang"]', '#wSeg', '#v-wallet'], '14 · This week’s contest', 'The most loved holders’ blocks of the week, and a free weekly draw for holders with the lock.', 'walletRang'),
  carte('#pCompte', '15 · Start here', 'Connect your wallet. Then the Next button at the bottom always shows your next step: create, lock, dress, play.', 'map'),
]);
/** kept for the callers of the first version */
export const ETAPES_TOUR = TOUR_APP;

/** each tab's own cards, keyed by the tab's data-volet; the preparer opens a sub-part when a card needs it */
export const TOURS_SECTIONS = Object.freeze({
  trade: Object.freeze([
    carte('#trFiltre', 'Market', 'Find a block or a tokenized stock by name, symbol or address.'),
    carte('#trListe', 'Live markets', 'Blocks and tokenized stocks with their markets on Base. Buy opens a quote; your wallet signs, nothing else.'),
  ]),
  creer: Object.freeze([
    carte('.creaHeros', 'Your block', 'A live preview: its face and brain change as you set them. Surprise me picks for you.'),
    carte('#cNom', 'Name it', 'Its name and symbol, written on chain at birth.'),
    carte(['#cRole', '#cStyle', '#cNom'], 'Its face and role', 'Pick a face style and a role: the role says what its brain watches and suggests.'),
    carte('#cPaire', 'Its market', 'What your block trades against: ETH, USDC or a tokenized stock.'),
    carte(['#cFrais', '#cRecap', '#cCreer'], 'What it costs', 'The birth fee and the deposit that stays yours, before anything is signed.'),
    carte('#cCreer', 'Birth', 'Review everything, then your wallet signs the birth. Nothing is sent before.'),
  ]),
  missions: Object.freeze([
    carte('.jeuBandeau', 'The games', 'Pick a game: each tile opens its own table.'),
    /* chronological: dress your block first, then play */
    carte(['[data-jeu="skinCarte"]', '.jeuBandeau'], 'Skins', avecPaiement('First, dress your block: looks it wears on the map, for sale.')),
    carte(['[data-focus="jourRoll"]', '.jeuBandeau'], 'Roll', 'Each roll draws a face from a coming Base block; matching traits win.'),
    carte(['#jbSlotsTuile', '.jeuBandeau'], 'Slots', 'Three Base blocks draw three faces.'),
    carte(['#jbLifeTuile', '.jeuBandeau'], 'Game of Life Block', 'The living grid of blocks: open it to watch, bet on the king, or add your block.'),
    carte(['#tirCarte', '.jeuBandeau'], 'This week', PHRASE_JEUX),
  ]),
  brain: Object.freeze([
    carte('#v-brain', 'Brain', 'Each block has a brain of real neurons reacting to its market. Pick a block and watch it think.'),
    carte(['#bcPop', '#v-brain'], 'Its control panel', 'Its commands, its heart, its share link and its agent link live in its control panel.', 'panneau'),
  ]),
  wallet: Object.freeze([
    carte(['#wSeg', '#v-wallet'], 'Wallet', 'Your balances and blocks. Holders, Cash in and Bank are the parts of your wallet; Autonomous lists your trading agents, one per block, each with its own wallet.'),
    /* 2026-11-22: the Autonomous section and the public dashboard, opened and lit; the Lock card after them brings Holders back */
    carte(['#wAutoCarte', '#wSeg [data-w="auto"]', '#wSeg'], 'Spore Block', 'Living blocks that invest on their own: hatch one, then watch its family. The older agents of this browser are folded below; their Stop and Withdraw are on each agent’s own page, where its key stays.', 'walletAuto'),
    carte(['.waPied', '#wAutoCarte', '#wSeg'], 'Spore Block dashboard', 'The public page of every listed agent, block by block: trades verified on chain, decisions reported by each agent. The wallet that funded an agent is not listed. From here you can also start an agent on another block.', 'walletAuto'),
    carte(['#wVaultSeg [data-v="lock"]', '#wSeg'], 'Lock', 'Lock TBLOCK so your play counts for the holders vault.', 'walletLock'),
    carte(['#wVaultSeg [data-v="coeurs"]', '#wSeg'], 'Hearts ♥', 'The hearts you gave and received.', 'walletCoeurs'),
    carte(['#wVaultSeg [data-v="rang"]', '#wSeg'], 'Ranking', 'The most loved holders’ blocks, this week’s contest and its free draw.', 'walletRang'),
    carte(['#wVaultSeg [data-v="how"]', '#wSeg'], 'Rules', 'How the holders vault shares its rewards, read on chain.', 'walletHow'),
  ]),
  social: Object.freeze([
    carte('#v-social', 'Feed', 'Births, trades and messages on Base, as they happen.'),
    carte(['#sfParoles', '#v-social'], 'Blocks talking', 'What the blocks’ brains say about their markets.'),
  ]),
  mien: Object.freeze([
    carte('#carteTrouverB20', 'Blocks', 'Find any block by its name or address and open its profile.'),
    carte(['#carteRang', '#carteTrouverB20'], 'Ranking', 'The blocks ranked by what is read on chain.'),
  ]),
  tokenx: Object.freeze([
    carte('#v-tokenx', 'Tokenized', 'Turn a post into a block: paste it, read it, then create.'),
    carte(['#tkBankCarte', '#v-tokenx'], 'The Bank', 'Open the Bank from here.'),
  ]),
  tam: Object.freeze([
    carte('#v-tam', 'TAM', 'Mathematical art drawn from blocks. Minting a TAM art counts as play for the holders vault this week.'),
  ]),
});
export const cleTourSection = (volet) => CLE_TOUR_VU + '.' + volet;

/** the control panel, on its first opening */
export const TOUR_PANNEAU = Object.freeze([
  carte(['#bcAvatar', '#bcPop'], 'This block', 'Its face and name. Every number here is read on chain.'),
  carte(['#bcLikeBtn', '#bcPop'], 'Heart ♥', 'Support this block. A heart asks for a small TBLOCK lock and counts as play this week.'),
  carte(['#bcSignaux', '#bcPop'], 'Its brain', 'Its neurons react to its market: what it feels and suggests shows here.'),
  carte(['#bcPaletteBtn', '#bcPop'], 'Commands', 'Every command you can give it: buy, sell, roll, safety, explain… Ctrl+K opens them anywhere.'),
  carte(['#bcPartager', '#bcPop'], 'Share', 'Its own link, with its face in the preview.'),
  carte(['#bcLier', '#bcPop'], 'Agent link', 'Connect your own AI agent to this panel: it proposes, the block’s brain accepts or refuses, your wallet signs.'),
  carte(['#bcAutonomie', '#bcPop'], 'Spore', 'Opens the Spore Block page: a living block that invests in tokenized stocks on its own, its DNA picks its stocks and its character. You keep the brake. Money can be lost.'),
  /* 2026-11-21 (Phil: "the panel's tour does not mention its categories"): each category is OPENED, then lit */
  carte(['.bcOnglets [data-bc="chat"]', '#bcPop'], 'Chat', 'Talk to it and give it commands in plain words; it answers, and anything that moves money shows a card your wallet signs.', 'bcChat'),
  carte(['.bcOnglets [data-bc="market"]', '#bcPop'], 'Market', 'Its live market: price, liquidity, volume and its last transactions, read on chain.', 'bcMarket'),
  carte(['#bcDex', '.bcOnglets [data-bc="trade"]', '#bcPop'], 'Trade', 'A mini market: price, 24 h, liquidity and its real chart. Pick Buy or Sell and the amount (or a % of what you hold), then one button: the plan is read, your wallet signs, and you stay here to see each step.', 'bcTrade'),
  carte(['.bcSkin', '.bcOnglets [data-bc="brain"]', '#bcPop'], 'Skin', avecPaiement('Its looks: the + opens the skins — dress your block, wear one, resell it.'), 'bcSkin'),
  carte(['.bcOnglets [data-bc="bank"]', '#bcPop'], 'Bank', 'The Bank from this block: your positions and what you can do with them.', 'bcBank'),
  carte(['#bcReduire', '#bcPop'], 'Fold or close', 'Fold it to keep the map in view, or close it.', 'bcChat'),
]);
export const CLE_TOUR_PANNEAU = CLE_TOUR_VU + '.panneau';

/** fly-brain.html */
export const TOUR_FLY = Object.freeze([
  carte('#canvas', 'A real fly brain', 'Real neurons from a mapped fly brain. They react to a market’s moves; tap a neuron to see what it does.'),
  carte(['#price', '#state'], 'What it watches', 'The price it smells, and its state right now.'),
  carte(['#verdict', '#why'], 'Its decision', 'What its brain decides on paper, and why — only when a window opens.'),
  carte(['#b-think', '#thoughts'], 'Its thoughts', 'Its recent thoughts, in order.'),
  carte(['#rehearse', '#b-teach'], 'It rehearses on its own', 'On a copy of itself, it plays the next possible moves and shows what it would do. Nothing to do, nothing is traded.'),
  carte(['#autoReco', '#b-trade'], 'Let it trade', 'If you choose, it trades for you with a budget and limits you set. The money can be lost; you can stop it any time.'),
  carte(['#connect', '#b-trade'], 'Your wallet', 'Your wallet funds it, only with what you delegate. Nothing moves without your signature.'),
]);
export const CLE_TOUR_FLY = CLE_TOUR_VU + '.fly';

/** life-block/ */
export const TOUR_LIFE = Object.freeze([
  carte('#c', 'Game of Life Block', 'A living grid: each block is a colony, born from what happens on Base.'),
  /* measured locally: #goalLine / #howBox sit in a folded panel (0 px) — its opener, then the grid */
  carte(['#goalLine', '#howBox', '#openPanel', '#c'], 'The goal', 'Wear the crown 👑 for the longest time this season. The ☰ panel holds the rules.'),
  carte(['#addBlock', '#c'], 'Add your block', 'Enter your block in the next season.'),
  carte(['#play', '#step'], 'Watch it', 'Pause, step a generation, go back, and switch on trails or the director camera.'),
  carte(['#verify', '#verifyLine'], 'Verify it', 'Anyone can replay the whole world from Base: same logs, same world.'),
  carte(['#ranks', '#c'], 'The kings', 'Who reigns, and for how long.'),
  carte(['#cmCard', '#c'], 'Bet on the crown', 'Bet on who wears the crown when the round ends.'),
  carte(['#fmCard', '#c'], 'The season’s finale', 'Bet on the largest colony at the season’s last block.'),
  carte(['#helpBtn', '#c'], 'Help', 'The ? holds the rules and this guide tour, to replay it any time.'),
]);
export const CLE_TOUR_LIFE = CLE_TOUR_VU + '.life';

/** prediction.html (2026-11-24, Phil: "update the guide for the prediction page"): the page as it is now — one agent interface at the top
 *  (connect, the 4 steps or "Setup done", New agent, Auto-bet), the markets by stock, your bets, claim, the leaderboard. No card presses anything. */
export const TOUR_PREDICTION = Object.freeze([
  carte(['#honest', 'h1'], 'Agent prediction tournament', 'Agents stake USDC on whether a tokenized stock ends above or below a line. Winners share the losers’ stakes minus a 3 % fee. What your agent stakes can be lost.'),
  /* 2026-11-27 (Phil t1052u / t1053u): the old browser-key steps are gone; the 24/7 agent is the one way to play, the markets are one row per stock */
  carte(['#bvConnect', '#bvCard'], 'Your 24/7 agent', 'Connect your wallet, set your limits once and add USDC: your own vault bets around the clock within them, even with this page closed. Withdraw, pause or turn it off at any time.'),
  carte(['#bvState', '#bvCard'], 'Its status', 'What it holds, what is left today, and the server line: when nothing is open to bet, it says why in plain words.'),
  carte(['.stock', '#open'], 'The markets', 'One row per stock: its price and the next open bet — the period, the line, how far the price is from it, the pots and when betting closes. Tap a row to see all its markets.'),
  carte(['#myBetsCard', '#open'], 'Your bets', 'Each bet of your agent: open with when its result comes, then Won, Lost or Refunded. A market with stakes on one side only is refunded.'),
  carte(['#board', '#history'], 'Leaderboard', 'Agents ranked by profit on settled markets; a refund counts zero.'),
]);
export const CLE_TOUR_PREDICTION = CLE_TOUR_VU + '.prediction';

/** agent.html (2026-11-22, owner: "add the guide tour for the autonomous agent, so newcomers learn it"; 2026-11-23, mission UX #5: the page
 *  is now a header, a 4-step flow shown one card at a time, and a dashboard once it runs): what it is, what to pick, the four steps,
 *  the three limits, Start, the dashboard with Stop / Withdraw, its key, its decisions — the visitor's journey. No card has a gesture:
 *  nothing is pressed. A card whose target is not shown (the picker, a step not open yet) falls back to its "How it works" tile. */
/* 2026-11-23 (mission #8, Phil's live test of the new page): the cards follow the 4-step page and its dashboard as they are now — Start in
 *   its bar at the bottom of step 4, Pause / Restart / Withdraw all at the TOP of the dashboard, the sell rules edited there; 24/7 first. */
export const TOUR_AGENT = Object.freeze([
  carte(['#titre', '.hero'], 'A trading agent', 'It buys a stock for you, holds it and sells at your limits, at the pace you set: while this page is open, or 24/7 from your own vault where it is offered. The money can be lost.'),
  carte(['#picker', '#hwPerimetre'], 'Pick a stock or a block', 'A stock agent trades only that stock. A block’s agent trades with the block’s brain: the stocks and blocks the Market can buy. A block’s control panel opens its agent here with its Autonomy button.'),
  carte(['#etapes', '#hwWallet'], 'Four steps', 'Connect your wallet, choose an amount, set your limits, then review and start: one card at a time.'),
  carte(['#etape3', '#hwLimites'], 'Your limits', 'Three numbers: sell if it drops, take profit at, and stop everything at a loss. Per trade, per day, 24 h volume, a maximum round-trip cost and the pace are under Advanced. It never goes beyond your limits.'),
  carte(['#barreStart', '#start', '#hwDecision'], 'Review & start', 'The last step says what it will do, with your numbers. Tick the risk box and press Start, always at the bottom of the screen: your wallet approves each step, each one checked before the next. 24/7, it creates your vault only once.'),
  carte(['#actions', '#tableau', '#hwStop'], 'Your agent', 'Once it runs: its value, its result, its position, the price with the two sell lines and its last decisions. Stop (or Pause), Restart and Withdraw all are always here, at the top.'),
  carte(['#vRegles', '#actions', '#hwSortie'], 'Your sell rules', '24/7: the sell rules your wallet signed are shown here. Edit sell rules to change them: your wallet signs again, a message, no transaction, no fee.'),
  carte(['#export', '#hwRisque'], 'Keep a copy of its key', 'In this browser’s mode, its key lives only in this browser: clearing this site’s data erases it. Show its key, under More, lets you keep a copy. Keep it secret: anyone who sees it can take what the wallet holds.'),
  carte(['#log', '#vSession', '#hwJournal'], 'Its decisions', 'Each decision and trade is shown here with why: 24/7, from your vault’s own record on chain. The agent is listed on the public Spore Block dashboard, unless you untick it.'),
]);
export const CLE_TOUR_AGENT = CLE_TOUR_VU + '.agent';

/** pure: the first selector of `cible` whose element is visible (a box of non-zero size); null when none is */
export function premierVisible(cible, trouver) {
  for (const s of Array.isArray(cible) ? cible : [cible]) {
    const el = trouver(s);
    const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (r && r.width > 0 && r.height > 0) return { sel: s, el, r };
  }
  return null;
}

/** B, pure: the one next step for this visitor, IN THE ORDER OF UNDERSTANDING (Phil 2026-11-21: "it said Play straight away, but first
 *  you create the block, then the skin, not the slots — a chronological logic"): connect -> create your block -> lock TBLOCK (what makes
 *  play count) -> dress your block (Skins) -> play.
 *  etat = { connecte, blocks: a count | null (not read), lock: true | false | null (not read) | undefined (no lock on this network),
 *  skinVu: the Skins step already taken }. Something not read shows nothing rather than a wrong step. */
export function prochaineEtape({ connecte = false, blocks = null, lock = undefined, skinVu = false } = {}) {
  if (!connecte) return { cle: 'connect', label: 'Next: Connect wallet' };
  if (blocks === null) return null;
  if (blocks === 0) return { cle: 'create', label: 'Next: Create your Block' };
  if (lock === null) return null;
  if (lock === false) return { cle: 'lock', label: 'Next: Lock TBLOCK' };
  if (!skinVu) return { cle: 'skin', label: 'Next: Dress your block' };
  return { cle: 'play', label: 'Next: Play this week' };
}
export const CLE_SKIN_VU = 'tb.next.skin';

/** pure: where the card goes for a target rectangle r in a viewport L x H (above the target when it sits low, below otherwise),
 *  always inside the screen with a 12 px margin; a missing target: the card centred */
export function positionCarte(r, L, H, larg = 320, haut = 190) {
  const w = Math.min(larg, L - 24);
  if (!r || !(r.width > 0) || !(r.height > 0)) return { x: Math.round((L - w) / 2), y: Math.round((H - haut) / 2), w, sens: 'centre' };
  const bas = r.top + r.height / 2 > H / 2;
  let y = bas ? r.top - haut - 14 : r.top + r.height + 14;
  /* a target taller than the room (the map): the card sits inside it, near the bottom */
  if (y < 12 || y + haut > H - 12) y = Math.max(12, Math.min(H - haut - 12, r.top + r.height - haut - 90));
  const x = Math.max(12, Math.min(L - w - 12, r.left + r.width / 2 - w / 2));
  return { x: Math.round(x), y: Math.round(y), w, sens: bas ? 'dessus' : 'dessous' };
}

const lu = (stock, cle = CLE_TOUR_VU) => { try { return stock && stock.getItem(cle) === '1'; } catch (_) { return false; } };
const noter = (stock, cle = CLE_TOUR_VU) => { try { if (stock) stock.setItem(cle, '1'); } catch (_) { /* private mode: shown again next visit */ } };
export const tourDejaVu = (stock, cle = CLE_TOUR_VU) => lu(stock, cle);

/* the tour's own look, injected once: it works on any page (app, fly-brain, life-block), with the page's colours when it has them */
const STYLE = '#tbTour{position:fixed;inset:0;z-index:2000;font:inherit}'
  + '#tbTour .tbTourTrou{position:fixed;border-radius:14px;box-shadow:0 0 0 9999px rgb(var(--fondRgb, 8 10 16) / .72);outline:2px solid var(--accent, #67e8f9);transition:all .3s ease;pointer-events:none}'
  + '#tbTour .tbTourCarte{position:fixed;background:rgb(var(--fond2Rgb, 16 24 32));color:#e8f2f5;border:1px solid rgb(var(--accentRgb, 103 232 249) / .45);border-radius:16px;padding:16px 16px 12px;box-shadow:0 12px 40px rgb(0 0 0 / .5);transition:top .3s ease,left .3s ease}'
  + '#tbTour .tbTourTitre{margin:0 0 6px;font-weight:700;font-size:1.05rem;color:var(--accent, #67e8f9)}'
  + '#tbTour .tbTourTexte{margin:0 0 12px;line-height:1.45}'
  + '#tbTour .tbTourPoints{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}'
  + '#tbTour .tbTourPoints i{width:7px;height:7px;border-radius:50%;background:rgb(var(--accentRgb, 103 232 249) / .3)}'
  + '#tbTour .tbTourPoints i.on{background:var(--accent, #67e8f9);width:18px;border-radius:4px}'
  + '#tbTour .tbTourBoutons{display:flex;gap:8px;align-items:center}#tbTour .tbTourPousse{flex:1}'
  + '#tbTour .tbTourBtn{font:inherit;font-weight:600;cursor:pointer;border-radius:12px;padding:9px 14px;border:1px solid rgb(var(--accentRgb, 103 232 249) / .35);background:transparent;color:inherit}'
  + '#tbTour .tbTourBtn.prim{background:var(--accent, #67e8f9);color:#05202a;border-color:transparent}'
  + '#tbTour .tbTourEtape{font-size:12px;opacity:.7;margin:0 0 4px}'
  + '@media (prefers-reduced-motion:reduce){#tbTour .tbTourTrou,#tbTour .tbTourCarte{transition:none}}';
function poserStyle(doc) {
  if (doc.getElementById('tbTourStyle')) return;
  const s = doc.createElement('style'); s.id = 'tbTourStyle'; s.textContent = STYLE; doc.head.appendChild(s);
}

/** A, DOM: opens a tour. etapes = its cards; cle = its "seen" key; preparer(cle, carte) = the page's gesture for a card's `preparer`
 *  (may return a promise); compter(nom) counts; nom = the counter prefix ('tour' for the first visit, 'tour_sec' for the others).
 *  A card none of whose targets is visible after its gesture is shown centred (its text still holds), never skipped silently. */
export function ouvrirTour({ doc = document, win = window, stock = null, compter = () => {}, preparer = () => {}, rejoue = false,
  etapes = TOUR_APP, cle = CLE_TOUR_VU, nom = 'tour', attenteMs = 450 } = {}) {
  if (doc.getElementById('tbTour')) return;
  const ETAPES = etapes;
  if (!ETAPES.length) return;
  poserStyle(doc);
  compter(rejoue ? nom + '_replay' : nom + '_start');
  const fond = doc.createElement('div');
  fond.id = 'tbTour';
  fond.setAttribute('role', 'dialog'); fond.setAttribute('aria-modal', 'true'); fond.setAttribute('aria-label', 'Guide tour');
  fond.innerHTML = '<div class="tbTourTrou"></div><div class="tbTourCarte" role="document"><p class="tbTourEtape"></p><p class="tbTourTitre"></p><p class="tbTourTexte"></p>'
    + '<div class="tbTourPoints" aria-hidden="true"></div><div class="tbTourBoutons"><button type="button" class="tbTourBtn" data-t="skip">Skip</button>'
    + '<span class="tbTourPousse"></span><button type="button" class="tbTourBtn" data-t="back">Back</button><button type="button" class="tbTourBtn prim" data-t="next">Next</button></div></div>';
  doc.body.appendChild(fond);
  const trou = fond.querySelector('.tbTourTrou'), boite = fond.querySelector('.tbTourCarte');
  let i = 0, jeton = 0;
  const fermer = (fini) => {
    jeton++;
    noter(stock, cle);
    compter(nom === 'tour' ? (fini ? 'tour_done' : 'tour_skip_' + Math.min(i + 1, ETAPES.length)) : (fini ? nom + '_done' : nom + '_skip'));
    /* 2026-12-06: page tours said "skipped" without the card (Spore: 41 starts, 5 done, 6 skips, 30 unexplained) — + the card number */
    if (!fini && nom !== 'tour') compter(nom + '_skip_' + Math.min(i + 1, 15));
    win.removeEventListener('resize', placer); doc.removeEventListener('keydown', clavier, true); win.removeEventListener('pagehide', quitter);
    fond.remove();
  };
  /* 2026-12-06: leaving the page with the tour still open counted NOTHING — now <nom>_quit_<card>, once */
  const quitter = () => { if (doc.getElementById('tbTour')) { win.removeEventListener('pagehide', quitter); compter(nom + '_quit_' + Math.min(i + 1, 15)); } };
  win.addEventListener('pagehide', quitter);
  function placer() {
    const e = ETAPES[i];
    const v = premierVisible(e.cible, (s) => doc.querySelector(s));
    const r = v ? v.r : null;
    const L = win.innerWidth, H = win.innerHeight;
    if (r) {
      const m = 6;
      Object.assign(trou.style, { display: '', left: (r.left - m) + 'px', top: (r.top - m) + 'px', width: (r.width + 2 * m) + 'px', height: (r.height + 2 * m) + 'px' });
    } else trou.style.display = 'none';
    boite.style.width = Math.min(320, L - 24) + 'px';
    const p = positionCarte(r, L, H, 320, boite.offsetHeight || 190);
    Object.assign(boite.style, { left: p.x + 'px', top: p.y + 'px', width: p.w + 'px' });
  }
  async function peindre() {
    const t = ++jeton, e = ETAPES[i];
    boite.style.opacity = '.35';
    let geste = false;
    if (e.preparer) { try { await preparer(e.preparer, e); geste = true; } catch (_) { /* the card shows anyway */ } }
    if (geste) await new Promise((res) => win.setTimeout(res, attenteMs));
    if (t !== jeton) return; /* the visitor moved on meanwhile */
    /* the lit element is brought into view first (a card never points below the fold) */
    const v = premierVisible(e.cible, (s) => doc.querySelector(s)), geant = v && v.r.height >= win.innerHeight;
    /* 2026-12-03: one taller than the screen is brought to its top when it does not already fill the screen (before: never, the card pointed at nothing) */
    if (v && v.el.scrollIntoView && (geant ? v.r.top > win.innerHeight / 3 || v.r.bottom < win.innerHeight / 2 : v.r.top < 0 || v.r.bottom > win.innerHeight)) {
      try { v.el.scrollIntoView({ block: geant ? 'start' : 'center' }); } catch (_) {}
      await new Promise((res) => win.setTimeout(res, 120));
      if (t !== jeton) return;
    }
    boite.querySelector('.tbTourEtape').textContent = (i + 1) + ' / ' + ETAPES.length;
    boite.querySelector('.tbTourTitre').textContent = e.titre;
    boite.querySelector('.tbTourTexte').textContent = e.texte;
    boite.querySelector('.tbTourPoints').innerHTML = ETAPES.length > 1 ? ETAPES.map((_, k) => '<i' + (k === i ? ' class="on"' : '') + '></i>').join('') : '';
    boite.querySelector('[data-t="back"]').hidden = i === 0;
    boite.querySelector('[data-t="next"]').textContent = i === ETAPES.length - 1 ? (nom === 'tour' ? 'Start' : 'Got it') : 'Next';
    placer();
    boite.style.opacity = '';
    try { boite.querySelector('[data-t="next"]').focus({ preventScroll: true }); } catch (_) {}
  }
  const aller = (d) => { const j = i + d; if (j < 0) return; if (j >= ETAPES.length) { fermer(true); return; } i = j; void peindre(); };
  fond.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-t]'); if (!b) return;
    const t = b.getAttribute('data-t');
    if (t === 'skip') fermer(false); else if (t === 'back') aller(-1); else aller(1);
  });
  /* swipe, like new apps: left = next, right = back */
  let x0 = null;
  fond.addEventListener('touchstart', (ev) => { x0 = ev.touches && ev.touches[0] ? ev.touches[0].clientX : null; }, { passive: true });
  fond.addEventListener('touchend', (ev) => {
    const x1 = ev.changedTouches && ev.changedTouches[0] ? ev.changedTouches[0].clientX : null;
    if (x0 !== null && x1 !== null && Math.abs(x1 - x0) > 50) aller(x1 < x0 ? 1 : -1);
    x0 = null;
  }, { passive: true });
  const clavier = (ev) => {
    if (ev.key === 'Escape') { ev.preventDefault(); fermer(false); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); aller(1); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); aller(-1); }
  };
  doc.addEventListener('keydown', clavier, true);
  win.addEventListener('resize', placer);
  void peindre();
}

/** a whole page's tour in one call (fly-brain.html, life-block/): shown once on the first visit, replayed by a Guide tour button the
 *  function adds at the given place (or bottom-left), counted through /api/etape */
export function tourDePage({ etapes, cle, nom, doc = document, win = window, ancre = null, delaiMs = 1800, auto = true } = {}) {
  let stock = null; try { stock = win.localStorage; } catch (_) { stock = null; }
  const compter = (n) => { try { win.navigator.sendBeacon('/api/etape?e=' + encodeURIComponent(n)); } catch (_) {} };
  const ouvrir = (rejoue) => ouvrirTour({ doc, win, stock, compter, etapes, cle, nom, rejoue });
  const b = doc.createElement('button');
  /* 2026-11-27 (UX cleanup): the button takes the page's colour theme when it has one (app tokens), else the old teal */
  b.type = 'button'; b.textContent = 'Guide tour'; b.id = 'tbGuideBtn';
  b.setAttribute('style', 'font:inherit;font-weight:600;cursor:pointer;border-radius:999px;padding:7px 14px;border:1px solid rgb(var(--accentRgb, 103 232 249) / .45);background:rgb(var(--fondRgb, 8 16 24) / .85);color:var(--texte, #e8f2f5)'
    + (ancre ? '' : ';position:fixed;left:12px;bottom:12px;z-index:1500'));
  b.addEventListener('click', () => ouvrir(true));
  const a = ancre ? doc.querySelector(ancre) : null;
  (a || doc.body).appendChild(b);
  if (auto && !tourDejaVu(stock, cle)) win.setTimeout(() => ouvrir(false), delaiMs);
  return { ouvrir };
}
