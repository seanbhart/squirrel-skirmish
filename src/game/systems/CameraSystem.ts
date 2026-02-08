import { Container } from 'pixi.js';
import { Vec2 } from '../types';

export class CameraSystem {
  private target: Vec2 | null = null;
  private offset: Vec2 = { x: 0, y: 0 };
  private smoothing = 0.08;
  private shakeIntensity = 0;
  private shakeDuration = 0;
  private shakeTimer = 0;

  constructor(
    private stage: Container,
    private viewportWidth: number,
    private viewportHeight: number,
    private worldWidth: number,
    private worldHeight: number,
  ) {}

  setTarget(position: Vec2): void {
    this.target = position;
  }

  panTo(position: Vec2): void {
    this.target = position;
  }

  shake(intensity: number, durationMs: number): void {
    this.shakeIntensity = intensity;
    this.shakeDuration = durationMs / 1000; // convert ms → seconds (dt is in seconds)
    this.shakeTimer = 0;
  }

  getOffset(): Vec2 {
    return { ...this.offset };
  }

  update(dt: number): void {
    if (this.target) {
      // Desired camera position centers target in viewport
      const desiredX = this.target.x - this.viewportWidth / 2;
      const desiredY = this.target.y - this.viewportHeight / 2;

      // Smooth interpolation
      this.offset.x += (desiredX - this.offset.x) * this.smoothing;
      this.offset.y += (desiredY - this.offset.y) * this.smoothing;
    }

    // Clamp to world bounds; center if viewport exceeds world
    if (this.worldWidth <= this.viewportWidth) {
      this.offset.x = -(this.viewportWidth - this.worldWidth) / 2;
    } else {
      this.offset.x = Math.max(
        0,
        Math.min(this.worldWidth - this.viewportWidth, this.offset.x),
      );
    }
    if (this.worldHeight <= this.viewportHeight) {
      this.offset.y = -(this.viewportHeight - this.worldHeight) / 2;
    } else {
      this.offset.y = Math.max(
        0,
        Math.min(this.worldHeight - this.viewportHeight, this.offset.y),
      );
    }

    // Apply screen shake
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer < this.shakeDuration) {
      this.shakeTimer += dt;
      const progress = this.shakeTimer / this.shakeDuration;
      const fadeOut = 1 - progress;
      shakeX = (Math.random() - 0.5) * 2 * this.shakeIntensity * fadeOut;
      shakeY = (Math.random() - 0.5) * 2 * this.shakeIntensity * fadeOut;
    }

    // Apply to stage
    this.stage.x = -this.offset.x + shakeX;
    this.stage.y = -this.offset.y + shakeY;
  }

  worldToScreen(worldPos: Vec2): Vec2 {
    return {
      x: worldPos.x - this.offset.x,
      y: worldPos.y - this.offset.y,
    };
  }

  screenToWorld(screenPos: Vec2): Vec2 {
    return {
      x: screenPos.x + this.offset.x,
      y: screenPos.y + this.offset.y,
    };
  }

  resize(width: number, height: number): void {
    this.viewportWidth = width;
    this.viewportHeight = height;
  }
}
