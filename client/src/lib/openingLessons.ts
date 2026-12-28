import type { PieceColor } from '@arcade-chess/shared';

export interface OpeningStepNote {
  /** UCI move (e.g. 'e2e4') */
  uci: string;
  /** Short tactical explanation shown by the Opening Coach */
  note: string;
}

export interface OpeningLesson {
  id: string;
  eco: string;
  name: string;
  side: PieceColor;
  style: 'Classical' | 'Gambit' | 'Solid' | 'Aggressive';
  summary: string;
  keyIdea: string;
  xpReward: number;
  coinsReward: number;
  /** Alternating moves starting from Move 1 White; player plays moves matching `side` */
  steps: readonly OpeningStepNote[];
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
    coinsReward: 35,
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
    coinsReward: 40,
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
    coinsReward: 35,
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
    coinsReward: 35,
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
    coinsReward: 45,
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
    coinsReward: 45,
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
    coinsReward: 45,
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
    coinsReward: 35,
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
    coinsReward: 35,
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
    coinsReward: 40,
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
    coinsReward: 35,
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
    coinsReward: 45,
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
];

const MASTERED_KEY = 'arcade-chess:mastered-openings:v1';

export function loadMasteredOpenings(): string[] {
  try {
    const raw = window.localStorage.getItem(MASTERED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveMasteredOpenings(ids: string[]): void {
  try {
    window.localStorage.setItem(MASTERED_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // Ignore storage quota errors
  }
}
