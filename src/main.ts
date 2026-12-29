import './ui/style.css';
import { Cormorant } from './entities/cormorant';
import { Props } from './entities/people';
import { Game } from './game/Game';

const app = document.getElementById('app')!;
// Nechá prohlížeč nejdřív vykreslit pozadí, stavba světa zabere chvíli
const loading = Promise.all([Cormorant.load(), Props.load()]);
loading.catch(() => {}); // chybu ohlásíme až níž
requestAnimationFrame(() => setTimeout(async () => {
  try {
    const game = new Game(app, ...await loading);
    if (location.hash === '#debug') (window as unknown as { game: Game }).game = game;
    else game.start();
  } catch (e) {
    console.error(e);
    const d = document.createElement('div');
    d.className = 'fail';
    d.textContent = 'Hru se nepodařilo spustit. Zkontroluj připojení a zkus to znovu, potřebuje prohlížeč s WebGL 2.';
    app.replaceChildren(d);
  }
}, 0));
