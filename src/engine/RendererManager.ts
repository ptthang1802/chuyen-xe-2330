import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { GraphicsQuality } from '../types/game';

/**
 * Lightweight pre-bloom sanitizer pass:
 * Eliminates any NaN / Infinity values from grazing PBR normals or custom shaders
 * BEFORE UnrealBloomPass downsamples mipmaps, preventing black patch explosions.
 */
const HdrSanitizeShader = {
  uniforms: {
    tDiffuse: { value: null }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;

    float safeChannel(float v) {
      return (v >= 0.0 && v <= 10.0) ? v : 0.0;
    }

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = vec3(safeChannel(tex.r), safeChannel(tex.g), safeChannel(tex.b));
      float a = (tex.a >= 0.0 && tex.a <= 1.0) ? tex.a : 1.0;
      gl_FragColor = vec4(clamp(c, vec3(0.0), vec3(10.0)), a);
    }
  `
};

/**
 * Dark Photorealistic Horror night-camera post-processing pass (Outlast / RE7 / GTA V night):
 * - Mild desaturation + cold damp slate shadows & grounded sodium highlights
 * - Fine low-light sensor Film Grain (heavier in dark shadows)
 * - 4-corner dark Vignette
 * - Very subtle edge radial Chromatic Aberration
 * - Fully NaN/Inf guarded output clamped to [0.0, 1.0]
 */
const HorrorCinemaShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0.0 },
    uGrainStrength: { value: 0.022 },
    uVignetteStrength: { value: 0.52 },
    uChromaticStrength: { value: 0.0034 },
    uShakeTint: { value: 0.0 },
    uDawnMix: { value: 0.0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrainStrength;
    uniform float uVignetteStrength;
    uniform float uChromaticStrength;
    uniform float uShakeTint;
    uniform float uDawnMix;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453123);
    }

    float safe01(float v) {
      return (v >= 0.0 && v <= 1.0) ? v : 0.0;
    }

    void main() {
      vec2 centered = clamp(vUv, vec2(0.0), vec2(1.0)) - 0.5;
      float dist = length(centered);

      float caPower = (max(uChromaticStrength, 0.0) + max(uShakeTint, 0.0) * 0.01) * (dist * dist * 2.1);
      vec2 caOffset = centered * clamp(caPower, 0.0, 0.04);

      vec3 col;
      if (caPower > 0.0001) {
        col.r = texture2D(tDiffuse, clamp(vUv + caOffset, vec2(0.0), vec2(1.0))).r;
        col.g = texture2D(tDiffuse, clamp(vUv, vec2(0.0), vec2(1.0))).g;
        col.b = texture2D(tDiffuse, clamp(vUv - caOffset, vec2(0.0), vec2(1.0))).b;
      } else {
        col = texture2D(tDiffuse, clamp(vUv, vec2(0.0), vec2(1.0))).rgb;
      }

      col = vec3(
        (col.r >= 0.0 && col.r <= 64.0) ? col.r : 0.0,
        (col.g >= 0.0 && col.g <= 64.0) ? col.g : 0.0,
        (col.b >= 0.0 && col.b <= 64.0) ? col.b : 0.0
      );

      float dawn = clamp(uDawnMix, 0.0, 1.0);
      float luma = clamp(dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
      col = mix(vec3(luma), col, mix(0.80, 1.05, dawn));
      col = clamp(col, vec3(0.0), vec3(1.0));
      col = mix(col, col * col * (3.0 - 2.0 * col), mix(0.24, 0.08, dawn));
      col += mix(vec3(-0.006, 0.003, 0.014), vec3(0.018, 0.010, -0.004), dawn) * (1.0 - smoothstep(0.0, 0.68, luma));
      col += mix(vec3(0.016, 0.006, -0.008), vec3(0.036, 0.022, 0.0), dawn) * smoothstep(0.48, 0.96, luma);

      float vig = smoothstep(0.24, 0.93, dist * 1.15);
      col *= 1.0 - clamp(vig * uVignetteStrength * (1.0 - dawn * 0.68), 0.0, 0.85);
      col += vec3(0.28, 0.016, 0.024) * vig * clamp(uShakeTint, 0.0, 1.0);

      float activeGrain = uGrainStrength * (1.0 - dawn * 0.72);
      if (activeGrain > 0.001) {
        float g1 = rand(vUv * 760.0 + vec2(fract(uTime * 11.7), fract(uTime * 8.3)));
        float g2 = rand(vUv * 410.0 - vec2(fract(uTime * 6.1), fract(uTime * 13.7)));
        float grain = ((g1 + g2) * 0.5 - 0.5) * activeGrain * (1.0 - luma * 0.58);
        col += grain;
      }

      col = clamp(col, vec3(0.0), vec3(1.0));
      gl_FragColor = vec4(safe01(col.r), safe01(col.g), safe01(col.b), 1.0);
    }
  `
};

