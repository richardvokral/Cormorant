import { PLACES, SPECIES } from '../sim/places';
import type { Gestures } from '../input/gestures';
import type { Journal } from './journal';

const ICON = {
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path class="on" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/><path class="off" d="m17 9.5 5 5m0-5-5 5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  photo: '<path d="M4 8h3l1.6-2.5h6.8L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.4"/>',
  book: '<path d="M12 6.5C10 5 7 4.6 4 5v13c3-.4 6 0 8 1.500 2-1.500 5-1.900 8-1.500V5c-3-.4-6 0-8 1.500zm0 0v13"/>',
};
const el = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };

const HOW = [
  ['Táhni prstem', 'Do stran zatáčíš, nahoru stoupáš, dolů klesáš. Když pustíš, let se srovná.'],
  ['Klepni', 'Vzlétne, nebo za letu silněji zabere křídly.'],
  ['Dvakrát klepni nad pevninou', 'Přistane a začne si sušit křídla.'],
  ['Dvakrát klepni nízko nad vodou', 'Dosedne na hladinu a odpočívá.'],
  ['Dvakrát klepni výš nad vodou', 'Složí křídla a střemhlav se vrhne pro rybu. Potřebuje k tomu hloubku: v tyrkysové mělčině u břehu jen dosedne, loví tam, kde voda tmavne.'],
  ['Bílý kroužek', 'Míříš na loď, kůl, střechu nebo skálu. Dvakrát klepni a dosedne přesně tam. Na plachetnici se svezeš.'],
  ['Na hladině', 'Klepnutím vzlétne, dvojím klepnutím se potopí.'],
  ['Vsedě', 'Táhni do stran a rozhlédneš se.'],
  ['Nedělej nic', 'Po chvíli letí sám na vyhlídkovou trasu.'],
  ['Klepni dvěma prsty', 'To si nech na plnou pláž.'],
] as const;
const KEYS = 'Na počítači: šipky nebo WASD, mezerník místo klepnutí, E místo dvojího klepnutí, pravé tlačítko nebo P místo dvou prstů.';

export interface HudActions { mute(): boolean; time(): string; photo(): void }

export class Hud {
  private root = el(`<div class="hud">
    <div class="title"><h1>Cormorant</h1><p>Mediterranean Escape</p><p class="pf"><b>PF 2027</b>Ríša &amp; Míša</p><p class="start">Dotkni se a leť</p></div>
    <nav>
      <button data-a="sound" aria-label="Zvuk" title="Zvuk"><svg viewBox="0 0 24 24">${ICON.sound}</svg></button>
      <button data-a="sun" aria-label="Denní doba" title="Denní doba"><svg viewBox="0 0 24 24">${ICON.sun}</svg></button>
      <button data-a="photo" aria-label="Pohlednice" title="Pohlednice"><svg viewBox="0 0 24 24">${ICON.photo}</svg></button>
      <button data-a="book" aria-label="Cestovní deník" title="Cestovní deník"><svg viewBox="0 0 24 24">${ICON.book}</svg></button>
    </nav>
    <div class="toast" role="status"></div><div class="hint"></div>
    <div class="stick"><i></i></div>
    <div class="peek"><div class="win"></div><p><b></b><span></span></p></div>
    <section class="book" hidden><div class="page"></div></section>
  </div>`);
  private q = (s: string) => this.root.querySelector(s) as HTMLElement;
  private toastTimer = 0;
  private hints: string[] = [];
  private hintTimer = 0;
  private live = false;

  constructor(parent: HTMLElement, private journal: Journal, actions: HudActions) {
    parent.append(this.root);
    // Ve vloženém rámu prohlížeč nedovolí stahování ani sdílení
    if (self !== top) this.q('[data-a=photo]').remove();
    const sound = this.q('[data-a=sound]');
    sound.classList.toggle('muted', journal.data.muted);
    this.q('nav').addEventListener('click', (e) => {
      const b = (e.target as Element).closest('button');
      if (!b) return;
      b.blur();
      switch (b.dataset.a) {
        case 'sound': sound.classList.toggle('muted', actions.mute()); break;
        case 'sun': this.toast(actions.time()); break;
        case 'photo': actions.photo(); break;
        case 'book': this.openBook(); break;
      }
    });
    this.q('.book').addEventListener('click', () => { this.q('.book').hidden = true; });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') this.q('.book').hidden = true; });
  }

