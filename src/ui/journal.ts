const KEY = 'cormorant.journal.v1';
interface Data { places: string[]; fish: Record<string, number>; muted: boolean; time: number; /** Kolik lidí dostalo nadílku a kolikrát už hra napověděla, že to jde. */ gifts: number; psst: number }

/** Cestovní deník – ukládá se jen lokálně v prohlížeči. */
export class Journal {
  data: Data = { places: [], fish: {}, muted: false, time: 0, gifts: 0, psst: 0 };
  constructor() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Data> | null;
      if (d && Array.isArray(d.places) && d.fish && typeof d.fish === 'object') this.data = { ...this.data, ...d };
    } catch { /* soukromý režim nebo poškozená data: začneme znovu */ }
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* nelze uložit */ } }
  /** true = nové místo */
  visit(id: string) {
    if (this.data.places.includes(id)) return false;
    this.data.places.push(id);
    this.save();
    return true;
  }
  gift() { this.data.gifts++; this.save(); }
  catch(id: string) {
    const n = (this.data.fish[id] = (this.data.fish[id] ?? 0) + 1);
    this.save();
    return n === 1;
  }
}
