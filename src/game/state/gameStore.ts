import { create } from 'zustand';
import {
  GamePhase,
  GameConfig,
  Team,
  TurnState,
  WeaponId,
  DamageEvent,
  Vec2,
} from '../types';
import { DEFAULT_CONFIG } from '../constants';

export interface GameStore {
  // Game state
  phase: GamePhase;
  config: GameConfig;
  teams: Team[];
  turnState: TurnState;
  selectedWeapon: WeaponId;
  projectilesActive: boolean;
  damageLog: DamageEvent[];

  // Actions
  setPhase: (phase: GamePhase) => void;
  setConfig: (config: Partial<GameConfig>) => void;
  setTeams: (teams: Team[]) => void;
  setTurnState: (turnState: Partial<TurnState>) => void;
  selectWeapon: (weapon: WeaponId) => void;
  setProjectilesActive: (active: boolean) => void;
  addDamageEvent: (event: DamageEvent) => void;
  clearDamageLog: () => void;
  resetGame: () => void;
}

const initialTurnState: TurnState = {
  currentTeamIndex: 0,
  currentSquirrelIndex: 0,
  turnTimeRemaining: DEFAULT_CONFIG.turnDuration,
  retreatTimeRemaining: DEFAULT_CONFIG.retreatDuration,
  hasActed: false,
  isRetreating: false,
  windVector: { x: 0, y: 0 },
};

export const useGameStore = create<GameStore>((set) => ({
  phase: GamePhase.MainMenu,
  config: DEFAULT_CONFIG,
  teams: [],
  turnState: initialTurnState,
  selectedWeapon: WeaponId.Bazooka,
  projectilesActive: false,
  damageLog: [],

  setPhase: (phase) => set({ phase }),
  setConfig: (config) =>
    set((state) => ({ config: { ...state.config, ...config } })),
  setTeams: (teams) => set({ teams }),
  setTurnState: (turnState) =>
    set((state) => ({
      turnState: { ...state.turnState, ...turnState },
    })),
  selectWeapon: (weapon) => set({ selectedWeapon: weapon }),
  setProjectilesActive: (active) => set({ projectilesActive: active }),
  addDamageEvent: (event) =>
    set((state) => ({ damageLog: [...state.damageLog, event] })),
  clearDamageLog: () => set({ damageLog: [] }),
  resetGame: () =>
    set({
      phase: GamePhase.MainMenu,
      teams: [],
      turnState: initialTurnState,
      selectedWeapon: WeaponId.Bazooka,
      projectilesActive: false,
      damageLog: [],
    }),
}));
