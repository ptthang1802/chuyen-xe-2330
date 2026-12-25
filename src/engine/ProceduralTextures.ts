import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

interface CanvasPair {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
}

function makeCanvas(width: number, height: number): CanvasPair {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (ctx) return { canvas, ctx };
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function toTexture(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Computes a fast tangent-space RGB normal map from a grayscale height/bump canvas
 * using a 3x3 Sobel kernel so grazing flashlight & streetlight beams reveal sharp 3D relief.
 */
function createNormalMapFromHeightCanvas(
  heightPair: CanvasPair,
  strength: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = heightPair.canvas.width;
  const h = heightPair.canvas.height;
  const src = heightPair.ctx.getImageData(0, 0, w, h).data;
  const outPair = makeCanvas(w, h);
  const dstImg = outPair.ctx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    const ym1 = ((y - 1 + h) % h) * w;
    const y0 = y * w;
    const yp1 = ((y + 1) % h) * w;

    for (let x = 0; x < w; x++) {
      const xm1 = (x - 1 + w) % w;
      const xp1 = (x + 1) % w;

      const tl = src[(ym1 + xm1) * 4] * 0.00392157;
      const t = src[(ym1 + x) * 4] * 0.00392157;
      const tr = src[(ym1 + xp1) * 4] * 0.00392157;
      const l = src[(y0 + xm1) * 4] * 0.00392157;
      const r = src[(y0 + xp1) * 4] * 0.00392157;
      const bl = src[(yp1 + xm1) * 4] * 0.00392157;
      const b = src[(yp1 + x) * 4] * 0.00392157;
      const br = src[(yp1 + xp1) * 4] * 0.00392157;

      // Unused helper guard omitted; keep direct typed-array reads for max speed
      void sample;
      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      const nx = -dx * strength;
      const ny = -dy * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);

      const idx = (y0 + x) * 4;
      dst[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outPair.ctx.putImageData(dstImg, 0, 0);
  return toTexture(outPair.canvas, false, repeatX, repeatY);
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** 512x512 dark worn charcoal-navy faux leather with creases, stitches, oil wear & normal map */
export function createSleeperLeatherPBR(repeatX = 1, repeatY = 1): PBRTextureSet {
  const size = 512;
  const color = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = seededRand(101);

  color.ctx.fillStyle = '#11151f';
  color.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#929292';
  rough.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);

  // Uneven oily skin wear / grime blotches
  for (let i = 0; i < 40; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const r = 38 + rng() * 115;
    const g = color.ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    const tint = rng() > 0.45 ? 'rgba(30, 38, 56, 0.16)' : 'rgba(4, 5, 10, 0.28)';
    g.addColorStop(0, tint);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    color.ctx.fillStyle = g;
    color.ctx.fillRect(0, 0, size, size);

    const rg = rough.ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    const wornShine = rng() > 0.42 ? 'rgba(58,58,58,0.44)' : 'rgba(204,204,204,0.32)';
    rg.addColorStop(0, wornShine);
    rg.addColorStop(1, 'rgba(128,128,128,0)');
    rough.ctx.fillStyle = rg;
    rough.ctx.fillRect(0, 0, size, size);
  }

  // Dense leather pebble grain pores
  for (let i = 0; i < 18000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 0.8 + rng() * 2.1;
    const h = 0.8 + rng() * 1.9;
    const v = Math.floor((rng() - 0.5) * 24);
    color.ctx.fillStyle = `rgb(${18 + v}, ${22 + v}, ${34 + v})`;
    color.ctx.fillRect(x, y, w, h);

    const rv = 84 + Math.floor(rng() * 96);
    rough.ctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rough.ctx.fillRect(x, y, w, h);

    const bv = 86 + Math.floor(rng() * 88);
    bump.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bump.ctx.fillRect(x, y, w, h);
  }

  // Deep curved leather wrinkle creases & cracked vinyl micro-lines
  for (let i = 0; i < 185; i++) {
    const x0 = rng() * size;
    const y0 = rng() * size;
    const len = 26 + rng() * 86;
    const ang = (rng() - 0.5) * 1.8;
    const cx = x0 + Math.cos(ang) * len * 0.5 + (rng() - 0.5) * 20;
    const cy = y0 + Math.sin(ang) * len * 0.5 + (rng() - 0.5) * 20;
    const x1 = x0 + Math.cos(ang) * len;
    const y1 = y0 + Math.sin(ang) * len;

    color.ctx.strokeStyle = `rgba(3, 4, 9, ${0.24 + rng() * 0.34})`;
    color.ctx.lineWidth = 0.9 + rng() * 1.3;
    color.ctx.beginPath();
    color.ctx.moveTo(x0, y0);
    color.ctx.quadraticCurveTo(cx, cy, x1, y1);
    color.ctx.stroke();

    bump.ctx.strokeStyle = 'rgb(20,20,20)';
    bump.ctx.lineWidth = 1.4 + rng() * 1.3;
    bump.ctx.beginPath();
    bump.ctx.moveTo(x0, y0);
    bump.ctx.quadraticCurveTo(cx, cy, x1, y1);
    bump.ctx.stroke();

    bump.ctx.strokeStyle = 'rgba(225,225,225,0.34)';
    bump.ctx.lineWidth = 1.0;
    bump.ctx.beginPath();
    bump.ctx.moveTo(x0 + 1.2, y0 + 1.2);
    bump.ctx.quadraticCurveTo(cx + 1.2, cy + 1.2, x1 + 1.2, y1 + 1.2);
    bump.ctx.stroke();
  }

  // Horizontal quilted bolster seams with double stitching & grime pockets
  const ribs = 6;
  const ribH = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const y = i * ribH;
    const grad = color.ctx.createLinearGradient(0, y, 0, y + ribH);
    grad.addColorStop(0, 'rgba(2,3,8,0.82)');
    grad.addColorStop(0.14, 'rgba(22,28,44,0.08)');
    grad.addColorStop(0.5, 'rgba(46,56,82,0.16)');
    grad.addColorStop(0.86, 'rgba(8,10,18,0.44)');
    grad.addColorStop(1, 'rgba(2,3,6,0.86)');
    color.ctx.fillStyle = grad;
    color.ctx.fillRect(0, y, size, ribH);

    // Double stitch perforations
    color.ctx.strokeStyle = 'rgba(82, 96, 128, 0.34)';
    color.ctx.lineWidth = 1.2;
    color.ctx.setLineDash([6, 5]);
    color.ctx.beginPath();
    color.ctx.moveTo(0, y + 6);
    color.ctx.lineTo(size, y + 6);
    color.ctx.moveTo(0, y + ribH - 5);
    color.ctx.lineTo(size, y + ribH - 5);
    color.ctx.stroke();
    color.ctx.setLineDash([]);

    const bGrad = bump.ctx.createLinearGradient(0, y, 0, y + ribH);
    bGrad.addColorStop(0, 'rgb(12,12,12)');
    bGrad.addColorStop(0.16, 'rgb(176,176,176)');
    bGrad.addColorStop(0.52, 'rgb(228,228,228)');
    bGrad.addColorStop(0.88, 'rgb(84,84,84)');
    bGrad.addColorStop(1, 'rgb(12,12,12)');
    bump.ctx.fillStyle = bGrad;
    bump.ctx.fillRect(0, y, size, ribH);

    const rGrad = rough.ctx.createLinearGradient(0, y, 0, y + ribH);
    rGrad.addColorStop(0, 'rgb(235,235,235)');
    rGrad.addColorStop(0.45, 'rgb(74,74,74)');
    rGrad.addColorStop(1, 'rgb(235,235,235)');
    rough.ctx.fillStyle = rGrad;
    rough.ctx.fillRect(0, y, size, ribH);
  }

  return {
    map: toTexture(color.canvas, true, repeatX, repeatY),
    normalMap: createNormalMapFromHeightCanvas(bump, 2.2, repeatX, repeatY),
    roughnessMap: toTexture(rough.canvas, false, repeatX, repeatY),
    bumpMap: toTexture(bump.canvas, false, repeatX, repeatY)
  };
}

/** 512x512 damp dark burgundy-slate woven curtain cloth with hem grime & normal map */
export function createCurtainFabricPBR(repeatX = 1, repeatY = 1): PBRTextureSet {
  const size = 512;
  const color = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = seededRand(202);

  color.ctx.fillStyle = '#2a1119';
  color.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#e4e4e4';
  rough.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 2) {
    const shade = (x % 4 === 0 ? 1 : -1) * (4 + Math.floor(rng() * 5));
    color.ctx.fillStyle = `rgb(${42 + shade}, ${17 + Math.floor(shade * 0.4)}, ${25 + Math.floor(shade * 0.5)})`;
    color.ctx.fillRect(x, 0, 2, size);
    const bv = 128 + shade * 5;
    bump.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bump.ctx.fillRect(x, 0, 2, size);
  }

  for (let y = 0; y < size; y += 3) {
    const alpha = 0.045 + rng() * 0.07;
    color.ctx.fillStyle = y % 6 === 0 ? `rgba(225,195,190,${alpha})` : `rgba(6,2,4,${alpha * 1.5})`;
    color.ctx.fillRect(0, y, size, 1.5);
    const bv = y % 6 === 0 ? 162 : 92;
    bump.ctx.fillStyle = `rgba(${bv},${bv},${bv},0.5)`;
    bump.ctx.fillRect(0, y, size, 1.5);
  }

  for (let i = 0; i < 22; i++) {
    const cx = rng() * size;
    const w = 14 + rng() * 30;
    const g = color.ctx.createLinearGradient(cx - w, 0, cx + w, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(8,2,5,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    color.ctx.fillStyle = g;
    color.ctx.fillRect(cx - w, 0, w * 2, size);
  }

  const hemGrad = color.ctx.createLinearGradient(0, size * 0.68, 0, size);
  hemGrad.addColorStop(0, 'rgba(0,0,0,0)');
  hemGrad.addColorStop(1, 'rgba(6, 9, 7, 0.68)');
  color.ctx.fillStyle = hemGrad;
  color.ctx.fillRect(0, size * 0.68, size, size * 0.32);

  color.ctx.fillStyle = 'rgba(138, 102, 56, 0.22)';
  color.ctx.fillRect(0, size - 48, size, 7);
  color.ctx.fillRect(0, size - 28, size, 3);
  for (let x = 10; x < size; x += 40) {
    color.ctx.strokeStyle = 'rgba(148, 110, 60, 0.24)';
    color.ctx.lineWidth = 2;
    color.ctx.strokeRect(x, size - 72, 16, 16);
  }

  for (let i = 0; i < 14; i++) {
    const cx = rng() * size;
    const cy = size * (0.68 + rng() * 0.32);
    const r = 18 + rng() * 48;
    const rg = rough.ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    rg.addColorStop(0, 'rgba(110,110,110,0.88)');
    rg.addColorStop(1, 'rgba(228,228,228,0)');
    rough.ctx.fillStyle = rg;
    rough.ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  return {
    map: toTexture(color.canvas, true, repeatX, repeatY),
    normalMap: createNormalMapFromHeightCanvas(bump, 1.6, repeatX, repeatY),
    roughnessMap: toTexture(rough.canvas, false, repeatX, repeatY),
    bumpMap: toTexture(bump.canvas, false, repeatX, repeatY)
  };
}

/** 512x512 wet dark scuffed PVC aisle floor with deep gouges, puddles, grime & normal map */
export function createAisleFloorPBR(repeatX = 1, repeatY = 6): PBRTextureSet {
  const size = 512;
  const color = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = seededRand(303);

  color.ctx.fillStyle = '#0d1016';
  color.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#9e9e9e';
  rough.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#707070';
  bump.ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 24) {
    color.ctx.fillStyle = '#171c26';
    color.ctx.fillRect(x + 3, 0, 10, size);
    color.ctx.fillStyle = '#07090e';
    color.ctx.fillRect(x + 13, 0, 11, size);

    bump.ctx.fillStyle = '#e5e5e5';
    bump.ctx.fillRect(x + 3, 0, 10, size);
    bump.ctx.fillStyle = '#242424';
    bump.ctx.fillRect(x + 13, 0, 11, size);
  }

  for (let i = 0; i < 6500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const bright = 36 + Math.floor(rng() * 68);
    color.ctx.fillStyle = `rgba(${bright}, ${bright + 8}, ${bright + 18}, 0.24)`;
    color.ctx.fillRect(x, y, 2.2, 2.2);
  }

  // Deep muddy boot & luggage scratch gouges along the aisle
  for (let i = 0; i < 210; i++) {
    const x0 = rng() * size;
    const y0 = rng() * size;
    const len = 20 + rng() * 105;
    const ang = (rng() - 0.5) * 2.4;
    const x1 = x0 + Math.cos(ang) * len;
    const y1 = y0 + Math.sin(ang) * len;

    color.ctx.strokeStyle = rng() > 0.35 ? 'rgba(84, 92, 108, 0.22)' : 'rgba(4, 5, 8, 0.5)';
    color.ctx.lineWidth = 0.8 + rng() * 1.6;
    color.ctx.beginPath();
    color.ctx.moveTo(x0, y0);
    color.ctx.lineTo(x1, y1);
    color.ctx.stroke();

    bump.ctx.strokeStyle = 'rgb(16,16,16)';
    bump.ctx.lineWidth = 1.4;
    bump.ctx.beginPath();
    bump.ctx.moveTo(x0, y0);
    bump.ctx.lineTo(x1, y1);
    bump.ctx.stroke();

    rough.ctx.strokeStyle = 'rgba(228,228,228,0.48)';
    rough.ctx.lineWidth = 1.5;
    rough.ctx.beginPath();
    rough.ctx.moveTo(x0, y0);
    rough.ctx.lineTo(x1, y1);
    rough.ctx.stroke();
  }

  // Glossy wet rainwater puddles (roughness down to ~18/255 for mirror-like cold reflections)
  for (let i = 0; i < 28; i++) {
    const cx = 56 + rng() * (size - 112);
    const cy = rng() * size;
    const r = 24 + rng() * 68;
    const cg = color.ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    cg.addColorStop(0, 'rgba(4, 6, 10, 0.62)');
    cg.addColorStop(1, 'rgba(4, 6, 10, 0)');
    color.ctx.fillStyle = cg;
    color.ctx.beginPath();
    color.ctx.arc(cx, cy, r, 0, Math.PI * 2);
    color.ctx.fill();

    const rg = rough.ctx.createRadialGradient(cx, cy, 3, cx, cy, r);
    rg.addColorStop(0, 'rgba(18,18,18,0.98)');
    rg.addColorStop(1, 'rgba(158,158,158,0)');
    rough.ctx.fillStyle = rg;
    rough.ctx.beginPath();
    rough.ctx.arc(cx, cy, r, 0, Math.PI * 2);
    rough.ctx.fill();
  }

  // Heavy dirt & mildew along baseboard edges
  const leftGrime = color.ctx.createLinearGradient(0, 0, 64, 0);
  leftGrime.addColorStop(0, 'rgba(4, 7, 5, 0.92)');
  leftGrime.addColorStop(1, 'rgba(4, 7, 5, 0)');
  color.ctx.fillStyle = leftGrime;
  color.ctx.fillRect(0, 0, 64, size);

  const rightGrime = color.ctx.createLinearGradient(size, 0, size - 64, 0);
  rightGrime.addColorStop(0, 'rgba(4, 7, 5, 0.92)');
  rightGrime.addColorStop(1, 'rgba(4, 7, 5, 0)');
  color.ctx.fillStyle = rightGrime;
  color.ctx.fillRect(size - 64, 0, 64, size);

  return {
    map: toTexture(color.canvas, true, repeatX, repeatY),
    normalMap: createNormalMapFromHeightCanvas(bump, 2.4, repeatX, repeatY),
    roughnessMap: toTexture(rough.canvas, false, repeatX, repeatY),
    bumpMap: toTexture(bump.canvas, false, repeatX, repeatY)
  };
}

/** 512x512 molded ABS bus interior walls with damp condensation streaks, baseboard mold & normal map */
export function createCabinWallGrimePBR(repeatX = 3, repeatY = 1): PBRTextureSet {
  const size = 512;
  const color = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = seededRand(707);

  color.ctx.fillStyle = '#151a24';
  color.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#b8b8b8';
  rough.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 10500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const d = Math.floor((rng() - 0.5) * 18);
    color.ctx.fillStyle = `rgb(${21 + d}, ${26 + d}, ${36 + d})`;
    color.ctx.fillRect(x, y, 2, 2);

    const bv = 112 + Math.floor(rng() * 40);
    bump.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bump.ctx.fillRect(x, y, 2, 2);
  }

  for (let x = 0; x < size; x += 256) {
    color.ctx.fillStyle = 'rgba(4, 5, 10, 0.8)';
    color.ctx.fillRect(x, 0, 4, size);
    bump.ctx.fillStyle = '#181818';
    bump.ctx.fillRect(x, 0, 4, size);
  }

  for (let i = 0; i < 48; i++) {
    const sx = rng() * size;
    const sh = 95 + rng() * 280;
    const sg = color.ctx.createLinearGradient(sx, 0, sx, sh);
    sg.addColorStop(0, 'rgba(5, 9, 12, 0.54)');
    sg.addColorStop(1, 'rgba(5, 9, 12, 0)');
    color.ctx.fillStyle = sg;
    color.ctx.fillRect(sx, 0, 2 + rng() * 5, sh);

    const rg = rough.ctx.createLinearGradient(sx, 0, sx, sh);
    rg.addColorStop(0, 'rgba(42,42,42,0.75)');
    rg.addColorStop(1, 'rgba(184,184,184,0)');
    rough.ctx.fillStyle = rg;
    rough.ctx.fillRect(sx, 0, 3 + rng() * 5, sh);
  }

  const grimeGrad = color.ctx.createLinearGradient(0, size * 0.65, 0, size);
  grimeGrad.addColorStop(0, 'rgba(10, 16, 10, 0)');
  grimeGrad.addColorStop(0.55, 'rgba(12, 20, 12, 0.5)');
  grimeGrad.addColorStop(1, 'rgba(5, 9, 6, 0.9)');
  color.ctx.fillStyle = grimeGrad;
  color.ctx.fillRect(0, size * 0.65, size, size * 0.35);

  for (let i = 0; i < 54; i++) {
    const cx = rng() * size;
    const cy = size * (0.74 + rng() * 0.26);
    const r = 14 + rng() * 42;
    const mg = color.ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    mg.addColorStop(0, 'rgba(16, 26, 15, 0.72)');
    mg.addColorStop(1, 'rgba(16, 26, 15, 0)');
    color.ctx.fillStyle = mg;
    color.ctx.beginPath();
    color.ctx.arc(cx, cy, r, 0, Math.PI * 2);
    color.ctx.fill();
  }

  return {
    map: toTexture(color.canvas, true, repeatX, repeatY),
    normalMap: createNormalMapFromHeightCanvas(bump, 1.5, repeatX, repeatY),
    roughnessMap: toTexture(rough.canvas, false, repeatX, repeatY),
    bumpMap: toTexture(bump.canvas, false, repeatX, repeatY)
  };
}

/** 512x512 muted fleece sleeper blanket fabric */
export function createBlanketFabricPBR(): PBRTextureSet {
  const size = 512;
  const color = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = seededRand(808);

  color.ctx.fillStyle = '#1b2434';
  color.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#f2f2f2';
  rough.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < size; i += 64) {
    color.ctx.fillStyle = 'rgba(10, 14, 22, 0.48)';
    color.ctx.fillRect(i, 0, 14, size);
    color.ctx.fillRect(0, i, size, 14);
    color.ctx.fillStyle = 'rgba(104, 80, 58, 0.14)';
    color.ctx.fillRect(i + 26, 0, 3, size);
    color.ctx.fillRect(0, i + 26, size, 3);
  }

  for (let i = 0; i < 12000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    color.ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.065)';
    color.ctx.fillRect(x, y, 2, 2);
    const bv = 100 + Math.floor(rng() * 58);
    bump.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bump.ctx.fillRect(x, y, 2, 2);
  }

  return {
    map: toTexture(color.canvas, true, 1, 1),
    normalMap: createNormalMapFromHeightCanvas(bump, 1.3, 1, 1),
    roughnessMap: toTexture(rough.canvas, false, 1, 1),
    bumpMap: toTexture(bump.canvas, false, 1, 1)
  };
}

