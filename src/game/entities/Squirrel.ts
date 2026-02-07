import { Graphics, Container, Text, TextStyle } from 'pixi.js';
import { Squirrel, DamageEvent, Vec2 } from '../types';
import {
  SQUIRREL_WIDTH,
  SQUIRREL_HEIGHT,
  SQUIRREL_MOVE_SPEED,
  SQUIRREL_JUMP_FORCE,
  GRAVITY,
} from '../constants';
import { InputManager } from '../systems/InputManager';

/** Interface for the terrain dependency (duck-typed to avoid circular imports). */
interface Terrain {
  isSolid(x: number, y: number): boolean;
  findSurfaceY(x: number): number;
}

export class SquirrelEntity {
  public data: Squirrel;
  public color: number;

  /** World-space position shortcut (alias to data.position). */
  get position(): Vec2 {
    return this.data.position;
  }

  private gfx: Graphics;
  private nameLabel: Text;
  private healthBar: Graphics;
  private container: Container;

  // Physics helpers
  private onGround = false;
  private fallDistance = 0;

  // Knockback state
  private knockbackVelocity: Vec2 = { x: 0, y: 0 };

  // Damage number display
  private damageTexts: { text: Text; timer: number }[] = [];

  constructor(data: Squirrel, color: number, container: Container) {
    this.data = data;
    this.color = color;
    this.container = container;

    // --- Body graphics ---
    this.gfx = new Graphics();
    this.drawBody();
    container.addChild(this.gfx);

    // --- Health bar ---
    this.healthBar = new Graphics();
    container.addChild(this.healthBar);

    // --- Name label ---
    this.nameLabel = new Text({
      text: data.name,
      style: new TextStyle({
        fontSize: 11,
        fill: 0xffffff,
        fontFamily: 'Arial',
        stroke: { color: 0x000000, width: 2 },
      }),
    });
    this.nameLabel.anchor.set(0.5, 1);
    container.addChild(this.nameLabel);

    this.syncGraphics();
  }

  // ─── Rendering ────────────────────────────────────────────────

  private drawBody(): void {
    const g = this.gfx;
    g.clear();

    // Body rectangle
    g.rect(-SQUIRREL_WIDTH / 2, -SQUIRREL_HEIGHT, SQUIRREL_WIDTH, SQUIRREL_HEIGHT);
    g.fill({ color: this.color });
    g.stroke({ color: 0x000000, width: 1 });

    // Eyes
    const eyeOffsetX = this.data.facing === 'right' ? 5 : -5;
    g.circle(eyeOffsetX - 3, -SQUIRREL_HEIGHT + 10, 3);
    g.fill({ color: 0xffffff });
    g.circle(eyeOffsetX + 3, -SQUIRREL_HEIGHT + 10, 3);
    g.fill({ color: 0xffffff });

    // Pupils
    const pupilShift = this.data.facing === 'right' ? 1 : -1;
    g.circle(eyeOffsetX - 3 + pupilShift, -SQUIRREL_HEIGHT + 10, 1.5);
    g.fill({ color: 0x000000 });
    g.circle(eyeOffsetX + 3 + pupilShift, -SQUIRREL_HEIGHT + 10, 1.5);
    g.fill({ color: 0x000000 });

    // Tail (a simple curved shape behind the body)
    const tailDir = this.data.facing === 'right' ? -1 : 1;
    g.moveTo(tailDir * SQUIRREL_WIDTH / 2, -SQUIRREL_HEIGHT * 0.3);
    g.bezierCurveTo(
      tailDir * (SQUIRREL_WIDTH / 2 + 12), -SQUIRREL_HEIGHT * 0.6,
      tailDir * (SQUIRREL_WIDTH / 2 + 14), -SQUIRREL_HEIGHT * 1.1,
      tailDir * (SQUIRREL_WIDTH / 2 + 4), -SQUIRREL_HEIGHT * 1.0,
    );
    g.stroke({ color: this.color, width: 4 });
  }

