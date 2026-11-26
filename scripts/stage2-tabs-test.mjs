import { chromium } from "playwright";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4203";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 880 } });
const errors = [];
page.on("pageerror", (e) => { errors.push(e.message); console.error("PAGEERROR", e.message); });
page.on("console", (m) => { if (m.type() === "error") { errors.push(m.text()); console.error("CONSOLE", m.text()); } });

await page.goto(BASE + "/?e2e=1", { waitUntil: "networkidle" });
await page.waitForSelector(".sidebar");
if (await page.locator(".welcome-modal").count()) {
  await page.getByRole("button", { name: "开始使用" }).click();
  await page.waitForSelector(".welcome-modal", { state: "detached" });
}
await page.waitForSelector(".page-tabs");

// 1. Focus: no green editor/title focus rectangle.
const focus = await page.evaluate(() => {
  const ed = document.querySelector(".moyu-prosemirror");
  const title = document.querySelector(".page-title-input");
  const e = ed ? getComputedStyle(ed) : null;
  const t = title ? getComputedStyle(title) : null;
  return { editorOutline: e?.outline, editorShadow: e?.boxShadow, editorBg: e?.backgroundColor, titleOutline: t?.outline, titleShadow: t?.boxShadow };
});
assert.equal(focus.editorShadow, "none");
assert.equal(focus.titleShadow, "none");
assert.ok(!String(focus.editorOutline).includes("solid"), "editor focus outline remains: " + focus.editorOutline);
assert.ok(!String(focus.titleOutline).includes("solid"), "title focus outline remains: " + focus.titleOutline);
console.log("FOCUS_OK", focus);

// 2. Open a different page from the page tree; no duplicate tab.
const initialTitle = await page.locator(".page-tab.active .page-tab-title").innerText();
const rowTitles = await page.locator(".tree-row .tree-title").allInnerTexts();
const otherTitle = rowTitles.find((title) => title && title !== initialTitle) ?? "阅读笔记";
const readRow = page.locator(".tree-row").filter({ has: page.locator(".tree-title", { hasText: otherTitle }) }).first();
await readRow.locator(".tree-main").click();
await page.waitForTimeout(800);
assert.equal(await page.locator(".page-tab").count(), 2, "second page should add a tab");
assert.equal(await page.locator(".page-tab.active .page-tab-title").innerText(), otherTitle);
await readRow.locator(".tree-main").click();
await page.waitForTimeout(300);
assert.equal(await page.locator(".page-tab").count(), 2, "same page must not duplicate tab");
console.log("TABS_ADD_OK", initialTitle, "->", otherTitle);

// Session-level restoration: reload keeps the open tabs and active identity.
await page.reload({ waitUntil: "networkidle" });
await page.waitForSelector(".page-tabs");
await page.waitForTimeout(700);
assert.equal(await page.locator(".page-tab").count(), 2, "tabs should survive a same-session reload");
assert.equal(await page.locator(".page-tab.active .page-tab-title").innerText(), otherTitle);
console.log("TABS_RELOAD_OK");

// 3. Switch tabs, edit unsaved content, scroll, switch back, preserve editor DOM and content.
const activeEditor = () => page.locator(".page-view:not(.is-hidden) .moyu-prosemirror");
await activeEditor().click();
await page.keyboard.press("Control+End");
await page.keyboard.type("阶段二标签保持内容ABCDEFG");
await page.waitForTimeout(100);
const firstTab = page.locator(".page-tab").filter({ hasText: initialTitle }).first();
await firstTab.click();
await page.waitForTimeout(350);
assert.equal(await page.locator(".page-tab.active .page-tab-title").innerText(), initialTitle);
await page.waitForTimeout(900);
await page.locator(".page-tab").filter({ hasText: otherTitle }).first().click();
await page.waitForTimeout(350);
assert.ok((await page.locator(".page-view:not(.is-hidden)").innerText()).includes("阶段二标签保持内容ABCDEFG"), "tab content was lost");
assert.equal(await page.locator(".page-view").count(), 2, "both page editors should remain mounted");
assert.equal(await page.locator(".page-view.is-hidden").count(), 1, "one page should be hidden");
await page.locator(".page-tab").filter({ hasText: initialTitle }).first().click();
await page.waitForTimeout(300);
const beforeScroll = await page.locator(".page-view:not(.is-hidden) .page-scroll").evaluate((el) => {
  const target = Math.min(160, Math.max(0, el.scrollHeight - el.clientHeight));
  el.scrollTop = target;
  return el.scrollTop;
});
await page.locator(".page-tab").filter({ hasText: otherTitle }).first().click();
await page.waitForTimeout(300);
await page.locator(".page-tab").filter({ hasText: initialTitle }).first().click();
await page.waitForTimeout(300);
const afterScroll = await page.locator(".page-view:not(.is-hidden) .page-scroll").evaluate((el) => el.scrollTop);
assert.ok(beforeScroll > 0 && Math.abs(afterScroll - beforeScroll) < 8, "scroll position lost: " + beforeScroll + " -> " + afterScroll);
await page.locator(".page-tab").filter({ hasText: otherTitle }).first().click();
await page.waitForTimeout(300);
console.log("TAB_STATE_OK", "scroll", beforeScroll, afterScroll);

