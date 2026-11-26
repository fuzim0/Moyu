import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { rollup } from "rollup";
import { nodeResolve } from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import replace from "@rollup/plugin-replace";
import json from "@rollup/plugin-json";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const buildDir = path.join(root, ".build");
const distDir = path.join(root, "dist");

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function compileTypeScript() {
  const configPath = path.join(root, "tsconfig.build.json");
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) fail(ts.flattenDiagnosticMessageText(configFile.error.messageText, "\n"));
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, root);
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length > 0) {
    for (const diagnostic of diagnostics) {
      const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
      if (diagnostic.file && diagnostic.start !== undefined) {
        const pos = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
        console.error(
          path.relative(root, diagnostic.file.fileName) + ":" + (pos.line + 1) + ":" + (pos.character + 1) + " " + message,
        );
      } else {
        console.error(message);
      }
    }
    fail("TypeScript compilation failed");
  }
  const result = program.emit();
  if (result.emitSkipped) fail("TypeScript did not emit output");
  console.log("[ok] TypeScript compiled to .build");
}

async function bundleJavaScript() {
  const bundle = await rollup({
    input: path.join(buildDir, "main.js"),
    plugins: [
      replace({
        preventAssignment: true,
        "process.env.NODE_ENV": JSON.stringify("production"),
      }),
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
    file: path.join(distDir, "assets", "app.js"),
    format: "iife",
    inlineDynamicImports: true,
    sourcemap: false,
    name: "MoyuApp",
  });
  await bundle.close();
  console.log("[ok] JavaScript bundled");
}

async function copyStatic() {
  await fs.mkdir(path.join(distDir, "assets"), { recursive: true });
  const cssFiles = ["tokens.css", "base.css", "layout.css", "editor.css", "database.css", "dialogs.css"];
  let css = "";
  for (const file of cssFiles) {
    css += "/* ==== " + file + " ==== */\n";
    css += await fs.readFile(path.join(root, "src", "styles", file), "utf8");
    css += "\n";
  }
  await fs.writeFile(path.join(distDir, "styles.css"), css, "utf8");

  let html = await fs.readFile(path.join(root, "index.html"), "utf8");
  html = html.replace(
    /<script type="module" src="\/src\/main\.tsx"><\/script>/,
    '<script type="module" src="./assets/app.js"></script>',
  );
  const csp =
    '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; ' +
    "script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
    "font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-src 'none'\">";
  html = html.replace("<head>", "<head>\n    " + csp);
  await fs.writeFile(path.join(distDir, "index.html"), html, "utf8");

  const publicDir = path.join(root, "public");
  try {
    for (const entry of await fs.readdir(publicDir, { withFileTypes: true })) {
      if (entry.isFile()) {
        await fs.copyFile(path.join(publicDir, entry.name), path.join(distDir, entry.name));
      }
    }
  } catch {
    /* public directory is optional */
  }
  console.log("[ok] styles and static assets copied");
}

async function main() {
  await fs.rm(buildDir, { recursive: true, force: true });
  await fs.rm(distDir, { recursive: true, force: true });
  await fs.mkdir(buildDir, { recursive: true });
  await compileTypeScript();
  await bundleJavaScript();
  await copyStatic();
  let size = 0;
  for (const file of await fs.readdir(path.join(distDir, "assets"))) {
    size += (await fs.stat(path.join(distDir, "assets", file))).size;
  }
  console.log("[ok] build finished: dist/ (" + (size / 1024 / 1024).toFixed(2) + " MB)");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});