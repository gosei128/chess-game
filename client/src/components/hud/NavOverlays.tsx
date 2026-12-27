import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Check,
  X,
  Crown,
  Volume2,
  Sparkles,
  RotateCw,
  MessageCircle,
  LockKeyhole,
} from 'lucide-react';
import { getPieceAssetPath } from '@arcade-chess/shared';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import { PIECE_SETS } from '../../lib/preferences';
import { BlueGemIcon, GoldCoinIcon, WinStreakFlameIcon } from './ArcadeIcons';
import { LevelBar, type PreferencesProps, type Section } from './TopNavBar';
import type { LiveQuestStatus } from './ArcadeRightRail';
import { EmoteBubble } from './EmoteBubble';

const LEADERBOARD_ENTRIES = [
  { rank: 1, name: 'RookSmasher99', level: 29, tier: 'GOLD I', wins: 142, streak: 9 },
  { rank: 2, name: 'QueenGambit_X', level: 26, tier: 'GOLD II', wins: 128, streak: 6 },
  { rank: 3, name: 'Giga_Knight', level: 22, tier: 'IRON III', wins: 94, streak: 4 },
  { rank: 4, name: 'Tactician_Sam', level: 18, tier: 'GOLD III', wins: 81, streak: 3, isYou: true },
  { rank: 5, name: 'ForkMaster_Kai', level: 16, tier: 'SILVER I', wins: 67, streak: 2 },
];

const SHOP_ITEMS = [
  {
    id: 'wood-pro',
    name: 'Tournament Emerald Board',
    desc: 'Carved wooden frame with jade and cream squares.',
    price: 0,
    currency: 'coins' as const,
    owned: true,
  },
  {
    id: 'golden-trail',
    name: 'Lightning Move Trail',
    desc: 'Radiant golden move path and spark impact shards on every capture.',
    price: 0,
    currency: 'coins' as const,
    owned: true,
  },
  {
    id: 'emote-pack',
    name: 'Royal Reactions Bundle',
    desc: 'All 6 animated chess piece emotes bound to hotkeys [1-6].',
    price: 450,
    currency: 'coins' as const,
    owned: true,
  },
  {
    id: 'crown-frame',
    name: 'Champion Crest Frame',
    desc: 'A gold trim for your player pennant.',
    price: 180,
    currency: 'gems' as const,
    owned: false,
  },
];

export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet">
        <div className="sheet-heading">
          <h2>{title}</h2>
          <button onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Nickname({ preferences: p, onUpdatePreferences: update }: PreferencesProps) {
  return (
    <label>
      Nickname
      <input
        maxLength={18}
        value={p.nickname}
        placeholder="Sam"
        autoComplete="off"
        onChange={(e) => update({ nickname: e.target.value })}
        onBlur={() => update({ nickname: p.nickname.trim() || 'Sam' })}
      />
    </label>
  );
}

export function ProfileSettingsModal({
  profile,
  muted,
  toggle,
  onClose,
  inRoom,
  ...props
}: PreferencesProps & {
  profile: ArcadeProfile;
  muted: boolean;
  toggle: () => void;
  onClose: () => void;
  inRoom: boolean;
}) {
  const { preferences: p, onUpdatePreferences: update } = props;
  return (
    <Dialog title="Profile & settings" onClose={onClose}>
      <div className="rewards">
        <LevelBar profile={profile} />
        <div className="balances">
          <span>
            <GoldCoinIcon />
            {profile.coins}
          </span>
          <span>
            <BlueGemIcon />
            {profile.gems}
          </span>
          <span>
            <WinStreakFlameIcon />
            {profile.winStreak} streak
          </span>
        </div>
      </div>
      {!inRoom && (
        <>
          <Nickname {...props} />
          <fieldset className="crest-choices">
            <legend>Your pennant</legend>
            {ARCADE_EMOTES.map((e) => (
              <button
                key={e.id}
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
      <fieldset className="piece-choices">
        <legend>Chess pieces</legend>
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
      <div className="toggles">
        {(
          [
            [
              'Sound effects',
              Volume2,
              p.soundEnabled,
              () => update({ soundEnabled: !p.soundEnabled }),
            ],
            ['Reduced FX', Sparkles, p.reducedFx, () => update({ reducedFx: !p.reducedFx })],
            ['Mute opponent', MessageCircle, muted, toggle],
            [
              'Auto-flip in pass and play',
              RotateCw,
              p.autoFlipSolo,
              () => update({ autoFlipSolo: !p.autoFlipSolo }),
            ],
          ] as const
        ).map(([text, Icon, on, click]) => (
          <button key={text} role="switch" aria-checked={on} onClick={click}>
            <Icon />
            {text}
            <i />
          </button>
        ))}
      </div>
      <button className="primary" onClick={onClose}>
        Done
      </button>
    </Dialog>
  );
}

export function NavTabOverlay({
  tab,
  profile,
  quests,
  onClose,
  name,
}: {
  tab: Section;
  profile: ArcadeProfile;
  quests: LiveQuestStatus;
  onClose: () => void;
  name: string;
}) {
  const [preview, setPreview] = useState(0);
  return (
    <Dialog title={tab} onClose={onClose}>
      {tab === 'Quests' && (
        <>
          <p>Earn extra XP during a match.</p>
          {(
            [
              ['Castle early', 'Castle within your first ten moves.', 75, quests.castleBeforeTen],
              [
                'Knight fork',
                'Attack two enemy pieces other than pawns with one knight move.',
                100,
                quests.knightForkExecuted,
              ],
            ] as const
          ).map(([label, desc, xp, done]) => (
            <article key={label}>
              <h3>
                {label}
                <strong>{done ? <Check /> : '+' + xp + ' XP'}</strong>
              </h3>
              <p>{desc}</p>
            </article>
          ))}
        </>
      )}
      {tab === 'Leaderboards' && (
        <>
          <p>Sample standings · local preview</p>
          {LEADERBOARD_ENTRIES.map((row) => (
            <div className={'standing' + (row.isYou ? ' mine' : '')} key={row.rank}>
              <strong>#{row.rank}</strong>
              <div>
                <h3>{row.isYou ? name : row.name}</h3>
                <small>
                  {row.tier} · Lv. {row.isYou ? profile.level : row.level}
                </small>
              </div>
              <div>
                {row.wins} wins<small>{row.isYou ? profile.winStreak : row.streak} streak</small>
              </div>
            </div>
          ))}
        </>
      )}
      {tab === 'Emotes' && (
        <>
          <p>Preview a reaction or use keys 1–6 during play.</p>
          <div className="sample">
            <EmoteBubble key={preview} emote={ARCADE_EMOTES[preview]} />
          </div>
          <div className="stickers">
            {ARCADE_EMOTES.map((e, i) => (
              <button key={e.id} aria-pressed={preview === i} onClick={() => setPreview(i)}>
                <img src={e.image} alt={e.label} />
                <kbd>{e.hotkey}</kbd>
              </button>
            ))}
          </div>
        </>
      )}
      {tab === 'Shop' && (
        <>
          <p>Collection preview</p>
          {SHOP_ITEMS.map((item) => (
            <article key={item.id}>
              <h3>
                {item.name}
                <strong>{item.owned ? <Check /> : <LockKeyhole />}</strong>
              </h3>
              <p>{item.desc}</p>
              <small>{item.owned ? 'Owned' : item.price + ' gems · Coming soon'}</small>
            </article>
          ))}
        </>
      )}
      <button className="soft" onClick={onClose}>
        <Crown />
        Back to play hub
      </button>
    </Dialog>
  );
}
