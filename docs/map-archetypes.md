# Map Archetypes Specification

Terrain randomization guidelines and archetype definitions for Squirrel Skirmish.

## Reference Dimensions

All parameters are specified relative to the default map size (2048x1024).
When the map scales to fill larger viewports, multiply spatial values proportionally.

- **Default width:** 2048px
- **Default height:** 1024px
- **Default water level:** 960 (y-coordinate, 93.75% of height)
- **Bedrock floor:** bottom 50px (never carved)
- **Solid edge margins:** 40px left/right (never carved)
- **Spawn guard zone:** 15%-85% of width (no obstacles placed outside)

---

## Architecture: How Archetypes Integrate

The existing `generateTerrain(width, height, seed)` function should be extended to accept
an archetype identifier. Each archetype is a named configuration object that overrides
the default generation parameters. The generator selects an archetype either explicitly
(from a menu) or randomly (weighted by variety).

### Archetype Config Interface

```typescript
interface MapArchetype {
  id: string;
  name: string;
  description: string;

  // Heightmap
  baseHeightFraction: number;       // fraction of map height for base terrain surface
  heightVariationFraction: number;  // fraction of map height for noise amplitude
  noiseScaleX: number;              // primary noise frequency (lower = broader hills)
  primaryOctaves: number;
  primaryLacunarity: number;
  primaryPersistence: number;
  medNoiseScale: number;            // medium detail frequency multiplier on noiseScaleX
  medOctaves: number;
  medAmplitude: number;             // fraction of heightVariation
  detailNoiseScale: number;         // high-freq detail multiplier on noiseScaleX
  detailOctaves: number;
  detailAmplitude: number;          // fraction of heightVariation

  // Terrain shaping
  mesaEnabled: boolean;             // flatten peaks into plateaus
  mesaThreshold: number;            // noise threshold to trigger mesa (0.0-0.5)
  mesaFlattenTarget: number;        // target height to flatten to (-1.0 to 1.0)
  cliffEnabled: boolean;            // steepen terrain via power curve
  cliffThreshold: number;           // noise threshold to trigger cliff (0.0-0.5)
  cliffPower: number;               // exponent for cliff steepening (0.3-1.0, lower=steeper)
  centerDipFraction: number;        // valley depth as fraction of height (0 to disable)
  edgeFadeWidth: number;            // px to fade terrain at edges

  // Cave system
  caveNoiseFrequency: number;       // noise sample frequency for cave carving
  caveThreshold: number;            // noise > this = carved (higher = fewer caves)
  caveMinDepth: number;             // px below surface before carving begins
  caveBedrockMargin: number;        // px from bottom that are never carved

  // Water
  waterLevelFraction: number;       // fraction of map height (0.9375 = default 960/1024)

  // Obstacles
  boulderCount: [number, number];   // [min, max] inclusive
  boulderRadius: [number, number];  // [min, max] px
  crateCount: [number, number];
  crateSize: [number, number];

  // Platforms
  platformCount: [number, number];
  platformWidth: [number, number];  // px
  platformHeight: [number, number]; // px
  platformZoneX: [number, number];  // fraction of width [left, right]
  platformGapAboveSurface: [number, number]; // px above terrain surface

  // Color palette override (null = use default)
  palette: TerrainColors | null;

  // Special generation passes (executed after standard generation)
  specialPasses: SpecialPass[];
}

type SpecialPass =
  | { type: 'tunnels'; count: number; width: number; angleRange: [number, number] }
  | { type: 'pillars'; count: number; widthRange: [number, number]; heightFraction: [number, number] }
  | { type: 'bridges'; count: number; thickness: number; maxSpan: number }
  | { type: 'islands'; count: number; radiusRange: [number, number]; elevationRange: [number, number] }
  | { type: 'craters'; count: number; radiusRange: [number, number] }
  | { type: 'spires'; count: number; baseWidth: [number, number]; heightFraction: [number, number] };
```