/** 512x512 grimy damp ceramic tile (entry stairwell & Ch3 rest stop) */
export function createMoldyTilePBR(repeatX = 2, repeatY = 2): PBRTextureSet {
  const size = 512;
  const color = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = seededRand(404);

  color.ctx.fillStyle = '#181e1d';
  color.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#787878';
  rough.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#d4d4d4';
  bump.ctx.fillRect(0, 0, size, size);

  const grid = 4;
  const tile = size / grid;
  for (let gx = 0; gx < grid; gx++) {
    for (let gy = 0; gy < grid; gy++) {
      const shade = Math.floor((rng() - 0.5) * 16);
      color.ctx.fillStyle = `rgb(${32 + shade}, ${38 + shade}, ${37 + shade})`;
      color.ctx.fillRect(gx * tile + 4, gy * tile + 4, tile - 8, tile - 8);

      bump.ctx.fillStyle = '#202020';
      bump.ctx.fillRect(gx * tile, gy * tile, tile, 5);
      bump.ctx.fillRect(gx * tile, gy * tile, 5, tile);

      const grad = color.ctx.createRadialGradient(
        gx * tile + 10,
        gy * tile + 10,
        3,
        gx * tile + 10,
        gy * tile + 10,
        tile * 0.72
      );
      grad.addColorStop(0, 'rgba(14, 24, 15, 0.78)');
      grad.addColorStop(1, 'rgba(14, 24, 15, 0)');
      color.ctx.fillStyle = grad;
      color.ctx.fillRect(gx * tile, gy * tile, tile, tile);

      const rv = 26 + Math.floor(rng() * 88);
      rough.ctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rough.ctx.fillRect(gx * tile + 4, gy * tile + 4, tile - 8, tile - 8);
    }
  }

  return {
    map: toTexture(color.canvas, true, repeatX, repeatY),
    normalMap: createNormalMapFromHeightCanvas(bump, 2.1, repeatX, repeatY),
    roughnessMap: toTexture(rough.canvas, false, repeatX, repeatY),
    bumpMap: toTexture(bump.canvas, false, repeatX, repeatY)
  };
}

