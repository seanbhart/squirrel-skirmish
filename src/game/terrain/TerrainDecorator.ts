/**
 * Terrain surface decorations: grass blades, small props, and rock-face details.
 *
 * Scans the collision mask to locate surface pixels and draws visual-only
 * Graphics decorations themed per MapType. All decorations live in a single
 * Container that sits above the terrain sprite but below entities.
 *
 * Performance strategy: one Graphics object per ~200px horizontal segment,
 * keeping the total draw-call count low.
 */

import { Container, Graphics } from 'pixi.js';
import { CollisionMask } from './CollisionMask';
import { MapType } from '../types';

// ─── Theme Palette ───

interface DecorationTheme {
  /** Primary grass / blade colours (RGB arrays) */
  bladeColors: [number, number, number][];
  /** Blade height range [min, max] in pixels */
  bladeHeight: [number, number];
  /** Blade width at base in pixels */
  bladeWidth: number;
  /** Optional prop colors (flowers, pebbles, mushrooms) */
  propColors: [number, number, number][];
  /** Rock-face accent colour */
  rockAccent: [number, number, number];
  /** Decoration label used only for readability */
  label: string;
}

const THEMES: Record<string, DecorationTheme> = {
  meadow: {
    bladeColors: [
      [40, 90, 20],
      [55, 110, 30],
      [35, 75, 15],
      [60, 120, 35],
    ],
    bladeHeight: [4, 10],
    bladeWidth: 2,
    propColors: [
      [220, 60, 60],   // red flower
      [255, 210, 50],   // yellow flower
      [200, 200, 210],  // pebble
    ],
    rockAccent: [42, 38, 34],
    label: 'meadow',
  },

  tundra: {
    bladeColors: [
      [160, 185, 210],
      [140, 170, 200],
      [180, 200, 225],
      [200, 220, 240],
    ],
    bladeHeight: [3, 7],
    bladeWidth: 2,
    propColors: [
      [190, 210, 230],  // ice chip
      [170, 190, 215],  // snow lump
    ],
    rockAccent: [50, 58, 68],
    label: 'tundra',
  },

  caldera: {
    bladeColors: [
      [50, 38, 28],
      [65, 45, 30],
      [40, 30, 22],
      [55, 35, 25],
    ],
    bladeHeight: [2, 5],
    bladeWidth: 2,
    propColors: [
      [80, 50, 25],  // charred bit
      [60, 35, 18],  // ash clump
    ],
    rockAccent: [35, 25, 18],
    label: 'caldera',
  },

  cavern: {
    bladeColors: [
      [30, 60, 25],
      [40, 70, 35],
      [25, 50, 20],
      [45, 80, 40],
    ],
    bladeHeight: [3, 8],
    bladeWidth: 2,
    propColors: [
      [160, 130, 90],  // small mushroom cap
      [130, 110, 80],  // pebble
    ],
    rockAccent: [28, 26, 24],
    label: 'cavern',
  },

  treetop: {
    bladeColors: [
      [50, 100, 30],
      [60, 110, 35],
      [45, 85, 25],
      [70, 120, 40],
    ],
    bladeHeight: [4, 10],
    bladeWidth: 2,
    propColors: [
      [80, 130, 40],   // leaf
      [90, 60, 25],    // twig
      [200, 60, 80],   // berry
    ],
    rockAccent: [35, 30, 22],
    label: 'treetop',
  },

  island: {
    bladeColors: [
      [60, 110, 40],
      [70, 120, 50],
      [50, 95, 30],
      [80, 130, 55],
    ],
    bladeHeight: [4, 9],
    bladeWidth: 2,
    propColors: [
      [210, 190, 140],  // sand pebble
      [180, 80, 50],    // shell
    ],
    rockAccent: [48, 44, 38],
    label: 'island',
  },

  fortress: {
    bladeColors: [
      [70, 68, 62],
      [60, 58, 52],
      [80, 76, 70],
      [50, 48, 44],
    ],
    bladeHeight: [2, 5],
    bladeWidth: 2,
    propColors: [
      [90, 85, 78],   // rubble
      [65, 60, 55],   // stone chip
    ],
    rockAccent: [38, 35, 32],
    label: 'fortress',
  },
};

function getThemeForMapType(mapType: MapType): DecorationTheme {
  switch (mapType) {
    case MapType.RollingMeadow:
      return THEMES.meadow;
    case MapType.FrozenTundra:
      return THEMES.tundra;
    case MapType.VolcanicCaldera:
      return THEMES.caldera;
    case MapType.CavernNetwork:
      return THEMES.cavern;
    case MapType.TreetopCanopy:
      return THEMES.treetop;
    case MapType.IslandChain:
      return THEMES.island;
    case MapType.Fortress:
    case MapType.PillarForest:
      return THEMES.fortress;
    default:
      return THEMES.meadow;
  }
}

// ─── Surface Scanner ───

interface SurfacePoint {
  x: number;
  y: number;
  /** Approximate slope: 0 = flat, 1 = vertical */
  slope: number;
}

/**
 * Scan the collision mask for surface pixels (solid with air above).
 * Returns surface points sampled every `step` pixels horizontally.
 */
function scanSurface(
  mask: CollisionMask,
  waterLevel: number,
  step: number,
): SurfacePoint[] {
  const points: SurfacePoint[] = [];
  const w = mask.width;

  for (let x = 0; x < w; x += step) {
    const surfY = mask.findSurfaceY(x);
    // Skip columns with no terrain or terrain below water
    if (surfY >= waterLevel || surfY >= mask.height) continue;

    // Compute local slope using neighbouring surface heights
    const leftY = x > 0 ? mask.findSurfaceY(x - step) : surfY;
    const rightY = x + step < w ? mask.findSurfaceY(x + step) : surfY;
    const dy = Math.abs(rightY - leftY);
    const slope = Math.min(1, dy / (step * 2));

    points.push({ x, y: surfY, slope });
  }

  return points;
}

