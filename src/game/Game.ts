import { Application, Container } from 'pixi.js';
import { GameConfig, GamePhase, Team, Vec2, WeaponId } from './types';
import { DEFAULT_CONFIG, WEAPONS } from './constants';
import { TerrainManager } from './terrain/TerrainManager';
import { PhysicsEngine } from './physics/PhysicsEngine';
import { WindSystem } from './physics/WindSystem';
import { ProjectileSystem } from './physics/ProjectileSystem';
import { SquirrelEntity } from './entities/Squirrel';
import { TurnManager } from './systems/TurnManager';
import { CameraSystem } from './systems/CameraSystem';
import { InputManager } from './systems/InputManager';
import { AimingSystem } from './combat/AimingSystem';
import { DamageCalculator } from './combat/DamageCalculator';
import { useGameStore } from './state/gameStore';

export class Game {
  public app!: Application;
  public worldContainer!: Container;
  public uiContainer!: Container;

  // Systems
  public terrain!: TerrainManager;
  public physics!: PhysicsEngine;
  public wind!: WindSystem;
  public projectiles!: ProjectileSystem;
  public turnManager!: TurnManager;
  public camera!: CameraSystem;
  public input!: InputManager;
  public aiming!: AimingSystem;
  public damage!: DamageCalculator;

  // Entities
  public squirrels: SquirrelEntity[] = [];
  public teams: Team[] = [];

  private config: GameConfig;
  private running = false;
  private lastTime = 0;

