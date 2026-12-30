/**
 * Tvar světa jako čistá funkce `terrainHeight(x, z)`: krajina z `land.ts` a v ní zářezy a náspy pobřežní silnice.
 * Používá ji fyzika letu, mesh terénu i shader moře (hloubka) – je to jediný zdroj pravdy.
 */
import { naturalHeight } from './land';
import { grade } from './roads';

export { BREAKWATER, FARO, HARBOR, ISLA, STACKS, WORLD_HALF, beachiness, coastSlope, coastZ, distToBreakwater, inlandPoint } from './land';

export const terrainHeight = (x: number, z: number) => grade(x, z, naturalHeight(x, z));
