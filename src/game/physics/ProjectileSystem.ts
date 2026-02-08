import { Graphics, Container, Sprite, Texture, RenderTexture } from 'pixi.js';
import {
  DamageEvent,
  ProjectileState,
  ProjectileType,
  Vec2,
  WeaponId,
} from '../types';
import { GRAVITY, WEAPONS, SQUIRREL_HEIGHT } from '../constants';
import { useGameStore } from '../state/gameStore';
import { PhysicsEngine } from './PhysicsEngine';
import { WindSystem } from './WindSystem';

// Forward-declare imported types to avoid circular dependency issues at type level.
// The actual instances are injected at runtime via constructor.
import type { TerrainManager } from '../terrain/TerrainManager';
import type { Game } from '../Game';
import type { SquirrelEntity } from '../entities/Squirrel';

const PROJECTILE_RADIUS = 3;
const HITSCAN_STEP = 3;
const OUT_OF_BOUNDS_MARGIN = 200;

// Pool for hitscan tracer lines to avoid create/destroy per shot
const TRACER_POOL_SIZE = 10;

export class ProjectileSystem {
  private projectiles: ProjectileState[] = [];
  private sprites: Map<string, Sprite> = new Map();
  private container: Container;
  private nextId = 0;

  // Cached textures for each weapon type (drawn once, reused as Sprites)
  private textureCache: Map<WeaponId, Texture> = new Map();

  // Pool for hitscan tracer Graphics
  private tracerPool: Graphics[] = [];
  private activeTracers: { gfx: Graphics; timer: number }[] = [];

  // Machine gun burst state (fires rounds over time)
  private burst: {
    sourceId: string;
    startPos: Vec2;
    baseAngle: number;
    roundsFired: number;
    totalRounds: number;
    timer: number;
    interval: number; // seconds between rounds
  } | null = null;

  constructor(
    private game: Game,
    private physics: PhysicsEngine,
    private terrain: TerrainManager,
    private wind: WindSystem,
  ) {
    this.container = game.worldContainer;

    // Pre-allocate tracer pool
    for (let i = 0; i < TRACER_POOL_SIZE; i++) {
      const g = new Graphics();
      g.visible = false;
      this.tracerPool.push(g);
    }
  }

