import { Graphics, Container, Text, TextStyle } from 'pixi.js';
import { Squirrel, DamageEvent, Vec2 } from '../types';
import {
  SQUIRREL_WIDTH,
  SQUIRREL_HEIGHT,
  SQUIRREL_MOVE_SPEED,
  SQUIRREL_JUMP_FORCE,
  GRAVITY,
  FALL_DAMAGE_THRESHOLD,
  FALL_DAMAGE_PER_UNIT,
  FALL_DAMAGE_CAP,
} from '../constants';
import { InputManager } from '../systems/InputManager';

interface Terrain {
  isSolid(x: number, y: number): boolean;
  findSurfaceY(x: number): number;
}

// Color helpers
function darken(color: number, amount: number): number {
  const r = Math.max(0, ((color >> 16) & 0xff) - amount);
  const g = Math.max(0, ((color >> 8) & 0xff) - amount);
  const b = Math.max(0, (color & 0xff) - amount);
  return (r << 16) | (g << 8) | b;
}

function lighten(color: number, amount: number): number {
  const r = Math.min(255, ((color >> 16) & 0xff) + amount);
  const g = Math.min(255, ((color >> 8) & 0xff) + amount);
  const b = Math.min(255, (color & 0xff) + amount);
  return (r << 16) | (g << 8) | b;
}

export class SquirrelEntity {
  public data: Squirrel;
  public color: number;

  get position(): Vec2 {
    return this.data.position;
  }

  private gfx: Graphics;
  private nameLabel: Text;
  private healthBar: Graphics;
  private container: Container;
  private lastFacing: 'left' | 'right' = 'right';
  private lastHp = -1; // track HP changes to avoid redrawing health bar every frame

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
    this.lastFacing = data.facing;

    this.gfx = new Graphics();
    this.drawBody();
    container.addChild(this.gfx);

    this.healthBar = new Graphics();
    container.addChild(this.healthBar);

