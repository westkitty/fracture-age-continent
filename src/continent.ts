import {
  AGE_META,
  AgeNumber,
  BiomeId,
  EraSnapshot,
  PresetSite,
  RuinLayerRecord,
  ScarEvent,
  StructureRecord,
  StructureType,
  WorldState,
} from './types';

export const GRID_SIZE = 80;
export const WORLD_SIZE = 120;
export const SEA_LEVEL = 0.0;
export const FLOOD_WATER_Y = 3.25;

export function gridIndex(gx: number, gz: number): number {
  return gz * GRID_SIZE + gx;
}

export function gridToWorld(g: number): number {
  return (g / (GRID_SIZE - 1) - 0.5) * WORLD_SIZE;
}

export function worldToGrid(w: number): number {
  const g = Math.round(((w / WORLD_SIZE) + 0.5) * (GRID_SIZE - 1));
  return Math.max(0, Math.min(GRID_SIZE - 1, g));
}

// Deterministic hash noise for reproducible continent terrain
function hash2(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, z: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * (smoothNoise(x * freq, z * freq, seed + i * 97) * 2 - 1);
    freq *= 2.05;
    amp *= 0.5;
  }
  return value;
}

function gaussian(x: number, z: number, cx: number, cz: number, rx: number, rz: number): number {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return Math.exp(-(dx * dx + dz * dz));
}

export function provinceForCoords(x: number, z: number): string {
  if (x < -8 && z < -8) return 'Highreach';
  if (x >= -24 && x <= 8 && z >= -6 && z <= 26) return 'Oakhaven Basin';
  if (x > 6 && z >= -16 && z <= 12) return 'Cindervale';
  if (x >= 4 && z < -16) return 'Ironsteppe';
  if (z > 14 && x > 4) return 'Ashen Coast';
  return 'Vaelora Midlands';
}

export const PRESET_SITES: PresetSite[] = [
  {
    key: 'oakhaven_ford',
    label: 'Oakhaven Ford',
    province: 'Oakhaven Basin',
    gx: 34,
    gz: 46,
    recommendedFor: ['river_town', 'survivor_settlement'],
  },
  {
    key: 'oakhaven_meadow',
    label: 'Oakhaven Meadow',
    province: 'Oakhaven Basin',
    gx: 38,
    gz: 50,
    recommendedFor: ['sacred_grove', 'river_town'],
  },
  {
    key: 'ashen_headland',
    label: 'Ashen Headland',
    province: 'Ashen Coast',
    gx: 52,
    gz: 55,
    recommendedFor: ['stone_circle', 'pilgrimage_sanctuary'],
  },
  {
    key: 'highreach_gorge',
    label: 'Highreach Gorge',
    province: 'Highreach',
    gx: 32,
    gz: 33,
    recommendedFor: ['mana_dam'],
  },
  {
    key: 'cindervale_crown',
    label: 'Cindervale Crown',
    province: 'Cindervale',
    gx: 54,
    gz: 38,
    recommendedFor: ['sky_spire', 'arcane_obelisk', 'survivor_settlement'],
  },
  {
    key: 'highreach_crest',
    label: 'Highreach Crest',
    province: 'Highreach',
    gx: 25,
    gz: 28,
    recommendedFor: ['sky_spire', 'arcane_obelisk'],
  },
  {
    key: 'ironsteppe_pit',
    label: 'Ironsteppe Ridge',
    province: 'Ironsteppe',
    gx: 53,
    gz: 23,
    recommendedFor: ['strip_quarry', 'foundry_citadel'],
  },
  {
    key: 'ironsteppe_forge',
    label: 'Ironsteppe Bastion',
    province: 'Ironsteppe',
    gx: 45,
    gz: 25,
    recommendedFor: ['foundry_citadel', 'aether_railway'],
  },
  {
    key: 'midlands_junction',
    label: 'Vaelora Crossing',
    province: 'Vaelora Midlands',
    gx: 45,
    gz: 39,
    recommendedFor: ['aether_railway', 'survivor_settlement', 'pilgrimage_sanctuary'],
  },
];

