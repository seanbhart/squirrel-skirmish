import { Container, Graphics } from 'pixi.js';
import { MapType } from '../types';

// ─── Theme Definitions ───

interface BackgroundTheme {
  skyTop: number;
  skyBottom: number;
  farMountain1: number;
  farMountain2: number;
  midHill: number;
  midHillLight: number;
  nearVeg: number;
  cloudColor: number;
  cloudAlpha: number;
  snowCaps: boolean;
  hasCeiling: boolean;
  ceilingColor?: number;
  fogColor?: number;
  fogAlpha?: number;
}

const THEMES: Record<Exclude<MapType, MapType.Random>, BackgroundTheme> = {
  [MapType.RollingMeadow]: {
    skyTop: 0x4a90d9,
    skyBottom: 0xc8e6f0,
    farMountain1: 0x8ba4b8,
    farMountain2: 0x6b8a9e,
    midHill: 0x3d7a2e,
    midHillLight: 0x4a8c38,
    nearVeg: 0x2a5a1e,
    cloudColor: 0xffffff,
    cloudAlpha: 0.7,
    snowCaps: false,
    hasCeiling: false,
  },
  [MapType.CavernNetwork]: {
    skyTop: 0x1a1a2e,
    skyBottom: 0x2d2d44,
    farMountain1: 0x3a3a50,
    farMountain2: 0x2e2e42,
    midHill: 0x444460,
    midHillLight: 0x505068,
    nearVeg: 0x333348,
    cloudColor: 0x666680,
    cloudAlpha: 0.2,
    snowCaps: false,
    hasCeiling: true,
    ceilingColor: 0x252538,
  },
  [MapType.IslandChain]: {
    skyTop: 0x3a8ed9,
    skyBottom: 0x87ceeb,
    farMountain1: 0x5a9aaa,
    farMountain2: 0x4a8898,
    midHill: 0x2e8b57,
    midHillLight: 0x3da06a,
    nearVeg: 0x1e6b3a,
    cloudColor: 0xffffff,
    cloudAlpha: 0.8,
    snowCaps: false,
    hasCeiling: false,
  },
  [MapType.Fortress]: {
    skyTop: 0x4a5568,
    skyBottom: 0x8a9aaa,
    farMountain1: 0x3d4f5f,
    farMountain2: 0x2d3e4e,
    midHill: 0x2a4a2e,
    midHillLight: 0x345a38,
    nearVeg: 0x1a3a1e,
    cloudColor: 0xcccccc,
    cloudAlpha: 0.6,
    snowCaps: false,
    hasCeiling: false,
  },
  [MapType.PillarForest]: {
    skyTop: 0x6a9a6a,
    skyBottom: 0xa0c8a0,
    farMountain1: 0x5a8a5a,
    farMountain2: 0x4a7a4a,
    midHill: 0x3a6a3a,
    midHillLight: 0x4a7a4a,
    nearVeg: 0x2a5a2a,
    cloudColor: 0xddeedd,
    cloudAlpha: 0.4,
    snowCaps: false,
    hasCeiling: false,
    fogColor: 0xc8e0c8,
    fogAlpha: 0.35,
  },
  [MapType.FrozenTundra]: {
    skyTop: 0xb8d0e8,
    skyBottom: 0xe8f0f8,
    farMountain1: 0xc8d8e8,
    farMountain2: 0xa8b8cc,
    midHill: 0xd0dce8,
    midHillLight: 0xdce8f0,
    nearVeg: 0xb8c8d8,
    cloudColor: 0xffffff,
    cloudAlpha: 0.5,
    snowCaps: true,
    hasCeiling: false,
  },
  [MapType.VolcanicCaldera]: {
    skyTop: 0x1a0a0a,
    skyBottom: 0x4a2020,
    farMountain1: 0x5a2a1a,
    farMountain2: 0x3a1a0a,
    midHill: 0x2a1a10,
    midHillLight: 0x3a2a18,
    nearVeg: 0x1a1008,
    cloudColor: 0x888080,
    cloudAlpha: 0.5,
    snowCaps: false,
    hasCeiling: false,
    fogColor: 0x4a2020,
    fogAlpha: 0.25,
  },
  [MapType.TreetopCanopy]: {
    skyTop: 0x4a90d9,
    skyBottom: 0x87ceeb,
    farMountain1: 0x5aaa5a,
    farMountain2: 0x4a9a4a,
    midHill: 0x2e8b40,
    midHillLight: 0x3da050,
    nearVeg: 0x1a6a28,
    cloudColor: 0xffffff,
    cloudAlpha: 0.6,
    snowCaps: false,
    hasCeiling: false,
  },
};