/** 512x512 wet night asphalt / concrete highway surface */
export function createWetConcretePBR(repeatX = 1, repeatY = 12): PBRTextureSet {
  const size = 512;
  const color = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = seededRand(505);

  color.ctx.fillStyle = '#090c12';
  color.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#5c5c5c';
  rough.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 14000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = 8 + Math.floor(rng() * 22);
    color.ctx.fillStyle = `rgb(${v}, ${v + 3}, ${v + 7})`;
    color.ctx.fillRect(x, y, 2, 2);

    const bv = 70 + Math.floor(rng() * 118);
    bump.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bump.ctx.fillRect(x, y, 2, 2);
  }

  for (let i = 0; i < 18; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 28 + rng() * 78;
    const grad = rough.ctx.createRadialGradient(x, y, 4, x, y, r);
    grad.addColorStop(0, 'rgba(12,12,12,0.97)');
    grad.addColorStop(1, 'rgba(92,92,92,0)');
    rough.ctx.fillStyle = grad;
    rough.ctx.beginPath();
    rough.ctx.arc(x, y, r, 0, Math.PI * 2);
    rough.ctx.fill();
  }

  color.ctx.fillStyle = 'rgba(195, 154, 68, 0.5)';
  color.ctx.fillRect(size * 0.486, 36, size * 0.028, 190);

  return {
    map: toTexture(color.canvas, true, repeatX, repeatY),
    normalMap: createNormalMapFromHeightCanvas(bump, 1.8, repeatX, repeatY),
    roughnessMap: toTexture(rough.canvas, false, repeatX, repeatY),
    bumpMap: toTexture(bump.canvas, false, repeatX, repeatY)
  };
}

