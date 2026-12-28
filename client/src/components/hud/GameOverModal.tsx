import { useState } from 'react';
import { DEFAULT_RATING, ratingToTier } from '@arcade-chess/shared';
import { RankBadge } from './RankBadge';
import type { GameEndReason, GameResult, MoveRecord, PieceColor } from '@arcade-chess/shared';
import { RotateCw, ArrowRight, BarChart3, Check, Copy, ShieldCheck } from 'lucide-react';
import { Dialog } from './NavOverlays';
import { LevelBar } from './TopNavBar';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import { AnimatedEmote } from './AnimatedEmote';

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
  const draw = result.winner === 'draw',
    won = result.winner === player;
  const forfeited = result.reason === 'forfeit';
  const rankChanged = rated && complete && ratingAfter != null && eloDelta != null &&
    ratingToTier(ratingAfter) !== ratingToTier(ratingAfter - eloDelta);
  const title = draw ? 'Game drawn' : (won ? name : rival) + (forfeited ? ' wins the series!' : ' wins!');
  const counts = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  for (const move of moves) if (move.captured && move.color === player) counts[move.piece]++;
  const [piece, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const names: Record<string, string> = {
    p: 'Pawn',
    n: 'Knight',
    b: 'Bishop',
    r: 'Rook',
    q: 'Queen',
    k: 'King',
  };
  const count = Math.ceil(moves.length / 2);
  const captures = moves.filter((m) => m.captured).length;
  const verdictEmote = ARCADE_EMOTES[draw ? 5 : won ? 4 : 1];
  return (
    <Dialog title={title} onClose={onView}>
      <div className="verdict">
        <AnimatedEmote emote={verdictEmote} size="verdict" decorative />
        <p>
          {REASON_LABELS[result.reason].toLowerCase().replace(/^./, (s) => s.toUpperCase())}
          {score && ' · ' + score + ' series'}
          {rated === false && ' · Normal · No Elo change'}
          {rated && !complete && ' · Elo after the series'}
          {rated && complete && (eloDelta == null ? ' · No Elo change' : ' · Rated')}
        </p>
      </div>
      <div className="rewards">
        <h3>
          {forfeited ? 'Series result' : n ? 'MVP · ' + names[piece] : 'Match rewards'}
          <span className="reward-badges">
            {typeof eloDelta === 'number' && (
              <b className={'elo-delta ' + (eloDelta === 0 ? '' : eloDelta > 0 ? 'up' : 'down')}>
                {score && 'Series '}{eloDelta > 0 ? `+${eloDelta}` : eloDelta} Elo
              </b>
            )}
            {xp > 0 && <strong>+{xp} XP</strong>}
          </span>
        </h3>
        {rankChanged && (
          <div className="rank-reward">
            <RankBadge rating={ratingAfter} size={54} />
            <div>
              <small>{eloDelta > 0 ? 'Rank up!' : 'New rank'}</small>
              <b>{ratingToTier(ratingAfter)} · {ratingAfter} Elo</b>
            </div>
          </div>
        )}
        <LevelBar profile={profile} />
        {forfeited && <p>{won ? rival : name} left before the series ended.</p>}
        {xp > 0 && <p>
          {count} {count === 1 ? 'move' : 'moves'} · {captures}{' '}
          {captures === 1 ? 'capture' : 'captures'} · +{draw ? 45 : won ? 85 : 30} coins
        </p>}
        {isGuest && onSaveAccount && (
          <button type="button" className="guest-save-inline" onClick={onSaveAccount}>
            <ShieldCheck />
            Save your {ratingAfter ?? DEFAULT_RATING} Elo &amp; rewards — Create free account
          </button>
        )}
      </div>
      {reconnectMessage && <p role="status">{reconnectMessage}</p>}
      {requested && !reconnectMessage && <p>{rival} is ready to play.</p>}
      {!forfeited && <button className="primary" disabled={ready || !!reconnectMessage} onClick={onContinue}>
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
      </button>}
      {onReview && moves.length > 0 && (
        <div className="pair">
          <button className="soft" onClick={onReview}>
            <BarChart3 />
            Review Match
          </button>
          {onCopyPgn && (
            <button
              className="soft"
              onClick={() => {
                onCopyPgn();
                setCopiedPgn(true);
                window.setTimeout(() => setCopiedPgn(false), 1800);
              }}
            >
              {copiedPgn ? <Check /> : <Copy />}
              {copiedPgn ? 'PGN Copied' : 'Copy PGN'}
            </button>
          )}
        </div>
      )}
      <div className="pair">
        <button className="soft" onClick={onView}>
          View board
        </button>
        <button className={forfeited ? 'primary' : 'soft'} onClick={onHome}>
          {rated && !complete ? 'Leave series' : 'Play hub'}
        </button>
      </div>
    </Dialog>
  );
}
