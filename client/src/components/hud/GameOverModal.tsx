import { useEffect, useRef, useState } from 'react';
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
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import { emitRewardClaim, getElementCenter } from '../../lib/rewardFxBus';
import { sendFriendRequest } from '../../lib/socialClient';
import { AnimatedEmote } from './AnimatedEmote';
import { DiamondIcon, WinStreakFlameIcon } from './ArcadeIcons';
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
  bot: boolean;
  diamondsEarned: number | null;
  name: string;
  rival: string;
  score: string;
  eloDelta?: number | null;
  rated?: boolean;
  reconnectMessage?: string;
  waiting?: boolean;
  secondShot?: { move: number; show: () => void };
  isGuest?: boolean;
  opponentUserId?: string | null;
  opponentIsRegistered?: boolean;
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
  onViewOpponent?: (userId: string) => void;
}

export function GameOverModal({
  result,
  player,
  moves,
  profile,
  pieceSet = 'cburnett',
  xp,
  bot,
  diamondsEarned,
  name,
  rival,
  score,
  eloDelta,
  rated,
  reconnectMessage,
  waiting,
  secondShot,
  isGuest = false,
  opponentUserId = null,
  opponentIsRegistered = false,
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
  onViewOpponent,
}: Props) {
  const [copiedPgn, setCopiedPgn] = useState(false);
  const [friendReqState, setFriendReqState] = useState<'idle' | 'sending' | 'pending' | 'accepted'>('idle');

  async function handleAddOpponent() {
    if (!opponentUserId) return;
    if (isGuest) {
      onSaveAccount?.();
      return;
    }
    setFriendReqState('sending');
    const res = await sendFriendRequest({ userId: opponentUserId });
    if (res.ok) {
      setFriendReqState(res.status === 'accepted' ? 'accepted' : 'pending');
    } else {
      setFriendReqState('idle');
    }
  }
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
    : (won ? name : rival) + (forfeited && score ? ' wins the series!' : ' wins!');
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
  const streak = bot ? profile.botWinStreak : profile.winStreak;
  const verdictEmote = ARCADE_EMOTES[draw ? 5 : won ? 4 : 1];
  const hasReview = Boolean(onReview && moves.length > 0);
  const hasCopy = Boolean(onCopyPgn && moves.length > 0);

  const mascotRef = useRef<HTMLSpanElement>(null);
  const playedRewardFxRef = useRef(false);
  const [xpHeld, setXpHeld] = useState(() => (xp > 0 ? xp : 0));

  useEffect(() => {
    if (xp <= 0 || diamondsEarned === null || playedRewardFxRef.current) return;
    const timer = window.setTimeout(() => {
      playedRewardFxRef.current = true;
      const origin = getElementCenter(mascotRef.current);
      const leveledUp = profile.xp < xp && profile.level > 1;
      const started = emitRewardClaim({
        diamonds: diamondsEarned,
        xp,
        origin,
        preferDialog: true,
        leveledUp,
        newLevel: profile.level,
        onChunk: (kind, delta) => {
          if (kind === 'xp') {
            setXpHeld((cur) => Math.max(0, cur - delta));
          }
        },
      });
      if (!started) setXpHeld(0);
    }, 240);
    const safety = window.setTimeout(() => setXpHeld(0), 1800);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(safety);
    };
  }, [xp, diamondsEarned, profile.level, profile.xp]);

  const modalProfile: ArcadeProfile =
    xpHeld > 0
      ? profile.xp >= xpHeld
        ? { ...profile, xp: profile.xp - xpHeld }
        : (() => {
            const prevLevel = Math.max(1, profile.level - 1);
            const prevMax = Math.max(250, Math.round(250 * Math.pow(1.12, Math.max(0, prevLevel - 1))));
            return {
              ...profile,
              level: prevLevel,
              xpToNext: prevMax,
              xp: Math.max(0, prevMax - (xpHeld - profile.xp)),
            };
          })()
      : profile;

  return (
    <Dialog title={title} onClose={onView} hideHeader className="dialog-trophy">
      <div className="trophy-card">
        {/* Compact Horizontal Hero: Mascot + Headline + Close */}
        <header className="trophy-hero">
          <span ref={mascotRef} className={'trophy-mascot' + (won ? ' win' : draw ? ' draw' : ' loss')}>
            <AnimatedEmote emote={verdictEmote} size="bubble" decorative />
          </span>
          <div className="trophy-hero-copy">
            <h2>{title}</h2>
            <p className="trophy-sub">
              {forfeited && !score ? 'Forfeit' : REASON_LABELS[result.reason].toLowerCase().replace(/^./, (s) => s.toUpperCase())}
              {score && <> · <span className="trophy-series">{score} series</span></>}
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
              <b>{forfeited ? (score ? 'Series result' : 'Game result') : mvpCaps ? `MVP · ${pieceNames[mvpPiece]}` : 'Match rewards'}</b>
              {opponentUserId && opponentIsRegistered && (
                <>
                  {onViewOpponent && (
                    <button
                      type="button"
                      className="trophy-add-friend"
                      onClick={() => onViewOpponent(opponentUserId)}
                      title={`View ${rival}'s profile`}
                    >
                      Profile
                    </button>
                  )}
                  <button
                    type="button"
                    className="trophy-add-friend"
                    disabled={friendReqState !== 'idle'}
                    onClick={() => void handleAddOpponent()}
                    title={isGuest ? 'Sign up free to add friends' : `Add ${rival} as a friend`}
                  >
                    {friendReqState === 'accepted' ? (
                      <>
                        <UserCheck /> Friends
                      </>
                    ) : friendReqState === 'pending' ? (
                      <>
                        <Check /> Sent
                      </>
                    ) : (
                      <>
                        <UserPlus /> Add Friend
                      </>
                    )}
                  </button>
                </>
              )}
            </span>
            <span className="trophy-badges">
              {typeof eloDelta === 'number' && (
                <b className={'elo-delta ' + (eloDelta === 0 ? '' : eloDelta > 0 ? 'up' : 'down')}>
                  {score && 'Series '}
                  {eloDelta > 0 ? `+${eloDelta}` : eloDelta} Elo
                </b>
              )}
              {xp > 0 && <strong className="trophy-xp-pill">+{xp} XP</strong>}
              {xp > 0 && diamondsEarned !== null && diamondsEarned > 0 && (
                <span className="trophy-diamond-pill" title="Diamonds" data-reward-target="diamonds">
                  <DiamondIcon celebrate />+{diamondsEarned}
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

          {draw && score && !complete && (
            <p className="trophy-status-note">Draws score no points. Swap colors and play again.</p>
          )}
          {won && xp > 0 && streak > 0 && (
            <div className="trophy-streak" role="status">
              <WinStreakFlameIcon value={streak} celebrate />
              {streak === 1 ? "Win streak started!" : streak + " wins in a row!"}
            </div>
          )}
          <LevelBar profile={modalProfile} />

          <div className="trophy-stats-line">
            {forfeited
              ? `${won ? rival : name} left before the ${score ? 'series' : 'game'} ended.`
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
          {secondShot && (
            <button type="button" className="shot-offer" onClick={secondShot.show}>
              <span>Simon · “You had me on move {secondShot.move}.”</span>
              <strong>Take another shot →</strong>
            </button>
          )}
          <div className={'trophy-primary-row' + (!forfeited && hasReview ? ' split' : '')}>
            {!forfeited && (
              <button
                type="button"
                className="primary"
                disabled={ready || waiting}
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
