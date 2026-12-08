/* Coverage-guided calls into a package (project-gen on a package; package-program.ts makes the program).
 *
 * The compiled program leaves `globalThis.__scriptwPackage = { lib, examples, pool }` on the page. One injected script
 * drives it:
 * - every example once;
 * - then the exports: functions are called, constructors (a prototype with members) are called with `new`, and the
 *   methods of what they return become targets too, one per class and name. Arguments come from the pool and from
 *   earlier results. A target that adds coverage is tried more; one that does not is dropped after a few tries.
 * Nothing awaits: a promise a call returns is left to settle between batches.
 *
 * Any call may loop forever on arguments its author never meant. Calls run in batches, and a batch that does not answer
 * in time is terminated (Runtime.terminateExecution) and its current target dropped. Choices are deterministic for a
 * seed, apart from where a batch ends. */
import type { ChromePage } from "./chrome.js";
import type { ExploreResult, ExploreStep, PackageCalls } from "./explore-page.js";

export const PACKAGE_SCRIPT = String.raw`(() => {
  for (const k of ["alert", "confirm", "prompt", "print", "open", "close"]) globalThis[k] = () => null;
  const coverage = () => globalThis.__scriptwProfile.coverage();
  const isObject = (v) => (typeof v === "object" && v !== null) || typeof v === "function";
  // The page's own objects and functions are not the package's.
  const native = (f) => { try { return /\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(f)); } catch { return true; } };
  const pageOwn = (v) => v === globalThis || v === document || v instanceof Node || v instanceof Promise || v instanceof ArrayBuffer || ArrayBuffer.isView(v) || v instanceof Date || v instanceof RegExp || v instanceof Map || v instanceof Set;
  const members = (v) => {
    const names = new Set();
    for (let o = v, d = 0; o && o !== Object.prototype && o !== Function.prototype && o !== Array.prototype && d < 6; o = Object.getPrototypeOf(o), d++)
      for (const k of Object.getOwnPropertyNames(o)) if (!/^(constructor|prototype|caller|callee|arguments|length|name|__proto__)$/.test(k)) names.add(k);
    return [...names].slice(0, 400);
  };
  const constructible = (f) => { try { return isObject(f.prototype) && (Object.getOwnPropertyNames(f.prototype).length > 1 || /^class\b/.test(Function.prototype.toString.call(f)) || /(^|\.)[A-Z]\w*$/.test(f.name ?? "")); } catch { return false; } };
  const P = () => globalThis.__scriptwPackage;
  let targets = [], known = new Set(), seenValues = new WeakSet(), results = [], errors = new Map(), state = null, current = null;
  const add = (key, desc, fn, self, make) => { if (targets.length < 6000 && !known.has(key)) { known.add(key); targets.push({ desc, fn, self, make, tries: 0, left: 4, gained: 0 }); } };
  function visit(v, path, depth) {
    if (!isObject(v) || depth > 3 || seenValues.has(v)) return;
    try { if (pageOwn(v)) return; } catch { return; }
    seenValues.add(v);
    if (typeof v === "function") {
      if (native(v)) return;
      const make = constructible(v);
      add((make ? "new " : "") + path, (make ? "new " : "") + path, v, undefined, make);
    }
    let list; try { list = members(v); } catch { return; }
    for (const k of list) {
      let m; try { m = v[k]; } catch { continue; }
      if (typeof m === "function") { if (!native(m)) { if (constructible(m)) visit(m, path + "." + k, depth + 1); else add(path + "." + k, path + "." + k, m, v, false); } }
      else visit(m, path + "." + k, depth + 1);
    }
  }
  const classOf = (v) => { try { return v.constructor && v.constructor !== Object && v.constructor !== Array && v.constructor.name ? v.constructor.name : null; } catch { return null; } };
  function keep(v, from) {
    if (!isObject(v)) return;
    if (v instanceof Promise) { v.then((x) => keep(x, from), () => {}); return; }
    try { if (pageOwn(v) || Array.isArray(v)) return; } catch { return; }
    if (results.length < 60) results.push(v); else results[Math.floor(state.random() * 60)] = v;
    visit(v, classOf(v) ?? from + "()", 1);
  }
  const note = (e) => { let t; try { t = globalThis.__scriptwProfile.text(e).split("\n")[0].replace(/ at \S*\/(?=[^\/\s]+\/[^\/\s]+:\d+\])/, " at ").slice(0, 240); } catch { t = "an error without text"; } errors.set(t, (errors.get(t) ?? 0) + 1); };
  function start(seed) {
    let s = seed >>> 0 || 1;
    state = { random: () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }, cov: coverage(), calls: 0, idle: 0, example: 0, steps: [], at: 0 };
    return { coverage: state.cov, examples: P()?.examples?.length ?? 0, started: P() !== undefined };
  }
  const gained = (desc) => { const now = coverage(), gain = now - state.cov; state.cov = now; if (gain > 0) state.steps.push({ action: "call", target: desc, gain, coverage: now }); return gain; };
  // Examples, until one batch's time is up. Answers whether any are left.
  function examples(ms) {
    const until = performance.now() + ms, list = P().examples;
    while (state.example < list.length && performance.now() < until) {
      const e = list[state.example++];
      current = null;
      try { const r = e.run(); state.calls++; if (r && typeof r.then === "function") r.then(() => {}, note); } catch (x) { note(x); }
      gained("example " + e.at);
    }
    return state.example < list.length;
  }
  function args(t, pool) {
    const n = Math.min(5, t.fn.length || (t.tries % 3)) + (t.tries % 4 === 3 ? 1 : 0), out = [];
    for (let i = 0; i < n; i++) out.push(results.length && state.random() < 0.3 ? results[Math.floor(state.random() * results.length)] : pool[Math.floor(state.random() * pool.length)]);
    return out;
  }
  function calls(ms, idle) {
    const until = performance.now() + ms;
    if (state.at === 0 && targets.length === 0) { const lib = P().lib; visit(lib, "", 0); }
    while (performance.now() < until) {
      // Targets never tried first, in order; then those with tries left.
      let t = targets[state.at];
      if (t) state.at++;
      else { const live = targets.filter((x) => x.left > 0); if (!live.length || state.idle >= idle) return false; t = live[Math.floor(state.random() * live.length)]; }
      current = t; t.tries++; t.left--; state.calls++;
      try { const a = args(t, P().pool()); keep(t.make ? Reflect.construct(t.fn, a) : Reflect.apply(t.fn, t.self, a), t.desc); } catch (x) { note(x); }
      current = null;
      if (gained(t.desc) > 0) { t.left = Math.min(12, t.left + 4); state.idle = 0; } else state.idle++;
    }
    return true;
  }
  // After a terminated batch: the call that was running is not tried again.
  const drop = () => { const t = current; current = null; if (t) t.left = 0; state.cov = coverage(); return t ? t.desc : "example " + (P().examples?.[state.example - 1]?.at ?? "?"); };
  const done = () => { gained("pending promises"); return { actions: state.calls, coverage: state.cov, steps: state.steps, targets: targets.length, errors: [...errors].sort((a, b) => b[1] - a[1]).slice(0, 40) }; };
  globalThis.__scriptwCalls = { start, examples, calls, drop, done };
})();`;