  private drawHealthBar(): void {
    const g = this.healthBar;
    g.clear();

    const barWidth = 30;
    const barHeight = 4;
    const fraction = this.data.hp / this.data.maxHp;

    // Background
    g.rect(-barWidth / 2, 0, barWidth, barHeight);
    g.fill({ color: 0x333333 });

    // Foreground - color gradient from green to yellow to red
    let barColor: number;
    if (fraction > 0.6) {
      barColor = 0x2ecc71; // green
    } else if (fraction > 0.3) {
      barColor = 0xf1c40f; // yellow
    } else {
      barColor = 0xe74c3c; // red
    }

    g.rect(-barWidth / 2, 0, barWidth * Math.max(0, fraction), barHeight);
    g.fill({ color: barColor });

    // Border
    g.rect(-barWidth / 2, 0, barWidth, barHeight);
    g.stroke({ color: 0x000000, width: 1 });
  }

  private syncGraphics(): void {
    // Position body at feet position (data.position is at feet)
    this.gfx.x = this.data.position.x;
    this.gfx.y = this.data.position.y;

    // Health bar above squirrel
    this.healthBar.x = this.data.position.x;
    this.healthBar.y = this.data.position.y - SQUIRREL_HEIGHT - 12;
    this.drawHealthBar();

    // Name label above health bar
    this.nameLabel.x = this.data.position.x;
    this.nameLabel.y = this.data.position.y - SQUIRREL_HEIGHT - 14;

    // Visibility
    const alive = this.data.isAlive;
    this.gfx.visible = alive;
    this.healthBar.visible = alive;
    this.nameLabel.visible = alive;
  }

  // ─── Update loop ──────────────────────────────────────────────

  update(dt: number, terrain: Terrain, input: InputManager, isActive: boolean): void {
    if (!this.data.isAlive) return;

    // Movement input (only active squirrel receives input)
    if (isActive) {
      this.handleMovement(input, terrain);
    }

    // Apply gravity
    this.applyGravity(dt, terrain);

    // Apply knockback
    this.applyKnockback(dt, terrain);

    // Snap to terrain surface
    this.snapToSurface(terrain);

    // Update damage text timers
    this.updateDamageTexts(dt);

    // Redraw if facing changed
    this.drawBody();
    this.syncGraphics();
  }

  private handleMovement(input: InputManager, terrain: Terrain): void {
    const state = input.state;

    if (state.left) {
      this.data.facing = 'left';
      this.tryMove(-SQUIRREL_MOVE_SPEED, terrain);
    }
    if (state.right) {
      this.data.facing = 'right';
      this.tryMove(SQUIRREL_MOVE_SPEED, terrain);
    }
    if (state.jump && this.onGround) {
      this.data.velocity.y = SQUIRREL_JUMP_FORCE;
      this.onGround = false;
    }
  }

  private tryMove(dx: number, terrain: Terrain): void {
    const newX = this.data.position.x + dx;

    // Check for wall collision at middle height
    const checkY = this.data.position.y - SQUIRREL_HEIGHT / 2;
    if (terrain.isSolid(newX + (dx > 0 ? SQUIRREL_WIDTH / 2 : -SQUIRREL_WIDTH / 2), checkY)) {
      return; // blocked by wall
    }

    this.data.position.x = newX;

    // Walk up / down slopes: scan for surface near feet
    const surfaceY = this.findFeetSurface(newX, terrain);
    const diff = surfaceY - this.data.position.y;

    // Allow walking up slopes up to ~12 px per step, and down slopes
    if (diff < 0 && diff > -12) {
      // going uphill
      this.data.position.y = surfaceY;
    } else if (diff > 0 && diff <= 6) {
      // slight downhill snap
      this.data.position.y = surfaceY;
    }
  }

  private applyGravity(_dt: number, terrain: Terrain): void {
    if (!this.onGround || this.data.velocity.y < 0) {
      this.data.velocity.y += GRAVITY;
      this.data.position.y += this.data.velocity.y;

      if (this.data.velocity.y > 0) {
        this.fallDistance += this.data.velocity.y;
      }

      // Check for landing
      const feetY = this.data.position.y;
      if (terrain.isSolid(this.data.position.x, feetY)) {
        // Snap to surface
        const surface = this.findFeetSurface(this.data.position.x, terrain);
        this.data.position.y = surface;
        this.land();
      }
    } else {
      // On ground - verify still on ground
      if (!terrain.isSolid(this.data.position.x, this.data.position.y + 1)) {
        this.onGround = false;
        this.fallDistance = 0;
      }
    }
  }

