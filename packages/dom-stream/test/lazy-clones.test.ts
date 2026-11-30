// The page's lazy template clones (src/dom-host.js Clone) against the eager reference (eagerClones): the same commands, replayed
// in Chromium through each host's handlers, must leave the same DOM, name the same node by every handle, and answer the same
// handleAbove. Each case uses a clone's nodes before and after a change to its structure.
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const packages = resolve(here, "../..");
const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

let server: Server, url = "", browser: import("playwright").Browser;
beforeAll(async () => {
  server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url!, "http://x").pathname);
    if (path === "/") { res.writeHead(200, { "content-type": "text/html" }); res.end("<!doctype html><body></body>"); return; }
    const file = join(packages, path);
    if (!file.startsWith(packages)) { res.writeHead(404); res.end(); return; }
    try { const body = readFileSync(file); res.writeHead(200, { "content-type": "text/javascript" }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  browser = await chromium.launch();
}, 60000);
afterAll(async () => { await browser?.close(); server?.close(); });

/** One case, run in the page on a lazy host and an eager one: the DOM it leaves (every live handle stamped), and handleAbove answers. */
const CASES: Record<string, string> = {
  // A: <div><p><b></b>x</p><i></i><span><u></u></span></div> as handles 1..7 (div p b "x" i span u).
  "sibling moved": `clone(1, A, [1,2,3,4,5,6,7]); attr(3); H.insertBefore(6, 5, 7); attr(7); attr(3); attr(5); live(1,2,3,4,5,6,7);`,
  "sibling moved, nothing used before": `clone(1, A, [1,2,3,4,5,6,7]); H.insertBefore(6, 5, 7); live(1,2,3,4,5,6,7);`,
  "sibling removed": `clone(1, A, [1,2,3,4,5,6,7]); attr(2); H.removeChild(1, 5); H.free(5); attr(7); live(1,2,3,4,6,7);`,
  "sibling replaced": `clone(1, A, [1,2,3,4,5,6,7]); H.createElement(20, 0, "em"); H.insertBefore(1, 20, 5); H.removeChild(1, 5); H.free(5); attr(6); live(1,2,3,4,6,7,20);`,
  "text node member": `clone(1, A, [1,2,3,4,5,6,7]); H.insertBefore(1, 6, 2); H.setNodeValue(4, "y"); live(1,2,3,4,5,6,7);`,
  "text written into a leaf": `clone(1, A, [1,2,3,4,5,6,7]); H.setTextChild(3, 21, "hello"); H.setNodeValue(4, "after"); H.setTextChild(5, 22, "i"); live(1,2,3,4,5,6,7,21,22);`,
  "text content on a template parent": `clone(1, A, [1,2,3,4,5,6,7]); H.free(3); H.free(4); H.setTextContent(2, "zz"); live(1,2,5,6,7);`,
  "nested template": `clone(1, A, [1,2,3,4,5,6,7]); clone(2, B, [30,31]); H.appendChild(5, 30); attr(31); H.createElement(32, 0, "q"); H.appendChild(31, 32); live(1,2,3,4,5,6,7,30,31,32);`,
  "nested clone moved out": `clone(1, A, [1,2,3,4,5,6,7]); clone(2, B, [30,31]); H.appendChild(5, 30); H.appendChild(6, 30); live(1,2,3,4,5,6,7,30,31);`,
  "released before resolved, handle reused": `clone(1, A, [1,2,3,4,5,6,7]); H.removeChild(6, 7); H.free(7); H.createElement(7, 0, "q"); H.appendChild(1, 7); H.createElement(40, 0, "s"); H.appendChild(2, 40); live(1,2,3,4,5,6,7,40);`,
  "released before resolved, then settled": `clone(1, A, [1,2,3,4,5,6,7]); H.free(5); H.free(7); H.createElement(5, 0, "q"); H.createElement(7, 0, "r"); H.appendChild(6, 5); H.insertBefore(1, 7, 2); live(1,2,3,4,5,6,7);`,
  "root freed first": `clone(1, A, [1,2,3,4,5,6,7]); H.removeChild(100, 1); H.free(1); H.appendChild(100, 6); live(2,3,4,5,6,7);`,
  "event target in a lazy clone": `clone(1, A, [1,2,3,4,5,6,7]); above("u"); above("b"); H.insertBefore(1, 6, 2); above("u"); live(1,2,3,4,5,6,7);`,
  "event target below a text leaf": `clone(1, A, [1,2,3,4,5,6,7]); H.setTextChild(5, 21, "t"); above("i"); live(1,2,3,4,5,6,7,21);`,
  "adopt inside a lazy clone": `clone(1, A, [1,2,3,4,5,6,7]); log.push(D.adopt(container.querySelector("u"), 50)); live(1,2,3,4,5,6,7);`,
  "fragment root": `clone(3, F, [50,51,52]); H.appendChild(100, 50); attr(52); H.insertBefore(100, 52, 51); live(51,52);`,
  "fragment root, nothing used before": `clone(3, F, [50,51,52]); H.appendChild(100, 50); live(51,52);`,
  "many clones, rows": `for (let r = 0; r < 20; r++) { const b = 200 + r * 10; clone(1, A, [b, b+1, b+2, b+3, b+4, b+5, b+6]); H.setTextChild(b + 2, b + 7, "row" + r); } H.insertBefore(100, 290, 210); H.removeChild(100, 250); for (let r = 0; r < 20; r++) if (r !== 5) live(200 + r * 10, 200 + r * 10 + 6); above("u");`,
};

