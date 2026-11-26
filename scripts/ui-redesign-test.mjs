import { chromium } from "playwright";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4203";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
const context = await browser.newContext({ viewport: { width: 1320, height: 940 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => { errors.push(error.message); console.error("PAGEERROR", error.message); });
page.on("console", (msg) => { if (msg.type() === "error") { errors.push(msg.text()); console.error("CONSOLE", msg.text()); } });
await page.goto(BASE + "/?e2e=1", { waitUntil: "networkidle" });
await page.waitForSelector(".sidebar", { timeout: 20000 });
if (await page.locator(".welcome-modal").count()) {
  await page.getByRole("button", { name: "开始使用" }).click();
  await page.waitForSelector(".welcome-modal", { state: "detached" });
}

// Sidebar rules
assert.equal(await page.locator(".sidebar-action").count(), 1);
assert.equal((await page.locator(".sidebar-action").first().innerText()).includes("搜索"), true);
assert.equal(await page.locator(".page-description-input").count(), 0);
assert.equal(await page.locator(".pages-section .section-add").count(), 0);
assert.ok((await page.locator(".sidebar-section-toggle").count()) >= 3);
console.log("SIDEBAR_RULES_OK");

// collapse favorites and persist
const favoritesSection = page.locator(".sidebar-section").filter({ hasText: "收藏" }).first();
if ((await favoritesSection.locator(".simple-page-row").count()) > 0) {
  await favoritesSection.locator(".sidebar-section-toggle").click();
}
await page.waitForTimeout(500);
assert.equal(await favoritesSection.locator(".simple-page-row").count(), 0);
await page.reload({ waitUntil: "networkidle" });
await page.waitForSelector(".sidebar");
await page.waitForTimeout(700);
const favoritesSection2 = page.locator(".sidebar-section").filter({ hasText: "收藏" }).first();
assert.equal(await favoritesSection2.locator(".simple-page-row").count(), 0, "collapsed section should persist");
console.log("COLLAPSE_PERSIST_OK");

// workspace logo upload + crop
await page.locator(".workspace-mark").click();
await page.waitForSelector(".logo-dropzone");
await page.locator(".modal input[type=file]").setInputFiles("C:/AI/work/logo-test.png");
await page.waitForSelector(".logo-crop-canvas");
await page.getByRole("button", { name: "保存头像" }).click();
await page.waitForTimeout(900);
assert.equal(await page.locator(".workspace-mark img").count(), 1);
const bootLogo = await fetch(BASE + "/api/boot", { headers: { "x-moyu-client": "test" } }).then((r) => r.json());
assert.ok(bootLogo.workspace.logo && bootLogo.workspace.logo.startsWith("data:image/png"), "logo persisted");
console.log("LOGO_UPLOAD_OK");

// editor vertical toolbar + block conversion on a fresh simple page
await page.keyboard.press("Control+n");
await page.waitForTimeout(600);
await page.locator(".page-title-input").fill("工具栏测试");
await page.waitForFunction(() => Boolean(window.__moyuEditor));
await page.evaluate(() => {
  const ed = window.__moyuEditor;
  ed.commands.setContent("<p>工具栏正文内容</p><p>第二段</p>");
});
await page.waitForTimeout(600);
const initialText = await page.evaluate(() => window.__moyuEditor.getText());
await page.evaluate(() => window.__moyuEditor.commands.setTextSelection({ from: 1, to: 6 }));
await page.waitForSelector(".bubble-toolbar-vertical");
assert.equal(await page.locator(".bubble-toolbar-vertical .bubble-row").count() >= 3, true);
assert.equal(await page.locator('.bubble-button[title="链接到页面"]').count(), 0);
await page.locator(".bubble-block-trigger").click();
await page.waitForSelector(".block-type-menu");
const typeCount = await page.locator(".block-type-item").count();
assert.ok(typeCount >= 10, "block type menu should list types, got " + typeCount);
await page.locator(".block-type-item", { hasText: "标题 1" }).first().click();
await page.waitForTimeout(700);
console.log("DEBUG_AFTER_HEADING", await page.evaluate(() => JSON.stringify({ json: window.__moyuEditor.getJSON(), active: window.__moyuEditor.isActive("heading", { level: 1 }), selection: window.__moyuEditor.state.selection.toJSON() })));
assert.equal(await page.evaluate(() => window.__moyuEditor.isActive("heading", { level: 1 })), true);
assert.ok((await page.evaluate(() => window.__moyuEditor.getText())).includes(initialText.slice(0, 8)), "text preserved");

await page.evaluate(() => window.__moyuEditor.commands.setTextSelection({ from: 1, to: 6 }));
await page.waitForSelector(".bubble-toolbar-vertical");
await page.locator(".bubble-block-trigger").click();
await page.waitForSelector(".block-type-menu");
await page.locator(".block-type-item", { hasText: "提示块" }).first().click();
await page.waitForTimeout(500);
assert.equal(await page.locator(".callout").count() >= 1, true);
assert.ok((await page.evaluate(() => window.__moyuEditor.getText())).includes(initialText.slice(0, 8)), "text preserved through callout conversion");
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
assert.equal(await page.locator(".callout").count(), 0);
console.log("TOOLBAR_BLOCK_CONVERT_OK");

// bold formatting still works from vertical toolbar
await page.evaluate(() => window.__moyuEditor.commands.setTextSelection({ from: 1, to: 6 }));
await page.waitForSelector(".bubble-toolbar-vertical");
await page.locator('.bubble-button[title="加粗 (Ctrl+B)"]').dispatchEvent("mousedown");
await page.waitForTimeout(400);
assert.equal(await page.evaluate(() => window.__moyuEditor.isActive("bold")), true);
await page.keyboard.press("Control+z");
console.log("TOOLBAR_FORMAT_OK");

// slash menu still works
await page.evaluate(() => {
  const ed = window.__moyuEditor;
  ed.commands.focus("end");
  ed.commands.insertContent("<p></p>");
  ed.commands.insertContent("/");
});
await page.waitForSelector(".slash-menu");
assert.ok((await page.locator(".slash-item").count()) >= 10);
await page.keyboard.press("Escape");
console.log("SLASH_MENU_OK");

// settings backup
await page.locator(".sidebar-footer-button", { hasText: "设置" }).click();
await page.waitForSelector(".settings-modal");
await page.getByRole("button", { name: "数据" }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: /立即备份到磁盘/ }).click();
await page.waitForTimeout(1600);
const backupRows = await page.locator(".backup-row").count();
assert.ok(backupRows >= 1, "backup row should appear");
const backupApi = await fetch(BASE + "/api/backups", { headers: { "x-moyu-client": "test" } }).then((r) => r.json());
assert.ok(backupApi.length >= 1 && backupApi[0].exists, "backup file should exist");
console.log("BACKUP_UI_OK", backupApi.length);
await page.screenshot({ path: "C:/AI/work/ui-redesign.png" });

assert.equal(errors.length, 0, "no runtime errors: " + errors.join(" | "));
await browser.close();
console.log("UI REDESIGN TEST PASSED");