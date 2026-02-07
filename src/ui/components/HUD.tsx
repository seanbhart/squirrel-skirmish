import { useEffect, useState } from 'react';
import { useGameStore } from '../../game/state/gameStore';
import { GamePhase } from '../../game/types';

export function HUD() {
  const phase = useGameStore((s) => s.phase);
  const turnState = useGameStore((s) => s.turnState);
  const teams = useGameStore((s) => s.teams);
  const [, forceUpdate] = useState(0);

  // Re-render periodically to show timer updates
  useEffect(() => {
    const interval = setInterval(() => forceUpdate((n) => n + 1), 200);
    return () => clearInterval(interval);
  }, []);

  const currentTeam = teams[turnState.currentTeamIndex];
  const windStrength = Math.abs(turnState.windVector.x);
  const windDir = turnState.windVector.x > 0 ? 'right' : 'left';
  const windArrow = turnState.windVector.x > 0 ? '\u2192' : '\u2190';
  const windBars = Math.round(windStrength * 40); // scale to visual

  const timerValue = turnState.isRetreating
    ? turnState.retreatTimeRemaining
    : turnState.turnTimeRemaining;

  const phaseLabel =
    phase === GamePhase.PlayerInput
      ? turnState.isRetreating
        ? 'RETREAT!'
        : 'YOUR TURN'
      : phase === GamePhase.TurnStart
        ? 'GET READY...'
        : phase === GamePhase.ActionResolution
          ? 'RESOLVING...'
          : phase === GamePhase.Victory
            ? 'VICTORY!'
            : '';

  return (
    <div style={styles.container}>
      {/* Top bar */}
      <div style={styles.topBar}>
        {/* Team / squirrel name */}
        <div style={styles.teamInfo}>
          <span
            style={{
              ...styles.teamDot,
              backgroundColor: currentTeam
                ? `#${currentTeam.color.toString(16).padStart(6, '0')}`
                : '#fff',
            }}
          />
          <span style={styles.teamName}>
            {currentTeam?.name ?? 'Loading...'}
          </span>
        </div>

        {/* Phase label */}
        <div style={styles.phaseLabel}>{phaseLabel}</div>

        {/* Timer */}
        <div
          style={{
            ...styles.timer,
            color: timerValue < 5 ? '#e74c3c' : '#fff',
          }}
        >
          {Math.max(0, Math.ceil(timerValue))}s
        </div>
      </div>

      {/* Wind indicator */}
      <div style={styles.windContainer}>
        <span style={styles.windLabel}>WIND</span>
        <span style={styles.windArrow}>
          {windBars > 0 ? `${windArrow} ${'|'.repeat(Math.min(10, windBars))}` : 'CALM'}
        </span>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    pointerEvents: 'none',
    userSelect: 'none',
  },
  topBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 20px',
    background: 'linear-gradient(180deg, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0) 100%)',
  },
  teamInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  teamDot: {
    display: 'inline-block',
    width: '14px',
    height: '14px',
    borderRadius: '50%',
    border: '2px solid #fff',
  },
  teamName: {
    color: '#fff',
    fontSize: '16px',
    fontWeight: 'bold',
    fontFamily: 'Arial, sans-serif',
    textShadow: '1px 1px 2px rgba(0,0,0,0.8)',
  },
  phaseLabel: {
    color: '#f39c12',
    fontSize: '20px',
    fontWeight: 'bold',
    fontFamily: '"Arial Black", Arial, sans-serif',
    textShadow: '2px 2px 4px rgba(0,0,0,0.8)',
  },
  timer: {
    fontSize: '24px',
    fontWeight: 'bold',
    fontFamily: 'monospace',
    textShadow: '1px 1px 2px rgba(0,0,0,0.8)',
  },
  windContainer: {
    position: 'absolute',
    top: '50px',
    right: '20px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '2px',
  },
  windLabel: {
    color: '#95a5a6',
    fontSize: '11px',
    fontWeight: 'bold',
    fontFamily: 'Arial, sans-serif',
    letterSpacing: '1px',
  },
  windArrow: {
    color: '#ecf0f1',
    fontSize: '14px',
    fontFamily: 'monospace',
    textShadow: '1px 1px 2px rgba(0,0,0,0.8)',
  },
};
