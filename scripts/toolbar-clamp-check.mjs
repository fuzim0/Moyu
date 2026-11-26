import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1320, height: 900 } });
await page.goto("http://127.0.0.1:4203/?e2e=1", { waitUntil: "networkidle" });
await page.waitForSelector(".page-title-input");
if (await page.locator(".welcome-modal").count()) {
  await page.getByRole("button", { name: "开始使用" }).click();
  await page.waitForSelector(".welcome-modal", { state: "detached" });
}
await page.waitForFunction(() => Boolean(window.__moyuEditor));
await page.evaluate(() => window.__moyuEditor.commands.setTextSelection({ from: 1, to: 8 }));
await page.waitForSelector(".bubble-toolbar-vertical");
const toolbar = await page.locator(".bubble-toolbar-vertical").boundingBox();
const sidebar = await page.locator(".sidebar").boundingBox();
console.log("TOOLBAR", toolbar, "SIDEBAR", sidebar);
assert.ok(toolbar.x >= sidebar.x + sidebar.width - 2, "toolbar must not overlap the sidebar");
await page.locator(".bubble-block-trigger").click();
await page.waitForSelector(".block-type-menu");
const menu = await page.locator(".block-type-menu").boundingBox();
console.log("MENU", menu);
assert.ok(menu.x >= toolbar.x + toolbar.width - 2 || menu.x + menu.width <= toolbar.x + 2, "type menu should sit beside the toolbar");
assert.ok(menu.y >= 0 && menu.y + menu.height <= 900, "type menu should remain in viewport");
await page.screenshot({ path: "C:/AI/work/toolbar-final-placement.png" });
await browser.close();
console.log("TOOLBAR PLACEMENT PASSED");