    this.nameLabel = new Text({
      text: data.name,
      style: new TextStyle({
        fontSize: 10,
        fill: 0x33cc33,
        fontFamily: '"Courier New", monospace',
        fontWeight: 'bold',
        stroke: { color: 0x0a0a0a, width: 3 },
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

    const f = this.data.facing === 'right' ? 1 : -1;

    // --- Color palette (dark 90s military) ---
    const furColor = darken(this.color, 30);
    const furDark = darken(this.color, 60);
    const furLight = darken(this.color, 10);
    const bellyColor = lighten(this.color, 30);
    const outlineColor = darken(this.color, 100);
    const helmetColor = 0x3a3a2a; // olive drab
    const helmetDark = 0x2a2a1a;
    const helmetHighlight = 0x5a5a4a;
    const pawColor = darken(furColor, 20);
    const nosePink = 0x1a0808;
    const earInner = 0x551818;

    // ============================================================
    //  TAIL (drawn first so it sits behind the body)
    //  Big, fluffy, curving upward -- the signature feature.
    //  Starts at lower back, arcs up and curls forward over the head.
    // ============================================================
    const tailBase = f * -5; // attach point on the back
    // Outer edge of tail (the fluffy side, away from body)
    g.moveTo(tailBase, -8);
    g.lineTo(tailBase + f * -4, -12);
    g.lineTo(tailBase + f * -7, -18);
    g.lineTo(tailBase + f * -9, -26);
    g.lineTo(tailBase + f * -8, -32);
    // Top curl -- the tip curves forward
    g.lineTo(tailBase + f * -5, -36);
    g.lineTo(tailBase + f * -2, -38);
    g.lineTo(tailBase + f * 1, -39);
    g.lineTo(tailBase + f * 4, -38);
    // Inner edge (closer to body, less fluffy)
    g.lineTo(tailBase + f * 2, -34);
    g.lineTo(tailBase + f * -1, -28);
    g.lineTo(tailBase + f * -3, -22);
    g.lineTo(tailBase + f * -2, -16);
    g.lineTo(tailBase + f * -1, -10);
    g.closePath();
    g.fill({ color: furLight });
    g.stroke({ color: outlineColor, width: 2 });

    // Tail fluff stripes (dark fur markings for texture)
    g.moveTo(tailBase + f * -6, -20);
    g.lineTo(tailBase + f * -3, -19);
    g.stroke({ color: furDark, width: 1.5 });
    g.moveTo(tailBase + f * -7, -28);
    g.lineTo(tailBase + f * -3, -26);
    g.stroke({ color: furDark, width: 1.5 });
    g.moveTo(tailBase + f * -4, -34);
    g.lineTo(tailBase + f * 0, -33);
    g.stroke({ color: furDark, width: 1.5 });

    // Lighter tuft highlight along the outer fluffy edge
    g.moveTo(tailBase + f * -8, -24);
    g.lineTo(tailBase + f * -9, -28);
    g.lineTo(tailBase + f * -7, -32);
    g.stroke({ color: lighten(furLight, 25), width: 1 });

    // ============================================================
    //  BODY -- compact oval torso (chibi proportions)
    //  Positioned low so legs/paws touch the ground.
    // ============================================================
    const bodyX = f * 1;
    const bodyY = -11;
    const bodyW = 8;
    const bodyH = 7;
    g.ellipse(bodyX, bodyY, bodyW, bodyH);
    g.fill({ color: furColor });
    g.stroke({ color: outlineColor, width: 2 });

    // Belly patch (lighter, slightly offset forward)
    g.ellipse(bodyX + f * 2, bodyY + 1, bodyW * 0.5, bodyH * 0.55);
    g.fill({ color: bellyColor });

    // ============================================================
    //  LEGS / PAWS -- two small blocky feet at the ground
    // ============================================================
    // Back paw (slightly behind)
    g.roundRect(f * -6 - 3, -3.5, 6, 3.5, 1.5);
    g.fill({ color: pawColor });
    g.stroke({ color: outlineColor, width: 1.5 });

    // Front paw (slightly forward)
    g.roundRect(f * 4 - 2, -3.5, 6, 3.5, 1.5);
    g.fill({ color: pawColor });
    g.stroke({ color: outlineColor, width: 1.5 });

    // Tiny claw marks on front paw
    g.moveTo(f * 4 + 0, -0.5);
    g.lineTo(f * 4 + 0, -2);
    g.stroke({ color: outlineColor, width: 0.8 });
    g.moveTo(f * 4 + 2, -0.5);
    g.lineTo(f * 4 + 2, -2);
    g.stroke({ color: outlineColor, width: 0.8 });

    // ============================================================
    //  ARMS -- tiny forward-reaching paws (held at the ready)
    // ============================================================
    // Near arm (visible, slightly in front of body)
    g.moveTo(f * 6, -14);
    g.lineTo(f * 9, -10);
    g.lineTo(f * 10, -8);
    g.stroke({ color: furDark, width: 2.5 });
    // Paw at end of arm
    g.circle(f * 10, -8, 1.5);
    g.fill({ color: pawColor });
    g.stroke({ color: outlineColor, width: 1 });

    // Far arm (peeking behind body)
    g.moveTo(f * -3, -14);
    g.lineTo(f * -5, -10);
    g.stroke({ color: furDark, width: 2 });
    g.circle(f * -5, -10, 1.2);
    g.fill({ color: pawColor });
    g.stroke({ color: outlineColor, width: 1 });

    // ============================================================
    //  HEAD -- large round head (chibi style, ~40% of height)
    //  Centered slightly forward of the body center.
    // ============================================================
    const headX = f * 2;
    const headY2 = -24;
    const headR = 9;

    g.circle(headX, headY2, headR);
    g.fill({ color: furColor });
    g.stroke({ color: outlineColor, width: 2 });

    // Cheek fur tufts (lighter patches)
    g.ellipse(headX + f * 5, headY2 + 3, 3, 2.5);
    g.fill({ color: furLight, alpha: 0.5 });
    g.ellipse(headX - f * 3, headY2 + 3, 2.5, 2);
    g.fill({ color: furLight, alpha: 0.4 });

    // ============================================================
    //  EARS -- pointy, poking up from behind the helmet
    //  Drawn before helmet so they appear behind it.
    // ============================================================
    const earBaseY = headY2 - headR + 3;

    // Back ear (further from viewer)
    const backEarX = headX - f * 5;
    g.moveTo(backEarX - 3, earBaseY + 3);
    g.lineTo(backEarX - 1, earBaseY - 7);
    g.lineTo(backEarX + 3, earBaseY + 2);
    g.closePath();
    g.fill({ color: furColor });
    g.stroke({ color: outlineColor, width: 1.5 });
    // Inner ear
    g.moveTo(backEarX - 1.5, earBaseY + 2);
    g.lineTo(backEarX - 0.5, earBaseY - 4);
    g.lineTo(backEarX + 1.5, earBaseY + 1);
    g.closePath();
    g.fill({ color: earInner });

    // Front ear (closer to viewer)
    const frontEarX = headX + f * 4;
    g.moveTo(frontEarX - 3, earBaseY + 3);
    g.lineTo(frontEarX, earBaseY - 8);
    g.lineTo(frontEarX + 4, earBaseY + 2);
    g.closePath();
    g.fill({ color: furColor });
    g.stroke({ color: outlineColor, width: 1.5 });
    // Inner ear
    g.moveTo(frontEarX - 1.5, earBaseY + 2);
    g.lineTo(frontEarX + 0.5, earBaseY - 5);
    g.lineTo(frontEarX + 2, earBaseY + 1);
    g.closePath();
    g.fill({ color: earInner });

    // ============================================================
    //  HELMET -- angular military helmet sitting on top of head
    //  Olive drab with a subtle bevel highlight.
    // ============================================================
    const helmetY = headY2 - headR + 2;

    // Main helmet dome
    g.moveTo(headX - 10, helmetY + 5);
    g.lineTo(headX - 9, helmetY + 1);
    g.lineTo(headX - 6, helmetY - 2);
    g.lineTo(headX - 2, helmetY - 4);
    g.lineTo(headX + 2, helmetY - 4);
    g.lineTo(headX + 7, helmetY - 2);
    g.lineTo(headX + 10, helmetY + 1);
    g.lineTo(headX + 11, helmetY + 5);
    g.closePath();
    g.fill({ color: helmetColor });
    g.stroke({ color: outlineColor, width: 1.5 });

    // Helmet brim (front lip, extends forward)
    g.moveTo(headX + f * 11, helmetY + 5);
    g.lineTo(headX + f * 13, helmetY + 5.5);
    g.lineTo(headX + f * 12, helmetY + 3);
    g.lineTo(headX + f * 10, helmetY + 1);
    g.stroke({ color: helmetDark, width: 1.5 });

    // Helmet top highlight (beveled edge)
    g.moveTo(headX - 5, helmetY - 3);
    g.lineTo(headX + 1, helmetY - 3.5);
    g.lineTo(headX + 6, helmetY - 2);
    g.stroke({ color: helmetHighlight, width: 1 });

    // Helmet band / strap detail
    g.moveTo(headX - 9, helmetY + 3);
    g.lineTo(headX + 10, helmetY + 3);
    g.stroke({ color: helmetDark, width: 1 });

    // ============================================================
    //  SNOUT -- small protruding muzzle on the facing side
    // ============================================================
    const snoutX = headX + f * 7;
    const snoutY = headY2 + 2;

    g.ellipse(snoutX, snoutY, 3.5, 2.5);
    g.fill({ color: furLight });
    g.stroke({ color: outlineColor, width: 1.5 });

    // Nose (dark, slightly shiny)
    g.ellipse(snoutX + f * 2, snoutY - 0.5, 1.8, 1.3);
    g.fill({ color: nosePink });
    g.stroke({ color: 0x000000, width: 0.8 });
    // Nose highlight
    g.rect(snoutX + f * 1.5, snoutY - 1.5, 1, 0.8);
    g.fill({ color: 0x333333 });

    // Mouth -- grim determined line
    g.moveTo(snoutX - f * 1, snoutY + 2);
    g.lineTo(snoutX + f * 1.5, snoutY + 2.5);
    g.stroke({ color: 0x111111, width: 1 });

    // Tiny front teeth (two little squares, peeking out)
    g.rect(snoutX - 0.5, snoutY + 1.5, 1.2, 1.2);
    g.fill({ color: 0xddddcc });
    g.rect(snoutX + 0.8, snoutY + 1.5, 1.2, 1.2);
    g.fill({ color: 0xddddcc });

    // ============================================================
    //  EYES -- large, expressive, determined/fierce
    //  Positioned on the head, angled inward for an intense look.
    // ============================================================
    // Near eye (facing side, larger / more visible)
    const nearEyeX = headX + f * 5;
    const nearEyeY = headY2 - 1;

    // Eye white (slightly angular shape for aggression)
    g.moveTo(nearEyeX - 3.5, nearEyeY - 0.5);
    g.lineTo(nearEyeX - 1, nearEyeY - 3);
    g.lineTo(nearEyeX + 3, nearEyeY - 2.5);
    g.lineTo(nearEyeX + 3.5, nearEyeY + 1);
    g.lineTo(nearEyeX + 1, nearEyeY + 2.5);
    g.lineTo(nearEyeX - 3, nearEyeY + 1.5);
    g.closePath();
    g.fill({ color: 0xddddc8 });
    g.stroke({ color: 0x000000, width: 1.2 });

    // Pupil (large, dark, with slight forward bias)
    g.circle(nearEyeX + f * 0.8, nearEyeY, 1.8);
    g.fill({ color: 0x0a0a0a });

    // Terminal-green glint
    g.rect(nearEyeX + f * 0.2, nearEyeY - 1.2, 1, 1);
    g.fill({ color: 0x33cc33 });

    // Far eye (away from facing direction, smaller due to perspective)
    const farEyeX = headX - f * 2;
    const farEyeY = headY2 - 0.5;

    g.moveTo(farEyeX - 2.5, farEyeY);
    g.lineTo(farEyeX - 0.5, farEyeY - 2.5);
    g.lineTo(farEyeX + 2.5, farEyeY - 2);
    g.lineTo(farEyeX + 2.5, farEyeY + 1);
    g.lineTo(farEyeX + 0.5, farEyeY + 2);
    g.lineTo(farEyeX - 2, farEyeY + 1);
    g.closePath();
    g.fill({ color: 0xddddc8 });
    g.stroke({ color: 0x000000, width: 1.2 });

    // Pupil
    g.circle(farEyeX + f * 0.5, farEyeY, 1.4);
    g.fill({ color: 0x0a0a0a });

    // Terminal-green glint
    g.rect(farEyeX, farEyeY - 1, 0.8, 0.8);
    g.fill({ color: 0x33cc33 });

    // === Angry brow (V-shaped, fierce) ===
    // Brow over near eye -- angled down toward center for anger
    g.moveTo(nearEyeX - 4, nearEyeY - 3);
    g.lineTo(nearEyeX + 2, nearEyeY - 4.5);
    g.stroke({ color: outlineColor, width: 2 });

    // Brow over far eye
    g.moveTo(farEyeX - 2, nearEyeY - 3.5);
    g.lineTo(farEyeX + 3, nearEyeY - 2.5);
    g.stroke({ color: outlineColor, width: 1.8 });

    // ============================================================
    //  WHISKERS -- tiny lines extending from the snout
    // ============================================================
    const whiskerX = snoutX + f * 1;
    const whiskerY = snoutY + 0.5;
    // Upper whisker
    g.moveTo(whiskerX, whiskerY - 1);
    g.lineTo(whiskerX + f * 5, whiskerY - 2.5);
    g.stroke({ color: 0x999988, width: 0.6 });
    // Lower whisker
    g.moveTo(whiskerX, whiskerY + 0.5);
    g.lineTo(whiskerX + f * 5, whiskerY + 0.5);
    g.stroke({ color: 0x999988, width: 0.6 });
  }

  private drawHealthBar(): void {
    const g = this.healthBar;
    g.clear();

    const barWidth = 32;
    const barHeight = 5;
    const fraction = this.data.hp / this.data.maxHp;

    // Dark inset background (beveled look)
    // Outer border - light top/left, dark bottom/right for bevel
    g.rect(-barWidth / 2 - 1, -1, barWidth + 2, barHeight + 2);
    g.fill({ color: 0x111111 });

    // Inner dark background
    g.rect(-barWidth / 2, 0, barWidth, barHeight);
    g.fill({ color: 0x0a0a0a });

    // Terminal-style color scheme
    let barColor: number;
    if (fraction > 0.6) {
      barColor = 0x33cc33; // terminal green
    } else if (fraction > 0.3) {
      barColor = 0xccaa00; // amber/gold warning
    } else {
      barColor = 0xcc3333; // danger red
    }

    // Segmented fill - draw as discrete blocks for retro feel
    const segments = 8;
    const filledSegments = Math.ceil(segments * Math.max(0, fraction));
    const segWidth = (barWidth - 2) / segments;
    for (let i = 0; i < filledSegments; i++) {
      const sx = -barWidth / 2 + 1 + i * segWidth;
      g.rect(sx, 1, segWidth - 1, barHeight - 2);
      g.fill({ color: barColor });
    }

    // Scanline effect - thin dark line across middle
    g.rect(-barWidth / 2, Math.floor(barHeight / 2), barWidth, 1);
    g.fill({ color: 0x000000, alpha: 0.3 });

    // Beveled border - top/left lighter, bottom/right darker
    g.moveTo(-barWidth / 2 - 1, barHeight + 1);
    g.lineTo(-barWidth / 2 - 1, -1);
    g.lineTo(barWidth / 2 + 1, -1);
    g.stroke({ color: 0x555555, width: 1 });

    g.moveTo(barWidth / 2 + 1, -1);
    g.lineTo(barWidth / 2 + 1, barHeight + 1);
    g.lineTo(-barWidth / 2 - 1, barHeight + 1);
    g.stroke({ color: 0x111111, width: 1 });
  }

  private syncGraphics(): void {
    this.gfx.x = this.data.position.x;
    this.gfx.y = this.data.position.y;

    this.healthBar.x = this.data.position.x;
    this.healthBar.y = this.data.position.y - SQUIRREL_HEIGHT - 12;
    if (this.data.hp !== this.lastHp) {
      this.lastHp = this.data.hp;
      this.drawHealthBar();
    }

    this.nameLabel.x = this.data.position.x;
    this.nameLabel.y = this.data.position.y - SQUIRREL_HEIGHT - 14;

    const alive = this.data.isAlive;
    this.gfx.visible = alive;
    this.healthBar.visible = alive;
    this.nameLabel.visible = alive;
  }

  // ─── Update loop ──────────────────────────────────────────────

  update(dt: number, terrain: Terrain, input: InputManager, isActive: boolean): void {
    if (!this.data.isAlive) {
      this.syncGraphics();
      this.updateDamageTexts(dt);
      return;
    }

    if (isActive) {
      this.handleMovement(input, terrain);
    }

    this.applyGravity(dt, terrain);
    this.applyKnockback(dt, terrain);
    this.snapToSurface(terrain);
    this.updateDamageTexts(dt);

    // Only redraw when facing changes (expensive per frame otherwise)
    if (this.data.facing !== this.lastFacing) {
      this.lastFacing = this.data.facing;
      this.drawBody();
    }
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

    const checkY = this.data.position.y - SQUIRREL_HEIGHT / 2;
    if (terrain.isSolid(newX + (dx > 0 ? SQUIRREL_WIDTH / 2 : -SQUIRREL_WIDTH / 2), checkY)) {
      return;
    }

    this.data.position.x = newX;

    const surfaceY = this.findFeetSurface(newX, terrain);
    const diff = surfaceY - this.data.position.y;

    if (diff < 0 && diff > -12) {
      this.data.position.y = surfaceY;
    } else if (diff > 0 && diff <= 6) {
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

      const feetY = this.data.position.y;
      if (terrain.isSolid(this.data.position.x, feetY)) {
        const surface = this.findFeetSurface(this.data.position.x, terrain);
        this.data.position.y = surface;
        this.land();
      }
    } else {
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

    kb.x *= 0.85;
    kb.y *= 0.85;

    if (Math.abs(kb.x) < 0.1) kb.x = 0;
    if (Math.abs(kb.y) < 0.1) kb.y = 0;

    if (terrain.isSolid(this.data.position.x, this.data.position.y)) {
      const surface = this.findFeetSurface(this.data.position.x, terrain);
      this.data.position.y = surface;
    }
  }

  private land(): void {
    if (this.fallDistance > FALL_DAMAGE_THRESHOLD) {
      const damage = Math.round(
        Math.min(FALL_DAMAGE_CAP, (this.fallDistance - FALL_DAMAGE_THRESHOLD) * FALL_DAMAGE_PER_UNIT),
      );
      if (damage > 0) {
        this.data.hp = Math.max(0, this.data.hp - damage);
        this.showDamageNumber(damage);
        if (this.data.hp <= 0) {
          this.data.isAlive = false;
        }
      }
    }

    this.data.velocity.y = 0;
    this.onGround = true;
    this.fallDistance = 0;
  }

  private snapToSurface(terrain: Terrain): void {
    if (this.onGround) {
      for (let dy = 1; dy <= 3; dy++) {
        if (terrain.isSolid(this.data.position.x, this.data.position.y + dy)) {
          this.data.position.y += dy - 1;
          return;
        }
      }
      this.onGround = false;
      this.fallDistance = 0;
    }
  }

  private findFeetSurface(x: number, terrain: Terrain): number {
    let y = this.data.position.y;
    for (let dy = 0; dy < 20; dy++) {
      if (terrain.isSolid(x, y + dy)) {
        for (let uy = 0; uy < 20; uy++) {
          if (!terrain.isSolid(x, y + dy - uy - 1)) {
            return y + dy - uy;
          }
        }
        return y + dy;
      }
    }
    return y;
  }

  // ─── Damage / Death ───────────────────────────────────────────

  takeDamage(event: DamageEvent): void {
    this.data.hp = Math.max(0, this.data.hp - Math.round(event.effectiveDamage));

    this.knockbackVelocity.x += event.knockbackVector.x;
    this.knockbackVelocity.y += event.knockbackVector.y;
    this.onGround = false;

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
        fill: 0xd4820a,
        fontWeight: 'bold',
        fontFamily: '"Courier New", monospace',
        stroke: { color: 0x0a0a0a, width: 3 },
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
      entry.text.y -= 30 * dt;
      entry.text.alpha = Math.max(0, entry.timer / 1.5);

      if (entry.timer <= 0) {
        this.container.removeChild(entry.text);
        entry.text.destroy();
        this.damageTexts.splice(i, 1);
      }
    }
  }
}
