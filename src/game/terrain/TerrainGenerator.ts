/**
 * Procedural terrain generation using simplex-like noise.
 * Produces varied terrain with caves, obstacles, and platforms.
 * Supports 8 distinct map archetypes driven by configuration objects.
 *
 * Returns both the visual pixel data (RGBA for display) and
 * the collision mask data (solid/empty per pixel).
 */

import { MapType } from '../types';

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

// ─── Seeded Random Helper ───

function createSeededRng(seed: number): () => number {
  let s = seed;
  return (): number => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

/** Return random int in [min, max] from rng */
function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Return random float in [min, max) from rng */
function randFloat(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

// ─── Terrain Color Palette ───

interface TerrainColors {
  grassTop: [number, number, number];
  grassBody: [number, number, number];
  dirt: [number, number, number];
  dirtDark: [number, number, number];
  rock: [number, number, number];
  rockDark: [number, number, number];
  redBrown: [number, number, number];
}

const DEFAULT_PALETTE: TerrainColors = {
  grassTop: [35, 70, 15],
  grassBody: [30, 60, 15],
  dirt: [90, 55, 30],
  dirtDark: [65, 40, 25],
  rock: [55, 50, 45],
  rockDark: [40, 38, 35],
  redBrown: [80, 40, 25],
};

// ─── Obstacle / Platform Colors ───

const PLATFORM_COLOR: [number, number, number] = [75, 70, 65];
const PLATFORM_EDGE: [number, number, number] = [50, 48, 44];

// ─── Themed Obstacle Color Tables ───

type RGB = [number, number, number];

const THEMED_BOULDER_COLORS: Record<string, { body: RGB; highlight: RGB }> = {
  standard: { body: [70, 65, 60], highlight: [85, 80, 75] },
  ice: { body: [100, 120, 140], highlight: [140, 160, 180] },
  volcanic: { body: [60, 30, 15], highlight: [90, 40, 15] },
  cavern: { body: [45, 40, 38], highlight: [60, 55, 50] },
  fortress: { body: [50, 48, 44], highlight: [65, 62, 58] },
};

const THEMED_CRATE_COLORS: Record<string, { body: RGB; edge: RGB }> = {
  standard: { body: [100, 65, 30], edge: [55, 35, 18] },
  ice: { body: [80, 90, 100], edge: [50, 55, 65] },
  volcanic: { body: [50, 35, 20], edge: [30, 20, 12] },
  forest: { body: [65, 45, 25], edge: [40, 28, 15] },
  cavern: { body: [60, 50, 35], edge: [38, 30, 20] },
  fortress: { body: [85, 55, 28], edge: [50, 32, 16] },
};

// ─── Map Archetype Config ───

type HeightProfileFn = 'sine' | 'uShape' | 'invertedV' | 'flat' | 'jagged' | 'spikyColumns' | 'none';
type ObstacleTheme = 'standard' | 'ice' | 'volcanic' | 'forest' | 'cavern' | 'fortress';

type SpecialPass =
  | { type: 'tunnels'; count: number; width: number; angleRange: [number, number] }
  | { type: 'pillars'; count: number; widthRange: [number, number]; heightFraction: [number, number] }
  | { type: 'bridges'; count: number; thickness: number; maxSpan: number }
  | { type: 'islands'; count: number; radiusRange: [number, number]; elevationRange: [number, number] }
  | { type: 'craters'; count: number; radiusRange: [number, number] }
  | { type: 'spires'; count: number; baseWidth: [number, number]; heightFraction: [number, number] }
  | { type: 'canyons'; count: number; widthRange: [number, number]; depthFraction: number }
  | { type: 'arches'; count: number; archWidth: [number, number]; archHeight: [number, number]; thickness: number }
  | { type: 'swissCheese'; density: number; holeRadius: [number, number]; minDepth: number }
  | { type: 'overhangs'; count: number; width: [number, number]; depth: [number, number] }
  | { type: 'stalactites'; count: number; length: [number, number]; baseWidth: [number, number] }
  | { type: 'stalagmites'; count: number; length: [number, number]; baseWidth: [number, number] }
  | { type: 'iceSpikes'; count: number; height: [number, number]; baseWidth: [number, number] }
  | { type: 'treeTrunks'; count: number; width: [number, number]; canopyRadius: [number, number] }
  | { type: 'lavaVents'; count: number; width: [number, number]; particleHint: boolean }
  | { type: 'snowDrifts'; count: number; width: [number, number]; height: [number, number] }
  | { type: 'fortressWalls'; count: number; thickness: number; height: [number, number]; battlements: boolean };

interface MapArchetype {
  id: string;
  name: string;
  description: string;

  // Heightmap
  baseHeightFraction: number;
  heightVariationFraction: number;
  noiseScaleX: number;
  primaryOctaves: number;
  primaryLacunarity: number;
  primaryPersistence: number;
  medNoiseScale: number;
  medOctaves: number;
  medAmplitude: number;
  detailNoiseScale: number;
  detailOctaves: number;
  detailAmplitude: number;

  // Terrain shaping
  mesaEnabled: boolean;
  mesaThreshold: number;
  mesaFlattenTarget: number;
  cliffEnabled: boolean;
  cliffThreshold: number;
  cliffPower: number;
  centerDipFraction: number;
  edgeFadeWidth: number;

  // Cave system
  caveNoiseFrequency: number;
  caveThreshold: number;
  caveMinDepth: number;
  caveBedrockMargin: number;

  // Water
  waterLevelFraction: number;

  // Obstacles
  boulderCount: [number, number];
  boulderRadius: [number, number];
  crateCount: [number, number];
  crateSize: [number, number];

  // Platforms
  platformCount: [number, number];
  platformWidth: [number, number];
  platformHeight: [number, number];
  platformZoneX: [number, number];
  platformGapAboveSurface: [number, number];

  // Color palette override (null = use default)
  palette: TerrainColors | null;

  // Platform color override (null = use default)
  platformColors: { body: [number, number, number]; edge: [number, number, number] } | null;

  // Special generation passes
  specialPasses: SpecialPass[];

  // Weight for random selection (0-1)
  randomWeight: number;

  // Height profile shaping (NEW)
  heightProfileFn: HeightProfileFn;
  heightProfileStrength: number;

  // Obstacle theme (NEW)
  obstacleTheme: ObstacleTheme;
}

// ─── Height Profile Functions ───

function computeHeightProfile(
  fn: HeightProfileFn,
  x: number,
  width: number,
  height: number,
  baseHeight: number,
  heightVariation: number,
  rng: () => number,
  perm: Uint8Array,
  _columnCache: Float64Array | null,
): number {
  const nx = x / width; // normalized 0..1
  const amplitude = heightVariation;

  switch (fn) {
    case 'sine':
      return baseHeight + amplitude * Math.sin(nx * Math.PI * 2.5);

    case 'uShape':
      // High sides, deep center
      return baseHeight - amplitude * (1 - 4 * Math.pow(nx - 0.5, 2));

    case 'invertedV':
      // High rim sloping to center bowl
      return baseHeight - amplitude * (1 - 2 * Math.abs(nx - 0.5));

    case 'flat':
      // Nearly horizontal with micro-texture
      return baseHeight + noise2D(x * 0.005, 5.5, perm) * height * 0.01;

    case 'jagged': {
      // Sharp peaks with deep gaps - triangle wave with varying amplitude
      const period = width / (5 + Math.floor(noise2D(x * 0.001, 10.0, perm) * 3));
      const phase = (x % period) / period;
      const triangle = phase < 0.5 ? phase * 2 : 2 - phase * 2;
      // Per-peak amplitude variation using noise
      const ampVar = 0.5 + 0.5 * noise2D(x * 0.003, 15.0, perm);
      return baseHeight + amplitude * (triangle * 2 - 1) * ampVar;
    }

    case 'spikyColumns': {
      // Extreme vertical pillars with flat valleys between
      // Use a cached column pattern if available
      if (_columnCache && _columnCache[x] !== -999) return _columnCache[x];
      // Alternate between low base and tall spikes using noise-driven segments
      const segNoise = noise2D(x * 0.025, 20.0, perm);
      const isSpike = segNoise > 0.15;
      const spikeHeight = isSpike
        ? baseHeight - amplitude * (0.5 + 0.5 * Math.abs(noise2D(x * 0.01, 25.0, perm)))
        : baseHeight + amplitude * 0.3;
      if (_columnCache) _columnCache[x] = spikeHeight;
      return spikeHeight;
    }

    case 'none':
    default:
      return baseHeight;
  }
}

// ─── Archetype Definitions ───

const ARCHETYPES: Record<string, MapArchetype> = {
  [MapType.RollingMeadow]: {
    id: MapType.RollingMeadow,
    name: 'Rolling Meadow',
    description: 'Classic Worms terrain with gentle rolling hills.',
    baseHeightFraction: 0.45,
    heightVariationFraction: 0.18,
    noiseScaleX: 0.003,
    primaryOctaves: 5,
    primaryLacunarity: 2.0,
    primaryPersistence: 0.5,
    medNoiseScale: 2.5,
    medOctaves: 3,
    medAmplitude: 0.15,
    detailNoiseScale: 8.0,
    detailOctaves: 2,
    detailAmplitude: 0.03,
    mesaEnabled: true,
    mesaThreshold: 0.15,
    mesaFlattenTarget: 0.2,
    cliffEnabled: false,
    cliffThreshold: 0.2,
    cliffPower: 0.6,
    centerDipFraction: 0.03,
    edgeFadeWidth: 120,
    caveNoiseFrequency: 0.015,
    caveThreshold: 0.33,
    caveMinDepth: 3,
    caveBedrockMargin: 50,
    waterLevelFraction: 0.9375,
    boulderCount: [4, 7],
    boulderRadius: [12, 25],
    crateCount: [3, 5],
    crateSize: [15, 20],
    platformCount: [2, 4],
    platformWidth: [60, 100],
    platformHeight: [8, 12],
    platformZoneX: [0.25, 0.75],
    platformGapAboveSurface: [60, 140],
    palette: null,
    platformColors: null,
    specialPasses: [],
    randomWeight: 0.25,
    heightProfileFn: 'sine',
    heightProfileStrength: 0.4,
    obstacleTheme: 'standard',
  },

  [MapType.CavernNetwork]: {
    id: MapType.CavernNetwork,
    name: 'Cavern Network',
    description: 'Heavy underground terrain riddled with caves and tunnels.',
    baseHeightFraction: 0.22,
    heightVariationFraction: 0.05,
    noiseScaleX: 0.004,
    primaryOctaves: 3,
    primaryLacunarity: 2.0,
    primaryPersistence: 0.45,
    medNoiseScale: 2.0,
    medOctaves: 2,
    medAmplitude: 0.08,
    detailNoiseScale: 6.0,
    detailOctaves: 2,
    detailAmplitude: 0.03,
    mesaEnabled: true,
    mesaThreshold: 0.05,
    mesaFlattenTarget: 0.1,
    cliffEnabled: false,
    cliffThreshold: 0.2,
    cliffPower: 0.6,
    centerDipFraction: 0.01,
    edgeFadeWidth: 100,
    caveNoiseFrequency: 0.009,
    caveThreshold: 0.12,
    caveMinDepth: 10,
    caveBedrockMargin: 30,
    waterLevelFraction: 0.99,
    boulderCount: [2, 4],
    boulderRadius: [10, 18],
    crateCount: [2, 3],
    crateSize: [14, 18],
    platformCount: [0, 1],
    platformWidth: [50, 80],
    platformHeight: [8, 10],
    platformZoneX: [0.3, 0.7],
    platformGapAboveSurface: [40, 80],
    palette: {
      grassTop: [25, 50, 20],
      grassBody: [20, 42, 18],
      dirt: [70, 45, 30],
      dirtDark: [50, 32, 22],
      rock: [45, 42, 40],
      rockDark: [32, 30, 28],
      redBrown: [60, 35, 25],
    },
    platformColors: null,
    specialPasses: [
      { type: 'tunnels', count: 5, width: 35, angleRange: [-20, 20] },
      { type: 'swissCheese', density: 0.15, holeRadius: [8, 20], minDepth: 15 },
      { type: 'stalactites', count: 12, length: [20, 60], baseWidth: [6, 14] },
      { type: 'stalagmites', count: 10, length: [15, 45], baseWidth: [8, 16] },
    ],
    randomWeight: 0.12,
    heightProfileFn: 'flat',
    heightProfileStrength: 0.7,
    obstacleTheme: 'cavern',
  },

  [MapType.IslandChain]: {
    id: MapType.IslandChain,
    name: 'Island Chain',
    description: 'Multiple isolated terrain islands separated by water gaps.',
    baseHeightFraction: 0.60,
    heightVariationFraction: 0.40,
    noiseScaleX: 0.008,
    primaryOctaves: 4,
    primaryLacunarity: 2.2,
    primaryPersistence: 0.55,
    medNoiseScale: 3.0,
    medOctaves: 3,
    medAmplitude: 0.20,
    detailNoiseScale: 7.0,
    detailOctaves: 2,
    detailAmplitude: 0.04,
    mesaEnabled: false,
    mesaThreshold: 0.15,
    mesaFlattenTarget: 0.2,
    cliffEnabled: true,
    cliffThreshold: 0.15,
    cliffPower: 0.35,
    centerDipFraction: 0.0,
    edgeFadeWidth: 50,
    caveNoiseFrequency: 0.018,
    caveThreshold: 0.35,
    caveMinDepth: 4,
    caveBedrockMargin: 50,
    waterLevelFraction: 0.72,
    boulderCount: [1, 3],
    boulderRadius: [10, 20],
    crateCount: [1, 3],
    crateSize: [14, 18],
    platformCount: [4, 7],
    platformWidth: [50, 90],
    platformHeight: [8, 12],
    platformZoneX: [0.15, 0.85],
    platformGapAboveSurface: [40, 90],
    palette: {
      grassTop: [30, 65, 35],
      grassBody: [25, 55, 30],
      dirt: [85, 60, 35],
      dirtDark: [60, 45, 28],
      rock: [60, 55, 50],
      rockDark: [45, 42, 38],
      redBrown: [90, 55, 30],
    },
    platformColors: null,
    specialPasses: [
      { type: 'bridges', count: 2, thickness: 10, maxSpan: 250 },
      { type: 'arches', count: 1, archWidth: [60, 120], archHeight: [40, 70], thickness: 14 },
    ],
    randomWeight: 0.15,
    heightProfileFn: 'jagged',
    heightProfileStrength: 0.6,
    obstacleTheme: 'standard',
  },

  [MapType.Fortress]: {
    id: MapType.Fortress,
    name: 'Fortress',
    description: 'Two fortified elevated positions with a dangerous valley between.',
    baseHeightFraction: 0.38,
    heightVariationFraction: 0.25,
    noiseScaleX: 0.002,
    primaryOctaves: 4,
    primaryLacunarity: 2.0,
    primaryPersistence: 0.5,
    medNoiseScale: 3.0,
    medOctaves: 3,
    medAmplitude: 0.15,
    detailNoiseScale: 8.0,
    detailOctaves: 2,
    detailAmplitude: 0.04,
    mesaEnabled: true,
    mesaThreshold: 0.04,
    mesaFlattenTarget: 0.15,
    cliffEnabled: true,
    cliffThreshold: 0.10,
    cliffPower: 0.30,
    centerDipFraction: 0.25,
    edgeFadeWidth: 30,
    caveNoiseFrequency: 0.014,
    caveThreshold: 0.32,
    caveMinDepth: 12,
    caveBedrockMargin: 50,
    waterLevelFraction: 0.87,
    boulderCount: [3, 6],
    boulderRadius: [14, 28],
    crateCount: [2, 4],
    crateSize: [15, 20],
    platformCount: [1, 3],
    platformWidth: [70, 110],
    platformHeight: [8, 12],
    platformZoneX: [0.35, 0.65],
    platformGapAboveSurface: [80, 160],
    palette: {
      grassTop: [32, 68, 18],
      grassBody: [28, 58, 16],
      dirt: [75, 50, 28],
      dirtDark: [55, 38, 22],
      rock: [50, 48, 44],
      rockDark: [38, 36, 32],
      redBrown: [72, 38, 22],
    },
    platformColors: null,
    specialPasses: [
      { type: 'fortressWalls', count: 2, thickness: 25, height: [0.35, 0.50], battlements: true },
    ],
    randomWeight: 0.15,
    heightProfileFn: 'uShape',
    heightProfileStrength: 0.65,
    obstacleTheme: 'fortress',
  },

  [MapType.PillarForest]: {
    id: MapType.PillarForest,
    name: 'Pillar Forest',
    description: 'Tall narrow pillars rising from a low base.',
    baseHeightFraction: 0.75,
    heightVariationFraction: 0.50,
    noiseScaleX: 0.012,
    primaryOctaves: 3,
    primaryLacunarity: 2.5,
    primaryPersistence: 0.6,
    medNoiseScale: 2.0,
    medOctaves: 2,
    medAmplitude: 0.10,
    detailNoiseScale: 5.0,
    detailOctaves: 2,
    detailAmplitude: 0.03,
    mesaEnabled: true,
    mesaThreshold: 0.03,
    mesaFlattenTarget: 0.25,
    cliffEnabled: true,
    cliffThreshold: 0.08,
    cliffPower: 0.25,
    centerDipFraction: 0.0,
    edgeFadeWidth: 80,
    caveNoiseFrequency: 0.020,
    caveThreshold: 0.50,
    caveMinDepth: 5,
    caveBedrockMargin: 50,
    waterLevelFraction: 0.88,
    boulderCount: [0, 2],
    boulderRadius: [10, 16],
    crateCount: [1, 3],
    crateSize: [14, 18],
    platformCount: [5, 9],
    platformWidth: [30, 60],
    platformHeight: [6, 10],
    platformZoneX: [0.15, 0.85],
    platformGapAboveSurface: [30, 100],
    palette: {
      grassTop: [28, 55, 22],
      grassBody: [22, 45, 18],
      dirt: [75, 50, 35],
      dirtDark: [55, 38, 25],
      rock: [58, 52, 46],
      rockDark: [42, 40, 36],
      redBrown: [70, 40, 28],
    },
    platformColors: null,
    specialPasses: [
      { type: 'spires', count: 6, baseWidth: [25, 50], heightFraction: [0.20, 0.40] },
      { type: 'canyons', count: 3, widthRange: [20, 40], depthFraction: 0.8 },
    ],
    randomWeight: 0.10,
    heightProfileFn: 'spikyColumns',
    heightProfileStrength: 0.7,
    obstacleTheme: 'standard',
  },

  [MapType.FrozenTundra]: {
    id: MapType.FrozenTundra,
    name: 'Frozen Tundra',
    description: 'Wide flat icy landscape with shallow terrain and scattered snow mounds.',
    baseHeightFraction: 0.50,
    heightVariationFraction: 0.06,
    noiseScaleX: 0.001,
    primaryOctaves: 4,
    primaryLacunarity: 2.0,
    primaryPersistence: 0.3,
    medNoiseScale: 3.0,
    medOctaves: 2,
    medAmplitude: 0.08,
    detailNoiseScale: 10.0,
    detailOctaves: 3,
    detailAmplitude: 0.06,
    mesaEnabled: false,
    mesaThreshold: 0.15,
    mesaFlattenTarget: 0.2,
    cliffEnabled: false,
    cliffThreshold: 0.2,
    cliffPower: 0.6,
    centerDipFraction: 0.02,
    edgeFadeWidth: 150,
    caveNoiseFrequency: 0.020,
    caveThreshold: 0.48,
    caveMinDepth: 15,
    caveBedrockMargin: 50,
    waterLevelFraction: 0.82,
    boulderCount: [5, 8],
    boulderRadius: [18, 35],
    crateCount: [3, 5],
    crateSize: [14, 20],
    platformCount: [1, 2],
    platformWidth: [80, 120],
    platformHeight: [6, 8],
    platformZoneX: [0.2, 0.8],
    platformGapAboveSurface: [40, 80],
    palette: {
      grassTop: [140, 155, 165],
      grassBody: [120, 135, 150],
      dirt: [100, 115, 130],
      dirtDark: [80, 95, 110],
      rock: [60, 70, 80],
      rockDark: [45, 52, 60],
      redBrown: [90, 100, 115],
    },
    platformColors: null,
    specialPasses: [
      { type: 'craters', count: 6, radiusRange: [30, 60] },
      { type: 'iceSpikes', count: 8, height: [25, 55], baseWidth: [8, 16] },
      { type: 'snowDrifts', count: 5, width: [40, 80], height: [15, 30] },
    ],
    randomWeight: 0.08,
    heightProfileFn: 'flat',
    heightProfileStrength: 0.75,
    obstacleTheme: 'ice',
  },

  [MapType.VolcanicCaldera]: {
    id: MapType.VolcanicCaldera,
    name: 'Volcanic Caldera',
    description: 'Bowl-shaped terrain with high walls sloping to a central lava pit.',
    baseHeightFraction: 0.28,
    heightVariationFraction: 0.18,
    noiseScaleX: 0.003,
    primaryOctaves: 5,
    primaryLacunarity: 2.0,
    primaryPersistence: 0.5,
    medNoiseScale: 2.5,
    medOctaves: 3,
    medAmplitude: 0.12,
    detailNoiseScale: 7.0,
    detailOctaves: 2,
    detailAmplitude: 0.05,
    mesaEnabled: true,
    mesaThreshold: 0.12,
    mesaFlattenTarget: 0.18,
    cliffEnabled: true,
    cliffThreshold: 0.12,
    cliffPower: 0.35,
    centerDipFraction: 0.30,
    edgeFadeWidth: 20,
    caveNoiseFrequency: 0.013,
    caveThreshold: 0.20,
    caveMinDepth: 5,
    caveBedrockMargin: 45,
    waterLevelFraction: 0.82,
    boulderCount: [4, 7],
    boulderRadius: [12, 25],
    crateCount: [2, 4],
    crateSize: [15, 20],
    platformCount: [2, 4],
    platformWidth: [50, 90],
    platformHeight: [8, 12],
    platformZoneX: [0.30, 0.70],
    platformGapAboveSurface: [70, 150],
    palette: {
      grassTop: [45, 35, 25],
      grassBody: [38, 28, 20],
      dirt: [70, 40, 20],
      dirtDark: [50, 28, 15],
      rock: [55, 45, 35],
      rockDark: [38, 32, 25],
      redBrown: [95, 40, 15],
    },
    platformColors: null,
    specialPasses: [
      { type: 'spires', count: 4, baseWidth: [18, 35], heightFraction: [0.12, 0.25] },
      { type: 'lavaVents', count: 3, width: [15, 25], particleHint: true },
      { type: 'overhangs', count: 4, width: [30, 60], depth: [15, 30] },
    ],
    randomWeight: 0.08,
    heightProfileFn: 'invertedV',
    heightProfileStrength: 0.6,
    obstacleTheme: 'volcanic',
  },

  [MapType.TreetopCanopy]: {
    id: MapType.TreetopCanopy,
    name: 'Treetop Canopy',
    description: 'Minimal ground terrain dominated by floating platforms at various heights.',
    baseHeightFraction: 0.82,
    heightVariationFraction: 0.04,
    noiseScaleX: 0.005,
    primaryOctaves: 3,
    primaryLacunarity: 2.0,
    primaryPersistence: 0.4,
    medNoiseScale: 2.0,
    medOctaves: 2,
    medAmplitude: 0.05,
    detailNoiseScale: 6.0,
    detailOctaves: 2,
    detailAmplitude: 0.03,
    mesaEnabled: false,
    mesaThreshold: 0.15,
    mesaFlattenTarget: 0.2,
    cliffEnabled: false,
    cliffThreshold: 0.2,
    cliffPower: 0.6,
    centerDipFraction: 0.0,
    edgeFadeWidth: 100,
    caveNoiseFrequency: 0.020,
    caveThreshold: 0.50,
    caveMinDepth: 3,
    caveBedrockMargin: 50,
    waterLevelFraction: 0.78,
    boulderCount: [0, 0],
    boulderRadius: [10, 18],
    crateCount: [2, 5],
    crateSize: [14, 18],
    platformCount: [12, 20],
    platformWidth: [35, 140],
    platformHeight: [8, 14],
    platformZoneX: [0.10, 0.90],
    platformGapAboveSurface: [30, 250],
    palette: {
      grassTop: [40, 75, 20],
      grassBody: [35, 65, 18],
      dirt: [70, 50, 25],
      dirtDark: [50, 35, 18],
      rock: [55, 48, 35],
      rockDark: [40, 35, 25],
      redBrown: [80, 45, 20],
    },
    platformColors: { body: [55, 40, 22], edge: [35, 25, 14] },
    specialPasses: [
      { type: 'treeTrunks', count: 4, width: [20, 35], canopyRadius: [40, 70] },
    ],
    randomWeight: 0.07,
    heightProfileFn: 'none',
    heightProfileStrength: 0,
    obstacleTheme: 'forest',
  },
};

// ─── Generator ───

export interface TerrainData {
  /** RGBA pixel data for visual rendering */
  visualData: Uint8ClampedArray;
  /** RGBA pixel data for collision mask (alpha > 0 = solid) */
  collisionData: Uint8ClampedArray;
}

/** Return value that also includes the resolved map type for the caller. */
export interface TerrainGenerationResult extends TerrainData {
  resolvedMapType: MapType;
}

// ─── Pixel Helpers ───

function setPixel(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
): void {
  const idx = (y * width + x) * 4;
  visualData[idx] = r;
  visualData[idx + 1] = g;
  visualData[idx + 2] = b;
  visualData[idx + 3] = 255;
  collisionData[idx] = 255;
  collisionData[idx + 1] = 255;
  collisionData[idx + 2] = 255;
  collisionData[idx + 3] = 255;
}

function clearPixel(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
): void {
  const idx = (y * width + x) * 4;
  visualData[idx] = 0;
  visualData[idx + 1] = 0;
  visualData[idx + 2] = 0;
  visualData[idx + 3] = 0;
  collisionData[idx] = 0;
  collisionData[idx + 1] = 0;
  collisionData[idx + 2] = 0;
  collisionData[idx + 3] = 0;
}

function isSolid(
  collisionData: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  height: number,
): boolean {
  if (x < 0 || x >= width || y < 0 || y >= height) return false;
  return collisionData[(y * width + x) * 4 + 3] > 0;
}

/** Scan downward from top to find the first solid pixel at column x. Returns -1 if none. */
function findSurface(
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
): number {
  for (let y = 0; y < height; y++) {
    if (collisionData[(y * width + x) * 4 + 3] > 0) {
      return y;
    }
  }
  return -1;
}

/** Shorthand for setPixel with noise-tinted color */
function setPixelTinted(
  vd: Uint8ClampedArray, cd: Uint8ClampedArray,
  w: number, x: number, y: number,
  r: number, g: number, b: number,
  perm: Uint8Array,
): void {
  const cn = noise2D(x * 0.1, y * 0.1, perm) * 4;
  setPixel(vd, cd, w, x, y,
    Math.max(0, Math.min(255, Math.round(r + cn))),
    Math.max(0, Math.min(255, Math.round(g + cn))),
    Math.max(0, Math.min(255, Math.round(b + cn))),
  );
}

// ─── Random Archetype Selection ───

function selectRandomArchetype(rng: () => number): MapArchetype {
  const archetypeList = Object.values(ARCHETYPES);
  const totalWeight = archetypeList.reduce((sum, a) => sum + a.randomWeight, 0);
  let roll = rng() * totalWeight;
  for (const archetype of archetypeList) {
    roll -= archetype.randomWeight;
    if (roll <= 0) return archetype;
  }
  return archetypeList[0]; // fallback
}

// ─── Obstacle Placement ───

function drawThemedBoulder(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  perm: Uint8Array,
  theme: ObstacleTheme,
): void {
  if (theme === 'forest') return; // no boulders on forest maps
  const colors = THEMED_BOULDER_COLORS[theme] ?? THEMED_BOULDER_COLORS.standard;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const px = cx + dx;
      const py = cy + dy;
      if (px < 0 || px >= width || py < 0 || py >= height) continue;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > radius) continue;

      const shade = (dx + dy) / (radius * 2);
      const t = Math.max(0, Math.min(1, 0.5 - shade));
      const r = Math.round(lerp(colors.body[0], colors.highlight[0], t));
      const g = Math.round(lerp(colors.body[1], colors.highlight[1], t));
      const b = Math.round(lerp(colors.body[2], colors.highlight[2], t));

      setPixelTinted(visualData, collisionData, width, px, py, r, g, b, perm);
    }
  }
}

