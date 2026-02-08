import { AIDifficulty, ProjectileType, Vec2, WeaponId } from '../types';
import {
  GRAVITY,
  WEAPONS,
  SQUIRREL_HEIGHT,
  AI_THINK_DELAY,
  AI_AIM_DURATION,
  AI_DIFFICULTY_CONFIG,
  AIDifficultyConfig,
} from '../constants';
import { useGameStore } from '../state/gameStore';
import type { Game } from '../Game';
import type { SquirrelEntity } from '../entities/Squirrel';

enum AIPhase {
  Idle = 'Idle',
  Thinking = 'Thinking',
  Aiming = 'Aiming',
  Firing = 'Firing',
  Done = 'Done',
}

interface AIDecision {
  targetId: string;
  weaponId: WeaponId;
  angle: number;
  power: number;
}

/** Result from simulating a single trajectory. */
interface SimResult {
  /** Distance from impact point to the primary target. */
  distToTarget: number;
  /** Impact position (where projectile hits terrain or squirrel). */
  impactPos: Vec2;
  /** Whether the projectile directly hit a squirrel. */
  directHit: boolean;
}

export class AIController {
  private game: Game;
  private phase = AIPhase.Idle;
  private phaseTimer = 0;
  private decision: AIDecision | null = null;

  // Aiming animation: sweeps from startAngle to decision.angle over AI_AIM_DURATION
  private aimStartAngle = 0;
  private aimStartPower = 0;
  private currentAimAngle = 0;
  private currentAimPower = 0;

  constructor(game: Game) {
    this.game = game;
  }

  /** Returns true if the current team is AI-controlled. */
  isCurrentTeamAI(): boolean {
    const store = useGameStore.getState();
    const teamConfig = store.config.teams[store.turnState.currentTeamIndex];
    return teamConfig?.isAI === true;
  }

  /** Start the AI turn sequence. */
  beginTurn(): void {
    this.phase = AIPhase.Thinking;
    this.phaseTimer = 0;
    this.decision = null;
  }

  /**
   * Per-frame update during AI turn.
   * Returns true when AI has finished its action (fired or done).
   */
  update(dt: number): boolean {
    this.phaseTimer += dt;

    switch (this.phase) {
      case AIPhase.Thinking:
        if (this.phaseTimer >= AI_THINK_DELAY) {
          this.decision = this.makeDecision();
          if (!this.decision) {
            this.phase = AIPhase.Done;
            return true;
          }
          useGameStore.getState().selectWeapon(this.decision.weaponId);
          this.aimStartAngle = this.decision.angle + (Math.random() - 0.5) * 1.2;
          this.aimStartPower = Math.max(0.3, this.decision.power + (Math.random() - 0.5) * 0.4);
          this.currentAimAngle = this.aimStartAngle;
          this.currentAimPower = this.aimStartPower;
          this.phase = AIPhase.Aiming;
          this.phaseTimer = 0;
        }
        return false;

      case AIPhase.Aiming: {
        const t = Math.min(1, this.phaseTimer / AI_AIM_DURATION);
        const ease = 1 - (1 - t) * (1 - t);
        this.currentAimAngle = this.aimStartAngle + (this.decision!.angle - this.aimStartAngle) * ease;
        this.currentAimPower = this.aimStartPower + (this.decision!.power - this.aimStartPower) * ease;
        if (t >= 1) {
          this.phase = AIPhase.Firing;
          this.phaseTimer = 0;
        }
        return false;
      }

      case AIPhase.Firing: {
        const d = this.decision!;
        const store = useGameStore.getState();
        const teamIndex = store.turnState.currentTeamIndex;
        const ammo = store.teamAmmo[teamIndex]?.[d.weaponId] ?? -1;
        if (ammo === 0) {
          this.phase = AIPhase.Done;
          return true;
        }
        if (ammo > 0) store.consumeAmmo(teamIndex, d.weaponId);
        this.game.fireWeapon(d.weaponId, d.angle, Math.max(0.3, d.power));
        store.setTurnState({ hasActed: true, isRetreating: true });
        store.setTurnState({ retreatTimeRemaining: store.config.retreatDuration });
        this.phase = AIPhase.Done;
        return true;
      }

      case AIPhase.Done:
        return true;

      default:
        return false;
    }
  }