---

## Archetype 1: Rolling Meadow

**Theme:** Classic Worms terrain. Gentle rolling hills with moderate caves, a few boulders, some floating platforms. The "default" experience that teaches new players the basics.

**Strategic character:** Balanced sightlines, moderate cover, some cave shelter, standard water risk at the bottom. Good for all weapon types. Medium engagement distances.

### Parameters

| Parameter | Value | Notes |
|---|---|---|
| baseHeightFraction | 0.45 | Surface at ~45% from top |
| heightVariationFraction | 0.22 | Gentle undulation |
| noiseScaleX | 0.003 | Broad hills |
| primaryOctaves | 5 | Smooth but detailed |
| primaryLacunarity | 2.0 | Standard |
| primaryPersistence | 0.5 | Standard |
| medNoiseScale | 2.5 | |
| medOctaves | 3 | |
| medAmplitude | 0.15 | Subtle ledges |
| detailNoiseScale | 8.0 | |
| detailOctaves | 2 | |
| detailAmplitude | 0.05 | Light surface texture |
| mesaEnabled | true | |
| mesaThreshold | 0.15 | Occasional flat hilltops |
| mesaFlattenTarget | 0.2 | |
| cliffEnabled | false | No dramatic cliffs |
| centerDipFraction | 0.03 | Subtle center valley |
| edgeFadeWidth | 120 | |
| caveNoiseFrequency | 0.015 | |
| caveThreshold | 0.30 | Moderate caves |
| caveMinDepth | 3 | Standard grass protection |
| caveBedrockMargin | 50 | |
| waterLevelFraction | 0.9375 | Default water level |
| boulderCount | [4, 7] | |
| boulderRadius | [12, 25] | |
| crateCount | [3, 5] | |
| crateSize | [15, 20] | |
| platformCount | [2, 4] | |
| platformWidth | [60, 100] | |
| platformHeight | [8, 12] | |
| platformZoneX | [0.25, 0.75] | Central area |
| platformGapAboveSurface | [60, 140] | |
| specialPasses | [] | No special passes |

### Palette

Use the default dark 90s palette (no override).

---

## Archetype 2: Cavern Network

**Theme:** Heavy underground terrain. The surface is relatively high and flat, but the interior is riddled with interconnecting cave systems and tunnels. Most combat happens underground.

**Strategic character:** Close-quarters combat. Grenades and lobbed weapons bounce through tunnels. Airstrikes are mostly useless. Blowtorch and drill become essential. Explosions trapped in caves deal devastating damage. Getting knocked into a tunnel system can strand a squirrel far from the action.

### Parameters

| Parameter | Value | Notes |
|---|---|---|
| baseHeightFraction | 0.30 | High terrain surface (more underground space) |
| heightVariationFraction | 0.10 | Relatively flat surface |
| noiseScaleX | 0.004 | Very broad, gentle surface |
| primaryOctaves | 3 | Smooth topside |
| primaryLacunarity | 2.0 | |
| primaryPersistence | 0.45 | |
| medNoiseScale | 2.0 | |
| medOctaves | 2 | |
| medAmplitude | 0.08 | Minimal surface detail |
| detailNoiseScale | 6.0 | |
| detailOctaves | 2 | |
| detailAmplitude | 0.03 | |
| mesaEnabled | true | Flat surface for spawning |
| mesaThreshold | 0.05 | Aggressive flattening |
| mesaFlattenTarget | 0.1 | |
| cliffEnabled | false | |
| centerDipFraction | 0.01 | Very slight |
| edgeFadeWidth | 100 | |
| caveNoiseFrequency | 0.012 | Lower frequency = larger caves |
| caveThreshold | 0.18 | Very aggressive carving |
| caveMinDepth | 6 | Thicker surface shell |
| caveBedrockMargin | 40 | Allow caves closer to bottom |
| waterLevelFraction | 0.97 | Water mostly below terrain |
| boulderCount | [2, 4] | Few surface obstacles |
| boulderRadius | [10, 18] | Smaller |
| crateCount | [2, 3] | |
| crateSize | [14, 18] | |
| platformCount | [0, 1] | Mostly underground play |
| platformWidth | [50, 80] | |
| platformHeight | [8, 10] | |
| platformZoneX | [0.3, 0.7] | |
| platformGapAboveSurface | [40, 80] | Close to surface |