function drawThemedCrate(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  size: number,
  theme: ObstacleTheme,
): void {
  const colors = THEMED_CRATE_COLORS[theme] ?? THEMED_CRATE_COLORS.standard;
  const half = Math.floor(size / 2);
  for (let dy = -half; dy <= half; dy++) {
    for (let dx = -half; dx <= half; dx++) {
      const px = cx + dx;
      const py = cy + dy;
      if (px < 0 || px >= width || py < 0 || py >= height) continue;

      const isEdge = Math.abs(dx) >= half - 1 || Math.abs(dy) >= half - 1;
      const isBrace = Math.abs(Math.abs(dx) - Math.abs(dy)) <= 1;

      let r: number, g: number, b: number;
      if (isEdge) {
        [r, g, b] = colors.edge;
      } else if (isBrace) {
        r = Math.round(lerp(colors.body[0], colors.edge[0], 0.4));
        g = Math.round(lerp(colors.body[1], colors.edge[1], 0.4));
        b = Math.round(lerp(colors.body[2], colors.edge[2], 0.4));
      } else {
        [r, g, b] = colors.body;
      }

      setPixel(visualData, collisionData, width, px, py, r, g, b);
    }
  }
}

function drawPlatform(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  px: number,
  py: number,
  platWidth: number,
  platHeight: number,
  perm: Uint8Array,
  bodyColor?: [number, number, number],
  edgeColor?: [number, number, number],
): void {
  const pBody = bodyColor ?? PLATFORM_COLOR;
  const pEdge = edgeColor ?? PLATFORM_EDGE;
  for (let dy = 0; dy < platHeight; dy++) {
    for (let dx = 0; dx < platWidth; dx++) {
      const x = px + dx;
      const y = py + dy;
      if (x < 0 || x >= width || y < 0 || y >= height) continue;

      const isTopBottom = dy === 0 || dy === platHeight - 1;
      const isLeftRight = dx === 0 || dx === platWidth - 1;

      const [r, g, b] = (isTopBottom || isLeftRight) ? pEdge : pBody;
      setPixelTinted(visualData, collisionData, width, x, y, r, g, b, perm);
    }
  }
}

