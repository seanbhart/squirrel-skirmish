import { Graphics, Container } from 'pixi.js';
import { Vec2, WeaponId } from '../types';
import { GRAVITY } from '../constants';

// ─── Particle Types ───

const enum ParticleKind {
  Debris,
  FireSpark,
  SmokePuff,
}

interface Particle {
  gfx: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number; // remaining, in seconds
  maxLife: number;
  kind: ParticleKind;
  size: number;
  active: boolean;
}

// ─── Color palettes ───

const DEBRIS_COLORS = [0x8B6914, 0x6B4226, 0x5C4033, 0x888888, 0x666666];
const FIRE_COLORS = [0xFF4500, 0xFF6600, 0xFFA500, 0xFFCC00, 0xFFFF00];
const SMOKE_COLORS = [0x888888, 0x999999, 0xAAAAAA, 0x777777];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

// ─── Graphics Object Pool ───

const POOL_INITIAL_SIZE = 150;
const POOL_MAX_SIZE = 500;

class GraphicsPool {
  private available: Graphics[] = [];
  private container: Container;

  constructor(container: Container, initialSize: number) {
    this.container = container;
    for (let i = 0; i < initialSize; i++) {
      this.available.push(new Graphics());
    }
  }

  acquire(): Graphics {
    const gfx = this.available.pop() ?? new Graphics();
    return gfx;
  }

  release(gfx: Graphics): void {
    // Remove from display
    if (gfx.parent) {
      gfx.parent.removeChild(gfx);
    }
    // Reset state
    gfx.clear();
    gfx.alpha = 1;
    gfx.scale.set(1);
    gfx.visible = false;

    if (this.available.length < POOL_MAX_SIZE) {
      this.available.push(gfx);
    } else {
      gfx.destroy();
    }
  }

  destroy(): void {
    for (const gfx of this.available) {
      gfx.destroy();
    }
    this.available.length = 0;
  }
}

// ─── ParticleSystem ───

export class ParticleSystem {
  private particles: Particle[] = [];
  private container: Container;
  private pool: GraphicsPool;

  constructor(container: Container) {
    this.container = container;
    this.pool = new GraphicsPool(container, POOL_INITIAL_SIZE);
  }

  /** Spawn an explosion burst at the given position, scaled by blast radius. */
  spawnExplosion(position: Vec2, blastRadius: number, _weaponId: WeaponId): void {
    if (blastRadius <= 0) return; // hitscan weapons handled separately

    // Scale particle count with blast radius: 20 at radius 25, up to ~50 at radius 70
    const scale = Math.max(0.5, blastRadius / 45);
    const debrisCount = Math.round(randRange(8, 14) * scale);
    const fireCount = Math.round(randRange(8, 16) * scale);
    const smokeCount = Math.round(randRange(4, 10) * scale);

    // Speed multiplier scales with blast radius
    const speedMul = Math.max(0.6, blastRadius / 45);

    // Debris chunks
    for (let i = 0; i < debrisCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randRange(2, 6) * speedMul;
      this.addParticle({
        kind: ParticleKind.Debris,
        x: position.x + randRange(-4, 4),
        y: position.y + randRange(-4, 4),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - randRange(1, 4),
        life: randRange(0.6, 1.2),
        size: randRange(2, 5),
        color: pick(DEBRIS_COLORS),
      });
    }

    // Fire sparks
    for (let i = 0; i < fireCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randRange(3, 9) * speedMul;
      this.addParticle({
        kind: ParticleKind.FireSpark,
        x: position.x + randRange(-3, 3),
        y: position.y + randRange(-3, 3),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - randRange(2, 5),
        life: randRange(0.2, 0.5),
        size: randRange(1, 3),
        color: pick(FIRE_COLORS),
      });
    }

    // Smoke puffs
    for (let i = 0; i < smokeCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randRange(0.5, 2) * speedMul;
      this.addParticle({
        kind: ParticleKind.SmokePuff,
        x: position.x + randRange(-6, 6),
        y: position.y + randRange(-6, 6),
        vx: Math.cos(angle) * speed,
        vy: -randRange(0.5, 2), // float upward
        life: randRange(0.6, 1.4),
        size: randRange(4, 8),
        color: pick(SMOKE_COLORS),
      });
    }
  }

