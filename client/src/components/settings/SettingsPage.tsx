import { useCallback, useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  LockKeyhole,
  MessageCircle,
  MousePointer2,
  RotateCw,
  Sparkles,
  Volume2,
  Zap,
} from 'lucide-react';
import { getBoardSquares, getPieceAssetPath, isLightSquare } from '@arcade-chess/shared';
import { VoltBurst } from '../board/VoltBurst';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import { CURSOR_STYLES, PIECE_SETS } from '../../lib/preferences';
import { soundEngine } from '../../lib/sfx';
import {
  BlueGemIcon,
  GoldCoinIcon,
  GoldRankCrest,
  WinStreakFlameIcon,
} from '../hud/ArcadeIcons';
import { Dialog, Nickname } from '../hud/NavOverlays';
import { LevelBar, type PreferencesProps } from '../hud/TopNavBar';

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
      if (preview || e.key !== 'Escape') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack, preview]);

  return (
    <main className="settings-page" aria-label="Profile and settings">
      <div className="settings-shell">
        <div className="settings-header">
          <button type="button" className="soft settings-back" onClick={onBack}>
            <ArrowLeft />
            {inMatch ? 'Back to match' : 'Back to play hub'}
          </button>
          <div className="settings-title">
            <h1>Profile &amp; Settings</h1>
            <p>
              {inMatch
                ? 'Your match is paused locally while you customize your setup.'
                : 'Customize your duelist profile, piece style, audio, and gameplay.'}
            </p>
          </div>
          <button type="button" className="primary settings-done" onClick={onBack}>
            Done
          </button>
        </div>

        <div className="settings-grid">
          {/* Left column: Profile summary + Identity & Pennant */}
          <div className="settings-col">
            <section className="settings-card" aria-label="Duelist profile">
              <div className="profile-hero">
                <img src="/assets/avatar-sam.png" alt="" className="profile-avatar" />
                <div className="profile-meta">
                  <h2>{displayName}</h2>
                  <span className="rank-pill">
                    <GoldRankCrest />
                    {profile.rankTitle}
                  </span>
                </div>
              </div>

              <div className="rewards">
                <LevelBar profile={profile} />
                <div className="balances">
                  <span className="hud-pill coins">
                    <GoldCoinIcon />
                    {profile.coins.toLocaleString()}
                  </span>
                  <span className="hud-pill gems">
                    <BlueGemIcon />
                    {profile.gems.toLocaleString()}
                  </span>
                  <span className="hud-pill streak">
                    <WinStreakFlameIcon />
                    {profile.winStreak} streak
                  </span>
                </div>
              </div>
            </section>

            <section className="settings-card" aria-label="Identity and pennant">
              <h3>Duelist identity</h3>
              {inRoom ? (
                <div className="room-lock-note">
                  <LockKeyhole />
                  <span>Nickname and pennant are locked while you are in an online friend room.</span>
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
            </section>
          </div>

          {/* Right column: Board pieces + Audio & Gameplay */}
          <div className="settings-col">
            <section className="settings-card" aria-label="Chess piece style">
              <h3>Board &amp; pieces</h3>
              <fieldset className="piece-choices settings-pieces">
                <legend>Chess piece set</legend>
                {PIECE_SETS.map((set) => (
                  <button
                    key={set.id}
                    type="button"
                    aria-pressed={p.pieceSet === set.id}
                    onClick={() => update({ pieceSet: set.id })}
                  >
                    <span className="piece-preview">
                      <img alt="" src={getPieceAssetPath('w', 'n', set.id)} />
                      <img alt="" src={getPieceAssetPath('b', 'k', set.id)} />
                    </span>
                    <span>{set.label}</span>
                  </button>
                ))}
              </fieldset>
            </section>

            <section className="settings-card" aria-label="Custom cursor style">
              <h3>Arcade cursor</h3>
              <fieldset className="cursor-choices">
                <legend>Choose your pointer pack</legend>
                {CURSOR_STYLES.map((style) => {
                  const selected = (p.cursorStyle ?? 'arcade-glove') === style.id;
                  return (
                    <button
                      key={style.id}
                      type="button"
                      className="cursor-option"
                      aria-pressed={selected}
                      onClick={() => update({ cursorStyle: style.id })}
                    >
                      <span className="cursor-sprites" aria-hidden="true">
                        {style.previews ? (
                          style.previews.map((src) => (
                            <img key={src} src={src} alt="" width={28} height={28} />
                          ))
                        ) : (
                          <MousePointer2 className="cursor-system-icon" />
                        )}
                      </span>
                      <span className="cursor-option-copy">
                        <b>{style.label}</b>
                        <small>{style.desc}</small>
                      </span>
                    </button>
                  );
                })}
              </fieldset>
              <div className="cursor-sandbox" aria-label="Hover zones to test active cursor">
                <span className="cursor-zone" data-zone="default">
                  Default
                </span>
                <button type="button" className="cursor-zone" data-zone="pointer">
                  Click / Bounce
                </button>
                <span className="cursor-zone" data-zone="grab">
                  Grab piece
                </span>
                <span className="cursor-zone" data-cursor-zone="wait">
                  Busy Clock
                </span>
                <button type="button" className="cursor-zone" data-zone="disabled" disabled>
                  Disabled
                </button>
              </div>
            </section>

            <section className="settings-card" aria-label="Audio and gameplay preferences">
              <h3>Audio, FX &amp; gameplay</h3>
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
                      Sparkles,
                      p.reducedFx,
                      () => update({ reducedFx: !p.reducedFx }),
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
                    <span className="toggle-copy">
                      <b>{text}</b>
                      <small>{desc}</small>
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
              <button className="soft volt-preview-button" type="button" onClick={() => setPreview(true)}>
                <Zap /> Preview Volt
              </button>
            </section>
          </div>
        </div>
      </div>
      {preview && (
        <VoltPreview pieceSet={p.pieceSet} reduced={p.reducedFx} onClose={() => setPreview(false)} />
      )}
    </main>
  );
}

const sample = new Chess('5r1k/pp3Npp/3p4/8/2Q5/8/Pq3PPP/6K1 b - - 1 1');

function VoltPreview({ pieceSet, reduced, onClose }: {
  pieceSet: string;
  reduced: boolean;
  onClose: () => void;
}) {
  const still = reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [playing, setPlaying] = useState(!still);
  const finish = useCallback(() => setPlaying(false), []);
  return (
    <Dialog title="Volt · Brilliant" onClose={onClose}>
      <div className="volt-preview-board" data-board-theme="emerald">
        {getBoardSquares('w').map((square) => {
          const piece = sample.get(square);
          return (
            <div key={square} data-square={square}
              className={'board-sq relative grid place-items-center ' + (isLightSquare(square) ? 'sq-light' : 'sq-dark')}>
              {piece && <img className="board-piece-img w-[91%]" alt=""
                src={getPieceAssetPath(piece.color, piece.type, pieceSet)} />}
              {square === 'f7' && !playing && <b className="square-grade brilliant">!!</b>}
            </div>
          );
        })}
        {playing && <VoltBurst square="f7" piece="n" pieceSet={pieceSet} onFinish={finish} />}
      </div>
      <p>{still ? 'Motion is reduced. Brilliant moves show !!' : 'Only Brilliant moves trigger Volt. Blunders show a static ??'}</p>
      {!still && <button className="soft" type="button" onClick={playing ? finish : () => setPlaying(true)}>
        {playing ? 'Skip' : 'Replay Volt'}
      </button>}
    </Dialog>
  );
}
