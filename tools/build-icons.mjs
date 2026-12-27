// Run with node tools/build-icons.mjs after installing Playwright and Chromium.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const root = join(import.meta.dirname, '..');
const tape = await readFile(join(root, 'tape.svg'), 'base64');
const icons = [
  { file: 'icon.png', size: 512, rounded: true },
  { file: 'icon-192.png', size: 192, rounded: true },
  { file: 'icon-apple.png', size: 180 },
  // The cassette and stars extend at most 191 units from the centre of
  // tape.svg's 440-unit viewBox. 191 / 440 × 0.91 stays inside radius 40%.
  { file: 'icon-maskable.png', size: 512, maskable: true },
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const { file, size, rounded = false, maskable = false } of icons) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<!doctype html>
      <style>
        body { margin: 0 }
        main {
          width: 100vw;
          height: 100vh;
          display: grid;
          grid-template-columns: 100%;
          place-items: center;
          overflow: hidden;
          border-radius: ${rounded ? '21%' : '0'};
          background: radial-gradient(ellipse at 48% 38%, #4b346f, #291e41 50%, #100d19 90%);
        }
        img {
          width: ${maskable ? 91 : 116}vw;
          filter: drop-shadow(0 3vw 2vw #08041788);
        }
      </style>
      <main><img alt="" src="data:image/svg+xml;base64,${tape}"></main>`);
    await page.locator('img').evaluate(img => img.decode());
    await page.screenshot({ path: join(root, file), omitBackground: rounded });
  }
} finally {
  await browser.close();
}
