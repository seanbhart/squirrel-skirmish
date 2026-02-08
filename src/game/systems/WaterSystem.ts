import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { MapType } from '../types';
import { isLavaMap } from '../terrain/TerrainGenerator';

// ─── Water Theme ───

interface WaterTheme {
  deepColor: number;
  deepAlpha: number;
  midColor: number;
  midAlpha: number;
  surfaceColor: string;
  surfaceAlpha: number;
  highlightColor: string;
  highlightAlpha: number;
  foamColor: string;
  bubbleColor: string;
  bubbleAlpha: number;
}

const WATER_THEME: WaterTheme = {
  deepColor: 0x0d3b66,
  deepAlpha: 0.7,
  midColor: 0x1a6fb5,
  midAlpha: 0.5,
  surfaceColor: 'rgba(100,181,246,',
  surfaceAlpha: 0.6,
  highlightColor: 'rgba(187,222,251,',
  highlightAlpha: 0.35,
  foamColor: 'rgba(255,255,255,',
  bubbleColor: 'rgba(144,202,249,',
  bubbleAlpha: 0.4,
};

const LAVA_THEME: WaterTheme = {
  deepColor: 0x8b0000,
  deepAlpha: 0.75,
  midColor: 0xcc3300,
  midAlpha: 0.55,
  surfaceColor: 'rgba(255,102,0,',
  surfaceAlpha: 0.7,
  highlightColor: 'rgba(255,204,0,',
  highlightAlpha: 0.45,
  foamColor: 'rgba(255,255,0,',
  bubbleColor: 'rgba(255,153,0,',
  bubbleAlpha: 0.5,
};

// ─── Bubble particle ───

interface Bubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
}

// ─── Foam dot ───

interface FoamDot {
  x: number;
  y: number;
  size: number;
  alpha: number;
  drift: number;
}

// ─── Helpers ───

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

// ─── WaterSystem ───

export class WaterSystem {
  private container: Container;
  private bodyGfx: Graphics;

  // Canvas2D offscreen buffer for animated surface/bubbles/foam
  private animCanvas: OffscreenCanvas;
  private animCtx: OffscreenCanvasRenderingContext2D;
  private animSprite: Sprite;
  private animTexture: Texture;

  private mapWidth: number;
  private mapHeight: number;
  private waterLevel: number;
  private theme: WaterTheme;

  private bubbles: Bubble[] = [];
  private foamDots: FoamDot[] = [];
  private elapsed = 0;

  // Wave parameters: 3 overlapping sine waves
  private readonly waves = [
    { freq: 0.02, amp: 3, speed: 1.2 },
    { freq: 0.035, amp: 2, speed: 0.8 },
    { freq: 0.06, amp: 1.2, speed: 1.6 },
  ];

  private readonly MAX_BUBBLES = 15;
  private readonly MAX_FOAM = 30;

  // The animated canvas only covers the water region + a small margin for waves
  private readonly WAVE_MARGIN = 10;

  constructor(
    mapWidth: number,
    mapHeight: number,
    waterLevel: number,
    mapType: MapType,
  ) {
    this.mapWidth = mapWidth;
    this.mapHeight = mapHeight;
    this.waterLevel = waterLevel;
    this.theme = isLavaMap(mapType) ? LAVA_THEME : WATER_THEME;

    this.container = new Container();

    // Static body drawn once with PixiJS Graphics
    this.bodyGfx = new Graphics();
    this.container.addChild(this.bodyGfx);

    // Offscreen Canvas2D for animated surface, bubbles, foam
    const canvasH = (this.mapHeight - this.waterLevel) + this.WAVE_MARGIN;
    this.animCanvas = new OffscreenCanvas(this.mapWidth, Math.max(canvasH, 1));
    this.animCtx = this.animCanvas.getContext('2d')!;

    this.animTexture = Texture.from({
      resource: this.animCanvas as unknown as HTMLCanvasElement,
      resolution: 1,
    });
    this.animSprite = new Sprite(this.animTexture);
    this.animSprite.y = this.waterLevel - this.WAVE_MARGIN;
    this.container.addChild(this.animSprite);

    // Initial draws
    this.drawBody();
    this.initFoam();
    this.initBubbles();
  }

  /** Get the container to add to the world. */
  getDisplayObject(): Container {
    return this.container;
  }

  /** Called each frame. dt in seconds. */
  update(dt: number): void {
    this.elapsed += dt;
    this.updateBubbles(dt);
    this.updateFoam(dt);
    this.drawAnimatedLayer();
  }

  // ─── Body (static layered fill, drawn once) ───

  private drawBody(): void {
    const g = this.bodyGfx;
    const waterHeight = this.mapHeight - this.waterLevel;
    const midY = this.waterLevel + waterHeight * 0.35;

    // Deep layer (bottom portion)
    g.rect(0, midY, this.mapWidth, this.mapHeight - midY);
    g.fill({ color: this.theme.deepColor, alpha: this.theme.deepAlpha });

    // Mid layer (upper body)
    g.rect(0, this.waterLevel, this.mapWidth, midY - this.waterLevel);
    g.fill({ color: this.theme.midColor, alpha: this.theme.midAlpha });
  }

