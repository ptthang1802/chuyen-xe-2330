import * as THREE from 'three';
import {
  createAisleFloorPBR,
  createBlanketFabricPBR,
  createBrushedMetalPBR,
  createBusSignDecalTexture,
  createCabinWallGrimePBR,
  createCurtainFabricPBR,
  createDashboardTexture,
  createDigitalClockTexture,
  createFrostedDiffuserTexture,
  createMeshNetTexture,
  createMoldyTilePBR,
  createPlaqueTexture,
  createSleeperLeatherPBR,
  createTicketTexture,
  createWetConcretePBR
} from '../engine/ProceduralTextures';
import { createRainWindowMaterial } from '../engine/RainWindowShader';
import { createVolumetricCone } from '../engine/VolumetricLightShader';
import type { AssetManager } from '../engine/AssetManager';
import type { CollisionSystem } from '../systems/CollisionSystem';
import type { InteractionSystem } from '../systems/InteractionSystem';
import type { AudioManager } from '../audio/AudioManager';
import { SaveSystem } from '../systems/SaveSystem';
import type { SubtitlePayload } from '../types/game';

interface CurtainState {
  group: THREE.Group;
  mesh: THREE.Mesh;
  tieStrap: THREE.Mesh;
  isOpen: boolean;
  progress: number;
  closedZ: number;
  openZ: number;
  phase: number;
}

interface ReadingLampState {
  light: THREE.PointLight | null;
  bulbMat: THREE.MeshStandardMaterial;
  coneMesh: THREE.Mesh | null;
  coneMat: THREE.ShaderMaterial | null;
  on: boolean;
}

interface SwayItem {
  obj: THREE.Object3D;
  phase: number;
  ampX: number;
  ampZ: number;
  speed: number;
}

interface SharedBerthGeos {
  podShell: THREE.ExtrudeGeometry;
  mattressSeat: THREE.ExtrudeGeometry;
  mattressBack: THREE.ExtrudeGeometry;
  pillow: THREE.BufferGeometry;
  blanket: THREE.BufferGeometry;
  guardRail: THREE.TubeGeometry;
  ladderRail: THREE.TubeGeometry;
  bottle: THREE.LatheGeometry;
  bottleWater: THREE.LatheGeometry;
  nylonBag: THREE.LatheGeometry;
}

export interface SleeperBusCallbacks {
  onSubtitle: (payload: SubtitlePayload) => void;
  onItemCollected: (itemId: string) => void;
  onObjectiveChange: (text: string) => void;
  onCameraShake: (amount: number, tintAmount?: number) => void;
  onStoryInteract: (id: string) => void;
}

/**
 * Dark Photorealistic Horror Vietnamese 2-tier sleeper bus ("Chuyến Xe 23:30")
 * Outlast / RE7 / GTA V night visual standard with 45–60 FPS mobile optimization:
 * - Physical PBR (MeshPhysicalMaterial clearcoat/sheen) + tangent-space normal maps
 * - Auto-priority real photographed PBR texture loading from public/assets/textures/
 * - Curved ExtrudeGeometry roof vault, rounded window bays, beveled furniture, sine-pleated curtains
 * - Murky aged frosted ceiling diffusers, condensation rain glass, long sodium streetlight shadows
 */
export class SleeperBusScene {
  readonly root = new THREE.Group();

  private busMoving = true;
  private elapsed = 0;
  private shadowMapSize = 1024;

  private rainMaterials: THREE.ShaderMaterial[] = [];
  private frontRainMat: THREE.ShaderMaterial | null = null;
  private volumetricMaterials: THREE.ShaderMaterial[] = [];
  private streetlightsLeft: THREE.PointLight[] = [];
  private streetlightsRight: THREE.PointLight[] = [];
  private windowShaftLeft: THREE.Mesh | null = null;
  private windowShaftLeftMat: THREE.ShaderMaterial | null = null;
  private windowShaftRight: THREE.Mesh | null = null;
  private windowShaftRightMat: THREE.ShaderMaterial | null = null;
  private roadTexture: THREE.CanvasTexture | null = null;
  private guardrailPosts: THREE.Mesh[] = [];

  private wipers: THREE.Group[] = [];
  private steeringWheel: THREE.Group | null = null;
  private swayItems: SwayItem[] = [];
  private berth13PlaqueMat: THREE.MeshStandardMaterial | null = null;
  private ceilingFlickerMat: THREE.MeshBasicMaterial | null = null;
  private ceilingMainMat: THREE.MeshBasicMaterial | null = null;
  private clockFaceMat: THREE.MeshBasicMaterial | null = null;
  private frontRedLight: THREE.PointLight | null = null;
  private rearRedLight: THREE.PointLight | null = null;
  private entryDoorMesh: THREE.Mesh | null = null;
  private entryDoorOpenTarget = false;
  private entryDoorProgress = 0;

  private conductorGroup: THREE.Group | null = null;
  private conductorHead: THREE.Object3D | null = null;
  private playerBackpackGroup: THREE.Group | null = null;
  private b08BeaconActive = false;

  private suitcaseGroup: THREE.Group | null = null;
  private suitcaseLidPivot: THREE.Group | null = null;
  private suitcaseUnlocked = false;
  private suitcaseOpenProgress = 0;
  private suitcaseShake = 0;

  private curtain13Pivot: THREE.Group | null = null;
  private berth13EyesGroup: THREE.Group | null = null;
  private berth13ApparitionTimer = 0;

  private clueA04Mesh: THREE.Mesh | null = null;
  private clueB07Mesh: THREE.Mesh | null = null;
  private blackoutActive = false;
  private playerRefPos = new THREE.Vector3(0, 1.56, 3.6);

  private crtCanvas: HTMLCanvasElement;
  private crtCtx: CanvasRenderingContext2D;
  private crtTexture: THREE.CanvasTexture;
  private crtUpdateTimer = 0;

  private curtains = new Map<string, CurtainState>();
  private readingLamps = new Map<string, ReadingLampState>();
  private shadowLights: THREE.PointLight[] = [];
  private ambientFillLights: THREE.PointLight[] = [];

  private ticketMesh: THREE.Mesh | null = null;
  private leafletMesh: THREE.Mesh | null = null;
  private noteManifestMesh: THREE.Mesh | null = null;

  // Phase 5: Chapter 4, Chapter 5 & 3 Ending Cutscene elements
  private driverGroup: THREE.Group | null = null;
  private cockpitDoorMesh: THREE.Mesh | null = null;
  private cockpitDoorOpenTarget = false;
  private cockpitDoorProgress = 0;
  private emergencyHammerGroup: THREE.Object3D | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private frontBeamLight: THREE.PointLight | null = null;
  private staticCurtains: Array<{ group: THREE.Group; mesh: THREE.Mesh; closedZ: number; openZ: number }> = [];

  private climaxMode = false;
  private dawnProgress = 0;
  private dawnSunLight: THREE.DirectionalLight | null = null;
  private dawnMotesPoints: THREE.Points | null = null;
  private dawnMotesMat: THREE.PointsMaterial | null = null;
  private dawnStationGroup: THREE.Group | null = null;
  private hazardGroup: THREE.Group | null = null;
  private hazardArrowMats: THREE.MeshBasicMaterial[] = [];
  private ch4PassengersGroup: THREE.Group | null = null;
  private passengerMat: THREE.MeshStandardMaterial | null = null;

  private relicLetterMesh: THREE.Object3D | null = null;
  private relicWatchMesh: THREE.Object3D | null = null;
  private oldNewspaperMesh: THREE.Object3D | null = null;
  private keypadLedMat: THREE.MeshStandardMaterial | null = null;
  private cockpitKeypadGroup: THREE.Group | null = null;
  private dashboardWatchPreview: THREE.Object3D | null = null;
  private dashboardSlotRingMat: THREE.MeshBasicMaterial | null = null;
  private shatteredGlassMesh: THREE.Mesh | null = null;
  private exitWindowDecal: THREE.Mesh | null = null;

  private roadsideGroup: THREE.Group | null = null;
  private hiddenForRoadside = new Set<THREE.Object3D>();
  private newPassengerGroup: THREE.Group | null = null;
  private badEndingLoopActive = false;

  constructor(
    private assetManager: AssetManager,
    private collision: CollisionSystem,
    private interaction: InteractionSystem,
    private audio: AudioManager,
    private callbacks: SleeperBusCallbacks
  ) {
    this.root.name = 'SleeperBusScene';
    this.crtCanvas = document.createElement('canvas');
    this.crtCanvas.width = 256;
    this.crtCanvas.height = 160;
    this.crtCtx = this.crtCanvas.getContext('2d')!;
    this.crtTexture = new THREE.CanvasTexture(this.crtCanvas);
    this.crtTexture.colorSpace = THREE.SRGBColorSpace;
  }

  /** Ensures every custom/extruded/deformed geometry has valid bounds for WebGL & raycasting */
  private finalizeGeometry<T extends THREE.BufferGeometry>(geo: T): T {
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }

  /** Helper creating smooth beveled rounded boxes to eliminate raw sharp cube silhouettes */
  private createRoundedBoxGeometry(
    width: number,
    height: number,
    depth: number,
    radius = 0.04,
    bevelSegments = 2
  ): THREE.ExtrudeGeometry {
    const hw = width * 0.5 - radius;
    const hh = height * 0.5 - radius;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, -hh - radius);
    shape.lineTo(hw, -hh - radius);
    shape.quadraticCurveTo(hw + radius, -hh - radius, hw + radius, -hh);
    shape.lineTo(hw + radius, hh);
    shape.quadraticCurveTo(hw + radius, hh + radius, hw, hh + radius);
    shape.lineTo(-hw, hh + radius);
    shape.quadraticCurveTo(-hw - radius, hh + radius, -hw - radius, hh);
    shape.lineTo(-hw - radius, -hh);
    shape.quadraticCurveTo(-hw - radius, -hh - radius, -hw, -hh - radius);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.01, depth - radius * 2),
      bevelEnabled: true,
      bevelThickness: radius,
      bevelSize: radius,
      bevelSegments
    });
    geo.center();
    geo.computeVertexNormals();
    return this.finalizeGeometry(geo);
  }

  async build(shadowMapSize = 1024): Promise<void> {
    this.shadowMapSize = shadowMapSize;
    await this.assetManager.init();
    this.collision.clearColliders();
    this.interaction.clear();

    // Widened aisle bounds paired with playerRadius = 0.27m for >= 0.28m camera clearance
    this.collision.setWalkableBounds({
      minX: -0.48,
      maxX: 0.48,
      minZ: -4.06,
      maxZ: 4.06
    });

    const leatherPBR = createSleeperLeatherPBR(1, 1);
    const curtainPBR = createCurtainFabricPBR(1, 1);
    const blanketPBR = createBlanketFabricPBR();
    const aislePBR = createAisleFloorPBR(1, 7);
    const wallGrimePBR = createCabinWallGrimePBR(4, 1);
    const moldyTilePBR = createMoldyTilePBR(2, 2);
    const wetRoadPBR = createWetConcretePBR(1, 12);
    const metalPBR = createBrushedMetalPBR();
    const meshNetTex = createMeshNetTexture();

    this.roadTexture = wetRoadPBR.map;

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallGrimePBR.map,
      normalMap: wallGrimePBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: wallGrimePBR.roughnessMap,
      roughness: 0.78,
      metalness: 0.08,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide
    });
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x0d1017,
      roughness: 0.66,
      metalness: 0.24,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x161b25,
      roughness: 0.5,
      metalness: 0.34,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide
    });
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0x080a0e,
      roughness: 0.64,
      metalness: 0.05,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide
    });
    const ceilingMat = new THREE.MeshStandardMaterial({
      color: 0x121821,
      roughness: 0.78,
      metalness: 0.14,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide
    });
    // Satin brushed stainless steel ("thanh chắn inox bóng mờ")
    const metalMat = new THREE.MeshStandardMaterial({
      map: metalPBR.map,
      normalMap: metalPBR.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: metalPBR.roughnessMap,
      metalness: 0.92,
      roughness: 0.34,
      envMapIntensity: 1.15
    });
    // Physical worn leather with clearcoat oil-wear sheen
    const leatherMat = new THREE.MeshPhysicalMaterial({
      map: leatherPBR.map,
      normalMap: leatherPBR.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: leatherPBR.roughnessMap,
      roughness: 0.62,
      metalness: 0.05,
      clearcoat: 0.28,
      clearcoatRoughness: 0.48,
      envMapIntensity: 0.95
    });
    // Physical woven fabric curtain with micro-sheen
    const curtainMat = new THREE.MeshPhysicalMaterial({
      map: curtainPBR.map,
      normalMap: curtainPBR.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: curtainPBR.roughnessMap,
      roughness: 0.9,
      metalness: 0.0,
      sheen: 0.42,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color(0x4d2f36),
      side: THREE.DoubleSide
    });
    const blanketMatA = new THREE.MeshStandardMaterial({
      map: blanketPBR.map,
      normalMap: blanketPBR.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: blanketPBR.roughnessMap,
      color: 0x8090a8,
      roughness: 0.96
    });
    const blanketMatB = blanketMatA.clone();
    blanketMatB.color.setHex(0x7c5f6e);

    // Physical wet scuffed PVC aisle floor reflecting murky diffusers & amber streetlights
    const aisleMat = new THREE.MeshPhysicalMaterial({
      map: aislePBR.map,
      normalMap: aislePBR.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: aislePBR.roughnessMap,
      roughness: 0.48,
      metalness: 0.14,
      clearcoat: 0.62,
      clearcoatRoughnessMap: aislePBR.roughnessMap,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.15
    });
    const moldyTileMat = new THREE.MeshStandardMaterial({
      map: moldyTilePBR.map,
      normalMap: moldyTilePBR.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: moldyTilePBR.roughnessMap,
      roughness: 0.42,
      metalness: 0.08
    });
    const meshNetMat = new THREE.MeshStandardMaterial({
      map: meshNetTex,
      alphaTest: 0.25,
      transparent: true,
      side: THREE.DoubleSide,
      roughness: 0.9
    });

    // Non-blocking auto-priority upgrade if real photographed PBR files exist in public/assets/textures/
    void this.assetManager.applyRealPBRIfAvailable('leather', leatherMat, 1, 1);
    void this.assetManager.applyRealPBRIfAvailable('curtain', curtainMat, 1, 1);
    void this.assetManager.applyRealPBRIfAvailable('floor', aisleMat, 1, 7);
    void this.assetManager.applyRealPBRIfAvailable('wall', wallMat, 4, 1);

    const sharedGeos = this.createSharedBerthGeometries();

    this.buildCabinHull(wallMat, hullMat, trimMat, rubberMat, ceilingMat, aisleMat, moldyTileMat, metalMat);
    this.buildRainWindows(rubberMat, trimMat, curtainMat);
    this.buildExteriorHighway(wetRoadPBR);
    this.buildSleeperBerths(sharedGeos, leatherMat, curtainMat, blanketMatA, blanketMatB, metalMat, trimMat, rubberMat, meshNetMat);
    this.buildRearBerths(leatherMat, curtainMat, metalMat, wallMat);
    this.buildCockpitAndFront(wallMat, hullMat, trimMat, rubberMat, metalMat, leatherMat);
    this.buildCoachClutter(sharedGeos, metalMat, rubberMat);
    this.buildInteriorLighting();
    this.buildPassingStreetlights();
    this.buildInteractiveProps(leatherMat, metalMat);
    this.buildPhase5Assets(metalMat);
    this.drawCrtFrame(0);

    // Guarantee valid bounding volumes & zero frustum-culling dropouts during 360° camera rotation
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.frustumCulled = false;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      }
    });
  }

  private createSharedBerthGeometries(): SharedBerthGeos {
    const podShape = new THREE.Shape();
    podShape.moveTo(-0.39, -0.05);
    podShape.quadraticCurveTo(-0.41, 0.04, -0.34, 0.08);
    podShape.lineTo(0.34, 0.08);
    podShape.quadraticCurveTo(0.41, 0.04, 0.39, -0.05);
    podShape.lineTo(-0.39, -0.05);
    const podShell = new THREE.ExtrudeGeometry(podShape, {
      depth: 1.56,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.015,
      bevelSegments: 2
    });
    podShell.translate(0, 0, -0.78);

    // Rounded leather mattress seat cushion with subtle 3D organic sag/wrinkles
    const seatShape = new THREE.Shape();
    const sw = 0.34;
    const sh = 0.06;
    const r = 0.045;
    seatShape.moveTo(-sw + r, -sh);
    seatShape.lineTo(sw - r, -sh);
    seatShape.quadraticCurveTo(sw, -sh, sw, -sh + r);
    seatShape.lineTo(sw, sh - r);
    seatShape.quadraticCurveTo(sw, sh, sw - r, sh);
    seatShape.lineTo(-sw + r, sh);
    seatShape.quadraticCurveTo(-sw, sh, -sw, sh - r);
    seatShape.lineTo(-sw, -sh + r);
    seatShape.quadraticCurveTo(-sw, -sh, -sw + r, -sh);
    const mattressSeat = new THREE.ExtrudeGeometry(seatShape, {
      depth: 1.18,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.024,
      bevelSegments: 3,
      steps: 4
    });
    mattressSeat.translate(0, 0, -0.45);
    const sPos = mattressSeat.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sPos.count; i++) {
      const x = sPos.getX(i);
      const y = sPos.getY(i);
      const z = sPos.getZ(i);
      if (y > 0.015) {
        const sag = Math.exp(-(x * x * 10.0 + z * z * 2.8)) * 0.014;
        const wrinkle = Math.sin(z * 16.0 + x * 7.0) * 0.004;
        sPos.setY(i, y - sag + wrinkle);
      }
    }
    mattressSeat.computeVertexNormals();

    // Reclined rounded backrest cushion
    const backShape = new THREE.Shape();
    backShape.moveTo(-0.33, -0.045);
    backShape.lineTo(0.33, -0.045);
    backShape.quadraticCurveTo(0.36, -0.045, 0.36, 0.0);
    backShape.quadraticCurveTo(0.36, 0.045, 0.33, 0.045);
    backShape.lineTo(-0.33, 0.045);
    backShape.quadraticCurveTo(-0.36, 0.045, -0.36, 0.0);
    backShape.quadraticCurveTo(-0.36, -0.045, -0.33, -0.045);
    const mattressBack = new THREE.ExtrudeGeometry(backShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.022,
      bevelSegments: 3
    });
    mattressBack.translate(0, 0, -0.21);

    // Concave indented pillow (gối lõm ở giữa)
    const pillow = new THREE.BoxGeometry(0.46, 0.1, 0.28, 12, 4, 8);
    const pPos = pillow.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pPos.count; i++) {
      let px = pPos.getX(i);
      let py = pPos.getY(i);
      const pz = pPos.getZ(i);
      const nx = px / 0.23;
      const nz = pz / 0.14;
      const dist2 = nx * nx + nz * nz;
      const edgeTaper = Math.max(0.28, 1.0 - Math.pow(dist2, 1.5) * 0.24);
      const headDip = py > 0 ? Math.exp(-dist2 * 3.0) * 0.046 : 0;
      py = py * edgeTaper - headDip;
      px *= 0.94 + (1.0 - Math.abs(nz) * 0.1) * 0.06;
      pPos.setXYZ(i, px, py, pz);
    }
    pillow.computeVertexNormals();

    // Multi-fold draped wrinkled blanket (chăn gấp nếp)
    const blanket = new THREE.BoxGeometry(0.66, 0.06, 0.62, 16, 2, 14);
    const bPos = blanket.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const bx = bPos.getX(i);
      let by = bPos.getY(i);
      const bz = bPos.getZ(i);
      const nx = bx / 0.33;
      const nz = bz / 0.31;
      const drape = Math.pow(Math.max(0, Math.abs(nx) - 0.68) / 0.32, 2.0) * 0.075;
      const fold = Math.sin(bx * 18.0 + bz * 8.0) * 0.013 + Math.cos(bz * 21.0 - bx * 6.0) * 0.01;
      const foldFront = Math.exp(-Math.pow((nz + 0.72) * 3.5, 2.0)) * 0.028;
      by = by * (1.0 - Math.max(0, Math.abs(nz) - 0.75) * 0.55) + fold + foldFront - drape;
      bPos.setXYZ(i, bx, by, bz);
    }
    blanket.computeVertexNormals();

    // Tubular satin inox U-shaped guardrail
    const railCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.0, -0.56),
      new THREE.Vector3(0, 0.14, -0.52),
      new THREE.Vector3(0, 0.18, -0.4),
      new THREE.Vector3(0, 0.18, 0.38),
      new THREE.Vector3(0, 0.14, 0.5),
      new THREE.Vector3(0, 0.0, 0.54)
    ]);
    const guardRail = new THREE.TubeGeometry(railCurve, 22, 0.013, 8, false);

    const ladderCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.0, 0),
      new THREE.Vector3(0.02, -0.35, 0.0),
      new THREE.Vector3(0.04, -0.95, 0.0)
    ]);
    const ladderRail = new THREE.TubeGeometry(ladderCurve, 10, 0.012, 8, false);

    const bottlePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.032, 0.0),
      new THREE.Vector2(0.034, 0.015),
      new THREE.Vector2(0.032, 0.075),
      new THREE.Vector2(0.028, 0.105),
      new THREE.Vector2(0.032, 0.135),
      new THREE.Vector2(0.029, 0.165),
      new THREE.Vector2(0.012, 0.195),
      new THREE.Vector2(0.012, 0.215),
      new THREE.Vector2(0.0, 0.215)
    ];
    const bottle = new THREE.LatheGeometry(bottlePts, 14);

    const waterPts = [
      new THREE.Vector2(0.0, 0.008),
      new THREE.Vector2(0.029, 0.008),
      new THREE.Vector2(0.03, 0.095),
      new THREE.Vector2(0.0, 0.095)
    ];
    const bottleWater = new THREE.LatheGeometry(waterPts, 12);

    const bagPts = [
      new THREE.Vector2(0.0, -0.24),
      new THREE.Vector2(0.055, -0.235),
      new THREE.Vector2(0.095, -0.175),
      new THREE.Vector2(0.088, -0.105),
      new THREE.Vector2(0.058, -0.055),
      new THREE.Vector2(0.022, -0.02)
    ];
    const nylonBag = new THREE.LatheGeometry(bagPts, 10);
    const bagPos = nylonBag.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bagPos.count; i++) {
      const bx = bagPos.getX(i);
      const by = bagPos.getY(i);
      const bz = bagPos.getZ(i);
      const crinkle = 1.0 + Math.sin(bx * 45.0 + by * 35.0) * 0.12 + Math.cos(bz * 50.0) * 0.08;
      bagPos.setXYZ(i, bx * crinkle, by, bz * crinkle * 0.62);
    }
    nylonBag.computeVertexNormals();

    return {
      podShell: this.finalizeGeometry(podShell),
      mattressSeat: this.finalizeGeometry(mattressSeat),
      mattressBack: this.finalizeGeometry(mattressBack),
      pillow: this.finalizeGeometry(pillow),
      blanket: this.finalizeGeometry(blanket),
      guardRail: this.finalizeGeometry(guardRail),
      ladderRail: this.finalizeGeometry(ladderRail),
      bottle: this.finalizeGeometry(bottle),
      bottleWater: this.finalizeGeometry(bottleWater),
      nylonBag: this.finalizeGeometry(nylonBag)
    };
  }

  private createPleatedCurtainGeometry(
    width: number,
    height: number,
    pleatCount = 11,
    gatherWaist = false
  ): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(width, height, 34, 10);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      const y = pos.getY(i);
      const u = x / width + 0.5;
      const v = 0.5 - y / height;

      const amp = 0.019 + Math.pow(v, 0.85) * 0.028;
      const wave =
        Math.sin(u * Math.PI * pleatCount) * amp +
        Math.sin(u * Math.PI * (pleatCount * 2.1) + 1.2) * (amp * 0.22);

      if (gatherWaist) {
        const waist = Math.exp(-Math.pow((v - 0.6) * 4.2, 2.0));
        x *= 1.0 - waist * 0.42;
      }

      pos.setXYZ(i, x, y, wave);
    }
    geo.computeVertexNormals();
    return this.finalizeGeometry(geo);
  }

  private buildCabinHull(
    wallMat: THREE.MeshStandardMaterial,
    hullMat: THREE.MeshStandardMaterial,
    trimMat: THREE.MeshStandardMaterial,
    rubberMat: THREE.MeshStandardMaterial,
    ceilingMat: THREE.MeshStandardMaterial,
    aisleMat: THREE.MeshPhysicalMaterial,
    moldyTileMat: THREE.MeshStandardMaterial,
    metalMat: THREE.MeshStandardMaterial
  ): void {
    // Wet scuffed PVC aisle floor reflecting murky diffusers & amber streetlights
    const floor = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 10.6), aisleMat);
    floor.position.set(0, -0.04, -0.5);
    floor.receiveShadow = true;
    this.root.add(floor);

    for (const side of [-1, 1]) {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.14, 9.6), hullMat);
      deck.position.set(side * 0.9, 0.07, -0.6);
      deck.receiveShadow = true;
      this.root.add(deck);

      const nosing = new THREE.Mesh(this.createRoundedBoxGeometry(0.036, 0.036, 9.6, 0.008, 1), rubberMat);
      nosing.position.set(side * 0.47, 0.136, -0.6);
      this.root.add(nosing);
    }

    const foyer = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.08, 1.9), moldyTileMat);
    foyer.position.set(0, -0.04, 5.16);
    foyer.receiveShadow = true;
    this.root.add(foyer);

    const step1 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.18, 0.9), moldyTileMat);
    step1.position.set(0.94, -0.18, 4.78);
    this.root.add(step1);

    const entryGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x091322,
      roughness: 0.16,
      metalness: 0.2,
      transparent: true,
      opacity: 0.66,
      side: THREE.DoubleSide
    });
    const entryDoor = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.04, 0.92), entryGlassMat);
    entryDoor.position.set(1.27, 1.01, 4.8);
    this.root.add(entryDoor);
    this.entryDoorMesh = entryDoor;

    this.interaction.register({
      id: 'bus_exit_to_reststop',
      scene: 'bus',
      mesh: entryDoor,
      label: 'Cửa trước xe khách (Đang mở)',
      actionHint: 'Bước xuống Trạm Dừng Chân',
      maxDistance: 3.6,
      enabled: false,
      onInteract: () => this.callbacks.onStoryInteract('bus_exit_to_reststop')
    });

    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.06, 0.08), metalMat);
    doorFrame.position.set(1.25, 1.02, 4.8);
    this.root.add(doorFrame);

    for (const side of [-1, 1]) {
      const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.94, 11.8), wallMat);
      lowerWall.position.set(side * 1.31, 0.47, 0.35);
      lowerWall.receiveShadow = true;
      this.root.add(lowerWall);

      const sill = new THREE.Mesh(this.createRoundedBoxGeometry(0.14, 0.055, 11.6, 0.015, 2), rubberMat);
      sill.position.set(side * 1.24, 0.92, 0.35);
      this.root.add(sill);

      const upperHeader = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 11.8), trimMat);
      upperHeader.position.set(side * 1.27, 2.08, 0.35);
      this.root.add(upperHeader);
    }

    // Curved arched coach ceiling vault
    const archOuter = new THREE.Shape();
    archOuter.moveTo(-1.34, 2.02);
    archOuter.bezierCurveTo(-1.34, 2.28, -0.82, 2.46, 0.0, 2.48);
    archOuter.bezierCurveTo(0.82, 2.46, 1.34, 2.28, 1.34, 2.02);
    archOuter.lineTo(1.22, 2.0);
    archOuter.quadraticCurveTo(0.95, 2.18, 0.56, 2.21);
    archOuter.lineTo(0.46, 2.33);
    archOuter.quadraticCurveTo(0.0, 2.39, -0.46, 2.33);
    archOuter.lineTo(-0.56, 2.21);
    archOuter.quadraticCurveTo(-0.95, 2.18, -1.22, 2.0);
    archOuter.closePath();

    const ceilingGeo = new THREE.ExtrudeGeometry(archOuter, {
      depth: 12.15,
      bevelEnabled: false,
      curveSegments: 16
    });
    ceilingGeo.translate(0, 0, -5.65);
    ceilingGeo.computeVertexNormals();
    this.finalizeGeometry(ceilingGeo);
    const ceilingVault = new THREE.Mesh(ceilingGeo, ceilingMat);
    ceilingVault.receiveShadow = true;
    ceilingVault.frustumCulled = false;
    this.root.add(ceilingVault);

    // 7 curved structural arch ribs aligning with window pillars
    const ribShape = new THREE.Shape();
    ribShape.moveTo(-1.29, 0.92);
    ribShape.lineTo(-1.29, 2.04);
    ribShape.bezierCurveTo(-1.26, 2.26, -0.78, 2.39, 0.0, 2.41);
    ribShape.bezierCurveTo(0.78, 2.39, 1.26, 2.26, 1.29, 2.04);
    ribShape.lineTo(1.29, 0.92);
    ribShape.lineTo(1.19, 0.92);
    ribShape.lineTo(1.19, 2.0);
    ribShape.bezierCurveTo(1.16, 2.18, 0.72, 2.3, 0.0, 2.315);
    ribShape.bezierCurveTo(-0.72, 2.3, -1.16, 2.18, -1.19, 2.0);
    ribShape.lineTo(-1.19, 0.92);
    ribShape.closePath();

    const ribGeo = new THREE.ExtrudeGeometry(ribShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 2,
      curveSegments: 14
    });
    ribGeo.translate(0, 0, -0.07);
    ribGeo.computeVertexNormals();
    this.finalizeGeometry(ribGeo);

    const pillarZ = [-5.4, -3.55, -1.65, 0.25, 2.15, 4.05, 5.85];
    for (const z of pillarZ) {
      const archRib = new THREE.Mesh(ribGeo, trimMat);
      archRib.position.set(0, 0, z);
      archRib.castShadow = true;
      archRib.receiveShadow = true;
      this.root.add(archRib);
    }

    const rearWall = new THREE.Mesh(new THREE.BoxGeometry(2.68, 2.52, 0.14), wallMat);
    rearWall.position.set(0, 1.26, -5.54);
    this.root.add(rearWall);

    const hatchFrame = new THREE.Mesh(this.createRoundedBoxGeometry(0.68, 0.07, 0.68, 0.02, 2), trimMat);
    hatchFrame.position.set(0, 2.36, -0.4);
    const hatchGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.03, 0.54),
      new THREE.MeshStandardMaterial({ color: 0x09101a, roughness: 0.2, metalness: 0.3 })
    );
    hatchGlass.position.set(0, -0.012, 0);
    hatchFrame.add(hatchGlass);
    this.root.add(hatchFrame);

    // Murky frosted aged cold ceiling light diffusers (replaces flashy neon strips!)
    const diffuserTex = createFrostedDiffuserTexture();
    const diffuserMat = new THREE.MeshBasicMaterial({
      map: diffuserTex,
      color: new THREE.Color(0.84, 0.96, 1.06)
    });
    this.ceilingMainMat = diffuserMat;
    const diffuserRearMat = diffuserMat.clone();
    this.ceilingFlickerMat = diffuserRearMat;

    for (const side of [-1, 1]) {
      // Front-mid diffuser section
      const stripFront = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.022, 5.8), diffuserMat);
      stripFront.position.set(side * 0.45, 2.308, 1.35);
      this.root.add(stripFront);

      // Rear diffuser section (aged subtle flicker)
      const stripRear = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.022, 3.6), diffuserRearMat);
      stripRear.position.set(side * 0.45, 2.308, -3.5);
      this.root.add(stripRear);

      // Subtle dim floor safety strip
      const floorStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.014, 0.01, 8.6),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 0.42, 0.52) })
      );
      floorStrip.position.set(side * 0.48, 0.012, -0.35);
      this.root.add(floorStrip);
    }
  }

  /** Build curved rounded-corner bus window frames (ExtrudeGeometry with rounded-rect hole) */
  private createRoundedWindowFrameGeometry(bayWidth: number, bayHeight: number, cornerRadius = 0.095): THREE.ExtrudeGeometry {
    const hw = bayWidth * 0.5;
    const hh = bayHeight * 0.5;
    const outer = new THREE.Shape();
    outer.moveTo(-hw, -hh);
    outer.lineTo(hw, -hh);
    outer.lineTo(hw, hh);
    outer.lineTo(-hw, hh);
    outer.closePath();

    const iw = hw - 0.065;
    const ih = hh - 0.065;
    const r = Math.min(cornerRadius, iw * 0.45, ih * 0.45);
    const hole = new THREE.Path();
    hole.moveTo(-iw + r, -ih);
    hole.lineTo(iw - r, -ih);
    hole.quadraticCurveTo(iw, -ih, iw, -ih + r);
    hole.lineTo(iw, ih - r);
    hole.quadraticCurveTo(iw, ih, iw - r, ih);
    hole.lineTo(-iw + r, ih);
    hole.quadraticCurveTo(-iw, ih, -iw, ih - r);
    hole.lineTo(-iw, -ih + r);
    hole.quadraticCurveTo(-iw, -ih, -iw + r, -ih);
    outer.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(outer, {
      depth: 0.065,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
      curveSegments: 10
    });
    geo.translate(0, 0, -0.0325);
    geo.computeVertexNormals();
    return this.finalizeGeometry(geo);
  }

  private buildRainWindows(
    rubberMat: THREE.MeshStandardMaterial,
    trimMat: THREE.MeshStandardMaterial,
    curtainMat: THREE.MeshPhysicalMaterial
  ): void {
    const leftWinMat = createRainWindowMaterial(-1);
    const rightWinMat = createRainWindowMaterial(1);
    const frontWinMat = createRainWindowMaterial(0);
    this.frontRainMat = frontWinMat;
    this.rainMaterials.push(leftWinMat, rightWinMat, frontWinMat);

    const leftGlass = new THREE.Mesh(new THREE.PlaneGeometry(11.1, 1.16), leftWinMat);
    leftGlass.rotation.y = Math.PI / 2;
    leftGlass.position.set(-1.26, 1.5, 0.25);
    this.root.add(leftGlass);

    const rightGlass = new THREE.Mesh(new THREE.PlaneGeometry(11.1, 1.16), rightWinMat);
    rightGlass.rotation.y = -Math.PI / 2;
    rightGlass.position.set(1.26, 1.5, 0.25);
    this.root.add(rightGlass);

    // Molded rounded-corner rubber window frames across all 6 bays on both flanks!
    const pillarZ = [-5.4, -3.55, -1.65, 0.25, 2.15, 4.05, 5.85];
    for (let i = 0; i < pillarZ.length - 1; i++) {
      const z0 = pillarZ[i];
      const z1 = pillarZ[i + 1];
      const bayW = z1 - z0 - 0.14;
      const midZ = (z0 + z1) * 0.5;
      const frameGeo = this.createRoundedWindowFrameGeometry(bayW, 1.12, 0.11);
      for (const side of [-1, 1]) {
        const frame = new THREE.Mesh(frameGeo, i === 5 ? trimMat : rubberMat);
        frame.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
        frame.position.set(side * 1.24, 1.5, midZ);
        this.root.add(frame);
      }
    }

    // Tied-back pleated window pillar curtains
    const winCurtainGeo = this.createPleatedCurtainGeometry(0.32, 1.12, 7, true);
    const tieGeo = new THREE.TorusGeometry(0.075, 0.013, 6, 14);
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x3b1c24, roughness: 0.92 });

    [-3.55, -1.65, 0.25, 2.15].forEach((pz, i) => {
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 1.18, 2.04, pz + 0.16);
        const drape = new THREE.Mesh(winCurtainGeo, curtainMat);
        drape.position.y = -0.56;
        drape.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
        const tie = new THREE.Mesh(tieGeo, tieMat);
        tie.position.set(0, -0.68, 0);
        tie.rotation.x = Math.PI / 2;
        pivot.add(drape, tie);
        this.root.add(pivot);
        this.swayItems.push({ obj: pivot, phase: i * 1.1 + side, ampX: 0.012, ampZ: 0.02, speed: 2.2 });
      }
    });

    // Large sloped front panoramic windshield
    const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.44, 1.38), frontWinMat);
    frontGlass.position.set(0, 1.54, 6.08);
    frontGlass.rotation.y = Math.PI;
    frontGlass.rotation.x = -0.16;
    this.root.add(frontGlass);
  }

  private buildExteriorHighway(wetRoadPBR: ReturnType<typeof createWetConcretePBR>): void {
    const roadMat = new THREE.MeshStandardMaterial({
      map: wetRoadPBR.map,
      normalMap: wetRoadPBR.normalMap,
      roughnessMap: wetRoadPBR.roughnessMap,
      roughness: 0.3,
      metalness: 0.18
    });

    const road = new THREE.Mesh(new THREE.PlaneGeometry(24, 64), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, -0.58, 12);
    this.root.add(road);

    const postGeo = new THREE.BoxGeometry(0.11, 0.78, 0.11);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.58 });
    const reflectorMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.75, 0.82, 0.2) });

    for (let i = 0; i < 8; i++) {
      const z = -10 + i * 3.8;
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(side * 2.85, 0.28, z);
        const ref = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.08), reflectorMat);
        ref.position.set(-side * 0.05, 0.26, 0);
        post.add(ref);
        this.root.add(post);
        this.guardrailPosts.push(post);
      }
    }
  }

  private createBerthMesh(
    code: string,
    side: -1 | 1,
    isUpper: boolean,
    geos: SharedBerthGeos,
    leatherMat: THREE.Material,
    blanketMat: THREE.Material,
    metalMat: THREE.Material,
    trimMat: THREE.Material,
    rubberMat: THREE.Material,
    meshNetMat: THREE.Material,
    highlightRed = false
  ): THREE.Group {
    const g = new THREE.Group();
    g.name = `berth_${code}`;

    const pod = new THREE.Mesh(geos.podShell, trimMat);
    pod.castShadow = true;
    pod.receiveShadow = true;
    g.add(pod);

    const seat = new THREE.Mesh(geos.mattressSeat, leatherMat);
    seat.position.set(0, 0.11, 0.02);
    seat.receiveShadow = true;
    g.add(seat);

    const backrest = new THREE.Mesh(geos.mattressBack, leatherMat);
    backrest.position.set(0, 0.29, -0.56);
    backrest.rotation.x = 0.56;
    backrest.receiveShadow = true;
    g.add(backrest);

    const pillowMat = new THREE.MeshStandardMaterial({ color: 0x2f3542, roughness: 0.94 });
    const pillow = new THREE.Mesh(geos.pillow, pillowMat);
    pillow.position.set(0, 0.205, -0.42);
    pillow.rotation.x = 0.18;
    g.add(pillow);

    const blanket = new THREE.Mesh(geos.blanket, blanketMat);
    blanket.position.set(0, 0.19, 0.34);
    blanket.receiveShadow = true;
    g.add(blanket);

    const rail = new THREE.Mesh(geos.guardRail, metalMat);
    rail.position.set(-side * 0.36, 0.09, -0.02);
    rail.castShadow = true;
    g.add(rail);

    for (const cz of [-0.56, 0.52]) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.032, 10), rubberMat);
      collar.position.set(-side * 0.36, 0.095, cz);
      g.add(collar);
    }

    if (isUpper) {
      const ladPost1 = new THREE.Mesh(geos.ladderRail, metalMat);
      ladPost1.position.set(-side * 0.385, 0.0, 0.54);
      const ladPost2 = ladPost1.clone();
      ladPost2.position.set(-side * 0.385, 0.0, 0.78);
      if (side === 1) {
        ladPost1.rotation.y = Math.PI;
        ladPost2.rotation.y = Math.PI;
      }
      g.add(ladPost1, ladPost2);

      for (let r = 0; r < 3; r++) {
        const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.24, 8), metalMat);
        rung.rotation.x = Math.PI / 2;
        rung.position.set(-side * 0.405 - side * r * 0.008, -0.22 - r * 0.27, 0.66);
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 8), rubberMat);
        grip.rotation.x = Math.PI / 2;
        rung.add(grip);
        g.add(rung);
      }
    }

    const pocket = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.18), meshNetMat);
    pocket.position.set(side * 0.33, 0.24, 0.26);
    pocket.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
    g.add(pocket);

    const elasticTop = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.42, 6), rubberMat);
    elasticTop.rotation.x = Math.PI / 2;
    elasticTop.position.set(side * 0.325, 0.33, 0.26);
    g.add(elasticTop);

    const cupHolder = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 6, 14), rubberMat);
    cupHolder.rotation.x = Math.PI / 2;
    cupHolder.position.set(side * 0.28, 0.16, 0.56);
    g.add(cupHolder);

    if (code === 'B08' || code === 'A03' || code === 'B09' || code === 'A06') {
      const bottleMat = new THREE.MeshPhysicalMaterial({
        color: 0xd0e8ff,
        roughness: 0.14,
        metalness: 0.04,
        transparent: true,
        opacity: 0.45
      });
      const bottle = new THREE.Mesh(geos.bottle, bottleMat);
      bottle.position.set(side * 0.28, 0.105, 0.56);
      const water = new THREE.Mesh(
        geos.bottleWater,
        new THREE.MeshStandardMaterial({ color: 0x5696c4, transparent: true, opacity: 0.5, roughness: 0.12 })
      );
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.014, 0.016, 10),
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.42 })
      );
      cap.position.y = 0.218;
      bottle.add(water, cap);
      g.add(bottle);
    }

    const ventBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.035, 14), rubberMat);
    ventBezel.position.set(side * 0.22, isUpper ? 0.72 : 0.74, -0.35);
    const ventRing = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.005, 6, 12), trimMat);
    ventRing.rotation.x = Math.PI / 2;
    ventRing.position.y = -0.017;
    ventBezel.add(ventRing);
    g.add(ventBezel);

    // Faint realistic glowing berth plaque ("bảng số giường phát sáng yếu")
    const plaqueTex = createPlaqueTexture(code, highlightRed);
    const bezel = new THREE.Mesh(this.createRoundedBoxGeometry(0.028, 0.108, 0.205, 0.006, 1), rubberMat);
    bezel.position.set(-side * 0.388, 0.02, 0.62);
    const plaqueMat = new THREE.MeshStandardMaterial({
      map: plaqueTex,
      emissive: highlightRed ? 0xe01b32 : 0x456885,
      emissiveMap: plaqueTex,
      emissiveIntensity: highlightRed ? 1.25 : 0.38,
      roughness: 0.25
    });
    const plaqueFace = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.088), plaqueMat);
    plaqueFace.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
    plaqueFace.position.set(-side * 0.015, 0, 0);
    bezel.add(plaqueFace);
    g.add(bezel);

    return g;
  }

  private buildSleeperBerths(
    geos: SharedBerthGeos,
    leatherMat: THREE.Material,
    curtainMat: THREE.Material,
    blanketMatA: THREE.Material,
    blanketMatB: THREE.Material,
    metalMat: THREE.Material,
    trimMat: THREE.Material,
    rubberMat: THREE.Material,
    meshNetMat: THREE.Material
  ): void {
    const bayCentersZ = [-2.55, -0.35, 1.85];
    const codesLeft: [string, string][] = [
      ['A05', 'A06'],
      ['A03', 'A04'],
      ['A01', 'A02']
    ];
    const codesRight: [string, string][] = [
      ['B11', 'B12'],
      ['B09', 'B10'],
      ['B07', 'B08']
    ];

    const ringGeo = new THREE.TorusGeometry(0.016, 0.004, 6, 10);
    const tieGeo = new THREE.BoxGeometry(0.055, 0.036, 0.16);
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x3f1d24, roughness: 0.92 });

    const addSide = (side: -1 | 1, codesList: [string, string][]) => {
      bayCentersZ.forEach((bz, bayIdx) => {
        const [lowerCode, upperCode] = codesList[bayIdx];
        const lowerY = 0.24;
        const upperY = 1.24;
        const x = side * 0.86;
        const bmA = bayIdx % 2 === 0 ? blanketMatA : blanketMatB;
        const bmB = bayIdx % 2 === 0 ? blanketMatB : blanketMatA;

        const lowerAsset = this.assetManager.loadOrFallback(
          `berth_${lowerCode}`,
          'sleeper_berth.glb',
          () => this.createBerthMesh(lowerCode, side, false, geos, leatherMat, bmA, metalMat, trimMat, rubberMat, meshNetMat),
          { targetSize: new THREE.Vector3(0.84, 0.72, 1.68), receiveShadow: true }
        );
        lowerAsset.object.position.set(x, lowerY, bz);
        this.root.add(lowerAsset.object);

        const upperAsset = this.assetManager.loadOrFallback(
          `berth_${upperCode}`,
          'sleeper_berth.glb',
          () => this.createBerthMesh(upperCode, side, true, geos, leatherMat, bmB, metalMat, trimMat, rubberMat, meshNetMat),
          { targetSize: new THREE.Vector3(0.84, 0.95, 1.68), receiveShadow: true }
        );
        upperAsset.object.position.set(x, upperY, bz);
        this.root.add(upperAsset.object);

        this.collision.addBox(
          new THREE.Box3(
            new THREE.Vector3(side === -1 ? -1.32 : 0.49, 0, bz - 0.84),
            new THREE.Vector3(side === -1 ? -0.49 : 1.32, 2.2, bz + 0.84)
          )
        );

        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.64, 8), metalMat);
        rod.rotation.x = Math.PI / 2;
        rod.position.set(side * 0.49, 2.08, bz);
        this.root.add(rod);

        for (const rOff of [-0.79, 0.79]) {
          const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.03), rubberMat);
          bracket.position.set(side * 0.51, 2.08, bz + rOff);
          this.root.add(bracket);
        }

        const isInteractive = upperCode === 'B08' || lowerCode === 'A03' || upperCode === 'B10';
        const curtainId =
          upperCode === 'B08'
            ? 'curtain_b08'
            : lowerCode === 'A03'
              ? 'curtain_a03'
              : upperCode === 'B10'
                ? 'curtain_b10'
                : `curtain_static_${lowerCode}`;

        const height = upperCode === 'B08' || upperCode === 'B10' ? 0.96 : 1.88;
        const startOpen = curtainId === 'curtain_b08' ? false : curtainId !== 'curtain_a03';

        const curtainGroup = new THREE.Group();
        curtainGroup.position.set(side * 0.49, 2.08, bz);

        const pleatedGeo = this.createPleatedCurtainGeometry(1.52, height, 13, false);
        const curtainMesh = new THREE.Mesh(pleatedGeo, curtainMat);
        curtainMesh.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
        curtainMesh.position.set(0, -height * 0.5, 0);
        curtainMesh.castShadow = true;
        curtainMesh.receiveShadow = true;
        curtainGroup.add(curtainMesh);

        for (let r = 0; r < 6; r++) {
          const ring = new THREE.Mesh(ringGeo, metalMat);
          ring.position.set(0, 0, -0.62 + r * 0.25);
          ring.rotation.y = Math.PI / 2;
          curtainGroup.add(ring);
        }

        const tieStrap = new THREE.Mesh(tieGeo, tieMat);
        tieStrap.position.set(0, -height * 0.62, 0);
        tieStrap.visible = startOpen;
        curtainGroup.add(tieStrap);

        const closedZ = bz;
        const openZ = bz + 0.58;
        curtainGroup.position.z = startOpen ? openZ : closedZ;
        curtainMesh.scale.x = startOpen ? 0.26 : 1.0;
        this.root.add(curtainGroup);

        if (isInteractive) {
          this.curtains.set(curtainId, {
            group: curtainGroup,
            mesh: curtainMesh,
            tieStrap,
            isOpen: startOpen,
            progress: startOpen ? 1 : 0,
            closedZ,
            openZ,
            phase: bayIdx * 1.6 + (side === 1 ? 0.7 : 0)
          });

          const labelCode = upperCode === 'B08' ? 'B08' : lowerCode === 'A03' ? 'A03' : 'B10';
          this.interaction.register({
            id: curtainId,
            mesh: curtainMesh,
            label: startOpen ? `Kéo đóng rèm ${labelCode}` : `Vén rèm giường ${labelCode}`,
            actionHint: 'Nhấn để kéo rèm',
            maxDistance: 2.25,
            onInteract: () => {
              this.toggleCurtain(curtainId, labelCode);
              if (curtainId === 'curtain_b08') {
                this.callbacks.onStoryInteract('curtain_b08');
              }
            }
          });
        } else {
          this.staticCurtains.push({ group: curtainGroup, mesh: curtainMesh, closedZ, openZ });
          this.swayItems.push({
            obj: curtainGroup,
            phase: bayIdx * 2.1 + side * 0.9,
            ampX: 0.008,
            ampZ: 0.018,
            speed: 1.95
          });
        }

        if (upperCode === 'B08' || lowerCode === 'A03' || upperCode === 'B12') {
          const lampCode = upperCode === 'B08' ? 'B08' : lowerCode === 'A03' ? 'A03' : 'B12';
          const lampId = `lamp_${lampCode.toLowerCase()}`;
          const ly = lampCode === 'A03' ? 0.96 : 1.94;
          const lz = bz - 0.52;
          const lx = side * 1.1;
          const startOn = lampCode === 'B08' || lampCode === 'B12';

          const bulbMat = new THREE.MeshStandardMaterial({
            color: 0xffd5a6,
            emissive: 0xff9d40,
            emissiveIntensity: startOn ? 2.1 : 0.03,
            roughness: 0.25
          });
          const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.052, 0.055, 12), trimMat);
          lampHousing.position.set(lx, ly, lz);
          lampHousing.rotation.z = side * 0.22;
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), bulbMat);
          bulb.position.set(0, -0.025, 0);
          lampHousing.add(bulb);
          this.root.add(lampHousing);

          const { mesh: coneMesh, material: coneMat } = createVolumetricCone(
            0.032,
            0.34,
            0.8,
            0xffac52,
            startOn ? (lampCode === 'B12' ? 0.12 : 0.20) : 0.0,
            1.7,
            1.8,
            18
          );
          coneMesh.position.set(lx, ly - 0.02, lz);
          coneMesh.rotation.z = side * 0.22;
          this.root.add(coneMesh);
          this.volumetricMaterials.push(coneMat);

          if (lampCode !== 'B12') {
            const pointLight = new THREE.PointLight(0xffa647, startOn ? 2.1 : 0, 3.6, 2.0);
            pointLight.position.set(lx - side * 0.18, ly - 0.12, lz + 0.08);
            this.root.add(pointLight);
            this.shadowLights.push(pointLight);

            this.readingLamps.set(lampId, {
              light: pointLight,
              bulbMat,
              coneMesh,
              coneMat,
              on: startOn
            });

            this.interaction.register({
              id: lampId,
              mesh: lampHousing,
              label: `Đèn đọc sách ${lampCode}`,
              actionHint: startOn ? 'Tắt đèn' : 'Bật đèn',
              maxDistance: 2.3,
              onInteract: () => this.toggleReadingLamp(lampId, lampCode)
            });
          }
        }

        if (upperCode === 'B08') {
          const hitMesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.7, 0.36, 1.0),
            new THREE.MeshBasicMaterial({ visible: false })
          );
          hitMesh.position.set(x, upperY + 0.25, bz);
          this.root.add(hitMesh);

          this.interaction.register({
            id: 'berth_b08',
            mesh: hitMesh,
            label: 'Giường tầng trên B08 (Chỗ của bạn)',
            actionHint: 'Kiểm tra / Cất balo',
            maxDistance: 2.35,
            onInteract: () => {
              this.callbacks.onStoryInteract('berth_b08');
            }
          });
        }
      });
    };

    addSide(-1, codesLeft);
    addSide(1, codesRight);
  }

  private buildRearBerths(
    leatherMat: THREE.Material,
    curtainMat: THREE.Material,
    metalMat: THREE.Material,
    wallMat: THREE.MeshStandardMaterial
  ): void {
    // Beveled rounded rear bench mattress instead of raw box
    const rearBed = new THREE.Mesh(this.createRoundedBoxGeometry(2.42, 0.36, 1.08, 0.06, 2), leatherMat);
    rearBed.position.set(0, 0.26, -4.92);
    rearBed.receiveShadow = true;
    this.root.add(rearBed);

    this.collision.addBox(
      new THREE.Box3(new THREE.Vector3(-1.3, 0, -5.5), new THREE.Vector3(1.3, 2.3, -4.32))
    );

    const silhouetteMat = new THREE.MeshStandardMaterial({ color: 0x040507, roughness: 0.96 });
    const passenger = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.44, 6, 8), silhouetteMat);
    torso.position.set(-0.28, 0.88, -5.05);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), silhouetteMat);
    head.position.set(-0.28, 1.32, -5.02);
    passenger.add(torso, head);
    this.root.add(passenger);

    const curtain13Mat = (curtainMat as THREE.MeshPhysicalMaterial).clone();
    curtain13Mat.color.setHex(0x4c0e16);
    const c13Geo = this.createPleatedCurtainGeometry(1.22, 2.08, 14, false);
    const c13Pivot = new THREE.Group();
    c13Pivot.position.set(-0.28, 2.15, -4.36);
    const curtain13 = new THREE.Mesh(c13Geo, curtain13Mat);
    curtain13.position.set(0, -1.04, 0);
    curtain13.castShadow = true;
    curtain13.receiveShadow = true;
    c13Pivot.add(curtain13);
    this.root.add(c13Pivot);
    this.curtain13Pivot = c13Pivot;
    this.swayItems.push({ obj: c13Pivot, phase: 2.8, ampX: 0.015, ampZ: 0.0, speed: 1.5 });

    // Pale glowing eyes hidden behind Curtain 13, revealed only during Berth 13 jumpscare
    const eyesGroup = new THREE.Group();
    eyesGroup.position.set(-0.28, 1.38, -4.48);
    const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.75, 1.75) });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
    eyeL.position.x = -0.055;
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
    eyeR.position.x = 0.055;
    eyesGroup.add(eyeL, eyeR);
    eyesGroup.visible = false;
    this.root.add(eyesGroup);
    this.berth13EyesGroup = eyesGroup;

    const p13Tex = createPlaqueTexture('13', true);
    const p13Mat = new THREE.MeshStandardMaterial({
      map: p13Tex,
      emissive: 0xe01b32,
      emissiveMap: p13Tex,
      emissiveIntensity: 1.75,
      roughness: 0.25
    });
    this.berth13PlaqueMat = p13Mat;
    const plaque13 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.028), p13Mat);
    plaque13.position.set(-0.28, 2.06, -4.31);
    this.root.add(plaque13);

    const rearRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.42, 8), metalMat);
    rearRod.rotation.z = Math.PI / 2;
    rearRod.position.set(0, 2.15, -4.36);
    this.root.add(rearRod);

    const p14Tex = createPlaqueTexture('14', false);
    const plaque14 = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.105, 0.025),
      new THREE.MeshStandardMaterial({
        map: p14Tex,
        emissive: 0x3b5873,
        emissiveMap: p14Tex,
        emissiveIntensity: 0.38
      })
    );
    plaque14.position.set(0.74, 2.06, -4.31);
    this.root.add(plaque14);

    const rearTrim = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.08, 0.06), wallMat);
    rearTrim.position.set(0, 2.28, -5.42);
    this.root.add(rearTrim);

    this.interaction.register({
      id: 'curtain_13',
      mesh: curtain13,
      label: 'Rèm giường số 13',
      actionHint: 'Vén rèm kiểm tra',
      maxDistance: 2.2,
      onInteract: () => {
        this.callbacks.onStoryInteract('curtain_13');
      }
    });
  }

  private buildCockpitAndFront(
    wallMat: THREE.MeshStandardMaterial,
    hullMat: THREE.MeshStandardMaterial,
    trimMat: THREE.MeshStandardMaterial,
    rubberMat: THREE.MeshStandardMaterial,
    metalMat: THREE.MeshStandardMaterial,
    leatherMat: THREE.Material
  ): void {
    const leftPart = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.38, 0.08), wallMat);
    leftPart.position.set(-0.86, 1.19, 4.35);
    this.root.add(leftPart);

    const rightPart = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.38, 0.08), wallMat);
    rightPart.position.set(0.86, 1.19, 4.35);
    this.root.add(rightPart);

    const headerPart = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.44, 0.08), wallMat);
    headerPart.position.set(0, 2.16, 4.35);
    this.root.add(headerPart);

    const noSmokeSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.35),
      new THREE.MeshStandardMaterial({
        map: createBusSignDecalTexture('no_smoking'),
        roughness: 0.78,
        side: THREE.DoubleSide
      })
    );
    noSmokeSign.position.set(-0.76, 1.56, 4.306);
    noSmokeSign.rotation.y = Math.PI;
    this.root.add(noSmokeSign);

    const rulesSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.4),
      new THREE.MeshStandardMaterial({
        map: createBusSignDecalTexture('rules'),
        roughness: 0.86,
        side: THREE.DoubleSide
      })
    );
    rulesSign.position.set(0.76, 1.56, 4.306);
    rulesSign.rotation.y = Math.PI;
    this.root.add(rulesSign);

    this.interaction.register({
      id: 'rules_sign_front',
      mesh: rulesSign,
      label: 'Bảng Nội quy xe đêm',
      actionHint: 'Đọc kỹ',
      maxDistance: 2.5,
      onInteract: () => {
        this.callbacks.onStoryInteract('rules_sign_front');
      }
    });

    const doorMat = new THREE.MeshPhysicalMaterial({
      color: 0x152030,
      roughness: 0.32,
      metalness: 0.14,
      transparent: true,
      opacity: 0.54,
      side: THREE.DoubleSide
    });
    const cockpitDoor = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.92, 0.05), doorMat);
    cockpitDoor.position.set(0, 0.96, 4.35);
    this.root.add(cockpitDoor);
    this.cockpitDoorMesh = cockpitDoor;

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8), metalMat);
    handle.position.set(0.32, 1.0, 4.305);
    cockpitDoor.add(handle);
    handle.position.set(0.32, 0.04, -0.045);

    this.interaction.register({
      id: 'cockpit_door',
      mesh: cockpitDoor,
      label: 'Cửa buồng lái',
      actionHint: 'Mở cửa',
      maxDistance: 2.25,
      onInteract: () => {
        this.callbacks.onStoryInteract('cockpit_door');
      }
    });

    const clockTex = createDigitalClockTexture('23:30', 'BẾN VỀ: ---');
    const clockMat = new THREE.MeshBasicMaterial({
      map: clockTex,
      color: new THREE.Color(1.45, 0.72, 0.72)
    });
    this.clockFaceMat = clockMat;
    const clockBox = new THREE.Mesh(this.createRoundedBoxGeometry(0.76, 0.2, 0.068, 0.012, 2), rubberMat);
    clockBox.position.set(0, 2.21, 4.29);
    const clockFace = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.16), clockMat);
    clockFace.rotation.y = Math.PI;
    clockFace.position.set(0, 0, -0.036);
    clockBox.add(clockFace);
    this.root.add(clockBox);

    // Beveled CRT TV housing shifted cleanly toward partition wall to prevent camera clipping
    const crtGroup = new THREE.Group();
    crtGroup.position.set(0, 1.98, 4.12);
    const crtMount = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 8), metalMat);
    crtMount.position.y = 0.28;
    const crtBody = new THREE.Mesh(this.createRoundedBoxGeometry(0.56, 0.36, 0.3, 0.025, 2), trimMat);
    const crtScreenMat = new THREE.MeshBasicMaterial({
      map: this.crtTexture,
      color: new THREE.Color(0.95, 1.05, 1.25)
    });
    const crtScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.28), crtScreenMat);
    crtScreen.rotation.y = Math.PI;
    crtScreen.position.set(0, 0, -0.153);
    crtGroup.add(crtMount, crtBody, crtScreen);
    this.root.add(crtGroup);

    this.interaction.register({
      id: 'crt_tv',
      mesh: crtBody,
      label: 'Màn hình TV CRT đầu xe',
      actionHint: 'Xem gần',
      maxDistance: 2.5,
      onInteract: () => {
        this.callbacks.onSubtitle({
          speaker: 'Bạn',
          text: 'Màn hình nhiễu sóng trắng xóa. Thoáng có dòng chữ "QUAY ĐẦU LẠI" chớp tắt trong tiếng rè.',
          durationMs: 4100,
          tone: 'creepy'
        });
      }
    });

    // Beveled molded cockpit dashboard + analog gauges with 3D bezel rings & glass cover
    const dashBase = new THREE.Mesh(this.createRoundedBoxGeometry(2.46, 0.84, 0.64, 0.055, 2), trimMat);
    dashBase.position.set(0, 0.56, 5.76);
    this.root.add(dashBase);

    const dashCowling = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.42, 0.92, 16, 1, false, 0, Math.PI),
      rubberMat
    );
    dashCowling.rotation.z = Math.PI / 2;
    dashCowling.rotation.y = Math.PI / 2;
    dashCowling.position.set(-0.56, 0.98, 5.56);
    this.root.add(dashCowling);

    const dashTex = createDashboardTexture();
    const dashDisplay = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.36),
      new THREE.MeshBasicMaterial({ map: dashTex, color: new THREE.Color(1.08, 1.12, 1.24) })
    );
    dashDisplay.position.set(-0.56, 1.03, 5.42);
    dashDisplay.rotation.y = Math.PI;
    dashDisplay.rotation.x = 0.22;
    this.root.add(dashDisplay);

    // 3D recessed gauge bezel rings on the analog speedometer & RPM dials
    const dialBezelGeo = new THREE.TorusGeometry(0.11, 0.008, 8, 20);
    [-0.22, 0.22].forEach((ox) => {
      const bz = new THREE.Mesh(dialBezelGeo, metalMat);
      bz.position.set(-0.56 + ox, 1.03, 5.41);
      bz.rotation.x = 0.22;
      this.root.add(bz);
    });

    // Subtle glass sheen cover over instrument cluster
    const clusterGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.36),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.08,
        roughness: 0.08,
        metalness: 0.1
      })
    );
    clusterGlass.position.set(-0.56, 1.03, 5.405);
    clusterGlass.rotation.y = Math.PI;
    clusterGlass.rotation.x = 0.22;
    this.root.add(clusterGlass);

    // Dim illuminated rocker switches
    const switchColors = [0xc92a38, 0x3b82a6, 0xc47e2d, 0x2a8a52, 0xb82936];
    switchColors.forEach((c, i) => {
      const btn = new THREE.Mesh(
        new THREE.BoxGeometry(0.036, 0.022, 0.02),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(c) })
      );
      btn.position.set(0.08 + i * 0.06, 0.95, 5.43);
      this.root.add(btn);
    });

    // Beveled quilted engine doghouse cover + gear shifter
    const doghouse = new THREE.Mesh(this.createRoundedBoxGeometry(0.62, 0.42, 0.85, 0.055, 2), leatherMat);
    doghouse.position.set(0.0, 0.22, 5.2);
    this.root.add(doghouse);

    const shiftBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.06, 0.14, 10), rubberMat);
    shiftBoot.position.set(-0.18, 0.48, 5.15);
    const shiftRod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 8), metalMat);
    shiftRod.position.set(-0.18, 0.68, 5.12);
    shiftRod.rotation.x = -0.18;
    const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), rubberMat);
    shiftKnob.position.set(-0.18, 0.85, 5.09);
    this.root.add(shiftBoot, shiftRod, shiftKnob);

    const steeringFallback = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.022, 10, 26), rubberMat);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.05, 14), trimMat);
    hub.rotation.x = Math.PI / 2;
    steeringFallback.add(rim, hub);
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.2, 0.02), metalMat);
      spoke.rotation.z = (i * Math.PI * 2) / 3;
      spoke.position.set(Math.sin(spoke.rotation.z) * 0.1, Math.cos(spoke.rotation.z) * 0.1, 0);
      steeringFallback.add(spoke);
    }

    const steeringAsset = this.assetManager.loadOrFallback(
      'steering_wheel',
      'bus_steering_wheel.glb',
      () => steeringFallback,
      { targetSize: new THREE.Vector3(0.46, 0.46, 0.12) }
    );
    steeringAsset.object.position.set(-0.56, 1.02, 5.26);
    steeringAsset.object.rotation.x = -0.35;
    this.root.add(steeringAsset.object);
    this.steeringWheel = steeringAsset.object as THREE.Group;

    const driverMat = new THREE.MeshStandardMaterial({ color: 0x06070a, roughness: 0.94 });
    const driverSeat = new THREE.Mesh(this.createRoundedBoxGeometry(0.54, 0.92, 0.16, 0.04, 2), hullMat);
    driverSeat.position.set(-0.56, 0.86, 4.72);
    this.root.add(driverSeat);

    const driverGroup = new THREE.Group();
    const dTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.42, 6, 8), driverMat);
    dTorso.position.set(-0.56, 1.0, 4.92);
    const dHead = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), driverMat);
    dHead.position.set(-0.56, 1.44, 4.95);
    const dCap = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.13, 0.08, 12), trimMat);
    dCap.position.set(-0.56, 1.54, 4.95);
    driverGroup.add(dTorso, dHead, dCap);
    this.root.add(driverGroup);
    this.driverGroup = driverGroup;

    const amuletPivot = new THREE.Group();
    amuletPivot.position.set(0.02, 2.08, 5.65);
    const str = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 0.24, 4),
      new THREE.MeshBasicMaterial({ color: 0x991b1b })
    );
    str.position.y = -0.12;
    const charm = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.08, 0.016),
      new THREE.MeshStandardMaterial({ color: 0x8a1818, emissive: 0x2e0707, emissiveIntensity: 0.45 })
    );
    charm.position.y = -0.26;
    amuletPivot.add(str, charm);
    this.root.add(amuletPivot);
    this.swayItems.push({ obj: amuletPivot, phase: 0.4, ampX: 0.07, ampZ: 0.14, speed: 2.1 });

    // Articulated metal pantograph windshield wipers
    for (const wx of [-0.62, 0.62]) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.93, 5.95);
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.04, 10), metalMat);
      hinge.rotation.x = Math.PI / 2;
      pivot.add(hinge);
      const armA = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.008, 0.78, 6), metalMat);
      armA.position.set(-0.018, 0.39, 0.02);
      const armB = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.74, 6), metalMat);
      armB.position.set(0.018, 0.37, 0.02);
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.034, 0.032), metalMat);
      clip.position.set(0, 0.74, 0.024);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.98, 0.018), rubberMat);
      blade.position.set(0, 0.58, 0.03);
      pivot.add(armA, armB, clip, blade);
      this.root.add(pivot);
      this.wipers.push(pivot);
    }

    // Twin headlight volumetric beams piercing thick night fog
    for (const hx of [-0.88, 0.88]) {
      const { mesh: cone, material: mat } = createVolumetricCone(
        0.16,
        2.85,
        18.0,
        0xffd08c,
        0.24,
        1.75,
        1.9,
        24
      );
      cone.position.set(hx, 0.52, 6.08);
      cone.rotation.x = -Math.PI / 2;
      this.root.add(cone);
      this.volumetricMaterials.push(mat);
    }
    const frontBeamLight = new THREE.PointLight(0xffcf88, 3.8, 22, 1.5);
    frontBeamLight.position.set(0, 0.9, 8.6);
    this.root.add(frontBeamLight);
    this.frontBeamLight = frontBeamLight;

    const ticketLedge = new THREE.Mesh(this.createRoundedBoxGeometry(0.3, 0.04, 0.24, 0.01, 1), trimMat);
    ticketLedge.position.set(0.62, 1.12, 4.2);
    this.root.add(ticketLedge);

    const hammerAsset = this.assetManager.loadOrFallback(
      'emergency_hammer',
      'glass_breaker_hammer.glb',
      () => {
        const hg = new THREE.Group();
        const redMat = new THREE.MeshStandardMaterial({
          color: 0xc22130,
          emissive: 0x2a0509,
          emissiveIntensity: 0.35,
          roughness: 0.36
        });
        const handleH = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.2, 0.025), redMat);
        const headH = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.03), metalMat);
        headH.position.y = 0.095;
        hg.add(handleH, headH);
        return hg;
      },
      { targetSize: new THREE.Vector3(0.12, 0.24, 0.06) }
    );
    hammerAsset.object.position.set(1.16, 1.48, 4.02);
    this.root.add(hammerAsset.object);
    this.emergencyHammerGroup = hammerAsset.object;

    this.interaction.register({
      id: 'emergency_hammer',
      mesh: hammerAsset.object,
      label: 'Búa phá kính thoát hiểm',
      actionHint: 'Kiểm tra / Nhặt',
      maxDistance: 2.35,
      onInteract: () => {
        this.callbacks.onStoryInteract('emergency_hammer');
      }
    });
  }

  private buildCoachClutter(
    geos: SharedBerthGeos,
    metalMat: THREE.MeshStandardMaterial,
    rubberMat: THREE.MeshStandardMaterial
  ): void {
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 8.6, 10), metalMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(side * 0.33, 2.13, -0.15);
      this.root.add(rail);

      for (let z = -3.4; z <= 3.4; z += 1.7) {
        const bracket = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.16, 8), metalMat);
        bracket.position.set(side * 0.33, 2.21, z);
        this.root.add(bracket);
      }

      const strapPositions = side === -1 ? [-2.2, -0.2, 1.8] : [-1.2, 0.8, 2.8];
      strapPositions.forEach((sz, idx) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.33, 2.13, sz);
        const loop = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.14, 0.008), rubberMat);
        loop.position.y = -0.07;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.009, 6, 3), rubberMat);
        ring.position.y = -0.16;
        ring.rotation.z = Math.PI / 2;
        pivot.add(loop, ring);
        this.root.add(pivot);
        this.swayItems.push({ obj: pivot, phase: idx * 1.4 + side, ampX: 0.04, ampZ: 0.09, speed: 2.3 });
      });
    }

    const bagSpecs: { x: number; y: number; z: number; color: number }[] = [
      { x: -0.49, y: 1.04, z: 2.38, color: 0x7e2932 },
      { x: 0.49, y: 1.02, z: 1.28, color: 0x8e99a8 },
      { x: -0.49, y: 1.06, z: -2.02, color: 0x265442 },
      { x: 0.49, y: 1.04, z: -3.05, color: 0x999284 }
    ];
    bagSpecs.forEach((spec, idx) => {
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.003, 6, 8), metalMat);
      hook.position.set(spec.x, spec.y, spec.z);
      this.root.add(hook);

      const pivot = new THREE.Group();
      pivot.position.set(spec.x, spec.y, spec.z);
      const bagMat = new THREE.MeshPhysicalMaterial({
        color: spec.color,
        roughness: 0.42,
        metalness: 0.04,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide
      });
      const bag = new THREE.Mesh(geos.nylonBag, bagMat);
      pivot.add(bag);
      this.root.add(pivot);
      this.swayItems.push({ obj: pivot, phase: idx * 1.9 + 0.5, ampX: 0.05, ampZ: 0.08, speed: 2.0 });
    });
  }

  /** Dark claustrophobic damp cabin lighting (very low Ambient/Hemisphere fill) */
  private buildInteriorLighting(): void {
    const hemi = new THREE.HemisphereLight(0x0e1824, 0x020305, 0.09);
    this.root.add(hemi);
    this.hemiLight = hemi;

    // Murky cold slate-cyan ceiling diffusers
    for (const lz of [-2.2, 1.85]) {
      const fill = new THREE.PointLight(0x587a94, 0.72, 5.2, 2.0);
      fill.position.set(0, 2.08, lz);
      this.root.add(fill);
      this.ambientFillLights.push(fill);
    }

    const frontRedGlow = new THREE.PointLight(0xd92638, 0.55, 3.0, 2.0);
    frontRedGlow.position.set(0, 2.04, 4.02);
    this.root.add(frontRedGlow);
    this.frontRedLight = frontRedGlow;

    const rearRedGlow = new THREE.PointLight(0xd91e30, 0.92, 3.2, 2.0);
    rearRedGlow.position.set(-0.28, 1.85, -4.1);
    this.root.add(rearRedGlow);
    this.rearRedLight = rearRedGlow;
  }

  /** High-pressure sodium streetlights sweeping long moving shadows through rounded window bays */
  private buildPassingStreetlights(): void {
    const bulbGeo = new THREE.SphereGeometry(0.18, 8, 8);
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.25, 0.45) });

    const leftLamp = new THREE.PointLight(0xff9636, 9.2, 11.5, 1.5);
    leftLamp.position.set(-2.65, 2.25, 10.5);
    leftLamp.castShadow = this.shadowMapSize >= 1024;
    // Cap PointLight cube-shadow map at 512 (prevents 8192x4096 atlas overflow / black quadrants)
    const pointShadowSize = Math.min(this.shadowMapSize, 512);
    leftLamp.shadow.mapSize.set(pointShadowSize, pointShadowSize);
    leftLamp.shadow.bias = -0.0005;
    leftLamp.shadow.normalBias = 0.025;
    this.root.add(leftLamp);
    leftLamp.add(new THREE.Mesh(bulbGeo, bulbMat));
    this.streetlightsLeft.push(leftLamp);
    this.shadowLights.push(leftLamp);

    const rightLamp = new THREE.PointLight(0xff9636, 8.2, 11.0, 1.5);
    rightLamp.position.set(2.65, 2.25, -1.0);
    this.root.add(rightLamp);
    rightLamp.add(new THREE.Mesh(bulbGeo, bulbMat));
    this.streetlightsRight.push(rightLamp);

    const leftShaft = createVolumetricCone(0.24, 0.92, 2.3, 0xff9838, 0.0, 1.65, 1.65, 18);
    leftShaft.mesh.position.set(-1.22, 1.94, 0);
    leftShaft.mesh.rotation.z = Math.PI * 0.35;
    this.root.add(leftShaft.mesh);
    this.windowShaftLeft = leftShaft.mesh;
    this.windowShaftLeftMat = leftShaft.material;
    this.volumetricMaterials.push(leftShaft.material);

    const rightShaft = createVolumetricCone(0.24, 0.92, 2.3, 0xff9838, 0.0, 1.65, 1.65, 18);
    rightShaft.mesh.position.set(1.22, 1.94, 0);
    rightShaft.mesh.rotation.z = -Math.PI * 0.35;
    this.root.add(rightShaft.mesh);
    this.windowShaftRight = rightShaft.mesh;
    this.windowShaftRightMat = rightShaft.material;
    this.volumetricMaterials.push(rightShaft.material);
  }

  private buildInteractiveProps(leatherMat: THREE.Material, metalMat: THREE.Material): void {
    // 1. NPC Lơ xe (Conductor) standing near front-left boarding zone
    const conductorAsset = this.assetManager.loadOrFallback(
      'conductor_npc',
      'faceless_conductor.glb',
      () => {
        const g = new THREE.Group();
        const coatMat = new THREE.MeshStandardMaterial({
          color: 0x161d28,
          roughness: 0.78,
          metalness: 0.08
        });
        const pantsMat = new THREE.MeshStandardMaterial({
          color: 0x0d1016,
          roughness: 0.85
        });
        const skinMat = new THREE.MeshStandardMaterial({
          color: 0x26211e,
          roughness: 0.82
        });
        const bagMat = new THREE.MeshStandardMaterial({
          color: 0x261d17,
          roughness: 0.72
        });

        const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.62, 5, 8), pantsMat);
        legL.position.set(-0.085, 0.44, 0);
        const legR = legL.clone();
        legR.position.x = 0.085;

        const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.46, 6, 10), coatMat);
        torso.position.set(0, 1.12, 0);

        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.08, 10), metalMat);
        collar.position.set(0, 1.42, 0);

        const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.42, 4, 8), coatMat);
        armL.position.set(-0.2, 1.08, 0.04);
        armL.rotation.z = 0.14;
        const armR = armL.clone();
        armR.position.set(0.2, 1.08, 0.06);
        armR.rotation.z = -0.14;
        armR.rotation.x = -0.25;

        const satchel = new THREE.Mesh(this.createRoundedBoxGeometry(0.18, 0.15, 0.07, 0.016, 1), bagMat);
        satchel.position.set(-0.19, 0.86, 0.05);

        const headPivot = new THREE.Group();
        headPivot.position.set(0, 1.54, 0);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), skinMat);
        head.position.y = 0.06;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.112, 0.06, 12), coatMat);
        cap.position.y = 0.135;
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.09), pantsMat);
        visor.position.set(0, 0.105, 0.1);
        headPivot.add(head, cap, visor);
        this.conductorHead = headPivot;

        g.add(legL, legR, torso, collar, armL, armR, satchel, headPivot);
        return g;
      },
      { targetSize: new THREE.Vector3(0.54, 1.76, 0.36) }
    );
    conductorAsset.object.position.set(-0.32, 0, 3.05);
    conductorAsset.object.rotation.y = Math.PI * 0.15;
    this.root.add(conductorAsset.object);
    this.conductorGroup = conductorAsset.object as THREE.Group;

    this.interaction.register({
      id: 'npc_conductor',
      mesh: conductorAsset.object,
      label: 'Lơ xe đêm',
      actionHint: 'Đưa vé giấy kiểm tra',
      maxDistance: 2.35,
      onInteract: () => {
        this.callbacks.onStoryInteract('npc_conductor');
      }
    });

    // 2. Player Backpack stowed on upper berth B08 (hidden until Ch1 stow step)
    const bpGroup = new THREE.Group();
    const bpMat = new THREE.MeshStandardMaterial({
      color: 0x24313f,
      roughness: 0.86,
      metalness: 0.05
    });
    const bpBody = new THREE.Mesh(this.createRoundedBoxGeometry(0.28, 0.36, 0.19, 0.04, 2), bpMat);
    const bpPocket = new THREE.Mesh(this.createRoundedBoxGeometry(0.22, 0.16, 0.06, 0.02, 1), leatherMat);
    bpPocket.position.set(0, -0.06, 0.1);
    bpGroup.add(bpBody, bpPocket);
    bpGroup.position.set(0.84, 1.44, 2.08);
    bpGroup.rotation.y = -0.35;
    bpGroup.visible = false;
    this.root.add(bpGroup);
    this.playerBackpackGroup = bpGroup;

    // 3. Chapter 2 Locked Vintage Suitcase at rear aisle (-0.22, 0, -3.42)
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xb08a46,
      roughness: 0.36,
      metalness: 0.82
    });
    const suitcaseAsset = this.assetManager.loadOrFallback(
      'suitcase_locked',
      'vintage_suitcase.glb',
      () => {
        const sg = new THREE.Group();
        const caseMat = new THREE.MeshStandardMaterial({
          color: 0x3b261b,
          roughness: 0.72,
          metalness: 0.08
        });
        const base = new THREE.Mesh(this.createRoundedBoxGeometry(0.46, 0.16, 0.32, 0.025, 2), caseMat);
        base.position.y = 0.08;
        sg.add(base);

        // Hinged lid
        const lidPivot = new THREE.Group();
        lidPivot.position.set(0, 0.16, -0.15);
        const lid = new THREE.Mesh(this.createRoundedBoxGeometry(0.46, 0.08, 0.32, 0.025, 2), caseMat);
        lid.position.set(0, 0.04, 0.15);
        const latchL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.025), brassMat);
        latchL.position.set(-0.12, 0.0, 0.31);
        const latchR = latchL.clone();
        latchR.position.x = 0.12;
        const padlock = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.025), brassMat);
        padlock.position.set(0, -0.01, 0.32);
        lidPivot.add(lid, latchL, latchR, padlock);
        sg.add(lidPivot);
        this.suitcaseLidPivot = lidPivot;

        // Visible inner items when unlocked
        const photoProp = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.008, 0.08),
          new THREE.MeshStandardMaterial({ color: 0xcabfa6, roughness: 0.85 })
        );
        photoProp.position.set(-0.08, 0.165, 0.02);
        const combProp = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.012, 0.03),
          new THREE.MeshStandardMaterial({ color: 0x2c7a7b, roughness: 0.55 })
        );
        combProp.position.set(0.08, 0.166, -0.03);
        const cardProp = new THREE.Mesh(
          new THREE.BoxGeometry(0.09, 0.006, 0.06),
          new THREE.MeshStandardMaterial({ color: 0xd8d3c5, roughness: 0.45 })
        );
        cardProp.position.set(0.02, 0.164, 0.07);
        sg.add(photoProp, combProp, cardProp);
        return sg;
      },
      { targetSize: new THREE.Vector3(0.48, 0.28, 0.34) }
    );
    suitcaseAsset.object.position.set(-0.21, 0, -3.42);
    suitcaseAsset.object.rotation.y = 0.28;
    suitcaseAsset.object.visible = false;
    this.root.add(suitcaseAsset.object);
    this.suitcaseGroup = suitcaseAsset.object as THREE.Group;

    this.interaction.register({
      id: 'ch2_suitcase',
      mesh: suitcaseAsset.object,
      label: 'Vali khóa mã số 3 chữ số',
      actionHint: 'Kiểm tra / Mở khóa',
      maxDistance: 2.35,
      enabled: false,
      onInteract: () => {
        this.callbacks.onStoryInteract('ch2_suitcase');
      }
    });

    // 4. Clue #1: Torn old ticket on upper berth A04 (Digit 4)
    const ticketTex = createTicketTexture();
    const clueA04 = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.01, 0.11),
      new THREE.MeshStandardMaterial({
        map: ticketTex,
        roughness: 0.82,
        emissive: 0x382816,
        emissiveIntensity: 0.28
      })
    );
    clueA04.position.set(-0.62, 1.43, -0.35);
    clueA04.rotation.y = 0.38;
    clueA04.visible = false;
    this.root.add(clueA04);
    this.clueA04Mesh = clueA04;

    this.interaction.register({
      id: 'clue_ticket_a04',
      mesh: clueA04,
      label: 'Cuống vé cũ (Giường A04)',
      actionHint: 'Nhặt xem manh mối',
      maxDistance: 2.4,
      enabled: false,
      onInteract: () => {
        this.callbacks.onStoryInteract('clue_ticket_a04');
      }
    });

    // 5. Clue #2 backup note on lower berth B07 (Digit 7)
    const clueB07 = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.01, 0.19),
      new THREE.MeshStandardMaterial({
        color: 0xcabfa8,
        roughness: 0.9,
        emissive: 0x2a2318,
        emissiveIntensity: 0.26
      })
    );
    clueB07.position.set(0.62, 0.43, 1.72);
    clueB07.rotation.y = -0.24;
    clueB07.visible = false;
    this.root.add(clueB07);
    this.clueB07Mesh = clueB07;

    this.interaction.register({
      id: 'clue_note_b07',
      mesh: clueB07,
      label: 'Mẩu ghi chú rách (Giường B07)',
      actionHint: 'Đọc manh mối',
      maxDistance: 2.4,
      enabled: false,
      onInteract: () => {
        this.callbacks.onStoryInteract('clue_note_b07');
      }
    });

    // 6. Pickable crumpled leaflet on berth B08 edge
    if (!SaveSystem.hasCollectedItem('note_bus_leaflet')) {
      const noteMat = new THREE.MeshStandardMaterial({
        color: 0xcabfa8,
        roughness: 0.9,
        emissive: 0x262016,
        emissiveIntensity: 0.2
      });
      const leaflet = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.008, 0.2), noteMat);
      leaflet.position.set(0.64, 1.43, 1.56);
      leaflet.rotation.y = 0.22;
      this.root.add(leaflet);
      this.leafletMesh = leaflet;

      this.interaction.register({
        id: 'note_bus_leaflet',
        mesh: leaflet,
        label: 'Phiếu dặn dò nhàu nát',
        actionHint: 'Đọc ghi chú',
        maxDistance: 2.35,
        onInteract: () => {
          leaflet.visible = false;
          this.interaction.setEnabled('note_bus_leaflet', false);
          this.callbacks.onStoryInteract('note_bus_leaflet');
        }
      });
    }

    // 7. Abandoned passenger bag hidden inside A03 lower berth (Clue #3 — Digit 2)
    const bagAsset = this.assetManager.loadOrFallback(
      'bag_a03',
      'passenger_backpack.glb',
      () => {
        const g = new THREE.Group();
        const bag = new THREE.Mesh(this.createRoundedBoxGeometry(0.32, 0.24, 0.42, 0.04, 2), leatherMat);
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.08), metalMat);
        strap.position.y = 0.125;
        g.add(bag, strap);
        return g;
      },
      { targetSize: new THREE.Vector3(0.36, 0.28, 0.44) }
    );
    bagAsset.object.position.set(-0.84, 0.51, -0.35);
    this.root.add(bagAsset.object);

    this.interaction.register({
      id: 'prop_bag_a03',
      mesh: bagAsset.object,
      label: 'Túi xách bỏ quên (Giường A03)',
      actionHint: 'Lục xem manh mối',
      maxDistance: 2.4,
      onInteract: () => {
        this.callbacks.onStoryInteract('prop_bag_a03');
      }
    });

    if (!SaveSystem.hasCollectedItem('note_manifest_hint')) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.008, 0.14),
        new THREE.MeshStandardMaterial({ color: 0xd6cbb6, roughness: 0.9 })
      );
      m.position.set(-0.62, 0.42, -0.18);
      m.rotation.y = 0.4;
      this.root.add(m);
      this.noteManifestMesh = m;
    }
  }

  private toggleCurtain(id: string, labelCode: string): void {
    const state = this.curtains.get(id);
    if (!state) return;
    state.isOpen = !state.isOpen;
    this.audio.playCurtainSlide();
    this.interaction.updateLabel(
      id,
      state.isOpen ? `Kéo đóng rèm ${labelCode}` : `Vén rèm giường ${labelCode}`,
      state.isOpen ? 'Đóng rèm' : 'Vén rèm'
    );
    if (id === 'curtain_a03' && state.isOpen) {
      this.callbacks.onSubtitle({
        speaker: 'Bạn',
        text: 'Bên trong giường A03 không có ai... chỉ có một chiếc túi xách cũ bị bỏ quên.',
        durationMs: 3600,
        tone: 'normal'
      });
    }
  }

  private toggleReadingLamp(id: string, labelCode: string): void {
    const lamp = this.readingLamps.get(id);
    if (!lamp) return;
    lamp.on = !lamp.on;
    this.audio.playSwitchClick(lamp.on);
    if (lamp.light) lamp.light.intensity = lamp.on ? 2.1 : 0;
    if (lamp.coneMat) lamp.coneMat.uniforms.uIntensity.value = lamp.on ? 0.20 : 0.0;
    lamp.bulbMat.emissiveIntensity = lamp.on ? 2.1 : 0.03;
    this.interaction.updateLabel(id, `Đèn đọc sách ${labelCode}`, lamp.on ? 'Tắt đèn' : 'Bật đèn');
  }

  setBusMoving(moving: boolean): void {
    this.busMoving = moving;
    this.audio.setBusMoving(moving);
    for (const mat of this.rainMaterials) {
      mat.uniforms.uBusSpeed.value = moving ? 1.0 : 0.0;
    }
  }

  isBusMoving(): boolean {
    return this.busMoving;
  }

  setPlayerLookPos(pos: THREE.Vector3): void {
    this.playerRefPos.copy(pos);
  }

  setConductorVisible(visible: boolean): void {
    if (this.conductorGroup) this.conductorGroup.visible = visible;
    this.interaction.setEnabled('npc_conductor', visible);
  }

  setBackpackStowed(stowed: boolean): void {
    if (this.playerBackpackGroup) this.playerBackpackGroup.visible = stowed;
  }

  setB08Beacon(active: boolean): void {
    this.b08BeaconActive = active;
  }

  setSuitcaseVisible(visible: boolean): void {
    if (this.suitcaseGroup) this.suitcaseGroup.visible = visible;
    this.interaction.setEnabled('ch2_suitcase', visible);
  }

  setSuitcaseUnlocked(unlocked: boolean): void {
    this.suitcaseUnlocked = unlocked;
    if (unlocked) {
      this.interaction.updateLabel('ch2_suitcase', 'Vali đã mở khóa', 'Xem bên trong');
    }
  }

  pulseSuitcaseKnock(): void {
    this.suitcaseShake = 0.032;
  }

  setChapter2CluesVisible(visible: boolean): void {
    if (this.clueA04Mesh) {
      this.clueA04Mesh.visible = visible && !SaveSystem.hasCollectedItem('note_clue_a04');
      this.interaction.setEnabled('clue_ticket_a04', this.clueA04Mesh.visible);
    }
    if (this.clueB07Mesh) {
      this.clueB07Mesh.visible = visible && !SaveSystem.hasCollectedItem('note_clue_rules');
      this.interaction.setEnabled('clue_note_b07', this.clueB07Mesh.visible);
    }
  }

  hideClueMesh(id: 'clue_ticket_a04' | 'clue_note_b07' | 'note_manifest_hint'): void {
    if (id === 'clue_ticket_a04' && this.clueA04Mesh) {
      this.clueA04Mesh.visible = false;
      this.interaction.setEnabled('clue_ticket_a04', false);
    }
    if (id === 'clue_note_b07' && this.clueB07Mesh) {
      this.clueB07Mesh.visible = false;
      this.interaction.setEnabled('clue_note_b07', false);
    }
    if (id === 'note_manifest_hint' && this.noteManifestMesh) {
      this.noteManifestMesh.visible = false;
    }
  }

  setBusClock(timeText: string, subText: string): void {
    if (!this.clockFaceMat) return;
    const oldMap = this.clockFaceMat.map;
    this.clockFaceMat.map = createDigitalClockTexture(timeText, subText);
    this.clockFaceMat.needsUpdate = true;
    oldMap?.dispose();
  }

  setCabinBlackout(blackout: boolean): void {
    this.blackoutActive = blackout;
    if (this.ceilingMainMat) {
      this.ceilingMainMat.color.setRGB(
        blackout ? 0.02 : 0.84,
        blackout ? 0.02 : 0.96,
        blackout ? 0.03 : 1.06
      );
    }
    for (const fill of this.ambientFillLights) {
      fill.intensity = blackout ? 0.0 : 0.72;
    }
    if (this.frontRedLight) this.frontRedLight.intensity = blackout ? 0.08 : 0.55;
    if (this.rearRedLight) this.rearRedLight.intensity = blackout ? 0.08 : 0.92;
    for (const lamp of this.readingLamps.values()) {
      if (lamp.light) lamp.light.intensity = blackout || !lamp.on ? 0 : 2.1;
      if (lamp.coneMat) lamp.coneMat.uniforms.uIntensity.value = blackout || !lamp.on ? 0 : 0.2;
      lamp.bulbMat.emissiveIntensity = blackout || !lamp.on ? 0.02 : 2.1;
    }
  }

  setEntryDoorOpen(open: boolean): void {
    this.entryDoorOpenTarget = open;
    this.interaction.setEnabled('bus_exit_to_reststop', open);
  }

  triggerBerth13Apparition(durationSec = 1.6): void {
    this.berth13ApparitionTimer = durationSec;
    if (this.berth13EyesGroup) this.berth13EyesGroup.visible = true;
  }

  setCurtainOpen(id: string, open: boolean): void {
    const state = this.curtains.get(id);
    if (!state) return;
    state.isOpen = open;
  }

  syncCollectedItems(): void {
    if (this.ticketMesh && SaveSystem.hasCollectedItem('item_ticket')) {
      this.ticketMesh.visible = false;
      this.interaction.setEnabled('item_ticket', false);
    }
    if (this.leafletMesh && SaveSystem.hasCollectedItem('note_bus_leaflet')) {
      this.leafletMesh.visible = false;
      this.interaction.setEnabled('note_bus_leaflet', false);
    }
    if (this.noteManifestMesh && SaveSystem.hasCollectedItem('note_manifest_hint')) {
      this.noteManifestMesh.visible = false;
    }
    if (this.clueA04Mesh && SaveSystem.hasCollectedItem('note_clue_a04')) {
      this.clueA04Mesh.visible = false;
      this.interaction.setEnabled('clue_ticket_a04', false);
    }
    if (this.clueB07Mesh && SaveSystem.hasCollectedItem('note_clue_rules')) {
      this.clueB07Mesh.visible = false;
      this.interaction.setEnabled('clue_note_b07', false);
    }
    if (this.relicLetterMesh && SaveSystem.hasCollectedItem('relic_letter')) {
      this.relicLetterMesh.visible = false;
      this.interaction.setEnabled('ch4_relic_letter', false);
    }
    if (this.relicWatchMesh && SaveSystem.hasCollectedItem('relic_pocket_watch')) {
      this.relicWatchMesh.visible = false;
      this.interaction.setEnabled('ch4_relic_watch', false);
    }
    if (this.oldNewspaperMesh && SaveSystem.hasCollectedItem('note_old_newspaper')) {
      this.oldNewspaperMesh.visible = false;
      this.interaction.setEnabled('ch4_old_newspaper', false);
    }
    if (this.emergencyHammerGroup && SaveSystem.hasCollectedItem('item_emergency_hammer')) {
      this.emergencyHammerGroup.visible = false;
      this.interaction.setEnabled('emergency_hammer', false);
    }
  }

  private buildPhase5Assets(metalMat: THREE.MeshStandardMaterial): void {
    // 1. 6 motionless seated passenger silhouettes revealed in Ch4/Ch5
    const pGroup = new THREE.Group();
    pGroup.visible = false;
    const pMat = new THREE.MeshStandardMaterial({
      color: 0x0c1018,
      roughness: 0.88,
      transparent: true,
      opacity: 1.0
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0x62666e,
      roughness: 0.72,
      transparent: true,
      opacity: 1.0
    });
    this.passengerMat = pMat;
    const seatCoords: Array<[number, number, number]> = [
      [-0.78, 0.38, 1.85], [-0.78, 0.38, -0.35], [-0.78, 0.38, -2.55],
      [0.78, 0.38, 1.85], [0.78, 0.38, -0.35], [0.78, 0.38, -2.55]
    ];
    for (const [sx, sy, sz] of seatCoords) {
      const fig = new THREE.Group();
      fig.position.set(sx, sy, sz);
      fig.rotation.y = sx < 0 ? Math.PI * 0.42 : -Math.PI * 0.42;
      const torso = new THREE.Mesh(this.finalizeGeometry(new THREE.CapsuleGeometry(0.15, 0.38, 5, 8)), pMat);
      torso.position.y = 0.36;
      const head = new THREE.Mesh(this.finalizeGeometry(new THREE.SphereGeometry(0.11, 10, 8)), headMat);
      head.position.set(0, 0.76, 0.04);
      head.rotation.x = 0.25;
      fig.add(torso, head);
      pGroup.add(fig);
    }
    this.root.add(pGroup);
    this.ch4PassengersGroup = pGroup;

    // 2. Relic 4/5: Unfinished letter on Berth A05 lower edge
    const letterGroup = new THREE.Group();
    letterGroup.position.set(-0.68, 0.44, -2.35);
    const letterPaper = new THREE.Mesh(
      this.finalizeGeometry(new THREE.BoxGeometry(0.24, 0.012, 0.18)),
      new THREE.MeshStandardMaterial({
        color: 0xdccfa8,
        emissive: 0x52462e,
        emissiveIntensity: 0.72,
        roughness: 0.85
      })
    );
    letterPaper.rotation.y = 0.28;
    letterGroup.add(letterPaper);
    letterGroup.visible = false;
    this.root.add(letterGroup);
    this.relicLetterMesh = letterGroup;

    this.interaction.register({
      id: 'ch4_relic_letter',
      scene: 'bus',
      mesh: letterGroup,
      label: 'Lá thư viết dở (Di vật 4/5)',
      actionHint: 'Nhặt di vật 4/5',
      maxDistance: 2.35,
      enabled: false,
      onInteract: () => this.callbacks.onStoryInteract('ch4_relic_letter')
    });

    // 3. Relic 5/5: Cracked brass pocket watch frozen at 02:47 on Berth B09
    const watchAsset = this.assetManager.loadOrFallback(
      'relic_watch',
      'broken_pocket_watch.glb',
      () => {
        const wg = new THREE.Group();
        const brassMat = new THREE.MeshStandardMaterial({
          color: 0xd2a84c,
          emissive: 0x594218,
          emissiveIntensity: 0.85,
          roughness: 0.28,
          metalness: 0.88
        });
        const body = new THREE.Mesh(this.finalizeGeometry(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 16)), brassMat);
        const dial = new THREE.Mesh(
          this.finalizeGeometry(new THREE.CircleGeometry(0.044, 16)),
          new THREE.MeshBasicMaterial({ color: 0xe8dfc6 })
        );
        dial.rotation.x = -Math.PI / 2;
        dial.position.y = 0.011;
        wg.add(body, dial);
        return wg;
      },
      { targetSize: new THREE.Vector3(0.11, 0.04, 0.11) }
    );
    watchAsset.object.position.set(0.68, 0.44, -0.25);
    watchAsset.object.visible = false;
    this.root.add(watchAsset.object);
    this.relicWatchMesh = watchAsset.object;

    this.interaction.register({
      id: 'ch4_relic_watch',
      scene: 'bus',
      mesh: watchAsset.object,
      label: 'Đồng hồ bỏ túi (Di vật 5/5)',
      actionHint: 'Nhặt di vật 5/5',
      maxDistance: 2.35,
      enabled: false,
      onInteract: () => this.callbacks.onStoryInteract('ch4_relic_watch')
    });

    // 4. Old Newspaper (14/07 -> passcode 1407) tucked under front-left seat A01
    const newsCanvas = document.createElement('canvas');
    newsCanvas.width = 256;
    newsCanvas.height = 192;
    const nctx = newsCanvas.getContext('2d')!;
    nctx.fillStyle = '#c8bfa6';
    nctx.fillRect(0, 0, 256, 192);
    nctx.fillStyle = '#1e2026';
    nctx.fillRect(10, 10, 236, 28);
    nctx.fillStyle = '#f2ece0';
    nctx.font = 'bold 16px serif';
    nctx.textAlign = 'center';
    nctx.fillText('TAI NẠN ĐÈO ĐÊM', 128, 30);
    nctx.strokeStyle = '#c92a2a';
    nctx.lineWidth = 5;
    nctx.beginPath();
    nctx.arc(178, 114, 38, 0, Math.PI * 2);
    nctx.stroke();
    nctx.fillStyle = '#9c1c20';
    nctx.font = 'bold 28px monospace';
    nctx.fillText('14/07', 178, 124);
    nctx.fillStyle = '#333';
    nctx.font = 'bold 22px monospace';
    nctx.fillText('02:47', 68, 122);
    const newsTex = new THREE.CanvasTexture(newsCanvas);
    newsTex.colorSpace = THREE.SRGBColorSpace;

    const newsMesh = new THREE.Mesh(
      this.finalizeGeometry(new THREE.PlaneGeometry(0.38, 0.28)),
      new THREE.MeshStandardMaterial({
        map: newsTex,
        emissiveMap: newsTex,
        emissive: 0x3b3528,
        emissiveIntensity: 0.48,
        roughness: 0.9,
        side: THREE.DoubleSide
      })
    );
    newsMesh.rotation.x = -Math.PI / 2;
    newsMesh.rotation.z = 0.25;
    newsMesh.position.set(-0.56, 0.06, 2.38);
    newsMesh.visible = false;
    this.root.add(newsMesh);
    this.oldNewspaperMesh = newsMesh;

    this.interaction.register({
      id: 'ch4_old_newspaper',
      scene: 'bus',
      mesh: newsMesh,
      label: 'Tờ báo cũ ngày 14/07',
      actionHint: 'Đọc mật mã',
      maxDistance: 2.35,
      enabled: false,
      onInteract: () => this.callbacks.onStoryInteract('ch4_old_newspaper')
    });

    // 5. Cockpit partition 4-digit security keypad panel
    const kpGroup = new THREE.Group();
    kpGroup.position.set(0.52, 1.34, 4.29);
    const kpBox = new THREE.Mesh(
      this.finalizeGeometry(new THREE.BoxGeometry(0.16, 0.24, 0.04)),
      new THREE.MeshStandardMaterial({ color: 0x222834, roughness: 0.42, metalness: 0.72 })
    );
    this.keypadLedMat = new THREE.MeshStandardMaterial({
      color: 0xff2e44,
      emissive: 0xff1e33,
      emissiveIntensity: 2.8,
      roughness: 0.2
    });
    const kpLed = new THREE.Mesh(this.finalizeGeometry(new THREE.BoxGeometry(0.1, 0.04, 0.015)), this.keypadLedMat);
    kpLed.position.set(0, 0.07, -0.022);
    kpGroup.add(kpBox, kpLed);
    kpGroup.visible = false;
    this.root.add(kpGroup);
    this.cockpitKeypadGroup = kpGroup;

    this.interaction.register({
      id: 'cockpit_keypad',
      scene: 'bus',
      mesh: kpBox,
      label: 'Bảng khóa buồng lái (4 số)',
      actionHint: 'Nhập mật mã',
      maxDistance: 2.25,
      enabled: false,
      onInteract: () => this.callbacks.onStoryInteract('cockpit_keypad')
    });

    // 6. Dashboard pocket watch placement slot (True Ending trigger in Ch5)
    const slotGroup = new THREE.Group();
    slotGroup.position.set(0.02, 1.0, 5.45);
    this.dashboardSlotRingMat = new THREE.MeshBasicMaterial({
      color: 0xffd07a,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(this.finalizeGeometry(new THREE.RingGeometry(0.07, 0.095, 22)), this.dashboardSlotRingMat);
    ring.rotation.x = -Math.PI / 2;
    slotGroup.add(ring);

    const previewWatch = new THREE.Mesh(
      this.finalizeGeometry(new THREE.CylinderGeometry(0.055, 0.055, 0.022, 16)),
      new THREE.MeshStandardMaterial({
        color: 0xe6be5c,
        emissive: 0x997024,
        emissiveIntensity: 1.4,
        roughness: 0.25,
        metalness: 0.9
      })
    );
    previewWatch.position.y = 0.015;
    previewWatch.visible = false;
    slotGroup.add(previewWatch);
    this.dashboardWatchPreview = previewWatch;
    this.root.add(slotGroup);

    this.interaction.register({
      id: 'cockpit_dashboard_slot',
      scene: 'bus',
      mesh: ring,
      label: 'Vị trí taplo buồng lái',
      actionHint: 'Đặt đồng hồ (Cần 5/5 di vật)',
      maxDistance: 2.4,
      enabled: false,
      onInteract: () => this.callbacks.onStoryInteract('cockpit_dashboard_slot')
    });

    // 7. Emergency Exit Window on right-front bay (Normal Ending trigger with red hammer)
    const exitTexCanvas = document.createElement('canvas');
    exitTexCanvas.width = 256;
    exitTexCanvas.height = 96;
    const ectx = exitTexCanvas.getContext('2d')!;
    ectx.fillStyle = '#8e1b24';
    ectx.fillRect(0, 0, 256, 96);
    ectx.strokeStyle = '#ffd8a8';
    ectx.lineWidth = 4;
    ectx.strokeRect(6, 6, 244, 84);
    ectx.fillStyle = '#fff5e6';
    ectx.font = 'bold 20px sans-serif';
    ectx.textAlign = 'center';
    ectx.fillText('LỐI THOÁT HIỂM', 128, 42);
    ectx.font = 'bold 15px sans-serif';
    ectx.fillStyle = '#ffd8a8';
    ectx.fillText('DÙNG BÚA ĐỎ ĐẬP KÍNH', 128, 70);
    const exitTex = new THREE.CanvasTexture(exitTexCanvas);
    exitTex.colorSpace = THREE.SRGBColorSpace;

    const exitDecal = new THREE.Mesh(
      this.finalizeGeometry(new THREE.PlaneGeometry(0.68, 0.25)),
      new THREE.MeshStandardMaterial({
        map: exitTex,
        emissiveMap: exitTex,
        emissive: 0xcc2b36,
        emissiveIntensity: 0.9,
        roughness: 0.4,
        side: THREE.DoubleSide
      })
    );
    exitDecal.position.set(1.24, 1.44, 3.05);
    exitDecal.rotation.y = -Math.PI / 2;
    exitDecal.visible = false;
    this.root.add(exitDecal);
    this.exitWindowDecal = exitDecal;

    const shatterMesh = new THREE.Mesh(
      this.finalizeGeometry(new THREE.PlaneGeometry(1.18, 0.88)),
      new THREE.MeshBasicMaterial({
        color: 0xdbeeff,
        transparent: true,
        opacity: 0.42,
        wireframe: true,
        side: THREE.DoubleSide
      })
    );
    shatterMesh.position.set(1.25, 1.44, 3.05);
    shatterMesh.rotation.y = -Math.PI / 2;
    shatterMesh.visible = false;
    this.root.add(shatterMesh);
    this.shatteredGlassMesh = shatterMesh;

    this.interaction.register({
      id: 'emergency_exit_window',
      scene: 'bus',
      mesh: exitDecal,
      label: 'Cửa kính thoát hiểm',
      actionHint: 'Đập kính bằng búa đỏ',
      maxDistance: 2.45,
      enabled: false,
      onInteract: () => this.callbacks.onStoryInteract('emergency_exit_window')
    });

    // 8. Exterior Curve Hazard Warning Sign + Fog Wall ahead of windshield (Ch4/Ch5)
    const hazGroup = new THREE.Group();
    hazGroup.visible = false;
    for (let i = 0; i < 4; i++) {
      const aMat = new THREE.MeshBasicMaterial({ color: 0xff5a22 });
      this.hazardArrowMats.push(aMat);
      const board = new THREE.Mesh(this.finalizeGeometry(new THREE.BoxGeometry(0.62, 0.48, 0.08)), aMat);
      board.position.set(-1.6 + i * 1.1, 1.35, 12.2 + i * 1.4);
      const pole = new THREE.Mesh(this.finalizeGeometry(new THREE.CylinderGeometry(0.04, 0.04, 1.3, 6)), metalMat);
      pole.position.set(board.position.x, 0.65, board.position.z);
      hazGroup.add(board, pole);
    }
    const thickMist = new THREE.Mesh(
      this.finalizeGeometry(new THREE.PlaneGeometry(24, 10)),
      new THREE.MeshBasicMaterial({ color: 0xd0d8e0, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false })
    );
    thickMist.position.set(0, 3.2, 16.5);
    hazGroup.add(thickMist);
    this.root.add(hazGroup);
    this.hazardGroup = hazGroup;

    // 9. True Ending Dawn Sun + Rising Golden Motes + Peaceful Rural Bus Stop
    const sun = new THREE.DirectionalLight(0xffcf86, 0.0);
    sun.position.set(0, 5.5, 22);
    this.root.add(sun);
    this.dawnSunLight = sun;

    const moteCount = 140;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 2.1;
      motePos[i * 3 + 1] = 0.2 + Math.random() * 2.2;
      motePos[i * 3 + 2] = -3.8 + Math.random() * 9.0;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    this.finalizeGeometry(moteGeo);
    const moteMat = new THREE.PointsMaterial({
      color: 0xffdd94,
      size: 0.065,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    motes.frustumCulled = false;
    motes.visible = false;
    this.root.add(motes);
    this.dawnMotesPoints = motes;
    this.dawnMotesMat = moteMat;

    const station = new THREE.Group();
    station.visible = false;
    const groundWarm = new THREE.Mesh(
      this.finalizeGeometry(new THREE.PlaneGeometry(40, 28)),
      new THREE.MeshStandardMaterial({ color: 0x5c6848, roughness: 0.9, side: THREE.DoubleSide })
    );
    groundWarm.rotation.x = -Math.PI / 2;
    groundWarm.position.set(0, -0.05, 19);
    station.add(groundWarm);

    const shelterRoof = new THREE.Mesh(
      this.finalizeGeometry(new THREE.BoxGeometry(5.2, 0.2, 2.6)),
      new THREE.MeshStandardMaterial({ color: 0x82553a, roughness: 0.72 })
    );
    shelterRoof.position.set(3.2, 2.8, 17.5);
    station.add(shelterRoof);
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 256;
    signCanvas.height = 80;
    const sctx = signCanvas.getContext('2d')!;
    sctx.fillStyle = '#fff3d6';
    sctx.fillRect(0, 0, 256, 80);
    sctx.strokeStyle = '#9c5a20';
    sctx.lineWidth = 6;
    sctx.strokeRect(4, 4, 248, 72);
    sctx.fillStyle = '#3a2410';
    sctx.font = 'bold 26px sans-serif';
    sctx.textAlign = 'center';
    sctx.fillText('BẾN QUÊ • BÌNH MINH', 128, 49);
    const stationSign = new THREE.Mesh(
      this.finalizeGeometry(new THREE.PlaneGeometry(3.4, 0.95)),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(signCanvas), side: THREE.DoubleSide })
    );
    stationSign.position.set(3.2, 2.35, 16.2);
    stationSign.rotation.y = Math.PI;
    station.add(stationSign);

    const sunOrb = new THREE.Mesh(
      this.finalizeGeometry(new THREE.CircleGeometry(3.6, 24)),
      new THREE.MeshBasicMaterial({ color: 0xffe49e, fog: false })
    );
    sunOrb.position.set(0, 4.2, 34);
    station.add(sunOrb);
    this.root.add(station);
    this.dawnStationGroup = station;

    // 10. Normal Ending standalone 05:00 misty empty highway roadside scene
    const roadside = new THREE.Group();
    roadside.visible = false;
    const rRoad = new THREE.Mesh(
      this.finalizeGeometry(new THREE.PlaneGeometry(14, 90)),
      new THREE.MeshStandardMaterial({ color: 0x383f47, roughness: 0.72, side: THREE.DoubleSide })
    );
    rRoad.rotation.x = -Math.PI / 2;
    rRoad.position.set(0, 0, 18);
    roadside.add(rRoad);
    const rLineMat = new THREE.MeshBasicMaterial({ color: 0xc8c0a2 });
    for (let i = 0; i < 10; i++) {
      const dash = new THREE.Mesh(this.finalizeGeometry(new THREE.PlaneGeometry(0.18, 2.4)), rLineMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.015, i * 6.0);
      roadside.add(dash);
    }
    const mileCanvas = document.createElement('canvas');
    mileCanvas.width = 192;
    mileCanvas.height = 128;
    const mctx = mileCanvas.getContext('2d')!;
    mctx.fillStyle = '#d4d0c5';
    mctx.fillRect(0, 0, 192, 128);
    mctx.fillStyle = '#9c2222';
    mctx.fillRect(0, 0, 192, 32);
    mctx.fillStyle = '#fff';
    mctx.font = 'bold 20px sans-serif';
    mctx.textAlign = 'center';
    mctx.fillText('QUỐC LỘ 1A', 96, 23);
    mctx.fillStyle = '#1d222b';
    mctx.font = 'bold 28px monospace';
    mctx.fillText('05:00', 96, 86);
    const milePost = new THREE.Mesh(
      this.finalizeGeometry(new THREE.BoxGeometry(0.75, 0.9, 0.22)),
      new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(mileCanvas), roughness: 0.8 })
    );
    milePost.position.set(2.4, 0.45, 5.4);
    milePost.rotation.y = -0.35;
    roadside.add(milePost);
    const rHemi = new THREE.HemisphereLight(0xb8c8d8, 0x3b4240, 1.35);
    roadside.add(rHemi);
    const treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x262928, roughness: 0.95 });
    const treeLeafMat = new THREE.MeshStandardMaterial({ color: 0x2c3b36, roughness: 0.95 });
    for (const [tx, tz] of [[-5.5, 8], [-6.2, 18], [5.8, 12], [6.4, 24], [-5.2, 28]]) {
      const tr = new THREE.Mesh(this.finalizeGeometry(new THREE.CylinderGeometry(0.18, 0.26, 4.4, 6)), treeTrunkMat);
      tr.position.set(tx, 2.2, tz);
      const cn = new THREE.Mesh(this.finalizeGeometry(new THREE.ConeGeometry(2.0, 4.2, 7)), treeLeafMat);
      cn.position.set(tx, 5.1, tz);
      roadside.add(tr, cn);
    }
    this.root.add(roadside);
    this.roadsideGroup = roadside;

    // 11. Bad Ending walking new passenger silhouette
    const np = new THREE.Group();
    np.visible = false;
    np.position.set(0.05, 0, 3.8);
    const npMat = new THREE.MeshStandardMaterial({ color: 0x161d28, roughness: 0.8 });
    const npTorso = new THREE.Mesh(this.finalizeGeometry(new THREE.CapsuleGeometry(0.18, 0.62, 6, 8)), npMat);
    npTorso.position.y = 1.08;
    const npHead = new THREE.Mesh(this.finalizeGeometry(new THREE.SphereGeometry(0.13, 12, 10)), npMat);
    npHead.position.y = 1.62;
    const npBag = new THREE.Mesh(this.finalizeGeometry(new THREE.BoxGeometry(0.28, 0.34, 0.18)), npMat);
    npBag.position.set(0, 1.12, -0.2);
    np.add(npTorso, npHead, npBag);
    this.root.add(np);
    this.newPassengerGroup = np;
  }

  isClimaxMode(): boolean {
    return this.climaxMode;
  }

  setClimaxMode(active: boolean): void {
    this.climaxMode = active;
    if (this.driverGroup) this.driverGroup.visible = !active;
    if (this.ch4PassengersGroup) this.ch4PassengersGroup.visible = active;
    if (this.hazardGroup) this.hazardGroup.visible = active;
    if (this.frontRedLight) this.frontRedLight.intensity = active ? 2.4 : 0.55;
    if (this.rearRedLight) this.rearRedLight.intensity = active ? 2.8 : 0.92;
    if (this.hemiLight) this.hemiLight.intensity = active ? 0.14 : 0.09;

    // Crack every berth curtain half-open to reveal seated silhouettes
    if (active) {
      for (const st of this.curtains.values()) {
        st.isOpen = true;
      }
      for (const sc of this.staticCurtains) {
        sc.group.position.z = THREE.MathUtils.lerp(sc.closedZ, sc.openZ, 0.44);
        sc.mesh.scale.x = 0.62;
      }
    }
  }

  setChapter4PropsVisible(visible: boolean): void {
    if (this.relicLetterMesh) {
      const show = visible && !SaveSystem.hasCollectedItem('relic_letter');
      this.relicLetterMesh.visible = show;
      this.interaction.setEnabled('ch4_relic_letter', show);
    }
    if (this.relicWatchMesh) {
      const show = visible && !SaveSystem.hasCollectedItem('relic_pocket_watch');
      this.relicWatchMesh.visible = show;
      this.interaction.setEnabled('ch4_relic_watch', show);
    }
    if (this.oldNewspaperMesh) {
      const show = visible && !SaveSystem.hasCollectedItem('note_old_newspaper');
      this.oldNewspaperMesh.visible = show;
      this.interaction.setEnabled('ch4_old_newspaper', show);
    }
    if (this.cockpitKeypadGroup) {
      this.cockpitKeypadGroup.visible = visible;
      this.interaction.setEnabled('cockpit_keypad', visible && !this.cockpitDoorOpenTarget);
    }
    if (this.exitWindowDecal) {
      this.exitWindowDecal.visible = visible;
      this.interaction.setEnabled('emergency_exit_window', visible);
    }
    if (this.emergencyHammerGroup && visible && !SaveSystem.hasCollectedItem('item_emergency_hammer')) {
      this.emergencyHammerGroup.visible = true;
      this.interaction.setEnabled('emergency_hammer', true);
    }
  }

  setEmergencyHammerCollected(collected: boolean): void {
    if (this.emergencyHammerGroup) this.emergencyHammerGroup.visible = !collected;
    this.interaction.setEnabled('emergency_hammer', !collected);
  }

  setCockpitDoorUnlocked(unlocked: boolean): void {
    this.cockpitDoorOpenTarget = unlocked;
    if (this.keypadLedMat) {
      this.keypadLedMat.color.setHex(unlocked ? 0x38e58d : 0xff2e44);
      this.keypadLedMat.emissive.setHex(unlocked ? 0x18cc6d : 0xff1e33);
    }
    this.interaction.setEnabled('cockpit_keypad', this.climaxMode && !unlocked);
    this.interaction.setEnabled('cockpit_dashboard_slot', unlocked);
    this.interaction.setEnabled('cockpit_door', !unlocked);

    // Expand bus walkable bounds smoothly into driver cockpit once unlocked
    this.collision.setWalkableBounds(
      {
        minX: -0.48,
        maxX: 0.48,
        minZ: -4.06,
        maxZ: unlocked ? 5.18 : 4.06
      },
      'bus'
    );
  }

  setDashboardWatchPlaced(placed: boolean): void {
    if (this.dashboardWatchPreview) this.dashboardWatchPreview.visible = placed;
    if (this.dashboardSlotRingMat) this.dashboardSlotRingMat.opacity = placed ? 0.15 : 0.72;
  }

  setWindowShattered(shattered: boolean): void {
    if (this.shatteredGlassMesh) this.shatteredGlassMesh.visible = shattered;
  }

  setDawnProgress(t: number): void {
    const p = Math.max(0, Math.min(1, t));
    this.dawnProgress = p;
    for (const mat of this.rainMaterials) {
      if (mat.uniforms.uDawnMix) mat.uniforms.uDawnMix.value = p;
    }
    if (this.dawnSunLight) this.dawnSunLight.intensity = p * 3.8;
    if (this.hemiLight) {
      this.hemiLight.color.setHex(0xffe0b0).lerp(new THREE.Color(0x0e1824), 1 - p);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.14, 1.45, p);
    }
    if (this.frontBeamLight) this.frontBeamLight.intensity = THREE.MathUtils.lerp(3.8, 0.2, p);
    if (this.dawnMotesPoints && this.dawnMotesMat) {
      this.dawnMotesPoints.visible = p > 0.05;
      this.dawnMotesMat.opacity = Math.min(0.85, p * 1.1);
    }
    if (this.dawnStationGroup) {
      this.dawnStationGroup.visible = p > 0.18;
    }
    if (this.hazardGroup && p > 0.12) {
      this.hazardGroup.visible = false;
    }
    if (this.ch4PassengersGroup && this.passengerMat) {
      const fade = Math.max(0, 1 - p * 1.4);
      this.passengerMat.opacity = fade;
      this.ch4PassengersGroup.visible = fade > 0.03;
    }
    if (this.ceilingMainMat && p > 0.02) {
      this.ceilingMainMat.color.setRGB(
        THREE.MathUtils.lerp(0.84, 1.15, p),
        THREE.MathUtils.lerp(0.96, 1.02, p),
        THREE.MathUtils.lerp(1.06, 0.82, p)
      );
    }
  }

  setRoadsideCutsceneMode(active: boolean): void {
    if (!this.roadsideGroup) return;
    if (active) {
      this.hiddenForRoadside.clear();
      for (const child of this.root.children) {
        if (child === this.roadsideGroup) continue;
        if (child.visible) {
          this.hiddenForRoadside.add(child);
          child.visible = false;
        }
      }
      this.roadsideGroup.visible = true;
    } else {
      this.roadsideGroup.visible = false;
      for (const child of this.hiddenForRoadside) {
        child.visible = true;
      }
      this.hiddenForRoadside.clear();
    }
  }

  setBadEndingLoopState(active: boolean, passengerProgress: number): void {
    this.badEndingLoopActive = active;
    if (this.newPassengerGroup) {
      this.newPassengerGroup.visible = active;
      this.newPassengerGroup.position.z = THREE.MathUtils.lerp(3.8, 1.35, Math.max(0, Math.min(1, passengerProgress)));
      this.newPassengerGroup.position.y = active ? Math.abs(Math.sin(passengerProgress * Math.PI * 6)) * 0.035 : 0;
    }
    if (this.curtain13Pivot) {
      this.curtain13Pivot.position.x = active ? -0.52 : -0.28;
    }
    if (active) {
      this.setClimaxMode(false);
      this.setDawnProgress(0);
      this.setBusMoving(false);
      this.setBusClock('23:30', 'BẾN XE • CHỜ XUẤT BẾN');
    }
  }

  updateShadowQuality(shadowMapSize: number): void {
    this.shadowMapSize = shadowMapSize;
    for (const light of this.shadowLights) {
      if (light === this.streetlightsLeft[0]) {
        light.castShadow = this.shadowMapSize >= 1024;
      }
      if (light.castShadow) {
        const pointShadowSize = Math.min(this.shadowMapSize, 512);
        light.shadow.mapSize.set(pointShadowSize, pointShadowSize);
        light.shadow.map?.dispose();
        light.shadow.map = null;
      }
    }
  }

  update(dt: number): void {
    this.elapsed += dt;

    for (const mat of this.rainMaterials) {
      mat.uniforms.uTime.value = this.elapsed;
    }
    for (const mat of this.volumetricMaterials) {
      mat.uniforms.uTime.value = this.elapsed;
    }

    const moving = this.busMoving;
    const speedMult = this.climaxMode ? 1.85 : 1.0;
    if (this.roadTexture && moving) {
      this.roadTexture.offset.y = (this.roadTexture.offset.y + dt * 2.4 * speedMult) % 1;
    }
    if (moving) {
      for (const post of this.guardrailPosts) {
        post.position.z -= dt * 15.5 * speedMult;
        if (post.position.z < -12) post.position.z += 30.4;
      }
    }

    const lampSpeed = moving ? 11.5 * speedMult : 0;
    let leftProx = 0;
    let rightProx = 0;

    if (this.streetlightsLeft[0]) {
      const l = this.streetlightsLeft[0];
      if (moving) {
        l.position.z -= dt * lampSpeed;
        if (l.position.z < -12) l.position.z = 13.5;
      } else {
        l.position.z = THREE.MathUtils.lerp(l.position.z, 2.2, dt * 1.4);
      }
      leftProx = Math.max(0, 1 - Math.abs(l.position.z - 0.3) / 6.2);
      l.intensity = moving ? 9.2 * (0.28 + leftProx * 0.92) : 1.6;

      if (this.windowShaftLeft && this.windowShaftLeftMat) {
        this.windowShaftLeft.position.z = THREE.MathUtils.clamp(l.position.z, -4.2, 4.2);
        this.windowShaftLeftMat.uniforms.uIntensity.value = moving ? leftProx * 0.21 : 0.03;
      }
    }

    if (this.streetlightsRight[0]) {
      const r = this.streetlightsRight[0];
      if (moving) {
        r.position.z -= dt * lampSpeed;
        if (r.position.z < -12) r.position.z = 13.5;
      } else {
        r.position.z = THREE.MathUtils.lerp(r.position.z, -2.5, dt * 1.4);
      }
      rightProx = Math.max(0, 1 - Math.abs(r.position.z - 0.3) / 6.2);
      r.intensity = moving ? 8.2 * (0.28 + rightProx * 0.92) : 1.0;

      if (this.windowShaftRight && this.windowShaftRightMat) {
        this.windowShaftRight.position.z = THREE.MathUtils.clamp(r.position.z, -4.2, 4.2);
        this.windowShaftRightMat.uniforms.uIntensity.value = moving ? rightProx * 0.19 : 0.025;
      }
    }

    for (const mat of this.rainMaterials) {
      mat.uniforms.uStreetlightLeft.value = leftProx;
      mat.uniforms.uStreetlightRight.value = rightProx;
    }

    const wiperFreq = moving ? 2.3 : 1.5;
    const sweep = Math.sin(this.elapsed * wiperFreq) * 0.66 - 0.2;
    this.wipers.forEach((w, idx) => {
      w.rotation.z = idx === 0 ? sweep : sweep * 0.96 + 0.08;
    });
    if (this.frontRainMat) {
      this.frontRainMat.uniforms.uWiperAngle.value = sweep;
    }

    if (this.steeringWheel) {
      this.steeringWheel.rotation.z = moving ? Math.sin(this.elapsed * 0.85) * 0.065 : 0;
    }

    const swayMult = moving ? 1.0 : 0.14;
    for (const item of this.swayItems) {
      item.obj.rotation.x = Math.sin(this.elapsed * item.speed + item.phase) * item.ampX * swayMult;
      item.obj.rotation.z = Math.cos(this.elapsed * (item.speed * 0.92) + item.phase) * item.ampZ * swayMult;
    }

    for (const state of this.curtains.values()) {
      const target = state.isOpen ? 1 : 0;
      state.progress = THREE.MathUtils.lerp(state.progress, target, Math.min(1, dt * 7.5));
      state.group.position.z = THREE.MathUtils.lerp(state.closedZ, state.openZ, state.progress);
      state.mesh.scale.x = THREE.MathUtils.lerp(1.0, 0.26, state.progress);
      state.tieStrap.visible = state.progress > 0.55;
      state.group.rotation.z =
        Math.sin(this.elapsed * 1.9 + state.phase) * (state.isOpen ? 0.01 : 0.022) * swayMult;
    }

    // Subtle aged fluorescent rear diffuser flicker, Ch4 red climax flicker & Berth 13 pulse
    if (this.ceilingFlickerMat) {
      if (this.blackoutActive) {
        this.ceilingFlickerMat.color.setRGB(0.02, 0.02, 0.03);
      } else if (this.climaxMode && this.dawnProgress < 0.15) {
        const f = Math.sin(this.elapsed * 18.0) > 0.35 ? 1.05 : 0.34;
        this.ceilingFlickerMat.color.setRGB(1.18 * f, 0.18 * f, 0.22 * f);
        if (this.ceilingMainMat) this.ceilingMainMat.color.setRGB(0.95 * f, 0.16 * f, 0.2 * f);
      } else if (this.dawnProgress < 0.05) {
        const f = Math.sin(this.elapsed * 23.0) * Math.sin(this.elapsed * 4.3) > 0.84 ? 0.52 : 0.92;
        this.ceilingFlickerMat.color.setRGB(0.84 * f, 0.96 * f, 1.06 * f);
      }
    }
    if (this.cockpitDoorMesh) {
      const targetCp = this.cockpitDoorOpenTarget ? 1 : 0;
      this.cockpitDoorProgress = THREE.MathUtils.lerp(this.cockpitDoorProgress, targetCp, Math.min(1, dt * 4.5));
      this.cockpitDoorMesh.position.x = THREE.MathUtils.lerp(0, -0.78, this.cockpitDoorProgress);
    }
    if (this.hazardGroup && this.hazardGroup.visible) {
      const flash = Math.sin(this.elapsed * 9.5) > 0 ? 1.0 : 0.25;
      this.hazardArrowMats.forEach((m, idx) => {
        m.color.setRGB(flash * (idx % 2 === 0 ? 1.0 : 0.9), flash * 0.32, 0.08);
      });
    }
    if (this.dawnMotesPoints && this.dawnMotesPoints.visible) {
      const pos = this.dawnMotesPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let ny = pos.getY(i) + dt * 0.24;
        if (ny > 2.4) ny = 0.2;
        pos.setY(i, ny);
      }
      pos.needsUpdate = true;
    }
    if (this.badEndingLoopActive && this.curtain13Pivot) {
      this.curtain13Pivot.position.x = -0.52;
    }
    if (this.berth13PlaqueMat) {
      const glitch = Math.sin(this.elapsed * 17) * Math.sin(this.elapsed * 3.1) > 0.72 ? 0.4 : 1.75;
      this.berth13PlaqueMat.emissiveIntensity = glitch;
    }
    if (this.ambientFillLights[0] && !this.blackoutActive) {
      this.ambientFillLights[0].intensity = 0.68 + Math.sin(this.elapsed * 4.5) * 0.06;
    }

    // Chapter 1 B08 reading lamp gentle beacon so player spots berth B08 effortlessly
    if (this.b08BeaconActive && !this.blackoutActive) {
      const b08 = this.readingLamps.get('lamp_b08');
      if (b08) {
        const pulse = 0.55 + Math.abs(Math.sin(this.elapsed * 3.6)) * 0.65;
        if (b08.light) b08.light.intensity = 2.1 * pulse;
        if (b08.coneMat) b08.coneMat.uniforms.uIntensity.value = 0.16 + 0.14 * pulse;
        b08.bulbMat.emissiveIntensity = 1.6 + pulse * 1.1;
      }
    }

    // Conductor idle breathing & gentle gaze toward player
    if (this.conductorGroup && this.conductorGroup.visible) {
      this.conductorGroup.position.y = Math.sin(this.elapsed * 1.8) * 0.012;
      if (this.conductorHead) {
        const dx = this.playerRefPos.x - this.conductorGroup.position.x;
        const dz = this.playerRefPos.z - this.conductorGroup.position.z;
        const targetAngle = Math.atan2(dx, dz) - this.conductorGroup.rotation.y;
        this.conductorHead.rotation.y = THREE.MathUtils.clamp(targetAngle, -0.75, 0.75);
      }
    }

    // Vintage suitcase knock vibration & hinged lid open animation
    if (this.suitcaseGroup && this.suitcaseGroup.visible) {
      this.suitcaseShake = THREE.MathUtils.lerp(this.suitcaseShake, 0, Math.min(1, dt * 8.0));
      this.suitcaseGroup.position.x = -0.21 + (Math.random() - 0.5) * this.suitcaseShake;
      this.suitcaseGroup.position.y = Math.abs(Math.sin(this.elapsed * 42)) * this.suitcaseShake * 0.4;
    }
    if (this.suitcaseLidPivot) {
      const targetLid = this.suitcaseUnlocked ? 1 : 0;
      this.suitcaseOpenProgress = THREE.MathUtils.lerp(this.suitcaseOpenProgress, targetLid, Math.min(1, dt * 5.0));
      this.suitcaseLidPivot.rotation.x = -this.suitcaseOpenProgress * 1.85;
    }

    // Pneumatic front entry door slide open at 02:15 AM
    if (this.entryDoorMesh) {
      const targetDoor = this.entryDoorOpenTarget ? 1 : 0;
      this.entryDoorProgress = THREE.MathUtils.lerp(this.entryDoorProgress, targetDoor, Math.min(1, dt * 2.2));
      this.entryDoorMesh.position.z = THREE.MathUtils.lerp(4.8, 5.65, this.entryDoorProgress);
      this.entryDoorMesh.position.x = THREE.MathUtils.lerp(1.27, 1.38, this.entryDoorProgress);
    }

    // Berth 13 brief curtain peek apparition
    if (this.berth13ApparitionTimer > 0) {
      this.berth13ApparitionTimer -= dt;
      if (this.curtain13Pivot) this.curtain13Pivot.position.x = -0.58;
      if (this.berth13EyesGroup) this.berth13EyesGroup.visible = true;
      if (this.berth13ApparitionTimer <= 0) {
        if (this.curtain13Pivot) this.curtain13Pivot.position.x = -0.28;
        if (this.berth13EyesGroup) this.berth13EyesGroup.visible = false;
      }
    }

    this.crtUpdateTimer -= dt;
    if (this.crtUpdateTimer <= 0) {
      this.crtUpdateTimer = 0.09;
      this.drawCrtFrame(this.elapsed);
    }
  }

  private drawCrtFrame(t: number): void {
    const ctx = this.crtCtx;
    const w = this.crtCanvas.width;
    const h = this.crtCanvas.height;

    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y += 4) {
      const v = Math.floor(18 + Math.random() * 105);
      ctx.fillStyle = `rgb(${v}, ${v + 10}, ${v + 30})`;
      ctx.fillRect(0, y, w, 2);
    }

    const showGlitch = Math.sin(t * 1.4) > 0.76;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (showGlitch) {
      ctx.font = 'bold 26px monospace';
      ctx.fillStyle = 'rgba(235, 52, 66, 0.92)';
      ctx.fillText('QUAY ĐẦU LẠI', w / 2 + (Math.random() - 0.5) * 8, h / 2);
    } else {
      ctx.font = 'bold 20px monospace';
      ctx.fillStyle = 'rgba(162, 190, 212, 0.68)';
      ctx.fillText('NO SIGNAL • 23:30', w / 2, h / 2);
    }

    this.crtTexture.needsUpdate = true;
  }
}