  /** Returns current aim state for visualization, or null if not aiming. */
  getAimState(): { angle: number; power: number } | null {
    if (this.phase === AIPhase.Aiming || this.phase === AIPhase.Firing) {
      return { angle: this.currentAimAngle, power: this.currentAimPower };
    }
    return null;
  }

  /** Returns true if the AI is currently in its Thinking phase (for HUD label). */
  isThinking(): boolean {
    return this.phase === AIPhase.Thinking || this.phase === AIPhase.Aiming;
  }

  // ─── Decision Making ────────────────────────────────────────────

  private makeDecision(): AIDecision | null {
    const store = useGameStore.getState();
    const teamConfig = store.config.teams[store.turnState.currentTeamIndex];
    const difficulty = teamConfig.aiDifficulty ?? AIDifficulty.Medium;
    const config = AI_DIFFICULTY_CONFIG[difficulty];

    const activeSquirrel = this.game.getActiveSquirrel();
    if (!activeSquirrel) return null;

    const enemies = this.game.squirrels.filter(
      (s) => s.data.isAlive && s.data.teamId !== activeSquirrel.data.teamId,
    );
    if (enemies.length === 0) return null;

    const allies = this.game.squirrels.filter(
      (s) => s.data.isAlive && s.data.teamId === activeSquirrel.data.teamId && s.data.id !== activeSquirrel.data.id,
    );

    // Evaluate viable (weapon, target) pairs and pick the best
    const teamIndex = store.turnState.currentTeamIndex;
    const allAvailable = this.getAvailableWeapons(teamIndex);
    const targets = this.rankTargets(activeSquirrel, enemies, config);

    // Limit weapon evaluation to keep computation reasonable:
    // Easy: 3 weapons, Medium: 5 weapons, Hard: all
    const weaponLimit = config.targetSelectionStrategy === 'random' ? 3
      : config.targetSelectionStrategy === 'lowestHp' ? 5
      : allAvailable.length;
    const available = this.prioritizeWeapons(allAvailable, activeSquirrel, targets[0]).slice(0, weaponLimit);

    let bestScore = -Infinity;
    let bestDecision: AIDecision | null = null;

    for (const target of targets) {
      for (const weaponId of available) {
        const aim = this.calculateAim(activeSquirrel, target, weaponId, config);

        const score = this.scoreWeaponChoice(
          activeSquirrel, target, weaponId, aim, enemies, allies, config,
        );

        if (score > bestScore) {
          bestScore = score;
          bestDecision = {
            targetId: target.data.id,
            weaponId,
            angle: aim.angle,
            power: aim.power,
          };
        }
      }
    }

    return bestDecision;
  }

  // ─── Weapon Availability ────────────────────────────────────────

  private getAvailableWeapons(teamIndex: number): WeaponId[] {
    const store = useGameStore.getState();
    const available: WeaponId[] = [];
    for (const [id] of Object.entries(WEAPONS)) {
      const wid = id as WeaponId;
      if (wid === WeaponId.ClusterBomblet) continue;
      const ammo = store.teamAmmo[teamIndex]?.[wid] ?? -1;
      if (ammo === 0) continue;
      available.push(wid);
    }
    return available.length > 0 ? available : [WeaponId.Bazooka];
  }

  // ─── Weapon Prioritization ───────────────────────────────────────

