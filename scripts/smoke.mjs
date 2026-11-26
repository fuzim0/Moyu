import { JSDOM, VirtualConsole } from "jsdom";
import { indexedDB, IDBKeyRange } from "fake-indexeddb";

const errors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on("error", (...args) => {
  errors.push(args.map(String).join(" "));
  console.error("[page error]", ...args);
});
virtualConsole.on("warn", (...args) => {
  const text = args.map(String).join(" ");
  if (!text.includes("Could not parse CSS stylesheet") && !text.includes("Not implemented")) {
    console.warn("[page warn]", text.slice(0, 300));
  }
});
virtualConsole.on("info", (...args) => console.log("[page]", ...args));
virtualConsole.on("log", (...args) => console.log("[page]", ...args));
virtualConsole.on("jsdomError", (error) => {
  errors.push(error.message);
  console.error("[jsdomError]", error.message, error.stack?.slice(0, 1000));
});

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
    dispatchEvent() { return false; },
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
  window.DOMRect = window.DOMRect || class {
    constructor(x = 0, y = 0, width = 0, height = 0) {
      Object.assign(this, { x, y, width, height, top: y, left: x, right: x + width, bottom: y + height });
    }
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
    value: {
      estimate: async () => ({ quota: 1024 * 1024 * 1024, usage: 1024 * 1024 }),
    },
  });
  window.requestIdleCallback = (callback) => window.setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 10 }), 1);
  window.cancelIdleCallback = (id) => window.clearTimeout(id);
  window.scrollTo = () => {};
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(fn, timeout = 15000, label = "condition") {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const value = fn();
      if (value) return value;
    } catch {
      /* ignore */
    }
    await wait(100);
  }
  throw new Error("Timed out waiting for " + label);
}

const dom = await JSDOM.fromURL("http://127.0.0.1:4173/?e2e=1", {
  runScripts: "dangerously",
  resources: "usable",
  pretendToBeVisual: true,
  virtualConsole,
  beforeParse: installPolyfills,
});
const { window } = dom;

try {
  await waitFor(() => window.document.querySelector(".sidebar"), 20000, "sidebar");
  await waitFor(() => window.document.querySelector(".page-title-input"), 20000, "page title");
  await wait(1000);
  const title = window.document.querySelector(".page-title-input")?.value;
  const pages = [...window.document.querySelectorAll(".tree-title")].map((el) => el.textContent);
  const welcomeOpen = Boolean(window.document.querySelector(".welcome-modal"));
  console.log("BOOTED", { title, pages, welcomeOpen });
  console.log("ERRORS", errors.length);
  if (errors.length) console.log(errors.slice(0, 5));
} catch (error) {
  console.error("SMOKE FAILED:", error.message);
  console.log("BODY:", window.document.body.innerHTML.slice(0, 2000));
  console.log("ERRORS:", errors.slice(0, 10));
  process.exitCode = 1;
} finally {
  dom.window.close();
}
