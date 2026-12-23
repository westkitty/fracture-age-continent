export type AgeNumber = 1 | 2 | 3 | 4 | 5;

export const enum BiomeId {
  Ocean = 0,
  FertileBasin = 1,
  HighlandForest = 2,
  MountainRock = 3,
  QuarryScarred = 4,
  InlandSea = 5,
  GlassedWasteland = 6,
  AshRevival = 7,
}

export const BIOME_NAMES: Record<BiomeId, string> = {
  [BiomeId.Ocean]: 'Coastal Sea',
  [BiomeId.FertileBasin]: 'Fertile Basin',
  [BiomeId.HighlandForest]: 'Highland Forest',
  [BiomeId.MountainRock]: 'Mountain Rock',
  [BiomeId.QuarryScarred]: 'Quarry-Scarred',
  [BiomeId.InlandSea]: 'Inland Sea (Flooded)',
  [BiomeId.GlassedWasteland]: 'Glassed Wasteland',
  [BiomeId.AshRevival]: 'Ash Revival',
};

export type StructureType =
  | 'stone_circle'
  | 'river_town'
  | 'sacred_grove'
  | 'sky_spire'
  | 'mana_dam'
  | 'arcane_obelisk'
  | 'aether_railway'
  | 'strip_quarry'
  | 'foundry_citadel'
  | 'survivor_settlement'
  | 'pilgrimage_sanctuary';

export type RuinState = 'weathered' | 'quarried' | 'revered' | 'submerged';

export interface StructureRecord {
  id: string;
  type: StructureType;
  name: string;
  province: string;
  originAge: AgeNumber;
  gx: number;
  gz: number;
  x: number;
  z: number;
  baseY: number;
  connectedToId?: string;
  breached?: boolean;
}

export interface RuinLayerRecord {
  id: string;
  sourceStructureId: string;
  sourceType: StructureType;
  name: string;
  province: string;
  originAge: AgeNumber;
  collapsedAge: AgeNumber;
  gx: number;
  gz: number;
  x: number;
  z: number;
  baseY: number;
  state: RuinState;
  intactRatio: number; // 1.0 intact ruin -> 0.35 heavily quarried
  quarriedAge?: AgeNumber;
  reveredAge?: AgeNumber;
}

export type ScarEventType =
  | 'dam_breach'
  | 'arcane_sundering'
  | 'empire_collapse'
  | 'strip_quarry'
  | 'ruin_quarry'
  | 'ruin_revere';

export interface ScarEvent {
  id: string;
  type: ScarEventType;
  age: AgeNumber;
  title: string;
  description: string;
  province: string;
  x: number;
  z: number;
  radius: number;
  timestamp: number;
}

export interface ChronicleEntry {
  id: string;
  age: AgeNumber;
  kind: 'age' | 'build' | 'scar' | 'ruin';
  title: string;
  detail: string;
  province: string;
  timestamp: number;
}

export interface EraSnapshot {
  age: AgeNumber;
  title: string;
  subtitle: string;
  heights: number[];      // length GRID_SIZE * GRID_SIZE
  waterLevel: number[];   // length GRID_SIZE * GRID_SIZE (0 = no inland water, >0 = inland sea surface Y)
  biomes: number[];       // length GRID_SIZE * GRID_SIZE (BiomeId)
  structures: StructureRecord[];
  ruins: RuinLayerRecord[];
  events: ScarEvent[];
  population: number;
  hubris: number;
  arcanePower: number;
  stoneStock: number;
}

export interface WorldState {
  version: number;
  worldName: string;
  seed: number;
  currentAge: AgeNumber;
  viewingAge: AgeNumber;
  highestUnlockedAge: AgeNumber;
  snapshots: Record<AgeNumber, EraSnapshot>;
  chronicle: ChronicleEntry[];
  lastSavedAt: number;
}

export interface AgeMetadata {
  age: AgeNumber;
  roman: string;
  title: string;
  subtitle: string;
  summary: string;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  sunColor: string;
  ambientColor: string;
}

export const AGE_META: Record<AgeNumber, AgeMetadata> = {
  1: {
    age: 1,
    roman: 'I',
    title: 'Mythic Dawn',
    subtitle: 'Stone Circles & River Towns',
    summary: 'Early clans raise standing stones, tend sacred groves, and settle the verdant Oakhaven river valley.',
    skyTop: '#2c5d8a',
    skyHorizon: '#d9c5a0',
    fogColor: '#c9bfa8',
    sunColor: '#fff1d0',
    ambientColor: '#7ea3c4',
  },
  2: {
    age: 2,
    roman: 'II',
    title: 'Sorcerer-Kings',
    subtitle: 'Sky-Spires & Mana Dams',
    summary: 'Arcane monarchs dam Highreach Gorge, raise alabaster sky-spires, and channel ley-energy across Vaelora.',
    skyTop: '#232854',
    skyHorizon: '#b8886e',
    fogColor: '#8d7982',
    sunColor: '#ffd9a8',
    ambientColor: '#807ab8',
  },
  3: {
    age: 3,
    roman: 'III',
    title: 'Arcane Industrial',
    subtitle: 'Aether Railways & Strip-Quarries',
    summary: 'Foundry citadels strip-mine the Ironsteppe and span the continent with glowing aether rail viaducts.',
    skyTop: '#3e3936',
    skyHorizon: '#c29463',
    fogColor: '#9e8468',
    sunColor: '#ffbe78',
    ambientColor: '#8a7a6a',
  },
  4: {
    age: 4,
    roman: 'IV',
    title: 'The Great Fracture',
    subtitle: 'Dam Breaches & Arcane Sundering',
    summary: 'Hubris breaks the continent: breached dams drown valleys, forbidden weapons glass provinces, and empires fall.',
    skyTop: '#291518',
    skyHorizon: '#9e442b',
    fogColor: '#5c2d25',
    sunColor: '#ff6e40',
    ambientColor: '#75413a',
  },
  5: {
    age: 5,
    roman: 'V',
    title: 'Ash Revival',
    subtitle: 'Rebuilding Amidst Colossal Ruins',
    summary: 'Survivors settle in the shadow of dead empires—quarrying fallen spires for stone or revering them as shrines.',
    skyTop: '#2c3d4f',
    skyHorizon: '#c9b393',
    fogColor: '#999287',
    sunColor: '#ffe3b3',
    ambientColor: '#7d8a96',
  },
};

export interface PresetSite {
  key: string;
  label: string;
  province: string;
  gx: number;
  gz: number;
  recommendedFor: StructureType[];
}

export const STRUCTURE_LABELS: Record<StructureType, string> = {
  stone_circle: 'Stone Circle',
  river_town: 'River Town',
  sacred_grove: 'Sacred Grove',
  sky_spire: 'Sky-Spire',
  mana_dam: 'Mana Dam',
  arcane_obelisk: 'Arcane Obelisk',
  aether_railway: 'Aether Railway',
  strip_quarry: 'Strip-Quarry',
  foundry_citadel: 'Foundry Citadel',
  survivor_settlement: 'Survivor Settlement',
  pilgrimage_sanctuary: 'Pilgrimage Sanctuary',
};