### Special Passes

```
tunnels: { count: 3, width: 28, angleRange: [-15, 15] }
```

**Tunnel pass algorithm:** Pick two random x-positions on opposite sides of the map (one in left third, one in right third). Pick a y-position below the surface (between 50% and 80% of height). Carve a horizontal corridor of the specified width between the two points, with the angle varying within the range. This creates guaranteed traversable paths through the cave network.

### Palette

| Key | RGB | Description |
|---|---|---|
| grassTop | [25, 50, 20] | Darker, mossy green |
| grassBody | [20, 42, 18] | |
| dirt | [70, 45, 30] | Darker earth tones |
| dirtDark | [50, 32, 22] | |
| rock | [45, 42, 40] | Dark stone |
| rockDark | [32, 30, 28] | Very dark cavern walls |
| redBrown | [60, 35, 25] | Muted clay patches |

---

## Archetype 3: Island Chain

**Theme:** Multiple isolated terrain islands separated by water gaps. High water level creates an archipelago of small landmasses. Falling off an island is extremely dangerous.

**Strategic character:** Each island is a "base." Teams start on different islands. Long-range weapons (bazooka, sniper) dominate for cross-island shots. Ninja rope and jetpack are essential for island-hopping. Knockback near edges is extremely lethal. Grenades are risky because they can bounce into water. Very high strategic value of positioning.

### Parameters

| Parameter | Value | Notes |
|---|---|---|
| baseHeightFraction | 0.55 | Lower terrain (more water visible) |
| heightVariationFraction | 0.30 | High variation to create peaks and valleys |
| noiseScaleX | 0.006 | Higher frequency = more islands |
| primaryOctaves | 4 | |
| primaryLacunarity | 2.2 | Slightly sharper features |
| primaryPersistence | 0.55 | |
| medNoiseScale | 3.0 | |
| medOctaves | 3 | |
| medAmplitude | 0.20 | Contributes to island separation |
| detailNoiseScale | 7.0 | |
| detailOctaves | 2 | |
| detailAmplitude | 0.04 | |
| mesaEnabled | false | No flattening; let islands be craggy |
| cliffEnabled | true | Sharp island edges |
| cliffThreshold | 0.15 | |
| cliffPower | 0.5 | Dramatic cliffs |
| centerDipFraction | 0.0 | No center valley |
| edgeFadeWidth | 80 | Narrower edge fade |
| caveNoiseFrequency | 0.018 | |
| caveThreshold | 0.35 | Light caves (islands are small) |
| caveMinDepth | 4 | |
| caveBedrockMargin | 50 | |
| waterLevelFraction | 0.78 | HIGH water level -- key feature |
| boulderCount | [2, 4] | Few, islands are small |
| boulderRadius | [10, 20] | |
| crateCount | [2, 4] | |
| crateSize | [14, 18] | |
| platformCount | [3, 5] | More platforms as stepping stones |
| platformWidth | [50, 90] | |
| platformHeight | [8, 12] | |
| platformZoneX | [0.15, 0.85] | Spread across full width |
| platformGapAboveSurface | [50, 120] | |

### Special Passes

```
bridges: { count: 1, thickness: 12, maxSpan: 200 }
```

**Bridge pass algorithm:** Find two adjacent "islands" (terrain columns where the surface is above water). The bridge spans between them at a height slightly above the higher island's peak. Only placed if the gap between islands is between 80px and maxSpan. Bridge is a flat rectangular solid of the given thickness. Provides a single dangerous crossing point.