// ─── Helper: Draw a solid triangle (upward or downward pointing) ───

function drawTriangle(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  baseY: number,
  tipY: number,
  baseHalfWidth: number,
  bodyColor: RGB,
  edgeColor: RGB,
  perm: Uint8Array,
): void {
  const yStart = Math.min(baseY, tipY);
  const yEnd = Math.max(baseY, tipY);
  const totalH = yEnd - yStart;
  if (totalH <= 0) return;
  const pointsUp = tipY < baseY;

  for (let y = yStart; y <= yEnd; y++) {
    if (y < 0 || y >= height) continue;
    const t = pointsUp ? (y - tipY) / totalH : (baseY - y) / totalH;
    const halfW = Math.max(1, Math.floor(baseHalfWidth * t));
    for (let dx = -halfW; dx <= halfW; dx++) {
      const px = cx + dx;
      if (px < 0 || px >= width) continue;
      const isEdge = Math.abs(dx) >= halfW - 1;
      const [r, g, b] = isEdge ? edgeColor : bodyColor;
      setPixelTinted(visualData, collisionData, width, px, y, r, g, b, perm);
    }
  }
}

// ─── Special Pass Implementations ───

function applyTunnelPass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  heightMap: Float64Array,
  pass: Extract<SpecialPass, { type: 'tunnels' }>,
  rng: () => number,
): void {
  for (let i = 0; i < pass.count; i++) {
    const x1 = Math.floor(rng() * (width / 3));
    const x2 = Math.floor(width * 2 / 3 + rng() * (width / 3));
    const baseY = Math.floor(height * 0.5 + rng() * height * 0.3);
    const angleRad = (pass.angleRange[0] + rng() * (pass.angleRange[1] - pass.angleRange[0])) * Math.PI / 180;
    const halfWidth = Math.floor(pass.width / 2);

    const dx = x2 - x1;
    const steps = Math.abs(dx);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.floor(x1 + dx * t);
      const cy = Math.floor(baseY + Math.tan(angleRad) * dx * t);

      for (let dy = -halfWidth; dy <= halfWidth; dy++) {
        const py = cy + dy;
        if (cx < 40 || cx > width - 40) continue;
        if (py < 0 || py >= height - 50) continue;
        const surfY = Math.round(heightMap[Math.min(cx, width - 1)]);
        if (py <= surfY + 6) continue;
        if (isSolid(collisionData, width, cx, py, height)) {
          clearPixel(visualData, collisionData, width, cx, py);
        }
      }
    }
  }
}

