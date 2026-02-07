import { GameConfig, WeaponDefinition, WeaponId, ProjectileType } from './types';

// ─── Physics ───

export const GRAVITY = 0.5; // pixels/frame²
export const MAX_WIND_STRENGTH = 0.15;
export const FIXED_TIMESTEP = 1000 / 60; // 60fps target
export const MAX_PROJECTILE_SPEED = 20;
export const MIN_PROJECTILE_SPEED = 3;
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

export const FALL_DAMAGE_THRESHOLD = 50; // pixels of free-fall before damage
export const FALL_DAMAGE_PER_UNIT = 0.1; // HP per pixel beyond threshold
export const FALL_DAMAGE_CAP = 30;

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
    projectileSpeed: 15,
  },
  [WeaponId.Grenade]: {
    id: WeaponId.Grenade,
    name: 'Acorn Grenade',
    projectileType: ProjectileType.Lobbed,
    baseDamage: 50,
    blastRadius: 50,
    knockbackForce: 10,
    windAffected: true,
    maxAmmo: -1,
    projectileSpeed: 12,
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
};