  /** První vzlet: zmizí nadpis a postupně se ukáže nápověda. Další vzlety ji už neopakují. */
  started() {
    if (this.root.classList.contains('flying')) return;
    this.root.classList.add('flying');
    const touch = matchMedia('(pointer: coarse)').matches;
    this.hints = touch
      ? ['Táhni prstem kamkoliv a zatáčej', 'Klepni a kormorán zabere křídly', 'Dvakrát klepni a přistane: na zemi, na vodě i na lodi', 'Dvakrát klepni výš nad mořem a loví ryby']
      : ['Táhni myší, nebo použij šipky', 'Klik nebo mezerník: zabere křídly', 'Dvojklik nebo E: přistání na zemi, na vodě i na lodi', 'Dvojklik výš nad mořem: lov ryb'];
    clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => this.nextHint(), 1500);
  }
  private nextHint() {
    const h = this.hints.shift();
    if (h) this.hint(h, 4200);
  }
  /** Věta dole na obrazovce. Přeruší právě ukazovanou, zbytek nápovědy pokračuje až po ní. */
  hint(text: string, ms = 6000) {
    const n = this.q('.hint');
    clearTimeout(this.hintTimer);
    n.textContent = text;
    n.classList.add('show');
    this.hintTimer = window.setTimeout(() => { n.classList.remove('show'); this.hintTimer = window.setTimeout(() => this.nextHint(), 5000); }, ms);
  }
  /** Tajná nápověda; `false`, když se ještě ukazuje ta běžná. */
  psst() {
    if (this.hints.length || this.q('.hint').classList.contains('show')) return false;
    this.hint(matchMedia('(pointer: coarse)').matches ? 'Psst… klepni dvěma prsty' : 'Psst… klikni pravým tlačítkem');
    return true;
  }

  /** Pohlednice v rohu: rám kreslí HTML, obrázek do něj hra. `live` = false ukáže jen text. */
  openPeek(live: boolean) {
    const p = this.q('.peek');
    p.classList.add('show');
    p.classList.toggle('plain', !live);
    p.classList.remove('said');
    this.live = live;
  }
  sayPeek(text: string, note: string) {
    const p = this.q('.peek');
    p.querySelector('b')!.textContent = text;
    p.querySelector('span')!.textContent = note;
    p.classList.add('said');
  }
  closePeek() { this.q('.peek').classList.remove('show'); this.live = false; }
  /** Kam na stránce patří obrázek, nebo null. */
  peekRect() { return this.live ? this.q('.win').getBoundingClientRect() : null; }

  toast(title: string, note = '') {
    const t = this.q('.toast');
    t.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }), Object.assign(document.createElement('span'), { textContent: note }));
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove('show'), 3600);
  }
  stick(g: Gestures, visible: boolean) {
    const s = this.q('.stick');
    s.classList.toggle('show', visible);
    if (!visible) return;
    s.style.transform = `translate(${g.origin.x}px, ${g.origin.y}px)`;
    (s.firstElementChild as HTMLElement).style.transform = `translate(${g.point.x - g.origin.x}px, ${g.point.y - g.origin.y}px)`;
  }
  flash() { this.root.classList.remove('flash'); void this.root.offsetWidth; this.root.classList.add('flash'); }

  private openBook() {
    const d = this.journal.data;
    const places = PLACES.map((p) => (d.places.includes(p.id) ? `<li><b>${p.name}</b><span>${p.note}</span></li>` : '<li class="no"><b>?</b><span>Zatím neobjeveno</span></li>')).join('');
    const fish = SPECIES.map((s) => {
      const n = d.fish[s.id] ?? 0;
      return n ? `<li><i style="background:#${s.color.toString(16).padStart(6, '0')}"></i><b>${s.name}</b><span>${n}×</span></li>` : '<li class="no"><i></i><b>?</b><span></span></li>';
    }).join('');
    this.q('.page').innerHTML = `<h2>Cestovní deník</h2><h3>Jak létat</h3><dl>${HOW.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl><p class="keys">${KEYS}</p><h3>Místa ${d.places.length}/${PLACES.length}</h3><ul>${places}</ul><h3>Ryby ${Object.keys(d.fish).length}/${SPECIES.length}</h3><ul class="fish">${fish}</ul>${d.gifts ? `<h3>Nadílka</h3><p class="keys">Štěstí shůry potkalo ${d.gifts === 1 ? 'jednoho člověka' : `${d.gifts} ${d.gifts < 5 ? 'lidi' : 'lidí'}`}.</p>` : ''}`;
    this.q('.book').hidden = false;
  }
}
