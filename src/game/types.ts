export type PetId = 'boba' | 'taetae' | 'luna' | 'sugar';
export type SceneId = 'home' | PetId;
export type InteractionMode = 'idle' | 'feed' | 'bathe' | 'play' | 'game' | 'sleep';
export type BathTool = 'sponge' | 'shower';
export type PetAction =
  | 'none'
  | 'sit'
  | 'wave'
  | 'bow'
  | 'stretch'
  | 'spin'
  | 'roll'
  | 'shake'
  | 'jump';

export interface FoodSpec {
  id: string;
  emoji: string;
  label: string;
  value: number;
  isFavourite: boolean;
}

export interface PetMeta {
  id: PetId;
  name: string;
  title: string;
  biome: string;
  emoji: string;
  toyEmoji: string;
  favName: string;
  color: number;
  accentHex: string;
  foods: FoodSpec[];
}

export const PETS: Record<PetId, PetMeta> = {
  boba: {
    id: 'boba',
    name: 'Boba',
    title: 'Baby Panda',
    biome: 'Bamboo Sanctuary',
    emoji: '🐼',
    toyEmoji: '🎾',
    favName: 'bamboo',
    color: 0x7ee08a,
    accentHex: '#7ee08a',
    foods: [
      { id: 'bamboo', emoji: '🎋', label: 'Bamboo', value: 30, isFavourite: true },
      { id: 'apple', emoji: '🍎', label: 'Apple', value: 14, isFavourite: false },
      { id: 'carrot', emoji: '🥕', label: 'Carrot', value: 10, isFavourite: false },
    ],
  },
  taetae: {
    id: 'taetae',
    name: 'TaeTae',
    title: 'Tiger Cub',
    biome: 'Tropical Jungle',
    emoji: '🐯',
    toyEmoji: '⚽',
    favName: 'meat',
    color: 0xffa844,
    accentHex: '#ffa844',
    foods: [
      { id: 'meat', emoji: '🍖', label: 'Meat', value: 30, isFavourite: true },
      { id: 'fish', emoji: '🐟', label: 'Fish', value: 14, isFavourite: false },
      { id: 'steak', emoji: '🥩', label: 'Steak', value: 16, isFavourite: false },
    ],
  },
  luna: {
    id: 'luna',
    name: 'Luna',
    title: 'White Wolf',
    biome: 'Moonlight Kingdom',
    emoji: '🐺',
    toyEmoji: '🦴',
    favName: 'venison',
    color: 0x8fc8ff,
    accentHex: '#8fc8ff',
    foods: [
      { id: 'venison', emoji: '🥩', label: 'Venison', value: 30, isFavourite: true },
      { id: 'poultry', emoji: '🍗', label: 'Poultry', value: 16, isFavourite: false },
      { id: 'salmon', emoji: '🐟', label: 'Salmon', value: 12, isFavourite: false },
    ],
  },
  sugar: {
    id: 'sugar',
    name: 'Sugar',
    title: 'Orange Kitten',
    biome: 'Blossom Meadow',
    emoji: '🐱',
    toyEmoji: '🧶',
    favName: 'fish',
    color: 0xff96cc,
    accentHex: '#ff96cc',
    foods: [
      { id: 'fish', emoji: '🐟', label: 'Fish', value: 30, isFavourite: true },
      { id: 'milk', emoji: '🥛', label: 'Milk', value: 14, isFavourite: false },
      { id: 'chicken', emoji: '🍗', label: 'Chicken', value: 12, isFavourite: false },
    ],
  },
};

export const PET_TRICKS: { id: PetAction; label: string }[] = [
  { id: 'sit', label: 'Sit' },
  { id: 'wave', label: 'Wave' },
  { id: 'bow', label: 'Play Bow' },
  { id: 'stretch', label: 'Stretch' },
  { id: 'jump', label: 'Jump' },
  { id: 'spin', label: 'Spin' },
  { id: 'roll', label: 'Roll Over' },
  { id: 'shake', label: 'Shake' },
];

export const PET_ORDER: PetId[] = ['boba', 'taetae', 'luna', 'sugar'];
export const AVATARS = ['🧚', '🧙‍♀️', '🦊', '🌙', '🧝', '🐉'] as const;

export interface PetStats {
  hun: number;
  hap: number;
  ene: number;
  cle: number;
  bond: number;
}

export interface PlayerProfile {
  name: string;
  av: number;
  joined: number;
  acts: number;
  best: number;
  secs: number;
}

export interface SaveState {
  coins: number;
  pets: Record<PetId, PetStats>;
  u: PlayerProfile;
}

export interface GameHudSnapshot {
  scene: SceneId;
  mode: InteractionMode;
  activeAction: PetAction;
  bathTool: BathTool;
  coins: number;
  musicOn: boolean;
  message: string;
  fading: boolean;
  stats: PetStats | null;
  profile: PlayerProfile;
  totalBond: number;
  trainerLevel: number;
  daysPlayed: number;
  magicGame: {
    score: number;
    timeLeft: number;
  } | null;
  webglError: string | null;
}

export const STORAGE_KEY = 'petopia2';

export function createDefaultProfile(): PlayerProfile {
  return {
    name: 'Little Explorer',
    av: 0,
    joined: Date.now(),
    acts: 0,
    best: 0,
    secs: 0,
  };
}

export function createDefaultPetStats(): PetStats {
  return { hun: 70, hap: 70, ene: 70, cle: 70, bond: 0 };
}

export function clampStats(p: PetStats): void {
  p.hun = Math.max(0, Math.min(100, p.hun));
  p.hap = Math.max(0, Math.min(100, p.hap));
  p.ene = Math.max(0, Math.min(100, p.ene));
  p.cle = Math.max(0, Math.min(100, p.cle));
  p.bond = Math.max(0, p.bond);
}

export function loadSaveState(): SaveState {
  const base: SaveState = {
    coins: 20,
    pets: {
      boba: createDefaultPetStats(),
      taetae: createDefaultPetStats(),
      luna: createDefaultPetStats(),
      sugar: createDefaultPetStats(),
    },
    u: createDefaultProfile(),
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    if (typeof parsed.coins === 'number' && Number.isFinite(parsed.coins)) {
      base.coins = parsed.coins;
    }
    if (parsed.u) {
      base.u = { ...createDefaultProfile(), ...parsed.u };
    }
    if (parsed.pets) {
      for (const id of PET_ORDER) {
        if (parsed.pets[id]) {
          base.pets[id] = { ...createDefaultPetStats(), ...parsed.pets[id] };
          clampStats(base.pets[id]);
        }
      }
    }
  } catch {
    // Ignore malformed local storage
  }
  return base;
}

export function persistSaveState(state: SaveState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage quota or restricted mode
  }
}