// 4. Fixed status bar; scroll must not move it; stats match active page.
const barBefore = await page.locator(".status-bar").boundingBox();
const sidebarBefore = await page.locator(".sidebar").boundingBox();
assert.ok(barBefore && sidebarBefore);
assert.ok(barBefore.x >= sidebarBefore.x + sidebarBefore.width - 1, "status bar must start after sidebar: " + JSON.stringify({ barBefore, sidebarBefore }));
assert.ok(barBefore.width <= 1280 - sidebarBefore.width + 1, "status bar must be inside the page column");
const scroll = page.locator(".page-view:not(.is-hidden) .page-scroll");
await scroll.evaluate((el) => { el.scrollTop = Math.min(120, el.scrollHeight - el.clientHeight); });
await page.waitForTimeout(150);
const barAfter = await page.locator(".status-bar").boundingBox();
assert.ok(barBefore && barAfter);
assert.ok(Math.abs(barBefore.y - barAfter.y) < 1, "status bar moved on scroll");
assert.ok(Math.abs(barAfter.y + barAfter.height - 880) < 2, "status bar not at window bottom");
const statusText = await page.locator(".status-bar").innerText();
assert.ok(statusText.includes("字") && statusText.includes("字符"), "status stats missing: " + statusText);
console.log("STATUS_FIXED_OK", statusText.replace(/\s+/g, " "));

// 5. Rename syncs to tab.
await page.locator(".page-view:not(.is-hidden) .page-title-input").fill(otherTitle + "·改名");
await page.waitForTimeout(500);
assert.equal(await page.locator(".page-tab.active .page-tab-title").innerText(), otherTitle + "·改名");
console.log("TAB_RENAME_OK");

// 6. Selection toolbar, expanded panel, text color.
await activeEditor().click();
await page.keyboard.press("Control+End");
await page.keyboard.type(" 工具栏与页面菜单测试文字");
await page.waitForTimeout(150);
await activeEditor().evaluate((el) => {
  const ed = window.__moyuEditor;
  const text = ed.getText();
  const start = text.indexOf("工具栏");
  ed.commands.setTextSelection({ from: start + 1, to: start + 4 });
});
await page.waitForSelector(".bubble-toolbar-compact");
await page.locator('.bubble-toolbar-compact .bubble-button[title="更多格式"]').click();
await page.waitForSelector(".bubble-more-panel");
assert.ok((await page.locator(".bubble-more-panel").innerText()).includes("文字颜色"));
await page.screenshot({ path: "C:/AI/work/docs/screenshots/stage2-toolbar.png" });
await page.getByTitle("深绿").click();
await page.waitForTimeout(250);
assert.equal(await page.evaluate(() => window.__moyuEditor.isActive("textStyle")), true);
console.log("TOOLBAR_MORE_OK");

// 7. Page "..." menu.
await page.locator('.page-view:not(.is-hidden) .page-topbar .icon-button[title="页面操作"]').click();
await page.waitForSelector(".page-action-menu");
await page.waitForTimeout(250);
const menuText = await page.locator(".page-action-menu").innerText();
assert.ok(menuText.includes("创建副本") && menuText.includes("关闭标签") && menuText.includes("移到回收站"));
assert.ok(!menuText.includes("AI") && !menuText.includes("评论"), "unimplemented fake menu item found");
await page.screenshot({ path: "C:/AI/work/docs/screenshots/stage2-page-menu.png" });
await page.keyboard.press("Escape");

// 8. Close current tab: page remains in tree; reopen works; close all; empty state.
const countBeforeClose = await page.locator(".page-tab").count();
await page.locator(".page-tab.active .page-tab-close").click();
await page.waitForTimeout(500);
assert.equal(await page.locator(".page-tab").count(), countBeforeClose - 1);
assert.ok(await page.locator(".tree-row", { hasText: otherTitle + "·改名" }).count() > 0, "closing tab deleted page");
await page.locator(".tree-row", { hasText: otherTitle + "·改名" }).locator(".tree-main").click();
await page.waitForTimeout(600);
assert.equal(await page.locator(".page-tab.active .page-tab-title").innerText(), otherTitle + "·改名");
while (await page.locator(".page-tab").count()) {
  await page.locator(".page-tab.active .page-tab-close").click();
  await page.waitForTimeout(400);
}
assert.equal(await page.locator(".page-tab").count(), 0);
assert.ok(await page.locator(".empty-workspace").count() > 0, "empty state missing after closing all tabs");
assert.ok((await page.locator(".status-bar").innerText()).includes("未打开页面"));
await page.locator(".tree-row", { hasText: initialTitle }).locator(".tree-main").click();
await page.waitForTimeout(700);
assert.equal(await page.locator(".page-tab").count(), 1, "reopen after close all failed");
console.log("TAB_CLOSE_REOPEN_OK");

