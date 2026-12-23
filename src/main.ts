import './style.css';
import { FractureWorldEngine } from './engine';
import { AGE_META, AgeNumber, BiomeId } from './types';
import { computeBiomeCounts } from './continent';

const viewport = document.getElementById('viewport') as HTMLElement;
const engine = new FractureWorldEngine(viewport);

// Expose deterministic inspection/test handle on window
declare global {
  interface Window {
    __FRACTURE_ATLAS__: FractureWorldEngine;
  }
}
window.__FRACTURE_ATLAS__ = engine;

// UI elements
const ageBanner = document.getElementById('age-banner') as HTMLElement;
const statPop = document.getElementById('stat-pop') as HTMLElement;
const statStone = document.getElementById('stat-stone') as HTMLElement;
const statHubris = document.getElementById('stat-hubris') as HTMLElement;
const statRuins = document.getElementById('stat-ruins') as HTMLElement;

const btnAudio = document.getElementById('btn-audio') as HTMLButtonElement;
const btnSave = document.getElementById('btn-save') as HTMLButtonElement;
const btnExport = document.getElementById('btn-export') as HTMLButtonElement;
const btnImport = document.getElementById('btn-import') as HTMLButtonElement;
const fileImport = document.getElementById('file-import') as HTMLInputElement;
const btnChronicle = document.getElementById('btn-chronicle') as HTMLButtonElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;

const panelAgeTitle = document.getElementById('panel-age-title') as HTMLElement;
const panelBody = document.getElementById('panel-body') as HTMLElement;
const btnTogglePanel = document.getElementById('btn-toggle-panel') as HTMLButtonElement;
const ageBlurb = document.getElementById('age-blurb') as HTMLElement;
const placementHint = document.getElementById('placement-hint') as HTMLElement;
const actionList = document.getElementById('action-list') as HTMLElement;
const ruinInspector = document.getElementById('ruin-inspector') as HTMLElement;

const chronicleDrawer = document.getElementById('chronicle-drawer') as HTMLElement;
const btnCloseChronicle = document.getElementById('btn-close-chronicle') as HTMLButtonElement;
const stratigraphyBox = document.getElementById('stratigraphy-box') as HTMLElement;
const chronicleList = document.getElementById('chronicle-list') as HTMLElement;

const atlasStatus = document.getElementById('atlas-status') as HTMLElement;
const btnAdvance = document.getElementById('btn-advance') as HTMLButtonElement;
const scrubSlider = document.getElementById('time-scrub-slider') as HTMLInputElement;
const ageTicks = document.getElementById('age-ticks') as HTMLElement;
const toastEl = document.getElementById('toast') as HTMLElement;

let toastTimer: number | null = null;
function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.add('hidden'), 2800);
}

interface ActionDef {
  id: string;
  title: string;
  sub: string;
  style?: 'cataclysm' | 'revival';
  run: () => void;
}