### Palette

| Key | RGB | Description |
|---|---|---|
| grassTop | [30, 65, 35] | Slightly blue-green (coastal) |
| grassBody | [25, 55, 30] | |
| dirt | [85, 60, 35] | Sandy tones |
| dirtDark | [60, 45, 28] | |
| rock | [60, 55, 50] | Lighter, beachy rock |
| rockDark | [45, 42, 38] | |
| redBrown | [90, 55, 30] | Warm sandstone |

---

## Archetype 4: Fortress

**Theme:** Two fortified elevated positions on the left and right sides of the map, with a dangerous low valley between them. Each "fortress" has thick terrain, some internal caves, and a flat top for positioning. The valley floor sits near water level.

**Strategic character:** Teams start on opposite fortresses. The valley is a kill zone -- falling into it risks drowning. High-ground advantage is massive. Mortars and airstrikes excel at hitting the opposite fortress. Breaching the enemy fortress with drills or bunker busters is rewarding. The "no man's land" valley forces creative approaches: ninja rope across, jetpack over, or slowly erode the enemy's position from range.

### Parameters

| Parameter | Value | Notes |
|---|---|---|
| baseHeightFraction | 0.50 | Mid-level base |
| heightVariationFraction | 0.25 | |
| noiseScaleX | 0.002 | Very broad features |
| primaryOctaves | 4 | |
| primaryLacunarity | 2.0 | |
| primaryPersistence | 0.5 | |
| medNoiseScale | 3.0 | |
| medOctaves | 3 | |
| medAmplitude | 0.15 | |
| detailNoiseScale | 8.0 | |
| detailOctaves | 2 | |
| detailAmplitude | 0.04 | |
| mesaEnabled | true | Flat fortress tops |
| mesaThreshold | 0.08 | Aggressive flattening |
| mesaFlattenTarget | 0.15 | |
| cliffEnabled | true | Steep fortress walls |
| cliffThreshold | 0.10 | |
| cliffPower | 0.45 | Very steep |
| centerDipFraction | 0.18 | DEEP center valley -- key feature |
| edgeFadeWidth | 60 | Let terrain stay high at edges |
| caveNoiseFrequency | 0.014 | |
| caveThreshold | 0.28 | Moderate caves inside fortresses |
| caveMinDepth | 8 | Thick fortress shell |
| caveBedrockMargin | 50 | |
| waterLevelFraction | 0.90 | Water fills the valley floor |
| boulderCount | [3, 6] | Cover on fortress tops |
| boulderRadius | [14, 28] | |
| crateCount | [2, 4] | |
| crateSize | [15, 20] | |
| platformCount | [1, 3] | Occasional stepping stones over valley |
| platformWidth | [70, 110] | Wider platforms for valley crossing |
| platformHeight | [8, 12] | |
| platformZoneX | [0.35, 0.65] | Over the valley |
| platformGapAboveSurface | [80, 160] | High above the valley floor |

### Special Generation Note

The `centerDipFraction` of 0.18 creates a valley that dips terrain by ~184px in the center. Combined with the broad noiseScaleX (0.002), this produces two elevated masses at the sides with a pronounced valley between them. The mesa effect flattens the fortress tops into usable plateaus. The cliff effect steepens the transition between fortress and valley.

**Post-generation pass:** After standard generation, scan columns in the center 40% of the map. If terrain surface is within 40px of water level, carve additional pixels to ensure the valley floor is partially submerged, creating a genuine water hazard rather than just low ground.

### Palette

| Key | RGB | Description |
|---|---|---|
| grassTop | [32, 68, 18] | Slightly brighter fortress grass |
| grassBody | [28, 58, 16] | |
| dirt | [75, 50, 28] | Standard |
| dirtDark | [55, 38, 22] | |
| rock | [50, 48, 44] | Fortress stone |
| rockDark | [38, 36, 32] | |
| redBrown | [72, 38, 22] | |

