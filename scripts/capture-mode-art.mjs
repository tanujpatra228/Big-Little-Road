// The pictures on the Play screen's mode cards, rendered by the game itself (no drawn art): a Scout in the air
// off the patio (Free drive), the F1 on the grid under the start gantry (Time trial), the Hauler at the terrace with
// the plank (Missions). Run again when the look of the game changes:
//   npm run build && npx vite preview --port 4173 &   then   NODE_PATH=$(npm root -g) node scripts/capture-mode-art.mjs
// Writes public/modes/{free,trial,missions}.jpg (800 x 480).
import { createRequire } from 'module';

// Playwright is not a project dependency: use any installed copy (NODE_PATH=$(npm root -g) for a global one).
const { chromium } = createRequire(import.meta.url)('playwright');

const base = process.argv[2] ?? 'http://localhost:4173';
const outDir = new URL('../public/modes/', import.meta.url).pathname;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

async function shot(name, query, setup, view, settleMs = 3500) {
  const page = await (await browser.newContext({ viewport: { width: 800, height: 480 } })).newPage();
  page.on('pageerror', (e) => console.log(name, 'page error:', e.message));
  await page.goto(`${base}/${query}`);
  await page.waitForFunction(() => !!window.__blr?.vehicle, null, { timeout: 120000 });
  await page.addStyleTag({ content: 'body>:not(canvas){display:none!important}' }); // the 3D view only
  await page.evaluate(setup);
  await page.evaluate((st) => {
    const o = window.__blr.orbit;
    if (!o.active) o.enter(0, 7.5, 3.2);
    o.state = st;
  }, view);
  await page.waitForTimeout(settleMs);
  await page.screenshot({ path: `${outDir}${name}.jpg`, type: 'jpeg', quality: 80 });
  console.log('wrote', name);
  await page.close();
}

await shot('trial', '?map=speedway&mode=trial&car=f1&quality=high', () => {}, { yaw: 0.5, pitch: 0.15, distance: 6 });
await shot('missions', '?map=backyard&quality=high&car=hauler', () => window.__blr.spawn('hauler', 19.5, -2.5, 2.2), { yaw: 0.2, pitch: 0.3, distance: 9 });
// Free drive: settle on the patio, then throw the car off its edge and catch it in the air.
{
  const page = await (await browser.newContext({ viewport: { width: 800, height: 480 } })).newPage();
  await page.goto(`${base}/?map=backyard&quality=high&car=scout`);
  await page.waitForFunction(() => !!window.__blr?.vehicle, null, { timeout: 120000 });
  await page.addStyleTag({ content: 'body>:not(canvas){display:none!important}' });
  await page.evaluate(() => {
    window.__blr.spawn('scout', 2, 4, 2.4);
    const o = window.__blr.orbit;
    o.enter(0, 7.5, 3.2);
    o.state = { yaw: 1.1, pitch: 0.12, distance: 5.5 };
  });
  await page.waitForTimeout(3500);
  await page.evaluate(() => {
    const b = window.__blr.vehicle.body;
    const t = b.translation();
    b.setTranslation({ x: t.x, y: t.y + 1.6, z: t.z }, true);
    b.setLinvel({ x: Math.sin(2.4) * 6, y: 3.5, z: Math.cos(2.4) * 6 }, true);
    b.setAngvel({ x: 0.8, y: 0, z: 0 }, true);
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}free.jpg`, type: 'jpeg', quality: 80 });
  console.log('wrote free');
}
await browser.close();