  constructor(config?: Partial<GameConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  async init(canvas: HTMLCanvasElement): Promise<void> {
    // Initialize PixiJS
    this.app = new Application();
    await this.app.init({
      canvas,
      width: window.innerWidth,
      height: window.innerHeight,
      backgroundColor: 0x87ceeb, // sky blue
      antialias: true,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
    });

    // Create containers
    this.worldContainer = new Container();
    this.uiContainer = new Container();
    this.app.stage.addChild(this.worldContainer);
    this.app.stage.addChild(this.uiContainer);

    // Initialize systems
    this.input = new InputManager(canvas);
    this.camera = new CameraSystem(
      this.worldContainer,
      this.app.screen.width,
      this.app.screen.height,
      this.config.mapWidth,
      this.config.mapHeight,
    );

    this.terrain = new TerrainManager(
      this.config.mapWidth,
      this.config.mapHeight,
      this.config.waterLevel,
    );

    this.physics = new PhysicsEngine();
    this.wind = new WindSystem();
    this.damage = new DamageCalculator(this.config);
    this.projectiles = new ProjectileSystem(
      this,
      this.physics,
      this.terrain,
      this.wind,
    );
    this.aiming = new AimingSystem(this.worldContainer);
    this.turnManager = new TurnManager(this);

    // Generate terrain and add to world
    this.terrain.generateDefault();
    this.worldContainer.addChild(this.terrain.getDisplayObject());

    // Add water
    this.terrain.addWaterToContainer(this.worldContainer);

    // Handle resize
    window.addEventListener('resize', this.onResize);
  }

  startMatch(): void {
    // Create teams and squirrels
    this.teams = this.createTeams();
    useGameStore.getState().setTeams(this.teams);

    // Spawn squirrels on terrain
    this.spawnSquirrels();

    // Start game loop
    this.running = true;
    this.lastTime = performance.now();
    this.turnManager.startMatch();
    this.app.ticker.add(this.gameLoop);
  }

  private gameLoop = (): void => {
    if (!this.running) return;

    const now = performance.now();
    const dt = (now - this.lastTime) / 1000; // delta in seconds
    this.lastTime = now;

    // Get active squirrel for input/camera
    const activeSquirrel = this.getActiveSquirrel();
    const activeScreenPos = activeSquirrel
      ? this.camera.worldToScreen(activeSquirrel.position)
      : undefined;

    // Update input
    this.input.update(activeScreenPos);

    // Update turn manager (handles phase transitions, timer)
    this.turnManager.update(dt);

    // Update squirrels
    for (const sq of this.squirrels) {
      sq.update(dt, this.terrain, this.input, sq === activeSquirrel);
    }

    // Update projectiles
    this.projectiles.update(dt);

    // Update camera
    if (activeSquirrel) {
      this.camera.setTarget(activeSquirrel.position);
    }
    this.camera.update(dt);

    // Update aiming UI
    if (
      activeSquirrel &&
      useGameStore.getState().phase === GamePhase.PlayerInput
    ) {
      const weapon = WEAPONS[useGameStore.getState().selectedWeapon];
      this.aiming.update(
        activeSquirrel.position,
        this.input.state.aimAngle,
        this.input.state.powerLevel,
        weapon,
        this.wind.getWind(),
      );
      this.aiming.visible = true;
    } else {
      this.aiming.visible = false;
    }
  };

  getActiveSquirrel(): SquirrelEntity | null {
    const { currentTeamIndex, currentSquirrelIndex } =
      useGameStore.getState().turnState;
    const team = this.teams[currentTeamIndex];
    if (!team) return null;

    // Find the nth alive squirrel
    const aliveSquirrels = this.squirrels.filter(
      (s) => s.data.teamId === team.id && s.data.isAlive,
    );
    if (aliveSquirrels.length === 0) return null;
    return aliveSquirrels[currentSquirrelIndex % aliveSquirrels.length];
  }

  private createTeams(): Team[] {
    return this.config.teams.map((tc, i) => ({
      id: i,
      name: tc.name,
      color: tc.color,
      squirrels: [],
    }));
  }

  private spawnSquirrels(): void {
    for (const teamConfig of this.config.teams) {
      const teamIndex = this.config.teams.indexOf(teamConfig);
      const team = this.teams[teamIndex];

      for (let i = 0; i < teamConfig.squirrelCount; i++) {
        // Distribute across map width
        const xBase =
          (this.config.mapWidth / (this.config.teams.length + 1)) *
          (teamIndex + 1);
        const xOffset = (i - teamConfig.squirrelCount / 2) * 60;
        const x = xBase + xOffset;
        const y = this.terrain.findSurfaceY(x);

        const squirrel = new SquirrelEntity(
          {
            id: `sq-${teamIndex}-${i}`,
            teamId: team.id,
            name: teamConfig.squirrelNames[i] || `Squirrel ${i + 1}`,
            hp: this.config.startingHp,
            maxHp: this.config.startingHp,
            position: { x, y: y - 20 },
            velocity: { x: 0, y: 0 },
            facing: teamIndex === 0 ? 'right' : 'left',
            isAlive: true,
            statusEffects: [],
          },
          team.color,
          this.worldContainer,
        );

        this.squirrels.push(squirrel);
        team.squirrels.push(squirrel.data);
      }
    }
  }

  fireWeapon(weaponId: WeaponId, angle: number, power: number): void {
    const activeSquirrel = this.getActiveSquirrel();
    if (!activeSquirrel) return;

    const weapon = WEAPONS[weaponId];
    const speed = weapon.projectileSpeed * power;
    const velocity: Vec2 = {
      x: Math.cos(angle) * speed,
      y: Math.sin(angle) * speed,
    };

    this.projectiles.spawn(weaponId, activeSquirrel, velocity);
    useGameStore.getState().setTurnState({ hasActed: true });
  }

  applyExplosion(position: Vec2, weaponId: WeaponId): void {
    const weapon = WEAPONS[weaponId];

    // Destroy terrain
    this.terrain.carveCircle(position.x, position.y, weapon.blastRadius);

    // Camera shake
    this.camera.shake(weapon.blastRadius * 0.15, 300);

    // Calculate damage to all squirrels
    for (const sq of this.squirrels) {
      if (!sq.data.isAlive) continue;

      const damageEvent = this.damage.calculate(
        weapon,
        position,
        sq.data.position,
        sq.data,
        this.terrain,
      );

      if (damageEvent) {
        sq.takeDamage(damageEvent);
        useGameStore.getState().addDamageEvent(damageEvent);
      }
    }

    // Check drowning after knockback settles
    this.checkDrowning();
  }

  private checkDrowning(): void {
    for (const sq of this.squirrels) {
      if (sq.data.isAlive && sq.data.position.y > this.config.waterLevel) {
        sq.drown();
      }
    }
  }

  checkVictory(): Team | null {
    const aliveTeams = this.teams.filter((t) =>
      t.squirrels.some((s) => s.isAlive),
    );
    if (aliveTeams.length <= 1) {
      return aliveTeams[0] || null;
    }
    return null;
  }

  private onResize = (): void => {
    this.app.renderer.resize(window.innerWidth, window.innerHeight);
    this.camera.resize(window.innerWidth, window.innerHeight);
  };

  destroy(): void {
    this.running = false;
    window.removeEventListener('resize', this.onResize);
    this.input.destroy();
    this.app.destroy(true);
  }
}
