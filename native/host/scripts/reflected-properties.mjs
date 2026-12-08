// The properties of HTML elements that reflect an attribute, as a real Electron has them: it sets every settable
// property of a new element of each tag and looks which attribute changed. Writes the table the host reads
// (scriptc-host-core/src/reflected.tsv) and the rows the Electron test app sets again, in Electron and natively
// (tests/electron-gen/app/src/renderer/lib/reflected-rows.ts).
//
//   node native/host/scripts/reflected-properties.mjs --electron=<path to the Electron executable>
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const electron = process.argv.find((a) => a.startsWith("--electron="))?.slice("--electron=".length);
if (electron === undefined) throw new Error("--electron=<path to the Electron executable> is required");
const repo = fileURLToPath(new URL("../../../", import.meta.url));

// Left out. A page tests for these before it uses what they switch on, and the host does not do that.
const BEHAVIOUR = "autofocus closedBy command inert popover popoverTargetAction disablePictureInPicture disableRemotePlayback webkitdirectory fetchPriority";
// Experiments and advertising.
const EXPERIMENTS = "adAuctionHeaders allowPaymentRequest attributionSrc browsingTopics credentialless csp focusGroupStart incremental privateToken sharedStorageWritable shadowRootClonable shadowRootCustomElementRegistry shadowRootDelegatesFocus shadowRootMode shadowRootReferenceTarget shadowRootSerializable shadowRootSlotAssignment virtualKeyboardPolicy writingSuggestions";
const SKIP = new Set(`${BEHAVIOUR} ${EXPERIMENTS}`.split(" "));

const probe = () => {
  const TAGS = "a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript object ol optgroup option output p picture pre progress q s samp script search section select slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr".split(" ");
  const rows = new Map();
  const read = (e, p) => {
    try {
      const v = e[p];
      return v === null || ["string", "number", "boolean"].includes(typeof v) ? v : undefined;
    } catch {
      return undefined;
    }
  };
  for (const tag of TAGS) {
    for (let proto = Object.getPrototypeOf(document.createElement(tag)); proto !== Element.prototype; proto = Object.getPrototypeOf(proto)) {
      for (const [name, d] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
        if (!d.get || !d.set || name.startsWith("on") || ["innerText", "outerText"].includes(name)) continue;
        const e = document.createElement(tag);
        const absent = read(e, name);
        if (absent === undefined) continue;
        const sample = typeof absent === "boolean" ? !absent : typeof absent === "number" ? 7 : "s1";
        try {
          e[name] = sample;
        } catch {
          continue;
        }
        if (e.attributes.length !== 1) continue;
        const { name: attr, value: wrote } = e.attributes[0];
        const back = read(e, name);
        // A form's action and a base's href answer the page's URL when absent.
        const own = absent === location.href;
        const kind = typeof absent === "boolean" ? (wrote === "" ? "flag" : `word ${wrote}`) : typeof absent === "number" ? "number" : back === sample ? "text" : typeof back === "string" && back === new URL("s1", location.href).href ? (own ? "page url" : "url") : "choice";
        const key = [name, attr, kind, own ? '""' : JSON.stringify(absent)].join("\t");
        const tags = rows.get(key) ?? new Set();
        // A property every element has may start otherwise on some (a link's and an image's draggable).
        tags.add(proto === HTMLElement.prototype && read(document.createElement("div"), name) === absent ? "*" : tag);
        rows.set(key, tags);
      }
    }
  }
  return [...rows].map(([key, tags]) => `${key}\t${[...tags].join(" ")}`).sort();
};

const dir = mkdtempSync(join(tmpdir(), "reflected-"));
try {
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "reflected", main: "main.js" }));
  writeFileSync(join(dir, "page.html"), "<!doctype html><title>reflected</title>");
  writeFileSync(join(dir, "main.js"), `const { app, BrowserWindow } = require("electron");
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  await w.loadFile("page.html");
  require("fs").writeFileSync("rows.json", JSON.stringify(await w.webContents.executeJavaScript(${JSON.stringify(`(${probe})()`)})));
  app.quit();
});`);
  const run = spawnSync(electron, [dir, `--user-data-dir=${join(dir, "data")}`], { cwd: dir, stdio: "ignore", timeout: 60_000 });
  if (run.status !== 0) throw new Error(`Electron ended with ${run.status ?? run.signal}`);
  const rows = JSON.parse(readFileSync(join(dir, "rows.json"), "utf8")).filter((row) => !SKIP.has(row.split("\t")[0]));
  writeFileSync(join(repo, "native/host/crates/scriptc-host-core/src/reflected.tsv"), `${rows.join("\n")}\n`);
  writeFileSync(join(repo, "tests/electron-gen/app/src/renderer/lib/reflected-rows.ts"), `// Made by native/host/scripts/reflected-properties.mjs: property, attribute, kind, value when absent, tags.\nexport const ROWS = ${JSON.stringify(rows.join("\n")).replaceAll("\\n", "\\n\\\n")};\n`);
  console.log(`${rows.length} rows`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