function applyBridgePass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  waterLevel: number,
  pass: Extract<SpecialPass, { type: 'bridges' }>,
  rng: () => number,
  perm: Uint8Array,
  palette: TerrainColors,
): void {
  // Find water gaps (reusable for bridge/arch)
  const gaps = findWaterGaps(collisionData, width, height, waterLevel, pass.maxSpan);

  for (let b = 0; b < Math.min(pass.count, gaps.length); b++) {
    const gap = gaps[b];
    const leftSurf = findSurface(collisionData, width, height, gap.start - 1);
    const rightSurf = findSurface(collisionData, width, height, gap.end);
    const bridgeY = Math.min(leftSurf, rightSurf) - 4;

    for (let x = gap.start - 5; x <= gap.end + 5; x++) {
      for (let dy = 0; dy < pass.thickness; dy++) {
        const py = bridgeY + dy;
        if (x < 0 || x >= width || py < 0 || py >= height) continue;
        const isEdge = dy === 0 || dy === pass.thickness - 1 || x === gap.start - 5 || x === gap.end + 5;
        const [r, g, b2] = isEdge ? palette.rockDark : palette.rock;
        setPixelTinted(visualData, collisionData, width, x, py, r, g, b2, perm);
      }
    }
  }
}

/** Find water gaps between terrain masses */
function findWaterGaps(
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  waterLevel: number,
  maxSpan: number,
): { start: number; end: number; span: number }[] {
  const isAboveWater: boolean[] = [];
  for (let x = 0; x < width; x++) {
    const surf = findSurface(collisionData, width, height, x);
    isAboveWater.push(surf >= 0 && surf < waterLevel);
  }

  const gaps: { start: number; end: number; span: number }[] = [];
  let inGap = false;
  let gapStart = 0;
  for (let x = 40; x < width - 40; x++) {
    if (!isAboveWater[x] && isAboveWater[x - 1]) {
      inGap = true;
      gapStart = x;
    } else if (isAboveWater[x] && inGap) {
      inGap = false;
      const span = x - gapStart;
      if (span >= 60 && span <= maxSpan) {
        gaps.push({ start: gapStart, end: x, span });
      }
    }
  }
  // Sort by how close to ideal span (140px)
  gaps.sort((a, b) => Math.abs(a.span - 140) - Math.abs(b.span - 140));
  return gaps;
}

function applySpirePass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  pass: Extract<SpecialPass, { type: 'spires' }>,
  rng: () => number,
  perm: Uint8Array,
  palette: TerrainColors,
): void {
  const placedX: number[] = [];

  for (let i = 0; i < pass.count; i++) {
    let cx = 0;
    let attempts = 0;
    do {
      cx = Math.floor(width * 0.15 + rng() * width * 0.7);
      attempts++;
    } while (
      attempts < 50 &&
      placedX.some(px => Math.abs(px - cx) < 120)
    );
    if (attempts >= 50) continue;
    placedX.push(cx);

    const baseW = randInt(rng, pass.baseWidth[0], pass.baseWidth[1]);
    const spireHeight = Math.floor(height * randFloat(rng, pass.heightFraction[0], pass.heightFraction[1]));

    const surfY = findSurface(collisionData, width, height, cx);
    if (surfY < 0) continue;

    const topY = surfY - spireHeight;
    const topW = Math.floor(baseW * 0.6);

    for (let y = topY; y <= surfY; y++) {
      if (y < 0 || y >= height) continue;
      const t = (y - topY) / spireHeight;
      const isFlat = (y - topY) < 8;
      const halfW = isFlat
        ? Math.floor(baseW / 2)
        : Math.floor((topW + (baseW - topW) * t) / 2);

      for (let dx = -halfW; dx <= halfW; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= width) continue;
        const edgeDist = halfW - Math.abs(dx);
        const isOuter = edgeDist <= 1;
        const [r, g, b] = isOuter ? palette.rockDark : palette.rock;
        setPixelTinted(visualData, collisionData, width, px, y, r, g, b, perm);
      }
    }
  }
}

function applyCraterPass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  pass: Extract<SpecialPass, { type: 'craters' }>,
  rng: () => number,
): void {
  for (let i = 0; i < pass.count; i++) {
    const cx = Math.floor(width * 0.15 + rng() * width * 0.7);
    const radius = randInt(rng, pass.radiusRange[0], pass.radiusRange[1]);

    const surfY = findSurface(collisionData, width, height, cx);
    if (surfY < 0) continue;

    for (let dy = 0; dy <= radius; dy++) {
      const rowWidth = Math.floor(Math.sqrt(radius * radius - dy * dy));
      for (let dx = -rowWidth; dx <= rowWidth; dx++) {
        const px = cx + dx;
        const py = surfY + dy;
        if (px < 40 || px > width - 40) continue;
        if (py >= height - 50) continue;
        if (isSolid(collisionData, width, px, py, height)) {
          clearPixel(visualData, collisionData, width, px, py);
        }
      }
    }
  }
}

// ─── NEW Special Pass Implementations ───

