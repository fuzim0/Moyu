import { chromium } from "playwright";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4203";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const a = await context.newPage();
const b = await context.newPage();
const errors = [];
for (const [name, page] of [["A", a], ["B", b]]) {
  page.on("pageerror", (error) => { errors.push(name + ": " + error.message); console.error(name, "PAGEERROR", error.message); });
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    if (msg.text().includes("409") || msg.text().includes("Conflict")) return;
    errors.push(name + ": " + msg.text());
    console.error(name, "CONSOLE", msg.text());
  });
}

async function dismissWelcome(page) {
  if (await page.locator(".welcome-modal").count()) {
    await page.getByRole("button", { name: "开始使用" }).click();
    await page.waitForSelector(".welcome-modal", { state: "detached" });
  }
}
async function apiJson(path, options = {}) {
  const res = await fetch(BASE + "/api" + path, {
    ...options,
    headers: { "x-moyu-client": "test", ...(options.headers || {}) },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
  return data;
}

await a.goto(BASE + "/?e2e=1", { waitUntil: "networkidle" });
await a.waitForSelector(".page-title-input");
await dismissWelcome(a);
await a.keyboard.press("Control+n");
await a.waitForTimeout(500);
const uniqueTitle = "多窗口同步测试-" + Date.now();
await a.locator(".page-title-input").fill(uniqueTitle);
await a.waitForTimeout(800);
const boot = await apiJson("/boot");
const page = boot.pages.find((item) => item.title === uniqueTitle);
assert.ok(page, "page created");
await a.waitForFunction(() => Boolean(window.__moyuEditor));
await a.evaluate(() => window.__moyuEditor.commands.setContent("<p>初始内容</p>"));
await a.waitForTimeout(1400);

await b.goto(BASE + "/?e2e=1#/page/" + page.id, { waitUntil: "networkidle" });
await b.waitForSelector(".page-title-input");
await dismissWelcome(b);
await b.waitForFunction(() => Boolean(window.__moyuEditor));
assert.ok((await b.evaluate(() => window.__moyuEditor.getText())).includes("初始内容"), "B should load initial content");
console.log("B_INITIAL_OK");

// Clean remote update should sync into B automatically.
await a.evaluate(() => window.__moyuEditor.commands.setContent("<p>来自窗口 A 的更新</p>"));
await a.waitForTimeout(1500);
await b.waitForTimeout(1200);
const bText = await b.evaluate(() => window.__moyuEditor.getText());
assert.ok(bText.includes("来自窗口 A 的更新"), "B should receive A update automatically, got: " + bText);
console.log("CLEAN_SYNC_OK");

// Conflict: B has unsaved edits, external A save arrives.
await b.evaluate(() => {
  const ed = window.__moyuEditor;
  ed.commands.focus("end");
  ed.commands.insertContent("<p>来自窗口 B 尚未保存</p>");
});
await b.waitForTimeout(120);
const latest = await apiJson("/pages/" + page.id + "/content");
await apiJson("/pages/" + page.id + "/content", {
  method: "PUT",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    expectedVersion: latest.version,
    text: "A 在 B 未保存时提交",
    doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "A 在 B 未保存时提交" }] }] },
  }),
});
await b.waitForTimeout(1600);
assert.equal(await b.locator(".draft-banner.conflict").count(), 1, "B should show conflict banner");
console.log("CONFLICT_BANNER_OK");
await b.screenshot({ path: "C:/AI/work/conflict-ui.png" });
await b.getByRole("button", { name: "载入最新" }).click();
await b.waitForTimeout(600);
assert.ok((await b.evaluate(() => window.__moyuEditor.getText())).includes("A 在 B 未保存时提交"), "B should load latest");
assert.equal(await b.locator(".draft-banner.conflict").count(), 0);
console.log("LOAD_LATEST_OK");

// Force keep local version in another conflict.
await b.evaluate(() => {
  const ed = window.__moyuEditor;
  ed.commands.focus("end");
  ed.commands.insertContent("<p>B 的最终保留版本</p>");
});
await b.waitForTimeout(120);
const latest2 = await apiJson("/pages/" + page.id + "/content");
await apiJson("/pages/" + page.id + "/content", {
  method: "PUT",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    expectedVersion: latest2.version,
    text: "A 的又一次更新",
    doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "A 的又一次更新" }] }] },
  }),
});
await b.waitForTimeout(1600);
assert.equal(await b.locator(".draft-banner.conflict").count(), 1);
await b.getByRole("button", { name: "保留我的" }).click();
await b.waitForTimeout(1200);
const finalContent = await apiJson("/pages/" + page.id + "/content");
assert.ok(finalContent.text.includes("B 的最终保留版本"), "force save should persist B content");
assert.equal(await b.locator(".draft-banner.conflict").count(), 0);
console.log("KEEP_MINE_OK");

// Theme change should sync to the other window.
const themeBefore = await b.evaluate(() => document.documentElement.dataset.theme);
await a.locator(".sidebar-footer-button.icon-only").first().click();
await b.waitForTimeout(900);
const themeAfter = await b.evaluate(() => document.documentElement.dataset.theme);
assert.notEqual(themeBefore, themeAfter, "theme change should sync across windows");
console.log("THEME_SYNC_OK", themeBefore, "->", themeAfter);

assert.equal(errors.length, 0, "runtime errors: " + errors.join(" | "));
await browser.close();
console.log("MULTI-WINDOW TEST PASSED");