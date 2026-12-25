import * as THREE from 'three';

export interface RainWindowUniforms {
  uTime: { value: number };
  uBusSpeed: { value: number };
  uStreetlightLeft: { value: number };
  uStreetlightRight: { value: number };
  uOpacity: { value: number };
  uSideBias: { value: number }; // -1 left window, +1 right window, 0 front windshield
  uCondensation: { value: number };
  uWiperAngle: { value: number };
  uDawnMix: { value: number };
}

/**
 * Photorealistic GLSL night rain-glass shader:
 * - Soft steam/condensation fog strongest along edges & window sill
 * - 3 layered rain elements: static clinging beads, slow coalescing drops, heavy streaking trails
 * - Trails & front windshield wiper arc physically wipe away condensation
 * - Zero pow(negative, 2.0) NaN risk: strictly uses sq(x) = x * x and IEEE-754 finite output clamps
 */
export function createRainWindowMaterial(sideBias: number): THREE.ShaderMaterial {
  const uniforms: RainWindowUniforms = {
    uTime: { value: 0.0 },
    uBusSpeed: { value: 1.0 },
    uStreetlightLeft: { value: 0.0 },
    uStreetlightRight: { value: 0.0 },
    uOpacity: { value: 0.92 },
    uSideBias: { value: sideBias },
    uCondensation: { value: 0.52 },
    uWiperAngle: { value: 0.0 },
    uDawnMix: { value: 0.0 }
  };

  return new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uBusSpeed;
      uniform float uStreetlightLeft;
      uniform float uStreetlightRight;
      uniform float uOpacity;
      uniform float uSideBias;
      uniform float uCondensation;
      uniform float uWiperAngle;
      uniform float uDawnMix;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float sq(float v) {
        return v * v;
      }

      float sanitizeFloat(float v, float maxVal) {
        return (v >= 0.0 && v <= maxVal) ? v : 0.0;
      }

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2d(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      // Layer of static clinging water beads (giọt mưa đọng)
      vec3 staticDrops(vec2 uv, float scaleX, float scaleY, float t) {
        vec2 st = vec2(uv.x * scaleX, uv.y * scaleY);
        vec2 id = floor(st);
        vec2 gv = fract(st) - 0.5;
        float n = hash21(id);
        vec2 offs = vec2(n - 0.5, fract(n * 34.5) - 0.5) * 0.56;
        vec2 d = (gv - offs) * vec2(1.0, 1.35);
        float rad = 0.09 + fract(n * 19.7) * 0.11;
        float pulse = smoothstep(0.0, 0.25, sin(t * 0.35 + n * 6.2831) * 0.5 + 0.5);
        float drop = smoothstep(rad, max(rad * 0.18, 0.0001), length(d)) * (0.45 + 0.55 * pulse);
        return vec3(d.x * drop * 2.8, d.y * drop * 2.8, drop);
      }

      // Moving rain drop + clear condensation streak trail
      vec3 slidingDrops(vec2 uv, float t, float speedShear, float scaleX, float scaleY) {
        vec2 st = vec2(uv.x * scaleX, uv.y * scaleY);
        st.x -= uv.y * speedShear;
        vec2 id = floor(st);
        vec2 gv = fract(st) - 0.5;

        float n = hash21(id);
        float dropTime = t * (0.55 + n * 0.72) + n * 6.2831;
        float y = -sin(dropTime + sin(dropTime + sin(dropTime) * 0.5)) * 0.38;
        float x = (n - 0.5) * 0.52 + sin(uv.y * 19.0 + n * 21.0) * 0.045;

        vec2 dropPos = vec2(x, y);
        vec2 d = (gv - dropPos) * vec2(1.0, 2.05);
        float drop = smoothstep(0.12, 0.015, length(d));

        float trailMask = smoothstep(y - 0.02, y + 0.5, gv.y) * smoothstep(0.56, y, gv.y);
        float trail = smoothstep(0.068, 0.01, abs(gv.x - x)) * trailMask * 0.72;

        return vec3(d.x * drop * 3.4, d.y * drop * 2.2, max(drop, trail));
      }

      void main() {
        float shear = uBusSpeed * (uSideBias == 0.0 ? 0.07 : 0.48 * uSideBias);
        float t = uTime * (0.58 + uBusSpeed * 0.58);

        vec3 dStatic = staticDrops(vUv, 34.0, 18.0, uTime);
        vec3 rMain = slidingDrops(vUv, t, shear, 9.5, 5.0);
        vec3 rFine = slidingDrops(vUv + vec2(0.41, 0.23), t * 1.28 + 3.7, shear * 1.15, 19.0, 9.5);

        float trailClear = clamp(rMain.z * 0.95 + rFine.z * 0.7, 0.0, 1.0);
        float beadMask = clamp(dStatic.z * 0.8 + trailClear, 0.0, 1.0);

        vec2 refractNormal = rMain.xy * 1.2 + rFine.xy * 0.85 + dStatic.xy * 0.75;
        vec2 uvDist = vUv + refractNormal * 0.16;

        // Deep stormy night sky, distant dark horizon & wet road — smoothly blends to golden dawn on True Ending
        float dawn = clamp(uDawnMix, 0.0, 1.0);
        vec3 skyTop = mix(vec3(0.008, 0.014, 0.024), vec3(0.45, 0.56, 0.72), dawn);
        vec3 horizon = mix(vec3(0.020, 0.030, 0.044), vec3(0.96, 0.68, 0.42), dawn);
        vec3 wetRoad = mix(vec3(0.012, 0.014, 0.020), vec3(0.24, 0.20, 0.18), dawn);
        vec3 bg = mix(wetRoad, horizon, smoothstep(0.16, 0.46, uvDist.y));
        bg = mix(bg, skyTop, smoothstep(0.45, 0.85, uvDist.y));

        // Use sq(x) instead of pow(x, 2.0) to eliminate ANGLE/WebGL NaN explosions!
        float scroll = uTime * uBusSpeed * 0.88;
        float band = fract(vWorldPos.z * 0.21 + scroll);
        float distantAmber = exp(-sq((band - 0.5) * 8.5)) *
                             exp(-sq((uvDist.y - 0.55) * 4.8));
        vec3 amberColor = vec3(1.0, 0.54, 0.18);

        float lampProx = uSideBias < 0.0
          ? uStreetlightLeft
          : (uSideBias > 0.0 ? uStreetlightRight : max(uStreetlightLeft, uStreetlightRight) * 0.45);
        lampProx = clamp(lampProx, 0.0, 1.5);
        float softBokeh = smoothstep(0.0, 0.85, 1.0 - abs(uvDist.y - 0.56) * 1.55);

        float tailGlow = uSideBias == 0.0
          ? exp(-sq((uvDist.x - 0.5 + sin(uTime * 0.35) * 0.18) * 5.8)) *
            exp(-sq((uvDist.y - 0.35) * 9.5)) * 0.42
          : 0.0;

        vec3 col = bg;
        col += amberColor * (distantAmber * 0.42 * max(uBusSpeed, 0.0) + lampProx * softBokeh * 0.98);
        col += vec3(0.92, 0.16, 0.18) * tailGlow;

        // Subtle steam condensation mist strongest near borders & window sill
        float edgeDist = min(min(vUv.x, 1.0 - vUv.x), vUv.y * 0.85);
        float edgeCond = smoothstep(0.38, 0.0, edgeDist);
        float cloud = noise2d(vUv * 6.5 + vec2(0.0, 1.3)) * 0.65 + noise2d(vUv * 13.0) * 0.35;
        float fogMask = clamp((edgeCond * 0.85 + 0.28) * cloud * uCondensation, 0.0, 0.72);

        if (uSideBias == 0.0) {
          float wiperL = length(vUv - vec2(0.24, 0.04));
          float wiperR = length(vUv - vec2(0.76, 0.04));
          float arcClear = smoothstep(0.66, 0.58, min(wiperL, wiperR)) * smoothstep(0.06, 0.14, vUv.y);
          fogMask *= (1.0 - arcClear * 0.82);
          beadMask *= (1.0 - arcClear * 0.45);
          fogMask *= 0.85 + 0.15 * abs(uWiperAngle);
        }

        fogMask *= (1.0 - trailClear * 0.85);
        fogMask *= (1.0 - dawn * 0.78);
        vec3 steamTint = mix(vec3(0.055, 0.075, 0.095), vec3(0.92, 0.76, 0.54), dawn) + amberColor * (lampProx * 0.18 * (1.0 - dawn));
        col = mix(col, steamTint, fogMask);

        float dropRim = clamp(length(refractNormal) * 1.4, 0.0, 1.0);
        vec3 dropHighlight = vec3(0.38, 0.48, 0.58) * 0.48 + amberColor * (lampProx * 1.65 + distantAmber * 0.85);
        col += dropHighlight * (beadMask * 0.42 + dropRim * 0.58) * (1.0 - dawn * 0.82);

        // Final finite clamp & NaN strip guarantees clean HDR input into UnrealBloomPass
        col = clamp(col, vec3(0.0), vec3(6.0));
        col.r = sanitizeFloat(col.r, 6.0);
        col.g = sanitizeFloat(col.g, 6.0);
        col.b = sanitizeFloat(col.b, 6.0);

        float baseAlpha = clamp(uOpacity * (0.64 + fogMask * 0.28 + beadMask * 0.24), 0.46, 0.96);
        float alpha = mix(baseAlpha, 0.28, dawn);
        alpha = sanitizeFloat(alpha, 1.0);

        gl_FragColor = vec4(col, alpha);
      }
    `
  });
}
