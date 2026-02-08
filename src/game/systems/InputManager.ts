import { InputState } from '../types';

export class InputManager {
  private keys: Set<string> = new Set();
  private mousePosition = { x: 0, y: 0 };
  private mouseDown = false;
  private _enabled = true;

  public state: InputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    fire: false,
    aimAngle: 0,
    powerLevel: 0,
    isPowerCharging: false,
  };

  private powerChargeStart = 0;
  private readonly POWER_CHARGE_MS = 2500;
  private _switchSquirrel = false;

  /** When true, clicking fires immediately at full power (hitscan weapons). */
  public instantFire = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.bindEvents();
  }

  get enabled(): boolean {
    return this._enabled;
  }

  set enabled(value: boolean) {
    this._enabled = value;
    if (!value) {
      this.keys.clear();
      this.mouseDown = false;
      this.resetState();
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    // Use pointer events — PixiJS 8's EventSystem calls preventDefault()
    // on pointerdown which suppresses mousedown/mouseup/mousemove.
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
    if (e.code === 'Tab') {
      e.preventDefault();
      this._switchSquirrel = true;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onPointerMove = (e: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.mousePosition.x = e.clientX - rect.left;
    this.mousePosition.y = e.clientY - rect.top;
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button === 0) {
      this.mouseDown = true;
      this.powerChargeStart = performance.now();
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.button === 0) {
      this.mouseDown = false;
    }
  };

  update(
    activeSquirrelScreenPos?: { x: number; y: number },
  ): void {
    if (!this._enabled) return;

    this.state.left = this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    this.state.right = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    this.state.up = this.keys.has('ArrowUp') || this.keys.has('KeyW');
    this.state.down = this.keys.has('ArrowDown') || this.keys.has('KeyS');
    this.state.jump = this.keys.has('Space');

    // Aiming angle from squirrel to mouse
    if (activeSquirrelScreenPos) {
      const dx = this.mousePosition.x - activeSquirrelScreenPos.x;
      const dy = this.mousePosition.y - activeSquirrelScreenPos.y;
      this.state.aimAngle = Math.atan2(dy, dx);
    }

    // Keyboard aim adjustment (fine-tune with up/down)
    if (this.keys.has('ArrowUp')) {
      this.state.aimAngle -= 0.02;
    }
    if (this.keys.has('ArrowDown')) {
      this.state.aimAngle += 0.02;
    }

    // Power charging
    if (this.mouseDown) {
      if (this.instantFire) {
        // Hitscan weapons fire instantly at full power on click
        this.state.fire = true;
        this.state.powerLevel = 1;
        this.state.isPowerCharging = false;
        this.mouseDown = false;
      } else if (!this.state.isPowerCharging) {
        this.state.isPowerCharging = true;
        this.powerChargeStart = performance.now();
      }
      if (!this.instantFire) {
        const elapsed = performance.now() - this.powerChargeStart;
        this.state.powerLevel = Math.min(1, elapsed / this.POWER_CHARGE_MS);

        // Auto-fire when max power is reached
        if (this.state.powerLevel >= 1.0) {
          this.state.fire = true;
          this.state.isPowerCharging = false;
          this.mouseDown = false;
        }
      }
    } else if (this.state.isPowerCharging) {
      // Mouse released - fire event
      this.state.fire = true;
      this.state.isPowerCharging = false;
    } else {
      this.state.fire = false;
      this.state.powerLevel = 0;
    }
  }

  consumeFire(): boolean {
    if (this.state.fire) {
      this.state.fire = false;
      return true;
    }
    return false;
  }

  consumeSwitchSquirrel(): boolean {
    if (this._switchSquirrel) {
      this._switchSquirrel = false;
      return true;
    }
    return false;
  }

  getMouseWorldPosition(cameraOffset: { x: number; y: number }): {
    x: number;
    y: number;
  } {
    return {
      x: this.mousePosition.x + cameraOffset.x,
      y: this.mousePosition.y + cameraOffset.y,
    };
  }

  private resetState(): void {
    this.state.left = false;
    this.state.right = false;
    this.state.up = false;
    this.state.down = false;
    this.state.jump = false;
    this.state.fire = false;
    this.state.powerLevel = 0;
    this.state.isPowerCharging = false;
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
  }
}
