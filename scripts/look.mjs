// Visual check: open the built app, drive the oscillator, screenshot.
// Not part of the test suite — a pair of eyes for the developer.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const url = process.env.LAB_URL ?? "http://127.0.0.1:4173/";
const out = process.argv[2] ?? "shots";

await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  args: ["--autoplay-policy=no-user-gesture-required", "--use-angle=metal"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const logs = [];
page.on("console", (message) => logs.push(`${message.type()}: ${message.text()}`));
page.on("pageerror", (error) => logs.push(`pageerror: ${error.message}`));

await page.goto(url);
await page.waitForTimeout(400);
await page.mouse.click(900, 400);
await page.evaluate(() => window.__lab.setFrequency(440));
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/dock-440.png` });
console.log("state 440:", JSON.stringify(await page.evaluate(() => window.__lab.state())));

for (const hz of [200, 320, 520, 700, 900, 1000]) {
  await page.evaluate((f) => window.__lab.setFrequency(f), hz);
  await page.waitForTimeout(1200);
  const mode = await page.evaluate(() => window.__lab.state().mode);
  console.log(`${hz} Hz → (${mode?.m},${mode?.n}) s=${mode?.s} nominal=${mode?.hz}`);
}

await page.evaluate(() => window.__lab.setFrequency(440));
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/dock-explain.png` });
await page.click("details.explain summary");
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/dock-panel.png` });
console.log("logs:", logs.slice(0, 6).join("\n"));
await browser.close();
