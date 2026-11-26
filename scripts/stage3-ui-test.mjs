import { chromium } from "playwright";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4203";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1500, height: 940 } });
const errors = [];
page.on("pageerror", (e) => { errors.push(e.message); console.error("PAGEERROR", e.message); });
page.on("console", (m) => { if (m.type() === "error") { errors.push(m.text()); console.error("CONSOLE", m.text()); } });
const titleOf = async () => page.locator(".page-tab.active .page-tab-title").innerText();

const fixture = async (title) => {
  const response = await fetch(BASE + "/api/pages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-moyu-client": "stage3" },
    body: JSON.stringify({ title, kind: "doc" }),
  });
  assert.equal(response.ok, true, "fixture page creation failed");
  return response.json();
};
const pageA = await fixture("测试页面 A");
const pageB = await fixture("测试页面 B");

await page.goto(BASE + "/?e2e=1", { waitUntil: "networkidle" });
await page.waitForSelector(".sidebar");
if (await page.locator(".welcome-modal").count()) {
  await page.getByRole("button", { name: "开始使用" }).click();
  await page.waitForSelector(".welcome-modal", { state: "detached" });
}
await page.waitForTimeout(500);

// Navigation vs new tab semantics.
assert.equal(await page.locator(".page-meta").count(), 0, "page meta row should be removed");
assert.equal(await page.locator(".page-tab").count(), 1);
assert.ok((await page.locator(".pages-section").innerText()).includes("我的"), "pages section must be named 我的");
assert.ok((await page.locator(".pages-section").innerText()).includes("测试页面 A"));
const initialTabBox = await page.locator(".page-tab").first().boundingBox();
const initialPlusBox = await page.locator(".page-tab-new").boundingBox();
assert.ok(initialTabBox && initialPlusBox && initialPlusBox.x >= initialTabBox.x + initialTabBox.width - 1, "new-tab + must follow the last tab");
const firstTitle = await titleOf();
assert.equal(firstTitle, "测试页面 A");
const searchOpen = async (term) => {
  await page.keyboard.press("Control+K");
  await page.waitForSelector(".search-dialog-input");
  await page.locator(".search-dialog-input").fill(term);
  await page.waitForSelector(".search-result");
  await page.locator(".search-result").filter({ hasText: term }).first().click();
  await page.waitForTimeout(500);
};
await searchOpen("测试页面 B");
const otherTitle = await titleOf();
assert.equal(otherTitle, "测试页面 B");
assert.equal(await page.locator(".page-tab").count(), 1, "search navigation must not create a tab");
await searchOpen("测试页面 A");
const thirdTitle = await titleOf();
assert.equal(thirdTitle, "测试页面 A");
assert.equal(await page.locator(".page-tab").count(), 1, "search navigation must replace current tab");

// Plus opens page picker and creates a tab.
await page.locator(".page-tab-new").click();
await page.waitForSelector(".page-picker");
const pickRow = page.locator(".page-picker .picker-row").filter({ hasText: otherTitle }).first();
await pickRow.click();
await page.waitForFunction(() => document.querySelectorAll(".page-tab").length === 2, undefined, { timeout: 5000 });
assert.equal(await page.locator(".page-tab").count(), 2, "tab plus must create a tab");
assert.equal(await titleOf(), otherTitle);
// Selecting an already-open page must activate it, not duplicate.
await page.locator(".page-tab-new").click();
await page.waitForSelector(".page-picker");
await page.locator(".page-picker .picker-row").filter({ hasText: otherTitle }).first().click();
await page.waitForTimeout(700);
assert.equal(await page.locator(".page-tab").count(), 2, "already-open page must not duplicate tab");
assert.equal(await titleOf(), otherTitle);
console.log("TAB_NAV_OK", firstTitle, otherTitle, thirdTitle);