---

## Archetype 5: Pillar Forest

**Theme:** Tall, narrow terrain pillars rising from a low base, resembling a forest of stone columns or giant tree stumps. Squirrels perch on top of pillars or navigate the gaps between them.

**Strategic character:** Extreme vertical gameplay. Standing on a pillar gives excellent sightlines but makes you a target. Knockback is devastating -- getting blown off a pillar means a long fall. Grenades and cluster bombs can clear entire pillar tops. Sniper shots between pillars are challenging due to narrow targets. The low ground between pillars offers safety from most attacks but limits your own offensive options.

### Parameters

| Parameter | Value | Notes |
|---|---|---|
| baseHeightFraction | 0.60 | Low base terrain |
| heightVariationFraction | 0.35 | Extreme variation for tall pillars |
| noiseScaleX | 0.008 | High frequency = many narrow features |
| primaryOctaves | 3 | Fewer octaves = more uniform pillar shapes |
| primaryLacunarity | 2.5 | Sharp frequency jumps |
| primaryPersistence | 0.6 | Strong higher octave influence |
| medNoiseScale | 2.0 | |
| medOctaves | 2 | |
| medAmplitude | 0.10 | |
| detailNoiseScale | 5.0 | |
| detailOctaves | 2 | |
| detailAmplitude | 0.03 | |
| mesaEnabled | true | Flat pillar tops for standing |
| mesaThreshold | 0.10 | Flatten most peaks |
| mesaFlattenTarget | 0.25 | |
| cliffEnabled | true | Vertical pillar sides |
| cliffThreshold | 0.08 | Very aggressive cliff effect |
| cliffPower | 0.35 | Extreme steepness |
| centerDipFraction | 0.0 | No center bias |
| edgeFadeWidth | 80 | |
| caveNoiseFrequency | 0.020 | |
| caveThreshold | 0.40 | Minimal caves (pillars are narrow) |
| caveMinDepth | 5 | |
| caveBedrockMargin | 50 | |
| waterLevelFraction | 0.92 | Water at base level |
| boulderCount | [1, 3] | Few; pillars are already obstacles |
| boulderRadius | [10, 16] | Small |
| crateCount | [2, 4] | |
| crateSize | [14, 18] | |
| platformCount | [3, 6] | Many platforms connecting pillars |
| platformWidth | [40, 80] | Narrower bridges |
| platformHeight | [6, 10] | |
| platformZoneX | [0.15, 0.85] | Spread wide |
| platformGapAboveSurface | [30, 100] | Variable heights |

### Special Passes

```
spires: { count: 4, baseWidth: [20, 40], heightFraction: [0.15, 0.30] }
```

**Spire pass algorithm:** At random x-positions (spaced at least 120px apart), add a vertical column of solid terrain. The spire is a tapered shape: full baseWidth at the bottom, narrowing to 60% of baseWidth at the top. Height is the specified fraction of map height. The spire is placed so its base sits on existing terrain. Spire tops are flattened (last 8px are full width) to create standing platforms. Spires use the rock/rockDark palette colors.

### Palette

| Key | RGB | Description |
|---|---|---|
| grassTop | [28, 55, 22] | Mossy pillar tops |
| grassBody | [22, 45, 18] | |
| dirt | [75, 50, 35] | |
| dirtDark | [55, 38, 25] | |
| rock | [58, 52, 46] | Stone pillar body |
| rockDark | [42, 40, 36] | |
| redBrown | [70, 40, 28] | |

---

## Archetype 6: Frozen Tundra

**Theme:** A wide, mostly flat icy landscape with shallow terrain, thin ice shelves over water, and scattered snow mounds. The map is wide-open with minimal vertical cover.

