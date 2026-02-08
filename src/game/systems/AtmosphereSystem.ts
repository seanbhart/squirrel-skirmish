import { Container, Sprite, Texture } from 'pixi.js';
import { MapType, Vec2 } from '../types';

// ─── Particle theme config per map type ───

interface AtmosphereTheme {
  color: number;
  minAlpha: number;
  maxAlpha: number;
  minSize: number;
  maxSize: number;
  driftSpeed: number;
  /** Base vertical drift: negative = up, positive = down */
  verticalDrift: number;
  /** How much wind affects particles (0..1) */
  windInfluence: number;
}

const THEMES: Record<string, AtmosphereTheme> = {
  dust: {
    color: 0xd4c5a9,
    minAlpha: 0.15,
    maxAlpha: 0.35,
    minSize: 1,
    maxSize: 2.5,
    driftSpeed: 12,
    verticalDrift: -3,
    windInfluence: 0.6,
  },
  snow: {
    color: 0xffffff,
    minAlpha: 0.25,
    maxAlpha: 0.5,
    minSize: 1.5,
    maxSize: 3,
    driftSpeed: 8,
    verticalDrift: 15,
    windInfluence: 0.8,
  },
  embers: {
    color: 0xff6600,
    minAlpha: 0.2,
    maxAlpha: 0.5,
    minSize: 1,
    maxSize: 2,
    driftSpeed: 18,
    verticalDrift: -20,
    windInfluence: 0.3,
  },
  leaves: {
    color: 0x4caf50,
    minAlpha: 0.2,
    maxAlpha: 0.4,
    minSize: 2,
    maxSize: 3,
    driftSpeed: 10,
    verticalDrift: 8,
    windInfluence: 0.7,
  },
  droplets: {
    color: 0x90caf9,
    minAlpha: 0.15,
    maxAlpha: 0.3,
    minSize: 1,
    maxSize: 2,
    driftSpeed: 6,
    verticalDrift: 20,
    windInfluence: 0.4,
  },
};

function themeForMap(mapType: MapType): AtmosphereTheme {
  switch (mapType) {
    case MapType.FrozenTundra:
      return THEMES.snow;
    case MapType.VolcanicCaldera:
      return THEMES.embers;
    case MapType.TreetopCanopy:
      return THEMES.leaves;
    case MapType.CavernNetwork:
      return THEMES.droplets;
    default:
      return THEMES.dust;
  }
}

// ─── Ambient particle ───

interface AmbientParticle {
  x: number;
  y: number;
  size: number;
  alpha: number;
  /** Per-particle horizontal wobble phase */
  phase: number;
  /** Speed multiplier for this particle */
  speedMul: number;
}

// ─── Helpers ───

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/** Convert a hex number to CSS rgb string for Canvas2D */
function hexToRgb(hex: number): string {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  return `${r},${g},${b}`;
}

// ─── AtmosphereSystem ───

export class AtmosphereSystem {
  private container: Container;

  // Canvas2D offscreen buffer for particles (redrawn each frame)
  private particleCanvas: OffscreenCanvas;
  private particleCtx: OffscreenCanvasRenderingContext2D;
  private particleSprite: Sprite;
  private particleTexture: Texture;

  // Static vignette texture (only redrawn on resize)
  private vignetteCanvas: OffscreenCanvas;
  private vignetteCtx: OffscreenCanvasRenderingContext2D;
  private vignetteSprite: Sprite;
  private vignetteTexture: Texture;

  private particles: AmbientParticle[] = [];
  private theme: AtmosphereTheme;
  private colorRgb: string;
  private screenWidth: number;
  private screenHeight: number;
  private elapsed = 0;
  private wind: Vec2 = { x: 0, y: 0 };

  private readonly PARTICLE_COUNT = 20;

  constructor(
    screenWidth: number,
    screenHeight: number,
    mapType: MapType,
  ) {
    this.screenWidth = screenWidth;
    this.screenHeight = screenHeight;
    this.theme = themeForMap(mapType);
    this.colorRgb = hexToRgb(this.theme.color);

    this.container = new Container();

    // Particle canvas
    this.particleCanvas = new OffscreenCanvas(screenWidth, screenHeight);
    this.particleCtx = this.particleCanvas.getContext('2d')!;
    this.particleTexture = Texture.from({
      resource: this.particleCanvas as unknown as HTMLCanvasElement,
      resolution: 1,
    });
    this.particleSprite = new Sprite(this.particleTexture);
    this.container.addChild(this.particleSprite);

    // Vignette canvas (static, only redrawn on resize)
    this.vignetteCanvas = new OffscreenCanvas(screenWidth, screenHeight);
    this.vignetteCtx = this.vignetteCanvas.getContext('2d')!;
    this.vignetteTexture = Texture.from({
      resource: this.vignetteCanvas as unknown as HTMLCanvasElement,
      resolution: 1,
    });
    this.vignetteSprite = new Sprite(this.vignetteTexture);
    this.container.addChild(this.vignetteSprite);

    this.initParticles();
    this.drawVignette();
  }

