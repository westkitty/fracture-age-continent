# The Fracture-Age Continent

An interactive 3D browser fantasy world-builder spanning five consecutive historical Ages across the original continent of **Vaelora**, where every breached mana-dam, arcane superweapon, strip-quarry, and fallen empire leaves permanent geological scars and 3D ruin layers that later civilizations visibly quarry or revere.

## Features

- **3D Fantasy Continent & Layered Stratigraphy (Three.js):** Procedural heightfield continent (*Highreach Peaks*, *Oakhaven Basin*, *Cindervale*, *Ironsteppe*, *Ashen Coast*) storing per-Age snapshots of exact terrain elevation, floodwater levels, biomes, active structures, and ruin strata.
- **5 Escalating Historical Ages:**
  1. **Age I — Mythic Dawn:** Stone Circles, River Towns, Sacred Groves.
  2. **Age II — Sorcerer-Kings:** Sky-Spires, Mana Dams (Highreach Gorge), Arcane Obelisks.
  3. **Age III — Arcane Industrial:** Aether Railways (glowing viaduct tracks), Strip-Quarries (terracing terrain), Foundry Citadels.
  4. **Age IV — The Great Fracture:** Breach Mana-Dam (floods Oakhaven Basin into the *Sunken Mere* Inland Sea), Fire Arcane Sundering (blasts glowing obsidian glassed crater in Cindervale), Empire Collapse (turns capitals into permanent 3D weathered ruins).
  5. **Age V — Ash Revival:** Survivor Settlements & Pilgrimage Sanctuaries built amidst ruins, plus **Quarry Ruin** (chips ruin layer for ancient stone) and **Revere Ruin** (consecrates ruin with golden lantern paths).
- **Interactive Time-Scrub Atlas:** Slide smoothly between Age I and Age V at any moment to compare the pristine starting valley against the scarred, monument-studded world your choices created.
- **Offline-First Persistence & Era-Shifting WebAudio:** IndexedDB auto-save, manual Save/Load, JSON Export/Import, and pure WebAudio era-shifting chord pads with cataclysm SFX.

## Verification

See [`STRATIGRAPHY_REPORT.md`](./STRATIGRAPHY_REPORT.md) for the headless 5-Age Playwright stratigraphy, ruin-layer, IndexedDB reload, and Time-Scrub Atlas verification report (10/10 PASS, 0 console errors).

## Local Development

```bash
npm install
npm run dev
npm run build
```