// Close a tab while its editor is still inside the autosave debounce window.
await page.keyboard.press("Control+n");
await page.waitForTimeout(450);
await page.locator(".page-view:not(.is-hidden) .page-title-input").fill("未保存关闭测试");
await page.waitForTimeout(250);
await page.locator(".page-view:not(.is-hidden) .moyu-prosemirror").click();
await page.keyboard.type("CLOSE_FLUSH_MARKER");
await page.locator(".page-tab.active .page-tab-close").click();
await page.waitForTimeout(800);
assert.ok(await page.locator(".tree-row", { hasText: "未保存关闭测试" }).count() > 0, "closing tab deleted page");
await page.locator(".tree-row", { hasText: "未保存关闭测试" }).locator(".tree-main").click();
await page.waitForTimeout(700);
assert.ok((await page.locator(".page-view:not(.is-hidden)").innerText()).includes("CLOSE_FLUSH_MARKER"), "closing tab lost pending content");
console.log("TAB_CLOSE_FLUSH_OK");

// 10. Deleting a page removes its tab, not only closes it.
await page.keyboard.press("Control+n");
await page.waitForTimeout(500);
await page.locator(".page-view:not(.is-hidden) .page-title-input").fill("标签删除测试");
await page.waitForTimeout(900);
const tabsBeforeDelete = await page.locator(".page-tab").count();
await page.locator('.page-view:not(.is-hidden) .page-topbar .icon-button[title="页面操作"]').click();
await page.waitForTimeout(200);
await page.locator(".page-action-menu").getByRole("menuitem", { name: "移到回收站" }).click();
await page.waitForSelector(".confirm-message");
await page.getByRole("button", { name: "移到回收站" }).last().click();
await page.waitForTimeout(800);
assert.equal(await page.locator(".page-tab").count(), tabsBeforeDelete - 1, "deleted page tab should be removed");
assert.equal(await page.locator(".tree-row", { hasText: "标签删除测试" }).count(), 0, "trashed page still in tree");
console.log("TAB_DELETE_OK");

// 9. Responsive tab/status layout at required widths.
for (const width of [1100, 940, 800, 640]) {
  await page.setViewportSize({ width, height: 780 });
  await page.waitForTimeout(250);
  const m = await page.evaluate(() => {
    const doc = document.documentElement;
    const tab = document.querySelector(".page-tabs");
    const status = document.querySelector(".status-bar");
    return {
      overflow: doc.scrollWidth - doc.clientWidth,
      tabRight: tab?.getBoundingClientRect().right ?? 0,
      statusBottom: status ? status.getBoundingClientRect().bottom : 0,
      width: innerWidth,
      height: innerHeight,
    };
  });
  assert.ok(m.overflow <= 2, "horizontal overflow at " + width + ": " + JSON.stringify(m));
  assert.ok(Math.abs(m.statusBottom - m.height) < 2, "status not bottom at " + width);
  console.log("RESPONSIVE", width, m);
}
await page.setViewportSize({ width: 1280, height: 880 });
await page.waitForTimeout(300);
for (let i = 0; i < 4; i += 1) {
  await page.keyboard.press("Control+n");
  await page.waitForTimeout(250);
}
for (const title of ["阅读笔记", "小说创作", "任务清单", "灵感收集"]) {
  const row = page.locator(".tree-row").filter({ has: page.locator(".tree-title", { hasText: title }) }).first();
  if (await row.count()) {
    await row.locator(".tree-main").click();
    await page.waitForTimeout(250);
  }
}
await page.setViewportSize({ width: 640, height: 780 });
await page.waitForTimeout(300);
const tabMetrics = await page.locator(".page-tabs-scroll").evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, bodyOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
assert.ok(tabMetrics.scrollWidth > tabMetrics.clientWidth, "tabs should scroll horizontally when overflowing: " + JSON.stringify(tabMetrics));
assert.ok(tabMetrics.bodyOverflow <= 2, "tab overflow leaked into page: " + JSON.stringify(tabMetrics));
console.log("TAB_OVERFLOW_OK", await page.locator(".page-tab").count(), tabMetrics);
await page.setViewportSize({ width: 1280, height: 880 });
assert.equal(errors.length, 0, "runtime errors: " + errors.join(" | "));
await browser.close();
console.log("STAGE2 TEST PASSED");