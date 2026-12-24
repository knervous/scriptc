/* Loading the parts of a split module (split.ts: experimentalColdSplit).
 *
 * The first module runs by itself. Each function it left out has a stub in the modules that call it: it calls
 * `split.load<part>` while `split.ready<part>` is 0, then the function through the shared table `split.cold`. A part arrives either in the
 * background, after the first module has started, or at once when a stub needs it earlier: `load<part>` then reads and
 * compiles it synchronously, so the program goes on as if the function had always been there. A part is instantiated once,
 * never twice: its own globals are program state.
 *
 * A part that cannot be had fails the calls that need it, each with an error that names the file, and must not stop the
 * page besides: asking for it blocks the page, so after a failed attempt the next calls fail at once for a while, and a
 * part that is there but wrong (of another build, or not a module) is not asked for again. */

import { readCustomSections } from "./capabilities.js";
import { OWN_STUBS_SCHEMA, PART_SECTION, PRIMARY_MODULE, SPLIT_MODULE, SPLIT_SCHEMA, SPLIT_SECTION, START_EXPORT, type SplitRecord } from "./split.js";

/** A part: its bytes, or the module compiled with the first one's compile options (linkedCompileOptions). With `imports`,
 * further import modules of this part's own: the string constants (`'`) an environment supplies per file, for one. */
export type ColdModule = Uint8Array | object | { module: Uint8Array | object; imports: Record<string, Record<string, unknown>> };
/** Where a split module's parts come from, by their number in the module's record (0 for the only one). `now` is asked when
 * the program calls into a part before it has arrived; `later` for each in turn in the background, once the first module is
 * instantiated. */
export interface ColdModuleSource {
  now(part: number): ColdModule;
  later?(part: number): Promise<ColdModule>;
}

interface SplitEngine {
  compile(bytes: Uint8Array, options: unknown): Promise<object>;
  Module: (new (bytes: Uint8Array, options: unknown) => object) & { imports(module: object): { module: string; name: string }[]; customSections?(module: object, name: string): ArrayBuffer[] };
  Instance: new (module: object, imports: unknown) => object;
  Global: new (type: { value: string; mutable: boolean }, value: number) => { value: number };
  Table: new (type: { element: string; initial: number; maximum: number }) => object;
}
const engine = (globalThis as unknown as { WebAssembly: SplitEngine }).WebAssembly;

/** What a first module says about its parts; null for a module that is whole. */
export function splitRecord(module: Uint8Array | object): SplitRecord | null {
  const stored = module instanceof Uint8Array ? readCustomSections(module, SPLIT_SECTION)[0] : engine.Module.customSections?.(module, SPLIT_SECTION)?.[0];
  if (!stored) return null;
  const record = JSON.parse(new TextDecoder().decode(stored)) as SplitRecord;
  if (record.schema !== SPLIT_SCHEMA && record.schema !== OWN_STUBS_SCHEMA) throw new Error(`this module was split as "${record.schema}", but this host loads "${SPLIT_SCHEMA}" and "${OWN_STUBS_SCHEMA}": rebuild the module with the matching compiler`);
  return record;
}

/** How long the calls into a part that could not be read fail without asking again. */
const RETRY_MS = 5000;
const now = (): number => (globalThis as unknown as { performance: { now(): number } }).performance.now();

export interface SplitLink {
  /** The first module's `split` imports. */
  imports: Record<string, unknown>;
  /** Hands over the first instance's exports, runs the program's start function and starts the background loads. */
  start(exports: Record<string, unknown>): void;
  /** Resolves when every part is in place, by either way; rejects when a background load failed (a call into that part
   * still tries again, by itself, and so do the other parts). */
  settled: Promise<void>;
}

/** `all` is the import object the first module was instantiated with: the parts take their host functions from it.
 * `strings` serves the string builtins where the engine does not. `suppliedStrings`: the environment supplies the string
 * constants, so each part's are in `all` or in its own imports, and none is served from its name. */
