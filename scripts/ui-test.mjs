import { JSDOM, VirtualConsole } from "jsdom";
import { indexedDB, IDBKeyRange } from "fake-indexeddb";
import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:4173/?e2e=1";
const allErrors = [];

function installPolyfills(window) {
  window.indexedDB = indexedDB;
  window.IDBKeyRange = IDBKeyRange;
  window.structuredClone = (value) => globalThis.structuredClone(value);
  if (!window.crypto.randomUUID) {
    Object.defineProperty(window.crypto, "randomUUID", {
      value: () => globalThis.crypto.randomUUID(),
      configurable: true,
    });
  }
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  });
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.HTMLElement.prototype.scrollIntoView = function () {};
  window.HTMLElement.prototype.scrollTo = function () {};
  window.Range.prototype.getBoundingClientRect = function () {
    return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
  };
  window.Range.prototype.getClientRects = function () {
    return { length: 0, item: () => null, [Symbol.iterator]: function* () {} };
  };
  const urls = new Map();
  let counter = 0;
  window.URL.createObjectURL = (blob) => {
    const url = "blob:test/" + counter++;
    urls.set(url, blob);
    return url;
  };
  window.URL.revokeObjectURL = (url) => urls.delete(url);
  Object.defineProperty(window.navigator, "storage", {
    configurable: true,
    value: { estimate: async () => ({ quota: 1024 * 1024 * 1024, usage: 1024 * 1024 }) },
  });
  window.requestIdleCallback = (callback) =>
    window.setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 10 }), 1);
  window.cancelIdleCallback = (id) => window.clearTimeout(id);
  window.scrollTo = () => {};
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(fn, label, timeout = 20000) {
  const start = Date.now();
  let lastError;
  while (Date.now() - start < timeout) {
    try {
      const value = fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(100);
  }
  throw new Error("Timed out waiting for " + label + (lastError ? " (" + lastError.message + ")" : ""));
}

async function openApp() {
  const errors = [];
  let quiet = false;
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("error", (...args) => {
    if (quiet) return;
    const text = args.map(String).join(" ");
    errors.push(text);
    console.error("[page error]", text.slice(0, 500));
  });
  virtualConsole.on("jsdomError", (error) => {
    if (quiet) return;
    if (error.message.includes("Could not parse CSS") || error.message.includes("Not implemented")) return;
    errors.push(error.message);
    console.error("[jsdom error]", error.message);
  });
  virtualConsole.on("warn", () => {});
  virtualConsole.on("log", () => {});
  virtualConsole.on("info", () => {});
  const dom = await JSDOM.fromURL(BASE, {
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse: installPolyfills,
  });
  dom.window.__quietErrors = () => {
    quiet = true;
  };
  return { dom, window: dom.window, errors };
}

function click(element) {
  assert.ok(element, "click target missing");
  element.dispatchEvent(new element.ownerDocument.defaultView.MouseEvent("click", { bubbles: true, cancelable: true }));
}

function setNativeValue(element, value) {
  const window = element.ownerDocument.defaultView;
  const proto = element.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  setter.call(element, value);
  element.dispatchEvent(new window.Event("input", { bubbles: true }));
}

function byText(root, selector, text) {
  return [...root.querySelectorAll(selector)].find((element) => (element.textContent || "").trim().includes(text));
}

function rowForTitle(window, title) {
  return [...window.document.querySelectorAll(".tree-row")].find((row) =>
    (row.querySelector(".tree-title")?.textContent || "").includes(title),
  );
}

function idbAll(storeName) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("moyu-workspace");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(storeName, "readonly");
      const all = tx.objectStore(storeName).getAll();
      all.onerror = () => reject(all.error);
      all.onsuccess = () => resolve(all.result);
    };
  });
}

const step = (message) => console.log("  - " + message);

