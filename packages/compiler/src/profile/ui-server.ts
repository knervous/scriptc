/* scriptw project-gen --ui: project-gen as a local single-page app (docs/profile-pipeline.md, "The app").
 *
 * A server on 127.0.0.1 serves the page (profile/ui-page.ts) and a small JSON API, and runs project-gen in this process
 * through the CLI's own config handling (`hooks`, from npm/wasmgc/lib/compile.mjs), so an option means the same in the
 * app as on the command line. The steps:
 *
 *   start    the program: an entry, or a linked app (its file, or the section itself), and the run's options
 *   check    the static half (`--dry-run`): every file of the program with its untyped functions, its own dynamic sites
 *            and its refusals, for the scope tree
 *   run      project-gen over the chosen part (`include`), its log streamed to the page; the assistant's typed copies go
 *            into the overlay, and the report is written
 *   review   the result: what was measured, the edits, each overlay file beside its source; a file dropped from the
 *            overlay, and the overlay checked again (the dry run with the overlay read in place of the sources)
 *
 * One job at a time: the compiler keeps settings for the program it is building. Every request carries the session's
 * token (a header, or `t=` for the event stream and the report) and a local Host, so no other page can reach the API.
 *
 * A run's phases (record, explore, edits, measure) are read from what it says: the record build's summary ends the
 * record build, exploring says `explore:`, its first line after exploring starts the typed edits, and their count starts
 * the measure. Each phase's start time is kept, so a page opened during a run shows how long each took. An error about
 * one setting of the start step names it (`field`), so the page shows it beside that field. */
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { StaticHalf } from "./check.js";
import type { LinkedConfig } from "./linked.js";
import type { OverlayManifest } from "./overlay.js";
import { projectGenPaths, type ProjectGenConfig } from "./project-gen.js";
import type { Scope } from "./scope.js";
import { uiPage } from "./ui-page.js";

/** The start step's settings, as the page edits them. Paths are from `cwd`. */
export interface UiStart {
  mode: "entry" | "linked";
  entry?: string;
  /** A linked app: the file holding its `linked` section (its paths from the file), or the section itself (paths from
   * `cwd`). */
  linkedFile?: string;
  linkedText?: string;
  nativeAny?: boolean;
  compilePackages?: string[];
  out?: string;
  level?: "exact" | "assume";
  budgetMs?: number;
  types?: "npm" | "installed" | "off";
}

export interface UiHooks {
  run(config: ProjectGenConfig, log: (line: string) => void): Promise<unknown>;
  dryRun(config: ProjectGenConfig): Promise<{ lines: string[]; recommended: boolean; pieces?: StaticHalf[] }>;
  readLinked(linked: unknown, base: string): Promise<LinkedConfig>;
}

export interface UiOptions { cwd: string; start: UiStart; scope?: Scope; port?: number; hooks: UiHooks; log?: (line: string) => void }

const slash = (p: string): string => p.split(sep).join("/");
/** A run's phases, in order. */
const PHASES = ["record", "explore", "edits", "measure"] as const;
/** An error about one setting of the start step. */
const fieldError = (field: string, e: unknown): Error => Object.assign(e instanceof Error ? e : new Error(String(e)), { field, status: 400 });
const json = (res: ServerResponse, status: number, body: unknown): void => { res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }).end(JSON.stringify(body)); };
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8" };