export function linkSplit(record: SplitRecord, source: ColdModuleSource, all: Record<string, Record<string, unknown>>, compileOptions: unknown, strings: Record<string, unknown>, suppliedStrings = false): SplitLink {
  const cold = new engine.Table({ element: "anyfunc", initial: record.slots, maximum: record.slots });
  const ready = record.parts.map(() => new engine.Global({ value: "i32", mutable: true }, 0));
  let first: Record<string, unknown> | null = null, left = record.parts.length, placed = (): void => {}, failed = (_: unknown): void => {};
  const settled = new Promise<void>((resolve, reject) => { placed = resolve; failed = reject; });
  settled.catch(() => {});
  const opened = (x: ColdModule): { module: Uint8Array | object; imports?: Record<string, Record<string, unknown>> } =>
    x instanceof Uint8Array || x instanceof engine.Module ? { module: x } : x as { module: Uint8Array | object; imports: Record<string, Record<string, unknown>> };
  const place = (part: number, module: object, own: Record<string, Record<string, unknown>> = {}): void => {
    if (ready[part]!.value) return;
    if (first === null) throw new Error("the split module's first part called into another before it was instantiated");
    // The parts are linked by number, so one of another build would link and be wrong.
    const section = engine.Module.customSections?.(module, PART_SECTION)?.[0], from = section ? new TextDecoder().decode(section) : "no split build";
    if (from !== `${record.id} ${part}`) throw new Error(`${record.parts[part]}: this is not part ${part} of this build (${record.id}) but of ${from}: the module and its parts have to come from one build`);
    const imports: Record<string, Record<string, unknown>> = { ...all, ...own, [SPLIT_MODULE]: links, [PRIMARY_MODULE]: first };
    // What the engine did not serve itself is still listed (host.ts, strings:constants and strings:polyfill), whether or not
    // the first module uses it: a string constant is named by its text.
    const listed = engine.Module.imports(module), constants = suppliedStrings ? [] : listed.filter((i) => i.module === "'");
    if (constants.length) imports["'"] = { ...all["'"], ...Object.fromEntries(constants.map((i) => [i.name, i.name])) };
    if (listed.some((i) => i.module === "wasm:js-string")) imports["wasm:js-string"] ??= strings;
    new engine.Instance(module, imports);
    ready[part]!.value = 1;
    if (--left === 0) placed();
  };
  const failures: ({ error: unknown; until: number } | undefined)[] = [];
  const load = (part: number): void => {
    const before = failures[part];
    if (before && now() < before.until) throw before.error;
    let arrived = false;
    try {
      const { module, imports } = opened(source.now(part));
      // Many servers answer a missing file with a page of theirs.
      if (module instanceof Uint8Array && !(module[0] === 0 && module[1] === 0x61 && module[2] === 0x73 && module[3] === 0x6d)) throw new Error(`${record.parts[part]}: what the server answered is not a WebAssembly module`);
      arrived = true;
      place(part, module instanceof Uint8Array ? new engine.Module(module, compileOptions) : module, imports);
    } catch (error) { failures[part] = { error, until: arrived ? Infinity : now() + RETRY_MS }; throw error; }
  };
  const links: Record<string, unknown> = { cold, ...Object.fromEntries(record.parts.flatMap((_, k) => [[`ready${k}`, ready[k]], [`load${k}`, () => load(k)]])) };
  return {
    settled,
    imports: links,
    start(exports) {
      first = exports;
      (exports[START_EXPORT] as (() => void) | undefined)?.();
      // One after another: a page that is starting keeps most of the network and the processor.
      if (source.later) void (async () => {
        for (let k = 0; k < record.parts.length; k++) try {
          if (ready[k]!.value) continue;
          const { module, imports } = opened(await source.later!(k));
          if (!ready[k]!.value) place(k, module instanceof Uint8Array ? await engine.compile(module, compileOptions) : module, imports);
        } catch (e) { failed(e); }
      })();
    },
  };
}

interface PageRequest { open(method: string, url: string, async: boolean): void; overrideMimeType(type: string): void; send(): void; status: number; responseText: string }

/** When the page has nothing else to do, or after `ms`: a program that is starting keeps the network and the processor. */
const idle = (ms: number): Promise<void> => new Promise((resolve) => {
  const g = globalThis as unknown as { requestIdleCallback?: (f: () => void, options: { timeout: number }) => void; setTimeout(f: () => void, ms: number): void };
  if (typeof g.requestIdleCallback === "function") g.requestIdleCallback(() => resolve(), { timeout: ms }); else g.setTimeout(resolve, ms / 4);
});

/** The parts read from `urls` (one, or each part's): in the background by `later` once the page is idle, and for a call that
 * cannot wait by a synchronous request (which every browser still serves on a page and in a worker), as text whose code
 * units are the bytes. */
export function coldModuleAt(urls: URL | readonly URL[], later: (part: number) => Promise<ColdModule>): ColdModuleSource {
  return {
    later: (part) => idle(2000).then(() => later(part)),
    now(part) {
      const url = urls instanceof URL ? urls : urls[part]!;
      const Request = (globalThis as unknown as { XMLHttpRequest?: new () => PageRequest }).XMLHttpRequest;
      if (Request === undefined) throw new Error(`${url.href}: the program needs this module now, and this host has no synchronous request: pass \`cold\` with a \`now\` that reads it`);
      const request = new Request();
      request.open("GET", url.href, false);
      request.overrideMimeType("text/plain; charset=x-user-defined");
      request.send();
      if (request.status !== 200 && request.status !== 0) throw new Error(`${url.href}: HTTP ${request.status}`);
      const text = request.responseText, bytes = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 255;
      return bytes;
    },
  };
}