export async function explorePackage(page: ChromePage, opts: { budgetMs: number; seed: number; log: (line: string) => void }): Promise<Omit<ExploreResult, "dump" | "errors" | "browser"> & { called: PackageCalls }> {
  const { log } = opts, t0 = Date.now(), BATCH = 200, LIMIT = 2500;
  const begun = await page.evaluate<{ coverage: number; examples: number; started: boolean }>(`__scriptwCalls.start(${opts.seed})`);
  const terminated: string[] = [];
  let stopped: ExploreResult["stopped"] = "no-candidates";
  if (begun.started) {
    stopped = "saturated";
    for (const phase of [`examples(${BATCH})`, `calls(${BATCH}, 600)`]) for (let more = true; more;) {
      if (Date.now() - t0 > opts.budgetMs) { stopped = "budget"; break; }
      try { more = await page.evaluate<boolean>(`__scriptwCalls.${phase}`, LIMIT); } catch (e) {
        terminated.push(await page.evaluate<string>("__scriptwCalls.drop()"));
        if (terminated.length > 200) throw e;
      }
      await page.evaluate("new Promise((r) => setTimeout(r, 0))", LIMIT).catch(() => {});
    }
  }
  await page.evaluate("new Promise((r) => setTimeout(r, 50))", LIMIT).catch(() => {});
  const run = await page.evaluate<{ actions: number; coverage: number; steps: ExploreStep[]; targets: number; errors: [string, number][] }>("__scriptwCalls.done()");
  log(`explore: ${begun.examples} examples and ${run.targets} functions to call, ${run.actions} calls` + (terminated.length ? `, ${terminated.length} stopped (no answer in time): ${terminated.slice(0, 5).join(", ")}` : ""));
  return { actions: run.actions, coverage: run.coverage, startCoverage: begun.coverage, ms: Date.now() - t0, steps: run.steps, stopped, called: { targets: run.targets, examples: begun.examples, errors: run.errors, terminated } };
}
