import { useState } from 'react';
import {
  DEFAULT_RATING,
  getPieceAssetPath,
  ratingToTier,
  type GameEndReason,
  type GameResult,
  type MoveRecord,
  type PieceColor,
  type PieceType,
} from '@arcade-chess/shared';
import {
  ArrowRight,
  BarChart3,
  Check,
  Copy,
  Eye,
  Home,
  RotateCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import { AnimatedEmote } from './AnimatedEmote';
import { GoldCoinIcon } from './ArcadeIcons';
import { Dialog } from './NavOverlays';
import { RankBadge } from './RankBadge';
import { LevelBar } from './TopNavBar';
import './GameOverModal.css';

const REASON_LABELS: Record<GameEndReason, string> = {
  checkmate: 'CHECKMATE',
  stalemate: 'STALEMATE',
  threefold: 'THREEFOLD REPETITION',
  insufficient: 'INSUFFICIENT MATERIAL',
  'fifty-move': '50-MOVE DRAW',
  'draw-agreement': 'MUTUAL DRAW',
  resignation: 'RESIGNATION',
  forfeit: 'SERIES FORFEIT',
  timeout: 'TIME EXPIRED',
};

interface Props {
  result: GameResult;
  player: PieceColor;
  moves: MoveRecord[];
  profile: ArcadeProfile;
  pieceSet?: string;
  xp: number;
  name: string;
  rival: string;
  score: string;
  eloDelta?: number | null;
  rated?: boolean;
  reconnectMessage?: string;
  isGuest?: boolean;
  ratingAfter?: number | null;
  complete: boolean;
  ready?: boolean;
  requested?: boolean;
  onContinue: () => void;
  onHome: () => void;
  onView: () => void;
  onReview?: () => void;
  onCopyPgn?: () => void;
  onSaveAccount?: () => void;
}

export function GameOverModal({
  result,
  player,
  moves,
  profile,
  pieceSet = 'cburnett',
  xp,
  name,
  rival,
  score,
  eloDelta,
  rated,
  reconnectMessage,
  isGuest = false,
  ratingAfter,
  complete,
  ready,
  requested,
  onContinue,
  onHome,
  onView,
  onReview,
  onCopyPgn,
  onSaveAccount,
}: Props) {
  const [copiedPgn, setCopiedPgn] = useState(false);
  const draw = result.winner === 'draw';
  const won = result.winner === player;
  const forfeited = result.reason === 'forfeit';
  const rankChanged =
    rated &&
    complete &&
    ratingAfter != null &&
    eloDelta != null &&
    ratingToTier(ratingAfter) !== ratingToTier(ratingAfter - eloDelta);
  const title = draw
    ? 'Game drawn'
    : (won ? name : rival) + (forfeited ? ' wins the series!' : ' wins!');
  const counts: Record<PieceType, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  for (const move of moves) if (move.captured && move.color === player) counts[move.piece]++;
  const [mvpPiece, mvpCaps] = (Object.entries(counts) as [PieceType, number][]).sort(
    (a, b) => b[1] - a[1],
  )[0];
  const pieceNames: Record<PieceType, string> = {
    p: 'Pawn',
    n: 'Knight',
    b: 'Bishop',
    r: 'Rook',
    q: 'Queen',
    k: 'King',
  };
  const count = Math.ceil(moves.length / 2);
  const captures = moves.filter((m) => m.captured).length;
  const coinsEarned = draw ? 45 : won ? 85 : 30;
  const verdictEmote = ARCADE_EMOTES[draw ? 5 : won ? 4 : 1];
  const hasReview = Boolean(onReview && moves.length > 0);
  const hasCopy = Boolean(onCopyPgn && moves.length > 0);

  return (
    <Dialog title={title} onClose={onView} hideHeader className="dialog-trophy">
      <div className="trophy-card">
        {/* Compact Horizontal Hero: Mascot + Headline + Close */}
        <header className="trophy-hero">
          <span className={'trophy-mascot' + (won ? ' win' : draw ? ' draw' : ' loss')}>
            <AnimatedEmote emote={verdictEmote} size="bubble" decorative />
          </span>
          <div className="trophy-hero-copy">
            <h2>{title}</h2>
            <p className="trophy-sub">
              {REASON_LABELS[result.reason].toLowerCase().replace(/^./, (s) => s.toUpperCase())}
              {score && ` · ${score} series`}
              {rated === false && ' · Normal'}
              {rated && !complete && ' · Elo after series'}
              {rated && complete && (eloDelta == null ? ' · No Elo change' : ' · Rated')}
            </p>
          </div>
          <button type="button" className="sheet-close" onClick={onView} aria-label="Close">
            <X />
          </button>
        </header>

        {/* Unified Rewards & Level Well */}
        <div className="trophy-rewards">
          <div className="trophy-rewards-top">
            <span className="trophy-mvp-pill">
              {!forfeited && mvpCaps > 0 && (
                <img
                  src={getPieceAssetPath(player, mvpPiece, pieceSet)}
                  alt=""
                  draggable={false}
                />
              )}
              <b>{forfeited ? 'Series result' : mvpCaps ? `MVP · ${pieceNames[mvpPiece]}` : 'Match rewards'}</b>
            </span>
            <span className="trophy-badges">
              {typeof eloDelta === 'number' && (
                <b className={'elo-delta ' + (eloDelta === 0 ? '' : eloDelta > 0 ? 'up' : 'down')}>
                  {score && 'Series '}
                  {eloDelta > 0 ? `+${eloDelta}` : eloDelta} Elo
                </b>
              )}
              {xp > 0 && <strong className="trophy-xp-pill">+{xp} XP</strong>}
              {xp > 0 && (
                <span className="trophy-coin-pill">
                  <GoldCoinIcon />+{coinsEarned}
                </span>
              )}
            </span>
          </div>

          {rankChanged && (
            <div className="rank-reward trophy-rank-row">
              <RankBadge rating={ratingAfter} size={42} />
              <div>
                <small>{eloDelta > 0 ? 'Rank up!' : 'New rank'}</small>
                <b>
                  {ratingToTier(ratingAfter)} · {ratingAfter} Elo
                </b>
              </div>
            </div>
          )}

          <LevelBar profile={profile} />

          <div className="trophy-stats-line">
            {forfeited
              ? `${won ? rival : name} left before the series ended.`
              : `${count} ${count === 1 ? 'move' : 'moves'} · ${captures} ${captures === 1 ? 'capture' : 'captures'}`}
          </div>
        </div>

        {/* Slim 1-Line Gold Guest Save Banner */}
        {isGuest && onSaveAccount && (
          <button type="button" className="trophy-guest-bar" onClick={onSaveAccount}>
            <span className="trophy-guest-left">
              <ShieldCheck />
              <span>Save {ratingAfter ?? DEFAULT_RATING} Elo &amp; rewards</span>
            </span>
            <b>Create Free</b>
          </button>
        )}

        {(reconnectMessage || requested) && (
          <p className="trophy-status-note" role="status">
            {reconnectMessage || `${rival} is ready to play.`}
          </p>
        )}

        {/* Compact 2-Row Action Dock */}
        <div className="trophy-actions">
          <div className={'trophy-primary-row' + (!forfeited && hasReview ? ' split' : '')}>
            {!forfeited && (
              <button
                type="button"
                className="primary"
                disabled={ready || !!reconnectMessage}
                onClick={onContinue}
              >
                {ready ? (
                  'Waiting for friend…'
                ) : complete ? (
                  <>
                    <RotateCw />
                    Rematch
                  </>
                ) : (
                  <>
                    Next round
                    <ArrowRight />
                  </>
                )}
              </button>
            )}
            {hasReview && (
              <button type="button" className="soft" onClick={onReview}>
                <BarChart3 />
                Review Match
              </button>
            )}
          </div>

          <div className={'trophy-util-row' + (hasCopy ? ' three' : ' two')}>
            {hasCopy && (
              <button
                type="button"
                className="soft"
                onClick={() => {
                  onCopyPgn?.();
                  setCopiedPgn(true);
                  window.setTimeout(() => setCopiedPgn(false), 1800);
                }}
              >
                {copiedPgn ? <Check /> : <Copy />}
                {copiedPgn ? 'Copied' : 'PGN'}
              </button>
            )}
            <button type="button" className="soft" onClick={onView}>
              <Eye />
              Board
            </button>
            <button type="button" className={forfeited ? 'primary' : 'soft'} onClick={onHome}>
              <Home />
              {rated && !complete ? 'Leave' : 'Play Hub'}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
