import { useCallback, useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  Cpu,
  EyeOff,
  LockKeyhole,
  MessageCircle,
  RotateCw,
  Volume2,
} from 'lucide-react';
import {
  getBoardSquares,
  getPieceAssetPath,
  isLightSquare,
  type BoardThemeId,
} from '@arcade-chess/shared';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import { PIECE_SETS } from '../../lib/preferences';
import { soundEngine } from '../../lib/sfx';
import { VoltBurst } from '../board/VoltBurst';
import { DiamondIcon, WinStreakFlameIcon } from '../hud/ArcadeIcons';
import { MoveGradeBadge } from '../hud/MoveGradeBadge';
import { Dialog, Nickname } from '../hud/NavOverlays';
import { RankPill } from '../hud/RankBadge';
import { LevelBar, type PreferencesProps } from '../hud/TopNavBar';
import { ChunkyButton, IvoryCard } from '../ui';

interface SettingsPageProps extends PreferencesProps {
  profile: ArcadeProfile;
  muted: boolean;
  toggle: () => void;
  inMatch: boolean;
  inRoom: boolean;
  onBack: () => void;
}

export function SettingsPage({
  profile,
  muted,
  toggle,
  inMatch,
  inRoom,
  onBack,
  ...props
}: SettingsPageProps) {
  const { preferences: p, onUpdatePreferences: update } = props;
  const displayName = p.nickname.trim() || 'Sam';
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (preview || e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack, preview]);

  return (
    <main
      className="flex flex-1 justify-center px-[clamp(16px,3vw,40px)] pt-[clamp(20px,3.2vh,36px)] pb-11"
      aria-label="Profile and settings"
    >
      <div className="grid w-full max-w-[1020px] content-start gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3.5">
          <ChunkyButton variant="secondary" size="md" className="min-w-[140px]" onClick={onBack}>
            <ArrowLeft className="size-4" />
            {inMatch ? 'Back to match' : 'Back to play hub'}
          </ChunkyButton>
          <div className="min-w-[220px] flex-1 text-center">
            <h1 className="m-0 font-display text-[clamp(28px,2.9vw,40px)] leading-[1.06] font-normal tracking-[0.015em] text-ink">
              Profile &amp; Settings
            </h1>
            <p className="mt-1.5 mb-0 text-[14.5px] leading-snug font-medium text-muted">
              {inMatch
                ? 'Your match is paused locally while you customize your setup.'
                : 'Customize your duelist profile, piece style, audio, and gameplay.'}
            </p>
          </div>
          <ChunkyButton variant="primary" size="md" className="min-w-[140px]" onClick={onBack}>
            Done
          </ChunkyButton>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
          {/* Left column: Profile summary + Identity & Pennant */}
          <div className="grid min-w-0 gap-5">
            <IvoryCard className="grid min-w-0 gap-4 p-[clamp(20px,2.2vw,26px)]" aria-label="Duelist profile">
              <div className="flex items-center gap-4">
                <img
                  src="/assets/avatar-sam.webp"
                  alt=""
                  className="size-[68px] flex-none rounded-[18px] border-[3px] border-amber shadow-[0_4px_0_#1D2432]"
                  decoding="async"
                />
                <div className="grid min-w-0 gap-1.5">
                  <h2 className="m-0 truncate font-display text-2xl leading-[1.1] font-normal text-ink">
                    {displayName}
                  </h2>
                  <RankPill rating={profile.rating} />
                </div>
              </div>

              <div className="rewards">
                <LevelBar profile={profile} />
                <div className="balances">
                  <span className="hud-pill diamonds" title="Diamonds">
                    <DiamondIcon value={profile.diamonds} />
                    {profile.diamonds.toLocaleString()}
                  </span>
                  <span className="hud-pill streak">
                    <WinStreakFlameIcon value={profile.winStreak} />
                    {profile.winStreak} streak
                  </span>
                </div>
              </div>
            </IvoryCard>

            <IvoryCard className="grid min-w-0 gap-4 p-[clamp(20px,2.2vw,26px)]" aria-label="Identity and pennant">
              <h3 className="m-0 font-display text-xl leading-[1.1] font-normal text-ink">
                Duelist identity
              </h3>
              {inRoom ? (
                <div className="flex items-center gap-2.5 rounded-[13px] border-2 border-amber bg-amber-tint px-3.5 py-3 text-[13.5px] font-semibold text-ink">
                  <LockKeyhole className="size-4 flex-none text-amber-ink" />
                  <span>
                    Nickname and pennant are locked while you are in an online friend room.
                  </span>
                </div>
              ) : (
                <>
                  <Nickname {...props} />
                  <fieldset className="crest-choices">
                    <legend>Your pennant</legend>
                    {ARCADE_EMOTES.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        aria-label={'Choose ' + e.label}
                        aria-pressed={p.champion === e.hotkey}
                        onClick={() => update({ champion: e.hotkey })}
                      >
                        <img alt="" src={e.image} />
                      </button>
                    ))}
                  </fieldset>
                </>
              )}
            </IvoryCard>
          </div>

          {/* Right column: Board pieces + Audio & Gameplay */}
          <div className="grid min-w-0 gap-5">
            <IvoryCard className="grid min-w-0 gap-4 p-[clamp(20px,2.2vw,26px)]" aria-label="Chess piece style">
              <h3 className="m-0 font-display text-xl leading-[1.1] font-normal text-ink">
                Board &amp; pieces
              </h3>
              <fieldset className="piece-choices [&_button]:gap-1.5 [&_button]:px-1.5 [&_button]:py-3 [&_button]:text-[13px]">
                <legend>Chess piece set</legend>
                {PIECE_SETS.map((set) => (
                  <button
                    key={set.id}
                    type="button"
                    aria-pressed={p.pieceSet === set.id}
                    onClick={() => update({ pieceSet: set.id })}
                  >
                    <span className="piece-preview [&_img]:size-[42px]">
                      <img alt="" src={getPieceAssetPath('w', 'n', set.id)} />
                      <img alt="" src={getPieceAssetPath('b', 'k', set.id)} />
                    </span>
                    <span>{set.label}</span>
                  </button>
                ))}
              </fieldset>
            </IvoryCard>

            <IvoryCard
              className="grid min-w-0 gap-4 p-[clamp(20px,2.2vw,26px)]"
              aria-label="Audio and gameplay preferences"
            >
              <h3 className="m-0 font-display text-xl leading-[1.1] font-normal text-ink">
                Audio, FX &amp; gameplay
              </h3>
              <div className="toggles">
                {(
                  [
                    [
                      'Sound effects',
                      'Move, capture, check, and emote audio',
                      Volume2,
                      p.soundEnabled,
                      () => update({ soundEnabled: !p.soundEnabled }),
                    ],
                    [
                      'Reduced FX',
                      'Disable cartoon smoke dashes, screen shake, and motion',
                      EyeOff,
                      p.reducedFx,
                      () => update({ reducedFx: !p.reducedFx }),
                    ],
                    [
                      'Live move grading (Stockfish)',
                      'Grade moves & trigger Brilliant FX during play (off by default for smoother FPS; Post-Game Review still uses Stockfish 19)',
                      Cpu,
                      Boolean(p.liveEngineGrading),
                      () => update({ liveEngineGrading: !p.liveEngineGrading }),
                    ],
                    [
                      'Mute opponent',
                      'Hide rival emote bubbles and reaction sounds',
                      MessageCircle,
                      muted,
                      toggle,
                    ],
                    [
                      'Auto-flip in pass and play',
                      'Rotate board orientation automatically after each turn',
                      RotateCw,
                      p.autoFlipSolo,
                      () => update({ autoFlipSolo: !p.autoFlipSolo }),
                    ],
                  ] as const
                ).map(([text, desc, Icon, on, click]) => (
                  <button key={text} type="button" role="switch" aria-checked={on} onClick={click}>
                    <Icon />
                    <span className="grid min-w-0 gap-0.5 text-left">
                      <b className="font-sans text-[14.5px] leading-[1.15] font-bold">{text}</b>
                      <small className="font-sans text-xs leading-[1.3] font-medium text-muted">
                        {desc}
                      </small>
                    </span>
                    <i />
                  </button>
                ))}
              </div>
              <label className="volume-row">
                <span className="volume-head">
                  <b>Master volume</b>
                  <small>{Math.round((p.volume ?? 0.75) * 100)}%</small>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  disabled={!p.soundEnabled}
                  value={Math.round((p.volume ?? 0.75) * 100)}
                  onChange={(e) => update({ volume: Number(e.target.value) / 100 })}
                  onPointerUp={() => {
                    if (p.soundEnabled) soundEngine.playUiClick(true);
                  }}
                />
              </label>
              <ChunkyButton
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => setPreview(true)}
              >
                Preview Volt
              </ChunkyButton>
            </IvoryCard>
          </div>
        </div>
      </div>
      {preview && (
        <VoltPreview
          pieceSet={p.pieceSet}
          boardTheme={p.boardTheme ?? 'ivory'}
          soundEnabled={p.soundEnabled}
          reduced={p.reducedFx}
          onClose={() => setPreview(false)}
        />
      )}
    </main>
  );
}

