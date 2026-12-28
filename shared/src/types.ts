export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type BoardThemeId = 'emerald' | 'midnight' | 'sandstone' | 'obsidian';
export type TrailFxId = 'cloud' | 'gold' | 'frost';
export type PennantFrameId = 'classic' | 'champion';
export type CursorStyleId =
  | 'arcade-glove'
  | 'royal-gauntlet'
  | 'ink-quill'
  | 'star-wand'
  | 'system';

export type FileChar = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
export type RankChar = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
export type Square = `${FileChar}${RankChar}`;

export type GameMode = 'solo' | 'bot' | 'friend';

export type GameEndReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold'
  | 'insufficient'
  | 'fifty-move'
  | 'draw-agreement'
  | 'resignation'
  | 'timeout';

export interface GameResult {
  winner: PieceColor | 'draw';
  reason: GameEndReason;
}

export interface MoveRecord {
  ply: number;
  moveNumber: number;
  color: PieceColor;
  from: Square;
  to: Square;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PromotionPiece;
  san: string;
  flags: string;
  fenAfter: string;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastle: 'kingside' | 'queenside' | null;
  isEnPassant: boolean;
}

export interface CapturedSummary {
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  /** Positive means White leads in material; negative means Black leads. */
  materialDiff: number;
}

export interface PendingPromotion {
  from: Square;
  to: Square;
  color: PieceColor;
}

export interface UserPreferences {
  nickname: string;
  champion?: number;
  pieceSet: string;
  boardTheme?: BoardThemeId;
  trailFx?: TrailFxId;
  pennantFrame?: PennantFrameId;
  cursorStyle?: CursorStyleId;
  soundEnabled: boolean;
  reducedFx: boolean;
  autoFlipSolo: boolean;
}

export type FxEvent =
  | { type: 'move'; from: Square; to: Square; piece: PieceType; color: PieceColor }
  | {
      type: 'capture';
      from: Square;
      to: Square;
      piece: PieceType;
      captured: PieceType;
      color: PieceColor;
    }
  | { type: 'check'; kingSquare: Square; attackerColor: PieceColor }
  | { type: 'castle'; side: 'kingside' | 'queenside'; color: PieceColor; kingTo: Square }
  | { type: 'enPassant'; from: Square; to: Square; color: PieceColor }
  | { type: 'promotion'; square: Square; promotedTo: PromotionPiece; color: PieceColor }
  | { type: 'fork'; square: Square; targets: Square[]; color: PieceColor }
  | {
      type: 'checkmate';
      winner: PieceColor;
      loserKingSquare: Square;
      attackerSquare: Square;
      attackerPiece: PieceType;
    }
  | { type: 'emote'; emoteId: string; sender: PieceColor };

export interface MatchOptions {
  mode: GameMode;
  seconds: 0 | 60 | 180 | 300;
  series: boolean;
  escalating?: boolean;
  difficulty: 'Easy' | 'Medium' | 'Hard';
}

export type ConnectionQuality = 'good' | 'fair' | 'poor' | 'offline';

export interface ActionAck {
  ok: boolean;
  reason?: string;
  seq?: number;
}

export type Seat = 0 | 1;
export interface RoomMove {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
  expectedPly?: number;
  clientLagMs?: number;
}
export interface RoomState {
  code: string;
  names: string[];
  champions: number[];
  playerIds?: string[];
  ratings?: number[];
  matchId: number;
  options: MatchOptions;
  moves: RoomMove[];
  round: number;
  wins: [number, number];
  clocks: [number, number];
  result: GameResult | null;
  drawOffer: Seat | null;
  ready: boolean[];
  away: Seat | null;
  spectators?: number;
  seq?: number;
  serverTime?: number;
}

export interface AccountProfile {
  id: string;
  nickname: string;
  champion: number;
  rating: number;
  level: number;
  xp: number;
  coins: number;
  gems: number;
  wins: number;
  losses: number;
  draws: number;
  winStreak: number;
  bestStreak: number;
  ownedIds: string[];
  updatedAt: number;
}

export interface LeaderboardEntry {
  rank: number;
  id: string;
  nickname: string;
  champion: number;
  rating: number;
  tier: string;
  level: number;
  wins: number;
  losses: number;
  draws: number;
  winStreak: number;
  isSeed?: boolean;
}

export interface QueueStatus {
  queued: boolean;
  seconds: 0 | 60 | 180 | 300;
  series: boolean;
  escalating?: boolean;
  waitingCount: number;
  startedAt?: number;
}
