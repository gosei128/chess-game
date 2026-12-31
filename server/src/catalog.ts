export interface ServerCatalogItem {
  sku: string;
  category: 'boards' | 'trails' | 'frames' | 'feature';
  name: string;
  price: number;
  currency: 'coins' | 'gems';
  tier: 'free' | 'pro';
}

export const DEFAULT_OWNED_SKUS: readonly string[] = [
  'board-ivory',
  'board-emerald',
  'trail-cloud',
  'frame-classic',
];

export const SERVER_CATALOG: ReadonlyMap<string, ServerCatalogItem> = new Map([
  ['board-ivory', { sku: 'board-ivory', category: 'boards', name: 'Grandmaster Ivory', price: 0, currency: 'coins', tier: 'free' }],
  ['board-emerald', { sku: 'board-emerald', category: 'boards', name: 'Tournament Emerald', price: 0, currency: 'coins', tier: 'free' }],
  ['board-midnight', { sku: 'board-midnight', category: 'boards', name: 'Royal Midnight', price: 350, currency: 'coins', tier: 'free' }],
  ['board-sandstone', { sku: 'board-sandstone', category: 'boards', name: 'Sandstone Gold', price: 450, currency: 'coins', tier: 'free' }],
  ['board-obsidian', { sku: 'board-obsidian', category: 'boards', name: 'Obsidian Crown', price: 140, currency: 'gems', tier: 'free' }],
  ['trail-cloud', { sku: 'trail-cloud', category: 'trails', name: 'Cloud Poof', price: 0, currency: 'coins', tier: 'free' }],
  ['trail-gold', { sku: 'trail-gold', category: 'trails', name: 'Solar Sparks', price: 400, currency: 'coins', tier: 'free' }],
  ['trail-frost', { sku: 'trail-frost', category: 'trails', name: 'Frost Mist', price: 120, currency: 'gems', tier: 'free' }],
  ['frame-classic', { sku: 'frame-classic', category: 'frames', name: 'Royal Cloth', price: 0, currency: 'coins', tier: 'free' }],
  ['frame-champion', { sku: 'frame-champion', category: 'frames', name: 'Champion Gold Trim', price: 180, currency: 'gems', tier: 'free' }],
]);

export interface ServerQuestReward {
  id: string;
  xp: number;
  coins: number;
  gems: number;
}

export const SERVER_QUESTS: ReadonlyMap<string, ServerQuestReward> = new Map([
  ['castle-early', { id: 'castle-early', xp: 75, coins: 60, gems: 0 }],
  ['knight-fork', { id: 'knight-fork', xp: 100, coins: 85, gems: 0 }],
  ['piece-hunter', { id: 'piece-hunter', xp: 120, coins: 100, gems: 0 }],
  ['arena-victor', { id: 'arena-victor', xp: 150, coins: 120, gems: 25 }],
  ['daily-puzzle', { id: 'daily-puzzle', xp: 90, coins: 75, gems: 15 }],
]);