function applyCanyonPass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  pass: Extract<SpecialPass, { type: 'canyons' }>,
  rng: () => number,
): void {
  const placedX: number[] = [];
  for (let i = 0; i < pass.count; i++) {
    let cx = 0;
    let attempts = 0;
    do {
      cx = randInt(rng, Math.floor(width * 0.15), Math.floor(width * 0.85));
      attempts++;
    } while (attempts < 50 && placedX.some(px => Math.abs(px - cx) < 100));
    if (attempts >= 50) continue;
    placedX.push(cx);

    const canyonW = randInt(rng, pass.widthRange[0], pass.widthRange[1]);
    const surfY = findSurface(collisionData, width, height, cx);
    if (surfY < 0) continue;

    const startY = surfY + Math.floor((height - surfY) * 0.2);
    const endY = surfY + Math.floor((height - surfY) * pass.depthFraction);

    for (let y = startY; y <= endY && y < height - 50; y++) {
      for (let dx = -Math.floor(canyonW / 2); dx <= Math.floor(canyonW / 2); dx++) {
        const px = cx + dx;
        if (px < 40 || px >= width - 40) continue;
        // Feather edges: 50% chance to clear the outermost 2px
        const edgeDist = Math.floor(canyonW / 2) - Math.abs(dx);
        if (edgeDist < 3 && rng() > 0.5) continue;
        if (isSolid(collisionData, width, px, y, height)) {
          clearPixel(visualData, collisionData, width, px, y);
        }
      }
    }
  }
}

function applySwissCheesePass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  heightMap: Float64Array,
  pass: Extract<SpecialPass, { type: 'swissCheese' }>,
  perm: Uint8Array,
): void {
  let carvedCount = 0;
  const maxCarve = Math.floor(width * height * 0.25);

  // Scan at lower resolution for performance, then carve circles
  const step = 8;
  for (let x = 40; x < width - 40; x += step) {
    const surfY = Math.round(heightMap[x]);
    for (let y = surfY + pass.minDepth; y < height - 50; y += step) {
      if (carvedCount >= maxCarve) return;
      // Use a different noise offset than cave noise
      const n = noise2D(x * 0.02 + 100, y * 0.02 + 100, perm);
      if (n <= (1 - pass.density)) continue;

      const radius = pass.holeRadius[0] + Math.floor(Math.abs(noise2D(x * 0.05, y * 0.05, perm)) * (pass.holeRadius[1] - pass.holeRadius[0]));
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius) continue;
          const px = x + dx;
          const py = y + dy;
          if (px < 40 || px >= width - 40 || py < 0 || py >= height - 50) continue;
          if (isSolid(collisionData, width, px, py, height)) {
            clearPixel(visualData, collisionData, width, px, py);
            carvedCount++;
          }
        }
      }
    }
  }
}

function applyStalactitePass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  pass: Extract<SpecialPass, { type: 'stalactites' }>,
  rng: () => number,
  perm: Uint8Array,
  palette: TerrainColors,
): void {
  const placed: number[] = [];
  for (let i = 0; i < pass.count; i++) {
    // Find a cave ceiling: solid above, air below
    let cx = 0, cy = 0, found = false;
    for (let attempt = 0; attempt < 80; attempt++) {
      cx = randInt(rng, 60, width - 60);
      // Scan down for solid-to-air transition
      for (let y = 20; y < height - 100; y++) {
        if (isSolid(collisionData, width, cx, y, height) && !isSolid(collisionData, width, cx, y + 1, height)) {
          cy = y + 1;
          if (placed.every(px => Math.abs(px - cx) > 30)) {
            found = true;
            break;
          }
        }
      }
      if (found) break;
    }
    if (!found) continue;
    placed.push(cx);

    const len = randInt(rng, pass.length[0], pass.length[1]);
    const bw = randInt(rng, pass.baseWidth[0], pass.baseWidth[1]);
    drawTriangle(visualData, collisionData, width, height,
      cx, cy, cy + len, Math.floor(bw / 2),
      palette.rock, palette.rockDark, perm);
  }
}

function applyStalagmitePass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  pass: Extract<SpecialPass, { type: 'stalagmites' }>,
  rng: () => number,
  perm: Uint8Array,
  palette: TerrainColors,
): void {
  const placed: number[] = [];
  for (let i = 0; i < pass.count; i++) {
    let cx = 0, cy = 0, found = false;
    for (let attempt = 0; attempt < 80; attempt++) {
      cx = randInt(rng, 60, width - 60);
      // Scan up from bottom for air-to-solid transition (cave floor)
      for (let y = height - 60; y > 50; y--) {
        if (isSolid(collisionData, width, cx, y, height) && !isSolid(collisionData, width, cx, y - 1, height)) {
          cy = y - 1;
          if (placed.every(px => Math.abs(px - cx) > 30)) {
            found = true;
            break;
          }
        }
      }
      if (found) break;
    }
    if (!found) continue;
    placed.push(cx);

    const len = randInt(rng, pass.length[0], pass.length[1]);
    const bw = randInt(rng, pass.baseWidth[0], pass.baseWidth[1]);
    // Upward pointing: base at cy, tip at cy - len
    drawTriangle(visualData, collisionData, width, height,
      cx, cy, cy - len, Math.floor(bw / 2),
      palette.rock, palette.rockDark, perm);
  }
}

function applyIceSpikePass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  pass: Extract<SpecialPass, { type: 'iceSpikes' }>,
  rng: () => number,
  perm: Uint8Array,
  palette: TerrainColors,
): void {
  const placed: number[] = [];
  for (let i = 0; i < pass.count; i++) {
    let cx = 0;
    let attempts = 0;
    do {
      cx = randInt(rng, Math.floor(width * 0.1), Math.floor(width * 0.9));
      attempts++;
    } while (attempts < 50 && placed.some(px => Math.abs(px - cx) < 60));
    if (attempts >= 50) continue;
    placed.push(cx);

    const surfY = findSurface(collisionData, width, height, cx);
    if (surfY < 0) continue;

    const spikeH = randInt(rng, pass.height[0], pass.height[1]);
    const bw = randInt(rng, pass.baseWidth[0], pass.baseWidth[1]);
    // Upward pointing spike on surface
    drawTriangle(visualData, collisionData, width, height,
      cx, surfY, surfY - spikeH, Math.floor(bw / 2),
      palette.grassBody, palette.grassTop, perm);
  }
}

function applySnowDriftPass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  pass: Extract<SpecialPass, { type: 'snowDrifts' }>,
  rng: () => number,
  perm: Uint8Array,
  palette: TerrainColors,
): void {
  for (let i = 0; i < pass.count; i++) {
    const cx = randInt(rng, Math.floor(width * 0.1), Math.floor(width * 0.9));
    const surfY = findSurface(collisionData, width, height, cx);
    if (surfY < 0) continue;

    const dw = randInt(rng, pass.width[0], pass.width[1]);
    const dh = randInt(rng, pass.height[0], pass.height[1]);
    const halfW = Math.floor(dw / 2);

    // Half-ellipse mound above surface
    for (let dx = -halfW; dx <= halfW; dx++) {
      const px = cx + dx;
      if (px < 0 || px >= width) continue;
      const ellipseH = Math.floor(dh * Math.sqrt(1 - (dx * dx) / (halfW * halfW)));
      for (let dy = 0; dy < ellipseH; dy++) {
        const py = surfY - dy - 1;
        if (py < 0 || py >= height) continue;
        if (!isSolid(collisionData, width, px, py, height)) {
          setPixelTinted(visualData, collisionData, width, px, py,
            palette.grassBody[0], palette.grassBody[1], palette.grassBody[2], perm);
        }
      }
    }
  }
}

function applyTreeTrunkPass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  waterLevel: number,
  pass: Extract<SpecialPass, { type: 'treeTrunks' }>,
  rng: () => number,
  perm: Uint8Array,
  palette: TerrainColors,
): void {
  const placed: number[] = [];
  for (let i = 0; i < pass.count; i++) {
    let cx = 0;
    let attempts = 0;
    do {
      cx = randInt(rng, Math.floor(width * 0.12), Math.floor(width * 0.88));
      attempts++;
    } while (attempts < 50 && placed.some(px => Math.abs(px - cx) < 200));
    if (attempts >= 50) continue;
    placed.push(cx);

    const trunkW = randInt(rng, pass.width[0], pass.width[1]);
    const canopyR = randInt(rng, pass.canopyRadius[0], pass.canopyRadius[1]);
    const trunkTop = Math.floor(height * randFloat(rng, 0.40, 0.60));
    const trunkBottom = waterLevel;
    const halfW = Math.floor(trunkW / 2);

    // Draw trunk (vertical rectangle)
    for (let y = trunkTop; y <= trunkBottom && y < height; y++) {
      for (let dx = -halfW; dx <= halfW; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= width) continue;
        const isEdge = Math.abs(dx) >= halfW - 1;
        const [r, g, b] = isEdge ? palette.dirtDark : palette.dirt;
        setPixelTinted(visualData, collisionData, width, px, y, r, g, b, perm);
      }
    }

    // Draw canopy (filled circle at trunk top)
    for (let dy = -canopyR; dy <= canopyR; dy++) {
      for (let dx = -canopyR; dx <= canopyR; dx++) {
        if (dx * dx + dy * dy > canopyR * canopyR) continue;
        const px = cx + dx;
        const py = trunkTop + dy;
        if (px < 0 || px >= width || py < 0 || py >= height) continue;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const isOuter = dist > canopyR * 0.7;
        const [r, g, b] = isOuter ? palette.grassBody : palette.grassTop;
        setPixelTinted(visualData, collisionData, width, px, py, r, g, b, perm);
      }
    }
    // Flatten top 4px of canopy for standing
    for (let dx = -canopyR; dx <= canopyR; dx++) {
      if (dx * dx > canopyR * canopyR * 0.8) continue;
      const px = cx + dx;
      if (px < 0 || px >= width) continue;
      for (let dy = 0; dy < 4; dy++) {
        const py = trunkTop - canopyR + dy;
        if (py < 0 || py >= height) continue;
        setPixelTinted(visualData, collisionData, width, px, py,
          palette.grassTop[0], palette.grassTop[1], palette.grassTop[2], perm);
      }
    }
  }
}

