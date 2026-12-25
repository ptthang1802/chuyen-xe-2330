import * as THREE from 'three';
import type { AssetManager } from '../engine/AssetManager';
import {
  createBrushedMetalPBR,
  createCabinWallGrimePBR,
  createDigitalClockTexture,
  createMoldyTilePBR,
  createWetConcretePBR
} from '../engine/ProceduralTextures';
import { createVolumetricCone } from '../engine/VolumetricLightShader';
import type { CollisionSystem } from '../systems/CollisionSystem';
import type { InteractionSystem } from '../systems/InteractionSystem';

export interface RestStopSceneCallbacks {
  onStoryInteract: (id: string) => void;
  onDoorSound?: (open: boolean) => void;
}

interface StallDoorState {
  id: string;
  pivot: THREE.Group;
  open: boolean;
  angle: number;
  zMin: number;
  zMax: number;
  closedCollider: THREE.Box3;
}

function finalizeGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createSignTexture(
  line1: string,
  line2: string,
  bgColor: string,
  fgColor: string,
  accentColor: string
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);

  // Grime streaks for wet abandoned mood
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let i = 0; i < 18; i++) {
    ctx.fillRect(i * 30 + (i % 3) * 7, 0, 8 + (i % 4) * 5, 42 + (i % 5) * 16);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = fgColor;
  ctx.font = 'bold 34px "Segoe UI", sans-serif';
  ctx.fillText(line1, 256, 58);
  ctx.fillStyle = accentColor;
  ctx.font = 'bold 20px "Segoe UI", sans-serif';
  ctx.fillText(line2, 256, 94);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCorrugatedBumpTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  for (let x = 0; x < 128; x++) {
    const v = Math.round(128 + Math.sin((x / 128) * Math.PI * 16) * 90);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 1, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 4);
  tex.needsUpdate = true;
  return tex;
}

export class RestStopScene {
  readonly root = new THREE.Group();
  private powerRestored = false;
  private staffDoorUnlocked = false;
  private staffDoorOpen = false;
  private staffDoorAngle = 0;

  private staffDoorPivot = new THREE.Group();
  private staffDoorCollider = new THREE.Box3();
  private breakerLever = new THREE.Group();
  private breakerLedMat!: THREE.MeshStandardMaterial;

  private stallDoors: StallDoorState[] = [];
  private restroomLights: THREE.PointLight[] = [];
  private restroomTubeMats: THREE.MeshStandardMaterial[] = [];
  private lampLights: THREE.PointLight[] = [];
  private lampCones: THREE.ShaderMaterial[] = [];
  private headlightCones: THREE.ShaderMaterial[] = [];
  private rainMaterial!: THREE.ShaderMaterial;

  // Interactive quest prop references for toggling visibility on pickup
  private driverCapMesh!: THREE.Object3D;
  private staffKeyMesh!: THREE.Object3D;
  private silverRingMesh!: THREE.Object3D;
  private logbookMesh!: THREE.Object3D;
  private engineKeyMesh!: THREE.Object3D;
  private doorBeaconMat!: THREE.MeshStandardMaterial;