let dom;
try {
  const first = await openApp();
  dom = first.dom;
  let { window } = first;
  const doc = window.document;

  await waitFor(() => doc.querySelector(".sidebar"), "sidebar");
  await waitFor(() => doc.querySelector(".page-title-input"), "initial page");
  await sleep(700);
  assert.equal(doc.querySelector(".page-title-input").value, "欢迎来到墨屿");
  assert.ok(doc.querySelector(".welcome-modal"), "welcome dialog should be shown on first run");
  step("boot + seed + welcome dialog");

  click(byText(doc, ".welcome-modal .button", "开始使用"));
  await waitFor(() => !doc.querySelector(".welcome-modal"), "welcome dialog close");
  step("welcome dismissed");

  // Create a page and type a title.
  click(byText(doc, ".sidebar-action", "新建页面"));
  await waitFor(() => doc.querySelector(".page-title-input")?.value === "", "new page");
  await sleep(400);
  const titleInput = doc.querySelector(".page-title-input");
  setNativeValue(titleInput, "测试页面甲");
  await sleep(900);
  const pagesAfterCreate = await idbAll("pages");
  const testPage = pagesAfterCreate.find((page) => page.title === "测试页面甲");
  assert.ok(testPage, "new page title should be persisted to IndexedDB");
  step("created page + title persisted");

  // Insert content through the real TipTap editor instance.
  await waitFor(() => window.__moyuEditor, "editor test hook");
  const editor = window.__moyuEditor;
  editor.commands.setContent("<p></p>");
  editor.commands.insertContent(
    "<p>唯一正文关键词 ALPHA-123，用于验证自动保存。</p><h2>章节一</h2><ul><li>条目一</li><li>条目二</li></ul><pre><code>const x = 42;</code></pre>",
  );
  await sleep(1600);
  const contents = await idbAll("contents");
  const savedContent = contents.find((content) => content.pageId === testPage.id);
  assert.ok(savedContent, "content row should exist");
  assert.ok(savedContent.text.includes("ALPHA-123"), "typed content should be saved");
  step("editor content auto-saved");

  // Search finds body text.
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
  await waitFor(() => doc.querySelector(".search-dialog-input"), "search dialog");
  setNativeValue(doc.querySelector(".search-dialog-input"), "ALPHA-123");
  await waitFor(() => doc.querySelectorAll(".search-result").length > 0, "search results");
  const resultTitles = [...doc.querySelectorAll(".search-result-title")].map((el) => el.textContent);
  assert.ok(resultTitles.some((title) => title.includes("测试页面甲")), "search should find the page by body text");
  click(doc.querySelector(".search-result"));
  await sleep(500);
  step("global search finds body text");

  // Navigation away and back keeps content.
  const welcomeRow = rowForTitle(window, "欢迎来到墨屿");
  click(welcomeRow.querySelector(".tree-main"));
  await waitFor(() => doc.querySelector(".page-title-input")?.value === "欢迎来到墨屿", "welcome page open");
  await sleep(500);
  const testRow = rowForTitle(window, "测试页面甲");
  click(testRow.querySelector(".tree-main"));
  await waitFor(() => doc.querySelector(".page-title-input")?.value === "测试页面甲", "test page reopen");
  await waitFor(() => window.__moyuEditor, "editor recreated");
  await sleep(400);
  assert.ok(window.__moyuEditor.getText().includes("ALPHA-123"), "content should survive navigation");
  step("content survives page navigation");

  // Editor: slash menu creates blocks; bubble toolbar formats and undo restores.
  const liveEditor = window.__moyuEditor;
  liveEditor.commands.focus("end");
  liveEditor.commands.insertContent("<p></p>");
  liveEditor.commands.insertContent("/");
  await waitFor(() => doc.querySelector(".slash-menu"), "slash menu");
  assert.ok(doc.querySelectorAll(".slash-item").length >= 10, "slash menu should list block types");
  click(byText(doc, ".slash-item", "一级标题"));
  await sleep(500);
  assert.ok(JSON.stringify(liveEditor.getJSON()).includes('"heading"'), "slash command should insert a heading");
  liveEditor.commands.undo();
  await sleep(250);

  liveEditor.commands.focus("end");
  liveEditor.commands.insertContent("<p></p>");
  liveEditor.commands.insertContent("/");
  await waitFor(() => doc.querySelector(".slash-menu"), "slash menu again");
  click(byText(doc, ".slash-item", "提示块"));
  await waitFor(() => doc.querySelector(".callout"), "callout node view");
  await sleep(300);
  liveEditor.commands.undo();
  await sleep(250);
  step("slash menu inserts heading and callout");

  liveEditor.commands.insertContent("<p>格式验证文字</p>");
  liveEditor.commands.selectAll();
  await waitFor(() => doc.querySelector(".bubble-toolbar"), "bubble toolbar");
  const boldButton = doc.querySelector('.bubble-button[title="加粗 (Ctrl+B)"]');
  assert.ok(boldButton, "bold button missing");
  boldButton.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  await sleep(400);
  assert.ok(JSON.stringify(liveEditor.getJSON()).includes('"bold"'), "bold mark should be applied");
  liveEditor.commands.undo();
  await sleep(300);
  assert.ok(liveEditor.getText().includes("ALPHA-123"), "undo should not lose existing content");
  step("bubble toolbar formats text + undo works");

  // Create a database and a record.
  click(doc.querySelector(".pages-section .section-add"));
  await waitFor(() => byText(doc, ".menu-panel .menu-item", "新建数据库"), "new database menu item");
  click(byText(doc, ".menu-panel .menu-item", "新建数据库"));
  await waitFor(() => doc.querySelector(".database-view .db-table"), "database view", 25000);
  await sleep(600);
  click(byText(doc, ".db-toolbar .button", "新建记录"));
  await waitFor(() => doc.querySelector(".db-table tbody tr"), "new record row");
  await sleep(300);
  const firstCell = doc.querySelector(".db-table tbody tr .cell-input");
  setNativeValue(firstCell, "测试任务甲");
  await sleep(900);
  const records = await idbAll("records");
  assert.ok(
    records.some((record) => Object.values(record.values).includes("测试任务甲")),
    "record cell should persist",
  );
  step("database record persisted");

  click(byText(doc, ".view-tab", "看板"));
  await waitFor(() => doc.querySelector(".kanban-board"), "kanban view");
  assert.ok(byText(doc, ".kanban-column-title", "未开始"), "kanban groups by status");
  click(byText(doc, ".view-tab", "日历"));
  await waitFor(() => doc.querySelector(".calendar-grid"), "calendar view");
  step("kanban + calendar render");

  // Theme setting and persistence.
  click(byText(doc, ".sidebar-footer-button", "设置"));
  await waitFor(() => doc.querySelector(".settings-modal"), "settings dialog");
  click(byText(doc, ".theme-card", "深色"));
  await sleep(400);
  assert.equal(doc.documentElement.dataset.theme, "dark", "dark theme applied");
  click(doc.querySelector(".settings-modal .modal-close"));
  await sleep(300);
  step("theme switched and dialog closed");

  // Trash + restore.
  const testRow2 = rowForTitle(window, "测试页面甲");
  click(testRow2.querySelector(".tree-more"));
  await waitFor(() => byText(doc, ".menu-panel .menu-item", "移到回收站"), "tree context menu");
  click(byText(doc, ".menu-panel .menu-item", "移到回收站"));
  await waitFor(() => doc.querySelector(".overlay .modal-title")?.textContent.includes("移到回收站"), "trash confirm");
  click(byText(doc, ".modal-footer .button", "移到回收站"));
  await sleep(900);
  const pagesAfterTrash = await idbAll("pages");
  assert.ok(pagesAfterTrash.find((page) => page.id === testPage.id)?.trashedAt, "page trashed in DB");
  step("page moved to trash");

  click(byText(doc, ".sidebar-footer-button", "设置"));
  await waitFor(() => doc.querySelector(".settings-modal"), "settings reopen");
  click(byText(doc, ".settings-tab", "数据"));
  await waitFor(() => byText(doc, ".trash-title", "测试页面甲"), "trash list item");
  click(byText(doc, ".trash-row .button", "恢复"));
  await sleep(800);
  const pagesAfterRestore = await idbAll("pages");
  assert.equal(pagesAfterRestore.find((page) => page.id === testPage.id)?.trashedAt, null, "page restored");
  click(doc.querySelector(".settings-modal .modal-close"));
  step("page restored from trash");

  // Reload in a fresh DOM sharing the same IndexedDB backend.
  const firstWindowErrors = [...first.errors];
  window.__quietErrors?.();
  dom.window.close();
  const second = await openApp();
  dom = second.dom;
  window = second.window;
  const doc2 = window.document;
  await waitFor(() => doc2.querySelector(".page-title-input"), "reloaded page");
  await sleep(1200);
  assert.ok(!doc2.querySelector(".welcome-modal"), "welcome dialog should not repeat");
  assert.equal(doc2.documentElement.dataset.theme, "dark", "theme should persist across reload");
  const currentTitle = doc2.querySelector(".page-title-input").value;
  assert.ok(currentTitle === "新建数据库" || currentTitle === "测试页面甲", "last page restored, got: " + currentTitle);
  const restoredTestRow = rowForTitle(second.window, "测试页面甲");
  assert.ok(restoredTestRow, "test page should be present after reload");
  click(restoredTestRow.querySelector(".tree-main"));
  await waitFor(() => doc2.querySelector(".page-title-input")?.value === "测试页面甲", "test page after reload");
  await waitFor(() => second.window.__moyuEditor, "editor after reload");
  await sleep(400);
  assert.ok(second.window.__moyuEditor.getText().includes("ALPHA-123"), "content should survive reload");
  step("reload restores page, content and theme");

  assert.equal(firstWindowErrors.length, 0, "no page errors: " + firstWindowErrors.join(" | "));
  assert.equal(second.errors.length, 0, "no page errors: " + second.errors.join(" | "));
  console.log("\nUI TESTS PASSED");
} catch (error) {
  console.error("\nUI TEST FAILED:", error.stack || error.message);
  if (dom) {
    console.error("BODY SNIPPET:", dom.window.document.body.innerHTML.slice(0, 1500));
  }
  process.exitCode = 1;
} finally {
  if (dom) {
    dom.window.__quietErrors?.();
    dom.window.close();
  }
}