function applyLavaVentPass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  waterLevel: number,
  pass: Extract<SpecialPass, { type: 'lavaVents' }>,
  rng: () => number,
  perm: Uint8Array,
  palette: TerrainColors,
): void {
  // Caldera floor = center 60%
  const zoneL = Math.floor(width * 0.2);
  const zoneR = Math.floor(width * 0.8);

  for (let i = 0; i < pass.count; i++) {
    const cx = randInt(rng, zoneL, zoneR);
    const ventW = randInt(rng, pass.width[0], pass.width[1]);
    const surfY = findSurface(collisionData, width, height, cx);
    if (surfY < 0) continue;

    const halfW = Math.floor(ventW / 2);
    // Carve chimney from surface to water level
    for (let y = surfY; y <= waterLevel && y < height; y++) {
      for (let dx = -halfW; dx <= halfW; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= width) continue;
        if (isSolid(collisionData, width, px, y, height)) {
          clearPixel(visualData, collisionData, width, px, y);
        }
      }
    }

    // Rock mound around vent opening (10px semicircle)
    for (let dy = -10; dy <= 0; dy++) {
      const moundW = Math.floor(Math.sqrt(100 - dy * dy)) + halfW;
      for (let dx = -moundW; dx <= moundW; dx++) {
        const px = cx + dx;
        const py = surfY + dy;
        if (px < 0 || px >= width || py < 0 || py >= height) continue;
        if (!isSolid(collisionData, width, px, py, height)) {
          setPixelTinted(visualData, collisionData, width, px, py,
            palette.rockDark[0], palette.rockDark[1], palette.rockDark[2], perm);
        }
      }
    }
  }
}

function applyFortressWallPass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  waterLevel: number,
  heightMap: Float64Array,
  pass: Extract<SpecialPass, { type: 'fortressWalls' }>,
  perm: Uint8Array,
  palette: TerrainColors,
): void {
  // Build walls on inner edges of each fortress side
  const sides = [
    { searchStart: Math.floor(width * 0.25), searchEnd: Math.floor(width * 0.40), dir: 1 },  // left fortress inner edge
    { searchStart: Math.floor(width * 0.75), searchEnd: Math.floor(width * 0.60), dir: -1 }, // right fortress inner edge
  ];

  for (let si = 0; si < Math.min(pass.count, sides.length); si++) {
    const side = sides[si];
    // Find inner edge: where terrain starts dropping significantly
    let wallX = side.searchStart;
    const step = side.dir;
    let prevH = heightMap[wallX];
    for (let x = side.searchStart; x !== side.searchEnd; x += step) {
      if (x < 0 || x >= width) break;
      const h = heightMap[x];
      if (h - prevH > 5) { // surface dropping (higher Y = lower terrain)
        wallX = x;
        break;
      }
      prevH = h;
    }

    const surfY = Math.round(heightMap[wallX]);
    const wallHeight = Math.floor(height * randFloat(() => 0.5, pass.height[0], pass.height[1]));
    const wallBottom = Math.min(surfY + wallHeight, waterLevel + 10);

    // Draw wall
    for (let y = surfY; y <= wallBottom && y < height; y++) {
      for (let dx = 0; dx < pass.thickness; dx++) {
        const px = wallX + dx * step;
        if (px < 0 || px >= width) continue;
        const isEdge = dx === 0 || dx === pass.thickness - 1;
        const [r, g, b] = isEdge ? palette.rock : palette.rockDark;
        setPixelTinted(visualData, collisionData, width, px, y, r, g, b, perm);
      }
    }

    // Battlements along wall top
    if (pass.battlements) {
      let solid = true;
      let segLen = 0;
      for (let dx = 0; dx < pass.thickness; dx++) {
        const px = wallX + dx * step;
        if (px < 0 || px >= width) continue;
        segLen++;
        if (solid && segLen >= 12) { solid = false; segLen = 0; }
        else if (!solid && segLen >= 8) { solid = true; segLen = 0; }

        if (!solid) {
          // Clear battlement gap
          for (let dy = 0; dy < 8; dy++) {
            const py = surfY - dy;
            if (py >= 0 && py < height) {
              // Only clear the wall pixels, not existing terrain
            }
          }
        } else {
          // Build battlement merlons
          for (let dy = 1; dy <= 6; dy++) {
            const py = surfY - dy;
            if (py >= 0 && py < height) {
              setPixelTinted(visualData, collisionData, width, px, py,
                palette.rock[0], palette.rock[1], palette.rock[2], perm);
            }
          }
        }
      }
    }
  }
}

function applyOverhangPass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  heightMap: Float64Array,
  pass: Extract<SpecialPass, { type: 'overhangs' }>,
  rng: () => number,
  perm: Uint8Array,
  palette: TerrainColors,
): void {
  const placed: number[] = [];
  for (let i = 0; i < pass.count; i++) {
    // Find sloping surface
    let cx = 0, found = false;
    for (let attempt = 0; attempt < 80; attempt++) {
      cx = randInt(rng, Math.floor(width * 0.2), Math.floor(width * 0.8));
      // Check slope: surface drops over 10 columns
      let slopeOk = false;
      for (let d = 0; d < 10 && cx + d < width; d++) {
        if (heightMap[cx + d] - heightMap[cx] > 3) { slopeOk = true; break; }
      }
      if (slopeOk && placed.every(px => Math.abs(px - cx) > 60)) {
        found = true;
        break;
      }
    }
    if (!found) continue;
    placed.push(cx);

    const ohWidth = randInt(rng, pass.width[0], pass.width[1]);
    const ohDepth = randInt(rng, pass.depth[0], pass.depth[1]);
    const surfY = Math.round(heightMap[cx]);
    const shelfThick = 8;

    // Draw shelf extending outward
    for (let dx = 0; dx < ohWidth; dx++) {
      const px = cx + dx;
      if (px < 0 || px >= width) continue;
      for (let dy = 0; dy < shelfThick; dy++) {
        const py = surfY + dy;
        if (py < 0 || py >= height) continue;
        setPixelTinted(visualData, collisionData, width, px, py,
          palette.rockDark[0], palette.rockDark[1], palette.rockDark[2], perm);
      }
      // Clear below shelf to create overhang
      for (let dy = shelfThick; dy < shelfThick + ohDepth; dy++) {
        const py = surfY + dy;
        if (py < 0 || py >= height) continue;
        if (isSolid(collisionData, width, px, py, height)) {
          clearPixel(visualData, collisionData, width, px, py);
        }
      }
    }
  }
}

function applyArchPass(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  waterLevel: number,
  pass: Extract<SpecialPass, { type: 'arches' }>,
  rng: () => number,
  perm: Uint8Array,
  palette: TerrainColors,
): void {
  const gaps = findWaterGaps(collisionData, width, height, waterLevel, pass.archWidth[1] + 100);
  for (let i = 0; i < Math.min(pass.count, gaps.length); i++) {
    const gap = gaps[i];
    const archH = randInt(rng, pass.archHeight[0], pass.archHeight[1]);
    const thick = pass.thickness;

    const leftSurf = findSurface(collisionData, width, height, gap.start - 1);
    const rightSurf = findSurface(collisionData, width, height, gap.end);
    if (leftSurf < 0 || rightSurf < 0) continue;
    const pillarTop = Math.min(leftSurf, rightSurf) - archH;

    // Left pillar
    for (let y = pillarTop; y <= leftSurf; y++) {
      for (let dx = 0; dx < thick; dx++) {
        const px = gap.start - thick + dx;
        if (px >= 0 && px < width && y >= 0 && y < height) {
          const [r, g, b] = dx === 0 || dx === thick - 1 ? palette.rockDark : palette.rock;
          setPixelTinted(visualData, collisionData, width, px, y, r, g, b, perm);
        }
      }
    }
    // Right pillar
    for (let y = pillarTop; y <= rightSurf; y++) {
      for (let dx = 0; dx < thick; dx++) {
        const px = gap.end + dx;
        if (px >= 0 && px < width && y >= 0 && y < height) {
          const [r, g, b] = dx === 0 || dx === thick - 1 ? palette.rockDark : palette.rock;
          setPixelTinted(visualData, collisionData, width, px, y, r, g, b, perm);
        }
      }
    }
    // Curved arch beam connecting tops
    const archCX = (gap.start + gap.end) / 2;
    const archRadius = gap.span / 2 + thick;
    for (let x = gap.start - thick; x <= gap.end + thick; x++) {
      if (x < 0 || x >= width) continue;
      const dx = x - archCX;
      const archY = pillarTop - Math.floor(Math.sqrt(Math.max(0, archRadius * archRadius - dx * dx)) * 0.3);
      for (let dy = 0; dy < thick; dy++) {
        const py = archY + dy;
        if (py >= 0 && py < height) {
          const [r, g, b] = dy === 0 || dy === thick - 1 ? palette.rockDark : palette.rock;
          setPixelTinted(visualData, collisionData, width, x, py, r, g, b, perm);
        }
      }
    }
  }
}

// ─── Fortress Valley Flood Pass ───

function applyFortressValleyFlood(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  waterLevel: number,
): void {
  // Expanded flood zone: center 50%
  const centerStart = Math.floor(width * 0.25);
  const centerEnd = Math.floor(width * 0.75);
  for (let x = centerStart; x < centerEnd; x++) {
    const surfY = findSurface(collisionData, width, height, x);
    if (surfY < 0) continue;
    // Carve terrain to 30px below water level
    if (surfY > waterLevel - 40) {
      for (let y = waterLevel - 10; y < waterLevel + 30 && y < height - 50; y++) {
        if (isSolid(collisionData, width, x, y, height)) {
          clearPixel(visualData, collisionData, width, x, y);
        }
      }
    }
  }
}

// ─── Treetop Canopy Platform Placement (v2: 4 layers) ───