function getActionsForAge(age: AgeNumber): ActionDef[] {
  if (age === 1) {
    return [
      {
        id: 'build-river-town',
        title: 'Build River Town',
        sub: 'Settle fertile Oakhaven Basin along the river',
        run: () => {
          const r = engine.buildAtPresetSite('river_town');
          if (r) showToast(`Built ${r.name}`);
        },
      },
      {
        id: 'build-stone-circle',
        title: 'Raise Stone Circle',
        sub: 'Ancient standing stones on Ashen Headland',
        run: () => {
          const r = engine.buildAtPresetSite('stone_circle');
          if (r) showToast(`Raised ${r.name}`);
        },
      },
      {
        id: 'build-sacred-grove',
        title: 'Plant Sacred Grove',
        sub: 'Mythic woodland sanctuary in Oakhaven',
        run: () => {
          const r = engine.buildAtPresetSite('sacred_grove');
          if (r) showToast(`Planted ${r.name}`);
        },
      },
      {
        id: 'tap-place-town',
        title: 'Tap Map: Custom River Town',
        sub: 'Click anywhere on land to place a settlement',
        run: () => engine.setPlacementMode({ kind: 'build', structureType: 'river_town' }),
      },
    ];
  }

  if (age === 2) {
    return [
      {
        id: 'build-mana-dam',
        title: 'Construct Mana Dam',
        sub: 'Impound Highreach Gorge above Oakhaven Basin',
        run: () => {
          const r = engine.buildAtPresetSite('mana_dam', 'highreach_gorge');
          if (r) showToast('Mana Dam erected across Highreach Gorge!');
        },
      },
      {
        id: 'build-sky-spire',
        title: 'Raise Sky-Spire Capital',
        sub: 'Alabaster sorcerer-king citadel in Cindervale / Highreach',
        run: () => {
          const r = engine.buildAtPresetSite('sky_spire');
          if (r) showToast(`Raised ${r.name}`);
        },
      },
      {
        id: 'build-obelisk',
        title: 'Erect Arcane Obelisk',
        sub: 'Channel ley-energy on the Highreach Crest',
        run: () => {
          const r = engine.buildAtPresetSite('arcane_obelisk');
          if (r) showToast(`Erected ${r.name}`);
        },
      },
    ];
  }

  if (age === 3) {
    return [
      {
        id: 'build-foundry',
        title: 'Build Foundry Citadel',
        sub: 'Industrial bastion on the Ironsteppe',
        run: () => {
          const r = engine.buildAtPresetSite('foundry_citadel');
          if (r) showToast(`Constructed ${r.name}`);
        },
      },
      {
        id: 'build-strip-quarry',
        title: 'Carve Strip-Quarry',
        sub: 'Permanently terraces Ironsteppe terrain for ore',
        run: () => {
          const r = engine.buildAtPresetSite('strip_quarry');
          if (r) showToast('Strip-Quarry carved into Ironsteppe!');
        },
      },
      {
        id: 'build-railway',
        title: 'Lay Aether Railway',
        sub: 'Glowing viaduct tracks linking imperial hubs',
        run: () => {
          const r = engine.buildAtPresetSite('aether_railway');
          if (r) showToast('Aether Railway viaduct completed!');
        },
      },
    ];
  }

  if (age === 4) {
    return [
      {
        id: 'breach-mana-dam',
        title: 'Breach Mana-Dam',
        sub: 'Permanently floods Oakhaven Basin into Sunken Mere',
        style: 'cataclysm',
        run: () => {
          const res = engine.breachManaDam();
          if (res) showToast(`DAM BREACHED! ${res.floodedCells} tiles flooded into Inland Sea!`);
        },
      },
      {
        id: 'fire-sundering',
        title: 'Fire Arcane Sundering',
        sub: 'Blasts a glowing obsidian glassed crater in Cindervale',
        style: 'cataclysm',
        run: () => {
          const res = engine.fireArcaneSundering(21, -3);
          showToast(`ARCANE SUNDERING! ${res.glassedCells} tiles glassed (${res.centerDelta}m crater)!`);
        },
      },
      {
        id: 'tap-sundering',
        title: 'Target Sundering on Map',
        sub: 'Click any province to fire the Arcane Sundering there',
        style: 'cataclysm',
        run: () => engine.setPlacementMode({ kind: 'sundering' }),
      },
      {
        id: 'empire-collapse',
        title: 'Trigger Empire Collapse',
        sub: 'Shatters imperial capitals into permanent 3D ruins',
        style: 'cataclysm',
        run: () => {
          const res = engine.triggerEmpireCollapse();
          showToast(`EMPIRE COLLAPSE! ${res.collapsedCount} capitals reduced to ruins.`);
        },
      },
    ];
  }

  return [
    {
      id: 'build-survivor',
      title: 'Build Survivor Settlement',
      sub: 'Settle amidst the colossal monuments of the dead',
      style: 'revival',
      run: () => {
        const r = engine.buildAtPresetSite('survivor_settlement');
        if (r) showToast(`Founded ${r.name}`);
      },
    },
    {
      id: 'build-sanctuary',
      title: 'Build Pilgrimage Sanctuary',
      sub: 'Golden-domed shrine beside fallen ruins',
      style: 'revival',
      run: () => {
        const r = engine.buildAtPresetSite('pilgrimage_sanctuary');
        if (r) showToast(`Dedicated ${r.name}`);
      },
    },
    {
      id: 'quarry-ruin',
      title: 'Quarry Ancient Ruin',
      sub: 'Extract ancient stone—visibly chips ruin layer',
      style: 'revival',
      run: () => {
        const r = engine.quarryRuin(engine.selectedRuinId || undefined);
        showToast(r ? `Quarried ${r.name} (+65 Stone)` : 'No unquarried ruins remaining.');
      },
    },
    {
      id: 'revere-ruin',
      title: 'Revere Ancient Ruin',
      sub: 'Turns ruin into a glowing sacred pilgrimage site',
      style: 'revival',
      run: () => {
        const r = engine.revereRuin(engine.selectedRuinId || undefined);
        showToast(r ? `Consecrated ${r.name} as sacred site!` : 'No eligible ruins remaining.');
      },
    },
  ];
}