  private applyKnockback(_dt: number, terrain: Terrain): void {
    const kb = this.knockbackVelocity;
    if (Math.abs(kb.x) < 0.1 && Math.abs(kb.y) < 0.1) return;

    this.data.position.x += kb.x;
    this.data.position.y += kb.y;

    // Friction / decay
    kb.x *= 0.85;
    kb.y *= 0.85;

    if (Math.abs(kb.x) < 0.1) kb.x = 0;
    if (Math.abs(kb.y) < 0.1) kb.y = 0;

    // Collision check after knockback
    if (terrain.isSolid(this.data.position.x, this.data.position.y)) {
      const surface = this.findFeetSurface(this.data.position.x, terrain);
      this.data.position.y = surface;
    }
  }

  private land(): void {
    // Apply fall damage
    if (this.fallDistance > 50) {
      const damage = Math.min(30, (this.fallDistance - 50) * 0.1);
      this.data.hp = Math.max(0, this.data.hp - Math.round(damage));
      if (this.data.hp <= 0) {
        this.data.isAlive = false;
      }
    }

    this.data.velocity.y = 0;
    this.onGround = true;
    this.fallDistance = 0;
  }

  private snapToSurface(terrain: Terrain): void {
    // Small downward snap if slightly above ground (prevents floating)
    if (this.onGround) {
      for (let dy = 1; dy <= 3; dy++) {
        if (terrain.isSolid(this.data.position.x, this.data.position.y + dy)) {
          this.data.position.y += dy - 1;
          return;
        }
      }
      // No ground below - start falling
      this.onGround = false;
      this.fallDistance = 0;
    }
  }

  private findFeetSurface(x: number, terrain: Terrain): number {
    // Scan upward from current Y to find the surface
    let y = this.data.position.y;
    // First go down to find solid
    for (let dy = 0; dy < 20; dy++) {
      if (terrain.isSolid(x, y + dy)) {
        // Found solid - now scan up to surface
        for (let uy = 0; uy < 20; uy++) {
          if (!terrain.isSolid(x, y + dy - uy - 1)) {
            return y + dy - uy;
          }
        }
        return y + dy;
      }
    }
    return y; // no surface found nearby
  }

  // ─── Damage / Death ───────────────────────────────────────────

  takeDamage(event: DamageEvent): void {
    this.data.hp = Math.max(0, this.data.hp - Math.round(event.effectiveDamage));

    // Apply knockback
    this.knockbackVelocity.x += event.knockbackVector.x;
    this.knockbackVelocity.y += event.knockbackVector.y;
    this.onGround = false;

    // Show floating damage number
    this.showDamageNumber(Math.round(event.effectiveDamage));

    if (this.data.hp <= 0) {
      this.data.isAlive = false;
    }
  }

  drown(): void {
    this.data.hp = 0;
    this.data.isAlive = false;
  }

  private showDamageNumber(amount: number): void {
    const dmgText = new Text({
      text: `-${amount}`,
      style: new TextStyle({
        fontSize: 16,
        fill: 0xff0000,
        fontWeight: 'bold',
        fontFamily: 'Arial',
        stroke: { color: 0x000000, width: 2 },
      }),
    });
    dmgText.anchor.set(0.5, 1);
    dmgText.x = this.data.position.x + (Math.random() - 0.5) * 20;
    dmgText.y = this.data.position.y - SQUIRREL_HEIGHT - 20;
    this.container.addChild(dmgText);
    this.damageTexts.push({ text: dmgText, timer: 1.5 });
  }

  private updateDamageTexts(dt: number): void {
    for (let i = this.damageTexts.length - 1; i >= 0; i--) {
      const entry = this.damageTexts[i];
      entry.timer -= dt;
      entry.text.y -= 30 * dt; // float upward
      entry.text.alpha = Math.max(0, entry.timer / 1.5);

      if (entry.timer <= 0) {
        this.container.removeChild(entry.text);
        entry.text.destroy();
        this.damageTexts.splice(i, 1);
      }
    }
  }
}
