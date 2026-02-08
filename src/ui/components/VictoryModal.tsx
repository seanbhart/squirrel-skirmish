import { useCallback } from 'react';
import { useGameStore } from '../../game/state/gameStore';
import { GamePhase } from '../../game/types';

export function VictoryModal() {
  const phase = useGameStore((s) => s.phase);
  const winningTeam = useGameStore((s) => s.winningTeam);

  const handleExit = useCallback(() => {
    useGameStore.getState().resetGame();
  }, []);

  if (phase !== GamePhase.Victory || !winningTeam) return null;

  const colorHex = `#${winningTeam.color.toString(16).padStart(6, '0')}`;

  return (
    <div style={styles.overlay}>
      <div style={styles.panel}>
        <div style={styles.header}>[ VICTORY ]</div>
        <div
          style={{
            ...styles.teamName,
            color: colorHex,
            textShadow: `0 0 12px ${colorHex}80`,
          }}
        >
          {winningTeam.name}
        </div>
        <div style={styles.subtitle}>WINS THE BATTLE!</div>
        <button
          style={styles.exitButton}
          onClick={handleExit}
          onMouseDown={(e) => e.stopPropagation()}
        >
          [ EXIT TO MENU ]
        </button>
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

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    zIndex: 30,
    pointerEvents: 'auto',
  },
  panel: {
    background: 'linear-gradient(180deg, #2a2a20 0%, #1a1a14 100%)',
    ...bevelRaised,
    padding: '32px 48px',
    textAlign: 'center' as const,
    minWidth: '320px',
  },
  header: {
    color: '#ccaa00',
    fontSize: '32px',
    fontWeight: 'bold',
    fontFamily: 'Impact, "Arial Black", Arial, sans-serif',
    letterSpacing: '6px',
    textShadow: '0 0 16px rgba(204,170,0,0.5)',
    marginBottom: '16px',
  },
  teamName: {
    fontSize: '28px',
    fontWeight: 'bold',
    fontFamily: 'Impact, "Arial Black", Arial, sans-serif',
    letterSpacing: '3px',
    textTransform: 'uppercase' as const,
    marginBottom: '8px',
  },
  subtitle: {
    color: '#aaa',
    fontSize: '14px',
    fontFamily: '"Courier New", monospace',
    letterSpacing: '3px',
    textTransform: 'uppercase' as const,
    marginBottom: '28px',
  },
  exitButton: {
    pointerEvents: 'auto' as const,
    cursor: 'pointer',
    padding: '10px 28px',
    fontFamily: '"Courier New", monospace',
    fontSize: '14px',
    fontWeight: 'bold',
    color: '#33cc33',
    letterSpacing: '2px',
    background: 'linear-gradient(180deg, #2a2a20 0%, #1a1a14 100%)',
    ...bevelRaised,
    textShadow: '0 0 6px rgba(51,204,51,0.4)',
  },
};
