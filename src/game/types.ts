// ─── Core Game Types ───

export interface Vec2 {
  x: number;
  y: number;
}

// ─── Game State Machine ───

export enum GamePhase {
  MainMenu = 'MainMenu',
  TeamSetup = 'TeamSetup',
  MapGeneration = 'MapGeneration',
  TurnStart = 'TurnStart',
  PlayerInput = 'PlayerInput',
  ActionResolution = 'ActionResolution',
  DamageCalculation = 'DamageCalculation',
  EndOfTurnEffects = 'EndOfTurnEffects',
  TurnTransition = 'TurnTransition',
  RoundEnd = 'RoundEnd',
  Victory = 'Victory',
}

// ─── AI ───

export enum AIDifficulty {
  Easy = 'Easy',
  Medium = 'Medium',
  Hard = 'Hard',
}

// ─── Teams & Squirrels ───

export interface Team {
  id: number;
  name: string;
  color: number; // hex color
  squirrels: Squirrel[];
}

export interface Squirrel {
  id: string;
  teamId: number;
  name: string;
  hp: number;
  maxHp: number;
  position: Vec2;
  velocity: Vec2;
  facing: 'left' | 'right';
  isAlive: boolean;
  statusEffects: StatusEffect[];
}

export interface StatusEffect {
  type: StatusEffectType;
  remainingTurns: number;
  damagePerTurn: number;
}

export enum StatusEffectType {
  Poison = 'Poison',
  Fire = 'Fire',
  Freeze = 'Freeze',
  OilSlick = 'OilSlick',
}

// ─── Weapons ───

export enum WeaponId {
  Bazooka = 'Bazooka',
  Grenade = 'Grenade',
  Shotgun = 'Shotgun',
  ClusterBomb = 'ClusterBomb',
  ClusterBomblet = 'ClusterBomblet',
  SniperRifle = 'SniperRifle',
  Dynamite = 'Dynamite',
  Mortar = 'Mortar',
  Missile = 'Missile',
  MachineGun = 'MachineGun',
}

export enum ProjectileType {
  Ballistic = 'Ballistic',
  Guided = 'Guided',
  Hitscan = 'Hitscan',
  Lobbed = 'Lobbed',
  Drilling = 'Drilling',
  Airstrike = 'Airstrike',
  Melee = 'Melee',
}

export interface WeaponDefinition {
  id: WeaponId;
  name: string;
  projectileType: ProjectileType;
  baseDamage: number;
  blastRadius: number;
  knockbackForce: number;
  windAffected: boolean;
  maxAmmo: number; // -1 for infinite
  projectileSpeed: number;
  fuseDuration?: number; // seconds, for timed weapons
  bounceCount?: number; // for grenades
}

export interface ProjectileState {
  id: string;
  weaponId: WeaponId;
  position: Vec2;
  velocity: Vec2;
  ownerId: string; // squirrel id
  active: boolean;
  fuseTimer?: number;
  bouncesRemaining?: number;
}

// ─── Damage ───

export interface DamageEvent {
  targetId: string;
  baseDamage: number;
  distanceFalloff: number;
  shieldingFactor: number;
  elevationModifier: number;
  directHitBonus: number;
  effectiveDamage: number;
  knockbackVector: Vec2;
}

// ─── Turn ───

export interface TurnState {
  currentTeamIndex: number;
  currentSquirrelIndex: number;
  turnTimeRemaining: number;
  retreatTimeRemaining: number;
  hasActed: boolean;
  isRetreating: boolean;
  windVector: Vec2;
}

// ─── Input ───

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  fire: boolean;
  aimAngle: number; // radians
  powerLevel: number; // 0-1
  isPowerCharging: boolean;
}

// ─── Map Types ───

export enum MapType {
  RollingMeadow = 'RollingMeadow',
  CavernNetwork = 'CavernNetwork',
  IslandChain = 'IslandChain',
  Fortress = 'Fortress',
  PillarForest = 'PillarForest',
  FrozenTundra = 'FrozenTundra',
  VolcanicCaldera = 'VolcanicCaldera',
  TreetopCanopy = 'TreetopCanopy',
  Random = 'Random',
}

// ─── Game Config ───

export interface GameConfig {
  mapWidth: number;
  mapHeight: number;
  turnDuration: number; // seconds
  retreatDuration: number; // seconds
  startingHp: number;
  teams: TeamConfig[];
  windEnabled: boolean;
  fallDamageThreshold: number; // pixels
  fallDamagePerUnit: number;
  fallDamageCap: number;
  waterLevel: number; // y-coordinate where water starts
}

export interface TeamConfig {
  name: string;
  color: number;
  squirrelCount: number;
  squirrelNames: string[];
  isAI?: boolean;
  aiDifficulty?: AIDifficulty;
}