  /** Quick-sort weapons by likely usefulness to reduce evaluation count for lower difficulties. */
  private prioritizeWeapons(
    available: WeaponId[],
    source: SquirrelEntity,
    primaryTarget: SquirrelEntity,
  ): WeaponId[] {
    const dx = primaryTarget.data.position.x - source.data.position.x;
    const dy = primaryTarget.data.position.y - source.data.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const hasLOS = this.hasLineOfSight(source, primaryTarget);

    return [...available].sort((a, b) => {
      const wa = WEAPONS[a];
      const wb = WEAPONS[b];
      let scoreA = 0, scoreB = 0;

      // Infinite ammo weapons are always safe picks
      if (wa.maxAmmo === -1) scoreA += 10;
      if (wb.maxAmmo === -1) scoreB += 10;

      // Hitscan bonus when we have LOS and are close
      if (hasLOS && dist < 400) {
        if (wa.projectileType === ProjectileType.Hitscan) scoreA += 20;
        if (wb.projectileType === ProjectileType.Hitscan) scoreB += 20;
      }

      // Lobbed bonus when no LOS
      if (!hasLOS) {
        if (wa.projectileType === ProjectileType.Lobbed) scoreA += 15;
        if (wb.projectileType === ProjectileType.Lobbed) scoreB += 15;
      }

      // Higher damage is generally better
      scoreA += wa.baseDamage * 0.1;
      scoreB += wb.baseDamage * 0.1;

      return scoreB - scoreA;
    });
  }

  // ─── Target Ranking ─────────────────────────────────────────────

  /** Return enemies sorted by priority (best first), limited to top 3 to keep sim count reasonable. */
  private rankTargets(
    source: SquirrelEntity,
    enemies: SquirrelEntity[],
    config: AIDifficultyConfig,
  ): SquirrelEntity[] {
    if (config.targetSelectionStrategy === 'random') {
      // Easy: just pick one random target
      return [enemies[Math.floor(Math.random() * enemies.length)]];
    }

    const scored = enemies.map((enemy) => {
      const dx = enemy.data.position.x - source.data.position.x;
      const dy = enemy.data.position.y - source.data.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const hpScore = (100 - enemy.data.hp) * 2;
      const distScore = -dist * 0.1;
      const losBonus = this.hasLineOfSight(source, enemy) ? 50 : 0;
      // Bonus for enemies near water (knockback kill potential)
      const store = useGameStore.getState();
      const waterProximity = Math.max(0, 1 - (store.config.waterLevel - enemy.data.position.y) / 100);
      const waterScore = waterProximity * 40;
      return { enemy, score: hpScore + distScore + losBonus + waterScore };
    });

    scored.sort((a, b) => b.score - a.score);
    // For medium: top 2, for hard: top 3
    const limit = config.targetSelectionStrategy === 'optimal' ? 3 : 2;
    return scored.slice(0, limit).map((s) => s.enemy);
  }

  // ─── Weapon Scoring ─────────────────────────────────────────────

