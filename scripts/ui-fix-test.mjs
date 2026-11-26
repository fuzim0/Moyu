import { chromium } from "playwright";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4203";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 880 } });
const errors = [];
page.on("pageerror", (e) => { errors.push(e.message); console.error("PAGEERROR", e.message); });
page.on("console", (msg) => { if (msg.type() === "error" && !msg.text().includes("409")) { errors.push(msg.text()); console.error("CONSOLE", msg.text()); } });
await page.goto(BASE + "/?e2e=1", { waitUntil: "networkidle" });
await page.waitForSelector(".sidebar", { timeout: 20000 });
if (await page.locator(".welcome-modal").count()) {
  await page.getByRole("button", { name: "开始使用" }).click();
  await page.waitForSelector(".welcome-modal", { state: "detached" });
}
if (!(await page.locator(".page-tab").count())) {
  await page.locator(".pages-section .section-add").click();
  await page.waitForSelector(".page-title-input", { timeout: 10000 });
}

// Bottom +新建 is gone; database creation UI is gone.
assert.equal(await page.getByRole("button", { name: /新建数据库/ }).count(), 0);
const footerText = await page.locator(".sidebar-footer").innerText();
assert.ok(!footerText.includes("新建"), "footer must not contain +新建: " + footerText);
assert.ok(await page.locator(".pages-section .section-add").count() >= 1);

// Hover the first page row, create a child, verify hierarchy.
const firstRow = page.locator(".tree-row").first();
await firstRow.hover();
await page.waitForTimeout(150);
const addButton = firstRow.locator(".tree-add");
assert.equal(await addButton.count(), 1);
assert.ok(await addButton.isVisible());
await addButton.click();
await page.waitForTimeout(700);
const boot = await fetch(BASE + "/api/boot", { headers: { "x-moyu-client": "ui-fix" } }).then((r) => r.json());
const child = boot.pages.filter((p) => p.parentId !== null).sort((a, b) => b.createdAt - a.createdAt)[0];
assert.ok(child, "child page should exist");
const parent = boot.pages.find((p) => p.id === child.parentId);
assert.ok(parent, "child should have a parent");
console.log("CHILD_CREATED", child.title, "parent", parent.title);

// Top-level page creation remains available from the Pages header.
const beforeRoots = boot.pages.filter((p) => p.parentId === null).length;
await page.locator(".pages-section .section-add").click();
await page.waitForTimeout(700);
const boot2 = await fetch(BASE + "/api/boot", { headers: { "x-moyu-client": "ui-fix" } }).then((r) => r.json());
assert.equal(boot2.pages.filter((p) => p.parentId === null).length, beforeRoots + 1, "top-level page created");
console.log("ROOT_CREATED");

// Sidebar drag + persistence.
const sidebar = page.locator(".sidebar");
const widthBefore = (await sidebar.boundingBox()).width;
const resizer = page.locator(".sidebar-resizer");
const rbox = await resizer.boundingBox();
assert.ok(rbox, "resizer must exist");
await page.mouse.move(rbox.x + 3, rbox.y + 300);
await page.mouse.down();
await page.mouse.move(rbox.x + 83, rbox.y + 300, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(700);
const widthAfter = (await sidebar.boundingBox()).width;
assert.ok(widthAfter > widthBefore + 40, "sidebar should widen: " + widthBefore + " -> " + widthAfter);
await page.reload({ waitUntil: "networkidle" });
await page.waitForSelector(".sidebar");
await page.waitForTimeout(700);
const widthReload = (await page.locator(".sidebar").boundingBox()).width;
assert.ok(Math.abs(widthReload - widthAfter) < 8, "sidebar width should persist: " + widthAfter + " vs " + widthReload);
console.log("RESIZER_OK", widthBefore, widthAfter, widthReload);

// Responsive layout: no horizontal overflow / overlap at several sizes.
for (const width of [1100, 940, 800, 640]) {
  await page.setViewportSize({ width, height: 780 });
  await page.waitForTimeout(300);
  const metrics = await page.evaluate(() => {
    const body = document.querySelector(".page-view:not(.is-hidden) .page-body");
    const main = document.querySelector(".main-area");
    const side = document.querySelector(".sidebar");
    return {
      bodyScroll: body ? body.scrollWidth : 0,
      bodyClient: body ? body.clientWidth : 0,
      mainWidth: main ? main.getBoundingClientRect().width : 0,
      sideRight: side ? side.getBoundingClientRect().right : 0,
      mainLeft: main ? main.getBoundingClientRect().left : 0,
      docScroll: document.documentElement.scrollWidth,
      docClient: document.documentElement.clientWidth,
    };
  });
  assert.ok(metrics.docScroll <= metrics.docClient + 2, "document horizontal overflow at " + width + ": " + JSON.stringify(metrics));
  if (width > 860) assert.ok(metrics.mainLeft >= metrics.sideRight - 1, "main overlaps sidebar at " + width);
  console.log("RESPONSIVE", width, metrics);
}
await page.setViewportSize({ width: 1280, height: 880 });
await page.waitForTimeout(300);

// Compact toolbar on a fresh simple page.
await page.keyboard.press("Control+n");
await page.waitForTimeout(500);
await page.locator(".page-view:not(.is-hidden) .page-title-input").fill("工具栏回归");
await page.waitForFunction(() => Boolean(window.__moyuEditor));
await page.evaluate(() => window.__moyuEditor.commands.setContent("<p>选择这段文字测试浮动工具栏</p>"));
await page.evaluate(() => window.__moyuEditor.commands.setTextSelection({ from: 1, to: 8 }));
await page.waitForSelector(".bubble-toolbar-compact");
const tb = await page.locator(".bubble-toolbar-compact").boundingBox();
assert.ok(tb.width < 500, "toolbar too wide: " + tb.width);
assert.ok(tb.height >= 70 && tb.height <= 140, "toolbar is not multi-row compact: " + tb.height);
assert.equal(await page.locator('.bubble-toolbar-compact .bubble-button').count() >= 9, true);
await page.locator(".bubble-toolbar-compact .bubble-block-trigger").click();
await page.waitForSelector(".block-type-menu");
await page.screenshot({ path: "C:/AI/work/docs/screenshots/toolbar-compact.png" });
console.log("TOOLBAR_OK", tb);
await page.keyboard.press("Escape");
assert.equal(errors.length, 0, "runtime errors: " + errors.join(" | "));
await browser.close();
console.log("UI FIX TEST PASSED");