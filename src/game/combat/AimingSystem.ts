import { Graphics, Container, Text, TextStyle } from 'pixi.js';
import { Vec2, WeaponDefinition, ProjectileType } from '../types';
import { GRAVITY, SQUIRREL_HEIGHT } from '../constants';

export class AimingSystem {
  private crosshair: Graphics;
  private trajectory: Graphics;
  private powerBar: Graphics;
  private powerText: Text;
  private container: Container;

  private _visible = false;

  /** Radius of the crosshair orbit around the squirrel center. */
  private readonly CROSSHAIR_RADIUS = 50;
  /** Number of simulation steps for the trajectory preview. */
  private readonly TRAJECTORY_STEPS = 120;
  /** Time step per trajectory simulation step. */
  private readonly TRAJECTORY_DT = 1;
  /** Maximum length of the hitscan laser sight line. */
  private readonly HITSCAN_RANGE = 800;

  constructor(worldContainer: Container) {
    this.container = worldContainer;

    this.crosshair = new Graphics();
    this.trajectory = new Graphics();
    this.powerBar = new Graphics();

    this.powerText = new Text({
      text: '0%',
      style: new TextStyle({
        fontFamily: 'monospace',
        fontSize: 11,
        fontWeight: 'bold',
        fill: 0xffffff,
        stroke: { color: 0x000000, width: 3 },
        align: 'center',
      }),
    });
    this.powerText.anchor.set(0.5, 1);

    worldContainer.addChild(this.trajectory);
    worldContainer.addChild(this.crosshair);
    worldContainer.addChild(this.powerBar);
    worldContainer.addChild(this.powerText);

    this.crosshair.visible = false;
    this.trajectory.visible = false;
    this.powerBar.visible = false;
    this.powerText.visible = false;
  }

  get visible(): boolean {
    return this._visible;
  }

  set visible(v: boolean) {
    this._visible = v;
    this.crosshair.visible = v;
    this.trajectory.visible = v;
    this.powerBar.visible = v;
    this.powerText.visible = v;
  }

  /**
   * Update all aiming visuals.
   * @param position  Active squirrel feet position (world coords).
   * @param angle     Aim angle in radians.
   * @param power     0-1 power level.
   * @param weapon    Current weapon definition.
   * @param wind      Current wind vector.
   */
  update(
    position: Vec2,
    angle: number,
    power: number,
    weapon: WeaponDefinition,
    wind: Vec2,
  ): void {
    const centerX = position.x;
    const centerY = position.y - SQUIRREL_HEIGHT / 2;

    this.drawCrosshair(centerX, centerY, angle);
    this.drawTrajectory(centerX, centerY, angle, power, weapon, wind);
    this.drawPowerBar(position, power);
  }

  // ─── Crosshair ────────────────────────────────────────────────

  private drawCrosshair(cx: number, cy: number, angle: number): void {
    const g = this.crosshair;
    g.clear();

    const x = cx + Math.cos(angle) * this.CROSSHAIR_RADIUS;
    const y = cy + Math.sin(angle) * this.CROSSHAIR_RADIUS;
    const radius = 12;
    const lineLen = 16;

    // Outer ring
    g.circle(x, y, radius);
    g.stroke({ color: 0xffffff, width: 2.5, alpha: 0.9 });

    // Cross lines
    g.moveTo(x - lineLen, y);
    g.lineTo(x + lineLen, y);
    g.stroke({ color: 0xffffff, width: 2, alpha: 0.9 });

    g.moveTo(x, y - lineLen);
    g.lineTo(x, y + lineLen);
    g.stroke({ color: 0xffffff, width: 2, alpha: 0.9 });

    // Center dot
    g.circle(x, y, 2.5);
    g.fill({ color: 0xffff00, alpha: 1 });
  }

  // ─── Trajectory preview ───────────────────────────────────────