export function generateBaseContinent(seed = 4072): {
  heights: number[];
  waterLevel: number[];
  biomes: number[];
} {
  const count = GRID_SIZE * GRID_SIZE;
  const heights = new Array<number>(count);
  const waterLevel = new Array<number>(count).fill(0);
  const biomes = new Array<number>(count).fill(BiomeId.Ocean);

  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const x = gridToWorld(gx);
      const z = gridToWorld(gz);
      const idx = gridIndex(gx, gz);

      // Organic continent silhouette
      const angle = Math.atan2(z, x);
      const coastWarp = 1 + 0.14 * Math.sin(angle * 3 + 0.6) + 0.08 * Math.cos(angle * 5 - 0.9);
      const radial = Math.hypot(x * 0.95, z * 1.05) / (46 * coastWarp);

      let h = (1.15 - radial * radial) * 5.2;

      // Coastal cliff drop-off
      if (radial > 0.88) {
        h -= (radial - 0.88) * 18.0;
      }

      // Base fbm terrain detail
      h += fbm(x * 0.045, z * 0.045, seed, 4) * 2.1;

      // Highreach Mountain Range (NW)
      h += 10.5 * gaussian(x, z, -24, -22, 16, 13);
      h += 6.5 * gaussian(x, z, -12, -26, 12, 10);
      h += 4.2 * gaussian(x, z, -30, -6, 10, 11);

      // Ironsteppe Highland Ridge (NE)
      h += 5.4 * gaussian(x, z, 20, -24, 15, 11);

      // Cindervale Verdant Plateau (East-Central)
      h += 2.2 * gaussian(x, z, 21, -3, 15, 13);

      // Ashen Coast Headland (SE)
      h += 2.8 * gaussian(x, z, 18, 23, 13, 10);

      // Carve Highreach Gorge & Oakhaven River Basin
      // Upstream reservoir pocket behind the gorge
      h -= 2.4 * gaussian(x, z, -16, -15, 7, 6);
      // Narrow Highreach Gorge pass around (-11.5, -8.5)
      h -= 3.8 * gaussian(x, z, -11.5, -8.5, 4.5, 5.5);

      // Wide fertile Oakhaven Basin downstream of the gorge (-8, +10)
      const basinDepth = 4.6 * gaussian(x, z, -7.5, 10.5, 13.5, 12.5);
      h -= basinDepth;

      // Gentle raised rim along the south edge of Oakhaven Basin so a dam breach traps an Inland Sea
      const southRim = 1.65 * gaussian(x, z, -9, 25.5, 14, 4.8);
      h += southRim;

      // Clamp basin floor to stay above sea level initially (verdant valley floor ~1.1 to 2.5)
      if (radial < 0.82 && Math.hypot(x + 7.5, z - 10.5) < 16) {
        h = Math.max(1.15, h);
      }

      // Carve a subtle river channel through Oakhaven Basin
      const riverX = -11.5 + (z + 8.5) * 0.16 + Math.sin(z * 0.18) * 1.8;
      if (z > -16 && z < 28) {
        const distRiver = Math.abs(x - riverX);
        if (distRiver < 3.2) {
          h -= (1 - distRiver / 3.2) * 0.55;
        }
      }

      heights[idx] = Number(h.toFixed(3));

      // Assign initial pristine Age I biome
      if (h <= SEA_LEVEL) {
        biomes[idx] = BiomeId.Ocean;
      } else if (h >= 7.2) {
        biomes[idx] = BiomeId.MountainRock;
      } else if (h >= 4.0) {
        biomes[idx] = BiomeId.HighlandForest;
      } else {
        biomes[idx] = BiomeId.FertileBasin;
      }
    }
  }

  return { heights, waterLevel, biomes };
}

export function cloneSnapshot(snap: EraSnapshot, newAge?: AgeNumber): EraSnapshot {
  const age = newAge ?? snap.age;
  const meta = AGE_META[age];
  return {
    age,
    title: meta.title,
    subtitle: meta.subtitle,
    heights: snap.heights.slice(),
    waterLevel: snap.waterLevel.slice(),
    biomes: snap.biomes.slice(),
    structures: snap.structures.map((s) => ({ ...s })),
    ruins: snap.ruins.map((r) => ({ ...r })),
    events: snap.events.map((e) => ({ ...e })),
    population: snap.population,
    hubris: snap.hubris,
    arcanePower: snap.arcanePower,
    stoneStock: snap.stoneStock,
  };
}

