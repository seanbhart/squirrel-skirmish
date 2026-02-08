import { WeaponDefinition, DamageEvent, Vec2, Squirrel, GameConfig } from '../types';

/** Duck-typed terrain interface to avoid circular imports. */
interface Terrain {
  isSolid(x: number, y: number): boolean;
}

export class DamageCalculator {
  private config: GameConfig;

  constructor(config: GameConfig) {
    this.config = config;
  }

  /**
   * Calculate damage dealt by an explosion to a single target.
   * Returns null if the target is outside the blast radius.
   */
  calculate(
    weapon: WeaponDefinition,
    explosionPos: Vec2,
    targetPos: Vec2,
    target: Squirrel,
    terrain: Terrain,
  ): DamageEvent | null {
    const dx = targetPos.x - explosionPos.x;
    const dy = targetPos.y - explosionPos.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    // Out of blast radius
    if (weapon.blastRadius <= 0 || distance > weapon.blastRadius) {
      return null;
    }

    // ─── Distance falloff ───────────────────────────────────────
    // Linear from 1.0 at center to 0.1 at blast edge
    const normalizedDist = distance / weapon.blastRadius;
    const distanceFalloff = 1.0 - 0.9 * normalizedDist;

    // ─── Shielding factor ───────────────────────────────────────
    // Raycast from explosion center to target, count solid terrain pixels
    const shieldingFactor = this.calculateShielding(explosionPos, targetPos, terrain);

    // ─── Elevation modifier ─────────────────────────────────────
    // 1.15 if target below explosion, 0.85 if above, 1.0 if same level
    let elevationModifier: number;
    const elevationDiff = targetPos.y - explosionPos.y; // positive = target below
    if (elevationDiff > 5) {
      elevationModifier = 1.15;
    } else if (elevationDiff < -5) {
      elevationModifier = 0.85;
    } else {
      elevationModifier = 1.0;
    }

    // ─── Direct hit bonus ───────────────────────────────────────
    const directHitBonus = distance < 5 ? 1.5 : 1.0;

    // ─── Final damage ───────────────────────────────────────────
    const effectiveDamage =
      weapon.baseDamage *
      distanceFalloff *
      shieldingFactor *
      elevationModifier *
      directHitBonus;

    // ─── Knockback vector ───────────────────────────────────────
    const knockbackVector = this.calculateKnockback(
      explosionPos,
      targetPos,
      distance,
      weapon.knockbackForce,
      weapon.blastRadius,
    );

    return {
      targetId: target.id,
      baseDamage: weapon.baseDamage,
      distanceFalloff,
      shieldingFactor,
      elevationModifier,
      directHitBonus,
      effectiveDamage,
      knockbackVector,
    };
  }

  /**
   * Calculate direct-hit damage for hitscan weapons (shotgun, sniper).
   * No blast radius logic -- applies full damage to the hit target.
   */
  calculateHitscan(
    weapon: WeaponDefinition,
    hitPos: Vec2,
    target: Squirrel,
    direction: Vec2,
  ): DamageEvent {
    // Knockback in the direction of fire
    const mag = Math.sqrt(direction.x * direction.x + direction.y * direction.y);
    const nx = mag > 0 ? direction.x / mag : 0;
    const ny = mag > 0 ? direction.y / mag : 0;
    const kbForce = weapon.knockbackForce;

    return {
      targetId: target.id,
      baseDamage: weapon.baseDamage,
      distanceFalloff: 1.0,
      shieldingFactor: 1.0,
      elevationModifier: 1.0,
      directHitBonus: 1.5,
      effectiveDamage: weapon.baseDamage * 1.5,
      knockbackVector: {
        x: nx * kbForce,
        y: ny * kbForce - kbForce * 0.3,
      },
    };
  }

  /**
   * Raycast from explosion to target. Returns a factor between 0 (fully shielded)
   * and 1 (no terrain between).
   */
  private calculateShielding(
    from: Vec2,
    to: Vec2,
    terrain: Terrain,
  ): number {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < 1) return 1.0; // effectively same position

    const steps = Math.ceil(dist);
    const stepX = dx / steps;
    const stepY = dy / steps;

    let solidCount = 0;

    for (let i = 1; i < steps; i++) {
      const sx = from.x + stepX * i;
      const sy = from.y + stepY * i;
      if (terrain.isSolid(sx, sy)) {
        solidCount++;
      }
    }

    // shieldingFactor: 1.0 = no shielding, 0.0 = fully blocked
    const totalSamples = steps - 1;
    if (totalSamples <= 0) return 1.0;

    const blockRatio = solidCount / totalSamples;
    return Math.max(0, 1.0 - blockRatio);
  }

  /**
   * Calculate knockback direction and magnitude.
   * Direction: from explosion to target.
   * Magnitude: based on weapon knockback force and distance falloff.
   */
  private calculateKnockback(
    explosionPos: Vec2,
    targetPos: Vec2,
    distance: number,
    knockbackForce: number,
    blastRadius: number,
  ): Vec2 {
    if (distance < 0.5) {
      // Direct hit - push straight up
      return { x: 0, y: -knockbackForce };
    }

    const dx = targetPos.x - explosionPos.x;
    const dy = targetPos.y - explosionPos.y;

    // Normalize
    const nx = dx / distance;
    const ny = dy / distance;

    // Magnitude falls off with distance
    const falloff = 1.0 - distance / blastRadius;
    const magnitude = knockbackForce * Math.max(0, falloff);

    return {
      x: nx * magnitude,
      y: ny * magnitude - magnitude * 0.3, // slight upward bias
    };
  }
}