function renderUI(): void {
  const { world } = engine;
  const viewSnap = engine.getViewingSnapshot();
  const viewMeta = AGE_META[world.viewingAge];
  const liveMeta = AGE_META[world.currentAge];

  ageBanner.textContent = `Age ${viewMeta.roman} · ${viewMeta.title} — ${world.worldName}`;
  statPop.textContent = String(viewSnap.population);
  statStone.textContent = String(viewSnap.stoneStock);
  statHubris.textContent = String(viewSnap.hubris);
  statRuins.textContent = String(viewSnap.ruins.length);

  // Audio button
  btnAudio.textContent = engine.audio.isEnabled() ? '🔊 Audio On' : '🔇 Audio';
  btnAudio.classList.toggle('active', engine.audio.isEnabled());

  // Left panel
  panelAgeTitle.textContent = `Age ${liveMeta.roman} · ${liveMeta.title}`;
  ageBlurb.textContent = liveMeta.summary;

  if (engine.mode.kind === 'build') {
    placementHint.textContent = `Tap the 3D continent to place ${engine.mode.structureType.replace('_', ' ')}...`;
    placementHint.classList.remove('hidden');
  } else if (engine.mode.kind === 'sundering') {
    placementHint.textContent = 'Tap any province on Vaelora to fire the Arcane Sundering!';
    placementHint.classList.remove('hidden');
  } else {
    placementHint.classList.add('hidden');
  }

  actionList.innerHTML = '';
  for (const act of getActionsForAge(world.currentAge)) {
    const btn = document.createElement('button');
    btn.className = `btn-action ${act.style || ''}`;
    btn.dataset.actionId = act.id;
    btn.innerHTML = `<span class="btn-action-title">${act.title}</span><span class="btn-action-sub">${act.sub}</span>`;
    btn.addEventListener('click', act.run);
    actionList.appendChild(btn);
  }

  // Ruin inspector if a ruin is clicked
  const selRuin = engine.selectedRuinId
    ? viewSnap.ruins.find((r) => r.id === engine.selectedRuinId)
    : null;
  if (selRuin) {
    ruinInspector.classList.remove('hidden');
    ruinInspector.innerHTML = `
      <div><strong>${selRuin.name}</strong></div>
      <div style="color:var(--text-muted);font-size:11px;">Origin: Age ${AGE_META[selRuin.originAge].roman} · State: ${selRuin.state} · Intact: ${Math.round(selRuin.intactRatio * 100)}%</div>
      <div class="ruin-inspector-btns">
        <button class="btn-tool" id="btn-ins-quarry">⛏ Quarry</button>
        <button class="btn-tool" id="btn-ins-revere">✨ Revere</button>
      </div>
    `;
    document.getElementById('btn-ins-quarry')?.addEventListener('click', () => {
      engine.quarryRuin(selRuin.id);
      showToast(`Quarried ${selRuin.name}`);
    });
    document.getElementById('btn-ins-revere')?.addEventListener('click', () => {
      engine.revereRuin(selRuin.id);
      showToast(`Revered ${selRuin.name}`);
    });
  } else {
    ruinInspector.classList.add('hidden');
  }

  // Time-Scrub Atlas
  scrubSlider.max = '5';
  scrubSlider.value = String(world.viewingAge);
  if (engine.isViewingPast()) {
    atlasStatus.textContent = `Comparing Past Age ${viewMeta.roman} (${viewMeta.title}) vs. Live Age ${liveMeta.roman}`;
  } else {
    atlasStatus.textContent = `Viewing Live Age ${viewMeta.roman} · ${viewMeta.title}`;
  }

  if (world.currentAge < 5) {
    const nextMeta = AGE_META[(world.currentAge + 1) as AgeNumber];
    btnAdvance.textContent = `Advance to Age ${nextMeta.roman}: ${nextMeta.title} →`;
    btnAdvance.disabled = false;
  } else {
    btnAdvance.textContent = 'Age V · Final Era Reached';
    btnAdvance.disabled = true;
  }

  ageTicks.innerHTML = '';
  for (const a of [1, 2, 3, 4, 5] as AgeNumber[]) {
    const m = AGE_META[a];
    const t = document.createElement('button');
    t.className = `age-tick ${world.viewingAge === a ? 'active' : ''}`;
    t.dataset.age = String(a);
    t.disabled = a > world.highestUnlockedAge;
    t.innerHTML = `Age ${m.roman} <span class="tick-name">· ${m.title}</span>`;
    t.addEventListener('click', () => engine.setViewingAge(a));
    ageTicks.appendChild(t);
  }

  // Stratigraphy & Chronicle Drawer
  const counts = computeBiomeCounts(viewSnap);
  stratigraphyBox.innerHTML = `
    <div class="strat-chip">Structures: <strong>${viewSnap.structures.length}</strong></div>
    <div class="strat-chip">Ruin Layers: <strong>${viewSnap.ruins.length}</strong></div>
    <div class="strat-chip">Inland Sea: <strong>${counts[BiomeId.InlandSea] || 0} tiles</strong></div>
    <div class="strat-chip">Glassed Crater: <strong>${counts[BiomeId.GlassedWasteland] || 0} tiles</strong></div>
    <div class="strat-chip">Quarry-Scarred: <strong>${counts[BiomeId.QuarryScarred] || 0} tiles</strong></div>
    <div class="strat-chip">Ash Revival: <strong>${counts[BiomeId.AshRevival] || 0} tiles</strong></div>
  `;

  chronicleList.innerHTML = '';
  for (const entry of world.chronicle.slice(0, 28)) {
    const div = document.createElement('div');
    div.className = `chronicle-item ${entry.kind}`;
    div.innerHTML = `
      <div class="chronicle-item-title">[Age ${AGE_META[entry.age].roman}] ${entry.title}</div>
      <div class="chronicle-item-detail">${entry.detail}</div>
    `;
    chronicleList.appendChild(div);
  }
}

