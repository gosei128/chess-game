import { playerKey, type Owner } from './playerStorage';
import type { PieceColor, PieceType } from '@arcade-chess/shared';

export interface LessonStep {
  /** UCI move (e.g. 'e2e4') */
  uci: string;
  /** Short tactical explanation shown by the handbook coach */
  note: string;
}

export interface HandbookLesson {
  id: string;
  name: string;
  side: PieceColor;
  summary: string;
  keyIdea: string;
  xpReward: number;
  diamondReward: number;
  /** Alternating moves. The player plays the moves matching `side`. */
  steps: readonly LessonStep[];
}

export interface OpeningLesson extends HandbookLesson {
  eco: string;
  style: 'Classical' | 'Gambit' | 'Solid' | 'Aggressive' | 'Trap';
}

export const OPENING_LESSONS: readonly OpeningLesson[] = [
  // ===================== WHITE REPERTOIRE =====================
  {
    id: 'italian-giuoco',
    eco: 'C50',
    name: 'Italian Game',
    side: 'w',
    style: 'Classical',
    summary: 'Rapid development targeting Black’s vulnerable f7 square and fighting for the center.',
    keyIdea: 'Control e4, castle fast, and prepare a central d2–d4 break.',
    xpReward: 45,
    diamondReward: 35,
    steps: [
      { uci: 'e2e4', note: 'Claim the center and open lines for your Queen and light-squared Bishop.' },
      { uci: 'e7e5', note: 'Black mirrors in the center.' },
      { uci: 'g1f3', note: 'Develop the Knight with tempo by attacking Black’s e5 pawn.' },
      { uci: 'b8c6', note: 'Black defends e5 naturally.' },
      { uci: 'f1c4', note: 'Italian Bishop! Aim directly at f7 — the weakest square in Black’s camp.' },
      { uci: 'f8c5', note: 'Black develops symmetrically (Giuoco Piano).' },
      { uci: 'c2c3', note: 'Prepare the powerful central d2–d4 pawn strike with support.' },
      { uci: 'g8f6', note: 'Black attacks e4 while developing.' },
      { uci: 'd2d4', note: 'Strike the center immediately to open lines while Black’s King is still uncastled!' },
    ],
  },
  {
    id: 'ruy-lopez',
    eco: 'C70',
    name: 'Ruy Lopez',
    side: 'w',
    style: 'Classical',
    summary: 'The Spanish Torture — put long-term pressure on the defender of Black’s e5 pawn.',
    keyIdea: 'Pin/pressure the c6 Knight, castle early, and squeeze Black’s center.',
    xpReward: 50,
    diamondReward: 40,
    steps: [
      { uci: 'e2e4', note: 'Take central space immediately.' },
      { uci: 'e7e5', note: 'Black meets e4 symmetrically.' },
      { uci: 'g1f3', note: 'Develop the Kingside Knight and attack e5.' },
      { uci: 'b8c6', note: 'Black defends e5 with the Knight.' },
      { uci: 'f1b5', note: 'Ruy Lopez! Pressure the c6 defender of e5 right away.' },
      { uci: 'a7a6', note: 'Black kicks the Bishop (Morphy Defense).' },
      { uci: 'b5a4', note: 'Retreat while keeping the diagonal pressure alive.' },
      { uci: 'g8f6', note: 'Black develops and counterattacks e4.' },
      { uci: 'e1g1', note: 'Castle early! Your King is safe and Re1 will defend e4 with tempo.' },
    ],
  },
  {
    id: 'queens-gambit',
    eco: 'D06',
    name: "Queen's Gambit",
    side: 'w',
    style: 'Gambit',
    summary: 'Offer the flank c-pawn to deflect Black’s central d5 pawn and dominate the board.',
    keyIdea: 'Trade a wing pawn for central control and easy piece development.',
    xpReward: 45,
    diamondReward: 35,
    steps: [
      { uci: 'd2d4', note: 'Stake out the center with your Queen’s pawn, defended by the Queen.' },
      { uci: 'd7d5', note: 'Black matches in the center.' },
      { uci: 'c2c4', note: "Queen's Gambit! Challenge d5 with a flank pawn — Black can't keep it safely." },
      { uci: 'e7e6', note: 'Black declines and reinforces d5 solidly.' },
      { uci: 'b1c3', note: 'Add a second attacker to the d5 square while developing.' },
      { uci: 'g8f6', note: 'Black reinforces d5 again.' },
      { uci: 'c1g5', note: 'Pin the f6 Knight to the Queen, increasing pressure on d5!' },
    ],
  },
  {
    id: 'london-system',
    eco: 'D02',
    name: 'London System',
    side: 'w',
    style: 'Solid',
    summary: 'A rock-solid pyramid structure that works reliably against almost any Black defense.',
    keyIdea: 'Get the dark-squared Bishop out to f4 BEFORE closing the diagonal with e3.',
    xpReward: 45,
    diamondReward: 35,
    steps: [
      { uci: 'd2d4', note: 'Claim the d4 square and open the dark-squared Bishop.' },
      { uci: 'd7d5', note: 'Black claims d5.' },
      { uci: 'c1f4', note: 'Key London move! Develop the Bishop outside the pawn chain BEFORE playing e3.' },
      { uci: 'g8f6', note: 'Black develops a Knight.' },
      { uci: 'e2e3', note: 'Build the unbreakable central pawn pyramid (c3–d4–e3).' },
      { uci: 'e7e6', note: 'Black opens their dark-squared Bishop.' },
      { uci: 'g1f3', note: 'Control e5 and prepare Bd3 + Nbd2 + O-O.' },
    ],
  },
  {
    id: 'fried-liver',
    eco: 'C57',
    name: 'Fried Liver Attack',
    side: 'w',
    style: 'Gambit',
    summary: 'An explosive arcade attack piling both Bishop and Knight onto f7 on move 4!',
    keyIdea: 'Force Black onto the defensive immediately with a double attack on f7.',
    xpReward: 55,
    diamondReward: 45,
    steps: [
      { uci: 'e2e4', note: 'Open the center for a fast tactical game.' },
      { uci: 'e7e5', note: 'Black responds symmetrically.' },
      { uci: 'g1f3', note: 'Attack e5 with the Knight.' },
      { uci: 'b8c6', note: 'Black defends e5.' },
      { uci: 'f1c4', note: 'Point the Bishop right at f7.' },
      { uci: 'g8f6', note: 'Black plays Two Knights — inviting the tactical fireworks!' },
      { uci: 'f3g5', note: 'Leap to g5! Both Knight and Bishop now threaten f7 for a Queen/Rook fork.' },
      { uci: 'd7d5', note: 'Black blocks the Bishop diagonal — their only solid defense.' },
      { uci: 'e4d5', note: 'Capture d5! If Black recaptures Nxd5?, Nxf7 launches the legendary Fried Liver!' },
    ],
  },
  {
    id: 'vienna-gambit',
    eco: 'C29',
    name: 'Vienna Gambit',
    side: 'w',
    style: 'Gambit',
    summary: 'A venomous King’s Gambit upgrade that crushes Black if they accept carelessly.',
    keyIdea: 'Play Nc3 first, then unleash f2–f4 to kick Black’s Knight and seize the center.',
    xpReward: 55,
    diamondReward: 45,
    steps: [
      { uci: 'e2e4', note: 'Take the center.' },
      { uci: 'e7e5', note: 'Black mirrors.' },
      { uci: 'b1c3', note: 'Vienna Game! Guard e4 and keep the f-pawn free to advance.' },
      { uci: 'g8f6', note: 'Black develops and attacks e4.' },
      { uci: 'f2f4', note: 'Vienna Gambit! Attack e5 — if exf4?, e5 chases the Knight around the board.' },
      { uci: 'd7d5', note: 'Black counterstrikes in the center (best reply).' },
      { uci: 'f4e5', note: 'Take e5 with tempo against Black’s f6 Knight!' },
    ],
  },

  // ===================== BLACK REPERTOIRE =====================
  {
    id: 'sicilian-najdorf',
    eco: 'B90',
    name: 'Sicilian Najdorf',
    side: 'b',
    style: 'Aggressive',
    summary: 'Chess’s sharpest counterattacking weapon — unbalance the board from Move 1.',
    keyIdea: 'Trade a flank c-pawn for White’s central d-pawn and fight for the win as Black.',
    xpReward: 55,
    diamondReward: 45,
    steps: [
      { uci: 'e2e4', note: 'White opens with the King’s pawn.' },
      { uci: 'c7c5', note: 'Sicilian Defense! Fight for d4 asymmetrically from move 1.' },
      { uci: 'g1f3', note: 'White prepares d2–d4.' },
      { uci: 'd7d6', note: 'Control e5 and open your light-squared Bishop.' },
      { uci: 'd2d4', note: 'White opens the center.' },
      { uci: 'c5d4', note: 'Trade your wing c-pawn for White’s central d-pawn!' },
      { uci: 'f3d4', note: 'White recaptures in the center.' },
      { uci: 'g8f6', note: 'Develop with tempo by attacking White’s e4 pawn.' },
      { uci: 'b1c3', note: 'White defends e4.' },
      { uci: 'a7a6', note: 'The iconic Najdorf move! Stops Bb5+/Nb5 and prepares Queenside expansion.' },
    ],
  },
  {
    id: 'french-classical',
    eco: 'C11',
    name: 'French Defense',
    side: 'b',
    style: 'Solid',
    summary: 'Fortify d5 on move 2, then counterattack White’s central pawn chain.',
    keyIdea: 'Play e6 → d5 to challenge e4 immediately and undermine White’s center.',
    xpReward: 45,
    diamondReward: 35,
    steps: [
      { uci: 'e2e4', note: 'White opens e4.' },
      { uci: 'e7e6', note: 'French Defense! Prepare a rock-solid d7–d5 push next move.' },
      { uci: 'd2d4', note: 'White grabs full central space.' },
      { uci: 'd7d5', note: 'Immediately challenge White’s e4 pawn with full support!' },
      { uci: 'b1c3', note: 'White defends e4.' },
      { uci: 'g8f6', note: 'Add pressure to e4 and complete kingside Knight development.' },
    ],
  },
  {
    id: 'caro-kann',
    eco: 'B10',
    name: 'Caro-Kann Defense',
    side: 'b',
    style: 'Solid',
    summary: 'Support d5 with the c-pawn so your light-squared Bishop never gets trapped inside.',
    keyIdea: 'Play c6 → d5 for an ultra-clean pawn structure and active light-squared Bishop.',
    xpReward: 45,
    diamondReward: 35,
    steps: [
      { uci: 'e2e4', note: 'White opens e4.' },
      { uci: 'c7c6', note: 'Caro-Kann! Prepare d7–d5 while keeping the c8 Bishop diagonal wide open.' },
      { uci: 'd2d4', note: 'White takes the center.' },
      { uci: 'd7d5', note: 'Strike at e4 right away.' },
      { uci: 'b1c3', note: 'White defends e4.' },
      { uci: 'd5e4', note: 'Capture e4 to clear space for your active pieces.' },
      { uci: 'c3e4', note: 'White recaptures.' },
      { uci: 'c8f5', note: 'Classical Caro-Kann! Develop the Bishop with tempo on White’s Knight!' },
    ],
  },
  {
    id: 'kings-indian',
    eco: 'E60',
    name: "King's Indian Defense",
    side: 'b',
    style: 'Aggressive',
    summary: 'Let White build a broad center, then fianchetto your Bishop and blow it apart!',
    keyIdea: 'Fianchetto Bg7, castle fast, then counterattack with e5 or c5.',
    xpReward: 50,
    diamondReward: 40,
    steps: [
      { uci: 'd2d4', note: 'White opens d4.' },
      { uci: 'g8f6', note: 'Develop flexibly and stop White from playing e4 immediately.' },
      { uci: 'c2c4', note: 'White grabs Queenside space.' },
      { uci: 'g7g6', note: 'Prepare to fianchetto the dragon Bishop onto the long a1–h8 diagonal!' },
      { uci: 'b1c3', note: 'White prepares e4.' },
      { uci: 'f8g7', note: 'Place the powerhouse Bishop on g7, eyeing White’s center from afar.' },
      { uci: 'e2e4', note: 'White builds a massive center.' },
      { uci: 'd7d6', note: 'Prevent e4–e5 and prepare O-O followed by a fierce e7–e5 counterstrike!' },
    ],
  },
  {
    id: 'scandinavian',
    eco: 'B01',
    name: 'Scandinavian Defense',
    side: 'b',
    style: 'Aggressive',
    summary: 'Challenge e4 on Move 1 — simple to learn and forces White out of theory instantly.',
    keyIdea: 'Trade central pawns immediately, tuck the Queen to a5, and develop rapidly.',
    xpReward: 45,
    diamondReward: 35,
    steps: [
      { uci: 'e2e4', note: 'White opens e4.' },
      { uci: 'd7d5', note: 'Scandinavian Defense! Attack e4 on move 1 with zero hesitation.' },
      { uci: 'e4d5', note: 'White captures.' },
      { uci: 'd8d5', note: 'Recapture centrally with the Queen.' },
      { uci: 'b1c3', note: 'White kicks the Queen with tempo.' },
      { uci: 'd5a5', note: 'Active retreat! Pin the c3 Knight and clear the d-file for your Rooks.' },
    ],
  },
  {
    id: 'stafford-gambit',
    eco: 'C42',
    name: 'Stafford Gambit',
    side: 'b',
    style: 'Gambit',
    summary: 'A treacherous blitz gambit sacrificing a pawn for blazing piece activity and mating traps.',
    keyIdea: 'Recapture with dxc6 to unleash both Bishops and the Queen at White’s King.',
    xpReward: 55,
    diamondReward: 45,
    steps: [
      { uci: 'e2e4', note: 'White opens e4.' },
      { uci: 'e7e5', note: 'Answer in the center.' },
      { uci: 'g1f3', note: 'White attacks e5.' },
      { uci: 'g8f6', note: "Petrov's Defense — counterattack e4 immediately!" },
      { uci: 'f3e5', note: 'White grabs the e5 pawn.' },
      { uci: 'b8c6', note: 'Stafford Gambit! Offer the pawn trade to accelerate your attack.' },
      { uci: 'e5c6', note: 'White accepts the trade.' },
      { uci: 'd7c6', note: 'Recapture toward the center — both Bishops and your Queen are now wide open!' },
    ],
  },

  // ===================== VIRAL TIKTOK TRAPS & GAMBITS =====================
  {
    id: 'englund-trap',
    eco: 'A40',
    name: 'Englund Gambit Trap',
    side: 'b',
    style: 'Trap',
    summary: 'The #1 viral TikTok chess trap! Lure White’s Bishop to c3 and deliver an instant back-rank checkmate.',
    keyIdea: 'Attack b2 with Qb4+, pin the c3 Bishop with Bb4, and slam Qc1#!',
    xpReward: 70,
    diamondReward: 60,
    steps: [
      { uci: 'd2d4', note: 'White opens with the Queen’s pawn.' },
      { uci: 'e7e5', note: 'Englund Gambit! Sacrifice the e-pawn to lure White into the trap.' },
      { uci: 'd4e5', note: 'White accepts the gambit pawn.' },
      { uci: 'b8c6', note: 'Attack the e5 pawn immediately.' },
      { uci: 'g1f3', note: 'White defends e5 naturally.' },
      { uci: 'd8e7', note: 'Add a second attacker to e5 and set the queen check trap!' },
      { uci: 'c1f4', note: 'White defends e5 a third time — walking straight into the fork.' },
      { uci: 'e7b4', note: 'BOOM! Triple fork attacking White’s King, f4 Bishop, and b2 pawn!' },
      { uci: 'f4d2', note: 'White blocks the check and saves the Bishop.' },
      { uci: 'b4b2', note: 'Snatch the b2 pawn and threaten the trapped a1 Rook!' },
      { uci: 'd2c3', note: 'White thinks they trapped your Queen — this is the fatal blunder!' },
      { uci: 'f8b4', note: 'Pin the c3 Bishop straight to the King — the Rook on a1 is still hanging!' },
      { uci: 'd1d2', note: 'White defends the pinned Bishop with the Queen.' },
      { uci: 'b4c3', note: 'Trade off the defender of the c1 square.' },
      { uci: 'd2c3', note: 'White recaptures with the Queen, abandoning the back rank.' },
      { uci: 'b2c1', note: 'CHECKMATE! Qc1# — the most famous TikTok chess trap sprung!' },
    ],
  },
  {
    id: 'legals-mate',
    eco: 'C41',
    name: "Légal's Mate Trap",
    side: 'w',
    style: 'Trap',
    summary: 'Viral Queen-sacrifice checkmate! Bait Black’s pinned Bishop into grabbing your Queen, then mate in 2.',
    keyIdea: 'Play Nxe5!! leaving your Queen en prise, then deliver Bxf7+ and Nd5#!',
    xpReward: 70,
    diamondReward: 60,
    steps: [
      { uci: 'e2e4', note: 'Take the center and open diagonals for your Bishop and Queen.' },
      { uci: 'e7e5', note: 'Black replies symmetrically.' },
      { uci: 'g1f3', note: 'Develop with tempo on e5.' },
      { uci: 'd7d6', note: 'Black plays the passive Philidor Defense.' },
      { uci: 'f1c4', note: 'Aim your sniper Bishop straight at the weak f7 square.' },
      { uci: 'c8g4', note: 'Black pins your f3 Knight to the Queen.' },
      { uci: 'b1c3', note: 'Develop the second Knight — ready to leap into d5!' },
      { uci: 'g7g6', note: 'Black gets careless and ignores the f7 threat.' },
      { uci: 'f3e5', note: 'QUEEN SACRIFICE! Ignore the pin and snatch e5 — daring Black to take your Queen!' },
      { uci: 'g4d1', note: 'Black greedily takes your Queen — stepping into mate in 2!' },
      { uci: 'c4f7', note: 'Bxf7+! Force the Black King onto e7.' },
      { uci: 'e8e7', note: 'Only legal move for Black.' },
      { uci: 'c3d5', note: 'CHECKMATE! Nd5# — two Knights and a Bishop crush Black’s King!' },
    ],
  },
  {
    id: 'blackburne-shilling',
    eco: 'C50',
    name: 'Blackburne Shilling Trap',
    side: 'b',
    style: 'Trap',
    summary: 'A cheeky blitz trap offering your e5 pawn to unleash a brutal smothered Knight checkmate on f3.',
    keyIdea: 'Play 3...Nd4?!; if White takes e5, counterattack with Qg5, Qxg2, Qxe4+, and Nf3#!',
    xpReward: 70,
    diamondReward: 60,
    steps: [
      { uci: 'e2e4', note: 'White opens e4.' },
      { uci: 'e7e5', note: 'Claim the center.' },
      { uci: 'g1f3', note: 'White attacks e5.' },
      { uci: 'b8c6', note: 'Defend e5.' },
      { uci: 'f1c4', note: 'White plays the Italian Game.' },
      { uci: 'c6d4', note: 'The Shilling Bait! Leave e5 "undefended" to tempt White.' },
      { uci: 'f3e5', note: 'White takes the bait and eyes f7.' },
      { uci: 'd8g5', note: 'Counter-strike! Fork White’s e5 Knight and the g2 pawn!' },
      { uci: 'e5f7', note: 'White forks your Queen and Rook — walking straight into disaster!' },
      { uci: 'g5g2', note: 'Gobble g2 and attack White’s h1 Rook!' },
      { uci: 'h1f1', note: 'White saves the Rook.' },
      { uci: 'g2e4', note: 'Check! Now White must block with the Bishop or lose the Queen.' },
      { uci: 'c4e2', note: 'White blocks with the Bishop — pinning it to the King.' },
      { uci: 'd4f3', note: 'SMOTHERED MATE! Nf3# — the pinned e2 Bishop cannot capture!' },
    ],
  },
  {
    id: 'icbm-gambit',
    eco: 'A06',
    name: 'ICBM Gambit Trap',
    side: 'w',
    style: 'Trap',
    summary: 'The Intercontinental Ballistic Missile Gambit — sacrifice a Knight and Bishop to snipe Black’s Queen on Move 8!',
    keyIdea: 'Sacrifice Nxf7 and Bg6+ to deflect Black’s King off the Queen!',
    xpReward: 70,
    diamondReward: 60,
    steps: [
      { uci: 'g1f3', note: 'Start flexibly with the Reti Knight.' },
      { uci: 'd7d5', note: 'Black grabs the center.' },
      { uci: 'e2e4', note: 'Tennison / ICBM Gambit! Offer the e4 pawn to open lines.' },
      { uci: 'd5e4', note: 'Black accepts.' },
      { uci: 'f3g5', note: 'Launch the Knight toward f7 and attack e4.' },
      { uci: 'g8f6', note: 'Black defends e4 naturally.' },
      { uci: 'd2d3', note: 'Offer a second pawn so your Bishop lands on d3 with tempo.' },
      { uci: 'e4d3', note: 'Black takes again.' },
      { uci: 'f1d3', note: 'Lock the Bishop onto the deadly b1–h7 diagonal!' },
      { uci: 'h7h6', note: 'Black tries to kick your Knight — the classic blunder!' },
      { uci: 'g5f7', note: 'LAUNCH! Nxf7 forks Queen and Rook, forcing Black’s King out.' },
      { uci: 'e8f7', note: 'Black captures the Knight.' },
      { uci: 'd3g6', note: 'DISCOVERED ATTACK! Bg6+ checks the King and uncovers your Queen on d1!' },
      { uci: 'f7g6', note: 'Black takes the Bishop — abandoning their Queen!' },
      { uci: 'd1d8', note: 'DIRECT HIT! Qxd8 wins Black’s Queen cleanly!' },
    ],
  },
  {
    id: 'fishing-pole-trap',
    eco: 'C65',
    name: 'Fishing Pole Trap',
    side: 'b',
    style: 'Trap',
    summary: 'Dangle your Knight on g4 like bait — when White takes it, open the h-file for an unstoppable mating attack!',
    keyIdea: 'Play Ng4 + h5; after hxg4 hxg4, swing Qh4 to force mate on the h-file.',
    xpReward: 65,
    diamondReward: 55,
    steps: [
      { uci: 'e2e4', note: 'White opens e4.' },
      { uci: 'e7e5', note: 'Match in the center.' },
      { uci: 'g1f3', note: 'White attacks e5.' },
      { uci: 'b8c6', note: 'Defend e5.' },
      { uci: 'f1b5', note: 'White plays the Ruy Lopez.' },
      { uci: 'g8f6', note: 'Berlin Defense — develop and attack e4.' },
      { uci: 'e1g1', note: 'White castles straight into the Fishing Pole!' },
      { uci: 'f6g4', note: 'Cast the line! Jump the Knight to g4 eyeing White’s castled King.' },
      { uci: 'h2h3', note: 'White tries to kick the Knight away.' },
      { uci: 'h7h5', note: 'THE FISHING POLE! Leave the Knight hanging to open the h-file!' },
      { uci: 'h3g4', note: 'White takes the bait!' },
      { uci: 'h5g4', note: 'Recapture with the h-pawn — kicking the f3 Knight and unleashing your Rook!' },
      { uci: 'f3e1', note: 'White’s Knight retreats passively.' },
      { uci: 'd8h4', note: 'UNSTOPPABLE! Qh4 threatens Qh2# and Qh1# with the open h-file!' },
    ],
  },
  {
    id: 'traxler-counterattack',
    eco: 'C57',
    name: 'Traxler Counterattack',
    side: 'b',
    style: 'Trap',
    summary: 'The wildest counter-trap in chess! Answer the Fried Liver by ignoring f7 and blowing open White’s King with Bxf2+!',
    keyIdea: 'Play 4...Bc5!! and after Nxf7, unleash Bxf2+! Kxf2 Nxe4+ and Qh4!',
    xpReward: 70,
    diamondReward: 60,
    steps: [
      { uci: 'e2e4', note: 'White opens e4.' },
      { uci: 'e7e5', note: 'Mirror in the center.' },
      { uci: 'g1f3', note: 'White attacks e5.' },
      { uci: 'b8c6', note: 'Defend e5.' },
      { uci: 'f1c4', note: 'Italian Bishop.' },
      { uci: 'g8f6', note: 'Two Knights Defense — invite Ng5.' },
      { uci: 'f3g5', note: 'White goes for the Fried Liver Attack on f7!' },
      { uci: 'f8c5', note: 'TRAXLER COUNTERATTACK! Ignore f7 and aim straight at White’s f2!' },
      { uci: 'g5f7', note: 'White forks your Queen and Rook.' },
      { uci: 'c5f2', note: 'BOOM! Bxf2+! Sacrifice the Bishop to drag White’s King into the open!' },
      { uci: 'e1f2', note: 'White takes the Bishop.' },
      { uci: 'f6e4', note: 'Nxe4+! Check the King again and open the path for your Queen!' },
      { uci: 'f2g1', note: 'White’s King flees back to g1.' },
      { uci: 'd8h4', note: 'Qh4! Threatening Qf2# while your entire army swarms White’s exposed King!' },
    ],
  },
  {
    id: 'scholars-counter-trap',
    eco: 'C20',
    name: "Scholar's Mate Counter-Trap",
    side: 'b',
    style: 'Trap',
    summary: 'Punish early Queen-spam players! Defend cleanly, jump Nd4, and trap White’s overextended Queen and Bishop.',
    keyIdea: 'Block with g6 + Nf6, counterattack with Nd4, and strike b5 to win material.',
    xpReward: 60,
    diamondReward: 50,
    steps: [
      { uci: 'e2e4', note: 'White opens e4.' },
      { uci: 'e7e5', note: 'Take the center.' },
      { uci: 'd1h5', note: 'White goes for the cheesy early Queen attack!' },
      { uci: 'b8c6', note: 'Defend e5 calmly — do NOT play g6 yet or Qxe5+ forks your Rook!' },
      { uci: 'f1c4', note: 'White threatens Qxf7# (Scholar’s Mate).' },
      { uci: 'g7g6', note: 'NOW kick the Queen and slam the door on f7!' },
      { uci: 'h5f3', note: 'White tries again on f7.' },
      { uci: 'g8f6', note: 'Block the f-file cleanly while developing your Knight.' },
      { uci: 'f3b3', note: 'White gets greedy and attacks f7 a third time!' },
      { uci: 'c6d4', note: 'COUNTER-TRAP! Jump into d4 attacking the Queen and threatening Nxc2+!' },
      { uci: 'c4f7', note: 'White grabs f7 with check.' },
      { uci: 'e8e7', note: 'Step safely to e7 — attacking the f7 Bishop!' },
      { uci: 'b3c4', note: 'White tries to defend the f7 Bishop from c4.' },
      { uci: 'b7b5', note: 'b5! Kick the Queen away from defending f7 — White loses a piece!' },
    ],
  },
  {
    id: 'halloween-gambit',
    eco: 'C47',
    name: 'Halloween Gambit',
    side: 'w',
    style: 'Gambit',
    summary: 'A terrifying TikTok blitz weapon — sacrifice a FULL Knight on Move 4 to crush Black’s pieces with a pawn tsunami!',
    keyIdea: 'Sacrifice Nxe5! then march d4–d5–f4–e5 to chase Black’s Knights off the board.',
    xpReward: 65,
    diamondReward: 55,
    steps: [
      { uci: 'e2e4', note: 'Claim the center.' },
      { uci: 'e7e5', note: 'Black mirrors.' },
      { uci: 'g1f3', note: 'Develop the Kingside Knight.' },
      { uci: 'b8c6', note: 'Black defends e5.' },
      { uci: 'b1c3', note: 'Four Knights Game.' },
      { uci: 'g8f6', note: 'Black completes the symmetry.' },
      { uci: 'f3e5', note: 'HALLOWEEN GAMBIT! Sacrifice your entire Knight on Move 4!' },
      { uci: 'c6e5', note: 'Black captures the free Knight.' },
      { uci: 'd2d4', note: 'Immediately seize the center and kick the e5 Knight!' },
      { uci: 'e5c6', note: 'Black retreats to c6.' },
      { uci: 'd4d5', note: 'Keep pushing! Chase the Knight again with tempo.' },
      { uci: 'c6e5', note: 'Black jumps back into e5.' },
      { uci: 'f2f4', note: 'Relentless pawn storm! Kick e5 yet again.' },
      { uci: 'e5g6', note: 'Black’s Knight is driven to the rim.' },
      { uci: 'e4e5', note: 'Now kick the f6 Knight too — your central pawns dominate the whole board!' },
    ],
  },
  {
    id: 'danish-gambit',
    eco: 'C21',
    name: 'Danish Gambit',
    side: 'w',
    style: 'Gambit',
    summary: 'Give away TWO pawns by Move 4 to unleash twin sniper Bishops cutting straight across Black’s entire board.',
    keyIdea: 'Play d4, c3, Bc4, Bxb2 — rapid development and crushing diagonal pressure.',
    xpReward: 55,
    diamondReward: 45,
    steps: [
      { uci: 'e2e4', note: 'Open e4.' },
      { uci: 'e7e5', note: 'Black mirrors.' },
      { uci: 'd2d4', note: 'Center Game — strike immediately.' },
      { uci: 'e5d4', note: 'Black captures.' },
      { uci: 'c2c3', note: 'Danish Gambit! Offer a pawn for blazing speed.' },
      { uci: 'd4c3', note: 'Black accepts.' },
      { uci: 'f1c4', note: 'Offer a SECOND pawn! Aim straight at f7.' },
      { uci: 'c3b2', note: 'Black gets greedy and takes b2.' },
      { uci: 'c1b2', note: 'Twin laser Bishops! Both diagonals aim directly at Black’s Kingside!' },
    ],
  },
  {
    id: 'smith-morra',
    eco: 'B21',
    name: 'Smith-Morra Gambit',
    side: 'w',
    style: 'Gambit',
    summary: 'Shred the Sicilian Defense in blitz! Sacrifice the c-pawn for open files, rapid Knights, and f7 tactics.',
    keyIdea: 'After 1.e4 c5 2.d4 cxd4 3.c3 dxc3 4.Nxc3, flood the center with Nf3 + Bc4 + O-O.',
    xpReward: 55,
    diamondReward: 45,
    steps: [
      { uci: 'e2e4', note: 'Open e4.' },
      { uci: 'c7c5', note: 'Black plays the Sicilian Defense.' },
      { uci: 'd2d4', note: 'Challenge c5 immediately.' },
      { uci: 'c5d4', note: 'Black captures.' },
      { uci: 'c2c3', note: 'Smith-Morra Gambit! Offer the c-pawn to blast open the board.' },
      { uci: 'd4c3', note: 'Black accepts the gambit.' },
      { uci: 'b1c3', note: 'Develop the Knight for free with open c- and d-files!' },
      { uci: 'b8c6', note: 'Black develops.' },
      { uci: 'g1f3', note: 'Control d4 and e5.' },
      { uci: 'd7d6', note: 'Black shores up e5.' },
      { uci: 'f1c4', note: 'Target f7! Castle next and bring both Rooks into the open center.' },
    ],
  },
  {
    id: 'rousseau-gambit',
    eco: 'C50',
    name: 'Rousseau Gambit',
    side: 'b',
    style: 'Gambit',
    summary: 'A sneaky reverse King’s Gambit against the Italian Game — catch e4 players completely off guard!',
    keyIdea: 'Strike 3...f5! to shatter White’s center and open the f-file for your Rook.',
    xpReward: 55,
    diamondReward: 45,
    steps: [
      { uci: 'e2e4', note: 'White opens e4.' },
      { uci: 'e7e5', note: 'Match in the center.' },
      { uci: 'g1f3', note: 'White attacks e5.' },
      { uci: 'b8c6', note: 'Defend e5.' },
      { uci: 'f1c4', note: 'White plays the Italian Game.' },
      { uci: 'f7f5', note: 'Rousseau Gambit! Strike White’s center immediately with the f-pawn!' },
      { uci: 'd2d3', note: 'White declines and reinforces e4.' },
      { uci: 'g8f6', note: 'Develop naturally and prepare to castle onto the open f-file.' },
      { uci: 'b1c3', note: 'White develops.' },
      { uci: 'f8b4', note: 'Pin the c3 Knight and take over the initiative!' },
    ],
  },
  {
    id: 'evans-gambit',
    eco: 'C51',
    name: 'Evans Gambit',
    side: 'w',
    style: 'Gambit',
    summary: 'Paul Morphy’s favorite fireworks! Sacrifice the b4 pawn to deflect Black’s Bishop and build a monstrous center.',
    keyIdea: 'Play 4.b4! Bxb4 5.c3 Ba5 6.d4 to seize the center and attack relentlessly.',
    xpReward: 60,
    diamondReward: 50,
    steps: [
      { uci: 'e2e4', note: 'Open e4.' },
      { uci: 'e7e5', note: 'Black mirrors.' },
      { uci: 'g1f3', note: 'Attack e5.' },
      { uci: 'b8c6', note: 'Black defends e5.' },
      { uci: 'f1c4', note: 'Italian Bishop.' },
      { uci: 'f8c5', note: 'Black mirrors with Bc5.' },
      { uci: 'b2b4', note: 'EVANS GAMBIT! Deflect Black’s Bishop off the a7–g1 diagonal!' },
      { uci: 'c5b4', note: 'Black accepts the b-pawn.' },
      { uci: 'c2c3', note: 'Gain a free tempo kicking the Bishop while preparing d4!' },
      { uci: 'b4a5', note: 'Black retreats to a5.' },
      { uci: 'd2d4', note: 'Blast open the center while Black’s King is still stuck on e8!' },
    ],
  },
];

