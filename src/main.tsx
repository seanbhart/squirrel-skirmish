import { createRoot } from 'react-dom/client';
import { App } from './App';

// StrictMode disabled: its double-invoke of effects is incompatible
// with WebGL context lifecycle (PixiJS canvas, game loop, GPU resources).
createRoot(document.getElementById('root')!).render(<App />);