  private drawTrajectory(
    cx: number,
    cy: number,
    angle: number,
    power: number,
    weapon: WeaponDefinition,
    wind: Vec2,
  ): void {
    const g = this.trajectory;
    g.clear();

    if (power < 0.01) return;

    // Hitscan weapons get a straight laser sight
    if (weapon.projectileType === ProjectileType.Hitscan) {
      this.drawHitscanLine(g, cx, cy, angle);
      return;
    }

    const speed = weapon.projectileSpeed * power;
    let vx = Math.cos(angle) * speed;
    let vy = Math.sin(angle) * speed;
    let px = cx;
    let py = cy;

    const windFactor = weapon.windAffected ? 1 : 0;

    let lastX = px;
    let lastY = py;

    for (let i = 0; i < this.TRAJECTORY_STEPS; i++) {
      const t = i / this.TRAJECTORY_STEPS;
      // Alpha fades from 1.0 to 0.3
      const alpha = 1.0 - t * 0.7;
      // Color gradient: yellow (0xFFDD00) to orange-red (0xFF4400)
      const r = 0xff;
      const gChannel = Math.round(0xdd * (1 - t) + 0x44 * t);
      const b = 0x00;
      const color = (r << 16) | (gChannel << 8) | b;

      // Connecting line from previous dot
      if (i > 0) {
        g.moveTo(lastX, lastY);
        g.lineTo(px, py);
        g.stroke({ color, width: 1.5, alpha: alpha * 0.6 });
      }

      // Glow behind dot
      g.circle(px, py, 6);
      g.fill({ color, alpha: alpha * 0.15 });

      // Main dot
      g.circle(px, py, 3);
      g.fill({ color, alpha });

      lastX = px;
      lastY = py;

      // Advance simulation
      vx += wind.x * windFactor * this.TRAJECTORY_DT;
      vy += GRAVITY * this.TRAJECTORY_DT;
      px += vx * this.TRAJECTORY_DT;
      py += vy * this.TRAJECTORY_DT;
    }

    // Impact X marker at last position
    this.drawImpactMarker(g, lastX, lastY);
  }

  private drawHitscanLine(
    g: Graphics,
    cx: number,
    cy: number,
    angle: number,
  ): void {
    const endX = cx + Math.cos(angle) * this.HITSCAN_RANGE;
    const endY = cy + Math.sin(angle) * this.HITSCAN_RANGE;

    // Glow line
    g.moveTo(cx, cy);
    g.lineTo(endX, endY);
    g.stroke({ color: 0xff3333, width: 4, alpha: 0.2 });

    // Core laser line
    g.moveTo(cx, cy);
    g.lineTo(endX, endY);
    g.stroke({ color: 0xff4444, width: 1.5, alpha: 0.8 });
  }

  private drawImpactMarker(g: Graphics, x: number, y: number): void {
    const size = 6;
    // Draw an X
    g.moveTo(x - size, y - size);
    g.lineTo(x + size, y + size);
    g.stroke({ color: 0xff4400, width: 2.5, alpha: 0.8 });

    g.moveTo(x + size, y - size);
    g.lineTo(x - size, y + size);
    g.stroke({ color: 0xff4400, width: 2.5, alpha: 0.8 });
  }

  // ─── Power bar ────────────────────────────────────────────────

  private drawPowerBar(position: Vec2, power: number): void {
    const g = this.powerBar;
    g.clear();

    const barWidth = 50;
    const barHeight = 8;
    const x = position.x - barWidth / 2;
    const y = position.y + 10;

    // Background
    g.rect(x, y, barWidth, barHeight);
    g.fill({ color: 0x222222, alpha: 0.7 });

    // Fill - color from green (low) through yellow to red (max)
    let fillColor: number;
    if (power < 0.4) {
      fillColor = 0x2ecc71;
    } else if (power < 0.75) {
      fillColor = 0xf39c12;
    } else {
      fillColor = 0xe74c3c;
    }

    if (power > 0.01) {
      g.rect(x, y, barWidth * power, barHeight);
      g.fill({ color: fillColor });
    }

    // Tick marks at 25%, 50%, 75%
    for (const pct of [0.25, 0.5, 0.75]) {
      const tx = x + barWidth * pct;
      g.moveTo(tx, y);
      g.lineTo(tx, y + barHeight);
      g.stroke({ color: 0xffffff, width: 1, alpha: 0.4 });
    }

    // Border
    g.rect(x, y, barWidth, barHeight);
    g.stroke({ color: 0xffffff, width: 1, alpha: 0.8 });

    // Power percentage text above bar
    const pct = Math.round(power * 100);
    this.powerText.text = `${pct}%`;
    this.powerText.x = position.x;
    this.powerText.y = y - 2;
  }
}
