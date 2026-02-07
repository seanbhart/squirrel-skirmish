import { useGameStore } from './game/state/gameStore';
import { GamePhase } from './game/types';
import { MainMenu } from './ui/screens/MainMenu';
import { GameScreen } from './ui/screens/GameScreen';

export function App() {
  const phase = useGameStore((s) => s.phase);

  if (phase === GamePhase.MainMenu) {
    return <MainMenu />;
  }

  return <GameScreen />;
}
