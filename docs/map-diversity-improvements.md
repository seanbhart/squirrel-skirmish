# Map Diversity Improvements Specification

This document specifies concrete, actionable changes to make each of the 8 map archetypes
feel dramatically different from one another. The terrain developer should implement these
changes directly in `src/game/terrain/TerrainGenerator.ts`.

All values reference the default 2048x1024 canvas.

---

## Table of Contents

1. [Problem Summary](#problem-summary)
2. [New Generator Infrastructure](#new-generator-infrastructure)
3. [Per-Map Improvements](#per-map-improvements)
4. [New SpecialPass Types](#new-specialpass-types)
5. [New Obstacle Types](#new-obstacle-types)
6. [Terrain Fill Ratio Targets](#terrain-fill-ratio-targets)

---

## Problem Summary

Currently all 8 maps produce visually and structurally similar terrain. The problems:

1. **Fill ratios are too similar.** Every map is roughly 40-55% solid. A cavern should be ~60% solid (dense with tunnels), a treetop canopy should be ~15% solid (mostly air and platforms).
2. **Height profiles lack distinct silhouettes.** The noise parameters produce variations of the same "rolling hills" shape. Each map needs a unique recognizable outline.
3. **Openings are limited to caves.** There are no canyon cuts, arches, overhangs, or swiss-cheese patterns. Caves alone cannot create the structural variety needed.
4. **Obstacles are generic.** Every map uses the same boulders and crates. Maps need thematic obstacle types.
5. **Water level differences are not dramatic enough.** Some maps should have water dominating half the screen; others should have almost none.
6. **No map-specific unique features.** No stalactites, ice spikes, lava vents, tree trunks, or other features that make a map instantly recognizable.

---

## New Generator Infrastructure

### A. New SpecialPass Types to Add

Add these to the `SpecialPass` union type:

```typescript
type SpecialPass =
  // ... existing types ...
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
```

### B. New MapArchetype Fields

Add these optional fields to `MapArchetype`:

```typescript
interface MapArchetype {
  // ... existing fields ...

  // Height profile shaping (NEW)
  heightProfileFn?: 'sine' | 'uShape' | 'invertedV' | 'flat' | 'jagged' | 'spikyColumns' | 'none';
  heightProfileStrength?: number;  // 0.0-1.0 blend with noise

  // Terrain carving (NEW)
  erosionEnabled?: boolean;        // post-process to create overhangs
  erosionStrength?: number;        // 0.0-1.0

  // Obstacle theme (NEW)
  obstacleTheme?: 'standard' | 'ice' | 'volcanic' | 'forest' | 'cavern' | 'fortress';
}
```

### C. Height Profile Functions

These deterministic shaping functions are blended with the existing noise heightmap to force each map into a recognizable silhouette. The `heightProfileStrength` controls how much the profile dominates vs. the noise.

Implementation: After computing the noise heightmap for column `x`, blend:
```
finalHeight[x] = lerp(noiseHeight[x], profileHeight[x], heightProfileStrength)
```

Profile functions (all return a y-value in map-height units):

- **sine**: `baseHeight + amplitude * sin(x / width * PI * 2.5)` - smooth rolling arcs
- **uShape**: `baseHeight - amplitude * (1 - 4 * ((x/width) - 0.5)^2)` - high sides, deep center
- **invertedV**: `baseHeight - amplitude * (1 - 2 * |x/width - 0.5|)` - high rim sloping to center bowl
- **flat**: `baseHeight + tiny_noise` - nearly horizontal with micro-texture
- **jagged**: `baseHeight + amplitude * triangle_wave(x, period) * random_amplitude_per_peak` - sharp peaks and valleys
- **spikyColumns**: `for each column segment of random width 30-60px, alternate between baseHeight and baseHeight - random_tall_spike` - extreme vertical pillars with flat valleys between

---

## Per-Map Improvements

---

### 1. Rolling Meadow

**Target silhouette:** Smooth sine-like rolling hills, the most "classic Worms" feel.
**Target fill ratio:** ~45% solid
**Target feel:** Familiar, balanced, the baseline experience.

#### Changed Parameters

| Parameter | Old | New | Why |
|---|---|---|---|
| heightProfileFn | (none) | `'sine'` | Force smooth rolling hill shape |
| heightProfileStrength | (none) | `0.4` | Let noise add detail but sine provides structure |
| heightVariationFraction | 0.22 | 0.18 | Slightly gentler to stay smooth |
| detailAmplitude | 0.05 | 0.03 | Smoother surface |
| caveThreshold | 0.30 | 0.33 | Slightly fewer caves; keep it clean |

#### New Special Passes

None. Rolling Meadow stays simple intentionally.

#### Obstacle Theme

`'standard'` - regular boulders and crates. This is the reference map.

#### Water

No change. `waterLevelFraction: 0.9375` - water barely visible at very bottom. Low pressure.

---

### 2. Cavern Network

**Target silhouette:** Nearly flat top (like a tabletop), massive hollow interior.
**Target fill ratio:** ~55-60% solid (lots of terrain mass but riddled with tunnels)
**Target feel:** Claustrophobic, underground, every explosion echoes through tunnels.

#### Changed Parameters

| Parameter | Old | New | Why |
|---|---|---|---|
| heightProfileFn | (none) | `'flat'` | Flat top, all the interest is underground |
| heightProfileStrength | (none) | `0.7` | Strongly flat surface |
| baseHeightFraction | 0.30 | 0.22 | Push surface even higher so there's more underground volume |
| heightVariationFraction | 0.10 | 0.05 | Nearly flat surface |
| caveThreshold | 0.18 | 0.12 | Much more aggressive carving = bigger caves |
| caveNoiseFrequency | 0.012 | 0.009 | Lower frequency = larger cave chambers |
| caveMinDepth | 6 | 10 | Thick unbreakable ceiling shell |
| caveBedrockMargin | 40 | 30 | Allow caves closer to bottom |
| waterLevelFraction | 0.97 | 0.99 | Water almost invisible; this is a dry cave |

#### New Special Passes

```typescript
specialPasses: [
  { type: 'tunnels', count: 5, width: 35, angleRange: [-20, 20] },      // more tunnels, wider
  { type: 'swissCheese', density: 0.15, holeRadius: [8, 20], minDepth: 15 },  // scattered small holes
  { type: 'stalactites', count: 12, length: [20, 60], baseWidth: [6, 14] },   // hang from cave ceilings
  { type: 'stalagmites', count: 10, length: [15, 45], baseWidth: [8, 16] },   // rise from cave floors
]
```

#### Obstacle Theme

`'cavern'` - Replace standard boulders with:
- **Stalactites** (downward-pointing rock cones hanging from cave ceilings) - drawn with rock palette, tapered triangle shape. These are destructible obstacles; an explosion near one breaks it off.
- **Stalagmites** (upward-pointing rock cones on cave floors) - similar but growing up from flat surfaces found inside caves.
- **Glowing mushroom clusters** (small 6-10px circles on cave floors, colored [40, 80, 60] with a [60, 120, 80] highlight) - purely visual flavor, act like small boulders for collision.

#### Unique Feature: Internal Chamber Guarantee

After cave carving, run a post-process that scans for the 3 largest contiguous cave spaces. If any are smaller than 80x50 pixels, expand them by clearing additional pixels. This ensures there are always playable underground chambers, not just tight crevices.

---

### 3. Island Chain

**Target silhouette:** Jagged peaks and deep valleys that dip far below water, creating 4-6 distinct islands.
**Target fill ratio:** ~25-30% solid (lots of water and air)
**Target feel:** Archipelago, each island is a fortress, water is everywhere.

#### Changed Parameters

| Parameter | Old | New | Why |
|---|---|---|---|
| heightProfileFn | (none) | `'jagged'` | Sharp peaks with deep gaps for island separation |
| heightProfileStrength | (none) | `0.6` | Strong profile to guarantee island formation |
| baseHeightFraction | 0.55 | 0.60 | Push base lower so more terrain submerges |
| heightVariationFraction | 0.30 | 0.40 | Extreme variation: tall peaks, deep troughs |
| noiseScaleX | 0.006 | 0.008 | Higher frequency = more island peaks |
| waterLevelFraction | 0.78 | 0.72 | Even higher water level = more separation |
| cliffPower | 0.5 | 0.35 | Steeper island walls, less gradual slopes |
| platformCount | [3, 5] | [4, 7] | More stepping-stone platforms between islands |
| platformGapAboveSurface | [50, 120] | [40, 90] | Platforms closer to island peaks for hopping |
| edgeFadeWidth | 80 | 50 | Sharper edges so end islands aren't mushy |

#### New Special Passes

```typescript
specialPasses: [
  { type: 'bridges', count: 2, thickness: 10, maxSpan: 250 },  // two bridges, allow wider spans
  { type: 'arches', count: 1, archWidth: [60, 120], archHeight: [40, 70], thickness: 14 },
]
```

**Arch pass algorithm:** Find a water gap between two islands. At one gap, build a terrain arch: two vertical supports (one on each island edge) connected by a curved beam overhead. The arch provides cover from above but allows passage underneath by boat (or swimming). Draw using the map's rock palette. The arch top is walkable.

#### Obstacle Theme

`'standard'` but with reduced counts:
```typescript
boulderCount: [1, 3],   // islands are small, don't clutter
crateCount: [1, 3],
```

#### Water

`waterLevelFraction: 0.72` - Water covers the upper 72% of the map height. This means terrain valleys dip well below water. Only the peaks of 4-6 island formations protrude. This is the map with the most water pressure -- falling off any edge is near-certain death.

#### Unique Feature: Island Count Guarantee

After terrain generation, count distinct above-water landmasses (contiguous columns where surface is above water). If fewer than 4 islands exist, iteratively lower water level by 1% until at least 4 islands form (max 5 iterations). If more than 7, raise water by 1%. This guarantees the archipelago feel.

---

### 4. Fortress

**Target silhouette:** Clear U-shape -- two high fortress walls on left and right, deep valley in center.
**Target fill ratio:** ~50% solid (thick fortress walls)
**Target feel:** Two castles facing off across a kill zone.

#### Changed Parameters

| Parameter | Old | New | Why |
|---|---|---|---|
| heightProfileFn | (none) | `'uShape'` | Force the U-shape fortress silhouette |
| heightProfileStrength | (none) | `0.65` | Strong profile so fortress shape is unmistakable |
| centerDipFraction | 0.18 | 0.25 | Deeper valley between fortresses |
| baseHeightFraction | 0.50 | 0.38 | Higher fortress walls |
| mesaThreshold | 0.08 | 0.04 | More aggressive flattening for usable fortress tops |
| cliffPower | 0.45 | 0.30 | Extremely steep fortress walls |
| edgeFadeWidth | 60 | 30 | Keep fortress walls tall at the very edges |
| waterLevelFraction | 0.90 | 0.87 | Water clearly fills the valley |
| caveThreshold | 0.28 | 0.32 | Fewer caves; fortresses should feel solid |
| caveMinDepth | 8 | 12 | Very thick fortress walls |

#### New Special Passes

```typescript
specialPasses: [
  { type: 'fortressWalls', count: 2, thickness: 25, height: [0.35, 0.50], battlements: true },
]
```

**FortressWalls pass algorithm:** On each fortress side (x < 35% and x > 65%), find the terrain surface at the inner edge (where it starts sloping into the valley). Build a vertical wall of `thickness` pixels that extends from the surface down to near water level. Add battlement notches along the top (alternating 12px solid / 8px gap pattern). This creates a castle-wall effect on the inner faces of each fortress.

#### Obstacle Theme

`'fortress'` - Replace some boulders with:
- **Rampart blocks** (rectangular 20x15 stones, using rock palette) placed on fortress plateaus
- **Crenellation debris** (small irregular rock shapes on valley floor)
- Keep standard crates

#### Water

`waterLevelFraction: 0.87` - Valley floor is flooded. Falling into the center valley = splashing into water. Forces teams to engage at range or use movement tools.

#### Unique Feature: Valley Floor Flooding

Existing `applyFortressValleyFlood` pass should be strengthened:
- Expand flood zone to center 50% (was 40%)
- Carve terrain to 30px below water level (was 10px above to 20px below)
- This guarantees a visible water moat, not just low ground

---

### 5. Pillar Forest

**Target silhouette:** Extreme spiky vertical columns rising from a very low base. Like a bar graph.
**Target fill ratio:** ~30-35% solid (tall but narrow pillars with lots of air between)
**Target feel:** Vertigo-inducing, perching on narrow peaks, long dangerous falls.

#### Changed Parameters

| Parameter | Old | New | Why |
|---|---|---|---|
| heightProfileFn | (none) | `'spikyColumns'` | Force column-shaped terrain |
| heightProfileStrength | (none) | `0.7` | Strong column shaping |
| baseHeightFraction | 0.60 | 0.75 | Very low base between pillars |
| heightVariationFraction | 0.35 | 0.50 | Extreme height differences |
| noiseScaleX | 0.008 | 0.012 | Very high frequency for narrow features |
| cliffPower | 0.35 | 0.25 | Near-vertical pillar walls |
| mesaThreshold | 0.10 | 0.03 | Aggressively flatten all pillar tops for standing |
| waterLevelFraction | 0.92 | 0.88 | Visible water at base adds danger |
| caveThreshold | 0.40 | 0.50 | Almost no caves (pillars are too narrow) |
| platformCount | [3, 6] | [5, 9] | Many platforms bridging pillars |
| platformWidth | [40, 80] | [30, 60] | Narrow bridges |

#### New Special Passes

```typescript
specialPasses: [
  { type: 'spires', count: 6, baseWidth: [25, 50], heightFraction: [0.20, 0.40] },  // more, taller spires
  { type: 'canyons', count: 3, widthRange: [20, 40], depthFraction: 0.8 },  // vertical cuts between pillars
]
```

**Canyon pass algorithm:** Pick a random x position. Carve a vertical rectangular gap from 20% below the surface height at that column down to `depthFraction * (height - surfaceY)` pixels deep. The canyon width varies randomly within `widthRange`. Only carve where terrain is solid. This creates clean vertical separations between pillar groups.

#### Obstacle Theme

`'standard'` but minimal:
```typescript
boulderCount: [0, 2],   // almost none
crateCount: [1, 3],
```

#### Water

`waterLevelFraction: 0.88` - Water visible at the base between pillars. Falling off a pillar into the base is dangerous, and near-base areas have water risk.

#### Unique Feature: Pillar Top Flattening Guarantee

After terrain generation, scan for terrain peaks (local maxima). For each peak, flatten the top 12px to create a minimum 20px-wide standing platform. If a peak is too narrow (less than 20px wide at any point in the top 12px), widen it. This ensures squirrels can actually stand on pillar tops.

---

### 6. Frozen Tundra

**Target silhouette:** Nearly flat with very slight undulations, like a frozen lake surface.
**Target fill ratio:** ~50% solid (thick flat slab of ice)
**Target feel:** Wide open, exposed, nowhere to hide, wind-swept.

#### Changed Parameters

| Parameter | Old | New | Why |
|---|---|---|---|
| heightProfileFn | (none) | `'flat'` | Force flatness |
| heightProfileStrength | (none) | `0.75` | Very strongly flat |
| heightVariationFraction | 0.12 | 0.06 | Even flatter |
| baseHeightFraction | 0.55 | 0.50 | Surface at midpoint |
| noiseScaleX | 0.002 | 0.001 | Extremely broad, gentle features |
| primaryPersistence | 0.4 | 0.3 | Even smoother |
| caveThreshold | 0.42 | 0.48 | Almost no caves at all |
| caveMinDepth | 10 | 15 | Very thick ice shell |
| waterLevelFraction | 0.88 | 0.82 | Higher water = thin ice in places |
| boulderCount | [3, 6] | [5, 8] | More cover objects since terrain provides none |
| boulderRadius | [15, 30] | [18, 35] | Bigger boulders for better cover |

#### New Special Passes

```typescript
specialPasses: [
  { type: 'craters', count: 6, radiusRange: [30, 60] },        // bigger foxholes
  { type: 'iceSpikes', count: 8, height: [25, 55], baseWidth: [8, 16] },
  { type: 'snowDrifts', count: 5, width: [40, 80], height: [15, 30] },
]
```

**IceSpike pass algorithm:** At random surface positions, build a narrow upward-pointing triangle of solid terrain. Use the ice palette (`grassTop` / `grassBody` colors, which are icy blues for this map). Ice spikes are destructible obstacles that provide partial vertical cover on the flat landscape.

**SnowDrift pass algorithm:** At random surface positions, add a smooth mound (half-ellipse) of terrain on top of the existing surface. Use `grassBody` color. Snow drifts provide slight elevation changes and minor cover. They are soft-looking bumps on the flat tundra.

#### Obstacle Theme

`'ice'` - Replace standard obstacles:
- **Ice boulders** (same shape as boulders but colored with the icy palette: body [100, 120, 140], highlight [140, 160, 180]). Slightly transparent look.
- **Ice spikes** (narrow upward triangles, 25-55px tall, icy blue). Provide vertical cover.
- **Snow drifts** (wide low mounds) as terrain additions, not separate objects.
- Keep standard crates but with a frosted color tint: body [80, 90, 100], edge [50, 55, 65].

#### Water

`waterLevelFraction: 0.82` - Water is high. This means thin sections of ice over water are common. Explosions can break through the ice into water below, creating new drowning hazards during gameplay. This is the signature mechanic of Frozen Tundra.

#### Unique Feature: Thin Ice Zones

After terrain generation, identify columns where the terrain thickness above water level is less than 25px. Mark these visually with a slightly different shade (5-10 units brighter on all RGB channels). These "thin ice" zones telegraph to players that explosions here will break through to water. Scan for 3-5 such zones and ensure at least 2 exist by thinning terrain if needed.

---

### 7. Volcanic Caldera

**Target silhouette:** Bowl shape / inverted V -- high rim walls sloping into a central lava pit.
**Target fill ratio:** ~45% solid (thick rim walls, mostly empty center)
**Target feel:** Inward-funneling, oppressive heat, lava dominates the center.

#### Changed Parameters

| Parameter | Old | New | Why |
|---|---|---|---|
| heightProfileFn | (none) | `'invertedV'` | Bowl shape with high rim |
| heightProfileStrength | (none) | `0.6` | Strong bowl shape |
| centerDipFraction | 0.22 | 0.30 | Deeper caldera bowl |
| baseHeightFraction | 0.35 | 0.28 | Higher rim walls |
| edgeFadeWidth | 50 | 20 | Minimal edge fade keeps rim walls steep at edges |
| cliffPower | 0.5 | 0.35 | Steeper inner caldera walls |
| waterLevelFraction | 0.88 | 0.82 | Higher lava level fills more of the bowl |
| caveThreshold | 0.24 | 0.20 | More caves in the thick rim walls |

#### New Special Passes

```typescript
specialPasses: [
  { type: 'spires', count: 4, baseWidth: [18, 35], heightFraction: [0.12, 0.25] },
  { type: 'lavaVents', count: 3, width: [15, 25], particleHint: true },
  { type: 'overhangs', count: 4, width: [30, 60], depth: [15, 30] },
]
```

**LavaVent pass algorithm:** On the caldera floor near water/lava level, carve a narrow vertical chimney through the terrain. The vent is `width` pixels wide and extends from the surface down to water level. At the top, add a small mound (10px tall semicircle) of dark volcanic rock around the vent opening. The `particleHint: true` flag tells the renderer to emit occasional orange particle effects from these positions (stored as metadata, rendered by the particle system).

**Overhang pass algorithm:** On the inner caldera walls (center 60% of map), find surface positions where the terrain slopes downward. Extend the terrain horizontally outward by `depth` pixels without extending it downward, creating a shelf/overhang. The overhang provides cover from above. Width is how long (horizontally) the overhang extends. Draw with `rockDark` color.

#### Obstacle Theme

`'volcanic'` - Replace standard obstacles:
- **Obsidian shards** (tall narrow triangles, 15-30px, colored [20, 20, 25] with [35, 35, 45] highlight). Glossy-dark look. Destructible vertical cover.
- **Lava rocks** (irregular boulders colored [60, 30, 15] with [90, 40, 15] highlights). Warm-toned.
- Crates have a charred look: body [50, 35, 20], edge [30, 20, 12].

#### Water (Lava)

`waterLevelFraction: 0.82` - Lava fills the caldera bowl prominently. The center 50% of the map at ground level is lava. This is the second-highest water pressure map after Island Chain, but the threat comes from the center rather than the edges.

#### Unique Feature: Caldera Rim Integrity

After generation, verify that the left 25% and right 25% of the map have terrain surface above y = 35% of height. If either rim has eroded too much from cave carving, fill in terrain to restore the rim to minimum height. The caldera MUST have visible high walls on both sides.

---

### 8. Treetop Canopy

**Target silhouette:** Almost no ground terrain visible. A thin strip of land at the very bottom, mostly submerged. Gameplay is on the platforms above.
**Target fill ratio:** ~12-15% solid (platforms + tiny ground strip)
**Target feel:** Aerial, precarious, vertigo, ninja-rope paradise.

#### Changed Parameters

| Parameter | Old | New | Why |
|---|---|---|---|
| baseHeightFraction | 0.72 | 0.82 | Ground even lower, almost all submerged |
| heightVariationFraction | 0.08 | 0.04 | Nearly flat ground (it's all underwater anyway) |
| waterLevelFraction | 0.82 | 0.78 | Higher water, more ground submerged |
| platformCount | [8, 14] | [12, 20] | Many more platforms -- they ARE the map |
| platformWidth | [50, 130] | [35, 140] | Wider variety from tiny branches to big platforms |
| caveThreshold | 0.45 | 0.50 | No caves in the tiny ground strip |
| boulderCount | [0, 2] | [0, 0] | No ground boulders |
| crateCount | [1, 3] | [2, 5] | More crates on platforms |

#### New Special Passes

```typescript
specialPasses: [
  { type: 'treeTrunks', count: 4, width: [20, 35], canopyRadius: [40, 70] },
]
```

**TreeTrunk pass algorithm:** At 4 random x-positions (spaced at least 200px apart), draw a vertical rectangle of solid terrain from the water level upward to 40-60% of map height. Width is 20-35px. Color with the tree bark palette (`dirt` / `dirtDark`). At the top of each trunk, place a large circular platform (canopy) of radius 40-70px using platform colors. This creates the "tree" visual -- a trunk rising from the swamp with a canopy platform at the top.

The canopy should be drawn as a filled circle of solid terrain at the trunk top, colored with `grassTop` / `grassBody` for the outer ring and platform colors for the inner solid area. The top surface is flat (usable for standing).

#### Revised Platform Placement (Treetop Canopy v2)

Replace the existing `placeTreetopPlatforms` function with an improved version:

**Four canopy layers** (was three):
- **Root level:** waterLevel - 120px to waterLevel - 40px. 2-3 platforms, 90-140px wide. These are low, wide, safe-ish.
- **Low canopy:** waterLevel - 250px to waterLevel - 100px. 3-5 platforms, 70-110px wide.
- **Mid canopy:** waterLevel - 400px to waterLevel - 220px. 3-5 platforms, 50-90px wide.
- **High canopy:** waterLevel - 580px to waterLevel - 380px. 2-4 platforms, 30-65px wide. Narrowest, most dangerous.

Ensure vertical connectivity: for each platform in layers 2-4, at least one platform in the layer below must be within horizontal jumping range (within 80px horizontally and 40-100px below).

#### Obstacle Theme

`'forest'` - No boulders. Instead:
- **Leaf clusters** (small circular groups of 3-5 green pixels on platform surfaces, colored [50, 85, 25] with [65, 100, 30] highlight). Purely decorative, no collision.
- **Bird nests** (small 12x8 oval objects on some platforms, colored [70, 55, 30]). Act like small crates for collision.
- Standard crates with wood tint: body [65, 45, 25], edge [40, 28, 15].

#### Water

`waterLevelFraction: 0.78` - Water is very high. Only the very tips of the ground terrain poke above water at 2-4 points. The ground is almost entirely submerged. Gameplay happens 200-600px above water on platforms.

#### Unique Feature: Vine Connections

After placing all platforms and tree trunks, for each pair of platforms that are within 150px of each other (measured center-to-center), there is a 30% chance of drawing a thin (2-3px) line of solid terrain between them, representing a vine. Vines are walkable but extremely narrow. Color them [45, 60, 20]. This creates organic connections between platforms and gives the canopy a more natural look.

---

## New SpecialPass Type Implementations

### Canyon Pass (`canyons`)

```
Input: count, widthRange: [min, max], depthFraction: 0-1
```

1. Pick `count` random x positions, each at least 100px from others and from map edges.
2. At each position, determine the surface height.
3. Carve a rectangular vertical gap from 20% below surface down to `depthFraction * remainingDepth`.
4. Width is random within `widthRange`.
5. Smooth the canyon edges by feathering 2-3px on each side (partially clear with 50% chance).
6. Preserve bedrock margin.

### Arch Pass (`arches`)

```
Input: count, archWidth: [min, max], archHeight: [min, max], thickness
```

1. Find water gaps between terrain masses (same logic as bridge pass).
2. For each gap up to `count`, build an arch:
   - Two vertical pillars at the gap edges, `thickness` pixels wide, extending from terrain surface up `archHeight` pixels.
   - A curved beam (semicircular arc) connecting the pillar tops, `thickness` pixels thick.
   - The arch top is walkable solid terrain.
3. Draw with the map's rock palette.

### Swiss Cheese Pass (`swissCheese`)

```
Input: density: 0-1, holeRadius: [min, max], minDepth
```

1. Scan all solid terrain pixels that are at least `minDepth` below surface and above bedrock margin.
2. Using a secondary noise function (different seed offset), evaluate at each pixel.
3. If `noise > (1 - density)`, carve a circular hole of random radius within `holeRadius` centered at that pixel.
4. Limit: don't carve more than 25% of total terrain to prevent structural collapse.
5. This creates a moth-eaten look with many small scattered holes, distinct from the organic blob-shapes of cave noise.

### Overhang Pass (`overhangs`)

```
Input: count, width: [min, max], depth: [min, max]
```

1. Find `count` positions on terrain surface where the surface slopes downward (heightMap[x+1] > heightMap[x] by at least 3px over 10 columns).
2. At each position, extend terrain outward:
   - Starting from the surface, project horizontal shelf `depth` pixels outward.
   - The shelf is `width` pixels long (horizontal span) and 6-10px thick.
   - Below the shelf is air (clear these pixels if they were solid).
3. Draw with `rockDark` color.

### Stalactite Pass (`stalactites`)

```
Input: count, length: [min, max], baseWidth: [min, max]
```

1. Find cave ceilings: scan downward from surface looking for transitions from solid to air.
2. At `count` random ceiling positions, draw a downward-pointing triangle:
   - Base width at ceiling: random within `baseWidth`.
   - Tapers to 1-2px at the bottom.
   - Length: random within `length` range.
3. Color: `rock` palette with `rockDark` edges.
4. These are solid terrain that can be destroyed by explosions.

### Stalagmite Pass (`stalagmites`)

```
Input: count, length: [min, max], baseWidth: [min, max]
```

1. Find cave floors: scan upward from bedrock looking for transitions from solid to air.
2. At `count` random floor positions, draw an upward-pointing triangle:
   - Base width at floor: random within `baseWidth`.
   - Tapers to 1-2px at top.
   - Length: random within `length` range.
3. Color: `rock` palette with `rockDark` edges.
4. These are solid terrain obstacles inside caves.

### Ice Spike Pass (`iceSpikes`)

```
Input: count, height: [min, max], baseWidth: [min, max]
```

1. Find surface positions on flat-ish terrain (where slope < 5px over 20 columns).
2. At `count` random positions, draw an upward-pointing narrow triangle.
3. Color: `grassTop` and `grassBody` from the ice palette (icy blue-white).
4. Base sits on terrain surface; spike extends upward.

### Snow Drift Pass (`snowDrifts`)

```
Input: count, width: [min, max], height: [min, max]
```

1. At `count` random surface positions, add a half-ellipse mound.
2. For each pixel in the ellipse that is above the current surface, set it solid.
3. Color: `grassBody` from ice palette (compacted snow).

### Tree Trunk Pass (`treeTrunks`)

```
Input: count, width: [min, max], canopyRadius: [min, max]
```

1. Place `count` trunks at random x-positions, spaced at least 200px apart.
2. Each trunk: vertical rectangle from water level up to 40-60% of map height.
3. Width: random within range. Color: `dirt` / `dirtDark`.
4. At top of each trunk, place a solid circular canopy of `canopyRadius`.
5. Canopy color: outer ring uses `grassTop`/`grassBody`, inner solid uses platform colors.
6. Top 4px of canopy are flattened for standing.

### Lava Vent Pass (`lavaVents`)

```
Input: count, width: [min, max], particleHint: boolean
```

1. On the caldera floor (center 60% of map), find terrain surface positions near water level.
2. At `count` positions, carve a vertical chimney of `width` pixels from surface down to water level.
3. Add a small rock mound (10px semicircle) around the vent opening.
4. Store vent positions in metadata for particle effects.

### Fortress Wall Pass (`fortressWalls`)

```
Input: count, thickness, height: [min, max], battlements: boolean
```

1. For each fortress side (left and right), find the inner edge where terrain starts sloping into the valley.
2. Build a vertical wall: `thickness` pixels wide, extending from terrain surface downward by `height` fraction of map height.
3. If `battlements: true`, along the wall top edge, alternate 12px solid / 8px gap to create crenellation pattern.
4. Color: `rockDark` for the wall body, `rock` for battlement edges.

---

## New Obstacle Types

### Themed Obstacle Rendering

Add an `obstacleTheme` field to `MapArchetype`. The boulder and crate drawing functions should dispatch to themed variants:

```typescript
function drawThemedBoulder(theme: string, ...args): void {
  switch (theme) {
    case 'ice': drawIceBoulder(...args); break;
    case 'volcanic': drawLavaRock(...args); break;
    case 'cavern': drawCaveRock(...args); break;
    case 'forest': /* skip - no boulders */ break;
    case 'fortress': drawRampartBlock(...args); break;
    default: drawBoulder(...args); break;
  }
}
```

### Color Definitions

| Obstacle | Body Color | Highlight Color |
|---|---|---|
| Ice Boulder | [100, 120, 140] | [140, 160, 180] |
| Lava Rock | [60, 30, 15] | [90, 40, 15] |
| Obsidian Shard | [20, 20, 25] | [35, 35, 45] |
| Cave Rock | [45, 40, 38] | [60, 55, 50] |
| Rampart Block | [50, 48, 44] | [65, 62, 58] |
| Glowing Mushroom | [40, 80, 60] | [60, 120, 80] |
| Bird Nest | [70, 55, 30] | [85, 70, 40] |

### Themed Crate Colors

| Theme | Body Color | Edge Color |
|---|---|---|
| standard | [100, 65, 30] | [55, 35, 18] |
| ice | [80, 90, 100] | [50, 55, 65] |
| volcanic | [50, 35, 20] | [30, 20, 12] |
| forest | [65, 45, 25] | [40, 28, 15] |
| cavern | [60, 50, 35] | [38, 30, 20] |
| fortress | [85, 55, 28] | [50, 32, 16] |

---

## Terrain Fill Ratio Targets

Summary of target terrain fill ratios (% of total map pixels that are solid):

| Map | Target Fill | Rationale |
|---|---|---|
| Rolling Meadow | ~45% | Classic balanced terrain |
| Cavern Network | ~55-60% | Dense with tunnels carved through |
| Island Chain | ~25-30% | Most terrain submerged; islands are small |
| Fortress | ~48-52% | Thick fortress walls, open valley |
| Pillar Forest | ~30-35% | Tall but narrow pillars, lots of air |
| Frozen Tundra | ~48-52% | Thick flat ice slab |
| Volcanic Caldera | ~42-48% | Thick rim, empty bowl center |
| Treetop Canopy | ~12-15% | Mostly platforms and air |

### Fill Ratio Validation

After terrain generation, calculate actual fill ratio:
```typescript
let solidCount = 0;
for (let i = 3; i < collisionData.length; i += 4) {
  if (collisionData[i] > 0) solidCount++;
}
const fillRatio = solidCount / (width * height);
```

Log this value for debugging. In development builds, warn if fill ratio deviates more than 15% from target. Do not auto-correct (that could break terrain structure), but the warning helps validate that parameters are producing the intended results.

---

## Implementation Priority

1. **Height profile functions** - Implement the 6 profile functions and blending logic. This is the single highest-impact change since it gives each map a unique silhouette.
2. **Fill ratio parameter adjustments** - Apply the parameter changes from each map section above.
3. **Canyon and Swiss Cheese passes** - These create the most visual diversity beyond caves.
4. **Themed obstacles** - Ice boulders, obsidian shards, stalactites, etc.
5. **Tree trunk pass** - Critical for Treetop Canopy identity.
6. **Remaining special passes** - Arches, overhangs, lava vents, snow drifts, ice spikes, fortress walls.
7. **Unique features** - Island count guarantee, thin ice zones, vine connections, etc.
8. **Fill ratio validation** - Add logging for development builds.
