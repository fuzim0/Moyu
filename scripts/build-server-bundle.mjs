import fs from "node:fs/promises";
import path from "node:path";
import { rollup } from "rollup";
import { nodeResolve } from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import json from "@rollup/plugin-json";
import replace from "@rollup/plugin-replace";

const root = process.cwd();
const outDir = path.join(root, "build", "desktop");
await fs.mkdir(outDir, { recursive: true });
const bundle = await rollup({
  input: path.join(root, "server", "main.mjs"),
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
  file: path.join(outDir, "server.mjs"),
  format: "esm",
  inlineDynamicImports: true,
  sourcemap: false,
});
await bundle.close();
console.log("[ok] desktop server bundle written to build/desktop/server.mjs");
