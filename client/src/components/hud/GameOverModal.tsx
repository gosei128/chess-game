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
import { cn } from '../../lib/cn';
import { emitRewardClaim, getElementCenter } from '../../lib/rewardFxBus';
import { sendFriendRequest } from '../../lib/socialClient';
import { AnimatedEmote } from './AnimatedEmote';
import { DiamondIcon, WinStreakFlameIcon } from './ArcadeIcons';
import { Dialog } from './NavOverlays';
import { RankBadge } from './RankBadge';
import { LevelBar } from './TopNavBar';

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
    <Dialog
      title={title}
      onClose={onView}
      hideHeader
      className="!w-[min(calc(100%-24px),476px)] !max-h-[min(94dvh,560px)] !overflow-visible has-[.shot-offer]:!max-h-[94dvh] has-[.shot-offer]:!overflow-auto [&>.sheet]:!gap-0 [&>.sheet]:!px-[18px] [&>.sheet]:!pt-[18px] [&>.sheet]:!pb-4"
    >
      <div className="grid gap-3">
        {/* Compact Horizontal Hero: Mascot + Headline + Close */}
        <header className="flex items-center gap-3">
          <span
            ref={mascotRef}
            className={cn(
              'grid size-[66px] shrink-0 place-items-center overflow-hidden rounded-[18px] border-2 [&_.emote-art]:drop-shadow-[0_2px_0_rgba(29,36,50,0.16)] [&_.emote-stage]:!m-0 [&_.emote-stage]:!size-[58px]',
              !won && !draw ? 'border-crimson bg-crimson-tint' : 'border-amber bg-amber-tint',
            )}
          >
            <AnimatedEmote emote={verdictEmote} size="bubble" decorative />
          </span>
          <div className="grid min-w-0 flex-1 gap-[3px]">
            <h2 className="m-0 truncate font-display text-2xl leading-[1.08] font-normal tracking-[0.01em] text-ink">
              {title}
            </h2>
            <p className="m-0 font-mono text-[11.5px] leading-[1.25] font-bold tracking-[-0.01em] text-muted tabular-nums">
              {forfeited && !score ? 'Forfeit' : REASON_LABELS[result.reason].toLowerCase().replace(/^./, (s) => s.toUpperCase())}
              {score && <> · <span>{score} series</span></>}
              {rated === false && ' · Normal'}
              {rated && !complete && ' · Elo after series'}
              {rated && complete && (eloDelta == null ? ' · No Elo change' : ' · Rated')}
            </p>
          </div>
          <button
            type="button"
            className="sheet-close size-[34px] min-h-[34px] shrink-0 self-start p-0"
            onClick={onView}
            aria-label="Close"
          >
            <X />
          </button>
        </header>

        {/* Unified Rewards & Level Well */}
        <div className="grid gap-2 rounded-2xl border-2 border-sand bg-surface-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-[5px] rounded-[9px] border-2 border-sand bg-surface px-[9px] py-[5px] font-sans text-xs leading-[1.05] font-extrabold tracking-[0.03em] text-ink uppercase">
              {!forfeited && mvpCaps > 0 && (
                <img
                  src={getPieceAssetPath(player, mvpPiece, pieceSet)}
                  alt=""
                  draggable={false}
                  className="size-[17px] object-contain"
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
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {typeof eloDelta === 'number' && (
                <b className={'elo-delta ' + (eloDelta === 0 ? '' : eloDelta > 0 ? 'up' : 'down')}>
                  {score && 'Series '}
                  {eloDelta > 0 ? `+${eloDelta}` : eloDelta} Elo
                </b>
              )}
              {xp > 0 && (
                <strong className="inline-flex items-center rounded-lg border-2 border-amber bg-amber px-2 py-1 font-mono text-[11.5px] leading-none font-extrabold text-[#291800]">
                  +{xp} XP
                </strong>
              )}
              {xp > 0 && diamondsEarned !== null && diamondsEarned > 0 && (
                <span
                  className="inline-flex items-center gap-[3px] rounded-lg border-2 border-sand bg-surface px-2 py-1 font-mono text-[11.5px] leading-none font-extrabold text-cobalt-lip [&_.reward-icon]:size-[17px]"
                  title="Diamonds"
                  data-reward-target="diamonds"
                >
                  <DiamondIcon celebrate />+{diamondsEarned}
                </span>
              )}
            </span>
          </div>

          {rankChanged && (
            <div className="rank-reward rounded-[10px] border-[1.5px] border-sand bg-surface px-[9px] py-1.5">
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
            <p className="m-0 text-center font-mono text-xs leading-[1.2] font-bold text-mint-lip">
              Draws score no points. Swap colors and play again.
            </p>
          )}
          {won && xp > 0 && streak > 0 && (
            <div
              className="flex items-center justify-center gap-1.5 font-sans text-sm leading-[1.15] font-extrabold text-amber-ink [&_.reward-icon]:-my-1 [&_.reward-icon]:size-[39px]"
              role="status"
            >
              <WinStreakFlameIcon value={streak} celebrate />
              {streak === 1 ? "Win streak started!" : streak + " wins in a row!"}
            </div>
          )}
          <LevelBar profile={modalProfile} />

          <div className="font-mono text-[11.5px] leading-[1.15] font-bold text-muted">
            {forfeited
              ? `${won ? rival : name} left before the ${score ? 'series' : 'game'} ended.`
              : `${count} ${count === 1 ? 'move' : 'moves'} · ${captures} ${captures === 1 ? 'capture' : 'captures'}`}
          </div>
        </div>

        {/* Slim 1-Line Gold Guest Save Banner */}
        {isGuest && onSaveAccount && (
          <button
            type="button"
            className="flex !min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border-2 border-amber bg-amber-tint !px-2.5 !py-1.5 text-amber-ink hover:bg-[#FFEFBD]"
            onClick={onSaveAccount}
          >
            <span className="inline-flex min-w-0 items-center gap-1.5 font-sans text-xs leading-none font-extrabold [&_svg]:size-[15px] [&_svg]:shrink-0">
              <ShieldCheck />
              <span className="truncate">Save {ratingAfter ?? DEFAULT_RATING} Elo &amp; rewards</span>
            </span>
            <b className="shrink-0 rounded-lg border-0 bg-amber px-2 py-[5px] font-mono text-[10.5px] leading-none font-extrabold text-[#291800] uppercase">
              Create Free
            </b>
          </button>
        )}

        {(reconnectMessage || requested) && (
          <p className="m-0 text-center font-mono text-xs leading-[1.2] font-bold text-mint-lip" role="status">
            {reconnectMessage || `${rival} is ready to play.`}
          </p>
        )}

        {/* Compact 2-Row Action Dock */}
        <div className="grid gap-2">
          {secondShot && (
            <button
              type="button"
              className="shot-offer grid cursor-pointer gap-[3px] rounded-[14px] border-2 border-amber bg-amber-tint p-2.5 text-sm text-amber-ink hover:border-amber-ink"
              onClick={secondShot.show}
            >
              <span className="text-xs">Simon · “You had me on move {secondShot.move}.”</span>
              <strong>Take another shot →</strong>
            </button>
          )}
          <div
            className={cn(
              'grid gap-2 [&_button]:!min-h-11 [&_button]:!px-3 [&_button]:!py-2 [&_button]:!text-[13.5px]',
              !forfeited && hasReview && 'grid-cols-[1.25fr_1fr]',
            )}
          >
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

          <div
            className={cn(
              'grid gap-2 [&_button]:!min-h-[38px] [&_button]:!gap-[5px] [&_button]:!px-2 [&_button]:!py-1.5 [&_button]:!text-[11.5px] [&_button_svg]:size-3.5',
              hasCopy ? 'grid-cols-3' : 'grid-cols-2',
            )}
          >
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
