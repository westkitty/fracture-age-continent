import {
  AGE_META,
  AgeNumber,
  BiomeId,
  ChronicleEntry,
  EraSnapshot,
  RuinLayerRecord,
  STRUCTURE_LABELS,
  StructureRecord,
  StructureType,
  WorldState,
} from './types';
import {
  PRESET_SITES,
  applyArcaneSundering,
  applyAshRevivalBiomeShift,
  applyEmpireCollapse,
  applyManaDamBreach,
  applyManaDamImpound,
  applyStripQuarryMutation,
  cloneSnapshot,
  computeBiomeCounts,
  createInitialWorld,
  gridIndex,
  gridToWorld,
  provinceForCoords,
  worldToGrid,
} from './continent';
import {
  clearWorldIDB,
  loadWorldFromIDB,
  parseWorldJSON,
  saveWorldToIDB,
  serializeWorldJSON,
} from './persistence';
import { ContinentRenderer } from './renderer';
import { EraSoundscape } from './audio';

export type PlacementMode =
  | { kind: 'none' }
  | { kind: 'build'; structureType: StructureType }
  | { kind: 'sundering' };

export class FractureWorldEngine {
  public world: WorldState;
  public renderer: ContinentRenderer;
  public audio: EraSoundscape;
  public mode: PlacementMode = { kind: 'none' };
  public selectedRuinId: string | null = null;
  private listeners = new Set<() => void>();
  private structureCounter = 1;

  constructor(container: HTMLElement) {
    this.world = createInitialWorld();
    this.audio = new EraSoundscape();
    this.renderer = new ContinentRenderer(container, {
      onTerrainClick: (gx, gz, wx, wz) => this.handleTerrainTap(gx, gz, wx, wz),
      onRuinClick: (ruinId) => {
        this.selectedRuinId = ruinId;
        this.notify();
      },
    });
  }

