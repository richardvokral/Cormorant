/** Úvodní obrazovka. Její HTML je přímo v index.html, takže je vidět dřív, než se stáhne hra. */
const root = document.getElementById('loader')!, bar = root.querySelector('i')!, text = root.querySelector('.stage')!;
let shown = 0;

/** `part` 0..1; ukazatel se nikdy nevrací. */
export function progress(part: number, label?: string) {
  shown = Math.max(shown, part);
  bar.style.animation = 'none';
  bar.style.transform = `scaleX(${shown})`;
  if (label) text.textContent = label;
}
/** Nechá prohlížeč překreslit, než zase obsadíme hlavní vlákno. Ve skryté záložce se nepřekresluje, tam jen pokračuje. */
export const paint = () => new Promise<void>((ok) => {
  const t = setTimeout(ok, 120);
  requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); ok(); }, 0));
});
export function finish() {
  progress(1, '');
  root.classList.add('done');
  setTimeout(() => root.remove(), 1300);
}
export const remove = () => root.remove();
