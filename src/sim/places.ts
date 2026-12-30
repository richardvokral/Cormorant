export interface Place { id: string; name: string; note: string; x: number; z: number; r: number; fish: string }

export const PLACES: readonly Place[] = [
  { id: 'marina', name: 'Marina', note: 'Lana cinkají o stěžně', x: 345, z: 70, r: 130, fish: 'mugil' },
  { id: 'playa', name: 'Playa Dorada', note: 'Teplý písek a slunečníky', x: -170, z: -55, r: 130, fish: 'sardina' },
  { id: 'pueblo', name: 'Pueblo', note: 'Barevné fasády nad pláží', x: -60, z: -190, r: 95, fish: 'sardina' },
  { id: 'cala', name: 'Cala Escondida', note: 'Průzračná voda mezi skalami', x: -565, z: 70, r: 85, fish: 'salpa' },
  { id: 'faro', name: 'Faro', note: 'Bílý maják na útesu', x: -806, z: 345, r: 105, fish: 'dorada' },
  { id: 'pinar', name: 'Pinar', note: 'Vůně borovic a cikády', x: -440, z: 45, r: 70, fish: 'salpa' },
  { id: 'isla', name: 'Isla', note: 'Nikdo tu není. Jen rackové.', x: 150, z: 640, r: 130, fish: 'obispo' },
  { id: 'laguna', name: 'Laguna', note: 'Teplá mělčina, ryby jsou dál od břehu', x: 830, z: 30, r: 130, fish: 'lubina' },
];

export interface Species { id: string; name: string; color: number; belly: number; size: number }
export const SPECIES: readonly Species[] = [
  { id: 'sardina', name: 'Sardinka', color: 0x5f8fb0, belly: 0xe8f0f2, size: 0.26 },
  { id: 'mugil', name: 'Cípal', color: 0x7d8a86, belly: 0xdcdcd0, size: 0.42 },
  { id: 'salpa', name: 'Salpa', color: 0xd9b84a, belly: 0xe9e6c8, size: 0.34 },
  { id: 'dorada', name: 'Pražma zlatá', color: 0xb9b5a0, belly: 0xf1e3a0, size: 0.44 },
  { id: 'obispo', name: 'Ostatkovec', color: 0xe0762f, belly: 0xf4c08a, size: 0.24 },
  { id: 'lubina', name: 'Mořčák', color: 0x8fa3ab, belly: 0xf2f4f2, size: 0.5 },
];

export function placeAt(x: number, z: number): Place | null {
  let best: Place | null = null, bd = 1;
  for (const p of PLACES) {
    const d = Math.hypot(x - p.x, z - p.z) / p.r;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
export function nearestPlace(x: number, z: number): Place {
  return PLACES.reduce((a, b) => (Math.hypot(x - a.x, z - a.z) < Math.hypot(x - b.x, z - b.z) ? a : b));
}
