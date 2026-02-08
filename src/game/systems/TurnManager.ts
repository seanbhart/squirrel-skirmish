import { GamePhase } from '../types';
import { useGameStore } from '../state/gameStore';
import { AIController } from './AIController';
import type { Game } from '../Game';

export class TurnManager {
  private game: Game;
  public ai: AIController;

  // Phase timers
  private phaseTimer = 0;
  private turnStartDelay = 1.5; // seconds to pan camera before player gets control

  // Per-team squirrel rotation indices
  private teamSquirrelIndices: number[] = [];

  constructor(game: Game) {
    this.game = game;
    this.ai = new AIController(game);
  }

  // ─── Match start ──────────────────────────────────────────────

  startMatch(): void {
    const store = useGameStore.getState();

    // Initialize per-team squirrel rotation indices
    this.teamSquirrelIndices = this.game.teams.map(() => 0);

    // Randomize initial wind
    this.randomizeWind();

    // Set initial turn state
    store.setTurnState({
      currentTeamIndex: 0,
      currentSquirrelIndex: 0,
      turnTimeRemaining: store.config.turnDuration,
      retreatTimeRemaining: store.config.retreatDuration,
      hasActed: false,
      isRetreating: false,
    });

    // Start first turn
    this.enterPhase(GamePhase.TurnStart);
  }

  // ─── Per-frame update ─────────────────────────────────────────

  update(dt: number): void {
    const store = useGameStore.getState();
    const phase = store.phase;

    switch (phase) {
      case GamePhase.TurnStart:
        this.updateTurnStart(dt);
        break;
      case GamePhase.PlayerInput:
        this.updatePlayerInput(dt);
        break;
      case GamePhase.ActionResolution:
        this.updateActionResolution(dt);
        break;
      case GamePhase.DamageCalculation:
        this.updateDamageCalculation(dt);
        break;
      case GamePhase.EndOfTurnEffects:
        this.updateEndOfTurnEffects(dt);
        break;
      case GamePhase.TurnTransition:
        this.updateTurnTransition(dt);
        break;
      default:
        break;
    }
  }

  // ─── Phase handlers ───────────────────────────────────────────

  private updateTurnStart(dt: number): void {
    this.phaseTimer += dt;

    // Pan camera to active squirrel, wait a bit
    const active = this.game.getActiveSquirrel();
    if (active) {
      this.game.camera.panTo(active.position);
    }

    if (this.phaseTimer >= this.turnStartDelay) {
      if (this.ai.isCurrentTeamAI()) {
        // AI turn: keep input disabled, start AI brain
        this.game.input.enabled = false;
        this.ai.beginTurn();
      } else {
        // Human turn: enable input
        this.game.input.enabled = true;
      }
      this.enterPhase(GamePhase.PlayerInput);
    }
  }

  private updatePlayerInput(dt: number): void {
    const store = useGameStore.getState();
    const ts = store.turnState;
    const isAI = this.ai.isCurrentTeamAI();

    if (ts.isRetreating) {
      // Retreat timer after firing (shared for AI and human)
      const newRetreatTime = ts.retreatTimeRemaining - dt;
      store.setTurnState({ retreatTimeRemaining: newRetreatTime });

      if (newRetreatTime <= 0) {
        this.game.input.enabled = false;
        this.enterPhase(GamePhase.TurnTransition);
        return;
      }
    } else if (isAI) {
      // AI turn: drive AI state machine
      const newTime = ts.turnTimeRemaining - dt;
      store.setTurnState({ turnTimeRemaining: newTime });

      if (newTime <= 0) {
        // AI ran out of time (shouldn't normally happen)
        this.enterPhase(GamePhase.ActionResolution);
        return;
      }

      // AI update drives through Thinking → Aiming → Firing phases internally
      this.ai.update(dt);
    } else {
      // Human turn
      const newTime = ts.turnTimeRemaining - dt;
      store.setTurnState({ turnTimeRemaining: newTime });

      // Check if player fired
      if (ts.hasActed) {
        // Check if weapon was fire-and-done (projectile launched)
        // Start retreat phase
        store.setTurnState({ isRetreating: true });
        this.game.input.enabled = true; // allow movement during retreat
        return;
      }

      // Auto-end turn when timer expires
      if (newTime <= 0) {
        this.game.input.enabled = false;
        this.enterPhase(GamePhase.ActionResolution);
        return;
      }

      // Handle squirrel switching (Tab key) — only before firing
      if (this.game.input.consumeSwitchSquirrel()) {
        this.cycleSquirrel();
      }

      // Handle firing
      if (this.game.input.consumeFire()) {
        const weapon = store.selectedWeapon;
        const teamIndex = store.turnState.currentTeamIndex;
        const ammo = store.teamAmmo[teamIndex]?.[weapon] ?? -1;
        if (ammo === 0) return; // no ammo, can't fire
        if (ammo > 0) store.consumeAmmo(teamIndex, weapon);

        const { aimAngle, powerLevel } = this.game.input.state;
        this.game.fireWeapon(weapon, aimAngle, Math.max(0.3, powerLevel));
        store.setTurnState({ hasActed: true, isRetreating: true });
        store.setTurnState({
          retreatTimeRemaining: store.config.retreatDuration,
        });
        return;
      }
    }
  }