// ─── Cloud State ───

interface Cloud {
  gfx: Graphics;
  x: number;
  y: number;
  speed: number;
  width: number;
}

// ─── Helpers ───

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function seededPeaks(
  count: number,
  minX: number,
  maxX: number,
  baseY: number,
  minHeight: number,
  maxHeight: number,
): number[] {
  // Returns an array of y-values for x-positions evenly spaced across [minX, maxX]
  // with randomized jagged peaks
  const points: number[] = [];
  const step = (maxX - minX) / count;
  for (let i = 0; i <= count; i++) {
    const peakHeight = randRange(minHeight, maxHeight);
    points.push(baseY - peakHeight);
  }
  return points;
}

// ─── BackgroundSystem ───

export class BackgroundSystem {
  private rootContainer: Container;
  private layers: Container[] = [];
  private parallaxFactors: number[] = [];
  private clouds: Cloud[] = [];
  private theme!: BackgroundTheme;
  private worldWidth: number;
  private worldHeight: number;
  private viewportWidth: number;
  private viewportHeight: number;
  private time = 0;

  constructor(
    stage: Container,
    worldWidth: number,
    worldHeight: number,
    viewportWidth: number,
    viewportHeight: number,
    mapType: MapType,
  ) {
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;
    this.viewportWidth = viewportWidth;
    this.viewportHeight = viewportHeight;

    const resolvedType =
      mapType === MapType.Random ? MapType.RollingMeadow : mapType;
    this.theme = THEMES[resolvedType];

    // Root container is added behind the worldContainer on the stage
    this.rootContainer = new Container();
    stage.addChildAt(this.rootContainer, 0);

    this.buildLayers();
  }

  private buildLayers(): void {
    // Extra width for parallax sliding
    const padding = this.viewportWidth;
    const layerWidth = this.worldWidth + padding * 2;
    const h = this.worldHeight;

    // Layer 0: Sky gradient (0% parallax - fills viewport, fixed)
    this.addLayer(0, (container) => {
      this.drawSky(container, layerWidth, h);
    });

    // Layer 1: Clouds (5% parallax)
    this.addLayer(0.05, (container) => {
      this.drawClouds(container, layerWidth, h);
    });

    // Layer 2: Far mountains - back range (10% parallax)
    this.addLayer(0.1, (container) => {
      this.drawMountainRange(
        container,
        layerWidth,
        h,
        this.theme.farMountain1,
        h * 0.35,
        h * 0.2,
        h * 0.45,
        16,
        this.theme.snowCaps,
      );
    });

    // Layer 3: Far mountains - front range (18% parallax)
    this.addLayer(0.18, (container) => {
      this.drawMountainRange(
        container,
        layerWidth,
        h,
        this.theme.farMountain2,
        h * 0.4,
        h * 0.18,
        h * 0.42,
        20,
        this.theme.snowCaps,
      );
    });

    // Layer 4: Mid hills (30% parallax)
    this.addLayer(0.3, (container) => {
      this.drawHills(
        container,
        layerWidth,
        h,
        this.theme.midHillLight,
        h * 0.55,
        h * 0.1,
        10,
      );
    });

    // Layer 5: Mid hills front (40% parallax)
    this.addLayer(0.4, (container) => {
      this.drawHills(
        container,
        layerWidth,
        h,
        this.theme.midHill,
        h * 0.6,
        h * 0.08,
        8,
      );
      this.drawTreeLine(
        container,
        layerWidth,
        h * 0.6,
        this.theme.midHill,
        12,
      );
    });

    // Layer 6: Near vegetation (60% parallax)
    this.addLayer(0.6, (container) => {
      this.drawNearVegetation(container, layerWidth, h);
    });

    // Ceiling for cave maps
    if (this.theme.hasCeiling && this.theme.ceilingColor !== undefined) {
      this.addLayer(0.08, (container) => {
        this.drawCeiling(container, layerWidth, h);
      });
    }

    // Fog overlay if theme specifies one
    if (
      this.theme.fogColor !== undefined &&
      this.theme.fogAlpha !== undefined
    ) {
      this.addLayer(0.15, (container) => {
        this.drawFog(container, layerWidth, h);
      });
    }
  }

