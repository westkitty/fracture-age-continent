import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  AGE_META,
  AgeNumber,
  BiomeId,
  EraSnapshot,
  RuinLayerRecord,
  StructureRecord,
} from './types';
import {
  GRID_SIZE,
  SEA_LEVEL,
  WORLD_SIZE,
  gridIndex,
  gridToWorld,
  worldToGrid,
} from './continent';

interface TransientEffect {
  group: THREE.Group;
  age: number;
  duration: number;
  update: (t: number, dt: number) => void;
}

export interface ProvinceLabel {
  id: string;
  name: string;
  worldPos: THREE.Vector3;
}

export class ContinentRenderer {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private terrainMesh: THREE.Mesh;
  private terrainGeo: THREE.PlaneGeometry;
  private oceanMesh: THREE.Mesh;
  private inlandWaterMesh: THREE.Mesh | null = null;

  private structureGroup: THREE.Group;
  private ruinGroup: THREE.Group;
  private railwayGroup: THREE.Group;
  private vfxGroup: THREE.Group;
  private animatedMeshes: { mesh: THREE.Object3D; kind: 'crystal' | 'aura' | 'ember' }[] = [];
  private effects: TransientEffect[] = [];

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private shakeTime = 0;
  private shakeIntensity = 0;
  private clock = new THREE.Clock();
  private rafId = 0;
  private fpsSamples: number[] = [];
  private lastFps = 60;

  private onTerrainClick?: (gx: number, gz: number, wx: number, wz: number) => void;
  private onRuinClick?: (ruinId: string) => void;
  private pointerDownPos = { x: 0, y: 0 };

  private labelLayer: HTMLElement;
  private labelElements = new Map<string, HTMLDivElement>();
  private provinceLabels: ProvinceLabel[] = [];

  constructor(
    container: HTMLElement,
    callbacks: {
      onTerrainClick?: (gx: number, gz: number, wx: number, wz: number) => void;
      onRuinClick?: (ruinId: string) => void;
    }
  ) {
    this.container = container;
    this.onTerrainClick = callbacks.onTerrainClick;
    this.onRuinClick = callbacks.onRuinClick;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#2c5d8a');
    this.scene.fog = new THREE.FogExp2('#c9bfa8', 0.0048);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 450);
    this.camera.position.set(-8, 56, 78);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Floating 3D-projected province label layer
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'province-label-layer';
    container.appendChild(this.labelLayer);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = Math.PI * 0.12;
    this.controls.minDistance = 24;
    this.controls.maxDistance = 145;
    this.controls.target.set(2, 2, 2);
    this.controls.update();

