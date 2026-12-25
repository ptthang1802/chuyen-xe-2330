import * as THREE from 'three';
import type { AIAlertState } from '../types/game';
import type { AssetManager } from '../engine/AssetManager';
import type { CollisionSystem } from './CollisionSystem';
import { createVolumetricCone } from '../engine/VolumetricLightShader';

interface WaypointNode {
  x: number;
  z: number;
  neighbors: number[];
}

export interface HideStateInput {
  hidden: boolean;
  label: string | null;
}

export interface ConductorUpdateInput {
  dt: number;
  elapsed: number;
  playerPos: THREE.Vector3;
  playerCrouching: boolean;
  playerSprinting: boolean;
  playerFlashlightOn: boolean;
  hideState: HideStateInput;
  collision: CollisionSystem;
}

export interface ConductorCallbacks {
  onStateChange?: (state: AIAlertState, pos: THREE.Vector3) => void;
  onPlayerCaught: () => void;
}

// 14-node connected graph matching RestStopScene.ts open corridors & alleys (zero wall crossings)
const WAYPOINTS: WaypointNode[] = [
  /* 0: Parking Lot East */        { x: 8.6, z: 6.2, neighbors: [1, 3, 6] },
  /* 1: Parking Lot Center */      { x: 2.2, z: 4.8, neighbors: [0, 2, 4, 6] },
  /* 2: Parking Lot West */        { x: -6.2, z: 6.2, neighbors: [1, 4, 5] },
  /* 3: Bus Front Approach */      { x: 5.4, z: 8.8, neighbors: [0, 1] },
  /* 4: Snack Shop Front */        { x: -2.5, z: 3.4, neighbors: [1, 2, 5, 6] },
  /* 5: West Alley South */        { x: -11.0, z: 2.8, neighbors: [2, 4, 11] },
  /* 6: Breezeway South */         { x: 1.35, z: 1.6, neighbors: [0, 1, 4, 7] },
  /* 7: Breezeway Mid */           { x: 1.35, z: -3.5, neighbors: [6, 8, 12] },
  /* 8: Breezeway North */         { x: 1.35, z: -10.8, neighbors: [7, 9, 10] },
  /* 9: Rear Alley East */         { x: 6.5, z: -10.8, neighbors: [8] },
  /* 10: Rear Breaker Alley */     { x: -2.2, z: -10.8, neighbors: [8, 11] },
  /* 11: Rear Alley West */        { x: -11.0, z: -10.4, neighbors: [5, 10] },
  /* 12: Restroom Entry */         { x: 4.2, z: -3.5, neighbors: [7, 13] },
  /* 13: Restroom Deep Corridor */ { x: 4.8, z: -7.2, neighbors: [12] }
];

const PATROL_LOOP = [0, 1, 4, 2, 5, 11, 10, 8, 7, 12, 13, 12, 7, 6, 1, 3];

export class ConductorAI {
  readonly root = new THREE.Group();
  private bodyPivot = new THREE.Group();
  private leftArm = new THREE.Group();
  private rightArm = new THREE.Group();
  private leftLeg = new THREE.Group();
  private rightLeg = new THREE.Group();
  private flashlightSpot: THREE.SpotLight;
  private beamMat: THREE.ShaderMaterial;

  private active = false;
  private state: AIAlertState = 'idle';
  private yaw = 0;
  private pos = new THREE.Vector3(-6.2, 0, -10.8);

  private pathQueue: number[] = [];
  private patrolIndex = 5;
  private investigateTarget = new THREE.Vector3();
  private investigateTimer = 0;
  private loseSightTimer = 0;
  private hideSearchTimer = 0;
  private sawPlayerEnterHide = false;
  private prevPlayerHidden = false;
  private catchGraceTimer = 0;
  private scriptedChase = false;
  private walkPhase = 0;
  private stuckTimer = 0;
  private lastCheckPos = new THREE.Vector3();

  private readonly entityRadius = 0.34;
  private readonly patrolSpeed = 1.42;
  private readonly investigateSpeed = 1.84;
  private readonly chaseSpeed = 2.36; // Slightly slower than player sprint (2.85) for fair mobile escape

