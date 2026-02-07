import { Vec2 } from '../types';
import { MAX_WIND_STRENGTH } from '../constants';

export class WindSystem {
  private wind: Vec2 = { x: 0, y: 0 };

  constructor() {
    this.randomize();
  }

  /** Generate a new random wind vector. Called between turns. */
  randomize(): void {
    // Wind is horizontal only (no vertical component)
    // Range: -MAX_WIND_STRENGTH to +MAX_WIND_STRENGTH
    const strength = (Math.random() * 2 - 1) * MAX_WIND_STRENGTH;
    this.wind = { x: strength, y: 0 };
  }

  /** Get the current wind vector. */
  getWind(): Vec2 {
    return { x: this.wind.x, y: this.wind.y };
  }

  /** Get wind strength normalized to 0..1. */
  getWindStrength(): number {
    return Math.abs(this.wind.x) / MAX_WIND_STRENGTH;
  }

  /** Get wind direction as an angle in radians. */
  getWindDirection(): number {
    return Math.atan2(this.wind.y, this.wind.x);
  }
}
