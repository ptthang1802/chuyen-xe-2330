import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import type { AssetRegistry } from '../types/game';

export interface LoadAssetOptions {
  targetSize?: THREE.Vector3;
  rotationY?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  computeCollider?: boolean;
}

export interface LoadedAssetResult {
  object: THREE.Object3D;
  colliders: THREE.Box3[];
  isUpgraded: boolean;
}

export type PBRSurfaceId = 'leather' | 'curtain' | 'floor' | 'wall';

/**
 * Supports seamless runtime upgrade from Procedural 3D meshes/textures to:
 * 1) Draco-compressed .glb models in public/assets/models/
 * 2) Real photographed PBR texture sets (color, normal, roughness) in public/assets/textures/
 */
export class AssetManager {
  private gltfLoader: GLTFLoader;
  private textureLoader: THREE.TextureLoader;
  private registry: AssetRegistry = { models: {}, textures: {}, audio: {} };
  private registryLoaded = false;

  constructor() {
    this.gltfLoader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('./assets/draco/');
    this.gltfLoader.setDRACOLoader(draco);
    this.textureLoader = new THREE.TextureLoader();
  }

  async init(): Promise<AssetRegistry> {
    if (this.registryLoaded) return this.registry;
    try {
      const res = await fetch('./assets/models/registry.json', { cache: 'no-cache' });
      const contentType = res.headers.get('content-type') ?? '';
      if (res.ok && !contentType.includes('text/html')) {
        const data = (await res.json()) as Partial<AssetRegistry>;
        this.registry = {
          models: data.models ?? {},
          textures: data.textures ?? {},
          audio: data.audio ?? {}
        };
      }
    } catch {
      // Fallback smoothly to pure procedural meshes & textures
    }
    this.registryLoaded = true;
    return this.registry;
  }

  getAudioOverride(key: string): string | null {
    const path = this.registry.audio[key];
    return path ? `./assets/audio/${path}` : null;
  }

  private async probeImageUrl(url: string): Promise<boolean> {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      const ct = (res.headers.get('content-type') ?? '').toLowerCase();
      return res.ok && ct.startsWith('image/');
    } catch {
      return false;
    }
  }

  private async loadConfiguredTexture(
    url: string,
    isColor: boolean,
    repeatX: number,
    repeatY: number
  ): Promise<THREE.Texture | null> {
    if (!(await this.probeImageUrl(url))) return null;
    try {
      const tex = await this.textureLoader.loadAsync(url);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = 4;
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.needsUpdate = true;
      return tex;
    } catch {
      return null;
    }
  }

  /**
   * Automatically prioritizes real photo PBR maps (color / normal / roughness)
   * from public/assets/textures/ (e.g. leather_color.jpg, leather_normal.jpg, leather_roughness.jpg).
   * Falls back cleanly to the procedural 512x512 PBR maps if files are absent.
   */
  async applyRealPBRIfAvailable(
    surfaceId: PBRSurfaceId,
    material: THREE.MeshStandardMaterial,
    repeatX = 1,
    repeatY = 1
  ): Promise<boolean> {
    await this.init();

    const colorFile = this.registry.textures[`${surfaceId}_color`] ?? `${surfaceId}_color.jpg`;
    const normalFile = this.registry.textures[`${surfaceId}_normal`] ?? `${surfaceId}_normal.jpg`;
    const roughFile = this.registry.textures[`${surfaceId}_roughness`] ?? `${surfaceId}_roughness.jpg`;

    const colorUrl = `./assets/textures/${colorFile}`;
    const normalUrl = `./assets/textures/${normalFile}`;
    const roughUrl = `./assets/textures/${roughFile}`;

    // Reject Vite HTML SPA fallbacks before calling TextureLoader
    const realColor = await this.loadConfiguredTexture(colorUrl, true, repeatX, repeatY);
    if (!realColor) return false;

    const [realNormal, realRough] = await Promise.all([
      this.loadConfiguredTexture(normalUrl, false, repeatX, repeatY),
      this.loadConfiguredTexture(roughUrl, false, repeatX, repeatY)
    ]);

    material.map = realColor;
    if (realNormal) material.normalMap = realNormal;
    if (realRough) material.roughnessMap = realRough;
    material.needsUpdate = true;
    return true;
  }

  async loadOptionalTexture(key: string, fallback: THREE.Texture): Promise<THREE.Texture> {
    await this.init();
    const filename = this.registry.textures[key];
    if (!filename) return fallback;
    const url = `./assets/textures/${filename}`;
    const loaded = await this.loadConfiguredTexture(url, true, 1, 1);
    return loaded ?? fallback;
  }

  /**
   * Immediately returns a procedural mesh so the frame never stalls,
   * and if an upgraded .glb exists in registry.json, asynchronously swaps it in
   * while computing bounding box collision and scaling cleanly.
   */
  loadOrFallback(
    assetKey: string,
    glbFileName: string,
    fallbackFactory: () => THREE.Object3D,
    options: LoadAssetOptions = {},
    onUpgraded?: (result: LoadedAssetResult) => void
  ): LoadedAssetResult {
    const fallbackObj = fallbackFactory();
    const initialColliders: THREE.Box3[] = [];
    if (options.computeCollider) {
      fallbackObj.updateMatrixWorld(true);
      initialColliders.push(new THREE.Box3().setFromObject(fallbackObj));
    }

    const registeredFile = this.registry.models[assetKey];
    if (registeredFile) {
      const targetUrl = `./assets/models/${registeredFile || glbFileName}`;
      void this.tryReplaceWithGLB(targetUrl, fallbackObj, options, onUpgraded);
    }

    return {
      object: fallbackObj,
      colliders: initialColliders,
      isUpgraded: false
    };
  }

  private async tryReplaceWithGLB(
    url: string,
    anchorGroup: THREE.Object3D,
    options: LoadAssetOptions,
    onUpgraded?: (result: LoadedAssetResult) => void
  ): Promise<void> {
    try {
      const probe = await fetch(url, { method: 'HEAD' });
      const ct = probe.headers.get('content-type') ?? '';
      if (!probe.ok || ct.includes('text/html')) return;

      const gltf = await this.gltfLoader.loadAsync(url);
      const model = gltf.scene;

      if (options.rotationY) {
        model.rotation.y = options.rotationY;
      }

      if (options.targetSize) {
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const safeX = size.x > 0.001 ? options.targetSize.x / size.x : 1;
        const safeY = size.y > 0.001 ? options.targetSize.y / size.y : 1;
        const safeZ = size.z > 0.001 ? options.targetSize.z / size.z : 1;
        const uniformScale = Math.min(safeX, safeY, safeZ);
        model.scale.setScalar(uniformScale);
      }

      model.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.castShadow = options.castShadow ?? false;
          mesh.receiveShadow = options.receiveShadow ?? true;
        }
      });

      const parent = anchorGroup.parent;
      if (!parent) return;

      model.position.copy(anchorGroup.position);
      model.quaternion.copy(anchorGroup.quaternion);
      parent.remove(anchorGroup);
      parent.add(model);

      const colliders: THREE.Box3[] = [];
      if (options.computeCollider) {
        model.updateMatrixWorld(true);
        colliders.push(new THREE.Box3().setFromObject(model));
      }

      onUpgraded?.({
        object: model,
        colliders,
        isUpgraded: true
      });
    } catch {
      // Silently keep procedural fallback mesh
    }
  }
}
