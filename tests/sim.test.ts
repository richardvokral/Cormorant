import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/sim/autopilot';
import { Bird, TUNING } from '../src/sim/bird';
import { Colliders } from '../src/sim/colliders';
import { Droppings, type Landing, type Target } from '../src/sim/droppings';
import { PLACES } from '../src/sim/places';
import { COAST_PROFILE, COAST_ROAD, ROADS, STREETS, roadDist } from '../src/sim/roads';
import { FARO, inlandPoint, terrainHeight } from '../src/sim/terrain';

const DT = 1 / 60;
const idle = { x: 0, y: 0, brake: false };
function flying(x = 0, y = 10, z = 300, yaw = Math.PI / 2) {
  const world = new Colliders(), b = new Bird(world);
  b.perchAt({ x, y, z }, yaw);
  b.tap();
  return { b, world };
}
const run = (b: Bird, s: number, steer = idle) => { for (let i = 0; i < s * 60; i++) b.update(DT, steer); };

describe('svět', () => {
  it('má moře na jihu, pevninu na severu a maják na útesu', () => {
    expect(terrainHeight(0, 400)).toBeLessThan(-8);
    expect(terrainHeight(0, -400)).toBeGreaterThan(5);
    expect(terrainHeight(FARO.x, FARO.z)).toBeGreaterThan(30);
  });
  it('inlandPoint leží na pevnině', () => {
    for (let x = -330; x < 180; x += 30) {
      const p = inlandPoint(x, 50);
      expect(terrainHeight(p.x, p.z)).toBeGreaterThan(1);
    }
  });
});

describe('let', () => {
  it('bez dotyku letí rovně cestovní rychlostí', () => {
    const { b } = flying();
    run(b, 12);
    expect(Math.abs(b.bank)).toBeLessThan(0.02);
    expect(Math.abs(b.pitch)).toBeLessThan(0.03);
    expect(b.speed).toBeCloseTo(TUNING.cruise, 0);
  });
  it('nejdřív se nakloní, potom zatočí doprava', () => {
    const { b } = flying();
    run(b, 5);
    const yaw = b.yaw;
    run(b, 0.12, { x: 1, y: 0, brake: false });
    expect(b.bank).toBeGreaterThan(0.08);
    expect(Math.abs(b.yaw - yaw)).toBeLessThan(0.03);
    run(b, 1, { x: 1, y: 0, brake: false });
    expect(b.yaw).toBeLessThan(yaw - 0.4);
  });
  it('v klesání zrychlí a nad vodou se sám srovná', () => {
    const { b } = flying(0, 60);
    run(b, 2.2, { x: 0, y: -1, brake: false });
    expect(b.speed).toBeGreaterThan(TUNING.cruise + 2);
    run(b, 6, { x: 0, y: -1, brake: false });
    expect(b.mode).toBe('flying');
    expect(b.pos.y).toBeGreaterThan(0.2);
    expect(b.pos.y).toBeLessThan(2);
  });
  it('nikdy neproletí terénem ani neuteče z mapy', () => {
    for (let k = 0; k < 12; k++) {
      const { b, world } = flying(100, 5, 250, (k / 12) * Math.PI * 2);
      for (let i = 0; i < 150 * 60; i++) {
        b.update(DT, idle);
        expect(b.pos.y).toBeGreaterThan(world.solid(b.pos.x, b.pos.z));
      }
      expect(Math.hypot(b.pos.x, b.pos.z)).toBeLessThan(1300);
    }
  });
});

describe('stavy', () => {
  it('potopí se a zase vyletí', () => {
    const { b } = flying(0, 8);
    run(b, 2);
    const events: string[] = [];
    b.onEvent = (e) => events.push(e);
    expect(b.dive()).toBe(true);
    run(b, 12);
    expect(events).toEqual(['splash-in', 'splash-out']);
    expect(b.mode).toBe('flying');
  });
  it('nad pevninou se nepotápí', () => {
    expect(flying(0, 40, -400).b.dive()).toBe(false);
  });
  it('když lovit nejde, řekne proč', () => {
    const at = (y: number, z: number) => { const { b } = flying(0, y, z); run(b, 0.8); return b; };
    const shore = inlandPoint(0, 0).z, shallow = at(8, shore + 22);
    expect(shallow.act()).toBe('shallow');
    expect(shallow.mode).toBe('landing');
    expect(at(90, 300).act()).toBe('high');
    expect(at(8, 300).act()).toBe('dive');
    const rest = at(8, shore + 22);
    rest.mode = 'floating';
    expect(rest.act()).toBe('shallow');
  });
  it('dosedne na vodu a na nabídnuté místo', () => {
    const a = flying(0, 6).b;
    run(a, 2); a.startLanding(); run(a, 12);
    expect(a.mode).toBe('floating');
    const { b, world } = flying(0, 6);
    world.perch(-70, 3, 302);
    run(b, 2); b.startLanding(); run(b, 12);
    expect(b.mode).toBe('perched');
    expect(b.pos.x).toBeCloseTo(-70, 1);
  });
  it('dvojklik nad vodou: nízko dosedne, vysoko loví', () => {
    const low = flying(0, 1.5).b;
    run(low, 4); run(low, 3, { x: 0, y: -0.6, brake: false });
    expect(low.pos.y).toBeLessThan(TUNING.diveHeight);
    low.tap(); run(low, 0.2);
    expect(low.act()).toBe('land');
    run(low, 12);
    expect(low.mode).toBe('floating');
    // z hladiny se dvojklikem potopí
    low.tap(); run(low, 0.15);
    expect(low.act()).toBe('dive');

    const high = flying(0, 14).b;
    run(high, 2); high.tap(); run(high, 0.2);
    expect(high.act()).toBe('dive');
  });
  it('dvojklik nad pevninou přistane na zem', () => {
    for (const [x, z] of [[0, -420], [-900, 100], [800, -300]] as const) {
      const { b, world } = flying(x, terrainHeight(x, z) + 15, z);
      run(b, 2);
      expect(b.act()).toBe('land');
      run(b, 12);
      expect(b.mode).toBe('perched');
      expect(b.pos.y).toBeCloseTo(world.solid(b.pos.x, b.pos.z), 1);
    }
  });
  it('dosedne na jedoucí loď a veze se s ní', () => {
    const { b, world } = flying(0, 9);
    run(b, 1.5);
    const deck = world.perch(b.pos.x - 40, 1.2, b.pos.z);
    deck.heading = 0;
    expect(b.aim()).toBe(deck);
    expect(b.act()).toBe('land');
    for (let i = 0; i < 15 * 60; i++) { deck.x -= 2.5 * DT; deck.heading! += 0.02 * DT; b.update(DT, idle); }
    expect(b.mode).toBe('perched');
    expect(Math.hypot(b.pos.x - deck.x, b.pos.z - deck.z)).toBeLessThan(0.01);
    b.tap();
    expect(b.mode).toBe('flying');
  });
  it('autopilot oblétne většinu míst', () => {
    const { b } = flying(285, 4, 80);
    const ap = new Autopilot(), seen = new Set<string>();
    for (let i = 0; i < 420 * 60; i++) {
      b.update(DT, ap.steer(b));
      for (const p of PLACES) if (Math.hypot(b.pos.x - p.x, b.pos.z - p.z) < p.r) seen.add(p.id);
    }
    expect(seen.size).toBeGreaterThanOrEqual(6);
  });
});