function placeTreetopPlatforms(
  visualData: Uint8ClampedArray,
  collisionData: Uint8ClampedArray,
  width: number,
  height: number,
  waterLevel: number,
  rng: () => number,
  perm: Uint8Array,
  archetype: MapArchetype,
): void {
  const bodyColor = archetype.platformColors?.body ?? PLATFORM_COLOR;
  const edgeColor = archetype.platformColors?.edge ?? PLATFORM_EDGE;

  // Four canopy layers
  const layers = [
    { yMin: waterLevel - 120, yMax: waterLevel - 40, count: 2 + Math.floor(rng() * 2), widthRange: [90, 140] as [number, number] },
    { yMin: waterLevel - 250, yMax: waterLevel - 100, count: 3 + Math.floor(rng() * 3), widthRange: [70, 110] as [number, number] },
    { yMin: waterLevel - 400, yMax: waterLevel - 220, count: 3 + Math.floor(rng() * 3), widthRange: [50, 90] as [number, number] },
    { yMin: waterLevel - 580, yMax: waterLevel - 380, count: 2 + Math.floor(rng() * 3), widthRange: [30, 65] as [number, number] },
  ];

  const allPlaced: { x: number; y: number; w: number }[] = [];

  for (let li = 0; li < layers.length; li++) {
    const layer = layers[li];
    for (let i = 0; i < layer.count; i++) {
      const platW = randInt(rng, layer.widthRange[0], layer.widthRange[1]);
      const platH = randInt(rng, 8, 14);

      let px = 0;
      let valid = false;
      for (let attempt = 0; attempt < 40; attempt++) {
        px = Math.floor(width * 0.10 + rng() * (width * 0.80 - platW));
        // Check no horizontal overlap with same-layer platforms
        const sameLayer = allPlaced.filter(p => p.y >= layer.yMin && p.y <= layer.yMax);
        if (sameLayer.every(p => px + platW < p.x - 10 || px > p.x + p.w + 10)) {
          // For layers 2+, check vertical connectivity to layer below
          if (li > 0) {
            const below = allPlaced.filter(p => p.y > layer.yMax && p.y <= layer.yMax + 200);
            if (below.some(p => Math.abs((px + platW / 2) - (p.x + p.w / 2)) < 80)) {
              valid = true;
              break;
            }
          } else {
            valid = true;
            break;
          }
        }
      }
      if (!valid) {
        // Fallback: place anyway if we couldn't find connected spot
        px = Math.floor(width * 0.10 + rng() * (width * 0.80 - platW));
      }

      const py = Math.floor(layer.yMin + rng() * (layer.yMax - layer.yMin));
      if (py < 10 || py >= height) continue;

      allPlaced.push({ x: px, y: py, w: platW });
      drawPlatform(visualData, collisionData, width, height, px, py, platW, platH, perm, bodyColor, edgeColor);
    }
  }

  // Vine connections: 30% chance between nearby platforms
  for (let i = 0; i < allPlaced.length; i++) {
    for (let j = i + 1; j < allPlaced.length; j++) {
      const a = allPlaced[i];
      const b = allPlaced[j];
      const acx = a.x + a.w / 2;
      const bcx = b.x + b.w / 2;
      const dist = Math.sqrt(Math.pow(acx - bcx, 2) + Math.pow(a.y - b.y, 2));
      if (dist < 150 && rng() < 0.3) {
        // Draw thin vine line between platform edges
        const steps = Math.ceil(dist);
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const vx = Math.round(acx + (bcx - acx) * t);
          const vy = Math.round(a.y + (b.y - a.y) * t);
          if (vx >= 0 && vx < width && vy >= 0 && vy < height) {
            if (!isSolid(collisionData, width, vx, vy, height)) {
              setPixel(visualData, collisionData, width, vx, vy, 45, 60, 20);
              // 2px wide vine
              if (vx + 1 < width && !isSolid(collisionData, width, vx + 1, vy, height)) {
                setPixel(visualData, collisionData, width, vx + 1, vy, 45, 60, 20);
              }
            }
          }
        }
      }
    }
  }
}

// ─── Main Generator ───

