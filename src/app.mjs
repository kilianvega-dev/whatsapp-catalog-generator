// Local web page to make catalogs without editing JSON: fill the form, pick a design, get the verified PDF.
// Usage: npm run app   (then open http://localhost:3000)
// It writes the form into a temporary catalog.json + photos/ and runs the same build.mjs and pdf.mjs as `npm run catalog`.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { validateConfig } from "./lib.mjs";

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY = 300e6; // photos arrive base64-encoded and already downscaled by the browser

const themes = () => fs.readdirSync(path.join(ROOT, "styles")).map(f => f.match(/^theme-([a-z0-9-]+)\.css$/)?.[1]).filter(Boolean);

const STATIC = {
  "/": ["app/index.html", "text/html; charset=utf-8"],
  "/lib.mjs": ["src/lib.mjs", "text/javascript; charset=utf-8"],
};

const send = (res, status, body, type = "application/json; charset=utf-8") => {
  res.writeHead(status, { "Content-Type": type });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

const readBody = req => new Promise((resolve, reject) => {
  const chunks = [];
  let size = 0;
  req.on("data", c => {
    size += c.length;
    if (size > MAX_BODY) { reject(new Error("Las fotos pesan demasiado en total")); req.destroy(); }
    else chunks.push(c);
  });
  req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  req.on("error", reject);
});

// shortcut: build.mjs and pdf.mjs share dist/, so one catalog at a time; fine for a page that runs on your own PC
let busy = false;

async function generate(req, res) {
  if (busy) return send(res, 409, { errors: ["Ya se está generando un catálogo, espera un momento."] });
  let body;
  try { body = JSON.parse(await readBody(req)); } catch (e) { return send(res, 400, { errors: [e.message] }); }
  const { config: cfg, photos = {} } = body || {};
  if (!cfg || typeof photos !== "object") return send(res, 400, { errors: ["Datos incompletos"] });

  // Photo ids become file names: allow only safe characters.
  const errors = Object.keys(photos).filter(id => !/^[a-z0-9-]{1,60}$/.test(id)).map(id => `Nombre de foto inválido: ${id}`);
  if (!themes().includes(cfg.theme)) errors.push(`Diseño desconocido: ${cfg.theme}`);
  errors.push(...validateConfig(cfg, id => Object.hasOwn(photos, id)));
  if (errors.length) return send(res, 400, { errors });

  busy = true;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "catalogo-"));
  try {
    fs.mkdirSync(path.join(tmp, "photos"));
    // sharp detects the format from the bytes, so .jpg is just the name build.mjs looks for
    for (const [id, b64] of Object.entries(photos)) fs.writeFileSync(path.join(tmp, "photos", `${id}.jpg`), Buffer.from(b64, "base64"));
    fs.writeFileSync(path.join(tmp, "catalog.json"), JSON.stringify({ ...cfg, photosDir: "photos" }));
    const opts = { cwd: ROOT, maxBuffer: 10e6 };
    await run(process.execPath, ["src/build.mjs", path.join(tmp, "catalog.json")], opts);
    const { stdout } = await run(process.execPath, ["src/pdf.mjs"], opts);
    console.log(stdout.trim());
    send(res, 200, fs.readFileSync(path.join(ROOT, "dist", "catalog.pdf")), "application/pdf");
  } catch (e) {
    console.error(e.stderr || e);
    send(res, 500, { errors: [String(e.stderr || e.stdout || e.message).trim().split("\n").slice(-6).join("\n")] });
  } finally {
    busy = false;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "POST" && url.pathname === "/generate") return generate(req, res);
  if (req.method !== "GET") return send(res, 405, { errors: ["Método no permitido"] });
  if (url.pathname === "/themes") return send(res, 200, themes());
  const preview = url.pathname.match(/^\/previews\/([a-z0-9-]+)\.jpg$/);
  const file = preview ? [`app/previews/${preview[1]}.jpg`, "image/jpeg"] : STATIC[url.pathname];
  if (!file || !fs.existsSync(path.join(ROOT, file[0]))) return send(res, 404, { errors: ["No encontrado"] });
  send(res, 200, fs.readFileSync(path.join(ROOT, file[0])), file[1]);
}).listen(PORT, "127.0.0.1", () => console.log(`Generador de catálogos listo: http://localhost:${PORT}`));