**Strategic character:** Extremely exposed. Snipers and long-range weapons dominate. Very few caves or overhead cover. The flat terrain makes grenade bouncing highly predictable and effective. Thin ice sections (low-health terrain near water level) can be broken by explosions to create drowning hazards where there were none before. Wind is thematically strong in this archetype. Movement tools are less critical since terrain is traversable.

### Parameters

| Parameter | Value | Notes |
|---|---|---|
| baseHeightFraction | 0.55 | Relatively low terrain |
| heightVariationFraction | 0.12 | Very flat |
| noiseScaleX | 0.002 | Very broad, smooth features |
| primaryOctaves | 4 | |
| primaryLacunarity | 2.0 | |
| primaryPersistence | 0.4 | Lower persistence = smoother |
| medNoiseScale | 3.0 | |
| medOctaves | 2 | |
| medAmplitude | 0.08 | |
| detailNoiseScale | 10.0 | |
| detailOctaves | 3 | |
| detailAmplitude | 0.06 | More surface texture (snowdrifts) |
| mesaEnabled | false | |
| cliffEnabled | false | Gentle slopes |
| centerDipFraction | 0.02 | Very slight |
| edgeFadeWidth | 150 | Gradual edges |
| caveNoiseFrequency | 0.020 | |
| caveThreshold | 0.42 | Very few caves (mostly solid ice) |
| caveMinDepth | 10 | Thick ice shell |
| caveBedrockMargin | 50 | |
| waterLevelFraction | 0.88 | Higher water level -- thin ice shelves |
| boulderCount | [3, 6] | Ice boulders for cover |
| boulderRadius | [15, 30] | Larger -- only cover available |
| crateCount | [3, 5] | |
| crateSize | [14, 20] | |
| platformCount | [1, 2] | Few platforms |
| platformWidth | [80, 120] | Wide ice shelves |
| platformHeight | [6, 8] | Thin |
| platformZoneX | [0.2, 0.8] | |
| platformGapAboveSurface | [40, 80] | Low-hanging |

### Special Passes

```
craters: { count: 5, radiusRange: [25, 50] }
```

**Crater pass algorithm:** At random surface positions, carve a hemispherical depression into the terrain. The crater removes terrain in a half-circle below the surface level at that point. Craters create foxholes that provide the only real cover on this open map. Some craters near the edge of terrain may breach through to water below, creating dangerous thin spots.

### Palette

| Key | RGB | Description |
|---|---|---|
| grassTop | [140, 155, 165] | Ice blue-white surface |
| grassBody | [120, 135, 150] | Slightly darker ice |
| dirt | [100, 115, 130] | Compacted snow/ice |
| dirtDark | [80, 95, 110] | Deep ice |
| rock | [60, 70, 80] | Dark frozen rock |
| rockDark | [45, 52, 60] | Deepest frozen layer |
| redBrown | [90, 100, 115] | Blue-grey ice patches |

---

## Archetype 7: Volcanic Caldera

**Theme:** A bowl-shaped terrain with high walls on the left and right, sloping down to a central lava pit (water reskinned as lava). Interior walls are pockmarked with caves. Scattered rock spires rise from the caldera floor.

**Strategic character:** All combat funnels toward the center. The rim provides dominant positioning but is exposed to long-range fire from the opposite rim. The caldera floor near "lava" is extremely dangerous. Caves in the walls provide shelter but risk collapse from above. Spires on the caldera floor offer risky mid-position staging points. Knockback toward center is lethal.

### Parameters

