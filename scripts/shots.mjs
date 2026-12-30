// Snímky hry z pevných míst: npm run build && npm run shots [-- filtr]
// Čas se posouvá ručně, takže výsledek nezávisí na rychlosti stroje.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const H = Math.PI / 2;
const P = { width: 412, height: 892 }, L = { width: 1100, height: 620 };
// steer: [x, y], sec: kolik sekund odsimulovat, act: akce na začátku
export const SHOTS = {
  start: { v: P, start: true, sec: 1 },
  drying: { v: L, start: true, sec: 9 },
  beach: { v: P, x: 200, y: 7, z: 40, yaw: H, sec: 3 },
  beachL: { v: L, x: 180, y: 9, z: 15, yaw: H, sec: 4 },
  turn: { v: P, x: 60, y: 14, z: 90, yaw: H, sec: 2.2, steer: [0.9, 0.1] },
  low: { v: L, x: 100, y: 3, z: 180, yaw: 2.1, sec: 5, steer: [0, -0.4] },
  town: { v: L, x: -60, y: 26, z: 60, yaw: 0, sec: 2 },
  marina: { v: L, x: 210, y: 16, z: 250, yaw: -0.7, sec: 3 },
  breakwater: { v: L, x: 330, y: 9, z: 250, yaw: 0.75, sec: 3 },
  cala: { v: P, x: -520, y: 20, z: 230, yaw: 0.2, sec: 3 },
  calaL: { v: L, x: -400, y: 24, z: 190, yaw: 1.0, sec: 3 },
  faro: { v: P, x: -640, y: 30, z: 480, yaw: 0.9, sec: 2 },
  isla: { v: L, x: 20, y: 20, z: 480, yaw: -2.3, sec: 2 },
  laguna: { v: P, x: 830, y: 30, z: 220, yaw: 0, sec: 2, steer: [0, -0.4] },
  dive: { v: P, x: 0, y: 6, z: 250, yaw: H, sec: 3.4, act: 'dive' },
  fish: { v: L, x: 800, y: 8, z: 190, yaw: 0.1, sec: 1.9, act: 'dive' },
  floating: { v: P, x: 60, y: 0, z: 60, yaw: 0.6, sec: 3, float: true },
  isla2: { v: P, x: 250, y: 12, z: 520, yaw: -3.7, sec: 1.5 },
  pinar: { v: L, x: -455, y: 26, z: 100, yaw: 0.2, sec: 1.2 },
  street: { v: P, x: -106, y: 5, z: -40, yaw: 0.1, sec: 1.5 },
  islaNear: { v: L, x: 95, y: 13, z: 560, yaw: -2.75, sec: 1.4 },
  faroNear: { v: L, x: -730, y: 16, z: 480, yaw: 0.75, sec: 1.2 },
  land: { v: L, x: -420, y: 32, z: 60, yaw: 0.3, sec: 14, act: 'land' },
  boat: { v: P, x: 100, y: 7, z: 95, yaw: 1.57, sec: 14, act: 'boat' },
  aim: { v: P, x: 100, y: 7, z: 95, yaw: 1.57, sec: 0.8, act: 'aim' },
  // Pták zblízka: cam = [vzdálenost, úhel od zádi, výška]
  heroFly: { v: L, x: 60, y: 9, z: 120, yaw: 1.57, sec: 3.3, cam: [2.6, 0.9, 0.9] },
  heroFront: { v: L, x: 60, y: 9, z: 120, yaw: 1.57, sec: 3.6, cam: [2.4, 2.5, 0.35] },
  heroDry: { v: L, x: 283, y: 3.6, z: 83.2, yaw: 1.45, sec: 6, fly: false, cam: [3, 0.5, 1.3] },
  heroSit: { v: L, x: 283, y: 3.6, z: 83.2, yaw: 1.45, sec: 1.4, fly: false, cam: [2.6, 1.9, 1.0] },
  heroDive: { v: L, x: 0, y: 12, z: 250, yaw: 1.57, sec: 0.6, act: 'dive', cam: [3, 1.2, 0.8] },
  heroSwim: { v: L, x: 60, y: 0, z: 90, yaw: 0.6, sec: 2, float: true, cam: [2.6, 1.0, 0.8] },
  colony: { v: L, x: 262, y: 5, z: 196, yaw: 0.9, sec: 0.7 },
  // Nadílka: chvíli po dopadu, s pohlednicí v rohu
  gift: { v: P, act: 'gift', sec: 1.6 },
  giftL: { v: L, act: 'gift', kid: true, sec: 1.6 },
  // Příboj, promenáda a silnice
  surf: { v: L, x: -40, y: 5, z: -40, yaw: 1.35, sec: 3 },
  surfP: { v: P, x: 60, y: 4, z: -58, yaw: 1.5, sec: 2.5 },
  promenade: { v: L, x: 40, y: 7, z: -128, yaw: 1.62, sec: 2 },
  streets: { v: L, x: -106, y: 50, z: -40, yaw: 0, sec: 1, steer: [0, -0.6] },
  road: { v: L, x: -600, y: 34, z: 60, yaw: -0.5, sec: 1.5 },
  dusk: { v: L, x: 190, y: 10, z: 60, yaw: 1.3, sec: 3, time: 'soumrak' },
  noon: { v: L, x: -480, y: 45, z: 260, yaw: 0.3, sec: 2, time: 'poledne' },
  high: { v: L, x: 100, y: 200, z: 500, yaw: 0.3, sec: 2, steer: [0, -0.3] },
};