  /** Spawn a small impact spark burst for hitscan weapon hits. */
  spawnHitscanImpact(position: Vec2): void {
    const count = Math.round(randRange(5, 10));
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randRange(2, 6);
      this.addParticle({
        kind: ParticleKind.FireSpark,
        x: position.x,
        y: position.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - randRange(1, 3),
        life: randRange(0.15, 0.35),
        size: randRange(1, 2.5),
        color: pick(FIRE_COLORS),
      });
    }
  }

  /** Update all particles. dt is in seconds. */
  update(dt: number): void {
    const frameDt = dt * 60; // convert to frame-based units matching GRAVITY

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;

      if (p.life <= 0) {
        // Return to pool instead of destroying
        this.releaseParticle(i);
        continue;
      }

      // Move
      p.x += p.vx * frameDt;
      p.y += p.vy * frameDt;

      // Apply gravity to debris (heavier fall) and slight to fire
      if (p.kind === ParticleKind.Debris) {
        p.vy += GRAVITY * frameDt * 0.8;
      } else if (p.kind === ParticleKind.FireSpark) {
        p.vy += GRAVITY * frameDt * 0.2;
      }
      // Smoke: no gravity (floats upward via initial vy)

      // Fade based on remaining life
      const lifeRatio = p.life / p.maxLife;
      p.gfx.alpha = lifeRatio;
      p.gfx.position.set(p.x, p.y);

      // Smoke puffs expand as they fade
      if (p.kind === ParticleKind.SmokePuff) {
        const expansion = 1 + (1 - lifeRatio) * 1.5;
        p.gfx.scale.set(expansion);
      }
    }
  }

  /** Returns true if any particles are still alive. */
  hasActiveParticles(): boolean {
    return this.particles.length > 0;
  }

  // ─── Internal helpers ───

  private addParticle(opts: {
    kind: ParticleKind;
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    size: number;
    color: number;
  }): void {
    const gfx = this.pool.acquire();
    gfx.clear();

    if (opts.kind === ParticleKind.SmokePuff) {
      gfx.circle(0, 0, opts.size);
      gfx.fill({ color: opts.color, alpha: 0.5 });
    } else if (opts.kind === ParticleKind.Debris) {
      // Chunky square-ish debris
      const s = opts.size;
      gfx.rect(-s / 2, -s / 2, s, s);
      gfx.fill({ color: opts.color });
    } else {
      // Fire spark — small bright dot
      gfx.circle(0, 0, opts.size);
      gfx.fill({ color: opts.color });
    }

    gfx.position.set(opts.x, opts.y);
    gfx.alpha = 1;
    gfx.scale.set(1);
    gfx.visible = true;
    this.container.addChild(gfx);

    this.particles.push({
      gfx,
      x: opts.x,
      y: opts.y,
      vx: opts.vx,
      vy: opts.vy,
      life: opts.life,
      maxLife: opts.life,
      kind: opts.kind,
      size: opts.size,
      active: true,
    });
  }

  private releaseParticle(index: number): void {
    const p = this.particles[index];
    this.pool.release(p.gfx);
    // Swap-remove for O(1) deletion
    const last = this.particles.length - 1;
    if (index < last) {
      this.particles[index] = this.particles[last];
    }
    this.particles.pop();
  }

  /** Destroy all particles and clean up. */
  destroy(): void {
    for (const p of this.particles) {
      if (p.gfx.parent) {
        p.gfx.parent.removeChild(p.gfx);
      }
      p.gfx.destroy();
    }
    this.particles = [];
    this.pool.destroy();
  }
}