    // Lighting
    this.hemiLight = new THREE.HemisphereLight('#b5d6f5', '#4c5743', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff1d0', 1.75);
    this.sunLight.position.set(55, 78, 42);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0008;
    this.scene.add(this.sunLight);

    // Terrain mesh
    this.terrainGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, GRID_SIZE - 1, GRID_SIZE - 1);
    this.terrainGeo.rotateX(-Math.PI / 2);
    const colors = new Float32Array(GRID_SIZE * GRID_SIZE * 3);
    this.terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.06,
      flatShading: true,
    });
    this.terrainMesh = new THREE.Mesh(this.terrainGeo, terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.castShadow = true;
    this.scene.add(this.terrainMesh);

    // Ocean plane
    const oceanGeo = new THREE.PlaneGeometry(360, 360, 1, 1);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: '#1b4f6e',
      roughness: 0.28,
      metalness: 0.25,
      transparent: true,
      opacity: 0.9,
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.position.y = SEA_LEVEL;
    this.oceanMesh.receiveShadow = true;
    this.scene.add(this.oceanMesh);

    // Groups
    this.structureGroup = new THREE.Group();
    this.ruinGroup = new THREE.Group();
    this.railwayGroup = new THREE.Group();
    this.vfxGroup = new THREE.Group();
    this.scene.add(this.structureGroup, this.ruinGroup, this.railwayGroup, this.vfxGroup);

    // Pointer interaction
    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });
    this.renderer.domElement.addEventListener('pointerup', (e) => this.handlePointerUp(e));
    window.addEventListener('resize', () => this.resize());

    this.animate();
  }

  public getFps(): number {
    return this.lastFps;
  }

  public setCameraView(pos: [number, number, number], target: [number, number, number]): void {
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.controls.target.set(target[0], target[1], target[2]);
    this.controls.update();
  }

  public resize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private handlePointerUp(e: PointerEvent): void {
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moved > 8) return; // Dragged camera

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // Check ruins first so users can tap a ruin directly to Quarry or Revere it
    const ruinHits = this.raycaster.intersectObjects(this.ruinGroup.children, true);
    if (ruinHits.length > 0) {
      let obj: THREE.Object3D | null = ruinHits[0].object;
      while (obj && !obj.userData.ruinId) {
        obj = obj.parent;
      }
      if (obj && obj.userData.ruinId && this.onRuinClick) {
        this.onRuinClick(obj.userData.ruinId as string);
        return;
      }
    }

    // Otherwise check terrain hit
    const hits = this.raycaster.intersectObject(this.terrainMesh, false);
    if (hits.length > 0 && this.onTerrainClick) {
      const p = hits[0].point;
      const gx = worldToGrid(p.x);
      const gz = worldToGrid(p.z);
      this.onTerrainClick(gx, gz, p.x, p.z);
    }
  }

  public renderSnapshot(snap: EraSnapshot, displayAge: AgeNumber): void {
    this.applyAgeAtmosphere(displayAge);
    this.updateTerrainGeometry(snap);
    this.rebuildInlandWater(snap);
    this.rebuildStructures(snap);
    this.rebuildRuins(snap);
    this.updateProvinceLabels(snap);
  }

  private applyAgeAtmosphere(age: AgeNumber): void {
    const meta = AGE_META[age];
    this.scene.background = new THREE.Color(meta.skyTop);
    this.scene.fog = new THREE.FogExp2(meta.fogColor, age === 4 ? 0.0062 : 0.0044);
    this.sunLight.color.set(meta.sunColor);
    this.sunLight.intensity = age === 4 ? 1.55 : age === 5 ? 1.65 : 1.75;
    this.hemiLight.color.set(meta.ambientColor);
    if (age === 4) {
      this.sunLight.position.set(40, 48, 52);
    } else if (age === 5) {
      this.sunLight.position.set(62, 65, 36);
    } else {
      this.sunLight.position.set(55, 78, 42);
    }
  }

  private updateTerrainGeometry(snap: EraSnapshot): void {
    const pos = this.terrainGeo.attributes.position as THREE.BufferAttribute;
    const col = this.terrainGeo.attributes.color as THREE.BufferAttribute;
    const c = new THREE.Color();

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const idx = gridIndex(gx, gz);
        const h = snap.heights[idx];
        const b = snap.biomes[idx] as BiomeId;
        pos.setY(idx, h);

        if (b === BiomeId.Ocean || h <= SEA_LEVEL) {
          c.set('#1f3b4d');
        } else if (b === BiomeId.GlassedWasteland) {
          // Glowing obsidian-amber vitrified crater
          const glow = Math.max(0, Math.min(1, (3.2 - h) / 2.8));
          c.setRGB(0.14 + glow * 0.72, 0.08 + glow * 0.28, 0.14 + glow * 0.06);
        } else if (b === BiomeId.InlandSea) {
          c.set('#225866');
        } else if (b === BiomeId.QuarryScarred) {
          const terr = ((gx + gz) % 2) * 0.06;
          c.setRGB(0.56 + terr, 0.45 + terr, 0.34 + terr);
        } else if (b === BiomeId.AshRevival) {
          c.set('#6d7a5e');
        } else if (b === BiomeId.MountainRock || h >= 7.2) {
          if (h >= 10.4) {
            c.set('#e5ebf0'); // Snow peak
          } else {
            const t = (h - 7.2) / 3.2;
            c.setRGB(0.42 + t * 0.22, 0.43 + t * 0.22, 0.45 + t * 0.24);
          }
        } else if (b === BiomeId.HighlandForest) {
          c.set('#376440');
        } else {
          // Fertile Basin with subtle moisture gradient
          const lush = Math.max(0, Math.min(1, (h - 0.8) / 3.2));
          c.setRGB(0.28 + lush * 0.12, 0.56 + lush * 0.08, 0.27 + lush * 0.05);
        }

        col.setXYZ(idx, c.r, c.g, c.b);
      }
    }

    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.terrainGeo.computeVertexNormals();
  }

  private rebuildInlandWater(snap: EraSnapshot): void {
    if (this.inlandWaterMesh) {
      this.scene.remove(this.inlandWaterMesh);
      this.inlandWaterMesh.geometry.dispose();
      (this.inlandWaterMesh.material as THREE.Material).dispose();
      this.inlandWaterMesh = null;
    }

    const positions: number[] = [];
    const normals: number[] = [];
    const cellW = WORLD_SIZE / (GRID_SIZE - 1);

    for (let gz = 0; gz < GRID_SIZE - 1; gz++) {
      for (let gx = 0; gx < GRID_SIZE - 1; gx++) {
        const i00 = gridIndex(gx, gz);
        const i10 = gridIndex(gx + 1, gz);
        const i01 = gridIndex(gx, gz + 1);
        const i11 = gridIndex(gx + 1, gz + 1);

        const wl = Math.max(
          snap.waterLevel[i00],
          snap.waterLevel[i10],
          snap.waterLevel[i01],
          snap.waterLevel[i11]
        );
        if (wl <= SEA_LEVEL) continue;

        const minH = Math.min(
          snap.heights[i00],
          snap.heights[i10],
          snap.heights[i01],
          snap.heights[i11]
        );
        if (wl <= minH + 0.02) continue;

        const x0 = gridToWorld(gx);
        const z0 = gridToWorld(gz);
        const x1 = x0 + cellW;
        const z1 = z0 + cellW;

        // Two triangles for this flooded cell
        positions.push(
          x0, wl, z0,  x0, wl, z1,  x1, wl, z1,
          x0, wl, z0,  x1, wl, z1,  x1, wl, z0
        );
        for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
      }
    }

    if (positions.length === 0) return;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    const mat = new THREE.MeshStandardMaterial({
      color: '#2ca9b8',
      emissive: '#0c3f4d',
      emissiveIntensity: 0.35,
      roughness: 0.18,
      metalness: 0.25,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    this.inlandWaterMesh = new THREE.Mesh(geo, mat);
    this.inlandWaterMesh.receiveShadow = true;
    this.scene.add(this.inlandWaterMesh);
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
    }
  }

  private rebuildStructures(snap: EraSnapshot): void {
    this.clearGroup(this.structureGroup);
    this.clearGroup(this.railwayGroup);
    this.animatedMeshes = [];

    const byId = new Map<string, StructureRecord>();
    for (const s of snap.structures) byId.set(s.id, s);

    for (const st of snap.structures) {
      const h = snap.heights[gridIndex(st.gx, st.gz)];
      const obj = this.buildStructureMesh(st);
      obj.position.set(st.x, h, st.z);
      this.structureGroup.add(obj);

      // Draw glowing Aether Railway viaduct track to connected hub
      if (st.type === 'aether_railway') {
        const target =
          (st.connectedToId && byId.get(st.connectedToId)) ||
          snap.structures.find((o) => o.id !== st.id && (o.type === 'foundry_citadel' || o.type === 'sky_spire' || o.type === 'river_town'));
        if (target) {
          this.buildRailwayViaduct(st, target, snap);
        }
      }
    }
  }

  private buildRailwayViaduct(a: StructureRecord, b: StructureRecord, snap: EraSnapshot): void {
    const start = new THREE.Vector3(a.x, snap.heights[gridIndex(a.gx, a.gz)] + 1.4, a.z);
    const end = new THREE.Vector3(b.x, snap.heights[gridIndex(b.gx, b.gz)] + 1.4, b.z);
    const dist = start.distanceTo(end);
    if (dist < 2) return;

    const dir = new THREE.Vector3().subVectors(end, start).normalize();
    const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);

    // Glowing cyan-gold rail beam
    const railGeo = new THREE.BoxGeometry(0.55, 0.28, dist);
    const railMat = new THREE.MeshStandardMaterial({
      color: '#5de2ff',
      emissive: '#1fa9d6',
      emissiveIntensity: 0.75,
      metalness: 0.5,
      roughness: 0.25,
    });
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.copy(mid);
    rail.lookAt(end);
    this.railwayGroup.add(rail);

    // Stone viaduct pillars along the span
    const steps = Math.max(2, Math.floor(dist / 5));
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#6b6762', roughness: 0.85 });
    for (let i = 1; i < steps; i++) {
      const p = new THREE.Vector3().lerpVectors(start, end, i / steps);
      const groundH = snap.heights[gridIndex(worldToGrid(p.x), worldToGrid(p.z))];
      const pillarH = Math.max(0.8, p.y - groundH);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, pillarH, 0.65), pillarMat);
      pillar.position.set(p.x, groundH + pillarH * 0.5, p.z);
      pillar.castShadow = true;
      this.railwayGroup.add(pillar);
    }
    void dir;
  }

  private buildStructureMesh(st: StructureRecord): THREE.Group {
    const g = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#9c968b', roughness: 0.85 });
    const darkStoneMat = new THREE.MeshStandardMaterial({ color: '#54514d', roughness: 0.82 });
    const alabasterMat = new THREE.MeshStandardMaterial({ color: '#e8e2d5', roughness: 0.45, metalness: 0.1 });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#e6b85c', roughness: 0.3, metalness: 0.75 });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#7d5533', roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#9e4731', roughness: 0.75 });

    switch (st.type) {
      case 'stone_circle': {
        for (let i = 0; i < 7; i++) {
          const ang = (i / 7) * Math.PI * 2;
          const monolith = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.2 + (i % 2) * 0.5, 0.4), stoneMat);
          monolith.position.set(Math.cos(ang) * 2.4, 1.0, Math.sin(ang) * 2.4);
          monolith.rotation.y = -ang;
          monolith.castShadow = true;
          g.add(monolith);
        }
        const altar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.7, 0.9, 0.55, 6),
          new THREE.MeshStandardMaterial({ color: '#69c4a6', emissive: '#226652', emissiveIntensity: 0.45 })
        );
        altar.position.y = 0.28;
        g.add(altar);
        break;
      }
      case 'river_town': {
        const offsets = [
          [-1.3, -0.9], [1.1, -0.7], [-0.4, 1.2], [1.4, 1.1],
        ];
        offsets.forEach(([ox, oz], i) => {
          const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.95, 1.0), woodMat);
          body.position.set(ox, 0.48, oz);
          body.castShadow = true;
          const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.8, 4), roofMat);
          roof.position.set(ox, 1.32, oz);
          roof.rotation.y = Math.PI / 4 + i * 0.2;
          roof.castShadow = true;
          g.add(body, roof);
        });
        break;
      }
      case 'sacred_grove': {
        const foliageMat = new THREE.MeshStandardMaterial({ color: '#2b7a4b', roughness: 0.8 });
        const coords = [
          [0, 0, 1.4], [-1.5, 0.9, 1.0], [1.4, -0.8, 1.1], [-1.1, -1.2, 0.9], [1.1, 1.2, 0.95],
        ];
        for (const [cx, cz, s] of coords) {
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.25 * s, 1.1 * s, 6), woodMat);
          trunk.position.set(cx, 0.55 * s, cz);
          const crown = new THREE.Mesh(new THREE.ConeGeometry(1.05 * s, 2.2 * s, 7), foliageMat);
          crown.position.set(cx, 1.9 * s, cz);
          crown.castShadow = true;
          g.add(trunk, crown);
        }
        break;
      }
      case 'sky_spire': {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.3, 1.6, 8), alabasterMat);
        base.position.y = 0.8;
        base.castShadow = true;
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.4, 6.2, 8), alabasterMat);
        shaft.position.y = 4.6;
        shaft.castShadow = true;
        const crown = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.0, 8), goldMat);
        crown.position.y = 8.6;
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.65, 0.14, 8, 24),
          new THREE.MeshStandardMaterial({ color: '#80e5ff', emissive: '#38b6ff', emissiveIntensity: 0.9 })
        );
        ring.position.y = 7.4;
        ring.rotation.x = Math.PI * 0.35;
        this.animatedMeshes.push({ mesh: ring, kind: 'crystal' });
        g.add(base, shaft, crown, ring);
        break;
      }
      case 'mana_dam': {
        // Curved monumental stone dam wall
        const leftWall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, 1.8), darkStoneMat);
        leftWall.position.set(-2.6, 1.6, 0);
        leftWall.rotation.y = 0.18;
        leftWall.castShadow = true;
        const rightWall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, 1.8), darkStoneMat);
        rightWall.position.set(2.6, 1.6, 0);
        rightWall.rotation.y = -0.18;
        rightWall.castShadow = true;
        g.add(leftWall, rightWall);

        if (!st.breached) {
          const centerWall = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.8, 2.0), stoneMat);
          centerWall.position.set(0, 1.7, 0.2);
          centerWall.castShadow = true;
          const runeGate = new THREE.Mesh(
            new THREE.BoxGeometry(1.4, 2.2, 2.15),
            new THREE.MeshStandardMaterial({ color: '#5be3ff', emissive: '#1fa9d6', emissiveIntensity: 0.85 })
          );
          runeGate.position.set(0, 1.5, 0.2);
          g.add(centerWall, runeGate);
        } else {
          // Breached jagged gap with surging cyan-white foam
          const foam = new THREE.Mesh(
            new THREE.BoxGeometry(2.6, 1.2, 3.4),
            new THREE.MeshStandardMaterial({ color: '#b8f3ff', emissive: '#38c3e0', emissiveIntensity: 0.6, transparent: true, opacity: 0.82 })
          );
          foam.position.set(0, 0.4, 0.9);
          g.add(foam);
        }
        break;
      }
      case 'arcane_obelisk': {
        const pedestal = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.8, 2.0), darkStoneMat);
        pedestal.position.y = 0.4;
        const needle = new THREE.Mesh(
          new THREE.ConeGeometry(0.75, 5.8, 4),
          new THREE.MeshStandardMaterial({ color: '#2b2042', emissive: '#6e38d6', emissiveIntensity: 0.45, metalness: 0.5 })
        );
        needle.position.y = 3.8;
        needle.castShadow = true;
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(1.2, 0.1, 8, 20),
          new THREE.MeshStandardMaterial({ color: '#d08eff', emissive: '#9b4dff', emissiveIntensity: 0.9 })
        );
        halo.position.y = 4.6;
        halo.rotation.x = Math.PI / 2;
        this.animatedMeshes.push({ mesh: halo, kind: 'crystal' });
        g.add(pedestal, needle, halo);
        break;
      }
      case 'aether_railway': {
        const depot = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 2.2), darkStoneMat);
        depot.position.y = 0.8;
        depot.castShadow = true;
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(1.3, 0.16, 8, 16, Math.PI),
          new THREE.MeshStandardMaterial({ color: '#64e5ff', emissive: '#1fa9d6', emissiveIntensity: 0.85 })
        );
        arch.position.set(0, 1.6, 0);
        g.add(depot, arch);
        break;
      }
      case 'strip_quarry': {
        // Derrick crane & ore frames on pit rim
        const crane = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 0.35), woodMat);
        crane.position.set(1.8, 1.8, 0);
        crane.rotation.z = 0.25;
        const boom = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.28, 0.28), woodMat);
        boom.position.set(0.6, 3.3, 0);
        const shack = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.4), darkStoneMat);
        shack.position.set(-1.9, 0.55, 0.8);
        g.add(crane, boom, shack);
        break;
      }
      case 'foundry_citadel': {
        const keep = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 3.4), darkStoneMat);
        keep.position.y = 1.4;
        keep.castShadow = true;
        const stack1 = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 4.6, 8), darkStoneMat);
        stack1.position.set(-1.1, 3.3, -1.1);
        const stack2 = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 4.2, 8), darkStoneMat);
        stack2.position.set(1.1, 3.1, -1.1);
        const furnaceGlow = new THREE.Mesh(
          new THREE.BoxGeometry(1.4, 1.0, 3.55),
          new THREE.MeshStandardMaterial({ color: '#ff8a3d', emissive: '#ff5100', emissiveIntensity: 0.95 })
        );
        furnaceGlow.position.set(0, 1.1, 0);
        g.add(keep, stack1, stack2, furnaceGlow);
        break;
      }
      case 'survivor_settlement': {
        const coords = [
          [-1.2, -0.6], [1.1, 0.8], [-0.3, 1.3],
        ];
        for (const [ox, oz] of coords) {
          const hut = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 1.0), stoneMat);
          hut.position.set(ox, 0.42, oz);
          const tarp = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.65, 4), new THREE.MeshStandardMaterial({ color: '#b58453' }));
          tarp.position.set(ox, 1.15, oz);
          g.add(hut, tarp);
        }
        const hearth = new THREE.Mesh(
          new THREE.SphereGeometry(0.32, 8, 8),
          new THREE.MeshStandardMaterial({ color: '#ffbe55', emissive: '#ff8811', emissiveIntensity: 1.1 })
        );
        hearth.position.set(0, 0.35, 0);
        g.add(hearth);
        break;
      }
      case 'pilgrimage_sanctuary': {
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.1, 0.7, 8), alabasterMat);
        plinth.position.y = 0.35;
        const dome = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), goldMat);
        dome.position.y = 0.7;
        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(0.38, 10, 10),
          new THREE.MeshStandardMaterial({ color: '#ffe594', emissive: '#ffb700', emissiveIntensity: 1.2 })
        );
        beacon.position.y = 2.35;
        this.animatedMeshes.push({ mesh: beacon, kind: 'aura' });
        g.add(plinth, dome, beacon);
        break;
      }
    }

    return g;
  }

  private rebuildRuins(snap: EraSnapshot): void {
    this.clearGroup(this.ruinGroup);

    for (const ruin of snap.ruins) {
      const h = snap.heights[gridIndex(ruin.gx, ruin.gz)];
      const obj = this.buildRuinMesh(ruin);
      obj.position.set(ruin.x, h, ruin.z);
      obj.userData.ruinId = ruin.id;
      this.ruinGroup.add(obj);
    }
  }

  private buildRuinMesh(ruin: RuinLayerRecord): THREE.Group {
    const g = new THREE.Group();
    const isSubmerged = ruin.state === 'submerged';
    const isQuarried = ruin.state === 'quarried';
    const isRevered = ruin.state === 'revered';

    const ruinMat = new THREE.MeshStandardMaterial({
      color: isSubmerged ? '#355459' : isQuarried ? '#877865' : '#7a756c',
      roughness: 0.94,
    });

    const scaleH = Math.max(0.35, ruin.intactRatio);

    // Broken base & shattered spire/wall stumps
    const stump1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.4 * scaleH, 1.4), ruinMat);
    stump1.position.set(-0.7, 1.1 * scaleH, -0.4);
    stump1.rotation.z = 0.14;
    stump1.castShadow = true;

    const stump2 = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.95, 3.6 * scaleH, 7), ruinMat);
    stump2.position.set(0.85, 1.6 * scaleH, 0.45);
    stump2.rotation.x = -0.18;
    stump2.castShadow = true;

    const fallenShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 2.6, 7), ruinMat);
    fallenShaft.position.set(0.2, 0.35, -1.35);
    fallenShaft.rotation.z = Math.PI * 0.46;
    fallenShaft.rotation.y = 0.5;
    g.add(stump1, stump2, fallenShaft);

    if (isQuarried) {
      // Visible quarry cuts, timber scaffold, and neatly stacked salvaged stone blocks
      const blockMat = new THREE.MeshStandardMaterial({ color: '#c7baa3', roughness: 0.8 });
      for (let i = 0; i < 4; i++) {
        const blk = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 0.65), blockMat);
        blk.position.set(-2.0 + (i % 2) * 0.75, 0.25 + Math.floor(i / 2) * 0.45, 1.35);
        g.add(blk);
      }
    }

    if (isRevered) {
      // Glowing golden sacred pilgrimage aura + lantern path posts
      const aura = new THREE.Mesh(
        new THREE.TorusGeometry(2.5, 0.1, 8, 28),
        new THREE.MeshStandardMaterial({
          color: '#ffd97a',
          emissive: '#ffaa00',
          emissiveIntensity: 1.05,
        })
      );
      aura.rotation.x = Math.PI / 2;
      aura.position.y = 0.45;
      this.animatedMeshes.push({ mesh: aura, kind: 'aura' });
      g.add(aura);

      const lanternMat = new THREE.MeshStandardMaterial({
        color: '#fff1b8',
        emissive: '#ffb300',
        emissiveIntensity: 1.3,
      });
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + 0.4;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.1, 6), ruinMat);
        post.position.set(Math.cos(ang) * 2.8, 0.55, Math.sin(ang) * 2.8);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), lanternMat);
        lamp.position.set(Math.cos(ang) * 2.8, 1.2, Math.sin(ang) * 2.8);
        g.add(post, lamp);
      }
    }

    return g;
  }

  public triggerDamBreachVFX(x: number, z: number): void {
    this.shakeTime = 1.4;
    this.shakeIntensity = 0.85;
    const grp = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(1.0, 2.6, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#6ce8ff',
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(x, 3.6, z + 6);
    grp.add(ring);
    this.vfxGroup.add(grp);

    this.effects.push({
      group: grp,
      age: 0,
      duration: 2.2,
      update: (t) => {
        const s = 1 + t * 9.5;
        ring.scale.set(s, 1, s);
        ringMat.opacity = Math.max(0, 0.9 * (1 - t));
      },
    });
  }

  public triggerArcaneSunderingVFX(x: number, z: number): void {
    this.shakeTime = 1.9;
    this.shakeIntensity = 1.35;
    const grp = new THREE.Group();

    const beamGeo = new THREE.CylinderGeometry(1.6, 3.2, 65, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#ff9642',
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(x, 34, z);

    const shockGeo = new THREE.RingGeometry(0.8, 2.4, 32);
    shockGeo.rotateX(-Math.PI / 2);
    const shockMat = new THREE.MeshBasicMaterial({
      color: '#ff5226',
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });
    const shock = new THREE.Mesh(shockGeo, shockMat);
    shock.position.set(x, 4.2, z);

    grp.add(beam, shock);
    this.vfxGroup.add(grp);

    this.effects.push({
      group: grp,
      age: 0,
      duration: 2.5,
      update: (t) => {
        const s = 1 + t * 8.2;
        shock.scale.set(s, 1, s);
        shockMat.opacity = Math.max(0, 0.95 * (1 - t));
        beam.scale.set(Math.max(0.05, 1 - t * 0.9), 1, Math.max(0.05, 1 - t * 0.9));
        beamMat.opacity = Math.max(0, 0.92 * (1 - t * 1.1));
      },
    });
  }

  public triggerEmpireCollapseVFX(): void {
    this.shakeTime = 1.1;
    this.shakeIntensity = 0.65;
  }

  private updateProvinceLabels(snap: EraSnapshot): void {
    const hasInlandSea = snap.biomes.includes(BiomeId.InlandSea);
    const hasCrater = snap.biomes.includes(BiomeId.GlassedWasteland);

    this.provinceLabels = [
      { id: 'highreach', name: 'Highreach Peaks', worldPos: new THREE.Vector3(-22, 13, -21) },
      {
        id: 'oakhaven',
        name: hasInlandSea ? 'Sunken Mere (Flooded Basin)' : 'Oakhaven Basin',
        worldPos: new THREE.Vector3(-8, 4.5, 10),
      },
      {
        id: 'cindervale',
        name: hasCrater ? 'Cindervale Glassed Crater' : 'Cindervale',
        worldPos: new THREE.Vector3(21, 5.2, -3),
      },
      { id: 'ironsteppe', name: 'Ironsteppe', worldPos: new THREE.Vector3(20, 8.2, -23) },
      { id: 'ashen', name: 'Ashen Coast', worldPos: new THREE.Vector3(19, 5.5, 23) },
    ];

    for (const lbl of this.provinceLabels) {
      let el = this.labelElements.get(lbl.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'province-label';
        this.labelLayer.appendChild(el);
        this.labelElements.set(lbl.id, el);
      }
      el.textContent = lbl.name;
      el.classList.toggle('scarred', lbl.name.includes('Flooded') || lbl.name.includes('Crater'));
    }
  }

  private projectLabels(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const proj = new THREE.Vector3();

    for (const lbl of this.provinceLabels) {
      const el = this.labelElements.get(lbl.id);
      if (!el) continue;
      proj.copy(lbl.worldPos).project(this.camera);
      if (proj.z > 1) {
        el.style.display = 'none';
        continue;
      }
      const x = (proj.x * 0.5 + 0.5) * width;
      const y = (-proj.y * 0.5 + 0.5) * height;
      el.style.display = 'block';
      el.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.1, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    if (dt > 0) {
      this.fpsSamples.push(1 / dt);
      if (this.fpsSamples.length > 30) this.fpsSamples.shift();
      this.lastFps = Math.round(
        this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length
      );
    }

    // Subtle animations for crystals and pilgrimage auras
    for (const item of this.animatedMeshes) {
      if (item.kind === 'crystal') {
        item.mesh.rotation.z += dt * 1.1;
      } else if (item.kind === 'aura') {
        item.mesh.position.y += Math.sin(elapsed * 2.4) * dt * 0.12;
      }
    }

    // Update transient VFX
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.duration);
      fx.update(t, dt);
      if (fx.age >= fx.duration) {
        this.vfxGroup.remove(fx.group);
        this.effects.splice(i, 1);
      }
    }

    // Camera shake during cataclysm
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const mag = this.shakeIntensity * (this.shakeTime / 1.5);
      this.camera.position.x += (Math.random() - 0.5) * mag;
      this.camera.position.y += (Math.random() - 0.5) * mag * 0.6;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.projectLabels();
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.renderer.dispose();
  }
}
