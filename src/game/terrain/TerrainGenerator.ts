/**
 * Procedural terrain generation using simplex-like noise.
 * Produces rolling hills with earth-tone coloring.
 *
 * Returns both the visual pixel data (RGBA for display) and
 * the collision mask data (solid/empty per pixel).
 */

// ─── Inline Simplex-like 2D Noise ───
// Based on the classic gradient noise approach, self-contained.

const PERM_SIZE = 256;
const PERM_MASK = PERM_SIZE - 1;

// Gradients for 2D noise (12 directions)
const GRAD2: [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [0.5, 1], [-0.5, 1], [0.5, -1], [-0.5, -1],
];

function createPermutationTable(seed: number): Uint8Array {
  const perm = new Uint8Array(PERM_SIZE * 2);
  // Fill with identity
  for (let i = 0; i < PERM_SIZE; i++) {
    perm[i] = i;
  }
  // Fisher-Yates shuffle with seeded random
  let s = seed;
  const seededRandom = (): number => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
  for (let i = PERM_SIZE - 1; i > 0; i--) {
    const j = Math.floor(seededRandom() * (i + 1));
    const tmp = perm[i];
    perm[i] = perm[j];
    perm[j] = tmp;
  }
  // Duplicate for overflow
  for (let i = 0; i < PERM_SIZE; i++) {
    perm[PERM_SIZE + i] = perm[i];
  }
  return perm;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + t * (b - a);
}

function dot2(g: [number, number], x: number, y: number): number {
  return g[0] * x + g[1] * y;
}

function noise2D(x: number, y: number, perm: Uint8Array): number {
  const X = Math.floor(x) & PERM_MASK;
  const Y = Math.floor(y) & PERM_MASK;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);

  const u = fade(xf);
  const v = fade(yf);

  const gi00 = perm[perm[X] + Y] % 12;
  const gi10 = perm[perm[X + 1] + Y] % 12;
  const gi01 = perm[perm[X] + Y + 1] % 12;
  const gi11 = perm[perm[X + 1] + Y + 1] % 12;

  const n00 = dot2(GRAD2[gi00], xf, yf);
  const n10 = dot2(GRAD2[gi10], xf - 1, yf);
  const n01 = dot2(GRAD2[gi01], xf, yf - 1);
  const n11 = dot2(GRAD2[gi11], xf - 1, yf - 1);

  const nx0 = lerp(n00, n10, u);
  const nx1 = lerp(n01, n11, u);
  return lerp(nx0, nx1, v);
}

/**
 * Multi-octave fractal noise (fBm).
 */
function fbm(
  x: number,
  y: number,
  perm: Uint8Array,
  octaves: number,
  lacunarity: number,
  persistence: number,
): number {
  let value = 0;
  let amplitude = 1;
  let frequency = 1;
  let maxAmplitude = 0;

  for (let i = 0; i < octaves; i++) {
    value += noise2D(x * frequency, y * frequency, perm) * amplitude;
    maxAmplitude += amplitude;
    amplitude *= persistence;
    frequency *= lacunarity;
  }

  return value / maxAmplitude; // normalize to roughly [-1, 1]
}

// ─── Terrain Color Palette ───

interface TerrainColors {
  grassTop: [number, number, number];
  grassBody: [number, number, number];
  dirt: [number, number, number];
  dirtDark: [number, number, number];
  rock: [number, number, number];
}

const PALETTE: TerrainColors = {
  grassTop: [76, 153, 0],      // bright green
  grassBody: [60, 130, 20],    // slightly darker green
  dirt: [139, 90, 43],         // medium brown
  dirtDark: [101, 67, 33],     // dark brown
  rock: [120, 110, 100],       // grey-brown rock
};

// ─── Generator ───

export interface TerrainData {
  /** RGBA pixel data for visual rendering */
  visualData: Uint8ClampedArray;
  /** RGBA pixel data for collision mask (alpha > 0 = solid) */
  collisionData: Uint8ClampedArray;
}

export function generateTerrain(
  width: number,
  height: number,
  seed?: number,
): TerrainData {
  const usedSeed = seed ?? Math.floor(Math.random() * 2147483647);
  const perm = createPermutationTable(usedSeed);

  const visualData = new Uint8ClampedArray(width * height * 4);
  const collisionData = new Uint8ClampedArray(width * height * 4);

  // Pre-compute height map using noise
  const heightMap = new Float64Array(width);

  // Parameters for terrain shape
  const baseHeight = height * 0.45; // average terrain height from top
  const heightVariation = height * 0.2; // how much the terrain varies
  const noiseScaleX = 0.003; // horizontal stretch of noise

  for (let x = 0; x < width; x++) {
    // Multiple noise passes for natural-looking hills
    const primaryNoise = fbm(x * noiseScaleX, 0, perm, 4, 2.0, 0.5);
    const detailNoise = fbm(x * noiseScaleX * 3, 0.5, perm, 2, 2.0, 0.4);

    // Combine noises for the height value
    const h = baseHeight + primaryNoise * heightVariation + detailNoise * (heightVariation * 0.15);

    // Gentle valley in the center for gameplay interest
    const centerDist = Math.abs(x - width / 2) / (width / 2);
    const centerDip = (1 - centerDist * centerDist) * height * 0.04;

    heightMap[x] = h + centerDip;
  }

  // Fill pixel data
  for (let x = 0; x < width; x++) {
    const surfaceY = Math.round(heightMap[x]);

    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;

      if (y < surfaceY) {
        // Above terrain - transparent (sky)
        visualData[idx] = 0;
        visualData[idx + 1] = 0;
        visualData[idx + 2] = 0;
        visualData[idx + 3] = 0;

        collisionData[idx] = 0;
        collisionData[idx + 1] = 0;
        collisionData[idx + 2] = 0;
        collisionData[idx + 3] = 0;
      } else {
        // Below or at surface - terrain
        const depthFromSurface = y - surfaceY;

        // Color selection based on depth
        let r: number, g: number, b: number;

        if (depthFromSurface <= 1) {
          // Grass top edge (bright green line)
          [r, g, b] = PALETTE.grassTop;
        } else if (depthFromSurface <= 6) {
          // Grass body (a few pixels of green)
          [r, g, b] = PALETTE.grassBody;
        } else if (depthFromSurface <= 60) {
          // Dirt layer - blend from dirt to dark dirt
          const t = (depthFromSurface - 6) / 54;
          r = Math.round(lerp(PALETTE.dirt[0], PALETTE.dirtDark[0], t));
          g = Math.round(lerp(PALETTE.dirt[1], PALETTE.dirtDark[1], t));
          b = Math.round(lerp(PALETTE.dirt[2], PALETTE.dirtDark[2], t));
        } else {
          // Deep rock layer
          [r, g, b] = PALETTE.rock;
        }

        // Add subtle noise variation to colors for natural look
        const colorNoise = noise2D(x * 0.08, y * 0.08, perm) * 8;
        r = Math.max(0, Math.min(255, Math.round(r + colorNoise)));
        g = Math.max(0, Math.min(255, Math.round(g + colorNoise)));
        b = Math.max(0, Math.min(255, Math.round(b + colorNoise)));

        visualData[idx] = r;
        visualData[idx + 1] = g;
        visualData[idx + 2] = b;
        visualData[idx + 3] = 255;

        // Collision mask: fully opaque = solid
        collisionData[idx] = 255;
        collisionData[idx + 1] = 255;
        collisionData[idx + 2] = 255;
        collisionData[idx + 3] = 255;
      }
    }
  }

  return { visualData, collisionData };
}