/** 256x256 satin brushed stainless steel handrail metal */
export function createBrushedMetalPBR(): PBRTextureSet {
  const size = 256;
  const color = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = seededRand(606);

  color.ctx.fillStyle = '#9aa6b5';
  color.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#626262';
  rough.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const d = Math.floor((rng() - 0.5) * 32);
    color.ctx.fillStyle = `rgb(${152 + d}, ${162 + d}, ${176 + d})`;
    color.ctx.fillRect(0, y, size, 1);

    const rv = 64 + Math.floor(rng() * 62);
    rough.ctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rough.ctx.fillRect(0, y, size, 1);

    const bv = 104 + Math.floor(rng() * 48);
    bump.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bump.ctx.fillRect(0, y, size, 1);
  }

  return {
    map: toTexture(color.canvas, true, 1, 1),
    normalMap: createNormalMapFromHeightCanvas(bump, 1.1, 1, 1),
    roughnessMap: toTexture(rough.canvas, false, 1, 1),
    bumpMap: toTexture(bump.canvas, false, 1, 1)
  };
}

/** Murky aged frosted fluorescent ceiling diffuser strip texture */
export function createFrostedDiffuserTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 64);
  const rng = seededRand(909);

  // Uneven aged cold slate-cyan fluorescent tube output
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#2a3842');
  grad.addColorStop(0.12, '#698598');
  grad.addColorStop(0.42, '#5a7486');
  grad.addColorStop(0.55, '#3b4e5a'); // aged dimmer tube joint
  grad.addColorStop(0.75, '#718da1');
  grad.addColorStop(0.92, '#4d6678');
  grad.addColorStop(1, '#26333c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 64);

  // Tiny trapped dust & dead-insect speckles inside diffuser cover
  for (let i = 0; i < 65; i++) {
    const x = rng() * 512;
    const y = rng() * 64;
    const r = 1 + rng() * 3.5;
    ctx.fillStyle = `rgba(18, 22, 24, ${0.28 + rng() * 0.45})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Slight water-stain clouding along diffuser edges
  const edgeTop = ctx.createLinearGradient(0, 0, 0, 20);
  edgeTop.addColorStop(0, 'rgba(18,24,26,0.62)');
  edgeTop.addColorStop(1, 'rgba(18,24,26,0)');
  ctx.fillStyle = edgeTop;
  ctx.fillRect(0, 0, 512, 20);

  const tex = new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Alpha-cutout elastic mesh pocket texture for sleeper berth storage nets */
export function createMeshNetTexture(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(24, 29, 38, 0.96)';
  ctx.lineWidth = 4;
  const step = 16;
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Faint smoked-acrylic backlit berth number plaque */
export function createPlaqueTexture(code: string, highlightRed = false): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 128);
  ctx.fillStyle = highlightRed ? '#120306' : '#060a14';
  ctx.fillRect(0, 0, 256, 128);

  const rad = ctx.createRadialGradient(128, 64, 12, 128, 64, 118);
  if (highlightRed) {
    rad.addColorStop(0, 'rgba(255, 42, 58, 0.36)');
    rad.addColorStop(1, 'rgba(18, 3, 6, 0.0)');
  } else {
    rad.addColorStop(0, 'rgba(104, 138, 168, 0.28)');
    rad.addColorStop(1, 'rgba(6, 10, 20, 0.0)');
  }
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 256, 128);

  ctx.strokeStyle = highlightRed ? '#cc2b3d' : '#3a556e';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 240, 112);

  ctx.fillStyle = '#4c5666';
  [
    [18, 18],
    [238, 18],
    [18, 110],
    [238, 110]
  ].forEach(([sx, sy]) => {
    ctx.beginPath();
    ctx.arc(sx, sy, 4, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.font = 'bold 66px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = highlightRed ? '#e01b32' : '#4d7396';
  ctx.shadowBlur = 10;
  ctx.fillStyle = highlightRed ? '#ff5c6e' : '#9bb6cc';
  ctx.fillText(code, 128, 68);

  const tex = new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Front LED destination clock display ("23:30 — BẾN VỀ: ---") */
export function createDigitalClockTexture(timeText: string, subText: string): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 128);
  ctx.fillStyle = '#060203';
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = 'rgba(255,35,55,0.05)';
  for (let x = 8; x < 512; x += 10) {
    for (let y = 8; y < 128; y += 10) {
      ctx.fillRect(x, y, 4, 4);
    }
  }

  ctx.font = 'bold 66px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ef3245';
  ctx.shadowColor = '#ff1c35';
  ctx.shadowBlur = 16;
  ctx.fillText(timeText, 256, 48);

  ctx.shadowBlur = 7;
  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = '#d97a54';
  ctx.fillText(subText, 256, 100);

  const tex = new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Photorealistic analog-needle 512x256 dashboard gauge cluster with muted warning icons */
export function createDashboardTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 256);
  ctx.fillStyle = '#04060b';
  ctx.fillRect(0, 0, 512, 256);

  const drawAnalogDial = (cx: number, cy: number, r: number, label: string, maxVal: number, pct: number, redZone: number) => {
    // Dark dial face
    const face = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    face.addColorStop(0, '#101620');
    face.addColorStop(1, '#05070c');
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Fine tick marks & numbers
    for (let i = 0; i <= 20; i++) {
      const frac = i / 20;
      const a = Math.PI * (0.72 + frac * 1.56);
      const isMajor = i % 2 === 0;
      const inRed = frac >= redZone;
      ctx.strokeStyle = inRed ? '#c9303e' : isMajor ? 'rgba(182, 200, 218, 0.78)' : 'rgba(120, 138, 156, 0.42)';
      ctx.lineWidth = isMajor ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - (isMajor ? 16 : 10)), cy + Math.sin(a) * (r - (isMajor ? 16 : 10)));
      ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
      ctx.stroke();

      if (i % 4 === 0) {
        const tx = cx + Math.cos(a) * (r - 28);
        const ty = cy + Math.sin(a) * (r - 28);
        ctx.fillStyle = inRed ? '#d44854' : '#95a8bc';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(Math.round(frac * maxVal)), tx, ty);
      }
    }

    ctx.fillStyle = '#6c7e92';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + 36);

    // Physical glowing red analog needle
    const na = Math.PI * (0.72 + pct * 1.56);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(na);
    ctx.fillStyle = '#e0313d';
    ctx.shadowColor = '#ff2838';
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.moveTo(-12, -2.5);
    ctx.lineTo(r - 12, -1);
    ctx.lineTo(r - 12, 1);
    ctx.lineTo(-12, 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Brass/black needle hub cap
    ctx.fillStyle = '#181e28';
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
  };

  drawAnalogDial(108, 128, 78, 'KM/H', 140, 0.54, 0.85);
  drawAnalogDial(404, 128, 78, 'RPM x100', 40, 0.48, 0.78);

  // Center dim amber-slate LCD display
  ctx.fillStyle = '#080e16';
  ctx.fillRect(198, 58, 116, 108);
  ctx.strokeStyle = '#243447';
  ctx.lineWidth = 3;
  ctx.strokeRect(198, 58, 116, 108);

  ctx.fillStyle = '#d44854';
  ctx.font = 'bold 26px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('23:30', 256, 94);
  ctx.fillStyle = '#8aa4b8';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('ODO 284913', 256, 124);
  ctx.fillStyle = '#c4833d';
  ctx.font = 'bold 10px sans-serif';
  ctx.fillText('NO SIGNAL', 256, 148);

  // Muted dashboard warning lamps (OIL, BAT, DOOR, FOG)
  const lamps = [
    { c: '#c92a38', t: 'OIL' },
    { c: '#c97e2a', t: 'BAT' },
    { c: '#2f8a52', t: 'FOG' },
    { c: '#487699', t: 'DOOR' }
  ];
  lamps.forEach((l, idx) => {
    const lx = 212 + idx * 29;
    ctx.fillStyle = l.c;
    ctx.beginPath();
    ctx.arc(lx, 198, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6c7c8e';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(l.t, lx, 212);
  });

  const tex = new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Weathered Vietnamese bus stickers: No Smoking decal & Night Rules notice */
export function createBusSignDecalTexture(kind: 'no_smoking' | 'rules'): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 320);

  if (kind === 'no_smoking') {
    ctx.fillStyle = '#beb59d';
    ctx.fillRect(0, 0, 256, 320);
    ctx.strokeStyle = '#78181e';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 236, 300);

    ctx.strokeStyle = '#9e1919';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(128, 118, 62, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#1b1f26';
    ctx.fillRect(88, 110, 74, 14);
    ctx.fillStyle = '#bd6808';
    ctx.fillRect(156, 110, 16, 14);

    ctx.strokeStyle = '#9e1919';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(84, 74);
    ctx.lineTo(172, 162);
    ctx.stroke();

    ctx.fillStyle = '#78181e';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CẤM HÚT THUỐC', 128, 224);
    ctx.fillStyle = '#1f232b';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('NO SMOKING', 128, 254);
    ctx.font = '14px sans-serif';
    ctx.fillText('Giữ vệ sinh chung', 128, 282);
  } else {
    ctx.fillStyle = '#bfb18e';
    ctx.fillRect(0, 0, 256, 320);
    ctx.strokeStyle = '#33271c';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, 240, 304);

    ctx.fillStyle = '#6e1616';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NỘI QUY XE ĐÊM', 128, 44);
    ctx.fillStyle = '#1c1915';
    ctx.font = 'bold 15px monospace';
    ctx.fillText('TUYẾN 23:30', 128, 68);

    ctx.textAlign = 'left';
    const lines = [
      '1. Giữ im lặng sau 00:00.',
      '2. Không đi lại khi qua cầu',
      '   tối hoặc đèn trần tắt.',
      '3. Không nói chuyện với',
      '   người không mua vé.',
      '4. KHÔNG VÉN RÈM',
      '   GIƯỜNG SỐ 13!'
    ];
    lines.forEach((line, i) => {
      ctx.fillStyle = i >= 5 ? '#6e1616' : '#241e18';
      ctx.font = i >= 5 ? 'bold 13px sans-serif' : '13px sans-serif';
      ctx.fillText(line, 24, 112 + i * 24);
    });

    ctx.strokeStyle = 'rgba(138, 24, 28, 0.52)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(192, 272, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(138, 24, 28, 0.52)';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('23:30', 192, 276);
  }

  const dg = ctx.createRadialGradient(128, 160, 68, 128, 160, 200);
  dg.addColorStop(0, 'rgba(0,0,0,0)');
  dg.addColorStop(1, 'rgba(14, 12, 9, 0.48)');
  ctx.fillStyle = dg;
  ctx.fillRect(0, 0, 256, 320);

  const tex = new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Vietnamese bus ticket paper graphic */
export function createTicketTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 128);
  ctx.fillStyle = '#c8bca0';
  ctx.fillRect(0, 0, 256, 128);

  ctx.strokeStyle = '#3d2e23';
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, 244, 116);

  ctx.fillStyle = '#7a191f';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('VÉ XE GIƯỜNG NẰM', 18, 30);

  ctx.fillStyle = '#181a20';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('GIỜ: 23:30  |  GIƯỜNG: B08', 18, 56);

  ctx.fillStyle = 'rgba(20, 44, 86, 0.72)';
  ctx.font = 'italic bold 16px sans-serif';
  ctx.fillText('ĐẾN: 21°04\'13"N ???', 18, 86);

  ctx.fillStyle = 'rgba(120, 12, 20, 0.48)';
  ctx.beginPath();
  ctx.arc(210, 88, 20, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