  /**
   * Score a (weapon, target, aim) combination considering:
   * - Damage efficiency (base damage vs target HP, avoid overkill)
   * - Friendly fire risk (blast radius overlap with allies)
   * - Enemy clustering (multi-hit potential)
   * - Knockback-into-water bonus
   * - Accuracy (how close the solver predicts the impact)
   */
  private scoreWeaponChoice(
    source: SquirrelEntity,
    target: SquirrelEntity,
    weaponId: WeaponId,
    aim: { angle: number; power: number },
    enemies: SquirrelEntity[],
    allies: SquirrelEntity[],
    config: AIDifficultyConfig,
  ): number {
    const weapon = WEAPONS[weaponId];
    const store = useGameStore.getState();
    const sx = source.data.position.x;
    const sy = source.data.position.y - SQUIRREL_HEIGHT / 2;
    const tx = target.data.position.x;
    const ty = target.data.position.y - SQUIRREL_HEIGHT / 2;

    // Simulate to find actual impact point
    let impactPos: Vec2;
    let impactDist: number;

    if (weapon.projectileType === ProjectileType.Hitscan) {
      const hsim = this.simulateHitscan(sx, sy, tx, ty, aim.angle, weaponId);
      impactPos = hsim.impactPos;
      impactDist = hsim.distToTarget;
    } else {
      const wind = store.turnState.windVector;
      const effectiveWind: Vec2 = { x: wind.x * config.windCompensation, y: 0 };
      const windFactor = weapon.windAffected ? 1 : 0;
      const sim = this.simulateTrajectory(
        sx, sy, tx, ty, aim.angle, aim.power,
        weapon, effectiveWind, windFactor,
        store.config.waterLevel, store.config.mapWidth,
      );
      impactPos = sim.impactPos;
      impactDist = sim.distToTarget;
    }

    let score = 0;

    // 1. Accuracy score (most important) — closer impact = higher score
    if (impactDist === Infinity) return -1000; // can't hit anything
    const accuracyScore = Math.max(0, 100 - impactDist);
    score += accuracyScore * 2;

    // 2. Damage efficiency — prefer weapons that deal appropriate damage
    // Hitscan weapons have 0 blast radius but deal damage on direct hit
    const effectiveDmg = weapon.projectileType === ProjectileType.Hitscan
      ? (impactDist === 0 ? weapon.baseDamage : 0)
      : (impactDist < weapon.blastRadius ? weapon.baseDamage : 0);
    if (effectiveDmg > 0) {
      // Bonus for being able to kill the target
      if (effectiveDmg >= target.data.hp) {
        score += 80; // kill shot bonus
      }
      // Penalty for massive overkill on low-HP targets (wasting powerful ammo)
      const overkill = Math.max(0, effectiveDmg - target.data.hp);
      score -= overkill * 0.3;
    }

    // 3. Friendly fire penalty — check if blast would hit allies
    if (weapon.blastRadius > 0) {
      for (const ally of allies) {
        const adx = impactPos.x - ally.data.position.x;
        const ady = impactPos.y - (ally.data.position.y - SQUIRREL_HEIGHT / 2);
        const allyDist = Math.sqrt(adx * adx + ady * ady);
        if (allyDist < weapon.blastRadius) {
          // Heavy penalty proportional to how close the ally is to the blast center
          const overlap = 1 - (allyDist / weapon.blastRadius);
          score -= 150 * overlap;
        }
      }

      // Self-damage check
      const selfDx = impactPos.x - sx;
      const selfDy = impactPos.y - sy;
      const selfDist = Math.sqrt(selfDx * selfDx + selfDy * selfDy);
      if (selfDist < weapon.blastRadius) {
        const overlap = 1 - (selfDist / weapon.blastRadius);
        score -= 200 * overlap;
      }
    }

    // 4. Enemy clustering bonus — extra enemies in blast radius
    if (weapon.blastRadius > 0) {
      for (const enemy of enemies) {
        if (enemy.data.id === target.data.id) continue;
        const edx = impactPos.x - enemy.data.position.x;
        const edy = impactPos.y - (enemy.data.position.y - SQUIRREL_HEIGHT / 2);
        const enemyDist = Math.sqrt(edx * edx + edy * edy);
        if (enemyDist < weapon.blastRadius) {
          score += 40; // bonus per extra enemy hit
        }
      }
    }

    // 5. Knockback-into-water bonus
    if (weapon.knockbackForce > 0 && impactDist < weapon.blastRadius + 20) {
      const waterLevel = store.config.waterLevel;
      const distToWater = waterLevel - target.data.position.y;
      if (distToWater < 80 && distToWater > 0) {
        // Target is near water — knockback might push them in
        const knockbackBonus = (80 - distToWater) * weapon.knockbackForce * 0.3;
        score += knockbackBonus;
      }
    }

    // 6. Ammo conservation — slight preference for infinite-ammo weapons
    const teamIndex = store.turnState.currentTeamIndex;
    const ammo = store.teamAmmo[teamIndex]?.[weaponId] ?? -1;
    if (ammo === 1) {
      score -= 15; // last use of a limited weapon, slight reluctance unless it's a good shot
    }
    if (ammo === -1) {
      score += 5; // tiny bonus for infinite ammo
    }

    // 7. Hitscan accuracy bonus for LOS situations
    if (weapon.projectileType === ProjectileType.Hitscan && this.hasLineOfSight(source, target)) {
      score += 30; // reliable hit
    }

    return score;
  }

  // ─── Line of Sight ──────────────────────────────────────────────

