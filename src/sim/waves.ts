/** Dlouhé vlny. Stejné parametry čte vertex shader moře (viz render/ocean.ts), aby lodě seděly na hladině. */
export const WAVES = [
  // směr x, směr z, vlnová délka, amplituda, rychlost
  [0.35, -0.94, 47, 0.2, 5.2],
  [-0.55, -0.83, 29, 0.12, 4.3],
  [0.9, -0.43, 17, 0.06, 3.4],
] as const;

export function waveHeight(x: number, z: number, t: number, seabed = -20) {
  const k = Math.min(1, Math.max(0, -seabed / 5));
  let y = 0;
  for (const [dx, dz, len, amp, sp] of WAVES) y += Math.sin(((x * dx + z * dz - sp * t) * Math.PI * 2) / len) * amp;
  return y * k;
}