  public async init(): Promise<void> {
    try {
      const saved = await loadWorldFromIDB();
      if (saved && saved.snapshots && saved.snapshots[1]) {
        this.world = saved;
      } else {
        await saveWorldToIDB(this.world);
      }
    } catch {
      // Fallback cleanly to in-memory initial world if IDB unavailable
    }
    this.renderCurrentView();
    this.notify();
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  public getCurrentSnapshot(): EraSnapshot {
    return this.world.snapshots[this.world.currentAge];
  }

  public getViewingSnapshot(): EraSnapshot {
    return this.world.snapshots[this.world.viewingAge];
  }

  public isViewingPast(): boolean {
    return this.world.viewingAge !== this.world.currentAge;
  }

  public renderCurrentView(): void {
    const snap = this.getViewingSnapshot();
    this.renderer.renderSnapshot(snap, this.world.viewingAge);
    this.audio.setAge(this.world.viewingAge);
  }

  public setViewingAge(age: AgeNumber): void {
    if (age < 1 || age > 5) return;
    const clamped = Math.min(age, this.world.highestUnlockedAge) as AgeNumber;
    this.world.viewingAge = clamped;
    this.selectedRuinId = null;
    this.mode = { kind: 'none' };
    this.audio.playScrubTick(clamped);
    this.renderCurrentView();
    this.notify();
  }

  public setPlacementMode(mode: PlacementMode): void {
    if (this.isViewingPast()) {
      this.world.viewingAge = this.world.currentAge;
      this.renderCurrentView();
    }
    this.mode = mode;
    this.notify();
  }

  private handleTerrainTap(gx: number, gz: number, wx: number, wz: number): void {
    if (this.mode.kind === 'none') return;
    if (this.mode.kind === 'build') {
      this.buildStructureAt(this.mode.structureType, gx, gz);
      this.mode = { kind: 'none' };
    } else if (this.mode.kind === 'sundering') {
      this.fireArcaneSundering(wx, wz);
      this.mode = { kind: 'none' };
    }
  }

  private pushChronicle(kind: ChronicleEntry['kind'], title: string, detail: string, province: string): void {
    this.world.chronicle.unshift({
      id: `chr-${Date.now()}-${this.world.chronicle.length}`,
      age: this.world.currentAge,
      kind,
      title,
      detail,
      province,
      timestamp: Date.now(),
    });
  }

  private async persist(): Promise<void> {
    try {
      await saveWorldToIDB(this.world);
    } catch {
      // ignore
    }
  }

  public buildStructureAt(type: StructureType, gx: number, gz: number, customName?: string): StructureRecord | null {
    if (this.isViewingPast()) {
      this.world.viewingAge = this.world.currentAge;
    }
    const snap = this.getCurrentSnapshot();
    const idx = gridIndex(gx, gz);
    const h = snap.heights[idx];
    if (h <= 0.05) return null; // Cannot build in ocean

    const x = gridToWorld(gx);
    const z = gridToWorld(gz);
    const province = provinceForCoords(x, z);
    const id = `st-a${this.world.currentAge}-${type}-${this.structureCounter++}-${Date.now().toString(36).slice(-3)}`;
    const name = customName || `${province.split(' ')[0]} ${STRUCTURE_LABELS[type]}`;

    let connectedToId: string | undefined;
    if (type === 'aether_railway') {
      const hub = snap.structures.find(
        (s) => s.type === 'foundry_citadel' || s.type === 'sky_spire' || s.type === 'river_town'
      );
      connectedToId = hub?.id;
    }

    const record: StructureRecord = {
      id,
      type,
      name,
      province,
      originAge: this.world.currentAge,
      gx,
      gz,
      x,
      z,
      baseY: h,
      connectedToId,
    };

    snap.structures.push(record);
    snap.population += type === 'river_town' || type === 'survivor_settlement' ? 160 : 75;
    snap.arcanePower += type === 'sky_spire' || type === 'arcane_obelisk' || type === 'mana_dam' ? 30 : 5;
    snap.hubris += type === 'sky_spire' || type === 'mana_dam' || type === 'foundry_citadel' ? 12 : 2;
    snap.stoneStock += type === 'strip_quarry' ? 80 : 0;

    if (type === 'mana_dam') {
      applyManaDamImpound(snap, record);
    } else if (type === 'strip_quarry') {
      const cells = applyStripQuarryMutation(snap, x, z);
      snap.events.push({
        id: `evt-quarry-${Date.now()}`,
        type: 'strip_quarry',
        age: this.world.currentAge,
        title: `Strip-Quarry Carved in ${province}`,
        description: `Industrial extraction terraced ${cells} terrain tiles in ${province}.`,
        province,
        x,
        z,
        radius: 8,
        timestamp: Date.now(),
      });
    }

    this.pushChronicle(
      'build',
      `Built ${name}`,
      `Raised a ${STRUCTURE_LABELS[type]} in ${province} during Age ${AGE_META[this.world.currentAge].roman}.`,
      province
    );

    this.audio.playBuildChime();
    this.renderCurrentView();
    this.notify();
    void this.persist();
    return record;
  }

  public buildAtPresetSite(type: StructureType, siteKey?: string): StructureRecord | null {
    const snap = this.getCurrentSnapshot();
    const candidate =
      (siteKey && PRESET_SITES.find((p) => p.key === siteKey)) ||
      PRESET_SITES.find(
        (p) =>
          p.recommendedFor.includes(type) &&
          !snap.structures.some((s) => Math.hypot(s.gx - p.gx, s.gz - p.gz) < 3)
      ) ||
      PRESET_SITES.find((p) => p.recommendedFor.includes(type)) ||
      PRESET_SITES[0];

    // If building a Survivor Settlement or Pilgrimage Sanctuary in Age V and ruins exist, place near a ruin!
    if ((type === 'survivor_settlement' || type === 'pilgrimage_sanctuary') && snap.ruins.length > 0 && !siteKey) {
      const targetRuin = snap.ruins.find((r) => r.state !== 'submerged') || snap.ruins[0];
      const offsetGx = Math.min(75, Math.max(4, targetRuin.gx + (type === 'survivor_settlement' ? 3 : -3)));
      const offsetGz = Math.min(75, Math.max(4, targetRuin.gz + 2));
      return this.buildStructureAt(
        type,
        offsetGx,
        offsetGz,
        type === 'survivor_settlement'
          ? `${targetRuin.province.split(' ')[0]} Ruin-Camp`
          : `Shrine of ${targetRuin.name.replace(/^Ruins of /, '')}`
      );
    }

    return this.buildStructureAt(type, candidate.gx, candidate.gz, `${candidate.label} ${STRUCTURE_LABELS[type]}`);
  }

  public breachManaDam(): { floodedCells: number; submergedCount: number } | null {
    if (this.isViewingPast()) {
      this.world.viewingAge = this.world.currentAge;
    }
    const snap = this.getCurrentSnapshot();
    let dam = snap.structures.find((s) => s.type === 'mana_dam' && !s.breached);
    if (!dam) {
      // If user jumped straight to Age IV without building the dam, place and breach at Highreach Gorge
      dam = this.buildAtPresetSite('mana_dam', 'highreach_gorge') || undefined;
    }
    if (!dam) return null;

    const result = applyManaDamBreach(snap, dam, this.world.currentAge);
    this.pushChronicle('scar', result.event.title, result.event.description, result.event.province);
    this.audio.playCataclysm('dam_breach');
    this.renderer.triggerDamBreachVFX(dam.x, dam.z);
    this.renderCurrentView();
    this.notify();
    void this.persist();
    return { floodedCells: result.floodedCells, submergedCount: result.submergedRuins.length };
  }

  public fireArcaneSundering(wx = 21, wz = -3): { glassedCells: number; centerDelta: number } {
    if (this.isViewingPast()) {
      this.world.viewingAge = this.world.currentAge;
    }
    const snap = this.getCurrentSnapshot();
    const result = applyArcaneSundering(snap, wx, wz, this.world.currentAge);
    this.pushChronicle('scar', result.event.title, result.event.description, result.event.province);
    this.audio.playCataclysm('arcane_sundering');
    this.renderer.triggerArcaneSunderingVFX(wx, wz);
    this.renderCurrentView();
    this.notify();
    void this.persist();
    return { glassedCells: result.glassedCells, centerDelta: result.centerDelta };
  }

  public triggerEmpireCollapse(): { collapsedCount: number } {
    if (this.isViewingPast()) {
      this.world.viewingAge = this.world.currentAge;
    }
    const snap = this.getCurrentSnapshot();
    const result = applyEmpireCollapse(snap, this.world.currentAge);
    this.pushChronicle('scar', result.event.title, result.event.description, result.event.province);
    this.audio.playCataclysm('empire_collapse');
    this.renderer.triggerEmpireCollapseVFX();
    this.renderCurrentView();
    this.notify();
    void this.persist();
    return { collapsedCount: result.collapsedRuins.length };
  }

  public quarryRuin(ruinId?: string): RuinLayerRecord | null {
    if (this.isViewingPast()) {
      this.world.viewingAge = this.world.currentAge;
    }
    const snap = this.getCurrentSnapshot();
    const ruin =
      (ruinId && snap.ruins.find((r) => r.id === ruinId)) ||
      snap.ruins.find((r) => r.state === 'weathered') ||
      snap.ruins.find((r) => r.state !== 'submerged');
    if (!ruin) return null;

    ruin.state = 'quarried';
    ruin.intactRatio = Number(Math.max(0.35, ruin.intactRatio - 0.42).toFixed(2));
    ruin.quarriedAge = this.world.currentAge;
    snap.stoneStock += 65;

    snap.events.push({
      id: `evt-qruin-${Date.now()}`,
      type: 'ruin_quarry',
      age: this.world.currentAge,
      title: `Quarried ${ruin.name}`,
      description: `Survivors extracted ancient cut stone from ${ruin.name} (Age ${AGE_META[ruin.originAge].roman} layer).`,
      province: ruin.province,
      x: ruin.x,
      z: ruin.z,
      radius: 4,
      timestamp: Date.now(),
    });
    this.pushChronicle(
      'ruin',
      `Quarried ${ruin.name}`,
      `Salvaged 65 ancient stone from the Age ${AGE_META[ruin.originAge].roman} monument in ${ruin.province}.`,
      ruin.province
    );

    this.audio.playBuildChime();
    this.renderCurrentView();
    this.notify();
    void this.persist();
    return ruin;
  }

  public revereRuin(ruinId?: string): RuinLayerRecord | null {
    if (this.isViewingPast()) {
      this.world.viewingAge = this.world.currentAge;
    }
    const snap = this.getCurrentSnapshot();
    const ruin =
      (ruinId && snap.ruins.find((r) => r.id === ruinId)) ||
      snap.ruins.find((r) => r.state === 'weathered') ||
      snap.ruins.find((r) => r.state !== 'submerged' && r.state !== 'quarried');
    if (!ruin) return null;

    ruin.state = 'revered';
    ruin.reveredAge = this.world.currentAge;
    snap.population += 60;

    snap.events.push({
      id: `evt-rruin-${Date.now()}`,
      type: 'ruin_revere',
      age: this.world.currentAge,
      title: `Revered ${ruin.name}`,
      description: `Pilgrims lit lantern paths around ${ruin.name}, consecrating the Age ${AGE_META[ruin.originAge].roman} monument.`,
      province: ruin.province,
      x: ruin.x,
      z: ruin.z,
      radius: 4,
      timestamp: Date.now(),
    });
    this.pushChronicle(
      'ruin',
      `Revered ${ruin.name}`,
      `Consecrated ${ruin.name} into a glowing sacred pilgrimage site in ${ruin.province}.`,
      ruin.province
    );

    this.audio.playBuildChime();
    this.renderCurrentView();
    this.notify();
    void this.persist();
    return ruin;
  }

  public advanceAge(): AgeNumber {
    if (this.world.currentAge >= 5) return 5;
    const prevAge = this.world.currentAge;
    const nextAge = (prevAge + 1) as AgeNumber;

    // Freeze prevAge snapshot and carry its exact mutated terrain/biomes/structures/ruins forward into nextAge
    const prevSnap = this.world.snapshots[prevAge];
    const nextSnap = cloneSnapshot(prevSnap, nextAge);

    if (nextAge === 5) {
      applyAshRevivalBiomeShift(nextSnap);
    }

    this.world.snapshots[nextAge] = nextSnap;
    this.world.currentAge = nextAge;
    this.world.viewingAge = nextAge;
    this.world.highestUnlockedAge = Math.max(this.world.highestUnlockedAge, nextAge) as AgeNumber;
    this.mode = { kind: 'none' };
    this.selectedRuinId = null;

    const meta = AGE_META[nextAge];
    this.pushChronicle('age', `Age ${meta.roman}: ${meta.title}`, meta.summary, 'Vaelora');
    this.audio.playScrubTick(nextAge);
    this.renderCurrentView();
    this.notify();
    void this.persist();
    return nextAge;
  }

  public async saveNow(): Promise<void> {
    await saveWorldToIDB(this.world);
    this.notify();
  }

  public async reloadFromIDB(): Promise<boolean> {
    const saved = await loadWorldFromIDB();
    if (!saved) return false;
    this.world = saved;
    this.renderCurrentView();
    this.notify();
    return true;
  }

  public exportJSON(): string {
    return serializeWorldJSON(this.world);
  }

  public async importJSON(raw: string): Promise<void> {
    const parsed = parseWorldJSON(raw);
    this.world = parsed;
    await saveWorldToIDB(this.world);
    this.renderCurrentView();
    this.notify();
  }

  public async resetWorld(): Promise<void> {
    await clearWorldIDB();
    this.world = createInitialWorld();
    this.mode = { kind: 'none' };
    this.selectedRuinId = null;
    await saveWorldToIDB(this.world);
    this.renderCurrentView();
    this.notify();
  }

  public getStratigraphySummary(): Record<
    AgeNumber,
    {
      age: AgeNumber;
      title: string;
      structures: number;
      ruins: number;
      ruinStates: Record<string, number>;
      inlandSeaCells: number;
      glassedCells: number;
      quarryCells: number;
      ashRevivalCells: number;
      oakhavenCenterHeight: number;
      oakhavenCenterWater: number;
      cindervaleCenterHeight: number;
      cindervaleCenterBiome: number;
    }
  > {
    const out = {} as ReturnType<FractureWorldEngine['getStratigraphySummary']>;
    const oakIdx = gridIndex(worldToGrid(-7.5), worldToGrid(10.5));
    const cinIdx = gridIndex(worldToGrid(21), worldToGrid(-3));

    for (const age of [1, 2, 3, 4, 5] as AgeNumber[]) {
      const s = this.world.snapshots[age];
      const counts = computeBiomeCounts(s);
      const ruinStates: Record<string, number> = {};
      for (const r of s.ruins) {
        ruinStates[r.state] = (ruinStates[r.state] || 0) + 1;
      }
      out[age] = {
        age,
        title: s.title,
        structures: s.structures.length,
        ruins: s.ruins.length,
        ruinStates,
        inlandSeaCells: counts[BiomeId.InlandSea] || 0,
        glassedCells: counts[BiomeId.GlassedWasteland] || 0,
        quarryCells: counts[BiomeId.QuarryScarred] || 0,
        ashRevivalCells: counts[BiomeId.AshRevival] || 0,
        oakhavenCenterHeight: s.heights[oakIdx],
        oakhavenCenterWater: s.waterLevel[oakIdx],
        cindervaleCenterHeight: s.heights[cinIdx],
        cindervaleCenterBiome: s.biomes[cinIdx],
      };
    }
    return out;
  }
}
