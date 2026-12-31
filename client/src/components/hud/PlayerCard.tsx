import { memo, useCallback, useSyncExternalStore, type CSSProperties } from 'react';
import { Timer, Infinity as Unlimited } from 'lucide-react';
import kingIcon from '../../assets/king-score.webp';
import {
  getPieceAssetPath,
  ratingToTier,
  type PieceColor,
  type PieceType,
} from '@arcade-chess/shared';
import type { ClockSide, MatchClockStore } from '../../hooks/useMatchClock';
import type { EmoteDef } from '../../lib/arcadeState';
import { EmoteBubble } from './EmoteBubble';
import { RankBadge, rankAccentColor } from './RankBadge';

interface Props {
  champion: number | 'king';
  name: string;
  color: PieceColor;
  rival: boolean;
  active: boolean;
  check: boolean;
  shared: boolean;
  clock: number | null;
  clockMs?: number | null;
  clockStore?: MatchClockStore | null;
  clockSide?: ClockSide;
  captured: PieceType[];
  advantage: number;
  pieceSet: string;
  rating?: number;
  wins?: number;
  championFrame?: boolean;
  reaction?: EmoteDef;
  reactionKey?: number;
}

function formatClock(seconds: number, ms?: number | null) {
  if (typeof ms === 'number' && ms > 0 && ms < 10_000) {
    const secs = Math.floor(ms / 1000);
    const tenths = Math.floor((ms % 1000) / 100);
    return `0:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

function LiveClockReadout({
  store,
  side,
}: {
  store: MatchClockStore;
  side: ClockSide;
}) {
  const subscribe = useCallback(
    (onChange: () => void) => store.subscribe(side, onChange),
    [store, side],
  );
  const getSnapshot = useCallback(() => store.getSnapshot(side), [store, side]);
  const ms = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const seconds = Math.ceil(ms / 1000);
  return (
    <div
      className={
        'time' +
        (seconds <= 20 ? ' danger' : '') +
        (ms > 0 && ms < 10_000 ? ' critical' : '')
      }
    >
      <Timer />
      {formatClock(seconds, ms)}
    </div>
  );
}

export const PlayerCard = memo(function PlayerCard({
  champion,
  name,
  color,
  rival,
  active,
  check,
  clock,
  clockMs,
  clockStore = null,
  clockSide,
  captured,
  advantage,
  pieceSet,
  rating,
  wins,
  championFrame = false,
  reaction,
  reactionKey,
  shared,
}: Props) {
  const side = color === 'w' ? 'White' : 'Black';
  const rankTier = rating !== undefined ? ratingToTier(rating) : null;
  const rankColor = rating !== undefined ? rankAccentColor(rating) : undefined;
  return (
    <section
      aria-label={
        name +
        ' · ' +
        side +
        (rankTier && rating !== undefined ? ` · ${rankTier} (${rating} Elo)` : '')
      }
      className={
        'duelist ' +
        (rival ? 'rival' : 'player') +
        (active ? ' active' : '') +
        (championFrame ? ' champion-frame' : '')
      }
    >
      <div className={'pennant' + (champion === 'king' ? ' king-pennant' : '')}>
        <div className="cloth" />
        <i />
        <img
          className={'champion' + (champion === 'king' ? ' king-champion' : '')}
          src={champion === 'king' ? '/king/icon.webp' : '/assets/emote-' + champion + '.webp'}
          alt=""
          decoding="async"
        />
      </div>
      <div className="identity">
        <div className="identity-head">
          <h2 title={name}>{name}</h2>
        </div>
        {rating !== undefined && rankTier && (
          <div
            className="arena-rank-pill"
            style={{ '--rank-c': rankColor } as CSSProperties}
            title={`${rankTier} · ${rating} Elo`}
          >
            <RankBadge rating={rating} size={20} />
            <span className="arena-rank-tier">{rankTier}</span>
            <span className="arena-rank-elo">{rating}</span>
          </div>
        )}
        <div className="turn">
          <span className={'disc ' + color} />
          {check ? 'Check!' : !active ? side : shared || rival ? side + ' to move' : 'Your move'}
          {!!captured.length && (
            <div className="taken" data-pieces={pieceSet}>
              {captured.map((piece, index) => (
                <img
                  key={index}
                  alt={piece}
                  src={getPieceAssetPath(color === 'w' ? 'b' : 'w', piece, pieceSet)}
                />
              ))}
              {advantage > 0 && <b>+{advantage}</b>}
            </div>
          )}
        </div>
      </div>
      {wins !== undefined && (
        <div className="king-slots" role="img" aria-label={`${name} has ${wins} of 2 kings`}>
          {[1, 2].map((n) => (
            <span
              key={n}
              className={wins >= n ? 'king-slot earned' : 'king-slot'}
              data-king-slot={`${rival ? 'rival' : 'player'}-${n}`}
            >
              <img src={kingIcon} alt="" />
            </span>
          ))}
        </div>
      )}
      {clockStore && clockSide !== undefined ? (
        <LiveClockReadout store={clockStore} side={clockSide} />
      ) : (
        <div className={'time' + (clock !== null && clock <= 20 ? ' danger' : '') + (typeof clockMs === 'number' && clockMs > 0 && clockMs < 10_000 ? ' critical' : '')}>
          <Timer />
          {clock === null ? <Unlimited aria-label="Untimed" /> : formatClock(clock, clockMs)}
        </div>
      )}
      {reaction && <EmoteBubble key={reactionKey} emote={reaction} />}
    </section>
  );
});
