import './ui/style.css';
import { Cormorant } from './entities/cormorant';
import { Props } from './entities/people';
import { Game } from './game/Game';
import { finish, paint, progress, remove } from './ui/loader';

const app = document.getElementById('app')!;
/** Podíl ukazatele: kolik je hotovo na začátku stahování modelů, po něm a po každé etapě stavby světa. */
const START = 0.15, LOADED = 0.4, STAGES = [0.42, 0.58, 0.64, 0.7, 0.86, 0.92];

/** Průběh stahování obou modelů dohromady. Když server neřekne velikost, počítá s přibližnou. */
const files = [{ at: 0, size: 825e3 }, { at: 0, size: 342e3 }];
const track = (i: number) => (e: ProgressEvent) => {
  const f = files[i]!;
  if (e.lengthComputable) f.size = e.total;
  f.at = Math.min(e.loaded, f.size);
  progress(START + (LOADED - START) * (files.reduce((s, q) => s + q.at, 0) / files.reduce((s, q) => s + q.size, 0)));
};

async function start() {
  progress(START, 'Kormorán si čistí peří');
  const [model, props] = await Promise.all([Cormorant.load(track(0)), Props.load(track(1))]);
  let n = 0;
  const game = await Game.create(app, model, props, async (label) => { progress(STAGES[n++] ?? 0.95, label); await paint(); });
  if (location.hash === '#debug') (window as unknown as { game: Game }).game = game;
  else game.start();
  finish();
}

start().catch((e) => {
  console.error(e);
  remove();
  const d = document.createElement('div');
  d.className = 'fail';
  d.textContent = 'Hru se nepodařilo spustit. Zkontroluj připojení a zkus to znovu, potřebuje prohlížeč s WebGL 2.';
  app.replaceChildren(d);
});
