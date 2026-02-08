import { Application, Container } from 'pixi.js';
import { GameConfig, GamePhase, ProjectileType, Team, TurnState, Vec2, WeaponId } from './types';
import { DEFAULT_CONFIG, WEAPONS, SQUIRREL_HEIGHT } from './constants';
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
import { ParticleSystem } from './systems/ParticleSystem';
import { WaterSystem } from './systems/WaterSystem';
import { AtmosphereSystem } from './systems/AtmosphereSystem';
import { BackgroundSystem } from './systems/BackgroundSystem';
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
  public particles!: ParticleSystem;
  public water!: WaterSystem;
  public atmosphere!: AtmosphereSystem;
  public background!: BackgroundSystem;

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
      // Use resolution 1 so terrain bitmap pixels = logical pixels.
      // Avoids HiDPI scaling issues with procedural terrain textures.
      resolution: 1,
    });

    // Ensure map covers the full viewport with margin
    this.config.mapWidth = Math.max(this.config.mapWidth, window.innerWidth + 400);
    this.config.mapHeight = Math.max(this.config.mapHeight, window.innerHeight + 200);
    this.config.waterLevel = this.config.mapHeight - 80;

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
    this.particles = new ParticleSystem(this.worldContainer);
    this.turnManager = new TurnManager(this);

    // Generate terrain and add to world
    const selectedMapType = useGameStore.getState().selectedMapType;
    this.terrain.generateDefault(undefined, selectedMapType);
    this.worldContainer.addChild(this.terrain.getDisplayObject());

    // Add animated water (replaces flat terrain water rect)
    this.water = new WaterSystem(
      this.config.mapWidth,
      this.config.mapHeight,
      this.config.waterLevel,
      this.terrain.resolvedMapType,
    );
    this.worldContainer.addChild(this.water.getDisplayObject());

    // Add atmosphere effects (screen-space, in uiContainer)
    this.atmosphere = new AtmosphereSystem(
      this.app.screen.width,
      this.app.screen.height,
      this.terrain.resolvedMapType,
    );
    this.uiContainer.addChild(this.atmosphere.getDisplayObject());

    // Add parallax background (inserted at index 0, behind worldContainer)
    this.background = new BackgroundSystem(
      this.app.stage,
      this.config.mapWidth,
      this.config.mapHeight,
      this.app.screen.width,
      this.app.screen.height,
      this.terrain.resolvedMapType,
    );

    // Handle resize
    window.addEventListener('resize', this.onResize);
  }

  startMatch(): void {
    // Create teams and squirrels
    this.teams = this.createTeams();
    useGameStore.getState().setTeams(this.teams);

    // Spawn squirrels on terrain
    this.spawnSquirrels();

    // Initialize per-team ammo from weapon definitions
    useGameStore.getState().initTeamAmmo(this.teams.length);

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

    // Cache store state once per frame to avoid repeated getState() calls
    const storeState = useGameStore.getState();

    // Get active squirrel for input/camera
    const activeSquirrel = this.getActiveSquirrel(storeState.turnState);
    // Aim origin = body center (matches projectile fire origin)
    const activeScreenPos = activeSquirrel
      ? this.camera.worldToScreen({
          x: activeSquirrel.position.x,
          y: activeSquirrel.position.y - SQUIRREL_HEIGHT / 2,
        })
      : undefined;

    // Hitscan weapons fire instantly on click (no power charge)
    const selectedWeapon = WEAPONS[storeState.selectedWeapon];
    this.input.instantFire = selectedWeapon.projectileType === ProjectileType.Hitscan;

    // Update input
    this.input.update(activeScreenPos);

    // Update turn manager (handles phase transitions, timer)
    this.turnManager.update(dt);

    // Update squirrels
    for (const sq of this.squirrels) {
      sq.update(dt, this.terrain, this.input, sq === activeSquirrel);
    }

    // Check drowning & victory after squirrel physics (covers fall damage deaths)
    this.checkDrowning();
    this.checkVictoryCondition();

    // Update projectiles
    this.projectiles.update(dt);

    // Update particles
    this.particles.update(dt);

    // Update water and atmosphere
    this.water.update(dt);
    this.atmosphere.setWind(this.wind.getWind());
    this.atmosphere.update(dt);

    // Update camera
    if (activeSquirrel) {
      this.camera.setTarget(activeSquirrel.position);
    }
    this.camera.update(dt);

    // Update parallax background with camera offset
    const camOffset = this.camera.getOffset();
    this.background.update(dt, camOffset.x, camOffset.y);

    // Update aiming UI
    if (activeSquirrel && storeState.phase === GamePhase.PlayerInput) {
      const weapon = WEAPONS[storeState.selectedWeapon];
      const aimOrigin: Vec2 = {
        x: activeSquirrel.position.x,
        y: activeSquirrel.position.y - SQUIRREL_HEIGHT / 2,
      };

      // Use AI aim state if available, otherwise human input
      const aiAim = this.turnManager.ai.getAimState();
      const aimAngle = aiAim ? aiAim.angle : this.input.state.aimAngle;
      const aimPower = aiAim ? aiAim.power : this.input.state.powerLevel;

      this.aiming.update(
        aimOrigin,
        aimAngle,
        aimPower,
        weapon,
        this.wind.getWind(),
      );
      this.aiming.visible = true;
    } else {
      this.aiming.visible = false;
    }
  };

  getActiveSquirrel(turnState?: TurnState): SquirrelEntity | null {
    const { currentTeamIndex, currentSquirrelIndex } =
      turnState ?? useGameStore.getState().turnState;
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

    // For hitscan weapons, pass a unit direction vector (not Infinity * power)
    // to avoid Infinity/Infinity = NaN in the normalizer
    const isHitscan = weapon.projectileSpeed === Infinity;
    const speed = isHitscan ? 1 : weapon.projectileSpeed * power;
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

    // Spawn explosion particles
    this.particles.spawnExplosion(position, weapon.blastRadius, weaponId);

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

    // Check if a team was eliminated
    this.checkVictoryCondition();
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

  checkVictoryCondition(): boolean {
    // Guard against double-triggering (e.g. cluster bomb multiple explosions)
    if (useGameStore.getState().phase === GamePhase.Victory) return true;

    const winner = this.checkVictory();
    if (winner) {
      const store = useGameStore.getState();
      store.setWinningTeam(winner);
      store.setPhase(GamePhase.Victory);
      this.input.enabled = false;
      return true;
    }
    return false;
  }

  private onResize = (): void => {
    this.app.renderer.resize(window.innerWidth, window.innerHeight);
    this.camera.resize(window.innerWidth, window.innerHeight);
    this.atmosphere?.resize(window.innerWidth, window.innerHeight);
    this.background?.resize(window.innerWidth, window.innerHeight);
  };

  destroy(): void {
    this.running = false;
    if (this.app?.ticker) {
      this.app.ticker.remove(this.gameLoop);
      this.app.ticker.stop();
    }
    window.removeEventListener('resize', this.onResize);
    this.input?.destroy();
    this.particles?.destroy();
    this.water?.destroy();
    this.atmosphere?.destroy();
    this.background?.destroy();
    this.app?.destroy(true);
  }
}