const MASTERED_KEY = 'arcade-chess:mastered-openings:v1';
const EQUIPPED_OPENING_KEY = 'arcade-chess:equipped-opening:v1';

export function getOpeningById(id: string | null | undefined): OpeningLesson | null {
  if (!id) return null;
  return OPENING_LESSONS.find((o) => o.id === id) ?? null;
}

export function loadEquippedOpeningId(owner: Owner): string | null {
  try {
    const raw = window.localStorage.getItem(playerKey(EQUIPPED_OPENING_KEY, owner));
    if (!raw) return null;
    return OPENING_LESSONS.some((o) => o.id === raw) ? raw : null;
  } catch {
    return null;
  }
}

const PIECE_WORD: Record<PieceType, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

/**
 * Turns a chess.js move into spoken notation dictation so players learn both
 * SAN (e.g. "Nc6", "Bxf7+") and square coordinates without board arrows.
 */
export function describeMoveNotation(move: {
  san: string;
  piece: PieceType;
  to: string;
  captured?: string;
}): string {
  if (move.san.startsWith('O-O-O')) return 'Castle queenside';
  if (move.san.startsWith('O-O')) return 'Castle kingside';
  const pieceWord = PIECE_WORD[move.piece];
  const action = move.captured ? 'takes' : 'to';
  const suffix = move.san.endsWith('#')
    ? ' — checkmate!'
    : move.san.endsWith('+')
      ? ' (check)'
      : '';
  return `${pieceWord} ${action} ${move.to}${suffix}`;
}

export function saveEquippedOpeningId(id: string | null, owner: Owner): void {
  try {
    if (!id) window.localStorage.removeItem(playerKey(EQUIPPED_OPENING_KEY, owner));
    else window.localStorage.setItem(playerKey(EQUIPPED_OPENING_KEY, owner), id);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMasteredOpenings(owner: Owner): string[] {
  try {
    const raw = window.localStorage.getItem(playerKey(MASTERED_KEY, owner));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveMasteredOpenings(ids: string[], owner: Owner): void {
  try {
    window.localStorage.setItem(playerKey(MASTERED_KEY, owner), JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // Ignore storage quota errors
  }
}
