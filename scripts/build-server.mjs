import fs from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import { rollup } from "rollup";
import { nodeResolve } from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import json from "@rollup/plugin-json";
import replace from "@rollup/plugin-replace";

const root = process.cwd();
const outDir = path.resolve(root, ".build-server");
await fs.rm(outDir, { recursive: true, force: true });

const configFile = ts.readConfigFile(path.resolve(root, "tsconfig.server.json"), ts.sys.readFile);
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
    } else console.error(message);
  }
  process.exit(1);
}
const emitted = program.emit();
if (emitted.emitSkipped) process.exit(1);
console.log("[ok] server repository compiled");

const bundle = await rollup({
  input: path.join(outDir, "server", "repo", "entry.js"),
  external: (id) => id.startsWith("node:"),
  plugins: [
    replace({ preventAssignment: true, "process.env.NODE_ENV": JSON.stringify("production") }),
    nodeResolve({ browser: false, preferBuiltins: true, extensions: [".mjs", ".js", ".json"] }),
    commonjs({ transformMixedEsModules: true }),
    json(),
  ],
  onwarn(warning, warn) {
    if (warning.code === "CIRCULAR_DEPENDENCY" || warning.code === "THIS_IS_UNDEFINED" || warning.code === "MODULE_LEVEL_DIRECTIVE") return;
    warn(warning);
  },
});
await bundle.write({
  file: path.resolve(root, "server", "repo-bundle.mjs"),
  format: "esm",
  inlineDynamicImports: true,
  sourcemap: false,
});
await bundle.close();
console.log("[ok] server repository bundled");