  constructor(
    private collision: CollisionSystem,
    private interaction: InteractionSystem,
    private assetManager: AssetManager,
    private callbacks: RestStopSceneCallbacks
  ) {
    this.root.name = 'rest_stop_scene_root';
    this.collision.clearColliders('rest_stop');
    this.collision.setWalkableBounds(
      { minX: -14.4, maxX: 14.4, minZ: -13.4, maxZ: 14.6 },
      'rest_stop'
    );

    this.buildLighting();
    this.buildGroundAndPerimeter();
    this.buildParkedBus();
    this.buildSnackShopAndStaffRoom();
    this.buildRestroomBuilding();
    this.buildBreakerBox();
    this.buildRainStreaks();

    // Anti-black-patch guarantee: compute bounds & disable frustum culling on structural meshes
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.LineSegments).isLineSegments) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
        mesh.frustumCulled = false;
      }
    });
  }

  private addWallBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    collide = true
  ): THREE.Mesh {
    const geo = finalizeGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    this.root.add(mesh);
    if (collide) {
      this.collision.addBox(
        new THREE.Box3(
          new THREE.Vector3(x - w * 0.5, y - h * 0.5, z - d * 0.5),
          new THREE.Vector3(x + w * 0.5, y + h * 0.5, z + d * 0.5)
        ),
        'rest_stop'
      );
    }
    return mesh;
  }

  private buildLighting(): void {
    // Low cold rainy night ambient + directional moon haze for silhouette legibility
    const hemi = new THREE.HemisphereLight(0x283e5e, 0x0c1118, 0.52);
    this.root.add(hemi);

    const moon = new THREE.DirectionalLight(0x5272a8, 0.34);
    moon.position.set(-14, 18, 12);
    moon.castShadow = false;
    this.root.add(moon);
  }

  private buildGroundAndPerimeter(): void {
    const asphaltPBR = createWetConcretePBR(6, 6);
    const asphaltMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b424d,
      map: asphaltPBR.map,
      normalMap: asphaltPBR.normalMap,
      roughnessMap: asphaltPBR.roughnessMap,
      roughness: 0.36,
      metalness: 0.14,
      clearcoat: 0.48,
      clearcoatRoughness: 0.24,
      side: THREE.DoubleSide
    });

    const groundGeo = finalizeGeo(new THREE.PlaneGeometry(34, 34));
    const ground = new THREE.Mesh(groundGeo, asphaltMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, 0.6);
    ground.receiveShadow = true;
    this.root.add(ground);

    // Subtle puddle reflection sheets near parking lot lamps
    const puddleMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b121c,
      roughness: 0.08,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide
    });
    const puddleCoords = [
      { x: -3.2, z: 5.4, rx: 2.3, rz: 1.4 },
      { x: 4.8, z: 7.4, rx: 2.6, rz: 1.6 },
      { x: 1.4, z: -0.6, rx: 1.2, rz: 2.1 },
      { x: -2.2, z: -10.9, rx: 2.2, rz: 1.2 }
    ];
    for (const p of puddleCoords) {
      const pGeo = finalizeGeo(new THREE.CircleGeometry(1, 20));
      const pMesh = new THREE.Mesh(pGeo, puddleMat);
      pMesh.rotation.x = -Math.PI / 2;
      pMesh.position.set(p.x, 0.012, p.z);
      pMesh.scale.set(p.rx, p.rz, 1);
      this.root.add(pMesh);
    }

    // Two gooseneck sodium streetlamps illuminating parking lot
    this.buildStreetLamp(-8.2, 5.6, 0.5);
    this.buildStreetLamp(8.4, 5.8, -0.5);

    // Mid-lot concrete cover island (clear of all AI waypoints!)
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x454a52,
      map: asphaltPBR.map,
      roughness: 0.85,
      side: THREE.DoubleSide
    });
    this.addWallBox(-1.4, 0.48, 6.9, 2.5, 0.96, 1.1, concreteMat, true);
    // Low rusted sign on island
    const islandPoleMat = new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.6, metalness: 0.7 });
    const post = new THREE.Mesh(finalizeGeo(new THREE.CylinderGeometry(0.05, 0.05, 1.45, 8)), islandPoleMat);
    post.position.set(-1.4, 1.2, 6.9);
    this.root.add(post);

    // Perimeter concrete barriers
    const barrierMat = new THREE.MeshStandardMaterial({
      color: 0x3b3f47,
      roughness: 0.88,
      metalness: 0.05,
      side: THREE.DoubleSide
    });
    this.addWallBox(0, 0.52, -13.6, 29.0, 1.04, 0.5, barrierMat, true);
    this.addWallBox(-14.6, 0.52, 0.6, 0.5, 1.04, 29.0, barrierMat, true);
    this.addWallBox(14.6, 0.52, 0.6, 0.5, 1.04, 29.0, barrierMat, true);
    this.addWallBox(0, 0.52, 14.8, 29.0, 1.04, 0.5, barrierMat, true);

    // Dark hillside tree silhouettes framing the outer mist
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x161414, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x0d1614, roughness: 0.95, side: THREE.DoubleSide });
    const treePositions = [
      [-15.5, -14.5], [-9.2, -15.2], [-2.5, -15.4], [5.4, -15.1], [12.4, -14.8],
      [-16.2, -4.5], [-16.0, 6.2], [16.0, -5.2], [16.2, 4.8], [15.4, 12.6]
    ];
    for (let i = 0; i < treePositions.length; i++) {
      const [tx, tz] = treePositions[i];
      const h = 4.6 + (i % 3) * 1.4;
      const trunk = new THREE.Mesh(finalizeGeo(new THREE.CylinderGeometry(0.18, 0.28, h, 7)), trunkMat);
      trunk.position.set(tx, h * 0.5, tz);
      this.root.add(trunk);
      const canopy = new THREE.Mesh(finalizeGeo(new THREE.ConeGeometry(2.1 + (i % 2) * 0.5, 4.2, 7)), leafMat);
      canopy.position.set(tx, h + 0.8, tz);
      this.root.add(canopy);
    }
  }

  private buildStreetLamp(x: number, z: number, armDirX: number): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.52, metalness: 0.78 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffb866,
      emissive: 0xff8c2b,
      emissiveIntensity: 3.1,
      roughness: 0.2
    });

    const pole = new THREE.Mesh(finalizeGeo(new THREE.CylinderGeometry(0.08, 0.12, 5.6, 10)), poleMat);
    pole.position.set(x, 2.8, z);
    this.root.add(pole);

    const arm = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(1.15, 0.09, 0.09)), poleMat);
    arm.position.set(x + armDirX * 0.55, 5.55, z);
    this.root.add(arm);

    const headX = x + armDirX * 1.05;
    const bulb = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(0.46, 0.1, 0.26)), bulbMat);
    bulb.position.set(headX, 5.44, z);
    this.root.add(bulb);

    const pLight = new THREE.PointLight(0xff9b40, 14.5, 19.5, 1.5);
    pLight.position.set(headX, 5.2, z);
    pLight.castShadow = false;
    this.root.add(pLight);
    this.lampLights.push(pLight);

    const cone = createVolumetricCone(0.18, 3.6, 5.4, 0xff9b40, 0.18, 1.75, 1.9, 18);
    cone.mesh.position.set(headX, 5.4, z);
    this.root.add(cone.mesh);
    this.lampCones.push(cone.material);

    this.collision.addBox(
      new THREE.Box3(new THREE.Vector3(x - 0.18, 0, z - 0.18), new THREE.Vector3(x + 0.18, 4.0, z + 0.18)),
      'rest_stop'
    );
  }

  private buildParkedBus(): void {
    const busGroup = new THREE.Group();
    // Parked at (-1.8, 0, 12.2) facing +X so headlights slash across the misty lot
    busGroup.position.set(-1.8, 0, 12.2);

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e2c42,
      roughness: 0.34,
      metalness: 0.42,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
      side: THREE.DoubleSide
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f141d, roughness: 0.7, metalness: 0.35 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x13202e,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide
    });

    const body = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(10.0, 2.55, 2.48)), bodyMat);
    body.position.set(0, 1.85, 0);
    busGroup.add(body);

    const roof = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(9.6, 0.28, 2.32)), trimMat);
    roof.position.set(0, 3.22, 0);
    busGroup.add(roof);

    // Side & windshield glass
    const windshield = new THREE.Mesh(finalizeGeo(new THREE.PlaneGeometry(2.26, 1.38)), glassMat);
    windshield.position.set(5.02, 2.1, 0);
    windshield.rotation.y = Math.PI / 2;
    busGroup.add(windshield);

    const sideWin = new THREE.Mesh(finalizeGeo(new THREE.PlaneGeometry(8.2, 0.92)), glassMat);
    sideWin.position.set(-0.3, 2.25, -1.255);
    sideWin.rotation.y = Math.PI;
    busGroup.add(sideWin);

    // Destination LED ("02:15")
    const ledTex = createDigitalClockTexture('02:15', 'KM 47');
    const ledMat = new THREE.MeshStandardMaterial({
      map: ledTex,
      emissiveMap: ledTex,
      emissive: 0xff4455,
      emissiveIntensity: 2.2,
      roughness: 0.2
    });
    const ledBoard = new THREE.Mesh(finalizeGeo(new THREE.PlaneGeometry(1.18, 0.32)), ledMat);
    ledBoard.position.set(5.03, 2.86, 0);
    ledBoard.rotation.y = Math.PI / 2;
    busGroup.add(ledBoard);

    // Wheels
    const wheelGeo = finalizeGeo(new THREE.CylinderGeometry(0.48, 0.48, 0.34, 16));
    wheelGeo.rotateX(Math.PI / 2);
    const wheelCoords = [
      [-3.1, 0.48, -1.16], [3.0, 0.48, -1.16],
      [-3.1, 0.48, 1.16], [3.0, 0.48, 1.16]
    ];
    for (const [wx, wy, wz] of wheelCoords) {
      const w = new THREE.Mesh(wheelGeo, trimMat);
      w.position.set(wx, wy, wz);
      busGroup.add(w);
    }

    // Twin headlights casting unmistakable beacon beams through the night fog
    const hlBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: 0xffdca0,
      emissiveIntensity: 4.0
    });
    for (const hz of [-0.82, 0.82]) {
      const hl = new THREE.Mesh(finalizeGeo(new THREE.CircleGeometry(0.16, 12)), hlBulbMat);
      hl.position.set(5.03, 1.05, hz);
      hl.rotation.y = Math.PI / 2;
      busGroup.add(hl);

      const spot = new THREE.SpotLight(0xffe1b0, 12.0, 22.0, Math.PI / 5.2, 0.65, 1.35);
      spot.position.set(5.1, 1.05, hz);
      spot.target.position.set(16.0, 0.4, hz * 1.4);
      spot.castShadow = false;
      busGroup.add(spot, spot.target);

      const cone = createVolumetricCone(0.15, 2.35, 12.5, 0xffe4b8, 0.22, 1.65, 1.85, 18);
      cone.mesh.position.set(5.08, 1.05, hz);
      cone.mesh.rotation.z = Math.PI / 2; // Point -Y toward +X
      busGroup.add(cone.mesh);
      this.headlightCones.push(cone.material);
    }

    // Red tail lamps
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2233, emissive: 0xff1122, emissiveIntensity: 3.0 });
    for (const tz of [-0.85, 0.85]) {
      const tail = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(0.08, 0.16, 0.34)), tailMat);
      tail.position.set(-5.02, 1.15, tz);
      busGroup.add(tail);
    }

    // Illuminated front passenger doorway facing the parking lot (-Z local => world Z=10.95)
    this.doorBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xffd28a,
      emissive: 0xff9f40,
      emissiveIntensity: 2.2,
      roughness: 0.35,
      side: THREE.DoubleSide
    });
    const doorGroup = new THREE.Group();
    doorGroup.position.set(4.9, 1.05, -1.32); // World approx (3.1, 1.05, 10.88)
    const doorFrame = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(0.92, 2.02, 0.18)), trimMat);
    const doorGlow = new THREE.Mesh(finalizeGeo(new THREE.PlaneGeometry(0.76, 1.86)), this.doorBeaconMat);
    doorGlow.position.set(0, 0, -0.11);
    doorGlow.rotation.y = Math.PI;
    doorGroup.add(doorFrame, doorGlow);

    const doorLight = new THREE.PointLight(0xffb45c, 4.8, 7.5, 1.6);
    doorLight.position.set(0, 0.4, -0.7);
    doorGroup.add(doorLight);
    busGroup.add(doorGroup);

    this.root.add(busGroup);

    // Collision box for parked bus exterior
    this.collision.addBox(
      new THREE.Box3(new THREE.Vector3(-6.9, 0, 10.9), new THREE.Vector3(3.35, 3.2, 13.5)),
      'rest_stop'
    );

    this.interaction.register({
      id: 'rest_bus_door',
      scene: 'rest_stop',
      mesh: doorGroup,
      label: 'Cửa xe khách 23:30',
      actionHint: 'Đóng cửa & rời trạm',
      maxDistance: 2.8,
      enabled: true,
      onInteract: () => this.callbacks.onStoryInteract('rest_bus_door')
    });
  }

  private buildSnackShopAndStaffRoom(): void {
    const wallPBR = createCabinWallGrimePBR(2, 1);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x62676e,
      map: wallPBR.map,
      normalMap: wallPBR.normalMap,
      roughnessMap: wallPBR.roughnessMap,
      roughness: 0.86,
      side: THREE.DoubleSide
    });
    const floorPBR = createMoldyTilePBR(4, 4);
    const shopFloorMat = new THREE.MeshStandardMaterial({
      color: 0x5c6066,
      map: floorPBR.map,
      normalMap: floorPBR.normalMap,
      roughness: 0.56,
      side: THREE.DoubleSide
    });
    const tinMat = new THREE.MeshStandardMaterial({
      color: 0x394452,
      bumpMap: createCorrugatedBumpTexture(),
      bumpScale: 0.08,
      roughness: 0.48,
      metalness: 0.68,
      side: THREE.DoubleSide
    });

    // Concrete slab inside snack shop + staff room
    const slab = new THREE.Mesh(finalizeGeo(new THREE.PlaneGeometry(9.8, 12.1)), shopFloorMat);
    slab.rotation.x = -Math.PI / 2;
    slab.position.set(-4.65, 0.02, -3.5);
    this.root.add(slab);

    // Roof spanning Snack Shop + Staff Room
    const roof = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(10.3, 0.14, 12.6)), tinMat);
    roof.position.set(-4.65, 3.05, -3.5);
    roof.rotation.x = 0.03;
    this.root.add(roof);

    // Exterior walls
    // West full wall (-9.5)
    this.addWallBox(-9.5, 1.5, -3.5, 0.24, 3.0, 12.0, wallMat, true);
    // North back wall (-9.5)
    this.addWallBox(-4.65, 1.5, -9.5, 9.7, 3.0, 0.24, wallMat, true);
    // East wall (+0.2): solid along staff room (-9.5..-1.2), OPEN south (-1.2..+2.5) for wide breezeway exit
    this.addWallBox(0.2, 1.5, -5.35, 0.24, 3.0, 8.3, wallMat, true);

    // Front support pillars along Z=+2.5 (wide open entrance!)
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3c4047, roughness: 0.78 });
    this.addWallBox(-9.35, 1.5, 2.38, 0.28, 3.0, 0.28, pillarMat, true);
    this.addWallBox(-4.6, 1.5, 2.38, 0.24, 3.0, 0.24, pillarMat, true);
    this.addWallBox(0.1, 1.5, 2.38, 0.28, 3.0, 0.28, pillarMat, true);

    // Signboard overhead
    const signTex = createSignTexture('TRẠM DỪNG CHÂN KM 47', 'CƠM PHỞ • NƯỚC GIẢI KHÁT • 24/24', '#16242b', '#e6d8b5', '#ff9f43');
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: 0xffb366,
      emissiveIntensity: 0.42,
      roughness: 0.55,
      side: THREE.DoubleSide
    });
    const signBoard = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(6.8, 1.12, 0.14)), signMat);
    signBoard.position.set(-4.65, 3.45, 2.48);
    this.root.add(signBoard);

    // Dim warm shop bulb
    const shopLight = new THREE.PointLight(0xffb466, 4.2, 11.0, 1.7);
    shopLight.position.set(-4.2, 2.6, 0.2);
    shopLight.castShadow = false;
    this.root.add(shopLight);

    // Foggy beverage fridge
    const fridgeMat = new THREE.MeshStandardMaterial({
      color: 0x8bb6c9,
      emissive: 0x4b7e96,
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.2
    });
    const fridgeBody = this.addWallBox(-2.2, 1.0, -3.02, 0.95, 2.0, 0.68, new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.5 }), true);
    const fridgeDoor = new THREE.Mesh(finalizeGeo(new THREE.PlaneGeometry(0.78, 1.56)), fridgeMat);
    fridgeDoor.position.set(-2.2, 1.08, -2.67);
    this.root.add(fridgeDoor);
    void fridgeBody;

    // L-Counter creating HideZone #1 behind/underneath (X: -7.8..-4.8, Z: -1.4)
    const counterMat = new THREE.MeshStandardMaterial({ color: 0x4c3a2c, roughness: 0.78, side: THREE.DoubleSide });
    this.addWallBox(-6.3, 0.52, -1.4, 3.0, 1.04, 0.56, counterMat, true);
    // Low side flap on East edge leaving clear entry from West edge (-8.6..-7.8)
    this.addWallBox(-4.8, 0.52, -2.15, 0.16, 1.04, 1.35, counterMat, true);
    // Countertop overhang giving cozy crouching cover
    const overhang = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(3.2, 0.08, 0.86)), new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.6 }));
    overhang.position.set(-6.3, 1.06, -1.45);
    this.root.add(overhang);

    // Overturned blue/red plastic tables & stools
    this.buildPlasticTableSet(-2.6, 0.0, 0.1, 0x1d4e89);
    this.buildPlasticTableSet(-7.8, 0.0, 0.9, 0x8f242c, true);

    // Dividing wall between Snack Shop and Staff Room (Z = -3.5) with 1.45m doorway centered at X = -6.5
    // Doorway span: X = -7.225 .. -5.775
    this.addWallBox(-8.36, 1.5, -3.5, 2.28, 3.0, 0.24, wallMat, true); // -9.5..-7.22
    this.addWallBox(-2.79, 1.5, -3.5, 5.98, 3.0, 0.24, wallMat, true); // -5.78..+0.2
    this.addWallBox(-6.5, 2.58, -3.5, 1.46, 0.84, 0.24, wallMat, false); // lintel

    // Locked Staff Room wooden door (ch3_staff_door)
    const doorWoodMat = new THREE.MeshStandardMaterial({ color: 0x453024, roughness: 0.72, side: THREE.DoubleSide });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x9aa2ad, roughness: 0.3, metalness: 0.85 });
    this.staffDoorPivot.position.set(-7.22, 0, -3.5);
    const doorLeaf = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(1.42, 2.14, 0.08)), doorWoodMat);
    doorLeaf.position.set(0.71, 1.07, 0);
    const knob = new THREE.Mesh(finalizeGeo(new THREE.SphereGeometry(0.055, 10, 8)), metalMat);
    knob.position.set(1.24, 1.02, 0.07);
    const knobBack = knob.clone();
    knobBack.position.z = -0.07;
    this.staffDoorPivot.add(doorLeaf, knob, knobBack);
    this.root.add(this.staffDoorPivot);

    this.staffDoorCollider = new THREE.Box3(
      new THREE.Vector3(-7.22, 0, -3.62),
      new THREE.Vector3(-5.78, 2.2, -3.38)
    );
    this.collision.addBox(this.staffDoorCollider, 'rest_stop');

    this.interaction.register({
      id: 'ch3_staff_door',
      scene: 'rest_stop',
      mesh: doorLeaf,
      label: 'Cửa phòng nhân viên (Đang khóa)',
      actionHint: 'Cần chìa khóa phòng nhân viên',
      maxDistance: 2.35,
      enabled: true,
      onInteract: () => this.callbacks.onStoryInteract('ch3_staff_door')
    });

    // Staff Room interior furnishings
    const deskMat = new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.78 });
    this.addWallBox(-3.2, 0.4, -7.8, 1.7, 0.8, 0.82, deskMat, true);
    const lampShade = new THREE.Mesh(
      finalizeGeo(new THREE.ConeGeometry(0.18, 0.16, 12)),
      new THREE.MeshStandardMaterial({ color: 0x206a4a, emissive: 0x1e8055, emissiveIntensity: 1.5, roughness: 0.3 })
    );
    lampShade.position.set(-2.65, 1.12, -7.9);
    this.root.add(lampShade);
    const deskLight = new THREE.PointLight(0x88e8b0, 3.8, 8.0, 1.7);
    deskLight.position.set(-2.65, 1.0, -7.7);
    deskLight.castShadow = false;
    this.root.add(deskLight);

    // Wall clock stuck at 02:47
    const clockTex = createDigitalClockTexture('02:47', 'K.M 47');
    const clockMesh = new THREE.Mesh(
      finalizeGeo(new THREE.PlaneGeometry(0.68, 0.28)),
      new THREE.MeshStandardMaterial({ map: clockTex, emissiveMap: clockTex, emissive: 0xff3b4e, emissiveIntensity: 1.4 })
    );
    clockMesh.position.set(-3.2, 2.05, -9.36);
    this.root.add(clockMesh);

    // Quest prop: Night Logbook on desk
    const logGroup = new THREE.Group();
    logGroup.position.set(-3.2, 0.82, -7.75);
    const bookMesh = new THREE.Mesh(
      finalizeGeo(new THREE.BoxGeometry(0.32, 0.06, 0.24)),
      new THREE.MeshStandardMaterial({ color: 0x2d201c, roughness: 0.72 })
    );
    const pages = new THREE.Mesh(
      finalizeGeo(new THREE.BoxGeometry(0.28, 0.035, 0.2)),
      new THREE.MeshStandardMaterial({ color: 0xc8be9e, roughness: 0.9 })
    );
    pages.position.y = 0.025;
    logGroup.add(bookMesh, pages);
    this.root.add(logGroup);
    this.logbookMesh = logGroup;

    this.interaction.register({
      id: 'ch3_night_logbook',
      scene: 'rest_stop',
      mesh: logGroup,
      label: 'Sổ trực đêm Km 47',
      actionHint: 'Đọc sổ trực đêm',
      maxDistance: 2.2,
      enabled: true,
      onInteract: () => this.callbacks.onStoryInteract('ch3_night_logbook')
    });

    // Metal locker cabinet holding spare engine key
    this.addWallBox(-8.6, 0.95, -7.2, 0.85, 1.9, 1.2, new THREE.MeshStandardMaterial({ color: 0x3a434c, roughness: 0.55, metalness: 0.5 }), true);

    const engineKeyGroup = new THREE.Group();
    engineKeyGroup.position.set(-3.7, 0.84, -7.75);
    const keyRing = new THREE.Mesh(finalizeGeo(new THREE.TorusGeometry(0.055, 0.012, 8, 14)), metalMat);
    keyRing.rotation.x = Math.PI / 2;
    const keyTag = new THREE.Mesh(
      finalizeGeo(new THREE.BoxGeometry(0.11, 0.016, 0.055)),
      new THREE.MeshStandardMaterial({ color: 0xa8242e, emissive: 0x4f0e14, emissiveIntensity: 0.8, roughness: 0.4 })
    );
    keyTag.position.set(0.08, 0.01, 0);
    engineKeyGroup.add(keyRing, keyTag);
    this.root.add(engineKeyGroup);
    this.engineKeyMesh = engineKeyGroup;

    this.interaction.register({
      id: 'ch3_engine_key',
      scene: 'rest_stop',
      mesh: engineKeyGroup,
      label: 'Chìa khóa dự phòng khoang máy',
      actionHint: 'Lấy chìa khóa',
      maxDistance: 2.25,
      enabled: true,
      onInteract: () => this.callbacks.onStoryInteract('ch3_engine_key')
    });

    // Quest prop: Driver's cap near snack shop entrance
    const capGroup = new THREE.Group();
    capGroup.position.set(-1.6, 0.04, 1.3);
    const capMat = new THREE.MeshStandardMaterial({ color: 0x22334b, roughness: 0.65 });
    const dome = new THREE.Mesh(finalizeGeo(new THREE.SphereGeometry(0.14, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)), capMat);
    const brim = new THREE.Mesh(finalizeGeo(new THREE.CylinderGeometry(0.15, 0.16, 0.02, 12)), capMat);
    brim.position.set(0.09, 0.01, 0);
    brim.scale.set(1.25, 1, 0.82);
    const capNote = new THREE.Mesh(
      finalizeGeo(new THREE.PlaneGeometry(0.2, 0.14)),
      new THREE.MeshStandardMaterial({ color: 0xd8cdb0, emissive: 0x3b3526, emissiveIntensity: 0.35, side: THREE.DoubleSide })
    );
    capNote.rotation.x = -Math.PI / 2;
    capNote.position.set(0.26, 0.008, 0.08);
    capGroup.add(dome, brim, capNote);
    this.root.add(capGroup);
    this.driverCapMesh = capGroup;

    this.interaction.register({
      id: 'ch3_driver_cap',
      scene: 'rest_stop',
      mesh: capGroup,
      label: 'Mũ tài xế & mẩu giấy',
      actionHint: 'Kiểm tra dấu vết',
      maxDistance: 2.4,
      enabled: true,
      onInteract: () => this.callbacks.onStoryInteract('ch3_driver_cap')
    });
  }

  private buildPlasticTableSet(x: number, y: number, z: number, colorHex: number, tipped = false): void {
    const loaded = this.assetManager.loadOrFallback(
      'reststop_table',
      'plastic_table.glb',
      () => {
        const g = new THREE.Group();
        const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.42, metalness: 0.04 });
        const top = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(0.84, 0.05, 0.62)), mat);
        top.position.y = 0.56;
        g.add(top);
        const legGeo = finalizeGeo(new THREE.CylinderGeometry(0.025, 0.02, 0.56, 8));
        for (const lx of [-0.34, 0.34]) {
          for (const lz of [-0.24, 0.24]) {
            const leg = new THREE.Mesh(legGeo, mat);
            leg.position.set(lx, 0.28, lz);
            g.add(leg);
          }
        }
        // Stool
        const stool = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(0.28, 0.32, 0.28)), mat);
        stool.position.set(0.68, 0.16, 0.12);
        if (tipped) {
          stool.rotation.z = Math.PI * 0.46;
          stool.position.y = 0.14;
        }
        g.add(stool);
        return g;
      },
      { targetSize: new THREE.Vector3(1.1, 0.62, 0.8), receiveShadow: true }
    );
    loaded.object.position.set(x, y, z);
    if (tipped) {
      loaded.object.rotation.z = 0.18;
      loaded.object.rotation.y = 0.45;
    }
    this.root.add(loaded.object);
  }

  private buildRestroomBuilding(): void {
    const tilePBR = createMoldyTilePBR(3, 2);
    const tileMat = new THREE.MeshStandardMaterial({
      color: 0x707b78,
      map: tilePBR.map,
      normalMap: tilePBR.normalMap,
      roughnessMap: tilePBR.roughnessMap,
      roughness: 0.46,
      side: THREE.DoubleSide
    });
    const floorPBR = createMoldyTilePBR(4, 4);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x57615e,
      map: floorPBR.map,
      normalMap: floorPBR.normalMap,
      roughness: 0.34,
      side: THREE.DoubleSide
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x2f383f,
      bumpMap: createCorrugatedBumpTexture(),
      bumpScale: 0.06,
      roughness: 0.62,
      side: THREE.DoubleSide
    });

    const floor = new THREE.Mesh(finalizeGeo(new THREE.PlaneGeometry(7.8, 7.8)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(6.35, 0.025, -5.65);
    this.root.add(floor);

    const roof = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(8.1, 0.16, 8.1)), roofMat);
    roof.position.set(6.35, 2.95, -5.65);
    this.root.add(roof);

    // Restroom outer walls: South (-1.8), North (-9.5), East (+10.2)
    this.addWallBox(6.35, 1.48, -1.8, 7.7, 2.96, 0.22, tileMat, true);
    this.addWallBox(6.35, 1.48, -9.5, 7.7, 2.96, 0.22, tileMat, true);
    this.addWallBox(10.2, 1.48, -5.65, 0.22, 2.96, 7.7, tileMat, true);

    // West wall (+2.5) with wide 1.6m doorway centered at Z=-3.5 (span: -4.3 .. -2.7)
    this.addWallBox(2.5, 1.48, -2.25, 0.22, 2.96, 0.9, tileMat, true); // -2.7..-1.8
    this.addWallBox(2.5, 1.48, -6.9, 0.22, 2.96, 5.2, tileMat, true);  // -9.5..-4.3
    this.addWallBox(2.5, 2.55, -3.5, 0.22, 0.82, 1.62, tileMat, false);

    // WC illuminated sign above doorway
    const wcTex = createSignTexture('NHÀ VỆ SINH', 'WC NAM • NỮ', '#132422', '#b8dfd8', '#48c9a8');
    const wcSign = new THREE.Mesh(
      finalizeGeo(new THREE.PlaneGeometry(1.4, 0.42)),
      new THREE.MeshStandardMaterial({ map: wcTex, emissiveMap: wcTex, emissive: 0x3ba890, emissiveIntensity: 0.65, side: THREE.DoubleSide })
    );
    wcSign.position.set(2.36, 2.48, -3.5);
    wcSign.rotation.y = -Math.PI / 2;
    this.root.add(wcSign);

    // Fluorescent ceiling tubes (OFF initially until breaker flipped!)
    const tubeZs = [-3.6, -6.6];
    for (const tz of tubeZs) {
      const tubeMat = new THREE.MeshStandardMaterial({
        color: 0xc2d8d8,
        emissive: 0x98e6dc,
        emissiveIntensity: 0.0,
        roughness: 0.2
      });
      const tube = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(0.12, 0.08, 1.35)), tubeMat);
      tube.position.set(5.4, 2.8, tz);
      this.root.add(tube);
      this.restroomTubeMats.push(tubeMat);

      const light = new THREE.PointLight(0xc2f2ea, 0.0, 12.0, 1.5);
      light.position.set(5.4, 2.55, tz);
      light.castShadow = false;
      this.root.add(light);
      this.restroomLights.push(light);
    }

    // Washbasin + cracked mirror at (4.6, -8.85)
    const basinMat = new THREE.MeshStandardMaterial({ color: 0xb0b8b5, roughness: 0.35, metalness: 0.05 });
    this.addWallBox(4.6, 0.72, -8.85, 1.45, 0.16, 0.56, basinMat, true);
    const mirror = new THREE.Mesh(
      finalizeGeo(new THREE.PlaneGeometry(1.3, 0.92)),
      new THREE.MeshStandardMaterial({ color: 0x5c6f73, roughness: 0.15, metalness: 0.88 })
    );
    mirror.position.set(4.6, 1.48, -9.36);
    this.root.add(mirror);

    // Quest prop: Staff Room Key near washbasin
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xd0a84c, roughness: 0.28, metalness: 0.86 });
    const staffKeyGroup = new THREE.Group();
    staffKeyGroup.position.set(4.2, 0.82, -8.8);
    const skRing = new THREE.Mesh(finalizeGeo(new THREE.TorusGeometry(0.05, 0.012, 8, 14)), metalMat);
    skRing.rotation.x = Math.PI / 2;
    const skShaft = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(0.12, 0.016, 0.022)), metalMat);
    skShaft.position.set(0.08, 0, 0);
    staffKeyGroup.add(skRing, skShaft);
    this.root.add(staffKeyGroup);
    this.staffKeyMesh = staffKeyGroup;

    this.interaction.register({
      id: 'ch3_staff_key',
      scene: 'rest_stop',
      mesh: staffKeyGroup,
      label: 'Chìa khóa phòng nhân viên',
      actionHint: 'Nhặt chìa khóa',
      maxDistance: 2.35,
      enabled: true,
      onInteract: () => this.callbacks.onStoryInteract('ch3_staff_key')
    });

    // Relic 3/5: Silver Ring engraved with 17/11 — 02:47
    const silverMat = new THREE.MeshStandardMaterial({
      color: 0xe6eef7,
      emissive: 0x456080,
      emissiveIntensity: 0.45,
      roughness: 0.18,
      metalness: 0.94
    });
    const ringGroup = new THREE.Group();
    ringGroup.position.set(5.0, 0.83, -8.78);
    const ringMesh = new THREE.Mesh(finalizeGeo(new THREE.TorusGeometry(0.048, 0.014, 10, 18)), silverMat);
    ringMesh.rotation.x = Math.PI / 2.2;
    ringGroup.add(ringMesh);
    this.root.add(ringGroup);
    this.silverRingMesh = ringGroup;

    this.interaction.register({
      id: 'ch3_silver_ring',
      scene: 'rest_stop',
      mesh: ringGroup,
      label: 'Chiếc nhẫn bạc (Di vật)',
      actionHint: 'Nhặt di vật 3/5',
      maxDistance: 2.35,
      enabled: true,
      onInteract: () => this.callbacks.onStoryInteract('ch3_silver_ring')
    });

    // 3 Hideable Toilet Stalls along East wall (X = +7.4 .. +10.0)
    const dividerMat = new THREE.MeshStandardMaterial({ color: 0x404c4e, roughness: 0.58, side: THREE.DoubleSide });
    const stallDoorMat = new THREE.MeshStandardMaterial({ color: 0x2c3b3d, roughness: 0.52, side: THREE.DoubleSide });
    const stallDivZs = [-2.2, -4.4, -6.6, -8.8];
    for (const dz of stallDivZs) {
      this.addWallBox(8.7, 1.08, dz, 2.6, 2.16, 0.12, dividerMat, true);
    }

    for (let i = 0; i < 3; i++) {
      const zMin = stallDivZs[i + 1]; // e.g., -4.4
      const zMax = stallDivZs[i];     // e.g., -2.2
      const zCenter = (zMin + zMax) * 0.5;
      // Short fixed piers on each side of the 1.35m doorway
      this.addWallBox(7.4, 1.08, zMin + 0.21, 0.12, 2.16, 0.42, dividerMat, true);
      this.addWallBox(7.4, 1.08, zMax - 0.21, 0.12, 2.16, 0.42, dividerMat, true);

      // Porcelain toilet fixture at rear East wall
      const bowl = new THREE.Mesh(finalizeGeo(new THREE.CylinderGeometry(0.22, 0.16, 0.44, 10)), basinMat);
      bowl.position.set(9.45, 0.22, zCenter);
      this.root.add(bowl);

      // Hinged stall door (1.35m wide) opening outward slightly into corridor
      const pivot = new THREE.Group();
      pivot.position.set(7.4, 0, zMin + 0.42);
      const leaf = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(0.06, 1.88, 1.34)), stallDoorMat);
      leaf.position.set(0, 1.04, 0.67);
      pivot.add(leaf);
      this.root.add(pivot);

      const closedCollider = new THREE.Box3(
        new THREE.Vector3(7.32, 0, zMin + 0.42),
        new THREE.Vector3(7.48, 2.0, zMax - 0.42)
      );

      const state: StallDoorState = {
        id: `ch3_stall_door_${i + 1}`,
        pivot,
        open: true, // Initially open so players immediately spot hiding spots
        angle: -Math.PI * 0.48,
        zMin,
        zMax,
        closedCollider
      };
      pivot.rotation.y = state.angle;
      this.stallDoors.push(state);

      this.interaction.register({
        id: state.id,
        scene: 'rest_stop',
        mesh: leaf,
        label: `Buồng vệ sinh ${i + 1}`,
        actionHint: 'Đóng cửa để trốn',
        maxDistance: 2.35,
        enabled: true,
        onInteract: () => this.toggleStallDoor(state)
      });
    }
  }

  private toggleStallDoor(stall: StallDoorState): void {
    stall.open = !stall.open;
    this.callbacks.onDoorSound?.(stall.open);
    if (stall.open) {
      this.collision.removeBox(stall.closedCollider, 'rest_stop');
      this.interaction.updateLabel(stall.id, `Buồng vệ sinh`, 'Đóng cửa để trốn');
    } else {
      this.collision.addBox(stall.closedCollider, 'rest_stop');
      this.interaction.updateLabel(stall.id, `Buồng vệ sinh (Đã đóng)`, 'Mở cửa');
    }
  }

  private buildBreakerBox(): void {
    const metalPBR = createBrushedMetalPBR();
    const boxMat = new THREE.MeshStandardMaterial({
      color: 0x3b444f,
      map: metalPBR.map,
      roughness: 0.48,
      metalness: 0.72
    });
    this.breakerLedMat = new THREE.MeshStandardMaterial({
      color: 0xffaa33,
      emissive: 0xff8811,
      emissiveIntensity: 3.2,
      roughness: 0.2
    });

    const loaded = this.assetManager.loadOrFallback(
      'breaker_box',
      'breaker_box.glb',
      () => {
        const g = new THREE.Group();
        const casing = new THREE.Mesh(finalizeGeo(new THREE.BoxGeometry(0.56, 0.76, 0.22)), boxMat);
        const led = new THREE.Mesh(finalizeGeo(new THREE.SphereGeometry(0.036, 10, 8)), this.breakerLedMat);
        led.position.set(0.16, 0.22, -0.12);
        this.breakerLever.position.set(-0.08, 0.0, -0.13);
        const leverArm = new THREE.Mesh(
          finalizeGeo(new THREE.BoxGeometry(0.06, 0.28, 0.06)),
          new THREE.MeshStandardMaterial({ color: 0xcc2b2b, roughness: 0.4 })
        );
        leverArm.position.y = -0.12;
        this.breakerLever.add(leverArm);
        this.breakerLever.rotation.x = 0.55; // OFF (down)
        g.add(casing, led, this.breakerLever);
        return g;
      },
      { targetSize: new THREE.Vector3(0.6, 0.8, 0.25) }
    );
    loaded.object.position.set(-2.2, 1.38, -9.68);
    this.root.add(loaded.object);

    // Subtle amber beacon light so player can spot breaker box along dark rear alley
    const beacon = new THREE.PointLight(0xff9933, 2.8, 6.2, 1.8);
    beacon.position.set(-2.2, 1.5, -10.2);
    beacon.castShadow = false;
    this.root.add(beacon);

    this.interaction.register({
      id: 'ch3_breaker_box',
      scene: 'rest_stop',
      mesh: loaded.object,
      label: 'Hộp cầu dao điện (Đang sập)',
      actionHint: 'Gạt cầu dao bật đèn WC',
      maxDistance: 2.5,
      enabled: true,
      onInteract: () => this.callbacks.onStoryInteract('ch3_breaker_box')
    });
  }

  private buildRainStreaks(): void {
    const count = 820;
    const positions = new Float32Array(count * 6);
    const seeds = new Float32Array(count * 2);

    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 26.0;
      const rz = (Math.random() - 0.5) * 26.0;
      const ry = Math.random() * 9.0;
      const len = 0.42 + Math.random() * 0.34;

      const idx = i * 6;
      positions[idx] = rx;
      positions[idx + 1] = ry;
      positions[idx + 2] = rz;
      positions[idx + 3] = rx;
      positions[idx + 4] = ry - len;
      positions[idx + 5] = rz;

      seeds[i * 2] = 0;
      seeds[i * 2 + 1] = 1;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(seeds, 1));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    // NaN-safe GPU rain streak shader that wraps continuously around player XZ and avoids interior roofs
    this.rainMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPlayerPos: { value: new THREE.Vector3(0, 0, 0) }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uPlayerPos;
        attribute float aEnd;
        varying float vAlpha;

        void main() {
          vec3 p = position;
          float fall = mod(p.y - uTime * 13.5, 9.0);
          p.y = max(fall, 0.0) - aEnd * 0.45;
          p.x = uPlayerPos.x + mod(p.x - uPlayerPos.x + 13.0, 26.0) - 13.0;
          p.z = uPlayerPos.z + mod(p.z - uPlayerPos.z + 13.0, 26.0) - 13.0;

          // Suppress streaks under Snack Shop/Staff Room & Restroom roofs
          bool underShop = (p.x > -9.6 && p.x < 0.3 && p.z > -9.6 && p.z < 2.6 && p.y < 3.15);
          bool underWc = (p.x > 2.4 && p.x < 10.3 && p.z > -9.6 && p.z < -1.7 && p.y < 3.05);
          vAlpha = (underShop || underWc) ? 0.0 : clamp(0.16 + aEnd * 0.14, 0.0, 0.35);

          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          float a = clamp(vAlpha, 0.0, 0.4);
          if (a < 0.01) discard;
          vec3 col = clamp(vec3(0.55, 0.68, 0.85) * a, vec3(0.0), vec3(1.0));
          gl_FragColor = vec4(col, a);
        }
      `
    });

    const lines = new THREE.LineSegments(geo, this.rainMaterial);
    lines.frustumCulled = false;
    lines.renderOrder = 4;
    this.root.add(lines);
  }

  setPowerRestored(restored: boolean): void {
    this.powerRestored = restored;
    this.breakerLever.rotation.x = restored ? -0.55 : 0.55;
    this.breakerLedMat.color.setHex(restored ? 0x38e58d : 0xffaa33);
    this.breakerLedMat.emissive.setHex(restored ? 0x18cc6d : 0xff8811);
    if (restored) {
      this.interaction.setEnabled('ch3_breaker_box', false);
    }
    for (const mat of this.restroomTubeMats) {
      mat.emissiveIntensity = restored ? 2.4 : 0.0;
    }
    for (const light of this.restroomLights) {
      light.intensity = restored ? 8.5 : 0.0;
    }
  }

  unlockStaffDoor(): void {
    if (this.staffDoorUnlocked) return;
    this.staffDoorUnlocked = true;
    this.staffDoorOpen = true;
    this.collision.removeBox(this.staffDoorCollider, 'rest_stop');
    this.interaction.updateLabel('ch3_staff_door', 'Cửa phòng nhân viên', 'Đóng / mở cửa');
    this.interaction.setEnabled('ch3_staff_door', false);
    this.callbacks.onDoorSound?.(true);
  }

  setQuestItemCollected(id: string): void {
    switch (id) {
      case 'ch3_driver_cap':
        this.driverCapMesh.visible = false;
        this.interaction.setEnabled(id, false);
        break;
      case 'ch3_staff_key':
        this.staffKeyMesh.visible = false;
        this.interaction.setEnabled(id, false);
        break;
      case 'ch3_silver_ring':
        this.silverRingMesh.visible = false;
        this.interaction.setEnabled(id, false);
        break;
      case 'ch3_night_logbook':
        this.logbookMesh.visible = false;
        this.interaction.setEnabled(id, false);
        break;
      case 'ch3_engine_key':
        this.engineKeyMesh.visible = false;
        this.interaction.setEnabled(id, false);
        break;
    }
  }

  getHideState(pos: THREE.Vector3, crouching: boolean, flashlightOn: boolean): { hidden: boolean; label: string | null } {
    if (flashlightOn) return { hidden: false, label: null };

    // HideZone #1: Under/behind Snack Shop L-counter while crouching
    if (crouching && pos.x >= -7.7 && pos.x <= -4.9 && pos.z >= -3.3 && pos.z <= -1.45) {
      return { hidden: true, label: 'Gầm quầy nước' };
    }

    // HideZones #2–#4: Inside any restroom stall with its door CLOSED
    if (pos.x >= 7.55 && pos.x <= 10.05) {
      for (const stall of this.stallDoors) {
        if (!stall.open && pos.z >= stall.zMin && pos.z <= stall.zMax) {
          return { hidden: true, label: 'Trong buồng vệ sinh' };
        }
      }
    }

    return { hidden: false, label: null };
  }

  isStaffDoorUnlocked(): boolean {
    return this.staffDoorUnlocked;
  }

  update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    this.rainMaterial.uniforms.uTime.value = elapsed;
    this.rainMaterial.uniforms.uPlayerPos.value.copy(playerPos);

    for (const cone of this.lampCones) cone.uniforms.uTime.value = elapsed;
    for (const cone of this.headlightCones) cone.uniforms.uTime.value = elapsed;

    // Smooth swinging animation for Staff Room door & 3 stall doors
    const targetStaffAngle = this.staffDoorOpen ? Math.PI * 0.56 : 0;
    this.staffDoorAngle = THREE.MathUtils.lerp(this.staffDoorAngle, targetStaffAngle, Math.min(1, dt * 6.5));
    this.staffDoorPivot.rotation.y = this.staffDoorAngle;

    for (const stall of this.stallDoors) {
      const target = stall.open ? -Math.PI * 0.48 : 0;
      stall.angle = THREE.MathUtils.lerp(stall.angle, target, Math.min(1, dt * 7.5));
      stall.pivot.rotation.y = stall.angle;
    }

    // Subtle rain-soaked electrical flicker on sodium streetlamps & restroom tubes
    for (let i = 0; i < this.lampLights.length; i++) {
      const flicker = 0.92 + Math.sin(elapsed * (6.4 + i * 2.1)) * 0.05 + (Math.sin(elapsed * 29.0 + i) > 0.96 ? -0.25 : 0);
      this.lampLights[i].intensity = 14.5 * Math.max(0.45, flicker);
    }

    if (this.powerRestored) {
      const buzzFlicker = Math.sin(elapsed * 37.0) > 0.94 ? 0.35 : 0.95 + Math.sin(elapsed * 14.0) * 0.05;
      for (const light of this.restroomLights) light.intensity = 8.5 * buzzFlicker;
      for (const mat of this.restroomTubeMats) mat.emissiveIntensity = 2.3 * buzzFlicker;
    }

    // Pulse parked bus door light gently as visual waypoint back to safety
    this.doorBeaconMat.emissiveIntensity = 1.9 + Math.sin(elapsed * 3.0) * 0.35;
  }

  dispose(): void {
    this.collision.clearColliders('rest_stop');
    this.interaction.clearScene('rest_stop');

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTex = new Set<THREE.Texture>();

    this.root.traverse((obj) => {
      const renderObj = obj as THREE.Mesh;
      if (renderObj.geometry && !disposedGeos.has(renderObj.geometry)) {
        disposedGeos.add(renderObj.geometry);
        renderObj.geometry.dispose();
      }
      const matProp = renderObj.material;
      if (!matProp) return;
      const mats = Array.isArray(matProp) ? matProp : [matProp];
      for (const m of mats) {
        if (disposedMats.has(m)) continue;
        disposedMats.add(m);
        const std = m as THREE.MeshStandardMaterial;
        for (const tex of [std.map, std.normalMap, std.roughnessMap, std.bumpMap, std.emissiveMap]) {
          if (tex && !disposedTex.has(tex)) {
            disposedTex.add(tex);
            tex.dispose();
          }
        }
        m.dispose();
      }
    });

    this.root.parent?.remove(this.root);
    this.root.clear();
  }
}