// ─── Deterministic random from position ───

function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263 + 1013904223) | 0;
  h = ((h >> 13) ^ h) | 0;
  h = (h * 1274126177 + 1013904223) | 0;
  return ((h >> 16) ^ h) >>> 0;
}

/** Returns 0..1 deterministic pseudo-random from pixel position */
function prand(x: number, y: number, salt: number): number {
  return (hash(x + salt, y) & 0xffff) / 0xffff;
}

// ─── RGB to hex ───

function rgb(r: number, g: number, b: number): number {
  return ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
}

function varyColor(base: [number, number, number], variance: number, seed: number): number {
  const v = (s: number) => Math.max(0, Math.min(255, s + Math.floor((hash(seed, s) & 0xff) / 255 * variance * 2 - variance)));
  return rgb(v(base[0]), v(base[1]), v(base[2]));
}

// ─── Segment size for batching Graphics ───

const SEGMENT_WIDTH = 200;

// ─── Public API ───

/**
 * Build terrain decoration graphics.
 * Returns a Container with all decoration Graphics batched per segment.
 */
export function buildTerrainDecorations(
  mask: CollisionMask,
  mapType: MapType,
  waterLevel: number,
): Container {
  const container = new Container();
  container.label = 'terrain-decorations';

  const theme = getThemeForMapType(mapType);
  const width = mask.width;

  // Scan surface at fine resolution for grass, coarser for props
  const grassPoints = scanSurface(mask, waterLevel, 4);
  const propPoints = scanSurface(mask, waterLevel, 8);

  // Group points into segments for batched Graphics
  const segmentCount = Math.ceil(width / SEGMENT_WIDTH);

  for (let seg = 0; seg < segmentCount; seg++) {
    const segX0 = seg * SEGMENT_WIDTH;
    const segX1 = segX0 + SEGMENT_WIDTH;

    const g = new Graphics();

    // --- Grass blades ---
    for (const pt of grassPoints) {
      if (pt.x < segX0 || pt.x >= segX1) continue;

      // Reduce density on steep slopes
      const densityChance = 1 - pt.slope * 0.8;
      if (prand(pt.x, pt.y, 1) > densityChance) continue;

      const bladeH =
        theme.bladeHeight[0] +
        prand(pt.x, pt.y, 2) * (theme.bladeHeight[1] - theme.bladeHeight[0]);

      // Reduce height on steep slopes
      const effectiveH = bladeH * (1 - pt.slope * 0.6);
      if (effectiveH < 2) continue;

      const lean = (prand(pt.x, pt.y, 3) - 0.5) * 3;
      const colorIdx = Math.floor(prand(pt.x, pt.y, 4) * theme.bladeColors.length);
      const color = varyColor(theme.bladeColors[colorIdx], 12, pt.x + pt.y);

      // Draw a simple triangle blade
      const bx = pt.x;
      const by = pt.y;
      const halfW = theme.bladeWidth * 0.5 + prand(pt.x, pt.y, 5) * 0.5;

      g.moveTo(bx - halfW, by);
      g.lineTo(bx + lean, by - effectiveH);
      g.lineTo(bx + halfW, by);
      g.closePath();
      g.fill({ color, alpha: 0.9 });
    }

    // --- Small decorative props ---
    for (const pt of propPoints) {
      if (pt.x < segX0 || pt.x >= segX1) continue;

      // Only on relatively flat surfaces, ~1 prop per 80-120px
      if (pt.slope > 0.25) continue;
      const propChance = 8 / 100; // ~8% chance per sampled point (sampled every 8px)
      if (prand(pt.x, pt.y, 10) > propChance) continue;

      const colorIdx = Math.floor(prand(pt.x, pt.y, 11) * theme.propColors.length);
      const propColor = varyColor(theme.propColors[colorIdx], 15, pt.x * 3 + pt.y);
      const propType = prand(pt.x, pt.y, 12);

      if (propType < 0.5) {
        // Small dot (flower / pebble)
        const r = 1.5 + prand(pt.x, pt.y, 13) * 1.5;
        g.circle(pt.x, pt.y - r * 0.5, r);
        g.fill({ color: propColor, alpha: 0.85 });
      } else {
        // Tiny rectangle (pebble / chip)
        const pw = 2 + prand(pt.x, pt.y, 14) * 2;
        const ph = 1 + prand(pt.x, pt.y, 15) * 1.5;
        g.rect(pt.x - pw * 0.5, pt.y - ph, pw, ph);
        g.fill({ color: propColor, alpha: 0.75 });
      }
    }

    // --- Rock-face detail (subtle crack lines on steep areas) ---
    for (const pt of grassPoints) {
      if (pt.x < segX0 || pt.x >= segX1) continue;
      if (pt.slope < 0.4) continue; // only steep faces
      if (prand(pt.x, pt.y, 20) > 0.35) continue;

      const crackColor = varyColor(theme.rockAccent, 8, pt.x * 7 + pt.y);
      const len = 3 + prand(pt.x, pt.y, 21) * 5;
      const angle = (prand(pt.x, pt.y, 22) - 0.5) * Math.PI * 0.6;
      const dx = Math.cos(angle) * len;
      const dy = Math.sin(angle) * len;

      g.moveTo(pt.x, pt.y);
      g.lineTo(pt.x + dx, pt.y + dy);
      g.stroke({ color: crackColor, width: 1, alpha: 0.5 });
    }

    container.addChild(g);
  }

  return container;
}