| Parameter | Value | Notes |
|---|---|---|
| baseHeightFraction | 0.35 | High rim walls |
| heightVariationFraction | 0.18 | Moderate variation on rim |
| noiseScaleX | 0.003 | |
| primaryOctaves | 5 | |
| primaryLacunarity | 2.0 | |
| primaryPersistence | 0.5 | |
| medNoiseScale | 2.5 | |
| medOctaves | 3 | |
| medAmplitude | 0.12 | |
| detailNoiseScale | 7.0 | |
| detailOctaves | 2 | |
| detailAmplitude | 0.05 | |
| mesaEnabled | true | Flat rim sections |
| mesaThreshold | 0.12 | |
| mesaFlattenTarget | 0.18 | |
| cliffEnabled | true | Steep inner caldera walls |
| cliffThreshold | 0.12 | |
| cliffPower | 0.5 | |
| centerDipFraction | 0.22 | VERY deep center -- caldera bowl |
| edgeFadeWidth | 50 | Minimal edge fade, keep walls high |
| caveNoiseFrequency | 0.013 | |
| caveThreshold | 0.24 | Moderate-heavy caves in walls |
| caveMinDepth | 5 | |
| caveBedrockMargin | 45 | |
| waterLevelFraction | 0.88 | "Lava" at caldera floor |
| boulderCount | [4, 7] | Volcanic rock debris |
| boulderRadius | [12, 25] | |
| crateCount | [2, 4] | |
| crateSize | [15, 20] | |
| platformCount | [2, 4] | Platforms over the caldera |
| platformWidth | [50, 90] | |
| platformHeight | [8, 12] | |
| platformZoneX | [0.30, 0.70] | Over the caldera |
| platformGapAboveSurface | [70, 150] | |

### Special Passes

```
spires: { count: 3, baseWidth: [15, 30], heightFraction: [0.10, 0.20] }
```

The spires rise from the caldera floor between the rim walls, providing dangerous mid-field positions.

### Palette

| Key | RGB | Description |
|---|---|---|
| grassTop | [45, 35, 25] | Scorched dark surface |
| grassBody | [38, 28, 20] | Charred |
| dirt | [70, 40, 20] | Dark volcanic soil |
| dirtDark | [50, 28, 15] | |
| rock | [55, 45, 35] | Basalt |
| rockDark | [38, 32, 25] | Dark basalt |
| redBrown | [95, 40, 15] | Glowing ember patches |

### Water Reskin Note

When this archetype is active, the water rendering should use lava colors instead of blue:
- Water body: `0xCC3300` (deep orange-red) at alpha 0.50
- Water surface line: `0xFF6600` (bright orange) at alpha 0.75
- This is a visual-only change; gameplay mechanics remain identical (instant death on contact).

---

## Archetype 8: Treetop Canopy

**Theme:** Minimal ground-level terrain. Instead, the map is dominated by floating platforms at various heights representing tree branches and canopy layers. Small terrain "roots" at the bottom with high water. Gameplay is almost entirely aerial/platform-based.

**Strategic character:** Maximum vertical gameplay. Fall damage is a constant threat. Knockback is the most dangerous force in the game on this map. Ninja rope is essential. Every shot that misses risks sending a squirrel plummeting. Grenades roll off platforms. Precise aiming is rewarded; splash damage is less effective because platforms are narrow. The few ground-level positions are "safe" but have poor offensive angles.

### Parameters

| Parameter | Value | Notes |
|---|---|---|
| baseHeightFraction | 0.72 | Very low ground terrain (mostly below water) |
| heightVariationFraction | 0.08 | Minimal ground variation |
| noiseScaleX | 0.005 | |
| primaryOctaves | 3 | Simple ground shape |
| primaryLacunarity | 2.0 | |
| primaryPersistence | 0.4 | |
| medNoiseScale | 2.0 | |
| medOctaves | 2 | |
| medAmplitude | 0.05 | |
| detailNoiseScale | 6.0 | |
| detailOctaves | 2 | |
| detailAmplitude | 0.03 | |
| mesaEnabled | false | |
| cliffEnabled | false | |
| centerDipFraction | 0.0 | |
| edgeFadeWidth | 100 | |
| caveNoiseFrequency | 0.020 | |
| caveThreshold | 0.45 | Very few caves |
| caveMinDepth | 3 | |
| caveBedrockMargin | 50 | |
| waterLevelFraction | 0.82 | High water -- most ground submerged |
| boulderCount | [0, 2] | Almost none on ground |
| boulderRadius | [10, 18] | |
| crateCount | [1, 3] | On platforms |
| crateSize | [14, 18] | |
| platformCount | [8, 14] | MANY platforms -- core of the map |
| platformWidth | [50, 130] | Wide variety |
| platformHeight | [8, 14] | |
| platformZoneX | [0.10, 0.90] | Full width coverage |
| platformGapAboveSurface | [30, 250] | Huge range -- multi-layer canopy |

