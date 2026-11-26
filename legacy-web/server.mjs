import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

if (!fs.existsSync(path.join(root, "index.html"))) {
  console.error("dist/index.html not found. Run: npm run build");
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  try {
    const base = "http://" + (req.headers.host || "localhost");
    const url = new URL(req.url || "/", base);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    const filePath = path.join(root, pathname);
    const relative = path.relative(root, filePath);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    let data;
    try {
      const stat = await fsp.stat(filePath);
      if (stat.isDirectory()) throw new Error("directory");
      data = await fsp.readFile(filePath);
    } catch {
      if (path.extname(pathname)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not found");
        return;
      }
      data = await fsp.readFile(path.join(root, "index.html"));
    }
    const ext = path.extname(pathname).toLowerCase() || ".html";
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": data.length,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(data);
  } catch (error) {
    console.error(error);
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Internal error");
  }
});

server.on("error", (error) => {
  if (error && error.code === "EADDRINUSE") {
    console.error("");
    console.error("端口 " + port + " 已被占用。请关闭占用该端口的程序后重试。");
    console.error("注意：更换端口会得到不同的浏览器数据空间，请不要随意更换地址。");
    console.error("");
  } else {
    console.error(error);
  }
  process.exit(1);
});

server.listen(port, host, () => {
  console.log("");
  console.log("  Moyu - local knowledge workspace");
  console.log("  http://" + host + ":" + port);
  console.log("  Press Ctrl+C to stop. Your data stays in this browser.");
  console.log("  Keep this address and port unchanged so the app can find your data.");
  console.log("");
});