  constructor(assetManager: AssetManager, private callbacks: ConductorCallbacks) {
    this.root.name = 'conductor_entity_root';
    this.root.visible = false;

    const loaded = assetManager.loadOrFallback(
      'conductor_entity',
      'faceless_conductor.glb',
      () => this.buildProceduralEntity(),
      {
        targetSize: new THREE.Vector3(0.85, 1.98, 0.55),
        castShadow: false,
        receiveShadow: true
      }
    );
    this.bodyPivot.add(loaded.object);
    this.root.add(this.bodyPivot);

    // Handheld red flashlight mounted near right arm
    this.flashlightSpot = new THREE.SpotLight(0xff1e2c, 6.8, 15.0, Math.PI / 5.0, 0.56, 1.4);
    this.flashlightSpot.position.set(0.28, 1.18, 0.34);
    this.flashlightSpot.castShadow = false;
    this.flashlightSpot.target.position.set(0.18, 0.86, 5.2);
    this.root.add(this.flashlightSpot);
    this.root.add(this.flashlightSpot.target);

    const redCone = createVolumetricCone(0.05, 1.9, 8.8, 0xff2233, 0.3, 1.7, 1.75, 20);
    redCone.mesh.position.set(0.28, 1.18, 0.34);
    redCone.mesh.rotation.x = -Math.PI / 2; // Point -Y cone along +Z forward
    redCone.mesh.rotation.z = 0.04;
    this.beamMat = redCone.material;
    this.root.add(redCone.mesh);

    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.computeBoundingBox();
        m.geometry.computeBoundingSphere();
        m.frustumCulled = false;
      }
    });

    this.root.position.copy(this.pos);
    this.lastCheckPos.copy(this.pos);
  }

  private buildProceduralEntity(): THREE.Group {
    const g = new THREE.Group();

    const wetShirtMat = new THREE.MeshStandardMaterial({
      color: 0x222c3a,
      roughness: 0.48,
      metalness: 0.08
    });
    const darkPantsMat = new THREE.MeshStandardMaterial({
      color: 0x101318,
      roughness: 0.72,
      metalness: 0.05
    });
    const paleSkinMat = new THREE.MeshStandardMaterial({
      color: 0xa29d94,
      roughness: 0.42,
      metalness: 0.06
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x2e333c,
      roughness: 0.35,
      metalness: 0.82
    });
    const redLensMat = new THREE.MeshStandardMaterial({
      color: 0xff2233,
      emissive: 0xff1122,
      emissiveIntensity: 3.2,
      roughness: 0.15
    });

    const finalize = (geo: THREE.BufferGeometry): THREE.BufferGeometry => {
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      return geo;
    };

    // Legs (gaunt 1.96m frame)
    const legGeo = finalize(new THREE.CylinderGeometry(0.068, 0.052, 0.92, 10));
    const shoeGeo = finalize(new THREE.BoxGeometry(0.11, 0.07, 0.24));

    const lLegMesh = new THREE.Mesh(legGeo, darkPantsMat);
    lLegMesh.position.y = -0.46;
    const lShoe = new THREE.Mesh(shoeGeo, darkPantsMat);
    lShoe.position.set(0, -0.9, 0.05);
    this.leftLeg.position.set(-0.12, 0.94, 0);
    this.leftLeg.add(lLegMesh, lShoe);

    const rLegMesh = new THREE.Mesh(legGeo, darkPantsMat);
    rLegMesh.position.y = -0.46;
    const rShoe = new THREE.Mesh(shoeGeo, darkPantsMat);
    rShoe.position.set(0, -0.9, 0.05);
    this.rightLeg.position.set(0.12, 0.94, 0);
    this.rightLeg.add(rLegMesh, rShoe);

    // Tall hunched torso in wet nhà xe uniform shirt
    const torsoGeo = finalize(new THREE.CylinderGeometry(0.21, 0.16, 0.66, 12));
    const torso = new THREE.Mesh(torsoGeo, wetShirtMat);
    torso.position.set(0, 1.27, 0.02);
    torso.scale.set(1.12, 1, 0.68);
    torso.rotation.x = 0.09;

    const collarGeo = finalize(new THREE.CylinderGeometry(0.08, 0.12, 0.08, 10));
    const collar = new THREE.Mesh(collarGeo, wetShirtMat);
    collar.position.set(0, 1.6, 0.05);

    const beltGeo = finalize(new THREE.CylinderGeometry(0.168, 0.168, 0.06, 12));
    const belt = new THREE.Mesh(beltGeo, darkPantsMat);
    belt.position.set(0, 0.95, 0);
    belt.scale.set(1.06, 1, 0.68);

    // Wet conductor ticket pouch at hip
    const pouchGeo = finalize(new THREE.BoxGeometry(0.11, 0.15, 0.16));
    const pouch = new THREE.Mesh(pouchGeo, darkPantsMat);
    pouch.position.set(-0.21, 0.92, 0.06);

    // Neck + smooth pale-ash faceless head (no eyes, nose, or mouth)
    const neckGeo = finalize(new THREE.CylinderGeometry(0.048, 0.056, 0.13, 10));
    const neck = new THREE.Mesh(neckGeo, paleSkinMat);
    neck.position.set(0, 1.66, 0.07);
    neck.rotation.x = 0.16;

    const headGeo = finalize(new THREE.SphereGeometry(0.125, 18, 16));
    const head = new THREE.Mesh(headGeo, paleSkinMat);
    head.position.set(0, 1.82, 0.11);
    head.scale.set(0.86, 1.18, 0.94);

    // Gaunt arms
    const armGeo = finalize(new THREE.CylinderGeometry(0.046, 0.036, 0.68, 10));
    const handGeo = finalize(new THREE.SphereGeometry(0.048, 10, 8));

    const lArmMesh = new THREE.Mesh(armGeo, wetShirtMat);
    lArmMesh.position.y = -0.34;
    const lHand = new THREE.Mesh(handGeo, paleSkinMat);
    lHand.position.y = -0.69;
    this.leftArm.position.set(-0.25, 1.54, 0.04);
    this.leftArm.add(lArmMesh, lHand);

    const rArmMesh = new THREE.Mesh(armGeo, wetShirtMat);
    rArmMesh.position.set(0, -0.22, 0.22);
    rArmMesh.rotation.x = -Math.PI * 0.34;
    const rHand = new THREE.Mesh(handGeo, paleSkinMat);
    rHand.position.set(0, -0.36, 0.42);
    // Flashlight barrel held forward
    const torchGeo = finalize(new THREE.CylinderGeometry(0.032, 0.025, 0.22, 10));
    const torch = new THREE.Mesh(torchGeo, metalMat);
    torch.rotation.x = Math.PI / 2;
    torch.position.set(0, -0.36, 0.49);
    const lensGeo = finalize(new THREE.CircleGeometry(0.029, 12));
    const lens = new THREE.Mesh(lensGeo, redLensMat);
    lens.position.set(0, -0.36, 0.605);
    lens.material.side = THREE.DoubleSide;

    this.rightArm.position.set(0.26, 1.54, 0.04);
    this.rightArm.add(rArmMesh, rHand, torch, lens);

    g.add(this.leftLeg, this.rightLeg, torso, collar, belt, pouch, neck, head, this.leftArm, this.rightArm);
    return g;
  }

  getState(): AIAlertState {
    return this.state;
  }

  getPosition(): THREE.Vector3 {
    return this.pos.clone();
  }

  setActive(active: boolean): void {
    this.active = active;
    this.root.visible = active;
    if (!active) {
      this.setState('idle');
    } else if (this.state === 'idle') {
      this.setState('patrol');
    }
  }

  resetForRestStop(startPatrol = true): void {
    // Spawn on rear alley away from bus front door so players see red beam sweep safely first
    this.pos.set(-11.0, 0, -10.4);
    this.yaw = Math.PI * 0.5;
    this.patrolIndex = 5;
    this.pathQueue = this.computePathBFS(11, 10);
    this.scriptedChase = false;
    this.sawPlayerEnterHide = false;
    this.prevPlayerHidden = false;
    this.catchGraceTimer = 2.0;
    this.loseSightTimer = 0;
    this.hideSearchTimer = 0;
    this.stuckTimer = 0;
    this.lastCheckPos.copy(this.pos);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this.setState(startPatrol ? 'patrol' : 'idle');
  }

  resetAfterCatch(): void {
    // Move entity far away from bus front door and give 3.0s grace period
    const farNode = WAYPOINTS[11];
    this.pos.set(farNode.x, 0, farNode.z);
    this.yaw = 0;
    this.pathQueue = this.computePathBFS(11, 10);
    this.scriptedChase = false;
    this.sawPlayerEnterHide = false;
    this.catchGraceTimer = 3.0;
    this.loseSightTimer = 0;
    this.hideSearchTimer = 0;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this.setState('patrol');
  }

  attractTo(x: number, z: number): void {
    if (!this.active) return;
    if (this.state === 'chase') return;
    this.investigateTarget.set(x, 0, z);
    this.investigateTimer = 7.5;
    const fromNode = this.findNearestWaypoint(this.pos.x, this.pos.z);
    const toNode = this.findNearestWaypoint(x, z);
    this.pathQueue = this.computePathBFS(fromNode, toNode);
    this.setState('investigate');
  }

  triggerScriptedChase(playerPos: THREE.Vector3): void {
    if (!this.active) return;
    this.scriptedChase = true;
    this.sawPlayerEnterHide = false;
    this.loseSightTimer = 0;
    this.investigateTarget.copy(playerPos);

    // Ensure entity enters from a dramatic visible spot near the breezeway if far away
    const dist = Math.hypot(this.pos.x - playerPos.x, this.pos.z - playerPos.z);
    if (dist > 14.5) {
      this.pos.set(1.35, 0, -10.8);
      this.root.position.copy(this.pos);
    }

    const fromNode = this.findNearestWaypoint(this.pos.x, this.pos.z);
    const toNode = this.findNearestWaypoint(playerPos.x, playerPos.z);
    this.pathQueue = this.computePathBFS(fromNode, toNode);
    this.setState('chase');
  }

  private setState(next: AIAlertState): void {
    if (this.state === next) return;
    this.state = next;
    this.callbacks.onStateChange?.(next, this.pos.clone());
  }

  private findNearestWaypoint(x: number, z: number): number {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < WAYPOINTS.length; i++) {
      const dx = WAYPOINTS[i].x - x;
      const dz = WAYPOINTS[i].z - z;
      const d = dx * dx + dz * dz;
      if (d < bestDistSq) {
        bestDistSq = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private computePathBFS(startIdx: number, goalIdx: number): number[] {
    if (startIdx === goalIdx) return [goalIdx];
    const visited = new Set<number>([startIdx]);
    const prev = new Map<number, number>();
    const queue: number[] = [startIdx];

    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (curr === goalIdx) break;
      for (const nb of WAYPOINTS[curr].neighbors) {
        if (visited.has(nb)) continue;
        visited.add(nb);
        prev.set(nb, curr);
        queue.push(nb);
      }
    }

    const path: number[] = [];
    let node: number | undefined = goalIdx;
    while (node !== undefined && node !== startIdx) {
      path.unshift(node);
      node = prev.get(node);
    }
    return path;
  }

  private canSeePlayer(input: ConductorUpdateInput): { sees: boolean; dist: number; inCone: boolean } {
    const dx = input.playerPos.x - this.pos.x;
    const dz = input.playerPos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);

    const maxRange = input.playerFlashlightOn
      ? 9.5
      : input.playerCrouching
        ? 3.8
        : 6.6;

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const invD = dist > 0.001 ? 1 / dist : 0;
    const dot = (dx * fwdX + dz * fwdZ) * invD;
    const inCone = dot >= Math.cos((104 * Math.PI) / 360); // 104 deg full cone

    if (dist < 1.75) {
      const los = input.collision.hasLineOfSight(this.pos, input.playerPos, 'rest_stop', 1.25);
      return { sees: los && !input.hideState.hidden, dist, inCone: true };
    }

    if (dist > maxRange || !inCone) {
      return { sees: false, dist, inCone };
    }

    const los = input.collision.hasLineOfSight(this.pos, input.playerPos, 'rest_stop', 1.25);
    return { sees: los, dist, inCone };
  }

  update(input: ConductorUpdateInput): number {
    if (!this.active) return 0;
    const dt = Math.min(input.dt, 0.05);
    this.beamMat.uniforms.uTime.value = input.elapsed;

    if (this.catchGraceTimer > 0) {
      this.catchGraceTimer = Math.max(0, this.catchGraceTimer - dt);
    }

    // Track if player entered a HideZone while visibly close
    const vision = this.canSeePlayer(input);
    const justEnteredHide = input.hideState.hidden && !this.prevPlayerHidden;
    this.prevPlayerHidden = input.hideState.hidden;
    if (justEnteredHide) {
      this.sawPlayerEnterHide =
        this.state === 'chase' && vision.dist < 4.5 && input.collision.hasLineOfSight(this.pos, input.playerPos, 'rest_stop', 1.25);
    }
    if (!input.hideState.hidden) {
      this.sawPlayerEnterHide = false;
    }

    const playerEffectivelyHidden = input.hideState.hidden && !this.sawPlayerEnterHide && !input.playerFlashlightOn;

    // 1. Perception & state transitions
    if (this.catchGraceTimer <= 0) {
      if (!playerEffectivelyHidden && vision.sees) {
        this.investigateTarget.copy(input.playerPos);
        this.loseSightTimer = 0;
        this.hideSearchTimer = 0;
        if (this.state !== 'chase') {
          this.setState('chase');
        }
      } else if (this.state === 'patrol' && !playerEffectivelyHidden) {
        // Noise or bright flashlight attracts entity to investigate
        const hearsSprint = input.playerSprinting && vision.dist < 8.5;
        const seesFlashlight = input.playerFlashlightOn && vision.dist < 11.5 && vision.inCone &&
          input.collision.hasLineOfSight(this.pos, input.playerPos, 'rest_stop', 1.25);
        if (hearsSprint || seesFlashlight) {
          this.attractTo(input.playerPos.x, input.playerPos.z);
        }
      }
    }

    // 2. State behavior & steering target
    let moveSpeed = this.patrolSpeed;
    let targetX = this.pos.x;
    let targetZ = this.pos.z;

    if (this.state === 'chase') {
      moveSpeed = this.chaseSpeed;

      if (playerEffectivelyHidden && !this.scriptedChase) {
        this.hideSearchTimer += dt;
        // Linger around last seen spot searching left & right for 4.8s then give up fairly
        targetX = this.investigateTarget.x;
        targetZ = this.investigateTarget.z;
        if (this.hideSearchTimer >= 4.8) {
          this.hideSearchTimer = 0;
          this.setState('patrol');
          const from = this.findNearestWaypoint(this.pos.x, this.pos.z);
          this.pathQueue = this.computePathBFS(from, PATROL_LOOP[this.patrolIndex % PATROL_LOOP.length]);
        }
      } else if (playerEffectivelyHidden && this.scriptedChase) {
        // Even in scripted chase, hiding cleanly buys escape time
        this.hideSearchTimer += dt;
        targetX = this.investigateTarget.x;
        targetZ = this.investigateTarget.z;
        if (this.hideSearchTimer >= 5.5) {
          this.hideSearchTimer = 0;
          this.scriptedChase = false;
          this.setState('patrol');
        }
      } else {
        this.hideSearchTimer = 0;
        const directLOS = input.collision.hasLineOfSight(this.pos, input.playerPos, 'rest_stop', 1.25);
        if (directLOS && vision.dist < 14.0) {
          targetX = input.playerPos.x;
          targetZ = input.playerPos.z;
          this.investigateTarget.copy(input.playerPos);
          this.loseSightTimer = 0;
        } else {
          // Pathfind toward last known player spot
          if (this.pathQueue.length === 0) {
            const from = this.findNearestWaypoint(this.pos.x, this.pos.z);
            const dest = this.findNearestWaypoint(this.investigateTarget.x, this.investigateTarget.z);
            this.pathQueue = this.computePathBFS(from, dest);
          }
          if (this.pathQueue.length > 0) {
            const wp = WAYPOINTS[this.pathQueue[0]];
            targetX = wp.x;
            targetZ = wp.z;
            if (Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z) < 0.72) {
              this.pathQueue.shift();
            }
          } else {
            targetX = this.investigateTarget.x;
            targetZ = this.investigateTarget.z;
          }

          if (!this.scriptedChase) {
            this.loseSightTimer += dt;
            if (this.loseSightTimer > 6.5) {
              this.loseSightTimer = 0;
              this.setState('patrol');
            }
          }
        }
      }

      // Catch check
      if (this.catchGraceTimer <= 0 && !playerEffectivelyHidden && vision.dist < 0.96) {
        this.catchGraceTimer = 3.0;
        this.callbacks.onPlayerCaught();
        return 1;
      }
    } else if (this.state === 'investigate') {
      moveSpeed = this.investigateSpeed;
      this.investigateTimer -= dt;
      if (this.pathQueue.length > 0) {
        const wp = WAYPOINTS[this.pathQueue[0]];
        targetX = wp.x;
        targetZ = wp.z;
        if (Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z) < 0.68) {
          this.pathQueue.shift();
        }
      } else {
        targetX = this.investigateTarget.x;
        targetZ = this.investigateTarget.z;
        if (Math.hypot(targetX - this.pos.x, targetZ - this.pos.z) < 0.9) {
          this.investigateTimer = Math.min(this.investigateTimer, 2.2);
        }
      }
      if (this.investigateTimer <= 0) {
        this.setState('patrol');
        const from = this.findNearestWaypoint(this.pos.x, this.pos.z);
        this.pathQueue = this.computePathBFS(from, PATROL_LOOP[this.patrolIndex % PATROL_LOOP.length]);
      }
    } else if (this.state === 'patrol') {
      moveSpeed = this.patrolSpeed;
      if (this.pathQueue.length === 0) {
        this.patrolIndex = (this.patrolIndex + 1) % PATROL_LOOP.length;
        const from = this.findNearestWaypoint(this.pos.x, this.pos.z);
        const goal = PATROL_LOOP[this.patrolIndex];
        this.pathQueue = this.computePathBFS(from, goal);
      }
      if (this.pathQueue.length > 0) {
        const wp = WAYPOINTS[this.pathQueue[0]];
        targetX = wp.x;
        targetZ = wp.z;
        if (Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z) < 0.68) {
          this.pathQueue.shift();
        }
      }
    }

    // 3. Move & resolve collision without getting stuck on corners
    const dirX = targetX - this.pos.x;
    const dirZ = targetZ - this.pos.z;
    const dLen = Math.hypot(dirX, dirZ);

    let isMoving = false;
    if (dLen > 0.14) {
      isMoving = true;
      const nx = dirX / dLen;
      const nz = dirZ / dLen;
      const step = Math.min(dLen, moveSpeed * dt);
      const res = input.collision.resolveCircleMovement(
        this.pos.x,
        this.pos.z,
        nx * step,
        nz * step,
        this.entityRadius,
        'rest_stop'
      );
      this.pos.x = res.x;
      this.pos.z = res.z;

      const targetYaw = Math.atan2(nx, nz);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * (this.state === 'chase' ? 7.2 : 4.2));
    } else if (this.state === 'investigate' || this.hideSearchTimer > 0) {
      // Sweep red flashlight eerily left/right while searching
      this.yaw += Math.sin(input.elapsed * 2.1) * dt * 1.45;
    }

    // Anti-stuck recovery using waypoint graph
    this.stuckTimer += dt;
    if (this.stuckTimer >= 1.5) {
      const moved = Math.hypot(this.pos.x - this.lastCheckPos.x, this.pos.z - this.lastCheckPos.z);
      if (isMoving && moved < 0.25 && this.hideSearchTimer <= 0) {
        const from = this.findNearestWaypoint(this.pos.x, this.pos.z);
        const goal = PATROL_LOOP[(this.patrolIndex + 1) % PATROL_LOOP.length];
        this.pathQueue = this.computePathBFS(from, goal);
      }
      this.lastCheckPos.copy(this.pos);
      this.stuckTimer = 0;
    }

    // 4. Procedural eerie walk animation & flashlight sweep
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;

    if (isMoving) {
      const speedMult = this.state === 'chase' ? 9.5 : this.state === 'investigate' ? 6.5 : 4.6;
      this.walkPhase += dt * speedMult;
      const swing = Math.sin(this.walkPhase) * (this.state === 'chase' ? 0.56 : 0.36);
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.72;
      this.bodyPivot.position.y = Math.abs(Math.cos(this.walkPhase)) * 0.04;
      this.bodyPivot.rotation.z = Math.sin(this.walkPhase) * 0.035;
    } else {
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
      this.leftArm.rotation.x *= 0.85;
      this.bodyPivot.position.y = Math.sin(input.elapsed * 2.0) * 0.015;
      this.bodyPivot.rotation.z = 0;
    }

    // Subtle sinister flickering of the red beam during chase
    const flicker = this.state === 'chase'
      ? 0.85 + Math.sin(input.elapsed * 28.0) * 0.12
      : 0.94 + Math.sin(input.elapsed * 7.5) * 0.04;
    this.flashlightSpot.intensity = (this.state === 'chase' ? 8.5 : 6.4) * flicker;
    this.beamMat.uniforms.uIntensity.value = (this.state === 'chase' ? 0.38 : 0.28) * flicker;

    // Tension factor for player heartbeat (0..1)
    if (this.state === 'chase') return Math.max(0.65, 1.0 - vision.dist / 16.0);
    if (vision.dist < 10.5) return Math.max(0, (1.0 - vision.dist / 10.5) * 0.55);
    return 0;
  }

  dispose(): void {
    this.setActive(false);
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();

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
        m.dispose();
      }
    });

    this.root.parent?.remove(this.root);
    this.root.clear();
  }
}
