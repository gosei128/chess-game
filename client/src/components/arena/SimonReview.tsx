import { useEffect, type ReactNode } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Crown,
  Lightbulb,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import type { MoveRecord } from '@arcade-chess/shared';
import { cn } from '../../lib/cn';
import type { MoveQuality } from '../../lib/moveQuality';
import type { Highlight } from '../../lib/simonReview';
import { MoveHistory } from '../hud/MoveHistory';
import { SimonBoard } from '../hud/SimonBoard';
import { ChunkyButton, IvoryCard, PillBadge } from '../ui';

export const SIMON_REVIEW_CATEGORIES = {
  good: {
    title: 'Good move',
    plural: 'Good moves',
    Icon: Trophy,
    pillTone: 'mint' as const,
    accentText: 'text-mint-ink',
    accentBorder: 'border-mint',
    accentWash: 'bg-mint-tint',
    accentBar: 'bg-mint',
    btnVariant: 'mint' as const,
  },
  missed: {
    title: 'Missed opportunity',
    plural: 'Missed opportunities',
    Icon: Lightbulb,
    pillTone: 'amber' as const,
    accentText: 'text-amber-ink',
    accentBorder: 'border-amber',
    accentWash: 'bg-amber-tint',
    accentBar: 'bg-amber',
    btnVariant: 'tangerine' as const,
  },
  mistake: {
    title: 'Mistake',
    plural: 'Mistakes',
    Icon: CircleAlert,
    pillTone: 'crimson' as const,
    accentText: 'text-crimson-lip',
    accentBorder: 'border-crimson',
    accentWash: 'bg-crimson-tint',
    accentBar: 'bg-crimson',
    btnVariant: 'danger' as const,
  },
} as const;

export function getSimonReviewDisplay(args: {
  moments: Highlight[] | null;
  index: number;
  retry: boolean;
  solved: boolean;
  revealed: boolean;
  attempted?: string;
  reduced: boolean;
}) {
  const { moments, index, retry, solved, revealed, attempted, reduced } = args;
  const total = moments?.length ?? 0;
  const moment = moments?.[index];
  const move = moment?.move;
  const finished = total > 0 && index === total;
  const category = moment && SIMON_REVIEW_CATEGORIES[moment.kind];
  const practicing = retry && !solved;
  const tone = solved || finished ? 'good' : practicing ? 'missed' : moment?.kind;
  const toneMeta = tone ? SIMON_REVIEW_CATEGORIES[tone] : null;
  // A failed retry keeps the practice controls but gets a distinct reaction.
  const pose: Highlight['kind'] | 'portrait' | 'thinking' =
    practicing && attempted ? 'mistake' : (tone ?? (reduced ? 'portrait' : 'thinking'));

  const badge = !moments
    ? 'ANALYZING'
    : !total
      ? 'FULL REPLAY'
      : finished
        ? 'COMPLETE'
        : revealed
          ? 'PROOF'
          : solved
            ? 'SOLVED!'
            : practicing
              ? 'FIX MOVE'
              : (category?.title ?? 'REVIEW').toUpperCase();

  const heading = !moments
    ? 'Finding highlights…'
    : !total
      ? 'Full replay ready'
      : finished
        ? 'Review complete'
        : revealed
          ? 'Simon’s move'
          : solved
            ? 'You found it!'
            : practicing
              ? 'Find a better move'
              : (category?.title ?? 'Review');

  const message = !moments
    ? 'I’m checking your moves for tactics worth a second look.'
    : !total
      ? 'No standout tactics this time. Explore every move in the ledger on the right.'
      : finished
        ? 'That’s the last highlight! Pick any category or move on the right to revisit.'
        : solved
          ? (revealed ? 'I’d play ' : 'Nice work! You played ') +
            attempted +
            ' instead of ' +
            move?.san +
            '.'
          : attempted
            ? attempted + ' wasn’t the move I had in mind. Give it another try!'
            : practicing
              ? moment?.kind === 'missed'
                ? moment.message
                : 'You played ' + move?.san + ' here. Can you find my alternative?'
              : (moment?.message ?? '');

  const meta =
    moment && move
      ? `${move.moveNumber}${move.color === 'w' ? '.' : '…'} ${attempted ?? move.san} · ${index + 1}/${total}`
      : total > 0
        ? `${total}/${total}`
        : undefined;

  return {
    total,
    moment,
    move,
    finished,
    category,
    practicing,
    tone,
    toneMeta,
    pose,
    badge,
    heading,
    message,
    meta,
  };
}

