// The project-gen app's server (profile/ui-server.ts) with stand-in hooks: no compile runs here. What its API answers,
// what it passes project-gen, and who may reach it.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { ProjectGenConfig } from "./project-gen.js";
import { startProjectGenUi } from "./ui-server.js";
import { uiPage } from "./ui-page.js";

let dir = "", app: Awaited<ReturnType<typeof startProjectGenUi>>, port = 0;
const ran: ProjectGenConfig[] = [], dried: ProjectGenConfig[] = [];
let release: (() => void) | null = null;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "scriptw-ui-"));
  for (const f of ["main.ts", "lib/a.ts", "lib/b.ts"]) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), `// ${f}\nexport const x = 1;\n`); }
  app = await startProjectGenUi({
    cwd: dir, start: { mode: "entry", entry: "main.ts", level: "assume" },
    hooks: {
      dryRun: async (config) => {
        dried.push(config);
        const files = [{ file: join(dir, "lib/a.ts"), functions: 2, untyped: 1, dynamic: 3, refused: 0 }, { file: join(dir, "main.ts"), functions: 1, untyped: 0, dynamic: 1, refused: 1 }];
        return { lines: ["2 of 3 functions take or return a value without a type"], recommended: false, pieces: [{ ok: true, files, lines: [], recommended: false, errors: 0, refused: { refusals: 0, places: 0, roots: 0, files: [], groups: [] } as never }] };
      },
      // A run: what project-gen writes, an overlay of one copy, and its log.
      run: async (config, log) => {
        ran.push(config);
        log("project-gen: record build, 3 sites (10 ms)");
        await new Promise<void>((ok) => { release = ok; });
        log("explore: click button go +1 (3)");
        log("project-gen: types of a-package: 1 parameters typed");
        log("project-gen: 1 typed edit kept, 0 dropped (1 type checks, 5 ms)");
        const out = config.out!;
        mkdirSync(join(out, "src/lib"), { recursive: true });
        writeFileSync(join(out, "src/lib/a.ts"), "// lib/a.ts\nexport const x: number = 1;\n");
        writeFileSync(join(out, "overlay.json"), JSON.stringify({ schema: "scriptw-overlay/1", root: dir, files: [{ path: "lib/a.ts", copy: "src/lib/a.ts", base: createHash("sha256").update(readFileSync(join(dir, "lib/a.ts"))).digest("hex"), edits: 1, fences: 0 }] }));
        writeFileSync(join(out, "assistant.json"), JSON.stringify({ measure: { before: { dynamicSites: 4 }, after: { dynamicSites: 3 } }, edits: { kept: [{ file: "lib/a.ts", line: 2, rule: "r", text: "typed" }], dropped: [] } }));
        writeFileSync(join(out, "report.json"), JSON.stringify({ exploration: { reached: 1, functions: 1 }, errors: [] }));
        writeFileSync(join(out, "report.html"), "<!doctype html><title>project-gen report</title>");
        return {};
      },
      readLinked: async (linked) => linked as never,
    },
  });
  port = Number(new URL(app.url).port);
});
afterAll(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });

/** A request with the session's token unless told otherwise, and the Host given. */
function call(method: string, path: string, body?: unknown, o: { token?: string | null; host?: string } = {}): Promise<{ status: number; json: () => unknown; text: string }> {
  return new Promise((ok, fail) => {
    const headers: Record<string, string> = { host: o.host ?? `127.0.0.1:${port}`, "content-type": "application/json" };
    if (o.token !== null) headers["x-scriptw-token"] = o.token ?? app.token;
    const req = request({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => ok({ status: res.statusCode ?? 0, text, json: () => JSON.parse(text) }));
    });
    req.on("error", fail);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

/** The event stream's events until one satisfies `until`. */
function events(until: (e: { type: string; [k: string]: unknown }) => boolean): Promise<{ type: string; [k: string]: unknown }[]> {
  return new Promise((ok, fail) => {
    const seen: { type: string; [k: string]: unknown }[] = [];
    const req = request({ host: "127.0.0.1", port, path: `/api/events?t=${app.token}`, headers: { host: `127.0.0.1:${port}` } }, (res) => {
      let buffer = "";
      res.on("data", (c) => {
        buffer += c;
        for (let at = buffer.indexOf("\n\n"); at >= 0; at = buffer.indexOf("\n\n")) {
          const e = JSON.parse(buffer.slice(0, at).replace(/^data: /, "")) as { type: string };
          buffer = buffer.slice(at + 2);
          seen.push(e);
          if (until(e)) { req.destroy(); ok(seen); return; }
        }
      });
    });
    req.on("error", (e) => (seen.length ? undefined : fail(e)));
    req.end();
  });
}

test("only this machine's pages with the session's token reach it", async () => {
  expect((await call("GET", "/", undefined, { token: null })).status).toBe(403);
  expect((await call("GET", `/?t=${app.token}`, undefined, { token: null })).status).toBe(200);
  expect((await call("GET", "/api/state", undefined, { token: "wrong" })).status).toBe(403);
  expect((await call("GET", `/?t=${app.token}`, undefined, { token: null, host: `example.com:${port}` })).status).toBe(403);
  expect((await call("POST", "/api/run", {}, { token: null })).status).toBe(403);
  // The page carries the token, and its script parses.
  const html = uiPage("the-token");
  expect(html).toContain(`const TOKEN = "the-token";`);
  expect(() => new Function(/<script>\n([\s\S]*?)<\/script>/.exec(html)![1]!)).not.toThrow();
});

test("check: the dry run of the program the start step names, its files from the root", async () => {
  const r = await call("POST", "/api/check", { start: { mode: "entry", entry: "main.ts", nativeAny: true, level: "assume" } });
  expect(r.status).toBe(200);
  expect(r.json()).toMatchObject({ files: [{ file: "lib/a.ts", untyped: 1, dynamic: 3 }, { file: "main.ts", refused: 1 }] });
  expect(dried.at(-1)).toMatchObject({ entry: join(dir, "main.ts"), compile: { nativeAny: true }, migrate: "assume", apply: "overlay" });
  // An error about one setting names it, so the page shows it beside that field.
  expect((await call("POST", "/api/check", { start: { mode: "entry", entry: "missing.ts" } })).json()).toMatchObject({ error: expect.stringContaining("does not exist"), field: "entry" });
  expect((await call("POST", "/api/check", { start: { mode: "entry", entry: "" } })).json()).toMatchObject({ field: "entry" });
  expect((await call("POST", "/api/check", { start: { mode: "linked", linkedText: "{ not json" } })).json()).toMatchObject({ error: expect.stringContaining("not JSON"), field: "linkedText" });
  expect((await call("POST", "/api/check", { start: { mode: "linked", linkedFile: "none.json" } })).json()).toMatchObject({ error: expect.stringContaining("cannot read"), field: "linkedFile" });
  // The start step as it was last checked.
  await call("POST", "/api/check", { start: { mode: "entry", entry: "main.ts", nativeAny: true, level: "assume" } });
});

test("run: the chosen part as include, its log and phases streamed, one job at a time; then its results", async () => {
  const stream = events((e) => e.type === "done");
  const r = await call("POST", "/api/run", { include: ["lib/"] });
  expect(r.status).toBe(202);
  expect(ran.at(-1)).toMatchObject({ include: ["lib/"], migrate: "assume", apply: "overlay", report: "write", out: join(dir, ".scriptw", "gen") });
  expect((await call("POST", "/api/run", { include: [] })).status).toBe(409);
  expect((await call("POST", "/api/check", {})).status).toBe(409);
  // A page opened during the run hears the phase so far, when it started, and the run's own log.
  const hello = (await events((e) => e.type === "hello"))[0]!;
  expect(hello).toMatchObject({ busy: "run", phase: "explore", runLog: ["project-gen: record build, 3 sites (10 ms)"] });
  expect(Object.keys(hello["phaseAt"] as object)).toEqual(["record", "explore"]);
  release!();
  const seen = await stream;
  // Each phase in order, as the run starts it: the record build's summary ends it, the first line after exploring starts
  // the edits, their count starts the measure.
  expect(seen.filter((e) => e.type === "phase").map((e) => e["phase"])).toEqual(["record", "explore", "edits", "measure"]);
  expect(seen.filter((e) => e.type === "phase").every((e) => typeof e["at"] === "number")).toBe(true);
  expect(seen.filter((e) => e.type === "log" && e["run"]).map((e) => e["line"])).toContain("explore: click button go +1 (3)");
  expect(seen.at(-1)).toMatchObject({ type: "done", ok: true, ms: expect.any(Number) });
  const result = (await call("GET", "/api/result")).json() as { overlay: { path: string; source: string; copy: string }[]; report: boolean };
  expect(result.overlay).toEqual([{ path: "lib/a.ts", as: null, edits: 1, fences: 0, source: "// lib/a.ts\nexport const x = 1;\n", copy: "// lib/a.ts\nexport const x: number = 1;\n", stale: false }]);
  expect(result.report).toBe(true);
  // A source edited since the run: its copy is stale, and a build reads the source.
  writeFileSync(join(dir, "lib/a.ts"), "// lib/a.ts\nexport const x = 2;\n");
  expect((await call("GET", "/api/result")).json()).toMatchObject({ overlay: [{ path: "lib/a.ts", stale: true }] });
  writeFileSync(join(dir, "lib/a.ts"), "// lib/a.ts\nexport const x = 1;\n");
  expect((await call("GET", `/out/report.html?t=${app.token}`, undefined, { token: null })).text).toContain("project-gen report");
  expect((await call("GET", `/out/..%2F..%2Fmain.ts?t=${app.token}`, undefined, { token: null })).status).toBe(404);
});

test("review: a file dropped from the overlay, and the overlay checked with the dry run reading it", async () => {
  const out = join(dir, ".scriptw", "gen");
  // The check before the run is kept beside the run, for the overlay's check to be compared with.
  const state = (await call("GET", "/api/state")).json() as { baseline: { files: unknown[] }; phaseAt: Record<string, number>; results: unknown; overlayCheck: unknown };
  expect(state.baseline.files).toHaveLength(2);
  expect(Object.keys(state.phaseAt)).toEqual(["record", "explore", "edits", "measure", "done"]);
  expect(state.results).not.toBeNull();
  expect(state.overlayCheck).toBeNull();
  const after = (await call("POST", "/api/overlay/drop", { files: ["lib/a.ts"] })).json() as { overlay: unknown[] };
  expect(after.overlay).toEqual([]);
  expect(existsSync(join(out, "src/lib/a.ts"))).toBe(false);
  expect(existsSync(join(out, "src/lib"))).toBe(false);
  expect(existsSync(join(out, "overlay.json"))).toBe(false);
  expect((await call("POST", "/api/check-overlay", {})).status).toBe(200);
  expect(dried.at(-1)).toMatchObject({ include: ["lib/"], compile: { profile: out } });
  expect(((await call("GET", "/api/state")).json() as { overlayCheck: { files: unknown[] } }).overlayCheck.files).toHaveLength(2);
  expect(JSON.parse(readFileSync(join(out, "assistant.json"), "utf8"))).toMatchObject({ edits: { kept: [{ file: "lib/a.ts" }] } });
});
