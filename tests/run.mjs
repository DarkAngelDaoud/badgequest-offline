// Lance tests.html dans Chromium sans écran (utilisé par GitHub Actions).
// Usage : npm i --no-save playwright && npx playwright install chromium && node tests/run.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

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
const browser = await chromium.launch();
const page = await browser.newPage({ locale: "fr-FR" });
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
