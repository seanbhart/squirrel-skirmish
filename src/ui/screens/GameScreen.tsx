import { useEffect, useRef, useState } from 'react';
import { Game } from '../../game/Game';
import { HUD } from '../components/HUD';
import { WeaponSelector } from '../components/WeaponSelector';

export function GameScreen() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || gameRef.current) return;

    const game = new Game();
    gameRef.current = game;

    game.init(canvas).then(() => {
      game.startMatch();
      setReady(true);
    });

    return () => {
      game.destroy();
      gameRef.current = null;
    };
  }, []);

  return (
    <div style={styles.container}>
      <canvas ref={canvasRef} style={styles.canvas} />
      {ready && (
        <>
          <HUD />
          <WeaponSelector />
        </>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  canvas: {
    display: 'block',
    width: '100%',
    height: '100%',
  },
};
