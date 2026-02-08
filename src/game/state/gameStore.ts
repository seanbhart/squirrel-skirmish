import { create } from 'zustand';
import {
  GamePhase,
  GameConfig,
  MapType,
  Team,
  TurnState,
  WeaponId,
  DamageEvent,
  AIDifficulty,
  Vec2,
} from '../types';
import { DEFAULT_CONFIG, WEAPONS } from '../constants';

export interface GameStore {
  // Game state
  phase: GamePhase;
  config: GameConfig;
  teams: Team[];
  turnState: TurnState;
  selectedWeapon: WeaponId;
  selectedMapType: MapType;
  projectilesActive: boolean;
  damageLog: DamageEvent[];
  teamAmmo: Record<string, number>[];
  winningTeam: Team | null;

  // Actions
  setPhase: (phase: GamePhase) => void;
  setConfig: (config: Partial<GameConfig>) => void;
  setTeams: (teams: Team[]) => void;
  setTurnState: (turnState: Partial<TurnState>) => void;
  selectWeapon: (weapon: WeaponId) => void;
  setSelectedMapType: (mapType: MapType) => void;
  setProjectilesActive: (active: boolean) => void;
  addDamageEvent: (event: DamageEvent) => void;
  clearDamageLog: () => void;
  initTeamAmmo: (teamCount: number) => void;
  consumeAmmo: (teamIndex: number, weaponId: WeaponId) => void;
  setWinningTeam: (team: Team | null) => void;
  setTeamAI: (teamIndex: number, isAI: boolean) => void;
  setTeamAIDifficulty: (teamIndex: number, difficulty: AIDifficulty) => void;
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
  selectedMapType: MapType.Random,
  projectilesActive: false,
  damageLog: [],
  teamAmmo: [],
  winningTeam: null,

  setPhase: (phase) => set({ phase }),
  setConfig: (config) =>
    set((state) => ({ config: { ...state.config, ...config } })),
  setTeams: (teams) => set({ teams }),
  setTurnState: (turnState) =>
    set((state) => ({
      turnState: { ...state.turnState, ...turnState },
    })),
  selectWeapon: (weapon) => set({ selectedWeapon: weapon }),
  setSelectedMapType: (mapType) => set({ selectedMapType: mapType }),
  setProjectilesActive: (active) => set({ projectilesActive: active }),
  addDamageEvent: (event) =>
    set((state) => ({ damageLog: [...state.damageLog, event] })),
  clearDamageLog: () => set({ damageLog: [] }),
  initTeamAmmo: (teamCount: number) => {
    const ammo: Record<string, number>[] = [];
    for (let i = 0; i < teamCount; i++) {
      const teamAmmo: Record<string, number> = {};
      for (const [id, weapon] of Object.entries(WEAPONS)) {
        teamAmmo[id] = weapon.maxAmmo;
      }
      ammo.push(teamAmmo);
    }
    set({ teamAmmo: ammo });
  },
  consumeAmmo: (teamIndex: number, weaponId: WeaponId) =>
    set((state) => {
      const teamAmmo = state.teamAmmo.map((t, i) =>
        i === teamIndex && t[weaponId] > 0
          ? { ...t, [weaponId]: t[weaponId] - 1 }
          : t,
      );
      return { teamAmmo };
    }),
  setWinningTeam: (team) => set({ winningTeam: team }),
  setTeamAI: (teamIndex: number, isAI: boolean) =>
    set((state) => {
      const teams = state.config.teams.map((t, i) =>
        i === teamIndex ? { ...t, isAI } : t,
      );
      return { config: { ...state.config, teams } };
    }),
  setTeamAIDifficulty: (teamIndex: number, difficulty: AIDifficulty) =>
    set((state) => {
      const teams = state.config.teams.map((t, i) =>
        i === teamIndex ? { ...t, aiDifficulty: difficulty } : t,
      );
      return { config: { ...state.config, teams } };
    }),
  resetGame: () =>
    set({
      phase: GamePhase.MainMenu,
      teams: [],
      turnState: initialTurnState,
      selectedWeapon: WeaponId.Bazooka,
      selectedMapType: MapType.Random,
      projectilesActive: false,
      damageLog: [],
      teamAmmo: [],
      winningTeam: null,
    }),
}));

// Reset store on HMR so we don't re-enter GameScreen with stale state
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    useGameStore.getState().resetGame();
  });
}
