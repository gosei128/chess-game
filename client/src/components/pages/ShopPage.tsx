import { useState } from 'react';
import { Check, LockKeyhole } from 'lucide-react';
import {
  getPieceAssetPath,
  type BoardThemeId,
  type PennantFrameId,
  type TrailFxId,
  type UserPreferences,
} from '@arcade-chess/shared';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import { cn } from '../../lib/cn';
import {
  SHOP_CATALOG,
  type ProgressionState,
  type ShopCategory,
  type ShopItem,
} from '../../lib/progression';
import { DiamondIcon, GoldRankCrest } from '../hud/ArcadeIcons';
import { ChunkyButton, IvoryCard, PillBadge } from '../ui';

interface ShopPageProps {
  profile: ArcadeProfile;
  preferences: UserPreferences;
  progression: ProgressionState;
  onBuyAndEquip: (item: ShopItem) => void;
  onEquip: (item: ShopItem) => void;
}

const CATEGORY_TABS: ReadonlyArray<{ id: ShopCategory; label: string }> = [
  { id: 'boards', label: 'Board Themes' },
  { id: 'trails', label: 'Dash FX' },
  { id: 'frames', label: 'Pennant Frames' },
];

export function ShopPage({
  profile,
  preferences,
  progression,
  onBuyAndEquip,
  onEquip,
}: ShopPageProps) {
  const [category, setCategory] = useState<ShopCategory>('boards');
  const [notice, setNotice] = useState('');

  const items = SHOP_CATALOG.filter((item) => item.category === category);

  function isEquipped(item: ShopItem): boolean {
    if (item.category === 'boards') {
      return (preferences.boardTheme ?? 'ivory') === (item.value as BoardThemeId);
    }
    if (item.category === 'trails') {
      return (preferences.trailFx ?? 'cloud') === (item.value as TrailFxId);
    }
    return (preferences.pennantFrame ?? 'classic') === (item.value as PennantFrameId);
  }

  function handleAction(item: ShopItem) {
    const owned = progression.ownedIds.includes(item.id);
    if (owned) {
      onEquip(item);
      setNotice(`Equipped ${item.name}!`);
      return;
    }
    const balance = profile.diamonds;
    if (balance < item.price) {
      setNotice(`Not enough ${item.currency} — earn more by playing matches & claiming quests!`);
      return;
    }
    onBuyAndEquip(item);
    setNotice(`Unlocked & equipped ${item.name}!`);
  }

  return (
    <main className="subpage" aria-label="Arcade Shop">
      <div className="subpage-shell">
        <header className="subpage-header">
          <div>
            <h1>Arcade Shop</h1>
            <p>
              Unlock board themes, cartoon dash trails, and gilded pennant frames with your match
              rewards.
            </p>
          </div>
          <div className="dash-balances">
            <span className="hud-pill diamonds" title="Diamonds" data-reward-target="diamonds">
              <DiamondIcon value={profile.diamonds} />
              {profile.diamonds.toLocaleString()}
            </span>
          </div>
        </header>

        <div className="subpage-tabs" role="tablist" aria-label="Shop categories">
          {CATEGORY_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={category === t.id}
              aria-pressed={category === t.id}
              className="dash-chip mode-tab"
              onClick={() => {
                setCategory(t.id);
                setNotice('');
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {notice && (
          <div
            className="inline-flex w-max max-w-full items-center gap-2 rounded-xl border-2 border-mint bg-mint-tint px-3.5 py-2.5 font-display text-[13.5px] leading-tight text-mint-ink shadow-lip-sm"
            role="status"
          >
            <span>{notice}</span>
          </div>
        )}

        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-[18px]">
          {items.map((item) => {
            const owned = progression.ownedIds.includes(item.id);
            const equipped = isEquipped(item);
            const balance = profile.diamonds;
            const canAfford = owned || balance >= item.price;

            return (
              <IvoryCard
                key={item.id}
                className={cn(
                  'flex flex-col justify-between gap-3.5 p-4',
                  equipped && 'border-mint shadow-lip-mint',
                )}
              >
                <div
                  className={cn(
                    'grid h-[112px] place-items-center rounded-[14px] border-2 border-sand bg-surface-2',
                    item.category === 'boards' &&
                      '[perspective:420px] [perspective-origin:50%_36%]',
                  )}
                >
                  {item.category === 'boards' ? (
                    <div
                      className="size-20 rounded-[10px] border-2 p-[5px] shadow-[0_7px_0_#1D2432] [transform-origin:50%_54%] [transform-style:preserve-3d] [transform:rotateX(21deg)]"
                      style={{
                        borderColor: item.swatch[2],
                        background: item.swatch[2],
                      }}
                    >
                      <div className="grid size-full grid-cols-2 grid-rows-2 rounded [transform-style:preserve-3d]">
                        {[0, 1, 2, 3].map((idx) => (
                          <span
                            key={idx}
                            className={cn(
                              'grid place-items-center [transform-style:preserve-3d]',
                              idx === 0 && 'rounded-tl',
                              idx === 1 && 'rounded-tr',
                              idx === 2 && 'z-[2] rounded-bl',
                              idx === 3 && 'z-[2] rounded-br',
                            )}
                            style={{
                              background:
                                idx === 0 || idx === 3 ? item.swatch[0] : item.swatch[1],
                            }}
                          >
                            {idx === 1 && (
                              <img
                                src={getPieceAssetPath('b', 'n', preferences.pieceSet)}
                                alt=""
                                draggable={false}
                                className="size-[84%] object-contain drop-shadow-[0_2px_1.5px_rgba(6,12,28,0.55)] [transform-origin:50%_87%] [transform:translateZ(2px)_rotateX(-21deg)_translateY(-10%)_scale(1.14)]"
                              />
                            )}
                            {idx === 2 && (
                              <img
                                src={getPieceAssetPath('w', 'k', preferences.pieceSet)}
                                alt=""
                                draggable={false}
                                className="size-[84%] object-contain drop-shadow-[0_2px_1.5px_rgba(6,12,28,0.55)] [transform-origin:50%_87%] [transform:translateZ(2px)_rotateX(-21deg)_translateY(-10%)_scale(1.14)]"
                              />
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : item.category === 'trails' ? (
                    <div className="relative flex h-[60px] w-[110px] items-center justify-end">
                      <span
                        className="absolute top-[14px] left-3 size-[34px] animate-[shop-puff-pulse_2.2s_ease-in-out_infinite] rounded-full border-[3px] shadow-[0_3px_0_rgba(9,15,36,0.45)]"
                        style={{ background: item.swatch[0], borderColor: item.swatch[1] }}
                      />
                      <span
                        className="absolute top-1.5 left-[34px] size-[44px] animate-[shop-puff-pulse_2.2s_ease-in-out_0.25s_infinite] rounded-full border-[3px] shadow-[0_3px_0_rgba(9,15,36,0.45)]"
                        style={{ background: item.swatch[0], borderColor: item.swatch[1] }}
                      />
                      <span
                        className="absolute top-[18px] left-[68px] size-7 animate-[shop-puff-pulse_2.2s_ease-in-out_0.5s_infinite] rounded-full border-[3px] shadow-[0_3px_0_rgba(9,15,36,0.45)]"
                        style={{ background: item.swatch[2], borderColor: item.swatch[1] }}
                      />
                      <img
                        className="relative z-[2] ml-1 size-[34px] animate-[shop-knight-hop_2.2s_ease-in-out_infinite] object-contain drop-shadow-[0_3px_3px_rgba(6,12,28,0.65)]"
                        src={getPieceAssetPath('w', 'n', preferences.pieceSet)}
                        alt=""
                        draggable={false}
                      />
                    </div>
                  ) : (
                    <div
                      className="grid h-[76px] w-[68px] place-items-center border-[3px] drop-shadow-[0_4px_0_#1D2432] [clip-path:polygon(0_0,100%_0,100%_80%,50%_100%,0_80%)]"
                      style={{
                        background: item.swatch[0],
                        borderColor: item.swatch[2],
                      }}
                    >
                      <div className="flex items-center justify-center">
                        <img
                          className="mr-0.5 size-[34px] object-contain drop-shadow-[0_2px_2px_rgba(6,12,28,0.6)]"
                          src={
                            ARCADE_EMOTES[(preferences.champion ?? 4) % ARCADE_EMOTES.length].image
                          }
                          alt=""
                          draggable={false}
                        />
                        <span className="[&_svg]:size-6">
                          <GoldRankCrest />
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="m-0 font-display text-lg leading-tight font-normal text-ink">
                      {item.name}
                    </h2>
                    {equipped ? (
                      <PillBadge tone="mint">Equipped</PillBadge>
                    ) : owned ? (
                      <span className="font-mono text-xs font-bold text-muted">Owned</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-[9px] border-2 border-sand bg-surface-2 px-2 py-1 font-mono text-[13px] leading-none font-extrabold text-cobalt-lip [&_svg]:size-4">
                        <DiamondIcon />
                        {item.price}
                      </span>
                    )}
                  </div>
                  <p className="m-0 text-[13px] leading-snug font-medium text-muted">{item.desc}</p>
                </div>

                <ChunkyButton
                  variant={equipped ? 'secondary' : canAfford ? 'primary' : 'secondary'}
                  size="sm"
                  disabled={equipped}
                  className="w-full"
                  onClick={() => handleAction(item)}
                >
                  {equipped ? (
                    <>
                      <Check className="size-4" />
                      Equipped
                    </>
                  ) : owned ? (
                    'Equip'
                  ) : canAfford ? (
                    `Unlock · ${item.price} ${item.currency}`
                  ) : (
                    <>
                      <LockKeyhole className="size-4" />
                      Need {item.price} {item.currency}
                    </>
                  )}
                </ChunkyButton>
              </IvoryCard>
            );
          })}
        </div>
      </div>
    </main>
  );
}