// Event Listeners
btnAudio.addEventListener('click', () => {
  const on = engine.audio.toggle();
  renderUI();
  showToast(on ? 'Era-Shifting WebAudio enabled' : 'WebAudio muted');
});

btnSave.addEventListener('click', async () => {
  await engine.saveNow();
  showToast('World saved to IndexedDB');
});

btnExport.addEventListener('click', () => {
  const json = engine.exportJSON();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vaelora-age-${engine.world.currentAge}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported Vaelora world JSON');
});

btnImport.addEventListener('click', () => fileImport.click());
fileImport.addEventListener('change', async () => {
  const file = fileImport.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    await engine.importJSON(text);
    showToast('Imported world JSON successfully');
  } catch (err) {
    showToast(`Import failed: ${(err as Error).message}`);
  }
  fileImport.value = '';
});

btnChronicle.addEventListener('click', () => {
  chronicleDrawer.classList.toggle('hidden');
});
btnCloseChronicle.addEventListener('click', () => {
  chronicleDrawer.classList.add('hidden');
});

btnTogglePanel.addEventListener('click', () => {
  panelBody.classList.toggle('collapsed');
  btnTogglePanel.textContent = panelBody.classList.contains('collapsed') ? '+' : '−';
});

btnReset.addEventListener('click', async () => {
  await engine.resetWorld();
  showToast('Continent reset to pristine Age I');
});

btnAdvance.addEventListener('click', () => {
  const next = engine.advanceAge();
  showToast(`Entered Age ${AGE_META[next].roman}: ${AGE_META[next].title}`);
});

scrubSlider.addEventListener('input', () => {
  const val = Number(scrubSlider.value) as AgeNumber;
  if (val <= engine.world.highestUnlockedAge) {
    engine.setViewingAge(val);
  } else {
    scrubSlider.value = String(engine.world.viewingAge);
  }
});

engine.subscribe(renderUI);
void engine.init();
