import { Graphics, Container } from 'pixi.js';
import { Vec2, WeaponDefinition } from '../types';
import { GRAVITY, SQUIRREL_HEIGHT } from '../constants';

export class AimingSystem {
  private crosshair: Graphics;
  private trajectory: Graphics;
  private powerBar: Graphics;
  private container: Container;

  private _visible = false;

  /** Radius of the crosshair orbit around the squirrel center. */
  private readonly CROSSHAIR_RADIUS = 50;
  /** Number of simulation steps for the trajectory preview. */
  private readonly TRAJECTORY_STEPS = 60;
  /** Time step per trajectory simulation step. */
  private readonly TRAJECTORY_DT = 1;

  constructor(worldContainer: Container) {
    this.container = worldContainer;

    this.crosshair = new Graphics();
    this.trajectory = new Graphics();
    this.powerBar = new Graphics();

    worldContainer.addChild(this.trajectory);
    worldContainer.addChild(this.crosshair);
    worldContainer.addChild(this.powerBar);

    this.crosshair.visible = false;
    this.trajectory.visible = false;
    this.powerBar.visible = false;
  }

  get visible(): boolean {
    return this._visible;
  }

  set visible(v: boolean) {
    this._visible = v;
    this.crosshair.visible = v;
    this.trajectory.visible = v;
    this.powerBar.visible = v;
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

    // Outer ring
    g.circle(x, y, 8);
    g.stroke({ color: 0xff0000, width: 2 });

    // Cross lines
    const size = 12;
    g.moveTo(x - size, y);
    g.lineTo(x + size, y);
    g.stroke({ color: 0xff0000, width: 1.5 });

    g.moveTo(x, y - size);
    g.lineTo(x, y + size);
    g.stroke({ color: 0xff0000, width: 1.5 });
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

    const speed = weapon.projectileSpeed * power;
    let vx = Math.cos(angle) * speed;
    let vy = Math.sin(angle) * speed;
    let px = cx;
    let py = cy;

    const windFactor = weapon.windAffected ? 1 : 0;

    for (let i = 0; i < this.TRAJECTORY_STEPS; i++) {
      // Draw a dot every step
      const alpha = 1 - i / this.TRAJECTORY_STEPS;
      g.circle(px, py, 2);
      g.fill({ color: 0xffffff, alpha: alpha * 0.7 });

      // Advance simulation
      vx += wind.x * windFactor * this.TRAJECTORY_DT;
      vy += GRAVITY * this.TRAJECTORY_DT;
      px += vx * this.TRAJECTORY_DT;
      py += vy * this.TRAJECTORY_DT;
    }
  }

  // ─── Power bar ────────────────────────────────────────────────

  private drawPowerBar(position: Vec2, power: number): void {
    const g = this.powerBar;
    g.clear();

    const barWidth = 40;
    const barHeight = 6;
    const x = position.x - barWidth / 2;
    const y = position.y + 8;

    // Background
    g.rect(x, y, barWidth, barHeight);
    g.fill({ color: 0x333333, alpha: 0.6 });

    // Fill - color from green (low) through yellow to red (max)
    let fillColor: number;
    if (power < 0.4) {
      fillColor = 0x2ecc71;
    } else if (power < 0.75) {
      fillColor = 0xf39c12;
    } else {
      fillColor = 0xe74c3c;
    }

    g.rect(x, y, barWidth * power, barHeight);
    g.fill({ color: fillColor });

    // Border
    g.rect(x, y, barWidth, barHeight);
    g.stroke({ color: 0xffffff, width: 1 });
  }
}
