import type { QuestId } from './quests.js';

export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type BoardThemeId = 'ivory' | 'emerald' | 'midnight' | 'sandstone' | 'obsidian';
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
  | 'forfeit'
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
  volume?: number;
  reducedFx: boolean;
  liveEngineGrading?: boolean;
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

export type BotDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Master' | 'Grandmaster';

/** Practice ratings shared by the lobby and the isolated bot Elo pool. */
export const KING_RATINGS: Record<BotDifficulty, number> = {
  Easy: 400,
  Medium: 900,
  Hard: 1400,
  Master: 1800,
  Grandmaster: 2200,
};

export interface MatchOptions {
  mode: GameMode;
  seconds: 0 | 60 | 180 | 300 | 600;
  /** Optional Fischer increment in seconds added to the mover's clock after each move. */
  increment?: 0 | 2 | 3 | 5;
  series: boolean;
  escalating?: boolean;
  rated?: boolean;
  difficulty: BotDifficulty;
  /** Concrete Round 1 color for Seat 0 (human player vs Bot, or host of a Friend Room). Defaults to 'w'. */
  playerColor?: PieceColor;
}

export type UserKind = 'guest' | 'registered';
export type UserPlan = 'free' | 'pro';
export type RatingPool = 'pvp' | 'bullet' | 'blitz' | 'series' | 'bot';

export const MIN_RATING = 0;
export const DEFAULT_RATING = 400;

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
  playerKinds?: UserKind[];
  ratings?: number[];
  rewards?: [RewardReceipt | null, RewardReceipt | null];
  settlement?: 'retrying' | 'failed';
  ratingDeltas?: [number, number] | null;
  rated?: boolean;
  matchId: number;
  firstWinner?: Seat;
  options: MatchOptions;
  moves: RoomMove[];
  round: number;
  wins: [number, number];
  clocks: [number, number];
  result: GameResult | null;
  drawOffer: Seat | null;
  drawOfferId?: number;
  drawDeclined?: { offerId: number; by: Seat };
  ready: boolean[];
  away: Seat | null;
  forfeitAt?: number;
  /** Server restart grace period. No clock or forfeit until all seats return. */
  recoveryUntil?: number;
  spectators?: number;
  seq?: number;
  serverTime?: number;
}

