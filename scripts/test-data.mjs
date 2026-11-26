import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { rollup } from "rollup";
import { nodeResolve } from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import json from "@rollup/plugin-json";
import replace from "@rollup/plugin-replace";
import { JSDOM } from "jsdom";
import { indexedDB, IDBKeyRange } from "fake-indexeddb";

const testDom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
globalThis.window = testDom.window;
globalThis.document = testDom.window.document;
globalThis.DOMParser = testDom.window.DOMParser;
globalThis.Node = testDom.window.Node;
globalThis.Element = testDom.window.Element;
globalThis.HTMLElement = testDom.window.HTMLElement;
globalThis.NodeList = testDom.window.NodeList;
globalThis.getComputedStyle = testDom.window.getComputedStyle.bind(testDom.window);
globalThis.indexedDB = indexedDB;
globalThis.IDBKeyRange = IDBKeyRange;
testDom.window.indexedDB = indexedDB;
testDom.window.IDBKeyRange = IDBKeyRange;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, ".test-build");

const configFile = ts.readConfigFile(path.join(root, "tsconfig.test.json"), ts.sys.readFile);
if (configFile.error) {
  console.error(ts.flattenDiagnosticMessageText(configFile.error.messageText, "\n"));
  process.exit(1);
}
const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, root);
const program = ts.createProgram(parsed.fileNames, parsed.options);
const diagnostics = ts.getPreEmitDiagnostics(program);
if (diagnostics.length > 0) {
  for (const diagnostic of diagnostics) {
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
    if (diagnostic.file && diagnostic.start !== undefined) {
      const pos = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
      console.error(path.relative(root, diagnostic.file.fileName) + ":" + (pos.line + 1) + ":" + (pos.character + 1) + " " + message);
    } else {
      console.error(message);
    }
  }
  process.exit(1);
}
const result = program.emit();
if (result.emitSkipped) {
  console.error("Failed to compile tests");
  process.exit(1);
}
console.log("[ok] tests compiled");

const bundle = await rollup({
  input: path.join(outDir, "test", "data.test.js"),
  external: (id) => id.startsWith("node:"),
  plugins: [
    replace({ preventAssignment: true, "process.env.NODE_ENV": JSON.stringify("test") }),
    nodeResolve({ browser: true, extensions: [".mjs", ".js", ".json"] }),
    commonjs({ transformMixedEsModules: true }),
    json(),
  ],
  onwarn(warning, warn) {
    if (warning.code === "CIRCULAR_DEPENDENCY" || warning.code === "THIS_IS_UNDEFINED") return;
    warn(warning);
  },
});
await bundle.write({
  file: path.join(outDir, "run.mjs"),
  format: "esm",
  inlineDynamicImports: true,
  sourcemap: false,
});
await bundle.close();
console.log("[ok] tests bundled");
await import(pathToFileURL(path.join(outDir, "run.mjs")).href);