export function generateTerrain(
  width: number,
  height: number,
  seed?: number,
  mapType?: MapType,
): TerrainGenerationResult {
  const usedSeed = seed ?? Math.floor(Math.random() * 2147483647);
  const perm = createPermutationTable(usedSeed);
  const rng = createSeededRng(usedSeed ^ 0x5DEECE66);

  // Resolve archetype
  let resolvedMapType: MapType;
  let archetype: MapArchetype;
  if (!mapType || mapType === MapType.Random) {
    archetype = selectRandomArchetype(rng);
    resolvedMapType = archetype.id as MapType;
  } else {
    archetype = ARCHETYPES[mapType] ?? ARCHETYPES[MapType.RollingMeadow];
    resolvedMapType = mapType;
  }

  const palette = archetype.palette ?? DEFAULT_PALETTE;

  // Scale factors relative to reference 2048x1024
  const scaleX = width / 2048;
  const scaleY = height / 1024;

  const visualData = new Uint8ClampedArray(width * height * 4);
  const collisionData = new Uint8ClampedArray(width * height * 4);

  // ─── 1. Height Map with Archetype Parameters ───

  const heightMap = new Float64Array(width);

  const baseHeight = height * archetype.baseHeightFraction;
  const heightVariation = height * archetype.heightVariationFraction;
  const noiseScaleX = archetype.noiseScaleX;

  // Pre-compute column cache for spikyColumns profile
  let columnCache: Float64Array | null = null;
  if (archetype.heightProfileFn === 'spikyColumns') {
    columnCache = new Float64Array(width);
    columnCache.fill(-999);
  }

  for (let x = 0; x < width; x++) {
    // Primary terrain shape
    const primaryNoise = fbm(
      x * noiseScaleX, 0, perm,
      archetype.primaryOctaves,
      archetype.primaryLacunarity,
      archetype.primaryPersistence,
    );

    // Medium detail
    const medNoise = fbm(
      x * noiseScaleX * archetype.medNoiseScale, 0.5, perm,
      archetype.medOctaves,
      archetype.primaryLacunarity,
      archetype.primaryPersistence * 0.9,
    );

    // High-frequency surface detail
    const detailNoise = fbm(
      x * noiseScaleX * archetype.detailNoiseScale, 1.0, perm,
      archetype.detailOctaves,
      archetype.primaryLacunarity,
      archetype.primaryPersistence * 0.6,
    );

    // Mesa/plateau effect
    let h = primaryNoise;
    if (archetype.mesaEnabled) {
      const mesaFactor = noise2D(x * 0.001, 3.7, perm);
      if (mesaFactor > archetype.mesaThreshold) {
        const flattenStrength = (mesaFactor - archetype.mesaThreshold) * 2.0;
        if (h > archetype.mesaFlattenTarget) {
          h = lerp(h, archetype.mesaFlattenTarget, Math.min(1, flattenStrength));
        }
      }
    }

    // Cliff effect
    if (archetype.cliffEnabled) {
      const cliffFactor = noise2D(x * 0.0015, 7.3, perm);
      if (cliffFactor > archetype.cliffThreshold) {
        const sign = h >= 0 ? 1 : -1;
        h = sign * Math.pow(Math.abs(h), archetype.cliffPower);
      }
    }

    const noiseHeight = baseHeight
      + h * heightVariation
      + medNoise * (heightVariation * archetype.medAmplitude)
      + detailNoise * (heightVariation * archetype.detailAmplitude);

    // Center dip
    const centerDist = Math.abs(x - width / 2) / (width / 2);
    const centerDip = archetype.centerDipFraction > 0
      ? (1 - centerDist * centerDist) * height * archetype.centerDipFraction
      : 0;

    const noiseResult = noiseHeight + centerDip;

    // Height profile blending
    if (archetype.heightProfileFn !== 'none' && archetype.heightProfileStrength > 0) {
      const profileH = computeHeightProfile(
        archetype.heightProfileFn, x, width, height,
        baseHeight, heightVariation, rng, perm, columnCache,
      );
      heightMap[x] = lerp(noiseResult, profileH, archetype.heightProfileStrength);
    } else {
      heightMap[x] = noiseResult;
    }
  }

  // Edge fade (scaled)
  const edgeFadeWidth = archetype.edgeFadeWidth * scaleX;
  for (let x = 0; x < width; x++) {
    const edgeFade = Math.min(x / edgeFadeWidth, (width - 1 - x) / edgeFadeWidth, 1);
    if (edgeFade < 1) {
      heightMap[x] = lerp(height * 0.35, heightMap[x], edgeFade);
    }
  }

  // ─── 2. Fill Terrain Pixels ───

  for (let x = 0; x < width; x++) {
    const surfaceY = Math.round(heightMap[x]);

    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;

      if (y < surfaceY) {
        // Sky - transparent
        visualData[idx] = 0;
        visualData[idx + 1] = 0;
        visualData[idx + 2] = 0;
        visualData[idx + 3] = 0;
        collisionData[idx] = 0;
        collisionData[idx + 1] = 0;
        collisionData[idx + 2] = 0;
        collisionData[idx + 3] = 0;
      } else {
        const depthFromSurface = y - surfaceY;

        let r: number, g: number, b: number;

        if (depthFromSurface <= 1) {
          [r, g, b] = palette.grassTop;
        } else if (depthFromSurface <= 6) {
          [r, g, b] = palette.grassBody;
        } else if (depthFromSurface <= 60) {
          const t = (depthFromSurface - 6) / 54;
          r = Math.round(lerp(palette.dirt[0], palette.dirtDark[0], t));
          g = Math.round(lerp(palette.dirt[1], palette.dirtDark[1], t));
          b = Math.round(lerp(palette.dirt[2], palette.dirtDark[2], t));

          // Reddish-brown patches
          const patchNoise = noise2D(x * 0.012, y * 0.012, perm);
          if (patchNoise > 0.15) {
            const patchBlend = (patchNoise - 0.15) * 2.5;
            const blend = Math.min(1, patchBlend);
            r = Math.round(lerp(r, palette.redBrown[0], blend));
            g = Math.round(lerp(g, palette.redBrown[1], blend));
            b = Math.round(lerp(b, palette.redBrown[2], blend));
          }
        } else {
          const rockDepth = Math.min(1, (depthFromSurface - 60) / 100);
          r = Math.round(lerp(palette.rock[0], palette.rockDark[0], rockDepth));
          g = Math.round(lerp(palette.rock[1], palette.rockDark[1], rockDepth));
          b = Math.round(lerp(palette.rock[2], palette.rockDark[2], rockDepth));
        }

        // Subtle noise variation
        const colorNoise = noise2D(x * 0.08, y * 0.08, perm) * 6;
        r = Math.max(0, Math.min(255, Math.round(r + colorNoise)));
        g = Math.max(0, Math.min(255, Math.round(g + colorNoise)));
        b = Math.max(0, Math.min(255, Math.round(b + colorNoise)));

        visualData[idx] = r;
        visualData[idx + 1] = g;
        visualData[idx + 2] = b;
        visualData[idx + 3] = 255;

        collisionData[idx] = 255;
        collisionData[idx + 1] = 255;
        collisionData[idx + 2] = 255;
        collisionData[idx + 3] = 255;
      }
    }
  }

  // ─── 3. Carve Caves ───

  const bedrockMargin = archetype.caveBedrockMargin;
  const caveMinDepth = archetype.caveMinDepth;
  const caveFreq = archetype.caveNoiseFrequency;
  const caveThreshold = archetype.caveThreshold;
  const bedrockY = height - bedrockMargin;

  for (let x = 40; x < width - 40; x++) {
    const surfaceY = Math.round(heightMap[x]);
    const startY = surfaceY + caveMinDepth + 1;
    const endY = Math.min(height, bedrockY);

    for (let y = startY; y < endY; y++) {
      if (!isSolid(collisionData, width, x, y, height)) continue;

      const caveNoise = noise2D(x * caveFreq, y * caveFreq, perm);
      if (caveNoise > caveThreshold) {
        clearPixel(visualData, collisionData, width, x, y);
      }
    }
  }

  // ─── 4. Apply Special Passes ───

  const waterLevel = Math.floor(height * archetype.waterLevelFraction);

  for (const pass of archetype.specialPasses) {
    switch (pass.type) {
      case 'tunnels':
        applyTunnelPass(visualData, collisionData, width, height, heightMap, pass, rng);
        break;
      case 'bridges':
        applyBridgePass(visualData, collisionData, width, height, waterLevel, pass, rng, perm, palette);
        break;
      case 'spires':
        applySpirePass(visualData, collisionData, width, height, pass, rng, perm, palette);
        break;
      case 'craters':
        applyCraterPass(visualData, collisionData, width, height, pass, rng);
        break;
      case 'canyons':
        applyCanyonPass(visualData, collisionData, width, height, pass, rng);
        break;
      case 'swissCheese':
        applySwissCheesePass(visualData, collisionData, width, height, heightMap, pass, perm);
        break;
      case 'stalactites':
        applyStalactitePass(visualData, collisionData, width, height, pass, rng, perm, palette);
        break;
      case 'stalagmites':
        applyStalagmitePass(visualData, collisionData, width, height, pass, rng, perm, palette);
        break;
      case 'iceSpikes':
        applyIceSpikePass(visualData, collisionData, width, height, pass, rng, perm, palette);
        break;
      case 'snowDrifts':
        applySnowDriftPass(visualData, collisionData, width, height, pass, rng, perm, palette);
        break;
      case 'treeTrunks':
        applyTreeTrunkPass(visualData, collisionData, width, height, waterLevel, pass, rng, perm, palette);
        break;
      case 'lavaVents':
        applyLavaVentPass(visualData, collisionData, width, height, waterLevel, pass, rng, perm, palette);
        break;
      case 'fortressWalls':
        applyFortressWallPass(visualData, collisionData, width, height, waterLevel, heightMap, pass, perm, palette);
        break;
      case 'overhangs':
        applyOverhangPass(visualData, collisionData, width, height, heightMap, pass, rng, perm, palette);
        break;
      case 'arches':
        applyArchPass(visualData, collisionData, width, height, waterLevel, pass, rng, perm, palette);
        break;
    }
  }

  // Fortress valley flood pass (strengthened)
  if (resolvedMapType === MapType.Fortress) {
    applyFortressValleyFlood(visualData, collisionData, width, height, waterLevel);
  }

  // ─── 5. Place Boulders on Surface (themed) ───

  const spawnGuardLeft = width * 0.15;
  const spawnGuardRight = width * 0.85;
  const theme = archetype.obstacleTheme;

  const boulderCount = archetype.boulderCount[0] +
    Math.floor(rng() * (archetype.boulderCount[1] - archetype.boulderCount[0] + 1));

  for (let i = 0; i < boulderCount; i++) {
    const bx = Math.floor(spawnGuardLeft + rng() * (spawnGuardRight - spawnGuardLeft));
    const radiusMin = Math.round(archetype.boulderRadius[0] * scaleX);
    const radiusMax = Math.round(archetype.boulderRadius[1] * scaleX);
    const radius = radiusMin + Math.floor(rng() * (radiusMax - radiusMin + 1));

    const surfY = findSurface(collisionData, width, height, bx);
    if (surfY < 0 || surfY >= waterLevel) continue;
    const by = surfY - radius;

    drawThemedBoulder(visualData, collisionData, width, height, bx, by, radius, perm, theme);
  }

  // ─── 6. Place Crates on Surface (themed) ───

  const crateCount = archetype.crateCount[0] +
    Math.floor(rng() * (archetype.crateCount[1] - archetype.crateCount[0] + 1));

  for (let i = 0; i < crateCount; i++) {
    const cx = Math.floor(spawnGuardLeft + rng() * (spawnGuardRight - spawnGuardLeft));
    const sizeMin = Math.round(archetype.crateSize[0] * scaleX);
    const sizeMax = Math.round(archetype.crateSize[1] * scaleX);
    const size = sizeMin + Math.floor(rng() * (sizeMax - sizeMin + 1));

    const surfY = findSurface(collisionData, width, height, cx);
    if (surfY < 0 || surfY >= waterLevel) continue;
    const cy = surfY - Math.floor(size / 2);

    drawThemedCrate(visualData, collisionData, width, height, cx, cy, size, theme);
  }

  // ─── 7. Place Floating Platforms ───

  if (resolvedMapType === MapType.TreetopCanopy) {
    placeTreetopPlatforms(visualData, collisionData, width, height, waterLevel, rng, perm, archetype);
  } else {
    const platformCount = archetype.platformCount[0] +
      Math.floor(rng() * (archetype.platformCount[1] - archetype.platformCount[0] + 1));

    const zoneLeft = Math.floor(width * archetype.platformZoneX[0]);
    const zoneRight = Math.floor(width * archetype.platformZoneX[1]);

    const platBodyColor = archetype.platformColors?.body;
    const platEdgeColor = archetype.platformColors?.edge;

    for (let i = 0; i < platformCount; i++) {
      const platWMin = Math.round(archetype.platformWidth[0] * scaleX);
      const platWMax = Math.round(archetype.platformWidth[1] * scaleX);
      const platW = platWMin + Math.floor(rng() * (platWMax - platWMin + 1));

      const platHMin = Math.round(archetype.platformHeight[0] * scaleY);
      const platHMax = Math.round(archetype.platformHeight[1] * scaleY);
      const platH = platHMin + Math.floor(rng() * (platHMax - platHMin + 1));

      const px = zoneLeft + Math.floor(rng() * Math.max(1, zoneRight - zoneLeft - platW));

      // Find surface below
      const midX = Math.min(px + Math.floor(platW / 2), width - 1);
      const surfY = findSurface(collisionData, width, height, midX);
      if (surfY < 0) continue;

      const gapMin = Math.round(archetype.platformGapAboveSurface[0] * scaleY);
      const gapMax = Math.round(archetype.platformGapAboveSurface[1] * scaleY);
      const gap = gapMin + Math.floor(rng() * (gapMax - gapMin + 1));
      const py = surfY - gap;
      if (py < 20) continue;

      drawPlatform(visualData, collisionData, width, height, px, py, platW, platH, perm, platBodyColor, platEdgeColor);
    }
  }

  // ─── 8. Fill Ratio Logging (sampled for speed) ───
  if (typeof console !== 'undefined') {
    // Sample every 4th pixel instead of checking all ~2.88M
    let solidCount = 0;
    let sampleCount = 0;
    for (let i = 3; i < collisionData.length; i += 16) {
      if (collisionData[i] > 0) solidCount++;
      sampleCount++;
    }
    const fillRatio = solidCount / sampleCount;
    console.log(`[TerrainGenerator] ${archetype.name}: fill ratio = ${(fillRatio * 100).toFixed(1)}%`);
  }

  return { visualData, collisionData, resolvedMapType };
}

/** Get the display name for a map type. */
export function getMapTypeName(mapType: MapType): string {
  if (mapType === MapType.Random) return 'Random';
  const archetype = ARCHETYPES[mapType];
  return archetype?.name ?? mapType;
}

/** Get all available map types in display order. */
export const MAP_TYPE_LIST: MapType[] = [
  MapType.RollingMeadow,
  MapType.CavernNetwork,
  MapType.IslandChain,
  MapType.Fortress,
  MapType.PillarForest,
  MapType.FrozenTundra,
  MapType.VolcanicCaldera,
  MapType.TreetopCanopy,
  MapType.Random,
];

/** Check if a map type uses lava water (Volcanic Caldera). */
export function isLavaMap(mapType: MapType): boolean {
  return mapType === MapType.VolcanicCaldera;
}
