import { useState } from 'react';
import { Check, LockKeyhole, Sparkles } from 'lucide-react';
import {
  getPieceAssetPath,
  type BoardThemeId,
  type PennantFrameId,
  type TrailFxId,
  type UserPreferences,
} from '@arcade-chess/shared';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import {
  SHOP_CATALOG,
  type ProgressionState,
  type ShopCategory,
  type ShopItem,
} from '../../lib/progression';
import { BlueGemIcon, GoldCoinIcon, GoldRankCrest } from '../hud/ArcadeIcons';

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
    if (item.category === 'boards') return (preferences.boardTheme ?? 'emerald') === (item.value as BoardThemeId);
    if (item.category === 'trails') return (preferences.trailFx ?? 'cloud') === (item.value as TrailFxId);
    return (preferences.pennantFrame ?? 'classic') === (item.value as PennantFrameId);
  }

  function handleAction(item: ShopItem) {
    const owned = progression.ownedIds.includes(item.id);
    if (owned) {
      onEquip(item);
      setNotice(`Equipped ${item.name}!`);
      return;
    }
    const balance = item.currency === 'coins' ? profile.coins : profile.gems;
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
            <p>Unlock board themes, cartoon dash trails, and gilded pennant frames with your match rewards.</p>
          </div>
          <div className="dash-balances">
            <span className="hud-pill coins" data-reward-target="coins">
              <GoldCoinIcon />
              {profile.coins.toLocaleString()}
            </span>
            <span className="hud-pill gems" data-reward-target="gems">
              <BlueGemIcon />
              {profile.gems.toLocaleString()}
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
          <div className="shop-toast" role="status">
            <Sparkles />
            <span>{notice}</span>
          </div>
        )}

        <div className="shop-grid">
          {items.map((item) => {
            const owned = progression.ownedIds.includes(item.id);
            const equipped = isEquipped(item);
            const balance = item.currency === 'coins' ? profile.coins : profile.gems;
            const canAfford = owned || balance >= item.price;

            return (
              <article
                key={item.id}
                className={'dash-card shop-card' + (equipped ? ' equipped' : '')}
              >
                <div className="shop-preview" data-cat={item.category}>
                  {item.category === 'boards' ? (
                    <div
                      className="shop-board-swatch"
                      style={{
                        borderColor: item.swatch[2],
                        background: item.swatch[2],
                      }}
                    >
                      <div className="swatch-grid">
                        {[0, 1, 2, 3].map((idx) => (
                          <span
                            key={idx}
                            className="swatch-cell"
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
                              />
                            )}
                            {idx === 2 && (
                              <img
                                src={getPieceAssetPath('w', 'k', preferences.pieceSet)}
                                alt=""
                                draggable={false}
                              />
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : item.category === 'trails' ? (
                    <div className="shop-trail-swatch animated-trail-preview">
                      <span
                        className="puff p1"
                        style={{ background: item.swatch[0], borderColor: item.swatch[1] }}
                      />
                      <span
                        className="puff p2"
                        style={{ background: item.swatch[0], borderColor: item.swatch[1] }}
                      />
                      <span
                        className="puff p3"
                        style={{ background: item.swatch[2], borderColor: item.swatch[1] }}
                      />
                      <img
                        className="trail-preview-piece"
                        src={getPieceAssetPath('w', 'n', preferences.pieceSet)}
                        alt=""
                        draggable={false}
                      />
                    </div>
                  ) : (
                    <div
                      className="shop-frame-swatch"
                      style={{
                        background: `linear-gradient(145deg, ${item.swatch[0]}, ${item.swatch[1]})`,
                        borderColor: item.swatch[2],
                      }}
                    >
                      <img
                        className="frame-preview-champ"
                        src={ARCADE_EMOTES[(preferences.champion ?? 4) % ARCADE_EMOTES.length].image}
                        alt=""
                        draggable={false}
                      />
                      <GoldRankCrest />
                    </div>
                  )}
                </div>

                <div className="shop-info">
                  <div className="dash-card-head">
                    <h2>{item.name}</h2>
                    {equipped ? (
                      <span className="dash-ready-pill">Equipped</span>
                    ) : owned ? (
                      <small>Owned</small>
                    ) : (
                      <span className="shop-price-pill">
                        {item.currency === 'coins' ? <GoldCoinIcon /> : <BlueGemIcon />}
                        {item.price}
                      </span>
                    )}
                  </div>
                  <p>{item.desc}</p>
                </div>

                <button
                  type="button"
                  className={equipped ? 'soft' : owned ? 'primary' : canAfford ? 'primary' : 'soft'}
                  disabled={equipped}
                  onClick={() => handleAction(item)}
                >
                  {equipped ? (
                    <>
                      <Check />
                      Equipped
                    </>
                  ) : owned ? (
                    'Equip'
                  ) : canAfford ? (
                    `Unlock · ${item.price} ${item.currency}`
                  ) : (
                    <>
                      <LockKeyhole />
                      Need {item.price} {item.currency}
                    </>
                  )}
                </button>
              </article>
            );
          })}
        </div>
      </div>
    </main>
  );
}