export interface PoolRatingSummary {
  elo: number;
  peakElo: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface AccountProfile {
  id: string;
  kind: UserKind;
  username: string | null;
  email?: string | null;
  nickname: string;
  champion: number;
  plan: UserPlan;
  planExpiresAt?: number | null;
  rating: number;
  peakRating: number;
  gamesPlayed: number;
  provisional: boolean;
  tier: string;
  botRating: number;
  poolRatings?: {
    bullet?: PoolRatingSummary;
    blitz?: PoolRatingSummary;
    series?: PoolRatingSummary;
    bot?: PoolRatingSummary;
  };
  level: number;
  xp: number;
  diamonds: number;
  botWinStreak: number;
  wins: number;
  losses: number;
  draws: number;
  winStreak: number;
  bestStreak: number;
  ownedIds: string[];
  createdAt?: number;
  updatedAt: number;
}

export interface AuthCapabilities {
  billingEnabled: boolean;
  isGuest: boolean;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  account: AccountProfile | null;
  capabilities: AuthCapabilities;
}

export interface LeaderboardEntry {
  rank: number;
  id: string;
  kind?: UserKind;
  username?: string | null;
  nickname: string;
  champion: number;
  rating: number;
  tier: string;
  level: number;
  wins: number;
  losses: number;
  draws: number;
  gamesPlayed?: number;
  provisional?: boolean;
  winStreak: number;
  isSeed?: boolean;
}

export interface MatchSummary {
  id: string;
  pool: string;
  /** True only for a game that applied a rating result. */
  rated: boolean;
  /** Present for every game in a rated series, including draws and earlier rounds. */
  ratedSeriesRound?: number;
  whiteId: string | null;
  blackId: string | null;
  whiteName: string;
  blackName: string;
  winner: 'w' | 'b' | 'draw';
  reason: string;
  plyCount: number;
  whiteEloBefore: number | null;
  whiteEloAfter: number | null;
  blackEloBefore: number | null;
  blackEloAfter: number | null;
  finishedAt: number;
}

export interface QueueStatus {
  queued: boolean;
  rated?: boolean;
  seconds: MatchOptions['seconds'];
  increment?: MatchOptions['increment'];
  series: boolean;
  escalating?: boolean;
  waitingCount: number;
  startedAt?: number;
}

export interface LiveRoomSummary {
  code: string;
  names: [string, string];
  champions: [number, number];
  ratings?: [number, number];
  rated: boolean;
  seconds: MatchOptions['seconds'];
  increment?: MatchOptions['increment'];
  series: boolean;
  round: number;
  wins: [number, number];
  plyCount: number;
  spectators: number;
}

export type FriendPresenceStatus = 'online' | 'in-match' | 'offline';

export interface FriendEntry {
  id: string;
  username: string | null;
  nickname: string;
  champion: number;
  rating: number;
  tier: string;
  level: number;
  status: FriendPresenceStatus;
  activeRoomCode?: string | null;
}

export interface FriendRequestEntry {
  id: string;
  direction: 'incoming' | 'outgoing';
  username: string | null;
  nickname: string;
  champion: number;
  rating: number;
  tier: string;
  createdAt: number;
}

export interface FriendsOverview {
  friends: FriendEntry[];
  incoming: FriendRequestEntry[];
  outgoing: FriendRequestEntry[];
}

export interface FriendChallenge {
  id: string;
  fromUserId: string;
  fromUsername: string | null;
  fromNickname: string;
  fromChampion: number;
  fromRating: number;
  toUserId: string;
  roomCode: string;
  options: MatchOptions;
  createdAt: number;
  expiresAt: number;
}

export interface PresenceSnapshot {
  online: number;
  playing: number;
  queued: number;
  activeMatches: number;
  pendingFriendRequests: number;
  incomingChallenges: FriendChallenge[];
  updatedAt: number;
}

export type FriendshipStatus = 'none' | 'friends' | 'outgoing' | 'incoming' | 'self';

export interface PlayerSearchResult {
  id: string;
  username: string | null;
  nickname: string;
  champion: number;
  rating: number;
  tier: string;
  level: number;
  wins: number;
  losses: number;
  draws: number;
  status: FriendPresenceStatus;
  friendship: FriendshipStatus;
  isSeed?: boolean;
}

export const QUICK_CALLOUTS = [
  'Good luck!',
  'Nice move!',
  'Rematch?',
  'Good game!',
] as const;

export type QuickCalloutText = (typeof QUICK_CALLOUTS)[number];

export interface HeadToHeadSummary {
  wins: number;
  losses: number;
  draws: number;
  total: number;
}

export interface LiveFriendRequestPush {
  fromUserId: string;
  fromUsername: string | null;
  fromNickname: string;
  fromChampion: number;
  fromRating: number;
  createdAt: number;
}

export interface AchievementUnlockPush {
  id: string;
  title: string;
  description: string;
  icon: PlayerAchievement['icon'];
  tier: PlayerAchievement['tier'];
  rewardDiamonds: number;
  rewardXp: number;
  unlockedAt: number;
}

export interface RewardReceipt {
  id: string;
  xp: number;
  diamonds: number;
}

export interface RushAttempt {
  id: string;
  serverNow: number;
  deadline: number;
  order: number[];
}

export interface UserProgressSync {
  serverNow: number;
  nextResetAt: number;
  claimedQuests: QuestId[];
  solvedPuzzles: string[];
  puzzleStreak: number;
  puzzleRushBest: number;
  trapMastery: Record<string, number>;
  questProgress: Record<string, number>;
  questDateKey: string;
  boardTheme?: BoardThemeId;
  pieceSet?: string;
  equippedOpeningId?: string | null;
  updatedAt: number;
}

export interface PuzzleLeaderboardEntry {
  rank: number;
  id: string;
  username: string | null;
  nickname: string;
  champion: number;
  puzzleRushBest: number;
  puzzlesSolved: number;
  puzzleStreak: number;
  isSeed?: boolean;
}

export interface PlayerAchievement {
  id: string;
  title: string;
  description: string;
  icon: 'trophy' | 'flame' | 'crown' | 'swords' | 'shield' | 'star';
  unlocked: boolean;
  progress: number;
  target: number;
  tier: 'bronze' | 'silver' | 'gold' | 'diamond';
  unlockedAt?: number | null;
  rewardDiamonds?: number;
  rewardXp?: number;
}

export interface PublicPlayerProfile {
  id: string;
  kind: UserKind;
  username: string | null;
  nickname: string;
  champion: number;
  rating: number;
  peakRating: number;
  gamesPlayed: number;
  provisional: boolean;
  tier: string;
  botRating: number;
  poolRatings: {
    bullet?: PoolRatingSummary;
    blitz?: PoolRatingSummary;
    series?: PoolRatingSummary;
    bot?: PoolRatingSummary;
  };
  level: number;
  wins: number;
  losses: number;
  draws: number;
  winStreak: number;
  bestStreak: number;
  createdAt: number;
  status: FriendPresenceStatus;
  activeRoomCode?: string | null;
  friendship: FriendshipStatus;
  headToHead?: HeadToHeadSummary | null;
  isSeed?: boolean;
  recentMatches: MatchSummary[];
  achievements: PlayerAchievement[];
}

export type PuzzleGoal =
  | {
      kind: 'capture';
      /** Target opponent piece type to win (e.g. 'q' for Queen, 'r' for Rook, 'b'/'n' for Minor). */
      targetPiece: 'q' | 'r' | 'b' | 'n';
      /** Minimum net material gain (in pawn units, e.g. Q=9, R=5, B/N=3, P=1) so equal trades don't cheese the goal. */
      minNetGain: number;
      /** Maximum number of player moves allowed to achieve the objective. */
      maxMoves: number;
    }
  | {
      kind: 'checkmate';
      maxMoves: number;
    }
  | {
      kind: 'promote';
      /** Require the promoted piece to survive (not immediately lost for nothing on the next ply). */
      mustSurvive?: boolean;
      maxMoves: number;
    };

export type PuzzleGoalStatus = 'in_progress' | 'solved' | 'out_of_moves' | 'failed';
