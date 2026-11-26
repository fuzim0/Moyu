import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.connectOverCDP("http://127.0.0.1:9224");
const context = browser.contexts()[0];
const pages = context.pages().filter((p) => p.url().includes("127.0.0.1:4178"));
assert.ok(pages.length >= 1, "WebView2 page should exist");
const page = pages[0];
const errors = [];
page.on("pageerror", (error) => { errors.push(error.message); console.error("PAGEERROR", error.message); });
page.on("console", (msg) => { if (msg.type() === "error" && !msg.text().includes("409")) { errors.push(msg.text()); console.error("CONSOLE", msg.text()); } });
await page.waitForSelector(".sidebar", { timeout: 20000 });
console.log("SHELL_URL", page.url());
console.log("SHELL_TITLE", await page.title());
assert.ok((await page.title()).includes("墨屿"));
await page.screenshot({ path: "C:/AI/work/desktop-shell.png" });

// Reload with the test hook only for deterministic editor assertions.
await page.goto("http://127.0.0.1:4178/?desktop=1&e2e=1", { waitUntil: "networkidle" });
await page.waitForSelector(".page-title-input");
if (await page.locator(".welcome-modal").count()) {
  await page.getByRole("button", { name: "开始使用" }).click();
  await page.waitForSelector(".welcome-modal", { state: "detached" });
}
await page.waitForFunction(() => Boolean(window.__moyuEditor));
assert.equal(await page.locator(".bubble-toolbar-vertical").count(), 0, "toolbar hidden without selection");

// Ask the native bridge to open a second real window.
const response = await page.evaluate(() => new Promise((resolve) => {
  const id = "test-new-window";
  const listener = (event) => {
    try {
      const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      if (data && data.id === id) {
        window.chrome.webview.removeEventListener("message", listener);
        resolve(data);
      }
    } catch {}
  };
  window.chrome.webview.addEventListener("message", listener);
  window.chrome.webview.postMessage(JSON.stringify({ id, type: "new-window", payload: {} }));
  setTimeout(() => resolve({ timeout: true }), 5000);
}));
console.log("BRIDGE_RESPONSE", response);
await page.waitForTimeout(2500);
const all = context.pages().filter((p) => p.url().includes("127.0.0.1:4178"));
console.log("WINDOW_COUNT", all.length);
assert.ok(all.length >= 2, "native second window should exist");
const second = all.find((p) => p !== page);
assert.ok(second, "second WebView2 page");
await second.waitForSelector(".sidebar", { timeout: 20000 });
await second.screenshot({ path: "C:/AI/work/desktop-shell-window2.png" });
console.log("SECOND_TITLE", await second.title());

// Both windows share the same SQLite/API origin.
await page.bringToFront();
await page.keyboard.press("Control+n");
await page.waitForTimeout(600);
await page.locator(".page-title-input").fill("真实桌面多窗口");
await page.waitForTimeout(1000);
const boot = await fetch("http://127.0.0.1:4178/api/boot", { headers: { "x-moyu-client": "shell-test" } }).then((r) => r.json());
const created = boot.pages.find((p) => p.title === "真实桌面多窗口");
assert.ok(created, "page created in desktop shell");
await second.goto("http://127.0.0.1:4178/?desktop=1&e2e=1#/page/" + created.id, { waitUntil: "networkidle" });
await second.waitForSelector(".page-title-input");
await second.waitForTimeout(800);
assert.equal(await second.locator(".page-title-input").inputValue(), "真实桌面多窗口");
console.log("DESKTOP_MULTIWINDOW_PAGE_OK");

assert.equal(errors.length, 0, "desktop runtime errors: " + errors.join(" | "));
await browser.close();
console.log("DESKTOP SHELL TEST PASSED");