export class RendererManager {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private cinemaPass: ShaderPass | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private quality: GraphicsQuality = 'medium';
  private usePostProcessing = true;
  private shadowMapSize = 1024;
  private onResizeCallbacks = new Set<() => void>();
  private resizeTimers: number[] = [];

  constructor(canvas: HTMLCanvasElement, initialQuality: GraphicsQuality = 'medium') {
    this.quality = initialQuality;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: initialQuality !== 'low',
      powerPreference: 'high-performance',
      alpha: false
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x010306);
    this.scene.fog = new THREE.FogExp2(0x02050a, 0.048);

    const { width, height } = this.getViewportSize();
    // near = 0.05 avoids clipping close objects; far = 250 avoids cutting rear bus / highway fog
    this.camera = new THREE.PerspectiveCamera(68, width / Math.max(height, 1), 0.05, 250);

    this.buildNightEnvironment();
    this.setupComposer(width, height);
    this.applyQuality(initialQuality);

    window.addEventListener('resize', this.handleResize, { passive: true });
    window.addEventListener('orientationchange', this.handleOrientationChange, { passive: true });
    window.visualViewport?.addEventListener('resize', this.handleResize, { passive: true });
  }

  private getViewportSize(): { width: number; height: number } {
    const parent = this.renderer.domElement.parentElement;
    const width = Math.max(1, Math.round(parent?.clientWidth || window.innerWidth || 1280));
    const height = Math.max(1, Math.round(parent?.clientHeight || window.innerHeight || 720));
    return { width, height };
  }

  private buildNightEnvironment(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x020408);

    const disposables: { dispose: () => void }[] = [];
    const track = <T extends { dispose: () => void }>(obj: T): T => {
      disposables.push(obj);
      return obj;
    };

    const dome = new THREE.Mesh(
      track(new THREE.SphereGeometry(12, 16, 12)),
      track(new THREE.MeshBasicMaterial({ color: 0x04070e, side: THREE.BackSide }))
    );
    envScene.add(dome);

    const coldDiffuserMat = track(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.24, 0.36, 0.48) })
    );
    const ledGeo = track(new THREE.PlaneGeometry(0.42, 11.0));
    for (const sx of [-1.15, 1.15]) {
      const strip = new THREE.Mesh(ledGeo, coldDiffuserMat);
      strip.position.set(sx, 3.8, 0);
      strip.rotation.x = Math.PI * 0.5;
      envScene.add(strip);
    }

    const amberMat = track(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.32, 0.56, 0.14) })
    );
    const sideCardGeo = track(new THREE.PlaneGeometry(6.5, 1.4));
    const leftAmber = new THREE.Mesh(sideCardGeo, amberMat);
    leftAmber.position.set(-5.8, 1.1, 1.2);
    leftAmber.rotation.y = Math.PI * 0.5;
    envScene.add(leftAmber);

    const rightAmber = new THREE.Mesh(sideCardGeo, amberMat);
    rightAmber.position.set(5.8, 0.9, -1.8);
    rightAmber.rotation.y = -Math.PI * 0.5;
    envScene.add(rightAmber);

    const redMat = track(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.10, 0.14) })
    );
    const frontRed = new THREE.Mesh(track(new THREE.PlaneGeometry(1.6, 0.55)), redMat);
    frontRed.position.set(0, 2.2, 5.8);
    frontRed.rotation.y = Math.PI;
    envScene.add(frontRed);

    const floorBounce = new THREE.Mesh(
      track(new THREE.PlaneGeometry(16, 16)),
      track(new THREE.MeshBasicMaterial({ color: 0x020305 }))
    );
    floorBounce.rotation.x = -Math.PI * 0.5;
    floorBounce.position.y = -2.5;
    envScene.add(floorBounce);

    this.envRenderTarget = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    if ('environmentIntensity' in this.scene) {
      this.scene.environmentIntensity = 0.72;
    }

    for (const d of disposables) d.dispose();
    pmrem.dispose();
  }

  private setupComposer(width: number, height: number): void {
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));

    // Pre-bloom HDR NaN/Inf sanitizer prevents black rectangle bloom explosions
    composer.addPass(new ShaderPass(HdrSanitizeShader));

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.30,
      0.40,
      0.85
    );
    composer.addPass(bloomPass);

    composer.addPass(new OutputPass());

    const cinemaPass = new ShaderPass(HorrorCinemaShader);
    composer.addPass(cinemaPass);

    this.composer = composer;
    this.bloomPass = bloomPass;
    this.cinemaPass = cinemaPass;
  }

  getQuality(): GraphicsQuality {
    return this.quality;
  }

  getShadowMapSize(): number {
    return this.shadowMapSize;
  }

  setFogDensity(density: number): void {
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = density;
    }
  }

  /** Smoothly shifts sky, fog & post-processing between midnight horror, golden dawn (True Ending) or 05:00 mist (Normal Ending). */
  setDawnAtmosphere(dawnMix: number, roadsideMode = false): void {
    const t = Math.max(0, Math.min(1, dawnMix));
    const nightBg = new THREE.Color(0x010306);
    const nightFog = new THREE.Color(0x02050a);
    const targetBg = new THREE.Color(roadsideMode ? 0x5c6d7a : 0xe8b474);
    const targetFog = new THREE.Color(roadsideMode ? 0x6c7f8c : 0xd8a66e);

    const bg = nightBg.lerp(targetBg, t);
    const fg = nightFog.lerp(targetFog, t);
    this.scene.background = bg;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(fg);
      const targetDensity = roadsideMode ? 0.036 : 0.016;
      this.scene.fog.density = THREE.MathUtils.lerp(0.048, targetDensity, t);
    }

    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.94, roadsideMode ? 1.04 : 1.12, t);
    if (this.cinemaPass) {
      this.cinemaPass.uniforms.uDawnMix.value = t;
    }
  }

  applyQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    const dpr = window.devicePixelRatio || 1;

    if (quality === 'low') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.0));
      this.renderer.shadowMap.enabled = false;
      this.shadowMapSize = 512;
      this.usePostProcessing = false;
    } else if (quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.35));
      this.renderer.shadowMap.enabled = true;
      this.shadowMapSize = 1024;
      this.usePostProcessing = true;
      if (this.bloomPass) {
        this.bloomPass.enabled = true;
        this.bloomPass.strength = 0.25;
        this.bloomPass.radius = 0.38;
        this.bloomPass.threshold = 0.85;
      }
      if (this.cinemaPass) {
        this.cinemaPass.uniforms.uGrainStrength.value = 0.016;
        this.cinemaPass.uniforms.uVignetteStrength.value = 0.50;
        this.cinemaPass.uniforms.uChromaticStrength.value = 0.0028;
      }
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2.0));
      this.renderer.shadowMap.enabled = true;
      this.shadowMapSize = 2048;
      this.usePostProcessing = true;
      if (this.bloomPass) {
        this.bloomPass.enabled = true;
        this.bloomPass.strength = 0.30;
        this.bloomPass.radius = 0.40;
        this.bloomPass.threshold = 0.85;
      }
      if (this.cinemaPass) {
        this.cinemaPass.uniforms.uGrainStrength.value = 0.028;
        this.cinemaPass.uniforms.uVignetteStrength.value = 0.56;
        this.cinemaPass.uniforms.uChromaticStrength.value = 0.0038;
      }
    }

    this.handleResize();
    for (const cb of this.onResizeCallbacks) cb();
  }

  onQualityOrResize(cb: () => void): () => void {
    this.onResizeCallbacks.add(cb);
    return () => this.onResizeCallbacks.delete(cb);
  }

  setTensionTint(value: number): void {
    if (this.cinemaPass) {
      this.cinemaPass.uniforms.uShakeTint.value = Math.max(0, Math.min(1, value));
    }
  }

  private handleOrientationChange = (): void => {
    this.handleResize();
    // Mobile WebViews often settle viewport dimensions ~100-320ms after rotation
    for (const id of this.resizeTimers) window.clearTimeout(id);
    this.resizeTimers = [
      window.setTimeout(this.handleResize, 100),
      window.setTimeout(this.handleResize, 320)
    ];
  };

  private handleResize = (): void => {
    const { width, height } = this.getViewportSize();
    const pr = this.renderer.getPixelRatio();
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(Math.max(1, Math.round(width * pr)), Math.max(1, Math.round(height * pr)));
    }
  };

  render(elapsedSec: number): void {
    if (this.usePostProcessing && this.composer) {
      if (this.cinemaPass) {
        this.cinemaPass.uniforms.uTime.value = elapsedSec;
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    for (const id of this.resizeTimers) window.clearTimeout(id);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    this.envRenderTarget?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