  // ─── Animated layer: surface + bubbles + foam drawn to Canvas2D ───

  private drawAnimatedLayer(): void {
    const ctx = this.animCtx;
    const w = this.mapWidth;
    const canvasH = this.animCanvas.height;
    const t = this.elapsed;
    const margin = this.WAVE_MARGIN;

    // Clear the canvas
    ctx.clearRect(0, 0, w, canvasH);

    // --- Surface wave band ---
    const step = 4;

    // Main surface fill
    ctx.beginPath();
    ctx.moveTo(0, this.getWaveYLocal(0, t, margin));
    for (let x = step; x <= w; x += step) {
      ctx.lineTo(x, this.getWaveYLocal(x, t, margin));
    }
    ctx.lineTo(w, margin + 6);
    ctx.lineTo(0, margin + 6);
    ctx.closePath();
    ctx.fillStyle = this.theme.surfaceColor + this.theme.surfaceAlpha + ')';
    ctx.fill();

    // Highlight band on top of the surface
    ctx.beginPath();
    ctx.moveTo(0, this.getWaveYLocal(0, t, margin) - 1);
    for (let x = step; x <= w; x += step) {
      ctx.lineTo(x, this.getWaveYLocal(x, t, margin) - 1);
    }
    ctx.lineTo(w, margin + 2);
    ctx.lineTo(0, margin + 2);
    ctx.closePath();
    ctx.fillStyle = this.theme.highlightColor + this.theme.highlightAlpha + ')';
    ctx.fill();

    // --- Foam dots ---
    for (const f of this.foamDots) {
      ctx.beginPath();
      ctx.arc(f.x, f.y - this.waterLevel + margin, f.size, 0, Math.PI * 2);
      ctx.fillStyle = this.theme.foamColor + f.alpha + ')';
      ctx.fill();
    }

    // --- Bubbles ---
    for (const b of this.bubbles) {
      const lifeRatio = b.life / b.maxLife;
      const localY = b.y - this.waterLevel + margin;
      if (localY < 0 || localY > canvasH) continue;
      ctx.beginPath();
      ctx.arc(b.x, localY, b.size, 0, Math.PI * 2);
      ctx.fillStyle = this.theme.bubbleColor + (this.theme.bubbleAlpha * lifeRatio) + ')';
      ctx.fill();
    }

    // Notify PixiJS that the texture source changed
    this.animTexture.source.update();
  }

  /** Get wave Y in local canvas coordinates (where 0 = top of canvas). */
  private getWaveYLocal(x: number, t: number, margin: number): number {
    let y = margin; // waterLevel maps to margin in local coords
    for (const w of this.waves) {
      y += Math.sin(x * w.freq + t * w.speed) * w.amp;
    }
    return y;
  }

  // ─── Bubbles ───

  private initBubbles(): void {
    for (let i = 0; i < this.MAX_BUBBLES; i++) {
      this.spawnBubble();
    }
  }

  private spawnBubble(): void {
    this.bubbles.push({
      x: randRange(0, this.mapWidth),
      y: randRange(this.waterLevel + 10, this.mapHeight),
      vx: randRange(-0.3, 0.3),
      vy: -randRange(8, 25),
      size: randRange(1.5, 3.5),
      life: randRange(1.5, 3.5),
      maxLife: 0,
    });
    const b = this.bubbles[this.bubbles.length - 1];
    b.maxLife = b.life;
  }

  private updateBubbles(dt: number): void {
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.life -= dt;
      b.x += b.vx * dt * 60;
      b.y += b.vy * dt;

      if (b.life <= 0 || b.y < this.waterLevel) {
        this.bubbles.splice(i, 1);
      }
    }

    while (this.bubbles.length < this.MAX_BUBBLES) {
      this.spawnBubble();
    }
  }

  // ─── Foam dots at edges ───

  private initFoam(): void {
    for (let i = 0; i < this.MAX_FOAM; i++) {
      this.foamDots.push({
        x: randRange(0, this.mapWidth),
        y: this.waterLevel + randRange(-2, 4),
        size: randRange(1, 3),
        alpha: randRange(0.15, 0.4),
        drift: randRange(-5, 5),
      });
    }
  }

  private updateFoam(dt: number): void {
    for (const f of this.foamDots) {
      f.x += f.drift * dt;
      f.y = this.waterLevel + Math.sin(this.elapsed * 2 + f.x * 0.05) * 2;

      if (f.x < -5) f.x = this.mapWidth + 5;
      if (f.x > this.mapWidth + 5) f.x = -5;
    }
  }

  /** Clean up all graphics. */
  destroy(): void {
    this.animTexture.destroy(true);
    this.container.destroy({ children: true });
  }
}