/** The page side of a case, as source (vitest would rewrite a dynamic import written in this file). */
const PAGE = `async ({ body, eager }) => {
  const { createDomHost } = await import("/dom-stream/src/dom-host.js");
  document.body.textContent = "";
  const container = document.createElement("section");
  document.body.appendChild(container);
  const host = createDomHost({ eagerClones: eager });
  const H = host.handlers, D = host.imports["host:dom"];
  D.adopt(container, 100);
  D.template(1, "<div><p><b></b>x</p><i></i><span><u></u></span></div>");
  D.template(2, "<em><s></s></em>");
  D.template(3, "<a></a><b></b>");
  const A = 1, B = 2, F = 3;
  const log = [];
  // A clone of A goes into the container at once (as a row would); B and F clones are placed by the case.
  const clone = (id, _t, hs) => { H.cloneTemplate(id, hs, 0, hs.length); if (id === A) H.appendChild(100, hs[0]); };
  const attr = (h) => H.setAttribute(h, "data-used", String(h));
  const above = (sel) => log.push(sel, host.handleAbove(container.querySelector(sel)));
  const live = (...hs) => { for (const h of hs) { const n = host.nodeOf(h); log.push(h, n === null ? null : n.nodeType === 3 ? n.data : n.nodeName); if (n !== null && n.nodeType === 1) H.setAttribute(h, "data-h", String(h)); } };
  new Function("H", "D", "host", "container", "log", "clone", "attr", "above", "live", "A", "B", "F", body)(H, D, host, container, log, clone, attr, above, live, A, B, F);
  return { html: container.innerHTML, log };
}`;

async function runCase(page: import("playwright").Page, body: string, eager: boolean): Promise<{ html: string; log: unknown[] }> {
  return page.evaluate(`(${PAGE})(${JSON.stringify({ body, eager })})`) as Promise<{ html: string; log: unknown[] }>;
}

for (const [name, body] of Object.entries(CASES)) {
  test(`lazy clones match the eager reference: ${name}`, async () => {
    const page = await browser.newPage();
    await page.goto(url);
    const eager = await runCase(page, body, true);
    const lazy = await runCase(page, body, false);
    await page.close();
    expect(lazy).toEqual(eager);
    expect(eager.html).toMatchSnapshot();
  }, 30000);
}