describe('nadílka', () => {
  const drop = (b: Bird, world: Colliders, targets: Target[], move?: (dt: number) => void) => {
    const hits: Landing[] = [], d = new Droppings(world, (x, z, r) => targets.find((t) => Math.hypot(t.x - x, t.z - z) < r) ?? null);
    const ok = d.release(b);
    for (let i = 0; i < 300 && d.drops.length; i++) { move?.(DT); d.update(DT, (l) => hits.push(l)); }
    return { ok, hits };
  };
  it('sama se dotáhne na člověka poblízku, i když jde', () => {
    const p = inlandPoint(0, 25), { b, world } = flying(p.x, 12, p.z);
    run(b, 0.5);
    const t: Target = { kind: 'person', x: b.pos.x - 9, y: 3, z: b.pos.z + 3 }, { hits } = drop(b, world, [t], (dt) => { t.z += dt; });
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ on: 'target', target: t });
    expect(Math.hypot(hits[0]!.at.x - t.x, hits[0]!.at.z - t.z)).toBeLessThan(0.1);
  });
  it('bez cíle dopadne na zem nebo do vody', () => {
    const p = inlandPoint(0, 25), land = flying(p.x, 14, p.z), sea = flying(0, 10, 300);
    expect(drop(land.b, land.world, []).hits.map((h) => h.on)).toEqual(['ground']);
    expect(drop(sea.b, sea.world, []).hits.map((h) => h.on)).toEqual(['water']);
  });
  it('při lovu ani na hladině nejde', () => {
    for (const mode of ['diving', 'underwater', 'floating'] as const) { const { b, world } = flying(); b.mode = mode; expect(drop(b, world, []).ok).toBe(false); }
  });
});

describe('cesty', () => {
  it('vedou po souši a souvisle', () => {
    for (const r of ROADS) r.pts.forEach(([x, z], i) => {
      expect(terrainHeight(x, z), `${r.kind} ${x.toFixed()},${z.toFixed()}`).toBeGreaterThan(1);
      if (i) expect(Math.hypot(x - r.pts[i - 1]![0], z - r.pts[i - 1]![1])).toBeLessThan(26);
    });
  });
  it('pobřežní silnice nemá ostré zatáčky, prudká stoupání ani příčný sklon', () => {
    const { pts } = COAST_ROAD, K = 3;
    for (let i = K; i < pts.length - K; i++) {
      const [ax, az] = pts[i - K]!, [x, z] = pts[i]!, [bx, bz] = pts[i + K]!, at = `${x.toFixed()},${z.toFixed()}`;
      const u = [x - ax, z - az] as const, v = [bx - x, bz - z] as const, L = Math.hypot(...u) + Math.hypot(...v);
      const turn = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
      expect(L / 2 / Math.max(turn, 1e-6), `poloměr ${at}`).toBeGreaterThan(35);
      expect(Math.abs(COAST_PROFILE[i + K]! - COAST_PROFILE[i - K]!) / L, `stoupání ${at}`).toBeLessThan(0.13);
      for (const s of [-3, 3]) expect(Math.abs(terrainHeight(x - ((bz - az) / L) * s, z + ((bx - ax) / L) * s) - terrainHeight(x, z)), `sklon ${at}`).toBeLessThan(0.1);
    }
  });
  it('roadDist je na ose záporný a stranou kladný', () => {
    const [x, z] = COAST_ROAD.pts[60]!;
    expect(roadDist(x, z)).toBeLessThan(-2);
    expect(roadDist(0, 300)).toBe(12);
  });
  it('každá ulice ústí na pobřežní silnici', () => {
    for (const s of STREETS) { const p = inlandPoint(s, 48); expect(roadDist(p.x, p.z)).toBeLessThan(0); }
  });
});
