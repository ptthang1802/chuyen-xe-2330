import * as THREE from 'three';
import type { ActiveSceneId } from '../types/game';

export interface WalkableBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface SceneCollisionBank {
  colliders: THREE.Box3[];
  bounds: WalkableBounds;
  playerRadius: number;
}

export class CollisionSystem {
  private activeScene: ActiveSceneId = 'bus';
  private banks: Record<ActiveSceneId, SceneCollisionBank> = {
    bus: {
      colliders: [],
      bounds: {
        minX: -0.48,
        maxX: 0.48,
        minZ: -4.06,
        maxZ: 4.06
      },
      // Minimum 0.27m buffer keeps camera from penetrating walls, berths or curtains when rotating
      playerRadius: 0.27
    },
    rest_stop: {
      colliders: [],
      bounds: {
        minX: -14.4,
        maxX: 14.4,
        minZ: -13.4,
        maxZ: 14.6
      },
      // Larger 0.32m outdoor clearance prevents wall/stall clipping on mobile touch steering
      playerRadius: 0.32
    }
  };

  setActiveScene(scene: ActiveSceneId): void {
    this.activeScene = scene;
  }

  getActiveScene(): ActiveSceneId {
    return this.activeScene;
  }

  private getBank(scene?: ActiveSceneId): SceneCollisionBank {
    return this.banks[scene ?? this.activeScene];
  }

  setWalkableBounds(bounds: WalkableBounds, scene?: ActiveSceneId): void {
    this.getBank(scene).bounds = { ...bounds };
  }

  setPlayerRadius(radius: number, scene?: ActiveSceneId): void {
    this.getBank(scene).playerRadius = Math.max(0.2, radius);
  }

  getPlayerRadius(scene?: ActiveSceneId): number {
    return this.getBank(scene).playerRadius;
  }

  clearColliders(scene?: ActiveSceneId): void {
    this.getBank(scene).colliders = [];
  }

  addBox(box: THREE.Box3, scene?: ActiveSceneId): void {
    this.getBank(scene).colliders.push(box.clone());
  }

  removeBox(target: THREE.Box3, scene?: ActiveSceneId): void {
    const bank = this.getBank(scene);
    bank.colliders = bank.colliders.filter((existing) => !existing.equals(target));
  }

  replaceBoxes(oldBoxes: THREE.Box3[], newBoxes: THREE.Box3[], scene?: ActiveSceneId): void {
    const bank = this.getBank(scene);
    bank.colliders = bank.colliders.filter((existing) => !oldBoxes.some((o) => existing.equals(o)));
    for (const nb of newBoxes) {
      bank.colliders.push(nb.clone());
    }
  }

  clampPosition(pos: THREE.Vector3, scene?: ActiveSceneId): THREE.Vector3 {
    const bank = this.getBank(scene);
    const r = bank.playerRadius;
    const out = pos.clone();
    out.x = THREE.MathUtils.clamp(out.x, bank.bounds.minX + r, bank.bounds.maxX - r);
    out.z = THREE.MathUtils.clamp(out.z, bank.bounds.minZ + r, bank.bounds.maxZ - r);
    return out;
  }

  resolveMovement(
    current: THREE.Vector3,
    deltaX: number,
    deltaZ: number,
    scene?: ActiveSceneId
  ): THREE.Vector3 {
    const bank = this.getBank(scene);
    const r = bank.playerRadius;
    const out = this.clampPosition(current, scene);

    const tryX = THREE.MathUtils.clamp(out.x + deltaX, bank.bounds.minX + r, bank.bounds.maxX - r);
    if (!this.collidesAt(tryX, out.z, r, bank)) {
      out.x = tryX;
    }

    const tryZ = THREE.MathUtils.clamp(out.z + deltaZ, bank.bounds.minZ + r, bank.bounds.maxZ - r);
    if (!this.collidesAt(out.x, tryZ, r, bank)) {
      out.z = tryZ;
    }

    return out;
  }

  resolveCircleMovement(
    x: number,
    z: number,
    deltaX: number,
    deltaZ: number,
    radius: number,
    scene?: ActiveSceneId
  ): { x: number; z: number; blockedX: boolean; blockedZ: boolean } {
    const bank = this.getBank(scene);
    let nextX = THREE.MathUtils.clamp(x, bank.bounds.minX + radius, bank.bounds.maxX - radius);
    let nextZ = THREE.MathUtils.clamp(z, bank.bounds.minZ + radius, bank.bounds.maxZ - radius);
    let blockedX = false;
    let blockedZ = false;

    const tryX = THREE.MathUtils.clamp(nextX + deltaX, bank.bounds.minX + radius, bank.bounds.maxX - radius);
    if (!this.collidesAt(tryX, nextZ, radius, bank)) {
      nextX = tryX;
    } else if (Math.abs(deltaX) > 1e-4) {
      blockedX = true;
    }

    const tryZ = THREE.MathUtils.clamp(nextZ + deltaZ, bank.bounds.minZ + radius, bank.bounds.maxZ - radius);
    if (!this.collidesAt(nextX, tryZ, radius, bank)) {
      nextZ = tryZ;
    } else if (Math.abs(deltaZ) > 1e-4) {
      blockedZ = true;
    }

    return { x: nextX, z: nextZ, blockedX, blockedZ };
  }

  /**
   * 2D XZ slab-ray line-of-sight test against tall colliders (walls, doors, cabinets, bus body).
   */
  hasLineOfSight(
    from: { x: number; z: number },
    to: { x: number; z: number },
    scene?: ActiveSceneId,
    minHeight = 1.25
  ): boolean {
    const bank = this.getBank(scene);
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const segLenSq = dx * dx + dz * dz;
    if (segLenSq < 1e-6) return true;

    for (const box of bank.colliders) {
      if (box.max.y < minHeight || box.min.y > 2.2) continue;

      let tMin = 0;
      let tMax = 1;

      if (Math.abs(dx) < 1e-6) {
        if (from.x < box.min.x || from.x > box.max.x) continue;
      } else {
        const invX = 1 / dx;
        let t1 = (box.min.x - from.x) * invX;
        let t2 = (box.max.x - from.x) * invX;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (Math.abs(dz) < 1e-6) {
        if (from.z < box.min.z || from.z > box.max.z) continue;
      } else {
        const invZ = 1 / dz;
        let t1 = (box.min.z - from.z) * invZ;
        let t2 = (box.max.z - from.z) * invZ;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (tMin < 0.98 && tMax > 0.02) {
        return false;
      }
    }
    return true;
  }

  private collidesAt(x: number, z: number, radius: number, bank: SceneCollisionBank): boolean {
    const testMinX = x - radius;
    const testMaxX = x + radius;
    const testMinZ = z - radius;
    const testMaxZ = z + radius;

    for (const box of bank.colliders) {
      if (box.min.y > 1.7 || box.max.y < 0.05) continue;
      if (
        testMaxX > box.min.x &&
        testMinX < box.max.x &&
        testMaxZ > box.min.z &&
        testMinZ < box.max.z
      ) {
        return true;
      }
    }
    return false;
  }
}
