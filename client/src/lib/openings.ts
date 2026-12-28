export interface OpeningMatch {
  eco: string;
  name: string;
  isGambit?: boolean;
  plyMatched: number;
}

interface OpeningDef {
  eco: string;
  name: string;
  moves: string;
  isGambit?: boolean;
}

// Curated ECO Opening Book (~80 iconic openings & gambits), longest SAN prefix wins.
const OPENING_BOOK: readonly OpeningDef[] = [
  // Open Games (1. e4 e5)
  { eco: 'C20', name: "King's Pawn Game", moves: 'e4 e5' },
  { eco: 'C21', name: 'Center Game', moves: 'e4 e5 d4 exd4' },
  { eco: 'C21', name: 'Danish Gambit', moves: 'e4 e5 d4 exd4 c3', isGambit: true },
  { eco: 'C23', name: "Bishop's Opening", moves: 'e4 e5 Bc4' },
  { eco: 'C20', name: "Wayward Queen Attack", moves: 'e4 e5 Qh5' },
  { eco: 'C20', name: "Scholar's Mate Setup", moves: 'e4 e5 Bc4 Nc6 Qh5' },
  { eco: 'C25', name: 'Vienna Game', moves: 'e4 e5 Nc3' },
  { eco: 'C29', name: 'Vienna Gambit', moves: 'e4 e5 Nc3 Nf6 f4', isGambit: true },
  { eco: 'C30', name: "King's Gambit", moves: 'e4 e5 f4', isGambit: true },
  { eco: 'C33', name: "King's Gambit Accepted", moves: 'e4 e5 f4 exf4', isGambit: true },
  { eco: 'C31', name: 'Falkbeer Countergambit', moves: 'e4 e5 f4 d5', isGambit: true },
  { eco: 'C40', name: "King's Knight Opening", moves: 'e4 e5 Nf3' },
  { eco: 'C41', name: 'Philidor Defense', moves: 'e4 e5 Nf3 d6' },
  { eco: 'C42', name: "Petrov's Defense", moves: 'e4 e5 Nf3 Nf6' },
  { eco: 'C42', name: 'Stafford Gambit', moves: 'e4 e5 Nf3 Nf6 Nxe5 Nc6', isGambit: true },
  { eco: 'C44', name: 'Scotch Game', moves: 'e4 e5 Nf3 Nc6 d4' },
  { eco: 'C44', name: 'Scotch Gambit', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Bc4', isGambit: true },
  { eco: 'C46', name: 'Three Knights Opening', moves: 'e4 e5 Nf3 Nc6 Nc3' },
  { eco: 'C47', name: 'Four Knights Game', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6' },
  { eco: 'C50', name: 'Italian Game', moves: 'e4 e5 Nf3 Nc6 Bc4' },
  { eco: 'C50', name: 'Giuoco Piano', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5' },
  { eco: 'C51', name: 'Evans Gambit', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4', isGambit: true },
  { eco: 'C55', name: 'Two Knights Defense', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6' },
  { eco: 'C57', name: 'Fried Liver Attack', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', isGambit: true },
  { eco: 'C60', name: 'Ruy Lopez', moves: 'e4 e5 Nf3 Nc6 Bb5' },
  { eco: 'C65', name: 'Ruy Lopez · Berlin Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6' },
  { eco: 'C70', name: 'Ruy Lopez · Morphy Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 a6' },
  { eco: 'C80', name: 'Ruy Lopez · Open', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4' },

  // Semi-Open Games (1. e4 ...)
  { eco: 'B20', name: 'Sicilian Defense', moves: 'e4 c5' },
  { eco: 'B21', name: 'Smith-Morra Gambit', moves: 'e4 c5 d4 cxd4 c3', isGambit: true },
  { eco: 'B22', name: 'Sicilian Alapin', moves: 'e4 c5 c3' },
  { eco: 'B23', name: 'Closed Sicilian', moves: 'e4 c5 Nc3' },
  { eco: 'B30', name: 'Sicilian Rossolimo', moves: 'e4 c5 Nf3 Nc6 Bb5' },
  { eco: 'B50', name: 'Open Sicilian', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4' },
  { eco: 'B70', name: 'Sicilian Dragon', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6' },
  { eco: 'B90', name: 'Sicilian Najdorf', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6' },
  { eco: 'C00', name: 'French Defense', moves: 'e4 e6' },
  { eco: 'C01', name: 'French · Exchange', moves: 'e4 e6 d4 d5 exd5 exd5' },
  { eco: 'C02', name: 'French · Advance', moves: 'e4 e6 d4 d5 e5' },
  { eco: 'C11', name: 'French · Classical', moves: 'e4 e6 d4 d5 Nc3 Nf6' },
  { eco: 'C15', name: 'French · Winawer', moves: 'e4 e6 d4 d5 Nc3 Bb4' },
  { eco: 'B10', name: 'Caro-Kann Defense', moves: 'e4 c6' },
  { eco: 'B12', name: 'Caro-Kann · Advance', moves: 'e4 c6 d4 d5 e5' },
  { eco: 'B13', name: 'Caro-Kann · Exchange', moves: 'e4 c6 d4 d5 exd5 cxd5' },
  { eco: 'B18', name: 'Caro-Kann · Classical', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5' },
  { eco: 'B01', name: 'Scandinavian Defense', moves: 'e4 d5' },
  { eco: 'B02', name: "Alekhine's Defense", moves: 'e4 Nf6' },
  { eco: 'B06', name: 'Modern Defense', moves: 'e4 g6' },
  { eco: 'B07', name: 'Pirc Defense', moves: 'e4 d6 d4 Nf6' },

  // Closed & Queen's Pawn Games (1. d4)
  { eco: 'D00', name: "Queen's Pawn Game", moves: 'd4 d5' },
  { eco: 'D02', name: 'London System', moves: 'd4 d5 Nf3 Nf6 Bf4' },
  { eco: 'D00', name: 'London System', moves: 'd4 d5 Bf4' },
  { eco: 'D00', name: 'London System', moves: 'd4 Nf6 Bf4' },
  { eco: 'D01', name: 'Jobava London', moves: 'd4 d5 Nc3 Nf6 Bf4' },
  { eco: 'D06', name: "Queen's Gambit", moves: 'd4 d5 c4', isGambit: true },
  { eco: 'D20', name: "Queen's Gambit Accepted", moves: 'd4 d5 c4 dxc4', isGambit: true },
  { eco: 'D30', name: "Queen's Gambit Declined", moves: 'd4 d5 c4 e6' },
  { eco: 'D10', name: 'Slav Defense', moves: 'd4 d5 c4 c6' },
  { eco: 'D08', name: 'Albin Countergambit', moves: 'd4 d5 c4 e5', isGambit: true },
  { eco: 'A40', name: 'Englund Gambit', moves: 'd4 e5', isGambit: true },
  { eco: 'A45', name: 'Trompowsky Attack', moves: 'd4 Nf6 Bg5' },
  { eco: 'E00', name: 'Catalan Opening', moves: 'd4 Nf6 c4 e6 g3' },
  { eco: 'E20', name: 'Nimzo-Indian Defense', moves: 'd4 Nf6 c4 e6 Nc3 Bb4' },
  { eco: 'E12', name: "Queen's Indian Defense", moves: 'd4 Nf6 c4 e6 Nf3 b6' },
  { eco: 'E60', name: "King's Indian Defense", moves: 'd4 Nf6 c4 g6' },
  { eco: 'D80', name: 'Grünfeld Defense', moves: 'd4 Nf6 c4 g6 Nc3 d5' },
  { eco: 'A57', name: 'Benko Gambit', moves: 'd4 Nf6 c4 c5 d5 b5', isGambit: true },
  { eco: 'A60', name: 'Benoni Defense', moves: 'd4 Nf6 c4 c5 d5' },
  { eco: 'A51', name: 'Budapest Gambit', moves: 'd4 Nf6 c4 e5', isGambit: true },
  { eco: 'A80', name: 'Dutch Defense', moves: 'd4 f5' },

  // Flank Openings
  { eco: 'A10', name: 'English Opening', moves: 'c4' },
  { eco: 'A20', name: 'English · Reversed Sicilian', moves: 'c4 e5' },
  { eco: 'A30', name: 'English · Symmetrical', moves: 'c4 c5' },
  { eco: 'A04', name: 'Réti Opening', moves: 'Nf3' },
  { eco: 'A09', name: 'Réti Gambit', moves: 'Nf3 d5 c4', isGambit: true },
  { eco: 'A02', name: "Bird's Opening", moves: 'f4' },
  { eco: 'A01', name: "Nimzo-Larsen Attack", moves: 'b3' },
  { eco: 'A00', name: "King's Fianchetto", moves: 'g3' },
  { eco: 'A00', name: "Fool's Mate", moves: 'f3 e5 g4 Qh4#' },
];

const PARSED_BOOK = OPENING_BOOK.map((entry) => ({
  ...entry,
  tokens: entry.moves.split(' '),
})).sort((a, b) => b.tokens.length - a.tokens.length);

/**
 * Matches the longest known ECO opening from a sequence of SAN moves.
 */
export function detectOpening(sans: readonly string[]): OpeningMatch | null {
  if (sans.length === 0) return null;
  const clean = sans.map((s) => s.replace(/[+#!?]+$/, ''));

  for (const entry of PARSED_BOOK) {
    if (entry.tokens.length > clean.length) continue;
    let matched = true;
    for (let i = 0; i < entry.tokens.length; i++) {
      const target = entry.tokens[i].replace(/[+#!?]+$/, '');
      if (clean[i] !== target) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return {
        eco: entry.eco,
        name: entry.name,
        isGambit: entry.isGambit,
        plyMatched: entry.tokens.length,
      };
    }
  }
  return null;
}