  private hasLineOfSight(source: SquirrelEntity, target: SquirrelEntity): boolean {
    const sx = source.data.position.x;
    const sy = source.data.position.y - SQUIRREL_HEIGHT / 2;
    const tx = target.data.position.x;
    const ty = target.data.position.y - SQUIRREL_HEIGHT / 2;
    const dx = tx - sx;
    const dy = ty - sy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const steps = Math.ceil(dist / 8);

    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = Math.round(sx + dx * t);
      const py = Math.round(sy + dy * t);
      if (this.game.terrain.isSolid(px, py)) return false;
    }
    return true;
  }

  // ─── Hitscan Simulation ──────────────────────────────────────────

  /** Carve radius per hitscan weapon (matches ProjectileSystem). */
  private static readonly HITSCAN_CARVE: Partial<Record<WeaponId, number>> = {
    [WeaponId.Shotgun]: 8,
    [WeaponId.SniperRifle]: 12,
    [WeaponId.MachineGun]: 8,
  };

  /**
   * Simulate a hitscan ray from source toward the given angle.
   * Returns the distance from the first thing the ray hits to the target,
   * or Infinity if the ray goes off-map without hitting anything useful.
   * Also indicates if terrain was hit (and how thick it is at that point).
   */
  private simulateHitscan(
    sx: number, sy: number,
    tx: number, ty: number,
    angle: number,
    weaponId: WeaponId,
  ): SimResult {
    const STEP = 3; // matches HITSCAN_STEP in ProjectileSystem
    const maxRange = Math.sqrt(
      this.game.app.screen.width * this.game.app.screen.width +
      this.game.app.screen.height * this.game.app.screen.height,
    ) * 4;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const hitRadius = 22; // matches ProjectileSystem squirrel collision

    for (let dist = 0; dist < maxRange; dist += STEP) {
      const px = sx + dx * dist;
      const py = sy + dy * dist;

      // Check squirrel hit (target specifically)
      const sdx = px - tx;
      const sdy = py - ty;
      if (sdx * sdx + sdy * sdy < hitRadius * hitRadius) {
        return {
          distToTarget: 0,
          impactPos: { x: px, y: py },
          directHit: true,
        };
      }

      // Check terrain hit
      if (this.game.terrain.isSolid(Math.round(px), Math.round(py))) {
        // Terrain blocks the ray — measure how far this is from the target
        const d2x = px - tx;
        const d2y = py - ty;
        const distToTarget = Math.sqrt(d2x * d2x + d2y * d2y);

        // Check terrain thickness: probe further along the ray to see if
        // the terrain is thin enough to carve through productively
        const carveRadius = AIController.HITSCAN_CARVE[weaponId] ?? 0;
        if (carveRadius > 0) {
          const probeDepth = carveRadius * 3; // check 3x carve radius ahead
          let thickness = 0;
          for (let probe = 0; probe < probeDepth; probe += STEP) {
            const probeX = px + dx * probe;
            const probeY = py + dy * probe;
            if (this.game.terrain.isSolid(Math.round(probeX), Math.round(probeY))) {
              thickness += STEP;
            } else {
              break; // found air on the other side
            }
          }
          // If terrain is thin (less than 2x carve radius), it could be
          // strategically useful to shoot through — give partial credit
          if (thickness < carveRadius * 2) {
            return {
              distToTarget: distToTarget * 0.7, // partial discount
              impactPos: { x: px, y: py },
              directHit: false,
            };
          }
        }

        return {
          distToTarget,
          impactPos: { x: px, y: py },
          directHit: false,
        };
      }
    }

    // Ray went off-map
    return {
      distToTarget: Infinity,
      impactPos: { x: sx + dx * maxRange, y: sy + dy * maxRange },
      directHit: false,
    };
  }

  // ─── Aim Calculation ────────────────────────────────────────────

  private calculateAim(
    source: SquirrelEntity,
    target: SquirrelEntity,
    weaponId: WeaponId,
    config: AIDifficultyConfig,
  ): { angle: number; power: number } {
    const weapon = WEAPONS[weaponId];
    const sx = source.data.position.x;
    const sy = source.data.position.y - SQUIRREL_HEIGHT / 2;
    const tx = target.data.position.x;
    const ty = target.data.position.y - SQUIRREL_HEIGHT / 2;

    // Hitscan: direct angle to target + noise
    if (weapon.projectileType === ProjectileType.Hitscan) {
      const directAngle = Math.atan2(ty - sy, tx - sx);
      const noise = (Math.random() - 0.5) * config.aimSpreadRadians;
      return { angle: directAngle + noise, power: 1 };
    }

    // Ballistic/Lobbed: brute-force trajectory solver
    const result = this.solveBallisticAim(sx, sy, tx, ty, weapon, config);

    // Add difficulty noise
    const angleNoise = (Math.random() - 0.5) * config.aimSpreadRadians;
    const powerNoise = (Math.random() - 0.5) * config.powerVariance;

    return {
      angle: result.angle + angleNoise,
      power: Math.max(0.3, Math.min(1, result.power + powerNoise)),
    };
  }

  // ─── Trajectory Simulation ─────────────────────────────────────

  /**
   * Simulate a single trajectory and return impact info.
   * Handles bouncing for lobbed weapons (grenades).
   */
  private simulateTrajectory(
    sx: number, sy: number,
    tx: number, ty: number,
    angle: number, power: number,
    weapon: typeof WEAPONS[WeaponId],
    effectiveWind: Vec2,
    windFactor: number,
    waterLevel: number,
    mapWidth: number,
  ): SimResult {
    const speed = weapon.projectileSpeed * power;
    let vx = Math.cos(angle) * speed;
    let vy = Math.sin(angle) * speed;
    let px = sx;
    let py = sy;

    const SIM_STEPS = 300;
    const SQUIRREL_HIT_RADIUS = 18;
    const isLobbed = weapon.projectileType === ProjectileType.Lobbed;
    let bouncesRemaining = weapon.bounceCount ?? 0;
    let fuseTimer = weapon.fuseDuration ?? Infinity;
    const fuseDt = 1 / 60; // each sim step ≈ 1 frame at 60fps

    const noHit: SimResult = {
      distToTarget: Infinity,
      impactPos: { x: px, y: py },
      directHit: false,
    };

    for (let step = 0; step < SIM_STEPS; step++) {
      const prevX = px;
      const prevY = py;
      vx += effectiveWind.x * windFactor;
      vy += GRAVITY;
      px += vx;
      py += vy;

      // Decrement fuse for lobbed weapons
      if (isLobbed) {
        fuseTimer -= fuseDt;
        if (fuseTimer <= 0) {
          // Fuse expired — explode at current position
          const ddx = px - tx;
          const ddy = py - ty;
          return {
            distToTarget: Math.sqrt(ddx * ddx + ddy * ddy),
            impactPos: { x: px, y: py },
            directHit: false,
          };
        }
      }

      // Out of bounds
      if (py > waterLevel + 100 || px < -200 || px > mapWidth + 200) {
        return noHit;
      }

      // Direct hit on target squirrel
      const ddx = px - tx;
      const ddy = py - ty;
      if (ddx * ddx + ddy * ddy < SQUIRREL_HIT_RADIUS * SQUIRREL_HIT_RADIUS) {
        return {
          distToTarget: 0,
          impactPos: { x: px, y: py },
          directHit: true,
        };
      }

      // Terrain collision — sub-step along the path
      const segDx = px - prevX;
      const segDy = py - prevY;
      const segDist = Math.sqrt(segDx * segDx + segDy * segDy);
      const subSteps = Math.max(1, Math.ceil(segDist / 4));
      let terrainHit = false;
      let hitX = px, hitY = py;

      for (let s = 1; s <= subSteps; s++) {
        const t = s / subSteps;
        const cx = Math.round(prevX + segDx * t);
        const cy = Math.round(prevY + segDy * t);
        if (this.game.terrain.isSolid(cx, cy)) {
          hitX = cx;
          hitY = cy;
          terrainHit = true;
          break;
        }
      }

      if (terrainHit) {
        if (isLobbed && bouncesRemaining > 0) {
          // Bounce: reflect velocity off terrain surface normal
          bouncesRemaining--;
          px = hitX;
          py = hitY;
          const normal = this.estimateSurfaceNormal(hitX, hitY);
          const dot = vx * normal.x + vy * normal.y;
          vx = (vx - 2 * dot * normal.x) * 0.6;
          vy = (vy - 2 * dot * normal.y) * 0.6;
          // Continue simulation after bounce
        } else {
          // Final impact
          const dx2 = hitX - tx;
          const dy2 = hitY - ty;
          return {
            distToTarget: Math.sqrt(dx2 * dx2 + dy2 * dy2),
            impactPos: { x: hitX, y: hitY },
            directHit: false,
          };
        }
      }
    }

    return noHit;
  }

  /** Estimate surface normal at a terrain collision point (matches ProjectileSystem). */
  private estimateSurfaceNormal(px: number, py: number): Vec2 {
    let nx = 0;
    let ny = 0;
    const sampleRadius = 4;

    for (let ox = -sampleRadius; ox <= sampleRadius; ox++) {
      for (let oy = -sampleRadius; oy <= sampleRadius; oy++) {
        if (this.game.terrain.isSolid(Math.round(px + ox), Math.round(py + oy))) {
          nx -= ox;
          ny -= oy;
        }
      }
    }

    const mag = Math.sqrt(nx * nx + ny * ny);
    if (mag === 0) return { x: 0, y: -1 };
    return { x: nx / mag, y: ny / mag };
  }

  // ─── Ballistic Solver ──────────────────────────────────────────

  private solveBallisticAim(
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    weapon: typeof WEAPONS[WeaponId],
    config: AIDifficultyConfig,
  ): { angle: number; power: number } {
    const store = useGameStore.getState();
    const wind = store.turnState.windVector;
    const effectiveWind: Vec2 = {
      x: wind.x * config.windCompensation,
      y: 0,
    };
    const windFactor = weapon.windAffected ? 1 : 0;
    const waterLevel = store.config.waterLevel;
    const mapWidth = store.config.mapWidth;

    const directAngle = Math.atan2(ty - sy, tx - sx);
    let bestAngle = directAngle;
    let bestPower = 0.7;
    let bestDist = Infinity;

    // Phase 1: Coarse search
    const POWER_MIN = 0.3;
    const POWER_MAX = 1.0;

    for (let power = POWER_MIN; power <= POWER_MAX && bestDist > 0; power += 0.1) {
      for (let angleOff = -1.2; angleOff <= 1.2 && bestDist > 0; angleOff += 0.08) {
        const angle = directAngle + angleOff;
        const sim = this.simulateTrajectory(
          sx, sy, tx, ty, angle, power,
          weapon, effectiveWind, windFactor, waterLevel, mapWidth,
        );
        if (sim.distToTarget < bestDist) {
          bestDist = sim.distToTarget;
          bestAngle = angle;
          bestPower = power;
        }
      }
    }

    // Phase 2: Fine-tune around best coarse result (skip if already a direct hit)
    if (bestDist > 0) {
      const savedAngle = bestAngle;
      const savedPower = bestPower;

      for (
        let power = Math.max(POWER_MIN, savedPower - 0.12);
        power <= Math.min(POWER_MAX, savedPower + 0.12) && bestDist > 0;
        power += 0.02
      ) {
        for (let angleOff = -0.15; angleOff <= 0.15 && bestDist > 0; angleOff += 0.01) {
          const angle = savedAngle + angleOff;
          const sim = this.simulateTrajectory(
            sx, sy, tx, ty, angle, power,
            weapon, effectiveWind, windFactor, waterLevel, mapWidth,
          );
          if (sim.distToTarget < bestDist) {
            bestDist = sim.distToTarget;
            bestAngle = angle;
            bestPower = power;
          }
        }
      }
    }

    return { angle: bestAngle, power: bestPower };
  }
}