interface Props {
  board: ReactNode;
  moments: Highlight[] | null;
  index: number;
  retry: boolean;
  solved: boolean;
  revealed: boolean;
  attempted?: string;
  reduced: boolean;
  moves: MoveRecord[];
  grades: Record<number, MoveQuality>;
  pieceSet: string;
  currentPly: number;
  columns: { white: string; black: string };
  onSelectPly: (ply: number) => void;
  visit: (index: number, retry?: boolean) => void;
  onReplay: () => void;
  onReveal: () => void;
  onBoardReview?: () => void;
}

export function SimonReview({
  board,
  moments,
  index,
  retry,
  solved,
  attempted,
  revealed,
  reduced,
  moves,
  grades,
  pieceSet,
  currentPly,
  columns,
  onSelectPly,
  visit,
  onReplay,
  onReveal,
  onBoardReview,
}: Props) {
  const { total, moment, move, practicing, tone, toneMeta } = getSimonReviewDisplay({
    moments,
    index,
    retry,
    solved,
    revealed,
    attempted,
    reduced,
  });

  useEffect(() => {
    if (!moments || total === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && index > 0) {
        e.preventDefault();
        visit(index - 1);
      } else if (e.key === 'ArrowRight' && index < total) {
        e.preventDefault();
        visit(index + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, moments, total, visit]);

  // Pure card-free, button-free loader while King Simon analyzes the match
  if (!moments) {
    return (
      <div
        className="mx-auto flex w-full max-w-[420px] flex-1 flex-col items-center justify-center gap-3 px-4 py-8 text-center"
        role="status"
        aria-live="polite"
      >
        <SimonBoard scene="review" reduced={reduced} />
        <h2 className="m-0 font-display text-2xl leading-tight font-normal text-ink">
          King Simon is analyzing…
        </h2>
        <p className="m-0 text-sm font-semibold text-muted">
          Checking your moves for tactics worth a second look.
        </p>
        <div className="mt-1 flex items-center gap-1.5" aria-hidden="true">
          <span className="size-2.5 animate-bounce rounded-full bg-cobalt [animation-delay:-0.24s]" />
          <span className="size-2.5 animate-bounce rounded-full bg-cobalt [animation-delay:-0.12s]" />
          <span className="size-2.5 animate-bounce rounded-full bg-cobalt" />
        </div>
      </div>
    );
  }

  const progressPct = total > 0 ? Math.min(100, Math.round((Math.min(index + 1, total) / total) * 100)) : 100;

  return (
    <div className="mx-auto flex w-full max-w-[1220px] flex-1 flex-col justify-center px-4 py-3 sm:px-6">
      <div className="grid w-full grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(380px,560px)_minmax(340px,1fr)] lg:gap-8">
        {/* Left Column: 3D POV Chessboard with King Simon & Comments Perched on the Opposite Edge */}
        <div
          data-king-tutor=""
          className={cn(
            'mx-auto w-full max-w-[min(540px,56dvh)]',
            tone === 'mistake' &&
              '[&_.board-arrows-svg_[fill="#5df26f"]]:!fill-[#fe4d5f] [&_.board-arrows-svg_[stroke="#5df26f"]]:!stroke-[#fe4d5f]',
          )}
        >
          {board}
        </div>

        {/* Right Column: Review Summary, Proof Strip, Full Moves Ledger & Highlight Controls */}
        <IvoryCard className="flex max-h-[min(680px,calc(100dvh-106px))] min-h-0 flex-col gap-3 p-4 sm:p-5">
          {/* Header + Progress */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 inline-flex items-center gap-2 font-display text-xl leading-none font-normal text-ink">
              <Crown className="size-5 fill-[#ffca40] text-[#c97800]" />
              Moves &amp; Review
            </h2>
            {total > 0 && (
              <div className="flex items-center gap-2 font-mono text-xs font-extrabold text-muted">
                <span>
                  {moment && move
                    ? `${move.moveNumber}${move.color === 'w' ? '. ' : '… '}${attempted ?? move.san}`
                    : 'All reviewed'}
                </span>
                <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-ink">
                  {Math.min(index + 1, total)} / {total}
                </span>
              </div>
            )}
          </div>

          {total > 0 && (
            <div
              className="h-2 w-full overflow-hidden rounded-full border border-sand bg-surface-2"
              role="progressbar"
              aria-label="Highlight progress"
              aria-valuenow={Math.min(index + 1, total)}
              aria-valuemin={1}
              aria-valuemax={total}
            >
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-200',
                  toneMeta?.accentBar ?? 'bg-cobalt',
                )}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}

          {/* 3 Compact Category Filter / Jump Pills */}
          {total > 0 && (
            <div className="grid grid-cols-3 gap-2" aria-label="Jump to a highlight">
              {(['good', 'missed', 'mistake'] as const).map((kind) => {
                const meta = SIMON_REVIEW_CATEGORIES[kind];
                const { Icon, plural } = meta;
                const found = moments.filter((m) => m.kind === kind);
                const next = found.find((m) => m.ply > (moment?.ply ?? 0)) ?? found[0];
                const active = kind === moment?.kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={active}
                    disabled={!next}
                    onClick={() => next && visit(moments.indexOf(next))}
                    className={cn(
                      'flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-2 py-2 text-center font-sans text-[11px] leading-tight font-extrabold transition-all disabled:cursor-not-allowed disabled:opacity-45',
                      meta.accentWash,
                      meta.accentText,
                      active ? meta.accentBorder : 'border-transparent hover:border-current',
                    )}
                  >
                    <span className="inline-flex items-center gap-1 font-display text-lg leading-none font-normal">
                      <Icon className="size-4" />
                      {found.length}
                    </span>
                    <span>{plural}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Move & Proof Strip */}
          {moment && move && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2 font-mono text-xs font-extrabold">
              <div className="flex items-center gap-2">
                <span className="text-muted uppercase">Played</span>
                <span className="rounded-md border border-sand bg-surface px-2 py-0.5 text-ink">
                  {move.moveNumber}
                  {move.color === 'w' ? '.' : '…'} {move.san}
                </span>
              </div>
              {moment.solution ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-muted uppercase">Proof</span>
                  {solved || revealed ? (
                    <PillBadge tone="mint">{attempted ?? `${moment.solution.from}→${moment.solution.to}`}</PillBadge>
                  ) : practicing ? (
                    <PillBadge tone="amber">Play better move on board</PillBadge>
                  ) : (
                    <PillBadge tone={toneMeta?.pillTone ?? 'amber'}>
                      Better line available
                    </PillBadge>
                  )}
                </div>
              ) : (
                <PillBadge tone={toneMeta?.pillTone ?? 'mint'}>
                  {moment.kind === 'good' ? 'Strong move' : 'Key moment'}
                </PillBadge>
              )}
            </div>
          )}

          {/* Full Match Moves Ledger (with grades & clickable jump) */}
          <div className="flex min-h-[180px] flex-1 flex-col overflow-hidden rounded-xl border-2 border-sand bg-surface-2 [&_.notation-wrap]:h-full [&_.notation-wrap]:min-h-0 [&_.notation-wrap]:gap-0">
            <MoveHistory
              moves={moves}
              grades={grades}
              pieceSet={pieceSet}
              reviewPly={currentPly === moves.length ? null : currentPly}
              onSelectPly={(p) => onSelectPly(p === null ? moves.length : p)}
              columns={columns}
              hideScrubBar
            />
          </div>

          {/* Primary Action Controls */}
          <div className="flex items-center gap-2">
            {moment ? (
              <>
                <ChunkyButton
                  variant="secondary"
                  size="md"
                  className="w-11 shrink-0 px-0"
                  aria-label="Previous highlight"
                  disabled={!index}
                  onClick={() => visit(index - 1)}
                >
                  <ChevronLeft className="size-5" />
                </ChunkyButton>

                {moment.solution && !solved ? (
                  <>
                    {!retry ? (
                      <ChunkyButton
                        variant={toneMeta?.btnVariant ?? 'primary'}
                        size="md"
                        className="flex-1"
                        onClick={() => visit(index, true)}
                      >
                        <RotateCcw className="size-4" />
                        Fix move
                      </ChunkyButton>
                    ) : attempted ? (
                      <ChunkyButton
                        variant={toneMeta?.btnVariant ?? 'primary'}
                        size="md"
                        className="flex-1"
                        onClick={() => visit(index, true)}
                      >
                        Try again
                      </ChunkyButton>
                    ) : (
                      <ChunkyButton
                        variant={toneMeta?.btnVariant ?? 'tangerine'}
                        size="md"
                        className="flex-1"
                        onClick={onReveal}
                      >
                        <Lightbulb className="size-4" />
                        Show proof
                      </ChunkyButton>
                    )}
                    <ChunkyButton
                      variant="secondary"
                      size="md"
                      className="w-11 shrink-0 px-0"
                      aria-label="Next highlight"
                      onClick={() => visit(index + 1)}
                    >
                      <ChevronRight className="size-5" />
                    </ChunkyButton>
                  </>
                ) : (
                  <ChunkyButton
                    variant={toneMeta?.btnVariant ?? 'mint'}
                    size="md"
                    className="flex-1"
                    onClick={() => visit(index + 1)}
                  >
                    {index + 1 === total ? 'Finish review' : 'Next highlight'}
                    <ChevronRight className="size-4" />
                  </ChunkyButton>
                )}
              </>
            ) : (
              <ChunkyButton variant="primary" size="md" className="w-full" onClick={onReplay}>
                Open Full Replay &amp; Sandbox
                <ChevronRight className="size-4" />
              </ChunkyButton>
            )}
          </div>

          {/* Secondary Utility Links */}
          <div className="flex flex-wrap items-center justify-center gap-3 empty:hidden">
            {practicing && attempted && (
              <button
                type="button"
                onClick={onReveal}
                className="cursor-pointer border-0 bg-transparent px-1.5 py-0.5 font-sans text-xs font-extrabold text-ink hover:underline"
              >
                Show proof
              </button>
            )}
            {retry && (
              <button
                type="button"
                onClick={() => visit(index)}
                className="cursor-pointer border-0 bg-transparent px-1.5 py-0.5 font-sans text-xs font-extrabold text-ink hover:underline"
              >
                Original move
              </button>
            )}
            {moment && (
              <button
                type="button"
                onClick={onReplay}
                className="cursor-pointer border-0 bg-transparent px-1.5 py-0.5 font-sans text-xs font-extrabold text-cobalt-lip hover:underline"
              >
                Full replay
              </button>
            )}
            {onBoardReview && !retry && (
              <button
                type="button"
                onClick={onBoardReview}
                className="cursor-pointer border-0 bg-transparent px-1.5 py-0.5 font-sans text-xs font-extrabold text-ink hover:underline"
              >
                Board review
              </button>
            )}
          </div>
        </IvoryCard>
      </div>
    </div>
  );
}
