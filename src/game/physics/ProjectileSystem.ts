import { Graphics, Container } from 'pixi.js';
import {
  ProjectileState,
  ProjectileType,
  Vec2,
  WeaponId,
} from '../types';
import { GRAVITY, WEAPONS } from '../constants';
import { PhysicsEngine } from './PhysicsEngine';
import { WindSystem } from './WindSystem';

// Forward-declare imported types to avoid circular dependency issues at type level.
// The actual instances are injected at runtime via constructor.
import type { TerrainManager } from '../terrain/TerrainManager';
import type { Game } from '../Game';
import type { SquirrelEntity } from '../entities/Squirrel';

const PROJECTILE_RADIUS = 3;
const HITSCAN_RANGE = 1500;
const HITSCAN_STEP = 2;
const OUT_OF_BOUNDS_MARGIN = 200;

export class ProjectileSystem {
  private projectiles: ProjectileState[] = [];
  private graphics: Map<string, Graphics> = new Map();
  private container: Container;
  private nextId = 0;

  constructor(
    private game: Game,
    private physics: PhysicsEngine,
    private terrain: TerrainManager,
    private wind: WindSystem,
  ) {
    this.container = game.worldContainer;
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
      y: sourceSquirrel.data.position.y - 10, // fire from above center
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

    // Create visual
    const gfx = new Graphics();
    this.drawProjectile(gfx, weaponId);
    gfx.position.set(startPos.x, startPos.y);
    this.container.addChild(gfx);
    this.graphics.set(id, gfx);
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

      // Update visual position
      const gfx = this.graphics.get(proj.id);
      if (gfx) {
        gfx.position.set(proj.position.x, proj.position.y);
      }
    }

    // Clean up inactive projectiles
    this.cleanup();
  }

  /** Resolve hitscan (instant raycast) weapons. */
  private resolveHitscan(weaponId: WeaponId, source: SquirrelEntity, direction: Vec2): void {
    const startPos: Vec2 = {
      x: source.data.position.x,
      y: source.data.position.y - 10,
    };

    // Normalize direction
    const mag = Math.sqrt(direction.x * direction.x + direction.y * direction.y);
    if (mag === 0) return;
    const dx = direction.x / mag;
    const dy = direction.y / mag;

    let hitPos: Vec2 | null = null;

    // Step along the ray checking for terrain or squirrel hits
    for (let dist = 0; dist < HITSCAN_RANGE; dist += HITSCAN_STEP) {
      const px = startPos.x + dx * dist;
      const py = startPos.y + dy * dist;

      // Check terrain
      if (this.terrain.isSolid(Math.round(px), Math.round(py))) {
        hitPos = { x: px, y: py };
        break;
      }

      // Check squirrel hits
      for (const sq of this.game.squirrels) {
        if (!sq.data.isAlive || sq.data.id === source.data.id) continue;
        const sdx = px - sq.data.position.x;
        const sdy = py - sq.data.position.y;
        if (sdx * sdx + sdy * sdy < 20 * 20) {
          hitPos = { x: px, y: py };
          break;
        }
      }
      if (hitPos) break;
    }

    // Draw a brief visual line for the hitscan
    const gfx = new Graphics();
    gfx.moveTo(startPos.x, startPos.y);
    const endPoint = hitPos ?? {
      x: startPos.x + dx * HITSCAN_RANGE,
      y: startPos.y + dy * HITSCAN_RANGE,
    };
    gfx.lineTo(endPoint.x, endPoint.y);
    gfx.stroke({ width: 2, color: 0xffff00, alpha: 0.8 });
    this.container.addChild(gfx);

    // Remove the line after a short time
    setTimeout(() => {
      if (gfx.parent) {
        gfx.parent.removeChild(gfx);
      }
      gfx.destroy();
    }, 150);

    // Apply explosion at hit point if we hit something
    if (hitPos) {
      this.game.applyExplosion(hitPos, weaponId);
    }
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
      const dy = proj.position.y - sq.data.position.y;
      const hitRadius = 16; // approximate squirrel collision radius
      if (dx * dx + dy * dy < hitRadius * hitRadius) {
        return true;
      }
    }
    return false;
  }

  /** Trigger an explosion for a projectile and deactivate it. */
  private explodeProjectile(proj: ProjectileState): void {
    proj.active = false;
    this.game.applyExplosion(proj.position, proj.weaponId);

    // Remove visual
    const gfx = this.graphics.get(proj.id);
    if (gfx) {
      if (gfx.parent) {
        gfx.parent.removeChild(gfx);
      }
      gfx.destroy();
      this.graphics.delete(proj.id);
    }
  }

  /** Deactivate a projectile without explosion (e.g., out of bounds). */
  private deactivateProjectile(proj: ProjectileState): void {
    proj.active = false;

    const gfx = this.graphics.get(proj.id);
    if (gfx) {
      if (gfx.parent) {
        gfx.parent.removeChild(gfx);
      }
      gfx.destroy();
      this.graphics.delete(proj.id);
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
    const weapon = WEAPONS[weaponId];

    switch (weapon.projectileType) {
      case ProjectileType.Ballistic:
        // Bazooka rocket: small red-orange circle
        gfx.circle(0, 0, PROJECTILE_RADIUS);
        gfx.fill({ color: 0xff4500 });
        break;
      case ProjectileType.Lobbed:
        // Grenade: slightly larger dark green circle
        gfx.circle(0, 0, PROJECTILE_RADIUS + 1);
        gfx.fill({ color: 0x2d5a27 });
        break;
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
