import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = '/workspace/fracture-age-continent';
const ARTIFACTS = path.join(ROOT, 'artifacts');
fs.mkdirSync(ARTIFACTS, { recursive: true });

const PORT = 4319;
const URL = `http://127.0.0.1:${PORT}/fracture-age-continent/`;

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Preview server did not start in time');
}

async function run() {
  const server = spawn('./node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForServer(URL);
    console.log('Preview server ready at', URL);

    const browser = await chromium.launch({
      executablePath: '/usr/bin/google-chrome',
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    });

    const consoleErrors = [];
    const pageErrors = [];

    // --- PART 1: 5-Age Chronicle + ~45s Video Capture ---
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: {
        dir: ARTIFACTS,
        size: { width: 1280, height: 720 },
      },
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__FRACTURE_ATLAS__));
    await page.evaluate(async () => {
      await window.__FRACTURE_ATLAS__.resetWorld();
      window.__FRACTURE_ATLAS__.renderer.setCameraView([-10, 52, 74], [3, 2, 2]);
    });

    const t0 = Date.now();
    const audioEvents = [];
    const logEvent = (type, age, label) => {
      const sec = Number(((Date.now() - t0) / 1000).toFixed(2));
      audioEvents.push({ time: sec, type, age, label });
      console.log(`[${sec.toFixed(2)}s] ${type} (Age ${age}): ${label}`);
    };

    const sleep = (ms) => page.waitForTimeout(ms);

    // AGE I: Mythic Dawn (0s - 8s)
    logEvent('era', 1, 'Age I: Mythic Dawn');
    await sleep(1150);
    await page.click('[data-action-id="build-river-town"]');
    logEvent('build', 1, 'Oakhaven River Town');
    await sleep(1100);
    await page.click('[data-action-id="build-stone-circle"]');
    logEvent('build', 1, 'Ashen Stone Circle');
    await sleep(1100);
    await page.click('[data-action-id="build-sacred-grove"]');
    logEvent('build', 1, 'Oakhaven Sacred Grove');
    await sleep(1150);
    await page.screenshot({ path: path.join(ARTIFACTS, 'age1-mythic-dawn.png') });
    await sleep(850);

    // AGE II: Sorcerer-Kings (8s - 15s)
    await page.click('#btn-advance');
    logEvent('era', 2, 'Age II: Sorcerer-Kings');
    await page.evaluate(() => {
      window.__FRACTURE_ATLAS__.renderer.setCameraView([-22, 48, 66], [2, 3, -2]);
    });
    await sleep(1050);
    await page.click('[data-action-id="build-mana-dam"]');
    logEvent('build', 2, 'Highreach Mana Dam');
    await sleep(1100);
    await page.click('[data-action-id="build-sky-spire"]');
    logEvent('build', 2, 'Cindervale Sky-Spire');
    await sleep(1050);
    await page.click('[data-action-id="build-sky-spire"]');
    logEvent('build', 2, 'Highreach Sky-Spire');
    await sleep(1050);
    await page.click('[data-action-id="build-obelisk"]');
    logEvent('build', 2, 'Arcane Obelisk');
    await sleep(1050);

    // AGE III: Arcane Industrial (15s - 21.5s)
    await page.click('#btn-advance');
    logEvent('era', 3, 'Age III: Arcane Industrial');
    await page.evaluate(() => {
      window.__FRACTURE_ATLAS__.renderer.setCameraView([12, 50, 68], [8, 3, -6]);
    });
    await sleep(1050);
    await page.click('[data-action-id="build-foundry"]');
    logEvent('build', 3, 'Ironsteppe Foundry Citadel');
    await sleep(1100);
    await page.click('[data-action-id="build-strip-quarry"]');
    logEvent('build', 3, 'Ironsteppe Strip-Quarry');
    await sleep(1100);
    await page.click('[data-action-id="build-railway"]');
    logEvent('build', 3, 'Aether Railway Viaduct');
    await sleep(1150);

    // AGE IV: The Great Fracture (21.5s - 30.5s)
    await page.click('#btn-advance');
    logEvent('era', 4, 'Age IV: The Great Fracture');
    await page.evaluate(() => {
      window.__FRACTURE_ATLAS__.renderer.setCameraView([-6, 54, 72], [4, 2, 2]);
    });
    await sleep(1100);

    await page.click('[data-action-id="breach-mana-dam"]');
    logEvent('dam_breach', 4, 'Highreach Mana-Dam Breach');
    await sleep(1900);

    await page.click('[data-action-id="fire-sundering"]');
    logEvent('arcane_sundering', 4, 'Arcane Sundering of Cindervale');
    await sleep(1900);
    await page.screenshot({ path: path.join(ARTIFACTS, 'age4-great-fracture.png') });
    await sleep(800);

    await page.click('[data-action-id="empire-collapse"]');
    logEvent('empire_collapse', 4, 'Collapse of the Arcane Empires');
    await sleep(1600);

    // AGE V: Ash Revival (30.5s - 37.5s)
    await page.click('#btn-advance');
    logEvent('era', 5, 'Age V: Ash Revival');
    await page.evaluate(() => {
      window.__FRACTURE_ATLAS__.renderer.setCameraView([-12, 48, 68], [4, 2, 3]);
    });
    await sleep(1000);
    await page.click('[data-action-id="quarry-ruin"]');
    logEvent('build', 5, 'Quarry Ancient Ruin');
    await sleep(1000);
    await page.click('[data-action-id="revere-ruin"]');
    logEvent('build', 5, 'Revere Ancient Ruin');
    await sleep(1000);
    await page.click('[data-action-id="build-survivor"]');
    logEvent('build', 5, 'Survivor Settlement in Ruins');
    await sleep(1000);
    await page.click('[data-action-id="build-sanctuary"]');
    logEvent('build', 5, 'Pilgrimage Sanctuary');
    await sleep(1050);
    await page.screenshot({ path: path.join(ARTIFACTS, 'age5-ash-revival.png') });

    // Time-Scrub Atlas Sweep: Age I -> Age II -> Age III -> Age IV -> Age V (37.5s - 45.5s)
    await page.evaluate(() => {
      window.__FRACTURE_ATLAS__.renderer.setCameraView([-8, 55, 76], [3, 2, 2]);
    });
    for (const age of [1, 2, 3, 4, 5]) {
      await page.click(`.age-tick[data-age="${age}"]`);
      logEvent('scrub', age, `Time-Scrub Atlas -> Age ${age}`);
      await sleep(1250);
    }

    // Explicit save to IndexedDB & capture pre-reload stratigraphy
    await page.evaluate(() => window.__FRACTURE_ATLAS__.saveNow());
    const preReload = await page.evaluate(() => ({
      currentAge: window.__FRACTURE_ATLAS__.world.currentAge,
      highestUnlockedAge: window.__FRACTURE_ATLAS__.world.highestUnlockedAge,
      chronicleCount: window.__FRACTURE_ATLAS__.world.chronicle.length,
      fps: window.__FRACTURE_ATLAS__.renderer.getFps(),
      stratigraphy: window.__FRACTURE_ATLAS__.getStratigraphySummary(),
    }));

    const totalSec = Number(((Date.now() - t0) / 1000).toFixed(2));
    fs.writeFileSync(
      path.join(ARTIFACTS, 'audio_events.json'),
      JSON.stringify({ totalSec, events: audioEvents }, null, 2)
    );

    const video = page.video();
    await page.close();
    const rawVideoPath = await video.path();
    const targetWebm = path.join(ARTIFACTS, 'raw-chronicle.webm');
    fs.copyFileSync(rawVideoPath, targetWebm);
    if (rawVideoPath !== targetWebm) fs.unlinkSync(rawVideoPath);

    // --- PART 2: Full Reload & IndexedDB Persistence Verification ---
    const page2 = await context.newPage();
    page2.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page2.on('pageerror', (err) => pageErrors.push(String(err)));

    await page2.goto(URL, { waitUntil: 'networkidle' });
    await page2.waitForFunction(
      () => window.__FRACTURE_ATLAS__ && window.__FRACTURE_ATLAS__.world.currentAge === 5,
      { timeout: 10000 }
    );

    // Replay all 5 Time-Scrub Atlas snapshots after reload
    const postScrubCheck = [];
    for (const age of [1, 2, 3, 4, 5]) {
      await page2.click(`.age-tick[data-age="${age}"]`);
      await page2.waitForTimeout(120);
      const snapCheck = await page2.evaluate(() => ({
        viewingAge: window.__FRACTURE_ATLAS__.world.viewingAge,
        banner: document.getElementById('age-banner')?.textContent || '',
      }));
      postScrubCheck.push(snapCheck);
    }

    // Verify JSON export/import round-trip
    const jsonRoundTripOk = await page2.evaluate(async () => {
      const exported = window.__FRACTURE_ATLAS__.exportJSON();
      await window.__FRACTURE_ATLAS__.importJSON(exported);
      return window.__FRACTURE_ATLAS__.world.currentAge === 5 && exported.length > 50000;
    });

    const postReload = await page2.evaluate(() => ({
      currentAge: window.__FRACTURE_ATLAS__.world.currentAge,
      highestUnlockedAge: window.__FRACTURE_ATLAS__.world.highestUnlockedAge,
      chronicleCount: window.__FRACTURE_ATLAS__.world.chronicle.length,
      stratigraphy: window.__FRACTURE_ATLAS__.getStratigraphySummary(),
    }));

    await context.close();
    await browser.close();

    // --- Assertions ---
    const exactMatch =
      JSON.stringify(preReload.stratigraphy) === JSON.stringify(postReload.stratigraphy);
    const s1 = postReload.stratigraphy[1];
    const s3 = postReload.stratigraphy[3];
    const s4 = postReload.stratigraphy[4];
    const s5 = postReload.stratigraphy[5];

    const checks = {
      zeroConsoleErrors: consoleErrors.length === 0 && pageErrors.length === 0,
      damBreachFloodedBasin: s1.inlandSeaCells === 0 && s4.inlandSeaCells > 100 && s5.inlandSeaCells === s4.inlandSeaCells,
      oakhavenWaterPersists: s1.oakhavenCenterWater === 0 && s4.oakhavenCenterWater >= 3.0 && s5.oakhavenCenterWater === s4.oakhavenCenterWater,
      sunderingCraterGlassed: s1.glassedCells === 0 && s4.glassedCells > 80 && s5.glassedCells === s4.glassedCells,
      cindervaleHeightDepressed: s4.cindervaleCenterHeight < s1.cindervaleCenterHeight - 2.0 && s5.cindervaleCenterHeight === s4.cindervaleCenterHeight,
      stripQuarryCarved: s3.quarryCells > 20 && s5.quarryCells >= s3.quarryCells,
      ruinsPersistAndInteractive:
        s4.ruins >= 4 &&
        s5.ruins >= 4 &&
        (s5.ruinStates.quarried || 0) >= 1 &&
        (s5.ruinStates.revered || 0) >= 1 &&
        (s5.ruinStates.submerged || 0) >= 1,
      indexedDBExactMatch: exactMatch,
      jsonRoundTripOk,
      timeScrubAll5Ages: postScrubCheck.length === 5 && postScrubCheck.every((c, i) => c.viewingAge === i + 1),
    };

    const allPass = Object.values(checks).every(Boolean);

    // Write STRATIGRAPHY_REPORT.md
    const tableRows = [1, 2, 3, 4, 5].map((a) => {
      const r = postReload.stratigraphy[a];
      return '| Age ' + a + ' | ' + r.title + ' | ' + r.structures + ' | ' + r.ruins + ' | ' + r.inlandSeaCells + ' | ' + r.glassedCells + ' | ' + r.quarryCells + ' | ' + r.oakhavenCenterWater.toFixed(2) + ' | ' + r.cindervaleCenterHeight.toFixed(3) + ' |';
    });
    const checkLines = Object.entries(checks).map(([k, v]) => '- [' + (v ? 'x' : ' ') + '] **' + k + '**: ' + (v ? 'PASS' : 'FAIL'));
    const scrubLines = postScrubCheck.map((c) => '- Age ' + c.viewingAge + ': "' + c.banner + '"');
    const report = [
      '# The Fracture-Age Continent — Multi-Age Stratigraphy & Persistence Verification Report',
      '',
      '- **Date:** ' + new Date().toISOString(),
      '- **Continent:** Vaelora (Original Fantasy Setting)',
      '- **Overall Verdict:** ' + (allPass ? '**PASS** (All 10 geological, ruin-layer, persistence, and UI checks passed)' : '**FAIL**'),
      '- **Console Errors:** ' + consoleErrors.length + ' | **Page Errors:** ' + pageErrors.length,
      '- **Captured Chronicle Duration:** ' + totalSec + 's',
      '',
      '## 1. Per-Age Geological & Ruin Stratigraphy Matrix',
      '',
      '| Age | Era Title | Active Structures | Ruin Layers | Inland Sea Tiles | Glassed Crater Tiles | Quarry-Scarred Tiles | Oakhaven Center Water (m) | Cindervale Center Elevation (m) |',
      '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
      ...tableRows,
      '',
      '## 2. Measured Irreversible World-Scarring Deltas',
      '',
      '- **Highreach Mana-Dam Breach (Age IV -> Age V):**',
      '  - Age I Oakhaven Basin Inland Sea tiles: ' + s1.inlandSeaCells + ' (water surface: ' + s1.oakhavenCenterWater.toFixed(2) + ' m)',
      '  - Age IV post-breach Inland Sea tiles: ' + s4.inlandSeaCells + ' (water surface: ' + s4.oakhavenCenterWater.toFixed(2) + ' m)',
      '  - Age V persisted Inland Sea tiles: ' + s5.inlandSeaCells + ' (exact permanence confirmed; submerged ruins: ' + (s5.ruinStates.submerged || 0) + ')',
      '- **Arcane Sundering Strike on Cindervale (Age IV -> Age V):**',
      '  - Age I Cindervale center elevation: ' + s1.cindervaleCenterHeight.toFixed(3) + ' m (Glassed tiles: ' + s1.glassedCells + ')',
      '  - Age IV post-strike center elevation: ' + s4.cindervaleCenterHeight.toFixed(3) + ' m (Delta: ' + (s4.cindervaleCenterHeight - s1.cindervaleCenterHeight).toFixed(3) + ' m, Glassed tiles: ' + s4.glassedCells + ')',
      '  - Age V persisted crater elevation: ' + s5.cindervaleCenterHeight.toFixed(3) + ' m (Glassed tiles: ' + s5.glassedCells + ' — exact permanence confirmed)',
      '- **Ironsteppe Strip-Quarry (Age III -> Age V):**',
      '  - Quarry-scarred terraced tiles: ' + s3.quarryCells + ' (Age III) -> ' + s5.quarryCells + ' (Age V)',
      '- **Age V Ruin-Layer Stratigraphy (Quarry & Revere):**',
      '  - Ruin states persisted across reload: ' + JSON.stringify(s5.ruinStates),
      '  - Age V active revival structures built amidst ruins: ' + s5.structures,
      '',
      '## 3. Persistence & Verification Checks',
      '',
      ...checkLines,
      '',
      '## 4. Time-Scrub Atlas Post-Reload Replay',
      '',
      ...scrubLines,
      '',
    ].join('\n');
    fs.writeFileSync(path.join(ROOT, 'STRATIGRAPHY_REPORT.md'), report);
    console.log('=== VERIFICATION SUMMARY ===');
    console.log(JSON.stringify({ allPass, totalSec, consoleErrors, pageErrors, checks }, null, 2));
    if (!allPass) process.exitCode = 1;
  } finally {
    server.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
