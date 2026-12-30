/** Co zasažení volají: španělsky, pod tím česky. */
import type { Victim } from '../entities/people';

type Line = readonly [string, string];
const ADULT: Line[] = [['¡Oye!', 'Hej!'], ['¡Qué asco!', 'Fuj!'], ['¡Madre mía!', 'Matko moje!'], ['¡Mi pelo!', 'Moje vlasy!'], ['¡No puede ser!', 'To snad ne!'], ['¡Pajarraco!', 'Ptačisko jedno!']];
const LYING: Line[] = [['¡Mi siesta!', 'Moje siesta!'], ['¡Mi bronceado!', 'Moje opálení!'], ['¡Qué asco!', 'Fuj!'], ['¡Oye, tú!', 'Hej, ty tam!']];
const KID: Line[] = [['¡Jajaja!', 'Chachacha!'], ['¡Otra vez!', 'Ještě jednou!'], ['¡Mamá, mira!', 'Mami, koukej!']];

/** První zásah prozradí, proč se na nás nikdo nezlobí doopravdy. */
const FIRST: Line = ['¡Dicen que da suerte!', 'Prý to nosí štěstí!'];

let last: Line | null = null;
export function phrase(v: Victim, first: boolean): Line {
  if (first && !v.kid) return FIRST;
  const all = (v.kid ? KID : v.lower === 'stand' ? ADULT : LYING).filter((l) => l !== last);
  return (last = all[Math.floor(Math.random() * all.length)]!);
}
