import { useEffect, useState } from 'react';
import { useGameStore } from '../../game/state/gameStore';
import { GamePhase } from '../../game/types';

export function HUD() {
  const phase = useGameStore((s) => s.phase);
  const turnState = useGameStore((s) => s.turnState);
  const teams = useGameStore((s) => s.teams);
  const [, forceUpdate] = useState(0);

  // Re-render periodically to show timer updates and health changes
  useEffect(() => {
    const interval = setInterval(() => forceUpdate((n) => n + 1), 200);
    return () => clearInterval(interval);
  }, []);

  const config = useGameStore((s) => s.config);
  const currentTeam = teams[turnState.currentTeamIndex];
  const currentTeamConfig = config.teams[turnState.currentTeamIndex];
  const isAITeam = currentTeamConfig?.isAI === true;
  const windStrength = Math.abs(turnState.windVector.x);
  const windArrow = turnState.windVector.x > 0 ? '\u2192' : '\u2190';
  const windBars = Math.round(windStrength * 40);

  const timerValue = turnState.isRetreating
    ? turnState.retreatTimeRemaining
    : turnState.turnTimeRemaining;

  const phaseLabel =
    phase === GamePhase.PlayerInput
      ? turnState.isRetreating
        ? isAITeam ? 'AI RETREAT' : 'RETREAT!'
        : isAITeam ? 'AI THINKING...' : 'YOUR TURN'
      : phase === GamePhase.TurnStart
        ? 'GET READY...'
        : phase === GamePhase.ActionResolution
          ? 'RESOLVING...'
          : phase === GamePhase.Victory
            ? 'VICTORY!'
            : '';

  // Calculate team stats
  const teamStats = teams.map((team) => {
    const alive = team.squirrels.filter((s) => s.isAlive);
    const totalHp = alive.reduce((sum, s) => sum + s.hp, 0);
    const maxHp = team.squirrels.reduce((sum, s) => sum + s.maxHp, 0);
    return {
      name: team.name,
      color: team.color,
      aliveCount: alive.length,
      totalCount: team.squirrels.length,
      totalHp,
      maxHp,
      hpFraction: maxHp > 0 ? totalHp / maxHp : 0,
    };
  });

  // Build segmented health bar (10 segments)
  const renderHealthBar = (fraction: number, colorHex: string) => {
    const segments = 10;
    const filled = Math.round(fraction * segments);
    const els: React.ReactNode[] = [];
    for (let i = 0; i < segments; i++) {
      const isFilled = i < filled;
      const segColor =
        fraction > 0.6
          ? '#33cc33'
          : fraction > 0.3
            ? '#ccaa00'
            : '#cc3333';
      els.push(
        <div
          key={i}
          style={{
            width: '10%',
            height: '100%',
            backgroundColor: isFilled ? segColor : 'rgba(255,255,255,0.06)',
            borderRight: i < segments - 1 ? '1px solid #0a0a0a' : 'none',
          }}
        />,
      );
    }
    return els;
  };

  return (
    <div style={styles.container}>
      {/* Top bar - beveled panel */}
      <div style={styles.topBar}>
        {/* Team / squirrel name */}
        <div style={styles.teamInfo}>
          <div
            style={{
              ...styles.teamDot,
              backgroundColor: currentTeam
                ? `#${currentTeam.color.toString(16).padStart(6, '0')}`
                : '#33cc33',
              boxShadow: currentTeam
                ? `0 0 6px #${currentTeam.color.toString(16).padStart(6, '0')}80`
                : 'none',
            }}
          />
          <span style={styles.teamName}>
            {currentTeam?.name ?? 'LOADING...'}
          </span>
        </div>

        {/* Phase label */}
        <div
          style={{
            ...styles.phaseLabel,
            color:
              phaseLabel === 'RETREAT!'
                ? '#cc3333'
                : phaseLabel === 'VICTORY!'
                  ? '#ccaa00'
                  : '#d4820a',
            textShadow:
              phaseLabel === 'RETREAT!'
                ? '0 0 10px rgba(204,51,51,0.6)'
                : '0 0 10px rgba(212,130,10,0.4)',
          }}
        >
          [{phaseLabel}]
        </div>

        {/* Timer - digital readout */}
        <div style={styles.timerBlock}>
          <span style={styles.timerLabel}>TIME</span>
          <span
            style={{
              ...styles.timer,
              color: timerValue < 5 ? '#cc3333' : '#33cc33',
              textShadow:
                timerValue < 5
                  ? '0 0 8px rgba(204,51,51,0.6)'
                  : '0 0 8px rgba(51,204,51,0.4)',
            }}
          >
            {String(Math.max(0, Math.ceil(timerValue))).padStart(2, '0')}
          </span>
        </div>
      </div>

      {/* Team status panels */}
      <div style={styles.teamStatsRow}>
        {teamStats.map((ts, i) => {
          const colorHex = `#${ts.color.toString(16).padStart(6, '0')}`;
          const isActive = i === turnState.currentTeamIndex;
          return (
            <div
              key={i}
              style={{
                ...styles.teamPanel,
                ...(isActive ? styles.teamPanelActive : {}),
              }}
            >
              <div style={styles.teamPanelHeader}>
                <div
                  style={{
                    ...styles.teamPanelDot,
                    backgroundColor: colorHex,
                    boxShadow: isActive ? `0 0 4px ${colorHex}` : 'none',
                  }}
                />
                <span style={styles.teamPanelName}>{ts.name}</span>
                <span style={styles.teamPanelCount}>
                  [{ts.aliveCount}/{ts.totalCount}]
                </span>
              </div>
              {/* Segmented health bar */}
              <div style={styles.healthBarBg}>
                {renderHealthBar(ts.hpFraction, colorHex)}
              </div>
              <div style={styles.hpText}>
                HP:{ts.totalHp}
              </div>
            </div>
          );
        })}
      </div>

      {/* Wind indicator */}
      <div style={styles.windContainer}>
        <div style={styles.windPanel}>
          <span style={styles.windLabel}>WIND</span>
          <span style={styles.windArrow}>
            {windBars > 0
              ? `${windArrow} ${'|'.repeat(Math.min(10, windBars))}`
              : '-- CALM --'}
          </span>
        </div>
      </div>
    </div>
  );
}