export function createInitialWorld(seed = 4072): WorldState {
  const base = generateBaseContinent(seed);
  const age1: EraSnapshot = {
    age: 1,
    title: AGE_META[1].title,
    subtitle: AGE_META[1].subtitle,
    heights: base.heights,
    waterLevel: base.waterLevel,
    biomes: base.biomes,
    structures: [],
    ruins: [],
    events: [],
    population: 120,
    hubris: 0,
    arcanePower: 10,
    stoneStock: 40,
  };

  const snapshots = {
    1: age1,
    2: cloneSnapshot(age1, 2),
    3: cloneSnapshot(age1, 3),
    4: cloneSnapshot(age1, 4),
    5: cloneSnapshot(age1, 5),
  } as Record<AgeNumber, EraSnapshot>;

  return {
    version: 1,
    worldName: 'Vaelora',
    seed,
    currentAge: 1,
    viewingAge: 1,
    highestUnlockedAge: 1,
    snapshots,
    chronicle: [
      {
        id: 'chr-dawn',
        age: 1,
        kind: 'age',
        title: 'Age I: Mythic Dawn Begins',
        detail: 'The pristine continent of Vaelora awakens—Highreach peaks, verdant Oakhaven Basin, and Cindervale meadows await the first settlements.',
        province: 'Vaelora',
        timestamp: Date.now(),
      },
    ],
    lastSavedAt: Date.now(),
  };
}

export function sampleHeight(snap: EraSnapshot, x: number, z: number): number {
  const gx = worldToGrid(x);
  const gz = worldToGrid(z);
  return snap.heights[gridIndex(gx, gz)];
}

export function applyManaDamImpound(snap: EraSnapshot, dam: StructureRecord): void {
  // Slightly impound water in the upper gorge pocket behind the Mana Dam
  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const wx = gridToWorld(gx);
      const wz = gridToWorld(gz);
      const dist = Math.hypot(wx - (dam.x - 4.5), wz - (dam.z - 6.5));
      const idx = gridIndex(gx, gz);
      if (dist < 7.0 && snap.heights[idx] < 5.6 && snap.heights[idx] > SEA_LEVEL) {
        snap.waterLevel[idx] = Math.max(snap.waterLevel[idx], snap.heights[idx] + 0.9);
      }
    }
  }
}

export function applyStripQuarryMutation(snap: EraSnapshot, cx: number, cz: number): number {
  let scarredCells = 0;
  const radius = 8.0;
  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const wx = gridToWorld(gx);
      const wz = gridToWorld(gz);
      const dist = Math.hypot(wx - cx, wz - cz);
      if (dist <= radius) {
        const idx = gridIndex(gx, gz);
        if (snap.heights[idx] > SEA_LEVEL + 0.4) {
          // Terraced pit carving
          const t = 1 - dist / radius;
          const stepDepth = Math.floor(t * 4) * 0.55 + 0.35;
          snap.heights[idx] = Number(Math.max(0.6, snap.heights[idx] - stepDepth).toFixed(3));
          snap.biomes[idx] = BiomeId.QuarryScarred;
          scarredCells++;
        }
      }
    }
  }
  return scarredCells;
}

