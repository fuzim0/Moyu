import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 880 } });
await page.goto("http://127.0.0.1:4203/?e2e=1", { waitUntil: "networkidle" });
await page.waitForSelector(".sidebar");
if (await page.locator(".welcome-modal").count()) {
  await page.getByRole("button", { name: "开始使用" }).click();
  await page.waitForSelector(".welcome-modal", { state: "detached" });
}
if (!(await page.locator(".page-tab").count())) {
  await page.locator(".pages-section .section-add").click();
}
await page.waitForSelector(".page-title-input");
await page.keyboard.press("Control+n");
await page.waitForTimeout(400);
await page.locator(".page-view:not(.is-hidden) .page-title-input").fill("工具栏功能回归");
await page.waitForFunction(() => Boolean(window.__moyuEditor));
await page.evaluate(() => window.__moyuEditor.commands.setContent("<p>工具栏功能回归文本</p><p>第二段</p>"));
await page.waitForTimeout(300);
await page.evaluate(() => window.__moyuEditor.commands.setTextSelection({ from: 1, to: 8 }));
await page.waitForSelector(".bubble-toolbar-compact");
await page.locator('.bubble-button[title="加粗 (Ctrl+B)"]').dispatchEvent("mousedown");
await page.waitForTimeout(250);
assert.equal(await page.evaluate(() => window.__moyuEditor.isActive("bold")), true);
await page.locator(".bubble-block-trigger").click();
await page.waitForSelector(".block-type-menu");
await page.locator(".block-type-item", { hasText: "标题 1" }).first().click();
await page.waitForTimeout(350);
assert.equal(await page.evaluate(() => window.__moyuEditor.isActive("heading", { level: 1 })), true);
await page.keyboard.press("Control+z");
await page.waitForTimeout(250);
assert.equal(await page.evaluate(() => window.__moyuEditor.isActive("heading", { level: 1 })), false);
// Link editor
await page.evaluate(() => window.__moyuEditor.commands.setTextSelection({ from: 1, to: 5 }));
await page.waitForSelector(".bubble-toolbar-compact");
await page.locator('.bubble-button[title="普通链接"]').dispatchEvent("mousedown");
await page.waitForSelector(".bubble-toolbar-compact .link-editor input");
await page.locator(".bubble-toolbar-compact .link-editor input").fill("example.com");
await page.getByRole("button", { name: "应用" }).click();
await page.waitForTimeout(250);
assert.equal(await page.evaluate(() => window.__moyuEditor.isActive("link")), true);
// Slash menu still works
await page.evaluate(() => {
  const ed = window.__moyuEditor;
  ed.commands.focus("end");
  ed.commands.insertContent("<p></p>");
  ed.commands.insertContent("/");
});
await page.waitForSelector(".slash-menu");
assert.ok((await page.locator(".slash-item").count()) >= 10);
await page.keyboard.press("Escape");
console.log("TOOLBAR FORMAT TEST PASSED");
await browser.close();