const sample = new Chess('5r1k/pp3Npp/3p4/8/2Q5/8/Pq3PPP/6K1 b - - 1 1');

function VoltPreview({
  pieceSet,
  boardTheme,
  soundEnabled,
  reduced,
  onClose,
}: {
  pieceSet: string;
  boardTheme: BoardThemeId;
  soundEnabled: boolean;
  reduced: boolean;
  onClose: () => void;
}) {
  const still = reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [playing, setPlaying] = useState(!still);
  const finish = useCallback(() => setPlaying(false), []);

  useEffect(() => {
    if (playing) {
      soundEngine.playBrilliant(soundEnabled);
    }
  }, [playing, soundEnabled]);

  return (
    <Dialog title="Volt · Brilliant" onClose={onClose}>
      <div
        className="board-pov-stage volt-preview-stage relative select-none"
        data-pov="3d"
      >
        <div className="duel-board relative" data-pieces={pieceSet} data-board-theme={boardTheme}>
          <div className="board-grid relative grid aspect-square w-full grid-cols-8 grid-rows-8 rounded-[4px]">
            {getBoardSquares('w').map((square, index) => {
              const row = Math.floor(index / 8);
              const piece = sample.get(square);
              return (
                <div
                  key={square}
                  data-square={square}
                  style={{ zIndex: 10 + row }}
                  className={
                    'board-sq relative flex items-center justify-center ' +
                    (isLightSquare(square) ? 'sq-light' : 'sq-dark')
                  }
                >
                  {piece && (
                    <img
                      className="board-piece-img w-[91%] select-none"
                      alt=""
                      draggable={false}
                      src={getPieceAssetPath(piece.color, piece.type, pieceSet)}
                    />
                  )}
                </div>
              );
            })}
            {!playing && (
              <div
                className="square-grade-anchor pointer-events-none absolute"
                style={{
                  left: '62.5%',
                  top: '12.5%',
                  width: '12.5%',
                  height: '12.5%',
                  zIndex: 60,
                  transformStyle: 'preserve-3d',
                  transform: 'translateZ(52px)',
                }}
              >
                <MoveGradeBadge grade="brilliant" variant="board" animated={!still} pov3d />
              </div>
            )}
          </div>
        </div>
        {playing && <VoltBurst square="f7" piece="n" pieceSet={pieceSet} onFinish={finish} />}
      </div>
      <p>
        {still
          ? 'Motion is reduced. Brilliant moves show !!'
          : 'Only Brilliant moves trigger Volt. Blunders show a static ??'}
      </p>
      {!still && (
        <ChunkyButton
          variant="secondary"
          size="sm"
          className="w-full"
          onClick={playing ? finish : () => setPlaying(true)}
        >
          {playing ? 'Skip' : 'Replay Volt'}
        </ChunkyButton>
      )}
    </Dialog>
  );
}