const bevelRaised = {
  borderTop: '2px solid #555',
  borderLeft: '2px solid #555',
  borderBottom: '2px solid #111',
  borderRight: '2px solid #111',
};

const bevelSunken = {
  borderTop: '2px solid #111',
  borderLeft: '2px solid #111',
  borderBottom: '2px solid #444',
  borderRight: '2px solid #444',
};

const styles: Record<string, React.CSSProperties> = {
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    pointerEvents: 'none',
    userSelect: 'none',
    zIndex: 20,
  },
  topBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '6px 80px 6px 16px',
    background: 'linear-gradient(180deg, #2a2a20 0%, #1a1a14 100%)',
    ...bevelRaised,
  },
  teamInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  teamDot: {
    width: '12px',
    height: '12px',
    border: '1px solid #666',
  },
  teamName: {
    color: '#ddd',
    fontSize: '14px',
    fontWeight: 'bold',
    fontFamily: 'Impact, "Arial Black", Arial, sans-serif',
    textShadow: '1px 1px 0 #000',
    letterSpacing: '1px',
    textTransform: 'uppercase' as const,
  },
  phaseLabel: {
    fontSize: '18px',
    fontWeight: 'bold',
    fontFamily: 'Impact, "Arial Black", Arial, sans-serif',
    letterSpacing: '3px',
  },
  timerBlock: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  },
  timerLabel: {
    color: '#666',
    fontSize: '10px',
    fontFamily: '"Courier New", monospace',
    letterSpacing: '1px',
  },
  timer: {
    fontSize: '24px',
    fontWeight: 'bold',
    fontFamily: '"Courier New", monospace',
    letterSpacing: '2px',
  },
  teamStatsRow: {
    display: 'flex',
    justifyContent: 'center',
    gap: '12px',
    padding: '6px 16px',
  },
  teamPanel: {
    background: 'linear-gradient(180deg, #1e1e18 0%, #141410 100%)',
    ...bevelSunken,
    padding: '6px 10px',
    minWidth: '170px',
  },
  teamPanelActive: {
    borderTop: '2px solid #0a0a00',
    borderLeft: '2px solid #0a0a00',
    borderBottom: '2px solid #555540',
    borderRight: '2px solid #555540',
    background: 'linear-gradient(180deg, #222218 0%, #181814 100%)',
  },
  teamPanelHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    marginBottom: '4px',
  },
  teamPanelDot: {
    width: '8px',
    height: '8px',
    border: '1px solid #444',
    flexShrink: 0,
  },
  teamPanelName: {
    color: '#aaa',
    fontSize: '11px',
    fontWeight: 'bold',
    fontFamily: '"Courier New", monospace',
    flex: 1,
    textTransform: 'uppercase' as const,
    letterSpacing: '1px',
  },
  teamPanelCount: {
    color: '#33cc33',
    fontSize: '11px',
    fontFamily: '"Courier New", monospace',
    textShadow: '0 0 4px rgba(51,204,51,0.3)',
  },
  healthBarBg: {
    width: '100%',
    height: '8px',
    backgroundColor: '#0a0a08',
    display: 'flex',
    ...bevelSunken,
    borderWidth: '1px',
    overflow: 'hidden',
  },
  hpText: {
    color: '#33cc33',
    fontSize: '10px',
    fontFamily: '"Courier New", monospace',
    textAlign: 'right' as const,
    marginTop: '2px',
    textShadow: '0 0 4px rgba(51,204,51,0.3)',
  },
  windContainer: {
    position: 'absolute',
    top: '48px',
    right: '16px',
  },
  windPanel: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '2px',
    background: 'linear-gradient(180deg, #1e1e18 0%, #141410 100%)',
    ...bevelSunken,
    padding: '4px 8px',
  },
  windLabel: {
    color: '#666',
    fontSize: '9px',
    fontWeight: 'bold',
    fontFamily: '"Courier New", monospace',
    letterSpacing: '2px',
  },
  windArrow: {
    color: '#33cc33',
    fontSize: '13px',
    fontFamily: '"Courier New", monospace',
    textShadow: '0 0 6px rgba(51,204,51,0.4)',
    letterSpacing: '1px',
  },
};
