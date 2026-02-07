import { useGameStore } from '../../game/state/gameStore';
import { GamePhase } from '../../game/types';

export function MainMenu() {
  const setPhase = useGameStore((s) => s.setPhase);

  return (
    <div style={styles.container}>
      <div style={styles.content}>
        <h1 style={styles.title}>SQUIRREL SKIRMISH</h1>
        <p style={styles.subtitle}>A Worms-Style Artillery Tactics Game</p>
        <button
          style={styles.button}
          onClick={() => setPhase(GamePhase.MapGeneration)}
          onMouseEnter={(e) => {
            (e.target as HTMLElement).style.background = '#e67e22';
            (e.target as HTMLElement).style.transform = 'scale(1.05)';
          }}
          onMouseLeave={(e) => {
            (e.target as HTMLElement).style.background = '#d35400';
            (e.target as HTMLElement).style.transform = 'scale(1)';
          }}
        >
          Start Game
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
  },
  content: {
    textAlign: 'center',
  },
  title: {
    fontSize: '64px',
    fontWeight: 'bold',
    color: '#f39c12',
    fontFamily: '"Arial Black", Arial, sans-serif',
    textShadow: '3px 3px 0 #2c3e50, 6px 6px 0 rgba(0,0,0,0.3)',
    margin: 0,
    letterSpacing: '2px',
  },
  subtitle: {
    fontSize: '18px',
    color: '#bdc3c7',
    marginTop: '12px',
    marginBottom: '48px',
    fontFamily: 'Arial, sans-serif',
  },
  button: {
    padding: '16px 48px',
    fontSize: '22px',
    fontWeight: 'bold',
    color: '#fff',
    background: '#d35400',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontFamily: 'Arial, sans-serif',
    transition: 'all 0.15s ease',
    boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
  },
};