// Right panel at all target sizes; sidebar must remain in layout and close button accessible.
const openOutline = async () => {
  const button = page.locator('.page-view:not(.is-hidden) .page-topbar button[title="大纲"]');
  if (await page.locator(".page-view:not(.is-hidden) .right-panel").count() === 0) await button.click();
  await page.waitForTimeout(200);
};
const closeOutline = async () => {
  const close = page.locator(".page-view:not(.is-hidden) .right-panel-header .icon-button");
  assert.equal(await close.count(), 1);
  const box = await close.boundingBox();
  assert.ok(box && box.width > 8 && box.height > 8, "right panel close button not visible");
  await close.click();
  await page.waitForTimeout(150);
  assert.equal(await page.locator(".page-view:not(.is-hidden) .right-panel").count(), 0);
};
for (const width of [1500, 1200, 1100, 940, 800, 640]) {
  await page.setViewportSize({ width, height: width <= 640 ? 780 : 900 });
  await page.waitForTimeout(300);
  await openOutline();
  const metrics = await page.evaluate(() => {
    const sidebar = document.querySelector(".sidebar")?.getBoundingClientRect();
    const status = document.querySelector(".status-bar")?.getBoundingClientRect();
    const tab = document.querySelector(".page-tabs")?.getBoundingClientRect();
    const panel = document.querySelector(".page-view:not(.is-hidden) .right-panel")?.getBoundingClientRect();
    const close = document.querySelector(".page-view:not(.is-hidden) .right-panel-header .icon-button")?.getBoundingClientRect();
    const page = document.querySelector(".page-view:not(.is-hidden) .page-body");
    return { sidebar, status, tab, panel, close, doc: document.documentElement.scrollWidth, client: document.documentElement.clientWidth, bodyScroll: page?.scrollWidth ?? 0, bodyClient: page?.clientWidth ?? 0 };
  });
  assert.ok(metrics.sidebar && metrics.sidebar.width > 0, "sidebar disappeared at " + width);
  assert.ok(metrics.tab && metrics.tab.height > 20, "tabs disappeared at " + width);
  assert.ok(metrics.status && metrics.status.x >= metrics.sidebar.x + metrics.sidebar.width - 1, "status overlaps sidebar at " + width);
  assert.ok(metrics.panel && metrics.panel.width >= 180, "right panel too narrow at " + width);
  assert.ok(metrics.close && metrics.close.x >= 0 && metrics.close.x + metrics.close.width <= width, "right panel close is clipped at " + width);
  assert.ok(metrics.doc <= metrics.client + 2, "document overflow at " + width + ": " + metrics.doc + "/" + metrics.client);
  assert.ok(metrics.bodyScroll <= metrics.bodyClient + 2, "page overflow at " + width);
  await closeOutline();
  console.log("LAYOUT_OK", width, { sidebar: metrics.sidebar.width, panel: metrics.panel.width, statusX: metrics.status.x });
}
await page.setViewportSize({ width: 1500, height: 940 });
await page.waitForTimeout(300);

// Settings: footer has only Settings; shortcuts tab; no quota message; backup custom values; clear 3 step.
assert.equal(await page.locator(".sidebar-footer-button").count(), 1);
await page.locator(".sidebar-footer-button").first().click();
await page.waitForSelector(".settings-modal");
await page.locator(".settings-tab").filter({ hasText: "快捷键" }).click();
await page.waitForSelector(".settings-shortcuts");
assert.ok((await page.locator(".settings-shortcuts").innerText()).includes("Ctrl"));
assert.equal(await page.locator(".settings-shortcuts .shortcut-keys svg").count(), 0, "shortcut rows contain unexpected icon");
await page.locator(".settings-tab").filter({ hasText: "数据" }).click();
await page.waitForTimeout(400);
assert.equal(await page.getByText("无法读取浏览器存储配额，但数据仍保存在本地。").count(), 0);
assert.equal(await page.locator(".backup-enable-row").count(), 1);
assert.equal(await page.getByText("保存自动备份数量").count(), 0);
assert.ok(await page.getByText(/自动备份会全部保留/).count() === 1);
const interval = page.locator('.backup-config-item input[type="number"]').first();
assert.equal(await page.locator('.backup-config-item input[type="number"]').count(), 1);
await interval.fill("99999");
await interval.blur();
await page.waitForTimeout(500);
const saved = await page.evaluate(async () => (await fetch("/api/settings", { headers: { "x-moyu-client": "stage3" } })).json());
assert.equal(saved.backupIntervalMinutes, 99999);
assert.ok(await page.getByRole("button", { name: /打开本地应用数据库目录/ }).count() === 1);
await page.getByRole("button", { name: /清空重置/ }).click();
await page.waitForTimeout(200);
assert.ok(await page.getByText("这会清除本应用的全部本地数据").count() === 1);
await page.getByRole("button", { name: "继续" }).last().click();
await page.waitForTimeout(200);
const typed = page.locator(".clear-data-typing input");
assert.equal(await page.getByRole("button", { name: "继续" }).last().isDisabled(), true);
await typed.fill("清空重置");
await page.getByRole("button", { name: "继续" }).last().click();
await page.waitForTimeout(200);
assert.ok(await page.getByText("这是最后一次确认").count() === 1);
await page.getByRole("button", { name: "返回" }).last().click();
await page.waitForTimeout(150);
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
// close any modal
if (await page.locator(".overlay").count()) await page.keyboard.press("Escape");
console.log("SETTINGS_OK");