  /** Spawn a new projectile from the given squirrel with the given velocity. */
  spawn(weaponId: WeaponId, sourceSquirrel: SquirrelEntity, velocity: Vec2): void {
    const weapon = WEAPONS[weaponId];

    // For hitscan weapons, resolve immediately
    if (weapon.projectileType === ProjectileType.Hitscan) {
      this.resolveHitscan(weaponId, sourceSquirrel, velocity);
      return;
    }

    const id = `proj-${this.nextId++}`;
    const startPos: Vec2 = {
      x: sourceSquirrel.data.position.x,
      y: sourceSquirrel.data.position.y - SQUIRREL_HEIGHT / 2, // fire from body center
    };

    const state: ProjectileState = {
      id,
      weaponId,
      position: { ...startPos },
      velocity: { ...velocity },
      ownerId: sourceSquirrel.data.id,
      active: true,
      fuseTimer: weapon.fuseDuration,
      bouncesRemaining: weapon.bounceCount,
    };

    this.projectiles.push(state);

    // Create visual using cached texture -> Sprite (much cheaper than Graphics per instance)
    const texture = this.getProjectileTexture(weaponId);
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5, 0.5);
    sprite.position.set(startPos.x, startPos.y);
    this.container.addChild(sprite);
    this.sprites.set(id, sprite);
  }

  /** Update all active projectiles. dt is in seconds. */
  update(dt: number): void {
    const wind = this.wind.getWind();

    for (const proj of this.projectiles) {
      if (!proj.active) continue;

      const weapon = WEAPONS[proj.weaponId];

      // Lobbed projectiles: decrement fuse timer
      if (weapon.projectileType === ProjectileType.Lobbed && proj.fuseTimer !== undefined) {
        proj.fuseTimer -= dt;
        if (proj.fuseTimer <= 0) {
          this.explodeProjectile(proj);
          continue;
        }
      }

      // Apply gravity
      proj.velocity.y += GRAVITY * dt * 60; // scale to frame-based gravity

      // Apply wind to affected projectiles
      if (weapon.windAffected) {
        proj.velocity.x += wind.x * dt * 60;
      }

      // Calculate new position
      const newX = proj.position.x + proj.velocity.x * dt * 60;
      const newY = proj.position.y + proj.velocity.y * dt * 60;

      // Check terrain collision by stepping along the path
      const hit = this.checkTerrainCollision(proj.position, { x: newX, y: newY });

      if (hit) {
        if (weapon.projectileType === ProjectileType.Lobbed && proj.bouncesRemaining !== undefined && proj.bouncesRemaining > 0) {
          // Bounce off terrain
          proj.bouncesRemaining--;
          proj.position.x = hit.x;
          proj.position.y = hit.y;

          // Reflect velocity (approximate: invert Y for ground bounce)
          // Try to figure out surface normal by checking nearby pixels
          const normal = this.estimateSurfaceNormal(hit);
          const dot = proj.velocity.x * normal.x + proj.velocity.y * normal.y;
          proj.velocity.x = (proj.velocity.x - 2 * dot * normal.x) * 0.6;
          proj.velocity.y = (proj.velocity.y - 2 * dot * normal.y) * 0.6;
        } else {
          // Impact - explode at hit location
          proj.position.x = hit.x;
          proj.position.y = hit.y;
          this.explodeProjectile(proj);
          continue;
        }
      } else {
        proj.position.x = newX;
        proj.position.y = newY;
      }

      // Check squirrel collision (skip owner)
      if (this.checkSquirrelCollision(proj)) {
        this.explodeProjectile(proj);
        continue;
      }

      // Check out of bounds
      if (this.isOutOfBounds(proj.position)) {
        this.deactivateProjectile(proj);
        continue;
      }

      // Update visual position and rotation
      const sprite = this.sprites.get(proj.id);
      if (sprite) {
        sprite.position.set(proj.position.x, proj.position.y);
        // Rotate projectile to face direction of travel
        sprite.rotation = Math.atan2(proj.velocity.y, proj.velocity.x) + Math.PI / 2;
      }
    }

    // Machine gun burst: fire one round per interval
    if (this.burst) {
      this.burst.timer += dt;
      while (this.burst.timer >= this.burst.interval && this.burst.roundsFired < this.burst.totalRounds) {
        this.burst.timer -= this.burst.interval;
        this.fireBurstRound();
      }
      if (this.burst.roundsFired >= this.burst.totalRounds) {
        this.game.checkVictoryCondition();
        this.burst = null;
      }
    }

    // Update active tracer lifetimes
    for (let i = this.activeTracers.length - 1; i >= 0; i--) {
      const tracer = this.activeTracers[i];
      tracer.timer -= dt * 1000; // timer is in ms
      if (tracer.timer <= 0) {
        this.releaseTracer(tracer.gfx);
        this.activeTracers.splice(i, 1);
      }
    }

    // Clean up inactive projectiles
    this.cleanup();
  }

  /** Resolve hitscan (instant raycast) weapons. Machine gun starts a timed burst; others fire all pellets instantly. */
  private resolveHitscan(weaponId: WeaponId, source: SquirrelEntity, direction: Vec2): void {
    const startPos: Vec2 = {
      x: source.data.position.x,
      y: source.data.position.y - SQUIRREL_HEIGHT / 2, // fire from body center
    };

    // Normalize base direction
    const mag = Math.sqrt(direction.x * direction.x + direction.y * direction.y);
    if (mag === 0) return;
    const baseAngle = Math.atan2(direction.y, direction.x);

    // Machine gun: start a timed burst (rounds fire over successive frames)
    if (weaponId === WeaponId.MachineGun) {
      this.burst = {
        sourceId: source.data.id,
        startPos: { ...startPos },
        baseAngle,
        roundsFired: 0,
        totalRounds: 8,
        timer: 0,
        interval: 0.08, // 80ms between rounds
      };
      // Fire the first round immediately
      this.fireBurstRound();
      return;
    }

    // Shotgun / Sniper / other hitscan: fire all pellets instantly
    let pelletCount: number;
    let spreadAngle: number;

    switch (weaponId) {
      case WeaponId.Shotgun:
        pelletCount = 3;
        spreadAngle = 0.08;
        break;
      case WeaponId.SniperRifle:
        pelletCount = 1;
        spreadAngle = 0;
        break;
      default:
        pelletCount = 1;
        spreadAngle = 0;
    }

    for (let p = 0; p < pelletCount; p++) {
      let angle = baseAngle;
      if (pelletCount > 1) {
        angle += spreadAngle * (p - (pelletCount - 1) / 2);
      }
      this.fireOneHitscanRay(startPos, angle, source.data.id, weaponId);
    }

    this.game.camera.shake(weaponId === WeaponId.SniperRifle ? 4 : 3, 100);
    this.game.checkVictoryCondition();
  }

  /** Fire a single machine gun burst round. */
  private fireBurstRound(): void {
    if (!this.burst) return;
    const b = this.burst;

    const angle = b.baseAngle + (Math.random() - 0.5) * 0.03;
    this.fireOneHitscanRay(b.startPos, angle, b.sourceId, WeaponId.MachineGun);
    b.roundsFired++;

    // Small per-round camera shake
    this.game.camera.shake(2, 60);
  }

  /** Fire one hitscan ray: raycast, draw tracer, apply damage, carve terrain. */
  private fireOneHitscanRay(startPos: Vec2, angle: number, sourceId: string, weaponId: WeaponId): void {
    const weapon = WEAPONS[weaponId];
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    // Ray travels edge-to-edge across the entire map
    const mapW = this.game.app.screen.width * 4;
    const mapH = this.game.app.screen.height * 4;
    const hitscanRange = Math.sqrt(mapW * mapW + mapH * mapH);

    // Per-weapon visual / carve config
    let terrainCarveRadius: number;
    let lineColor: number;
    let lineWidth: number;
    let tracerDuration: number;

    switch (weaponId) {
      case WeaponId.Shotgun:
        terrainCarveRadius = 8;
        lineColor = 0xffaa00;
        lineWidth = 2;
        tracerDuration = 120;
        break;
      case WeaponId.SniperRifle:
        terrainCarveRadius = 12;
        lineColor = 0xffff00;
        lineWidth = 1.5;
        tracerDuration = 300;
        break;
      case WeaponId.MachineGun:
        terrainCarveRadius = 8;
        lineColor = 0xff8800;
        lineWidth = 1;
        tracerDuration = 250;
        break;
      default:
        terrainCarveRadius = 0;
        lineColor = 0xffffff;
        lineWidth = 1;
        tracerDuration = 100;
    }

    let hitPos: Vec2 | null = null;
    let hitSquirrel: SquirrelEntity | null = null;

    // Step along the ray across the entire map
    for (let dist = 0; dist < hitscanRange; dist += HITSCAN_STEP) {
      const px = startPos.x + dx * dist;
      const py = startPos.y + dy * dist;

      if (this.terrain.isSolid(Math.round(px), Math.round(py))) {
        hitPos = { x: px, y: py };
        break;
      }

      for (const sq of this.game.squirrels) {
        if (!sq.data.isAlive || sq.data.id === sourceId) continue;
        const sdx = px - sq.data.position.x;
        const sdy = py - (sq.data.position.y - SQUIRREL_HEIGHT / 2); // body center, not feet
        if (sdx * sdx + sdy * sdy < 22 * 22) {
          hitPos = { x: px, y: py };
          hitSquirrel = sq;
          break;
        }
      }
      if (hitPos) break;
    }

    // Draw tracer
    const endPoint = hitPos ?? {
      x: startPos.x + dx * hitscanRange,
      y: startPos.y + dy * hitscanRange,
    };
    const gfx = this.acquireTracer();
    gfx.clear();
    gfx.moveTo(startPos.x, startPos.y);
    gfx.lineTo(endPoint.x, endPoint.y);
    gfx.stroke({ width: lineWidth, color: lineColor, alpha: 0.8 });
    gfx.visible = true;
    this.container.addChild(gfx);
    this.activeTracers.push({ gfx, timer: tracerDuration });

    // Direct damage to hit squirrel
    if (hitSquirrel) {
      const damageEvent: DamageEvent = this.game.damage.calculateHitscan(
        weapon,
        hitPos!,
        hitSquirrel.data,
        { x: dx, y: dy },
      );
      hitSquirrel.takeDamage(damageEvent);
      useGameStore.getState().addDamageEvent(damageEvent);
    }

    // Terrain carving at impact (enables tunneling for all hitscan weapons)
    if (hitPos && !hitSquirrel && terrainCarveRadius > 0) {
      this.terrain.carveCircle(hitPos.x, hitPos.y, terrainCarveRadius);
    }

    // Impact sparks
    if (hitPos) {
      this.game.particles.spawnHitscanImpact(hitPos);
    }
  }

  // ─── Tracer pool ───

  private acquireTracer(): Graphics {
    return this.tracerPool.pop() ?? new Graphics();
  }

  private releaseTracer(gfx: Graphics): void {
    if (gfx.parent) {
      gfx.parent.removeChild(gfx);
    }
    gfx.clear();
    gfx.visible = false;
    this.tracerPool.push(gfx);
  }

  // ─── Projectile texture cache ───

  private getProjectileTexture(weaponId: WeaponId): Texture {
    let tex = this.textureCache.get(weaponId);
    if (tex) return tex;

    // Draw the projectile into a temporary Graphics, then render to texture
    const gfx = new Graphics();
    this.drawProjectile(gfx, weaponId);

    // Measure the bounds to determine texture size
    const bounds = gfx.getLocalBounds();
    const padding = 2;
    const w = Math.ceil(bounds.width + padding * 2);
    const h = Math.ceil(bounds.height + padding * 2);

    // Offset gfx so it renders centered in the texture
    gfx.position.set(-bounds.x + padding, -bounds.y + padding);

    const rt = RenderTexture.create({ width: w, height: h });
    this.game.app.renderer.render({ container: gfx, target: rt });
    gfx.destroy();

    this.textureCache.set(weaponId, rt);
    return rt;
  }

  /** Check terrain collision along a line from start to end. Returns hit point or null. */
  private checkTerrainCollision(start: Vec2, end: Vec2): Vec2 | null {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const steps = Math.max(1, Math.ceil(dist));

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const px = Math.round(start.x + dx * t);
      const py = Math.round(start.y + dy * t);

      if (this.terrain.isSolid(px, py)) {
        return { x: px, y: py };
      }
    }

    return null;
  }

  /** Estimate surface normal at a point by sampling nearby terrain pixels. */
  private estimateSurfaceNormal(point: Vec2): Vec2 {
    // Sample a small area around the hit point to estimate the normal
    let nx = 0;
    let ny = 0;
    const sampleRadius = 4;

    for (let ox = -sampleRadius; ox <= sampleRadius; ox++) {
      for (let oy = -sampleRadius; oy <= sampleRadius; oy++) {
        if (this.terrain.isSolid(Math.round(point.x + ox), Math.round(point.y + oy))) {
          nx -= ox;
          ny -= oy;
        }
      }
    }

    // Normalize
    const mag = Math.sqrt(nx * nx + ny * ny);
    if (mag === 0) return { x: 0, y: -1 }; // default upward normal
    return { x: nx / mag, y: ny / mag };
  }

  /** Check if a projectile has hit any squirrel (excluding the owner). */
  private checkSquirrelCollision(proj: ProjectileState): boolean {
    for (const sq of this.game.squirrels) {
      if (!sq.data.isAlive || sq.data.id === proj.ownerId) continue;

      const dx = proj.position.x - sq.data.position.x;
      const dy = proj.position.y - (sq.data.position.y - SQUIRREL_HEIGHT / 2); // body center
      const hitRadius = 18;
      if (dx * dx + dy * dy < hitRadius * hitRadius) {
        return true;
      }
    }
    return false;
  }

  /** Trigger an explosion for a projectile and deactivate it. */
  private explodeProjectile(proj: ProjectileState): void {
    proj.active = false;

    // Cluster Bomb: spawn 5 bomblets instead of one big explosion
    if (proj.weaponId === WeaponId.ClusterBomb) {
      // Small initial pop
      this.game.applyExplosion(proj.position, proj.weaponId);

      const bombletCount = 5;
      for (let i = 0; i < bombletCount; i++) {
        const angle = -Math.PI / 2 + (Math.PI * (i / (bombletCount - 1)) - Math.PI / 2);
        const speed = 6 + Math.random() * 4;
        const id = `proj-${this.nextId++}`;
        const state: ProjectileState = {
          id,
          weaponId: WeaponId.ClusterBomblet,
          position: { x: proj.position.x, y: proj.position.y },
          velocity: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed - 3 },
          ownerId: proj.ownerId,
          active: true,
        };
        this.projectiles.push(state);

        const texture = this.getProjectileTexture(WeaponId.ClusterBomblet);
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5, 0.5);
        sprite.position.set(state.position.x, state.position.y);
        this.container.addChild(sprite);
        this.sprites.set(id, sprite);
      }
    } else {
      this.game.applyExplosion(proj.position, proj.weaponId);
    }

    // Remove visual
    const sprite = this.sprites.get(proj.id);
    if (sprite) {
      if (sprite.parent) {
        sprite.parent.removeChild(sprite);
      }
      sprite.destroy();
      this.sprites.delete(proj.id);
    }
  }

  /** Deactivate a projectile without explosion (e.g., out of bounds). */
  private deactivateProjectile(proj: ProjectileState): void {
    proj.active = false;

    const sprite = this.sprites.get(proj.id);
    if (sprite) {
      if (sprite.parent) {
        sprite.parent.removeChild(sprite);
      }
      sprite.destroy();
      this.sprites.delete(proj.id);
    }
  }

  /** Check if a position is outside the playable area. */
  private isOutOfBounds(pos: Vec2): boolean {
    const mapWidth = this.game.app.screen.width * 4; // generous bounds
    const mapHeight = this.game.app.screen.height * 4;
    return (
      pos.x < -OUT_OF_BOUNDS_MARGIN ||
      pos.x > mapWidth + OUT_OF_BOUNDS_MARGIN ||
      pos.y > mapHeight + OUT_OF_BOUNDS_MARGIN
    );
  }

  /** Draw a projectile graphic based on weapon type. */
  private drawProjectile(gfx: Graphics, weaponId: WeaponId): void {
    switch (weaponId) {
      case WeaponId.Bazooka: {
        // Acorn-shaped projectile with flame trail
        gfx.ellipse(0, 0, 4, 6);
        gfx.fill({ color: 0x8B4513 });
        gfx.stroke({ color: 0x5C2E00, width: 1 });

        gfx.ellipse(0, -5, 5, 3);
        gfx.fill({ color: 0x654321 });
        gfx.stroke({ color: 0x3E2710, width: 0.8 });

        gfx.rect(-0.5, -9, 1, 3);
        gfx.fill({ color: 0x3E2710 });

        gfx.moveTo(-3, 6);
        gfx.lineTo(0, 14);
        gfx.lineTo(3, 6);
        gfx.closePath();
        gfx.fill({ color: 0xFF6600, alpha: 0.9 });

        gfx.moveTo(-2, 7);
        gfx.lineTo(0, 12);
        gfx.lineTo(2, 7);
        gfx.closePath();
        gfx.fill({ color: 0xFFCC00, alpha: 0.8 });
        break;
      }

      case WeaponId.Grenade: {
        // Acorn grenade with fuse
        gfx.ellipse(0, 0, 5, 6);
        gfx.fill({ color: 0x2D5A27 });
        gfx.stroke({ color: 0x1A3A16, width: 1.2 });

        gfx.moveTo(-3, -2);
        gfx.lineTo(3, 2);
        gfx.stroke({ color: 0x1A3A16, width: 0.6 });
        gfx.moveTo(-3, 2);
        gfx.lineTo(3, -2);
        gfx.stroke({ color: 0x1A3A16, width: 0.6 });

        gfx.rect(-3, -8, 6, 3);
        gfx.fill({ color: 0x555555 });
        gfx.stroke({ color: 0x333333, width: 0.8 });

        gfx.circle(0, -10, 2);
        gfx.fill({ color: 0xFF4400, alpha: 0.9 });
        gfx.circle(0, -10, 1);
        gfx.fill({ color: 0xFFFF00, alpha: 0.8 });
        break;
      }

      case WeaponId.ClusterBomb: {
        // Cluster bomb: chunky red sphere with segments
        gfx.circle(0, 0, 6);
        gfx.fill({ color: 0xCC2222 });
        gfx.stroke({ color: 0x881111, width: 1.2 });

        // Segment lines
        gfx.moveTo(-4, -4);
        gfx.lineTo(4, 4);
        gfx.stroke({ color: 0x881111, width: 0.8 });
        gfx.moveTo(4, -4);
        gfx.lineTo(-4, 4);
        gfx.stroke({ color: 0x881111, width: 0.8 });

        // Fuse spark
        gfx.circle(0, -8, 2);
        gfx.fill({ color: 0xFF6600, alpha: 0.9 });
        gfx.circle(0, -8, 1);
        gfx.fill({ color: 0xFFFF00, alpha: 0.8 });
        break;
      }

      case WeaponId.ClusterBomblet: {
        // Small red sub-munition
        gfx.circle(0, 0, 3);
        gfx.fill({ color: 0xEE4444 });
        gfx.stroke({ color: 0xAA2222, width: 0.8 });
        break;
      }

      case WeaponId.Dynamite: {
        // Red TNT stick bundle
        // 3 sticks
        gfx.rect(-4, -8, 3, 16);
        gfx.fill({ color: 0xDD2200 });
        gfx.stroke({ color: 0x991100, width: 0.8 });
        gfx.rect(-1, -8, 3, 16);
        gfx.fill({ color: 0xDD2200 });
        gfx.stroke({ color: 0x991100, width: 0.8 });
        gfx.rect(2, -8, 3, 16);
        gfx.fill({ color: 0xDD2200 });
        gfx.stroke({ color: 0x991100, width: 0.8 });

        // Fuse
        gfx.moveTo(1, -8);
        gfx.quadraticCurveTo(4, -14, 1, -16);
        gfx.stroke({ color: 0x444444, width: 1 });

        // Spark
        gfx.circle(1, -16, 2);
        gfx.fill({ color: 0xFFAA00, alpha: 0.9 });
        break;
      }

      case WeaponId.Mortar: {
        // Dark gray artillery shell
        gfx.ellipse(0, 0, 4, 7);
        gfx.fill({ color: 0x555555 });
        gfx.stroke({ color: 0x333333, width: 1 });

        // Pointed nose
        gfx.moveTo(-3, -6);
        gfx.lineTo(0, -12);
        gfx.lineTo(3, -6);
        gfx.closePath();
        gfx.fill({ color: 0x666666 });
        gfx.stroke({ color: 0x333333, width: 0.8 });

        // Band
        gfx.rect(-4, 2, 8, 2);
        gfx.fill({ color: 0x888888 });

        // Tail fins
        gfx.moveTo(-5, 7);
        gfx.lineTo(-2, 4);
        gfx.lineTo(-2, 7);
        gfx.closePath();
        gfx.fill({ color: 0x444444 });
        gfx.moveTo(5, 7);
        gfx.lineTo(2, 4);
        gfx.lineTo(2, 7);
        gfx.closePath();
        gfx.fill({ color: 0x444444 });
        break;
      }

      case WeaponId.Missile: {
        // Sleek white rocket with red fins
        // Body
        gfx.ellipse(0, 0, 3, 8);
        gfx.fill({ color: 0xEEEEEE });
        gfx.stroke({ color: 0xAAAAAA, width: 1 });

        // Nose cone
        gfx.moveTo(-2, -7);
        gfx.lineTo(0, -13);
        gfx.lineTo(2, -7);
        gfx.closePath();
        gfx.fill({ color: 0xCC0000 });

        // Red fins
        gfx.moveTo(-5, 8);
        gfx.lineTo(-2, 4);
        gfx.lineTo(-2, 8);
        gfx.closePath();
        gfx.fill({ color: 0xCC0000 });
        gfx.moveTo(5, 8);
        gfx.lineTo(2, 4);
        gfx.lineTo(2, 8);
        gfx.closePath();
        gfx.fill({ color: 0xCC0000 });

        // Exhaust flame
        gfx.moveTo(-2, 8);
        gfx.lineTo(0, 14);
        gfx.lineTo(2, 8);
        gfx.closePath();
        gfx.fill({ color: 0xFF6600, alpha: 0.9 });
        gfx.moveTo(-1, 9);
        gfx.lineTo(0, 12);
        gfx.lineTo(1, 9);
        gfx.closePath();
        gfx.fill({ color: 0xFFCC00, alpha: 0.8 });
        break;
      }

      default:
        gfx.circle(0, 0, PROJECTILE_RADIUS);
        gfx.fill({ color: 0xffffff });
        break;
    }
  }

  /** Remove inactive projectiles from the array. */
  private cleanup(): void {
    this.projectiles = this.projectiles.filter((p) => p.active);
  }

  /** Returns true if any projectiles are still active (in flight). */
  hasActiveProjectiles(): boolean {
    return this.projectiles.some((p) => p.active);
  }

  /** Clear all projectiles. */
  clear(): void {
    for (const proj of this.projectiles) {
      this.deactivateProjectile(proj);
    }
    this.projectiles = [];
  }
}