/** Starts the app's server. Answers its address (with the session's token) and how to stop it. */
export async function startProjectGenUi(o: UiOptions): Promise<{ url: string; token: string; close: () => Promise<void> }> {
  const token = randomBytes(16).toString("hex");
  let start: UiStart = { level: "exact", ...o.start };
  let scope: Scope = o.scope ?? {};
  let busy: "check" | "run" | null = null, phase = "idle";
  const backlog: string[] = [], listeners = new Set<ServerResponse>();
  let paths: { entry: string; root: string; out: string } | null = null;
  let check: unknown = null, lastRun: { ok: boolean; error?: string; ms: number } | null = null;
  /** The run: when each phase started (ms since 1970), and its log alone. The check before it, which the overlay's check
   * is compared with, and that check. A linked app's pieces, for the build command. */
  let phaseAt: Record<string, number> = {}, runLog: string[] = [], baseline: unknown = null, overlayCheck: unknown = null;
  let pieces: { name: string; entry: string }[] | null = null;
  const emit = (event: Record<string, unknown>): void => {
    const data = `data: ${JSON.stringify(event)}\n\n`;
    for (const res of listeners) res.write(data);
  };
  /** The phase a line of the run starts, if any. */
  const phaseOf = (line: string): string | null => {
    if (/^project-gen: record builds?\b[^:]*, \d+ sites \(/.test(line) || /^explore:/.test(line)) return "explore";
    if (/typed edits? kept/.test(line) || /^project-gen: dynamic sites \d+ -> /.test(line)) return "measure";
    if (phase === "explore" && /^project-gen: /.test(line)) return "edits";
    return null;
  };
  /** Moves the run on to `next`, through any phase it said nothing in. */
  const advance = (next: string): void => {
    const from = PHASES.indexOf(phase as never), to = PHASES.indexOf(next as never);
    for (let i = from + 1; i <= to && from >= 0; i++) { phase = PHASES[i]!; phaseAt[phase] = Date.now(); emit({ type: "phase", phase, at: phaseAt[phase] }); }
  };
  /** A line of the log; `run`: a line of the run's own log. */
  const say = (line: string, run = busy === "run"): void => {
    backlog.push(line);
    if (backlog.length > 2000) backlog.splice(0, backlog.length - 2000);
    if (run) { runLog.push(line); if (runLog.length > 4000) runLog.splice(0, runLog.length - 4000); }
    emit({ type: "log", line, run });
    o.log?.(line);
    if (busy === "run") { const next = phaseOf(line); if (next) advance(next); }
  };

  /** The config the start step and the scope make, as the command line would make it. */
  const configOf = async (s: UiStart, sc: Scope): Promise<ProjectGenConfig> => {
    let linked: LinkedConfig | undefined;
    if (s.mode === "linked") {
      if (s.linkedFile) {
        const file = resolve(o.cwd, s.linkedFile);
        let text: string;
        try { text = readFileSync(file, "utf8"); } catch (e) { throw fieldError("linkedFile", `cannot read the linked file ${file}: ${(e as Error).message}`); }
        let parsed: { linked?: unknown };
        try { parsed = JSON.parse(text) as { linked?: unknown }; } catch (e) { throw fieldError("linkedFile", `the linked file ${file} is not JSON: ${(e as Error).message}`); }
        try { linked = await o.hooks.readLinked(parsed.linked ?? parsed, resolve(file, "..")); } catch (e) { throw fieldError("linkedFile", e); }
      } else if (s.linkedText) {
        let parsed: { linked?: unknown };
        try { parsed = JSON.parse(s.linkedText) as { linked?: unknown }; } catch (e) { throw fieldError("linkedText", `the linked section is not JSON: ${(e as Error).message}`); }
        try { linked = await o.hooks.readLinked(parsed.linked ?? parsed, o.cwd); } catch (e) { throw fieldError("linkedText", e); }
      } else throw fieldError("linkedFile", "a linked app needs its file or its section");
    } else if (!s.entry) throw fieldError("entry", "name the program's entry");
    const entry = linked ? linked.pieces[0]!.entry : resolve(o.cwd, s.entry!);
    if (!linked && !existsSync(entry)) throw fieldError("entry", `the entry ${entry} does not exist`);
    // The output directory, named: the run writes where the review reads.
    const out = projectGenPaths({ entry, ...(linked ? { linked } : {}), ...(s.out ? { out: resolve(o.cwd, s.out) } : {}) }).out;
    return {
      entry, ...(linked ? { linked } : {}),
      compile: { ...(s.nativeAny !== undefined ? { nativeAny: s.nativeAny } : {}), ...(s.compilePackages?.length ? { npmStatic: s.compilePackages } : {}) },
      out,
      ...(sc.include?.length ? { include: [...sc.include] } : {}), ...(sc.exclude?.length ? { exclude: [...sc.exclude] } : {}),
      migrate: s.level ?? "exact", apply: "overlay", report: "write",
      ...(s.budgetMs ? { explore: { budgetMs: s.budgetMs } } : {}), ...(s.types ? { types: s.types } : {}),
    } as ProjectGenConfig;
  };

  /** A linked app's pieces, their entries from the working directory. */
  const piecesOf = (config: ProjectGenConfig): { name: string; entry: string }[] | null => config.linked ? config.linked.pieces.map((p) => ({ name: p.name, entry: slash(relative(o.cwd, p.entry)) })) : null;

  /** The dry run's files, named from the root; a file two pieces compile once, with the larger counts. */
  const checked = (r: Awaited<ReturnType<UiHooks["dryRun"]>>, root: string) => {
    const files = new Map<string, { file: string; functions: number; untyped: number; dynamic: number; refused: number }>();
    for (const p of r.pieces ?? []) for (const f of p.files ?? []) {
      const file = slash(relative(root, f.file)), had = files.get(file);
      files.set(file, had ? { file, functions: Math.max(had.functions, f.functions), untyped: Math.max(had.untyped, f.untyped), dynamic: Math.max(had.dynamic, f.dynamic), refused: Math.max(had.refused, f.refused) } : { ...f, file });
    }
    return { root, lines: r.lines, recommended: r.recommended, pieces: (r.pieces ?? []).map((p) => ({ name: p.name ?? "", ok: p.ok, lines: p.lines })), files: [...files.values()].sort((a, b) => (a.file < b.file ? -1 : 1)) };
  };

  /** The run's results: its measure and edits, and each overlay file beside its source. */
  const results = () => {
    if (!paths) return null;
    const read = (f: string): unknown => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };
    const assistant = read(join(paths.out, "assistant.json")), report = read(join(paths.out, "report.json")) as { exploration?: unknown; linked?: unknown; errors?: string[] } | null;
    const manifest = read(join(paths.out, "overlay.json")) as OverlayManifest | null;
    const root = manifest ? (isAbsolute(manifest.root) ? manifest.root : resolve(paths.out, manifest.root)) : paths.root;
    const text = (f: string): string | null => { try { return readFileSync(f, "utf8"); } catch { return null; } };
    // A copy whose source changed since the run is not read by a build (profile/overlay.ts): `stale`.
    const overlay = (manifest?.files ?? []).map((f) => {
      const source = text(resolve(root, f.path));
      return { path: f.path, as: f.as ?? null, edits: f.edits, fences: f.fences, source, copy: text(join(paths!.out, f.copy)), stale: source !== null && createHash("sha256").update(source).digest("hex") !== f.base };
    });
    return { out: paths.out, assistant, exploration: report?.exploration ?? null, linked: report?.linked ?? null, errors: report?.errors ?? [], overlay, report: existsSync(join(paths.out, "report.html")) };
  };

  /** Drops files from the overlay: their copies and their entries. */
  const drop = (files: readonly string[]): void => {
    if (!paths) return;
    const at = join(paths.out, "overlay.json");
    if (!existsSync(at)) return;
    const m = JSON.parse(readFileSync(at, "utf8")) as OverlayManifest, gone = new Set(files);
    for (const f of m.files.filter((x) => gone.has(x.path))) {
      rmSync(join(paths.out, f.copy), { force: true });
      // And the folders the copy leaves empty, up to src/.
      for (let d = dirname(join(paths.out, f.copy)); d.startsWith(join(paths.out, "src") + sep); d = dirname(d)) { try { rmdirSync(d); } catch { break; } }
    }
    m.files = m.files.filter((x) => !gone.has(x.path));
    if (m.files.length || m.catchesAnnotated) writeFileSync(at, JSON.stringify(m, null, 1) + "\n"); else rmSync(at, { force: true });
  };

  /** A job, one at a time. */
  const job = async <T>(kind: "check" | "run", work: () => Promise<T>): Promise<T> => {
    if (busy) throw Object.assign(new Error(`project-gen is busy (${busy})`), { status: 409 });
    busy = kind;
    emit({ type: "busy", busy });
    try { return await work(); } finally { busy = null; emit({ type: "busy", busy: null }); }
  };

  const body = (req: IncomingMessage): Promise<Record<string, unknown>> => new Promise((ok, fail) => {
    let size = 0;
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => { size += c.length; if (size > 4 << 20) { fail(new Error("the request is too large")); req.destroy(); } else parts.push(c); });
    req.on("end", () => { try { ok(parts.length ? JSON.parse(Buffer.concat(parts).toString("utf8")) as Record<string, unknown> : {}); } catch (e) { fail(e); } });
    req.on("error", fail);
  });

  let port = 0;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    // Only this machine's pages, by the address this server answers at, with the session's token.
    const host = req.headers.host ?? "";
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) { res.writeHead(403).end(); return; }
    const authorized = req.headers["x-scriptw-token"] === token || url.searchParams.get("t") === token;
    try {
      if (req.method === "GET" && url.pathname === "/") {
        if (!authorized) { res.writeHead(403, { "Content-Type": "text/plain" }).end("open the address scriptw printed (it carries the session's token)"); return; }
        res.writeHead(200, { "Content-Type": TYPES[".html"]!, "Cache-Control": "no-store" }).end(uiPage(token)); return;
      }
      if (!authorized) { res.writeHead(403).end(); return; }
      if (req.method === "GET" && url.pathname === "/api/events") {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
        res.write(`data: ${JSON.stringify({ type: "hello", busy, phase, phaseAt, run: lastRun, log: backlog.slice(-400), runLog: runLog.slice(-2000) })}\n\n`);
        listeners.add(res);
        req.on("close", () => listeners.delete(res));
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/state") {
        json(res, 200, { cwd: o.cwd, start, scope, busy, phase, phaseAt, paths, pieces, check, baseline, overlayCheck, run: lastRun, results: lastRun?.ok ? results() : null });
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/result") { json(res, 200, results()); return; }
      if (req.method === "GET" && url.pathname.startsWith("/out/") && paths) {
        const file = resolve(paths.out, decodeURIComponent(url.pathname.slice("/out/".length)));
        if (!file.startsWith(paths.out + sep) || !existsSync(file)) { res.writeHead(404).end(); return; }
        res.writeHead(200, { "Content-Type": TYPES[file.slice(file.lastIndexOf("."))] ?? "text/plain; charset=utf-8", "Cache-Control": "no-store" }).end(readFileSync(file));
        return;
      }
      if (req.method !== "POST") { res.writeHead(404).end(); return; }
      const b = await body(req);
      if (url.pathname === "/api/check") {
        const s = { ...start, ...(b["start"] as UiStart) };
        const r = await job("check", async () => {
          const config = await configOf(s, {});
          const p = projectGenPaths(config);
          say(`check: ${s.mode === "linked" ? `the linked app (${config.linked!.pieces.map((x) => x.name).join(", ")})` : relative(o.cwd, p.entry)}`);
          const t0 = Date.now(), dry = await o.hooks.dryRun(config);
          for (const line of dry.lines) say(`project-gen: ${line}`);
          say(`check: ${Date.now() - t0} ms`);
          start = s; paths = p; pieces = piecesOf(config);
          return check = checked(dry, p.root);
        });
        json(res, 200, r);
        return;
      }
      if (url.pathname === "/api/run") {
        if (busy) { json(res, 409, { error: `project-gen is busy (${busy})` }); return; }
        const s = { ...start, ...(b["start"] as UiStart | undefined) }, sc: Scope = { include: (b["include"] as string[] | undefined) ?? [], exclude: (b["exclude"] as string[] | undefined) ?? [] };
        const config = await configOf(s, sc);
        if (busy) { json(res, 409, { error: `project-gen is busy (${busy})` }); return; }
        start = s; scope = sc; paths = projectGenPaths(config); pieces = piecesOf(config);
        json(res, 202, { started: true, paths });
        const t0 = Date.now();
        phase = "record"; phaseAt = { record: t0 }; runLog = []; baseline = check; overlayCheck = null;
        emit({ type: "phase", phase, at: t0 });
        job("run", () => o.hooks.run(config, say)).then(
          () => { const ms = Date.now() - t0; lastRun = { ok: true, ms }; phase = "done"; phaseAt["done"] = Date.now(); emit({ type: "done", ok: true, ms }); },
          (e: Error) => { const ms = Date.now() - t0; lastRun = { ok: false, error: e.message, ms }; phaseAt["done"] = Date.now(); say(`project-gen failed: ${e.message}`, true); phase = "failed"; emit({ type: "done", ok: false, error: e.message, ms }); });
        return;
      }
      if (url.pathname === "/api/overlay/drop") {
        if (busy) { json(res, 409, { error: `project-gen is busy (${busy})` }); return; }
        drop(((b["files"] as string[] | undefined) ?? []).filter((f) => typeof f === "string"));
        overlayCheck = null;
        json(res, 200, results());
        return;
      }
      if (url.pathname === "/api/check-overlay") {
        if (!paths) { json(res, 409, { error: "nothing has run yet" }); return; }
        const r = await job("check", async () => {
          const config = await configOf(start, scope);
          // The dry run with the overlay read in place of the sources (CompileOptions.profile).
          const dry = await o.hooks.dryRun({ ...config, compile: { ...config.compile, profile: paths!.out } });
          for (const line of dry.lines) say(`with the overlay: ${line}`);
          return overlayCheck = checked(dry, paths!.root);
        });
        json(res, 200, r);
        return;
      }
      res.writeHead(404).end();
    } catch (e) {
      const status = (e as { status?: number }).status ?? 400, field = (e as { field?: string }).field;
      json(res, status, { error: (e as Error).message, ...(field ? { field } : {}) });
    }
  });
  await new Promise<void>((ok) => server.listen(o.port ?? 0, "127.0.0.1", ok));
  port = (server.address() as { port: number }).port;
  return {
    url: `http://127.0.0.1:${port}/?t=${token}`, token,
    close: () => new Promise((ok) => { for (const r of listeners) r.end(); server.close(() => ok()); }),
  };
}