  private updateActionResolution(dt: number): void {
    // Wait for all projectiles to finish
    const store = useGameStore.getState();
    if (!store.projectilesActive) {
      this.enterPhase(GamePhase.DamageCalculation);
    }
  }

  private updateDamageCalculation(_dt: number): void {
    // Damage is applied immediately in applyExplosion, so just advance
    this.enterPhase(GamePhase.EndOfTurnEffects);
  }

  private updateEndOfTurnEffects(_dt: number): void {
    // Apply status effects (poison / fire)
    const active = this.game.getActiveSquirrel();
    if (active && active.data.isAlive) {
      const effects = active.data.statusEffects;
      for (let i = effects.length - 1; i >= 0; i--) {
        const effect = effects[i];
        active.data.hp = Math.max(0, active.data.hp - effect.damagePerTurn);
        effect.remainingTurns--;
        if (effect.remainingTurns <= 0) {
          effects.splice(i, 1);
        }
      }
      if (active.data.hp <= 0) {
        active.data.isAlive = false;
      }
    }

    // Check victory
    const winner = this.game.checkVictory();
    if (winner) {
      this.enterPhase(GamePhase.Victory);
      return;
    }

    this.enterPhase(GamePhase.TurnTransition);
  }

  private updateTurnTransition(dt: number): void {
    this.phaseTimer += dt;

    // Brief pause before next turn
    if (this.phaseTimer >= 0.5) {
      this.advanceTurn();
      this.enterPhase(GamePhase.TurnStart);
    }
  }

  // ─── Helpers ──────────────────────────────────────────────────

  private enterPhase(phase: GamePhase): void {
    this.phaseTimer = 0;
    useGameStore.getState().setPhase(phase);
  }

  private advanceTurn(): void {
    const store = useGameStore.getState();
    const teams = this.game.teams;
    const { currentTeamIndex } = store.turnState;

    // Move to next team
    const teamCount = teams.length;
    let nextTeamIndex = (currentTeamIndex + 1) % teamCount;
    let attempts = 0;

    // Skip teams with no alive squirrels
    while (attempts < teamCount) {
      const team = teams[nextTeamIndex];
      const alive = team.squirrels.filter((s) => s.isAlive);
      if (alive.length > 0) break;
      nextTeamIndex = (nextTeamIndex + 1) % teamCount;
      attempts++;
    }

    // Advance squirrel index for the next team (proper per-team round-robin)
    const idx = this.teamSquirrelIndices[nextTeamIndex] ?? 0;
    this.teamSquirrelIndices[nextTeamIndex] = idx + 1;

    // Randomize wind for new turn
    this.randomizeWind();

    // Reset turn state
    store.setTurnState({
      currentTeamIndex: nextTeamIndex,
      currentSquirrelIndex: this.teamSquirrelIndices[nextTeamIndex],
      turnTimeRemaining: store.config.turnDuration,
      retreatTimeRemaining: store.config.retreatDuration,
      hasActed: false,
      isRetreating: false,
    });

    store.clearDamageLog();
  }

  /** Cycle to the next alive squirrel on the current team (Tab key). */
  private cycleSquirrel(): void {
    const store = useGameStore.getState();
    const { currentTeamIndex, currentSquirrelIndex } = store.turnState;
    const team = this.game.teams[currentTeamIndex];
    if (!team) return;

    const aliveCount = team.squirrels.filter((s) => s.isAlive).length;
    if (aliveCount <= 1) return; // nothing to switch to

    store.setTurnState({
      currentSquirrelIndex: currentSquirrelIndex + 1,
    });
    // Also update the per-team tracker so advanceTurn continues from here
    this.teamSquirrelIndices[currentTeamIndex] = currentSquirrelIndex + 1;
  }

  private randomizeWind(): void {
    const store = useGameStore.getState();
    if (!store.config.windEnabled) {
      store.setTurnState({ windVector: { x: 0, y: 0 } });
      return;
    }

    // Let the WindSystem generate the random value, then sync to store
    if (this.game.wind) {
      this.game.wind.randomize();
      const wind = this.game.wind.getWind();
      store.setTurnState({ windVector: wind });
    }
  }
}
