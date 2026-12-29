import './ui/style.css';
import { Game } from './game/Game';

const app = document.getElementById('app')!;
// Nechá prohlížeč nejdřív vykreslit pozadí, stavba světa zabere chvíli
requestAnimationFrame(() => setTimeout(() => {
  try {
    const game = new Game(app);
    if (location.hash === '#debug') (window as unknown as { game: Game }).game = game;
    else game.start();
  } catch (e) {
    console.error(e);
    const d = document.createElement('div');
    d.className = 'fail';
    d.textContent = 'Hru se nepodařilo spustit. Potřebuje prohlížeč s WebGL 2.';
    app.replaceChildren(d);
  }
}, 0));