export function applyManaDamBreach(
  snap: EraSnapshot,
  dam: StructureRecord,
  age: AgeNumber
): {
  floodedCells: number;
  submergedRuins: RuinLayerRecord[];
  event: ScarEvent;
} {
  dam.breached = true;

  // 1. Permanently lower the dam crest & carve breach spillway channel
  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const wx = gridToWorld(gx);
      const wz = gridToWorld(gz);
      const idx = gridIndex(gx, gz);
      const distDam = Math.hypot(wx - dam.x, wz - dam.z);
      if (distDam < 6.0) {
        const drop = (1 - distDam / 6.0) * 1.9;
        snap.heights[idx] = Number(Math.max(0.5, snap.heights[idx] - drop).toFixed(3));
      }
    }
  }

  // 2. Flood the downstream Oakhaven Basin into a permanent shimmering Inland Sea
  let floodedCells = 0;
  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const wx = gridToWorld(gx);
      const wz = gridToWorld(gz);
      const idx = gridIndex(gx, gz);

      // Downstream basin envelope around (-7.5, +10.5) plus gorge spill corridor
      const inBasin = Math.hypot((wx + 7.5) * 0.92, (wz - 9.5) * 0.85) < 17.5;
      const inSpillway = Math.hypot((wx + 10.5) * 1.2, (wz + 3.0) * 0.9) < 8.0;

      if ((inBasin || inSpillway) && snap.heights[idx] > SEA_LEVEL && snap.heights[idx] < FLOOD_WATER_Y) {
        snap.waterLevel[idx] = FLOOD_WATER_Y;
        snap.biomes[idx] = BiomeId.InlandSea;
        floodedCells++;
      }
    }
  }

  // 3. Submerge any active structures caught beneath the new Inland Sea into submerged ruins
  const submergedRuins: RuinLayerRecord[] = [];
  const survivingStructures: StructureRecord[] = [];
  for (const st of snap.structures) {
    const idx = gridIndex(st.gx, st.gz);
    if (st.id !== dam.id && snap.waterLevel[idx] > snap.heights[idx]) {
      const ruin: RuinLayerRecord = {
        id: `ruin-${st.id}`,
        sourceStructureId: st.id,
        sourceType: st.type,
        name: `Sunken ${st.name}`,
        province: 'Sunken Mere',
        originAge: st.originAge,
        collapsedAge: age,
        gx: st.gx,
        gz: st.gz,
        x: st.x,
        z: st.z,
        baseY: snap.heights[idx],
        state: 'submerged',
        intactRatio: 0.72,
      };
      snap.ruins.push(ruin);
      submergedRuins.push(ruin);
    } else {
      survivingStructures.push(st);
    }
  }
  snap.structures = survivingStructures;

  // Also update existing weathered ruins inside the flood zone to submerged
  for (const r of snap.ruins) {
    const idx = gridIndex(r.gx, r.gz);
    if (snap.waterLevel[idx] > snap.heights[idx]) {
      r.state = 'submerged';
    }
  }

  const event: ScarEvent = {
    id: `evt-dam-${Date.now()}-${snap.events.length}`,
    type: 'dam_breach',
    age,
    title: 'Highreach Mana-Dam Breach',
    description: `The breached Mana Dam drowned Oakhaven Basin (${floodedCells} terrain tiles flooded into the Sunken Mere Inland Sea; ${submergedRuins.length} settlements submerged).`,
    province: 'Oakhaven Basin',
    x: dam.x,
    z: dam.z,
    radius: 17.5,
    timestamp: Date.now(),
  };
  snap.events.push(event);
  snap.hubris += 35;

  return { floodedCells, submergedRuins, event };
}

export function applyArcaneSundering(
  snap: EraSnapshot,
  cx: number,
  cz: number,
  age: AgeNumber
): {
  glassedCells: number;
  centerDelta: number;
  ruinedStructures: RuinLayerRecord[];
  event: ScarEvent;
} {
  const craterRadius = 11.5;
  const centerIdx = gridIndex(worldToGrid(cx), worldToGrid(cz));
  const beforeCenterH = snap.heights[centerIdx];
  let glassedCells = 0;

  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const wx = gridToWorld(gx);
      const wz = gridToWorld(gz);
      const dist = Math.hypot(wx - cx, wz - cz);
      const idx = gridIndex(gx, gz);

      if (dist <= craterRadius && snap.heights[idx] > SEA_LEVEL) {
        const norm = dist / craterRadius;
        if (norm < 0.72) {
          // Deep blast bowl
          const bowl = Math.cos((norm / 0.72) * (Math.PI / 2)) * 3.6;
          snap.heights[idx] = Number(Math.max(0.35, snap.heights[idx] - bowl).toFixed(3));
        } else {
          // Upturned obsidian ejecta rim
          const rimT = 1 - Math.abs(norm - 0.86) / 0.14;
          const rimLift = Math.max(0, rimT) * 1.45;
          snap.heights[idx] = Number((snap.heights[idx] + rimLift).toFixed(3));
        }
        snap.biomes[idx] = BiomeId.GlassedWasteland;
        snap.waterLevel[idx] = 0;
        glassedCells++;
      }
    }
  }

  const afterCenterH = snap.heights[centerIdx];
  const centerDelta = Number((afterCenterH - beforeCenterH).toFixed(3));

  // Blast any active structures within radius into weathered ruins
  const ruinedStructures: RuinLayerRecord[] = [];
  const surviving: StructureRecord[] = [];
  for (const st of snap.structures) {
    const dist = Math.hypot(st.x - cx, st.z - cz);
    if (dist <= craterRadius + 1.5) {
      const idx = gridIndex(st.gx, st.gz);
      const ruin: RuinLayerRecord = {
        id: `ruin-${st.id}`,
        sourceStructureId: st.id,
        sourceType: st.type,
        name: `Sundered ${st.name}`,
        province: st.province,
        originAge: st.originAge,
        collapsedAge: age,
        gx: st.gx,
        gz: st.gz,
        x: st.x,
        z: st.z,
        baseY: snap.heights[idx],
        state: 'weathered',
        intactRatio: 0.65,
      };
      snap.ruins.push(ruin);
      ruinedStructures.push(ruin);
    } else {
      surviving.push(st);
    }
  }
  snap.structures = surviving;

  const prov = provinceForCoords(cx, cz);
  const event: ScarEvent = {
    id: `evt-sunder-${Date.now()}-${snap.events.length}`,
    type: 'arcane_sundering',
    age,
    title: `Arcane Sundering of ${prov}`,
    description: `Forbidden ritual glassed ${glassedCells} tiles of ${prov} into an obsidian crater (center drop ${centerDelta}m; ${ruinedStructures.length} monuments shattered).`,
    province: prov,
    x: cx,
    z: cz,
    radius: craterRadius,
    timestamp: Date.now(),
  };
  snap.events.push(event);
  snap.hubris += 50;

  return { glassedCells, centerDelta, ruinedStructures, event };
}