// Search hints removed; keyboard remains.
await page.keyboard.press("Control+k");
await page.waitForSelector(".search-modal");
assert.equal(await page.locator(".search-tips").count(), 0);
assert.equal(await page.locator(".search-esc").count(), 0);
assert.equal(await page.locator(".search-dialog-footer").count(), 0);
await page.keyboard.press("ArrowDown");
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
console.log("SEARCH_OK");

// Page icon: emoji and local image crop.
if (!(await page.locator(".tree-row.active").count())) {
  await page.locator(".pages-section .section-add").click();
  await page.waitForTimeout(600);
}
const activePageTitle = await titleOf();
const heading = page.locator(".page-view:not(.is-hidden) .page-heading");
await heading.hover();
const addIcon = page.locator(".page-view:not(.is-hidden) .page-icon-add");
if (await addIcon.count()) {
  await addIcon.click();
} else {
  await page.locator(".page-view:not(.is-hidden) .page-icon-current").click();
}
await page.waitForSelector(".page-icon-panel");
await page.locator(".page-icon-grid button").first().click();
await page.waitForTimeout(300);
assert.ok(await page.locator(".page-view:not(.is-hidden) .page-icon-current").count() === 1);
const emojiIcon = await page.locator(".page-view:not(.is-hidden) .page-icon-current").innerText();
assert.ok(emojiIcon.length > 0);
// Upload image and crop.
await page.locator(".page-view:not(.is-hidden) .page-icon-current").click();
await page.waitForSelector(".page-icon-panel");
await page.locator(".page-view:not(.is-hidden) .page-icon-picker input[type=file]").setInputFiles("C:/AI/work/docs/screenshots/app-icon.png");
await page.waitForSelector(".image-crop-stage");
const zoomBefore = Number(await page.locator(".image-crop-controls input[type=range]").inputValue());
await page.locator(".image-crop-stage").hover();
await page.mouse.wheel(0, -240);
await page.waitForTimeout(250);
const zoomAfter = Number(await page.locator(".image-crop-controls input[type=range]").inputValue());
assert.ok(zoomAfter > zoomBefore, "mouse wheel must zoom the image: " + zoomBefore + " -> " + zoomAfter);
await page.locator(".image-crop-stage").focus();
const beforeArrow = await page.locator(".image-crop-canvas").evaluate((canvas) => canvas.toDataURL());
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(150);
const afterArrow = await page.locator(".image-crop-canvas").evaluate((canvas) => canvas.toDataURL());
assert.notEqual(afterArrow, beforeArrow, "arrow keys must nudge the image");
await page.getByRole("button", { name: "使用这张图片" }).click();
await page.waitForTimeout(600);
const imageSrc = await page.locator(".page-view:not(.is-hidden) .page-icon-current img").getAttribute("src");
assert.ok(imageSrc && imageSrc.startsWith("data:image/"), "page icon image not persisted as data URL");
assert.ok(await page.locator(".tree-row.active .tree-icon img").count() > 0, "tree did not render image icon");
console.log("PAGE_ICON_OK", activePageTitle, imageSrc.length);

// Toolbar is multi-row and functions.
const editor = page.locator(".page-view:not(.is-hidden) .moyu-prosemirror");
await editor.click();
await page.keyboard.press("Control+End");
await page.keyboard.type("多行工具栏测试文字");
await page.waitForTimeout(200);
await page.evaluate(() => {
  const e = window.__moyuEditor;
  const text = e.getText();
  const start = text.indexOf("多行工具栏");
  e.commands.setTextSelection({ from: start + 1, to: start + 4 });
});
await page.waitForSelector(".bubble-toolbar-multiline");
const toolbar = await page.locator(".bubble-toolbar-multiline").boundingBox();
assert.ok(toolbar.width <= 330, "toolbar too wide: " + toolbar.width);
assert.ok(toolbar.height >= 70, "toolbar is not multi-row: " + toolbar.height);
assert.ok(await page.locator(".bubble-toolbar-multiline .bubble-button").count() >= 10);
await page.locator('.bubble-toolbar-multiline .bubble-button[title="加粗 (Ctrl+B)"]').click();
await page.waitForTimeout(200);
assert.equal(await page.evaluate(() => window.__moyuEditor.isActive("bold")), true);
await page.locator('.bubble-toolbar-multiline .bubble-button[title="更多格式"]').click();
await page.waitForSelector(".bubble-more-panel");
await page.getByTitle("深绿").click();
await page.waitForTimeout(250);
assert.equal(await page.evaluate(() => window.__moyuEditor.isActive("textStyle")), true);
await page.screenshot({ path: "C:/AI/work/docs/screenshots/stage3-toolbar.png" });
console.log("TOOLBAR_MULTIROW_OK", toolbar);

assert.equal(errors.length, 0, "runtime errors: " + errors.join(" | "));
await browser.close();
console.log("STAGE3 UI TEST PASSED");