// Vlastní port, aby šlo pustit víc běhů vedle sebe
const PORT = 4200 + (process.pid % 1500);
const filter = process.argv.slice(2);
mkdirSync('.shots', { recursive: true });
const server = await preview({ preview: { port: PORT }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: P });
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 1500)));
page.on('pageerror', (e) => console.log('PAGEERROR', e.stack));
await page.goto(`http://localhost:${PORT}/#debug`);
await page.waitForFunction(() => window.game && !document.getElementById('loader'), null, { timeout: 90000 });
for (const [name, s] of Object.entries(SHOTS)) {
  if (filter.length && !filter.includes(name)) continue;
  await page.setViewportSize(s.v);
  await page.evaluate((s) => {
    const g = window.game;
    dispatchEvent(new Event('resize'));
    g.renderer.setPixelRatio(1);
    if (!s.start && s.act !== 'gift') g.debugSet({ time: 'zlata', ...s });
    const step = (n) => { for (let i = 0; i < n; i++) g.tick(1 / 60); };
    const real = g.gestures.update;
    if (s.steer) g.gestures.update = () => { g.gestures.steer.x = s.steer[0]; g.gestures.steer.y = s.steer[1]; };
    if (s.float) { g.bird.mode = 'floating'; g.bird.modeTime = 0; }
    if (s.act === 'dive') { step(60); g.act(); }
    if (s.act === 'gift') {
      step(1);
      const v = g.ctx.people.victims.find((v) => v.kid === !!s.kid && v.lower === 'stand' && v.x < 500);
      g.debugSet({ x: v.x + 26, y: v.y + 9, z: v.z, yaw: Math.PI / 2, time: 'zlata' });
      for (let i = 0; i < 200 && g.droppings.aim(g.bird) !== v; i++) step(1);
      g.droppings.release(g.bird);
      while (g.droppings.drops.length) step(1);
    }
    if (s.act === 'land') { step(30); g.act(); }
    if (s.act === 'boat' || s.act === 'aim') {
      // Namíří na nejbližší jedoucí plachetnici; polohu dostane až prvním krokem
      step(1);
      const d = (p) => Math.hypot(p.x + 250, p.z - 420), deck = g.ctx.colliders.perches.filter((p) => p.heading !== undefined && p.y < 3 && d(p) > 140 && d(p) < 160).sort((a, b) => Math.abs(d(a) - 150) - Math.abs(d(b) - 150))[0];
      g.debugSet({ x: deck.x + 36, y: 5, z: deck.z, yaw: Math.PI / 2 });
      step(32);
      if (s.act === 'boat') g.act();
    }
    step(Math.round(s.sec * 60));
    g.gestures.update = real;
    if (s.cam) {
      const c = g.camera.cam, p = g.bird.pos, a = g.bird.yaw + s.cam[1], rest = g.bird.mode === 'perched' ? 0.8 : 0;
      c.position.set(p.x + Math.sin(a) * s.cam[0], p.y + s.cam[2] + rest * 0.5, p.z + Math.cos(a) * s.cam[0]);
      c.up.set(0, 1, 0);
      c.lookAt(p.x, p.y + rest, p.z);
    }
    // Součet za celý snímek, tedy i s pohledem v pohlednici
    g.renderer.info.autoReset = false;
    g.renderer.info.reset();
    g.render();
  }, s);
  if (!s.start) await page.addStyleTag({ content: '.title,.toast,.hint{display:none}.peek,.peek *{transition:none!important}' });
  await page.screenshot({ path: `.shots/${name}.png` });
  const info = await page.evaluate(() => { const g = window.game, r = g.renderer.info.render; return `${g.bird.mode} y=${g.bird.pos.y.toFixed(1)} v=${g.bird.speed.toFixed(1)} calls=${r.calls} tris=${(r.triangles / 1000).toFixed(0)}k`; });
  console.log(name, info);
}
await browser.close();
await server.close();