export function applyEmpireCollapse(
  snap: EraSnapshot,
  age: AgeNumber
): {
  collapsedRuins: RuinLayerRecord[];
  event: ScarEvent;
} {
  const collapsedRuins: RuinLayerRecord[] = [];
  const surviving: StructureRecord[] = [];

  for (const st of snap.structures) {
    // Collapse imperial structures from Ages I-III into permanent 3D weathered ruins (keep breached mana dam as scarred landmark)
    if (st.type !== 'mana_dam' && st.originAge <= 3) {
      const idx = gridIndex(st.gx, st.gz);
      const isFlooded = snap.waterLevel[idx] > snap.heights[idx];
      const ruin: RuinLayerRecord = {
        id: `ruin-${st.id}`,
        sourceStructureId: st.id,
        sourceType: st.type,
        name: `Ruins of ${st.name}`,
        province: st.province,
        originAge: st.originAge,
        collapsedAge: age,
        gx: st.gx,
        gz: st.gz,
        x: st.x,
        z: st.z,
        baseY: snap.heights[idx],
        state: isFlooded ? 'submerged' : 'weathered',
        intactRatio: 0.85,
      };
      snap.ruins.push(ruin);
      collapsedRuins.push(ruin);
    } else {
      surviving.push(st);
    }
  }
  snap.structures = surviving;

  const event: ScarEvent = {
    id: `evt-collapse-${Date.now()}-${snap.events.length}`,
    type: 'empire_collapse',
    age,
    title: 'Collapse of the Arcane Empires',
    description: `${collapsedRuins.length} imperial monuments and capitals fell into permanent 3D weathered ruins across Vaelora.`,
    province: 'Vaelora',
    x: 0,
    z: 0,
    radius: 50,
    timestamp: Date.now(),
  };
  snap.events.push(event);
  snap.population = Math.max(80, Math.round(snap.population * 0.45));

  return { collapsedRuins, event };
}

export function applyAshRevivalBiomeShift(snap: EraSnapshot): void {
  // Subtle ash-sage revival tint on fertile basins near ruins/craters while strictly preserving InlandSea, GlassedWasteland, and QuarryScarred scars!
  for (let i = 0; i < snap.biomes.length; i++) {
    if (snap.biomes[i] === BiomeId.FertileBasin) {
      const gx = i % GRID_SIZE;
      const gz = Math.floor(i / GRID_SIZE);
      const wx = gridToWorld(gx);
      const wz = gridToWorld(gz);
      // Patches of ash-revival near the eastern/central provinces
      if (wx > 2 && wz > -20 && wz < 22) {
        snap.biomes[i] = BiomeId.AshRevival;
      }
    }
  }
}

export function computeBiomeCounts(snap: EraSnapshot): Record<number, number> {
  const counts: Record<number, number> = {};
  for (let i = 0; i < snap.biomes.length; i++) {
    const b = snap.biomes[i];
    counts[b] = (counts[b] || 0) + 1;
  }
  return counts;
}