  /** Get the container to add to the UI layer (screen-space). */
  getDisplayObject(): Container {
    return this.container;
  }

  /** Set current wind so particles drift with it. */
  setWind(wind: Vec2): void {
    this.wind = wind;
  }

  /** Called each frame. dt in seconds. */
  update(dt: number): void {
    this.elapsed += dt;
    this.updateParticles(dt);
    this.drawParticles();
  }

  /** Call when the viewport is resized. */
  resize(width: number, height: number): void {
    this.screenWidth = width;
    this.screenHeight = height;

    // Resize particle canvas
    this.particleCanvas.width = width;
    this.particleCanvas.height = height;
    this.particleTexture.source.update();

    // Resize and redraw vignette
    this.vignetteCanvas.width = width;
    this.vignetteCanvas.height = height;
    this.drawVignette();
  }

  // ─── Particles ───

  private initParticles(): void {
    for (let i = 0; i < this.PARTICLE_COUNT; i++) {
      this.particles.push(this.createParticle(true));
    }
  }

  private createParticle(randomY: boolean): AmbientParticle {
    const t = this.theme;
    return {
      x: randRange(0, this.screenWidth),
      y: randomY ? randRange(0, this.screenHeight) : -randRange(5, 30),
      size: randRange(t.minSize, t.maxSize),
      alpha: randRange(t.minAlpha, t.maxAlpha),
      phase: Math.random() * Math.PI * 2,
      speedMul: randRange(0.6, 1.4),
    };
  }

  private updateParticles(dt: number): void {
    const t = this.theme;
    const windDx = this.wind.x * t.windInfluence * 200;

    for (const p of this.particles) {
      const wobble = Math.sin(this.elapsed * 1.5 + p.phase) * 8;
      p.x += (t.driftSpeed * p.speedMul + windDx + wobble) * dt;
      p.y += t.verticalDrift * p.speedMul * dt;

      if (p.x > this.screenWidth + 10) p.x = -10;
      if (p.x < -10) p.x = this.screenWidth + 10;
      if (p.y > this.screenHeight + 10) {
        p.y = -10;
        p.x = randRange(0, this.screenWidth);
      }
      if (p.y < -10) {
        p.y = this.screenHeight + 10;
        p.x = randRange(0, this.screenWidth);
      }
    }
  }

  private drawParticles(): void {
    const ctx = this.particleCtx;
    const w = this.screenWidth;
    const h = this.screenHeight;

    ctx.clearRect(0, 0, w, h);

    for (const p of this.particles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${this.colorRgb},${p.alpha})`;
      ctx.fill();
    }

    this.particleTexture.source.update();
  }

  // ─── Vignette (static, rendered once per resize) ───

  private drawVignette(): void {
    const ctx = this.vignetteCtx;
    const w = this.screenWidth;
    const h = this.screenHeight;

    ctx.clearRect(0, 0, w, h);

    const edgeSize = Math.min(w, h) * 0.25;
    const maxAlpha = 0.25;
    const steps = 8;

    for (let i = 0; i < steps; i++) {
      const t = (i + 1) / steps;
      const inset = edgeSize * (1 - t);
      const alpha = maxAlpha * t * t;

      ctx.fillStyle = `rgba(0,0,0,${alpha})`;

      // Top strip
      ctx.fillRect(0, 0, w, inset);
      // Bottom strip
      ctx.fillRect(0, h - inset, w, inset);
      // Left strip
      ctx.fillRect(0, 0, inset, h);
      // Right strip
      ctx.fillRect(w - inset, 0, inset, h);
    }

    this.vignetteTexture.source.update();
  }

  /** Clean up. */
  destroy(): void {
    this.particleTexture.destroy(true);
    this.vignetteTexture.destroy(true);
    this.container.destroy({ children: true });
  }
}