### Special Generation Notes

The platform placement algorithm needs modification for this archetype:

1. **Layered placement:** Divide the vertical space above water into 3 layers:
   - Low canopy: waterLevel - 200px to waterLevel - 80px (3-4 platforms)
   - Mid canopy: waterLevel - 350px to waterLevel - 180px (3-5 platforms)
   - High canopy: waterLevel - 500px to waterLevel - 330px (2-4 platforms)

2. **Staggered horizontally:** No two platforms in the same layer should overlap horizontally. Platforms in adjacent layers should partially overlap to allow jumping between them.

3. **Size variation by height:** Higher platforms tend to be narrower (treetop branches thin out). Low canopy: 80-130px wide. Mid canopy: 60-100px. High canopy: 40-80px.

4. **Small terrain "islands"** poke above the water at 2-3 points along the bottom, representing tree trunks/roots. These are generated by the standard terrain heightmap but are mostly submerged.

### Palette

| Key | RGB | Description |
|---|---|---|
| grassTop | [40, 75, 20] | Vibrant canopy green |
| grassBody | [35, 65, 18] | |
| dirt | [70, 50, 25] | Tree bark brown |
| dirtDark | [50, 35, 18] | Dark bark |
| rock | [55, 48, 35] | Wood grain tone |
| rockDark | [40, 35, 25] | Dark wood |
| redBrown | [80, 45, 20] | Autumn leaf patches |

Platform colors for this archetype should also be overridden:
- Platform body: [55, 40, 22] (dark wood)
- Platform edge: [35, 25, 14] (bark)

---

## Random Selection & Weighting

When the player selects "Random" map type, the game should select an archetype with the following weights (ensuring variety while favoring balanced maps for new players):

| Archetype | Weight | Cumulative |
|---|---|---|
| Rolling Meadow | 25% | 25% |
| Cavern Network | 12% | 37% |
| Island Chain | 15% | 52% |
| Fortress | 15% | 67% |
| Pillar Forest | 10% | 77% |
| Frozen Tundra | 8% | 85% |
| Volcanic Caldera | 8% | 93% |
| Treetop Canopy | 7% | 100% |

---

## Spawn Point Placement Rules

Regardless of archetype, spawn points must satisfy these constraints:

1. **Minimum team separation:** Teams must spawn at least 40% of map width apart.
2. **Surface requirement:** Each squirrel must spawn on a solid surface with at least 40px of headroom.
3. **Water clearance:** Spawn positions must be at least 60px above water level.
4. **Platform spawning:** On Treetop Canopy maps, squirrels may spawn on platforms. On other archetypes, prefer ground terrain.
5. **Edge exclusion:** No spawns within 10% of map width from left/right edges.
6. **Within-team spacing:** Teammates spawn within 200px of each other horizontally but at least 40px apart.

---

## Implementation Priority

1. **Rolling Meadow** -- Already close to existing behavior; refactor current generator to use archetype config
2. **Fortress** -- Uses existing systems (centerDip, mesa, cliff) with stronger parameters
3. **Cavern Network** -- Primarily a cave threshold change + tunnel special pass
4. **Island Chain** -- Requires water level adjustment + bridge pass
5. **Pillar Forest** -- Requires spire special pass
6. **Frozen Tundra** -- Palette change + crater pass
7. **Volcanic Caldera** -- Palette + spire pass + lava water reskin
8. **Treetop Canopy** -- Requires the most platform algorithm rework
