// Minimal static server for the built app. No dependencies: the container is
// the build output plus this file.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";

const root = new URL("../dist/", import.meta.url).pathname;
const port = Number(process.env.PORT ?? 8080);
const host = process.env.HOST ?? "0.0.0.0";

const types = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".webm", "video/webm"],
  [".ico", "image/x-icon"],
  [".map", "application/json; charset=utf-8"],
]);

/** Resolve a URL path inside root, or null if it escapes. */
function resolve(pathname) {
  const clean = decodeURIComponent(pathname.split("?")[0] ?? "/");
  const normalized = normalize(clean).replace(/^([/\\])+/, "");
  if (normalized.split(sep).includes("..")) return null;
  return join(root, normalized === "" ? "index.html" : normalized);
}

async function serve(res, file, status = 200) {
  const type = types.get(extname(file)) ?? "application/octet-stream";
  const immutable = file.includes(`${sep}assets${sep}`);
  res.writeHead(status, {
    "content-type": type,
    "cache-control": immutable
      ? "public, max-age=31536000, immutable"
      : "public, max-age=0, must-revalidate",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  createReadStream(file).pipe(res);
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/healthz") {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok");
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { allow: "GET, HEAD" });
    res.end();
    return;
  }

  const file = resolve(url.pathname);
  if (file !== null) {
    try {
      const info = await stat(file);
      if (info.isFile()) {
        await serve(res, file);
        return;
      }
    } catch {
      // fall through to the app shell
    }
  }

  // The app is a single page; anything else gets the shell.
  const hasExtension = extname(url.pathname) !== "";
  try {
    await serve(res, join(root, "index.html"), hasExtension ? 404 : 200);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  }
}).listen(port, host, () => {
  console.log(`cymatics-lab on http://${host}:${port} (root ${root})`);
});
