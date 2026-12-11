// Lance tests.html dans un navigateur sans écran (utilisé par GitHub Actions).
// Usage : npm i --no-save playwright && npx playwright install chromium && node tests/run.mjs
// Options : BROWSER=chromium|firefox|webkit  ÉCRAN=pc|mobile
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit, devices } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };

const server = createServer(async (req, res) => {
  let path = decodeURIComponent(req.url.split("?")[0]);
  if (path.endsWith("/")) path += "index.html";
  const file = normalize(join(root, path));
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream" }).end(data);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);

const port = server.address().port;
const engines = { chromium, firefox, webkit };
const browserName = process.env.BROWSER || "chromium";
const screen = process.env.ÉCRAN || process.env.ECRAN || "pc";
if (!engines[browserName]) throw new Error(`Navigateur inconnu : ${browserName}`);
const browser = await engines[browserName].launch();
// Mobile : taille et toucher d'un téléphone (Pixel 7), sans l'option isMobile que Firefox ne gère pas.
const phone = devices["Pixel 7"];
const options = screen === "mobile"
  ? { locale: "fr-FR", viewport: phone.viewport, hasTouch: true, userAgent: phone.userAgent }
  : { locale: "fr-FR", viewport: { width: 1280, height: 900 } };
const page = await browser.newPage(options);
page.on("pageerror", (e) => console.log(`⚠️ Erreur dans la page : ${e.message}`));
console.log(`🧪 ${browserName} • écran ${screen}`);
await page.route(/api\.github\.com/, (route) => route.abort());
await page.goto(`http://localhost:${port}/tests.html`);
await page.waitForFunction(() => window.TEST_RESULTS, null, { timeout: 60000 });
const results = await page.evaluate(() => window.TEST_RESULTS);
for (const r of results) console.log(`${r.ok ? "✅" : "❌"} ${r.name}${r.ok ? "" : `\n   ${r.error}`}`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} test(s) en échec sur ${results.length}` : `\n${results.length} tests réussis`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
