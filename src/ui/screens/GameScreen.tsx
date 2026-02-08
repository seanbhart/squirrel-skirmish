import { useEffect, useRef, useState, useCallback } from 'react';
import { Game } from '../../game/Game';
import { GamePhase } from '../../game/types';
import { useGameStore } from '../../game/state/gameStore';
import { HUD } from '../components/HUD';
import { WeaponSelector } from '../components/WeaponSelector';
import { VictoryModal } from '../components/VictoryModal';

// Module-level ref so HMR dispose can reach the active game instance
let activeGame: Game | null = null;

export function GameScreen() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  const handleBackToMenu = useCallback(() => {
    if (activeGame) {
      activeGame.destroy();
      activeGame = null;
    }
    useGameStore.getState().resetGame();
    useGameStore.getState().setPhase(GamePhase.MainMenu);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Tear down any leftover instance (e.g. from HMR)
    if (activeGame) {
      activeGame.destroy();
      activeGame = null;
    }

    const game = new Game();
    activeGame = game;

    game.init(canvas).then(() => {
      // Guard: component may have unmounted while init was async
      if (activeGame !== game) return;
      game.startMatch();
      setReady(true);
    });

    return () => {
      game.destroy();
      if (activeGame === game) activeGame = null;
    };
  }, []);

  return (
    <div style={styles.container}>
      <canvas ref={canvasRef} style={styles.canvas} />
      {/* CRT scanline overlay */}
      <div style={styles.scanlines} />
      {ready && (
        <>
          <HUD />
          <WeaponSelector />
          <VictoryModal />
        </>
      )}
      {/* Menu button */}
      <button
        style={styles.menuButton}
        onClick={handleBackToMenu}
        onMouseDown={(e) => e.stopPropagation()}
      >
        MENU
      </button>
    </div>
  );
}

// HMR: destroy the game and reset store before module is replaced
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    if (activeGame) {
      activeGame.destroy();
      activeGame = null;
    }
    useGameStore.getState().resetGame();
  });
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
    background: '#0a0a0a',
  },
  canvas: {
    display: 'block',
    width: '100%',
    height: '100%',
  },
  menuButton: {
    position: 'absolute',
    top: '8px',
    right: '8px',
    zIndex: 25,
    pointerEvents: 'auto' as const,
    cursor: 'pointer',
    padding: '4px 12px',
    fontFamily: '"Courier New", monospace',
    fontSize: '11px',
    fontWeight: 'bold',
    color: '#33cc33',
    letterSpacing: '1px',
    textTransform: 'uppercase' as const,
    background: 'linear-gradient(180deg, #2a2a20 0%, #1a1a14 100%)',
    borderTop: '2px solid #555',
    borderLeft: '2px solid #555',
    borderBottom: '2px solid #111',
    borderRight: '2px solid #111',
    textShadow: '0 0 4px rgba(51,204,51,0.4)',
  },
  scanlines: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background:
      'repeating-linear-gradient(0deg, transparent 0px, transparent 1px, rgba(0,0,0,0.03) 1px, rgba(0,0,0,0.03) 2px)',
    pointerEvents: 'none',
    zIndex: 10,
  },
};
