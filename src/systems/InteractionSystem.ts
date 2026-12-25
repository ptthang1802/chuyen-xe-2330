import * as THREE from 'three';
import type { ActiveSceneId, Interactable } from '../types/game';

export class InteractionSystem {
  private activeScene: ActiveSceneId = 'bus';
  private items = new Map<string, Interactable>();
  private raycaster = new THREE.Raycaster();
  private center = new THREE.Vector2(0, 0);
  private currentTarget: Interactable | null = null;
  private worldPosTmp = new THREE.Vector3();

  setActiveScene(scene: ActiveSceneId): void {
    this.activeScene = scene;
    this.currentTarget = null;
  }

  getActiveScene(): ActiveSceneId {
    return this.activeScene;
  }

  register(item: Interactable): void {
    this.items.set(item.id, {
      ...item,
      scene: item.scene ?? 'bus',
      enabled: item.enabled ?? true
    });
  }

  unregister(id: string): void {
    this.items.delete(id);
    if (this.currentTarget?.id === id) {
      this.currentTarget = null;
    }
  }

  clear(): void {
    this.items.clear();
    this.currentTarget = null;
  }

  clearScene(scene: ActiveSceneId): void {
    for (const [id, item] of this.items.entries()) {
      if ((item.scene ?? 'bus') === scene) {
        this.items.delete(id);
        if (this.currentTarget?.id === id) {
          this.currentTarget = null;
        }
      }
    }
  }

  setEnabled(id: string, enabled: boolean): void {
    const target = this.items.get(id);
    if (target) {
      target.enabled = enabled;
      if (!enabled && this.currentTarget?.id === id) {
        this.currentTarget = null;
      }
    }
  }

  updateLabel(id: string, label: string, actionHint?: string): void {
    const target = this.items.get(id);
    if (target) {
      target.label = label;
      if (actionHint !== undefined) target.actionHint = actionHint;
    }
  }

  getActiveTarget(): Interactable | null {
    return this.currentTarget;
  }

  update(camera: THREE.Camera): Interactable | null {
    this.raycaster.setFromCamera(this.center, camera);

    const enabledList: Interactable[] = [];
    const meshes: THREE.Object3D[] = [];
    const ownerMap = new Map<THREE.Object3D, Interactable>();

    for (const item of this.items.values()) {
      if ((item.scene ?? 'bus') !== this.activeScene) continue;
      if (!item.enabled || !item.mesh.visible) continue;
      enabledList.push(item);
      meshes.push(item.mesh);
      ownerMap.set(item.mesh, item);
      item.mesh.traverse((child) => {
        ownerMap.set(child, item);
      });
    }

    if (meshes.length === 0) {
      this.currentTarget = null;
      return null;
    }

    const hits = this.raycaster.intersectObjects(meshes, true);
    for (const hit of hits) {
      const owner = ownerMap.get(hit.object);
      if (!owner) continue;
      const maxDist = owner.maxDistance ?? 2.35;
      if (hit.distance <= maxDist) {
        this.currentTarget = owner;
        return owner;
      }
    }

    // Gentle mobile aim-assist cone for small props/switches
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    let best: Interactable | null = null;
    let bestScore = 0.94; // ~19° cone

    for (const item of enabledList) {
      item.mesh.getWorldPosition(this.worldPosTmp);
      const toObj = this.worldPosTmp.clone().sub(camera.position);
      const dist = toObj.length();
      const maxDist = item.maxDistance ?? 2.2;
      if (dist > maxDist || dist < 0.05) continue;
      toObj.normalize();
      const dot = camDir.dot(toObj);
      if (dot > bestScore) {
        bestScore = dot;
        best = item;
      }
    }

    this.currentTarget = best;
    return best;
  }

  triggerActive(): boolean {
    if (!this.currentTarget || !this.currentTarget.enabled) return false;
    this.currentTarget.onInteract();
    return true;
  }
}
