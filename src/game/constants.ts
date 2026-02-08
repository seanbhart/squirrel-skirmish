import { GameConfig, WeaponDefinition, WeaponId, ProjectileType, AIDifficulty } from './types';

// ─── Physics ───

export const GRAVITY = 0.5; // pixels/frame²
export const MAX_WIND_STRENGTH = 0.15;
export const FIXED_TIMESTEP = 1000 / 60; // 60fps target
export const MAX_PROJECTILE_SPEED = 35;
export const MIN_PROJECTILE_SPEED = 5;
export const POWER_CHARGE_DURATION = 2500; // ms to full power

// ─── Squirrel ───

export const SQUIRREL_WIDTH = 32;
export const SQUIRREL_HEIGHT = 40;
export const SQUIRREL_MOVE_SPEED = 2.5;
export const SQUIRREL_JUMP_FORCE = -8;
export const SQUIRREL_MASS = 1;

// ─── Terrain ───

export const TERRAIN_SCALE = 1; // 1:1 pixel collision
export const WATER_COLOR = 0x2196f3;

// ─── Fall Damage ───

export const FALL_DAMAGE_THRESHOLD = 40; // pixels of free-fall before damage
export const FALL_DAMAGE_PER_UNIT = 0.25; // HP per pixel beyond threshold
export const FALL_DAMAGE_CAP = 50;

// ─── Default Game Config ───

export const DEFAULT_CONFIG: GameConfig = {
  mapWidth: 2048,
  mapHeight: 1024,
  turnDuration: 30,
  retreatDuration: 3,
  startingHp: 100,
  windEnabled: true,
  fallDamageThreshold: FALL_DAMAGE_THRESHOLD,
  fallDamagePerUnit: FALL_DAMAGE_PER_UNIT,
  fallDamageCap: FALL_DAMAGE_CAP,
  waterLevel: 960,
  teams: [
    {
      name: 'Red Squirrels',
      color: 0xe74c3c,
      squirrelCount: 4,
      squirrelNames: ['Nutkin', 'Hazel', 'Rusty', 'Acorn'],
    },
    {
      name: 'Blue Squirrels',
      color: 0x3498db,
      squirrelCount: 4,
      squirrelNames: ['Sapphire', 'Cobalt', 'Azure', 'Sky'],
    },
  ],
};

// ─── AI ───

export const AI_THINK_DELAY = 0.8; // seconds visual pause before deciding
export const AI_AIM_DURATION = 1.0; // seconds aim sweep animation

export interface AIDifficultyConfig {
  aimSpreadRadians: number;
  powerVariance: number;
  windCompensation: number; // 0 = ignores wind, 1 = perfect compensation
  targetSelectionStrategy: 'random' | 'lowestHp' | 'optimal';
}

export const AI_DIFFICULTY_CONFIG: Record<AIDifficulty, AIDifficultyConfig> = {
  [AIDifficulty.Easy]: {
    aimSpreadRadians: 0.35,
    powerVariance: 0.25,
    windCompensation: 0.0,
    targetSelectionStrategy: 'random',
  },
  [AIDifficulty.Medium]: {
    aimSpreadRadians: 0.12,
    powerVariance: 0.10,
    windCompensation: 0.6,
    targetSelectionStrategy: 'lowestHp',
  },
  [AIDifficulty.Hard]: {
    aimSpreadRadians: 0.03,
    powerVariance: 0.03,
    windCompensation: 1.0,
    targetSelectionStrategy: 'optimal',
  },
};

// ─── Weapon Definitions ───

export const WEAPONS: Record<WeaponId, WeaponDefinition> = {
  [WeaponId.Bazooka]: {
    id: WeaponId.Bazooka,
    name: 'Acorn Bazooka',
    projectileType: ProjectileType.Ballistic,
    baseDamage: 50,
    blastRadius: 45,
    knockbackForce: 8,
    windAffected: true,
    maxAmmo: -1,
    projectileSpeed: 28,
  },
  [WeaponId.Grenade]: {
    id: WeaponId.Grenade,
    name: 'Acorn Grenade',
    projectileType: ProjectileType.Lobbed,
    baseDamage: 50,
    blastRadius: 55,
    knockbackForce: 10,
    windAffected: true,
    maxAmmo: -1,
    projectileSpeed: 22,
    fuseDuration: 3,
    bounceCount: 3,
  },
  [WeaponId.Shotgun]: {
    id: WeaponId.Shotgun,
    name: 'Shotgun Shells',
    projectileType: ProjectileType.Hitscan,
    baseDamage: 25,
    blastRadius: 0,
    knockbackForce: 6,
    windAffected: false,
    maxAmmo: -1,
    projectileSpeed: Infinity,
  },
  [WeaponId.ClusterBomb]: {
    id: WeaponId.ClusterBomb,
    name: 'Cluster Bomb',
    projectileType: ProjectileType.Lobbed,
    baseDamage: 20,
    blastRadius: 25,
    knockbackForce: 5,
    windAffected: true,
    maxAmmo: 3,
    projectileSpeed: 20,
    fuseDuration: 3,
    bounceCount: 1,
  },
  [WeaponId.ClusterBomblet]: {
    id: WeaponId.ClusterBomblet,
    name: 'Cluster Bomblet',
    projectileType: ProjectileType.Ballistic,
    baseDamage: 20,
    blastRadius: 25,
    knockbackForce: 4,
    windAffected: false,
    maxAmmo: -1,
    projectileSpeed: 18,
  },
  [WeaponId.SniperRifle]: {
    id: WeaponId.SniperRifle,
    name: 'Sniper Rifle',
    projectileType: ProjectileType.Hitscan,
    baseDamage: 50,
    blastRadius: 0,
    knockbackForce: 3,
    windAffected: false,
    maxAmmo: 2,
    projectileSpeed: Infinity,
  },
  [WeaponId.Dynamite]: {
    id: WeaponId.Dynamite,
    name: 'Dynamite',
    projectileType: ProjectileType.Lobbed,
    baseDamage: 75,
    blastRadius: 70,
    knockbackForce: 12,
    windAffected: false,
    maxAmmo: 1,
    projectileSpeed: 14,
    fuseDuration: 5,
    bounceCount: 0,
  },
  [WeaponId.Mortar]: {
    id: WeaponId.Mortar,
    name: 'Mortar',
    projectileType: ProjectileType.Ballistic,
    baseDamage: 60,
    blastRadius: 60,
    knockbackForce: 12,
    windAffected: true,
    maxAmmo: 3,
    projectileSpeed: 20,
  },
  [WeaponId.Missile]: {
    id: WeaponId.Missile,
    name: 'Missile',
    projectileType: ProjectileType.Ballistic,
    baseDamage: 40,
    blastRadius: 35,
    knockbackForce: 6,
    windAffected: false,
    maxAmmo: 2,
    projectileSpeed: 35,
  },
  [WeaponId.MachineGun]: {
    id: WeaponId.MachineGun,
    name: 'Machine Gun',
    projectileType: ProjectileType.Hitscan,
    baseDamage: 8,
    blastRadius: 5,
    knockbackForce: 1,
    windAffected: false,
    maxAmmo: -1,
    projectileSpeed: Infinity,
  },
};
