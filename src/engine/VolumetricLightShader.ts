import * as THREE from 'three';

export interface VolumetricLightParams {
  color: THREE.ColorRepresentation;
  opacity?: number;
  falloff?: number;
  edgeSoftness?: number;
  noiseStrength?: number;
}

export interface VolumetricLightUniforms {
  uColor: { value: THREE.Color };
  uIntensity: { value: number };
  uTime: { value: number };
  uFalloff: { value: number };
  uEdgeSoftness: { value: number };
  uNoiseStrength: { value: number };
}

/**
 * Lightweight fake volumetric light-cone shader using Fresnel grazing fade,
 * longitudinal emitter attenuation, and subtle drifting night mist modulation.
 * Fully guarded against NaN / Infinity on mobile and desktop ANGLE WebGL drivers.
 */
export function createVolumetricLightMaterial(params: VolumetricLightParams): THREE.ShaderMaterial {
  const uniforms: VolumetricLightUniforms = {
    uColor: { value: new THREE.Color(params.color) },
    uIntensity: { value: params.opacity ?? 0.24 },
    uTime: { value: 0.0 },
    uFalloff: { value: params.falloff ?? 1.85 },
    uEdgeSoftness: { value: params.edgeSoftness ?? 1.85 },
    uNoiseStrength: { value: params.noiseStrength ?? 0.22 }
  };

  return new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      vec3 safeNormalize(vec3 v) {
        float len = length(v);
        return len > 0.0001 ? v / max(len, 0.0001) : vec3(0.0, 0.0, 1.0);
      }

      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = safeNormalize(normalMatrix * normal);
        vViewDir = safeNormalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uTime;
      uniform float uFalloff;
      uniform float uEdgeSoftness;
      uniform float uNoiseStrength;

      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      vec3 safeNormalize(vec3 v) {
        float len = length(v);
        return len > 0.0001 ? v / max(len, 0.0001) : vec3(0.0, 0.0, 1.0);
      }

      float sanitizeFloat(float v, float maxVal) {
        return (v >= 0.0 && v <= maxVal) ? v : 0.0;
      }

      void main() {
        vec3 n = safeNormalize(vNormalView);
        vec3 vd = safeNormalize(vViewDir);
        float ndotv = abs(dot(n, vd));

        // Guard pow() base strictly positive to prevent NaN (0.0^x on some GPUs)
        float fresnel = pow(max(clamp(ndotv, 0.0, 1.0), 0.0001), max(uEdgeSoftness, 0.01));

        float uvY = clamp(vUv.y, 0.0, 1.0);
        float distFade = pow(max(uvY, 0.0001), max(uFalloff, 0.01));
        float apexSoft = smoothstep(1.0, 0.88, uvY);
        float bottomSoft = smoothstep(0.0, 0.14, uvY);

        float mistA = sin(uvY * 13.0 - uTime * 1.15 + sin(vUv.x * 18.84955 + uTime * 0.45));
        float mistB = cos(uvY * 23.0 + uTime * 0.72 + vUv.x * 12.56637);
        float mist = clamp(1.0 - uNoiseStrength + uNoiseStrength * (0.5 + 0.3 * mistA + 0.2 * mistB), 0.0, 1.5);

        float alpha = clamp(fresnel * distFade * apexSoft * bottomSoft * mist * max(uIntensity, 0.0), 0.0, 1.0);
        alpha = sanitizeFloat(alpha, 1.0);
        if (alpha < 0.002) discard;

        vec3 rgb = clamp(uColor * alpha, vec3(0.0), vec3(4.0));
        rgb.r = sanitizeFloat(rgb.r, 4.0);
        rgb.g = sanitizeFloat(rgb.g, 4.0);
        rgb.b = sanitizeFloat(rgb.b, 4.0);

        gl_FragColor = vec4(rgb, alpha);
      }
    `
  });
}

/**
 * Creates an open-ended volumetric cone mesh whose pivot (0,0,0) sits right at the
 * light emitter apex, pointing downward along -Y (rotate as needed for headlights/windows).
 * Recomputes bounds and disables frustum culling so cones never pop out during rotation.
 */
export function createVolumetricCone(
  topRadius: number,
  bottomRadius: number,
  length: number,
  color: THREE.ColorRepresentation,
  opacity: number,
  falloff = 1.8,
  edgeSoftness = 1.8,
  radialSegments = 22
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, length, radialSegments, 1, true);
  geo.translate(0, -length * 0.5, 0);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const material = createVolumetricLightMaterial({
    color,
    opacity,
    falloff,
    edgeSoftness
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return { mesh, material };
}