  private addLayer(
    parallaxFactor: number,
    drawFn: (container: Container) => void,
  ): void {
    const layer = new Container();
    drawFn(layer);
    this.rootContainer.addChild(layer);
    this.layers.push(layer);
    this.parallaxFactors.push(parallaxFactor);
  }

  // ─── Sky ───

  private drawSky(container: Container, width: number, height: number): void {
    const gfx = new Graphics();
    const steps = 32;
    const bandHeight = Math.ceil(height / steps);

    const topR = (this.theme.skyTop >> 16) & 0xff;
    const topG = (this.theme.skyTop >> 8) & 0xff;
    const topB = this.theme.skyTop & 0xff;
    const botR = (this.theme.skyBottom >> 16) & 0xff;
    const botG = (this.theme.skyBottom >> 8) & 0xff;
    const botB = this.theme.skyBottom & 0xff;

    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const r = Math.round(topR + (botR - topR) * t);
      const g = Math.round(topG + (botG - topG) * t);
      const b = Math.round(topB + (botB - topB) * t);
      const color = (r << 16) | (g << 8) | b;
      gfx.rect(0, i * bandHeight, width, bandHeight + 1);
      gfx.fill(color);
    }
    container.addChild(gfx);
  }

  // ─── Clouds ───

  private drawClouds(
    container: Container,
    width: number,
    height: number,
  ): void {
    const count = Math.max(6, Math.floor(width / 300));
    for (let i = 0; i < count; i++) {
      const cloud = this.createCloud(
        randRange(0, width),
        randRange(height * 0.04, height * 0.25),
        randRange(80, 200),
      );
      container.addChild(cloud.gfx);
      this.clouds.push(cloud);
    }
  }

  private createCloud(x: number, y: number, w: number): Cloud {
    const gfx = new Graphics();
    const h = w * 0.35;
    const color = this.theme.cloudColor;
    const alpha = this.theme.cloudAlpha * randRange(0.5, 1.0);

    // Draw cloud as overlapping ellipses
    const blobCount = Math.floor(randRange(3, 6));
    for (let i = 0; i < blobCount; i++) {
      const bx = randRange(-w * 0.3, w * 0.3);
      const by = randRange(-h * 0.3, h * 0.2);
      const bw = randRange(w * 0.3, w * 0.6);
      const bh = randRange(h * 0.4, h * 0.8);
      gfx.ellipse(bx, by, bw / 2, bh / 2);
      gfx.fill({ color, alpha: alpha * randRange(0.6, 1.0) });
    }

    gfx.position.set(x, y);

    return {
      gfx,
      x,
      y,
      speed: randRange(3, 12),
      width: w,
    };
  }

  // ─── Mountains ───

  private drawMountainRange(
    container: Container,
    width: number,
    height: number,
    color: number,
    baseY: number,
    minPeakHeight: number,
    maxPeakHeight: number,
    peakCount: number,
    withSnow: boolean,
  ): void {
    const gfx = new Graphics();
    const peaks = seededPeaks(
      peakCount,
      0,
      width,
      baseY,
      minPeakHeight,
      maxPeakHeight,
    );
    const step = width / peakCount;

    // Draw filled mountain polygon
    gfx.moveTo(0, height);
    gfx.lineTo(0, baseY);

    for (let i = 0; i <= peakCount; i++) {
      const x = i * step;
      const peakY = peaks[i];
      // Create jagged peaks: go to peak, then a midpoint valley
      gfx.lineTo(x, peakY);
      if (i < peakCount) {
        const midX = x + step * 0.5;
        const valleyY = peakY + randRange(minPeakHeight * 0.3, minPeakHeight * 0.6);
        gfx.lineTo(midX, valleyY);
      }
    }

    gfx.lineTo(width, baseY);
    gfx.lineTo(width, height);
    gfx.closePath();
    gfx.fill(color);

    container.addChild(gfx);

    // Snow caps
    if (withSnow) {
      const snowGfx = new Graphics();
      for (let i = 0; i <= peakCount; i++) {
        const x = i * step;
        const peakY = peaks[i];
        const snowSize = randRange(12, 28);
        snowGfx.moveTo(x, peakY);
        snowGfx.lineTo(x - snowSize, peakY + snowSize * 0.8);
        snowGfx.lineTo(x + snowSize, peakY + snowSize * 0.8);
        snowGfx.closePath();
        snowGfx.fill({ color: 0xffffff, alpha: 0.85 });
      }
      container.addChild(snowGfx);
    }
  }

  // ─── Hills ───

  private drawHills(
    container: Container,
    width: number,
    height: number,
    color: number,
    baseY: number,
    amplitude: number,
    segments: number,
  ): void {
    const gfx = new Graphics();
    const segWidth = width / segments;

    gfx.moveTo(0, height);

    // Build smooth rolling hills using quadratic curves
    let lastY = baseY;
    gfx.lineTo(0, lastY);

    for (let i = 0; i < segments; i++) {
      const x1 = i * segWidth;
      const x2 = (i + 1) * segWidth;
      const midX = (x1 + x2) / 2;
      const targetY = baseY - randRange(-amplitude, amplitude);
      gfx.quadraticCurveTo(midX, targetY, x2, baseY - randRange(-amplitude * 0.3, amplitude * 0.3));
      lastY = targetY;
    }

    gfx.lineTo(width, height);
    gfx.closePath();
    gfx.fill(color);

    container.addChild(gfx);
  }

  // ─── Tree Line ───

  private drawTreeLine(
    container: Container,
    width: number,
    baseY: number,
    color: number,
    count: number,
  ): void {
    const gfx = new Graphics();
    const spacing = width / count;

    // Darken tree color slightly
    const r = Math.max(0, ((color >> 16) & 0xff) - 20);
    const g = Math.max(0, ((color >> 8) & 0xff) - 15);
    const b = Math.max(0, (color & 0xff) - 20);
    const treeColor = (r << 16) | (g << 8) | b;

    for (let i = 0; i < count; i++) {
      const x = i * spacing + randRange(-spacing * 0.3, spacing * 0.3);
      const treeH = randRange(20, 50);
      const treeW = randRange(14, 28);

      // Triangular tree
      gfx.moveTo(x, baseY - treeH);
      gfx.lineTo(x - treeW / 2, baseY);
      gfx.lineTo(x + treeW / 2, baseY);
      gfx.closePath();
      gfx.fill(treeColor);

      // Second smaller triangle on top for fuller look
      const topH = treeH * 0.6;
      const topW = treeW * 0.7;
      gfx.moveTo(x, baseY - treeH - topH * 0.3);
      gfx.lineTo(x - topW / 2, baseY - treeH * 0.4);
      gfx.lineTo(x + topW / 2, baseY - treeH * 0.4);
      gfx.closePath();
      gfx.fill(treeColor);
    }

    container.addChild(gfx);
  }

  // ─── Near Vegetation ───

  private drawNearVegetation(
    container: Container,
    width: number,
    height: number,
  ): void {
    const color = this.theme.nearVeg;

    // Large tree silhouettes spaced out
    const treeCount = Math.max(4, Math.floor(width / 400));
    const gfx = new Graphics();

    for (let i = 0; i < treeCount; i++) {
      const x = randRange(50, width - 50);
      const baseY = height * randRange(0.65, 0.78);
      const trunkH = randRange(60, 120);
      const trunkW = randRange(8, 16);
      const canopyR = randRange(25, 50);

      // Trunk
      gfx.rect(x - trunkW / 2, baseY - trunkH, trunkW, trunkH);
      gfx.fill({ color, alpha: 0.7 });

      // Canopy (overlapping circles)
      for (let c = 0; c < 3; c++) {
        const cx = x + randRange(-canopyR * 0.4, canopyR * 0.4);
        const cy = baseY - trunkH - randRange(0, canopyR * 0.5);
        gfx.circle(cx, cy, canopyR * randRange(0.6, 1.0));
        gfx.fill({ color, alpha: 0.6 });
      }
    }

    // Bush clusters along bottom
    const bushCount = Math.max(8, Math.floor(width / 200));
    for (let i = 0; i < bushCount; i++) {
      const x = randRange(0, width);
      const baseY = height * randRange(0.72, 0.85);
      const bushR = randRange(15, 35);
      for (let b = 0; b < 3; b++) {
        gfx.circle(
          x + randRange(-bushR, bushR),
          baseY - randRange(0, bushR * 0.3),
          bushR * randRange(0.5, 1.0),
        );
        gfx.fill({ color, alpha: 0.5 });
      }
    }

    container.addChild(gfx);
  }

  // ─── Cave Ceiling ───

  private drawCeiling(
    container: Container,
    width: number,
    height: number,
  ): void {
    const color = this.theme.ceilingColor ?? 0x252538;
    const gfx = new Graphics();

    // Stalactite-studded ceiling
    const ceilH = height * 0.25;
    gfx.rect(0, 0, width, ceilH * 0.6);
    gfx.fill(color);

    // Stalactites
    const stalCount = Math.floor(width / 60);
    for (let i = 0; i < stalCount; i++) {
      const x = randRange(0, width);
      const stalH = randRange(ceilH * 0.3, ceilH);
      const stalW = randRange(10, 30);
      gfx.moveTo(x - stalW / 2, ceilH * 0.5);
      gfx.lineTo(x, ceilH * 0.5 + stalH);
      gfx.lineTo(x + stalW / 2, ceilH * 0.5);
      gfx.closePath();
      gfx.fill({ color, alpha: randRange(0.6, 0.9) });
    }

    // Rock texture bumps along ceiling edge
    const bumpCount = Math.floor(width / 30);
    for (let i = 0; i < bumpCount; i++) {
      const x = (i / bumpCount) * width;
      const bumpH = randRange(5, 20);
      gfx.circle(x, ceilH * 0.55, bumpH);
      gfx.fill({ color, alpha: 0.7 });
    }

    container.addChild(gfx);
  }

  // ─── Fog Overlay ───

  private drawFog(
    container: Container,
    width: number,
    height: number,
  ): void {
    const gfx = new Graphics();
    const fogColor = this.theme.fogColor ?? 0xcccccc;
    const fogAlpha = this.theme.fogAlpha ?? 0.3;

    // Fog bands at various heights
    const bandCount = 5;
    for (let i = 0; i < bandCount; i++) {
      const y = height * randRange(0.3, 0.7);
      const bandH = randRange(40, 100);
      gfx.rect(0, y, width, bandH);
      gfx.fill({ color: fogColor, alpha: fogAlpha * randRange(0.4, 1.0) });
    }

    container.addChild(gfx);
  }

  // ─── Update ───

  update(dt: number, cameraOffsetX: number, cameraOffsetY: number): void {
    this.time += dt;

    // Parallax scroll each layer
    for (let i = 0; i < this.layers.length; i++) {
      const factor = this.parallaxFactors[i];
      const layer = this.layers[i];
      // Offset layer position based on camera and parallax depth
      // Negative offset because camera offset is positive when scrolling right
      const padding = this.viewportWidth;
      layer.x = -padding + cameraOffsetX * (1 - factor);
      layer.y = cameraOffsetY * (1 - factor);
    }

    // Animate clouds
    const cloudLayerWidth = this.worldWidth + this.viewportWidth * 2;
    for (const cloud of this.clouds) {
      cloud.x += cloud.speed * dt;
      // Wrap around
      if (cloud.x > cloudLayerWidth + cloud.width) {
        cloud.x = -cloud.width;
      }
      cloud.gfx.x = cloud.x;
      // Gentle vertical bob
      cloud.gfx.y = cloud.y + Math.sin(this.time * 0.3 + cloud.x * 0.01) * 3;
    }
  }

  resize(viewportWidth: number, viewportHeight: number): void {
    this.viewportWidth = viewportWidth;
    this.viewportHeight = viewportHeight;
  }

  destroy(): void {
    this.clouds = [];
    if (this.rootContainer.parent) {
      this.rootContainer.parent.removeChild(this.rootContainer);
    }
    this.rootContainer.destroy({ children: true });
    this.layers = [];
  }
}
