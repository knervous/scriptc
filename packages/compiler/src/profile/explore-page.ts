/* Coverage-guided exploration of a page (project-gen; docs/profile-pipeline.md §2–3).
 *
 * The page runs a record build of the program, which counts what it sees per site and exposes
 * `globalThis.__scriptwProfile = { coverage(): number; dump(): ProfileDump }`. The whole loop runs inside the page (one
 * script, injected before the program's own): no protocol round trip per action, so exploring costs about what the
 * program's own work costs.
 *
 * - Candidates are the page's interactive elements: buttons, inputs, selects, textareas, elements with a click role or
 *   tab index, and elements the program registered listeners on (the init script notes every addEventListener). A page
 *   that delegates its events to a root (React, Preact) gets the visible elements under that root.
 * - Candidates of one shape (tag, attributes and three ancestors, without text) are one family: the rows of a list
 *   are one, so one member tells what the others would.
 * - Each action is a click, a value typed into a field, an option chosen, or a key the program listens for, sent as the
 *   DOM events a user's input sends. After it, the page settles (frames and tasks until coverage stops changing) and the
 *   gain is the coverage it added.
 * - Untried families go first; a family that gained is tried again (up to `repeats`). The run ends after `idle`
 *   actions in a row with no gain once every family was tried, or at the budget.
 *
 * Links to other documents are not followed and form submits are prevented: leaving the page would lose the counts.
 * Choices are deterministic for a seed. */
import { ChromePage } from "./chrome.js";
import type { BrowserSetting } from "./browser.js";
import { PACKAGE_SCRIPT, explorePackage } from "./explore-package.js";

/** The record build's counters (SITE_SLOTS per site); per site the classes of its first two class slots (`cls`, class
 * numbers, 0 for none), and each class number's key (`keys[c - 1]`, JSON: kind, name, file, start). */
export interface ProfileDump { sites: number; data: number[]; cls?: number[]; keys?: string[] }

export interface ExploreOptions {
  url: string;
  /** Milliseconds for the whole exploration (default 30 s). */
  budgetMs?: number;
  /** Actions in a row with no new coverage that end the run once every family was tried (default 12). */
  idle?: number;
  /** How often a family that gained may be tried again (default 3). */
  repeats?: number;
  seed?: number;
  headed?: boolean;
  /** Which browser (browser.ts): "auto" (default), "pinned", or a binary's path. */
  browser?: BrowserSetting;
  /** The page holds a package's program (package-program.ts): its examples run and its exports are called. */
  package?: boolean;
  log?: (line: string) => void;
}

export interface ExploreStep { action: string; target: string; gain: number; coverage: number }
/** What a package run called: its functions and examples, the errors they threw most, and the calls stopped for time. */
export interface PackageCalls { targets: number; examples: number; errors: [string, number][]; terminated: string[] }
/** `extra`: what the page's loader adds (`__scriptwProfile.extra()`): a linked app's pieces and stubbed imports. */
export interface ExploreResult { called?: PackageCalls; browser: string; actions: number; coverage: number; startCoverage: number; ms: number; steps: ExploreStep[]; dump: ProfileDump; stopped: "saturated" | "budget" | "no-candidates"; errors: string[]; extra?: unknown }

/** Runs in every document before its scripts: notes listener targets and keys, keeps the page in place, and defines
 * the exploration loop. */
const PAGE_SCRIPT = String.raw`(() => {
  const seen = new WeakMap(), roots = new Set(), keys = new Set();
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    try {
      if (this instanceof Element) { let s = seen.get(this); if (!s) seen.set(this, s = new Set()); s.add(type); if (this.childElementCount) roots.add(this); }
      else if (this === document || this === window) roots.add("document");
      if (/^key/.test(type)) keys.add(type);
    } catch {}
    return add.call(this, type, listener, options);
  };
  add.call(window, "submit", (e) => e.preventDefault(), true);
  // A link to another document: its handlers run, the navigation does not.
  add.call(window, "click", (e) => {
    const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
    if (!a) return;
    const to = new URL(a.href, location.href);
    if (to.origin !== location.origin || to.pathname !== location.pathname) e.preventDefault();
  }, true);

  const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  const coverage = () => globalThis.__scriptwProfile.coverage();
  async function settle() {
    await frame();
    let last = coverage(), stable = 0;
    const until = performance.now() + 1500;
    while (stable < 2 && performance.now() < until) { await frame(); const now = coverage(); stable = now === last ? stable + 1 : 0; last = now; }
    return last;
  }
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
  const text = (el) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40);
  const shape = (el) => el.tagName.toLowerCase() + [...el.attributes].filter((a) => a.name !== "id" && a.name !== "value" && a.name !== "style")
    .map((a) => "[" + a.name + (a.name.startsWith("data-") || a.name === "type" || a.name === "role" || a.name === "aria-label" ? "=" + a.value : "") + "]").join("");
  const family = (el) => { let k = shape(el), p = el.parentElement; for (let i = 0; i < 3 && p; i++, p = p.parentElement) k = p.tagName.toLowerCase() + ">" + k; return k; };
  function candidates() {
    const out = [], marked = new Set();
    const mark = (el, kind, values) => { if (marked.has(el) || !visible(el)) return; marked.add(el); out.push({ el, kind, family: kind + " " + family(el), desc: shape(el) + " " + text(el), values }); };
    for (const el of document.querySelectorAll("select")) mark(el, "select", [...el.options].map((o) => o.value));
    for (const el of document.querySelectorAll("input, textarea")) {
      const t = (el.getAttribute("type") ?? "text").toLowerCase();
      if (t === "checkbox" || t === "radio") mark(el, "check");
      else if (t === "number" || t === "range") mark(el, "fill", ["0", "1", "42", "-3", "0.5"]);
      else if (t === "button" || t === "submit" || t === "reset") mark(el, "click");
      else if (t !== "hidden" && t !== "file") mark(el, "fill", ["a", "hello", "12", "", "-1.5"]);
    }
    for (const el of document.querySelectorAll("button, [role=button], [role=tab], [role=menuitem], [role=checkbox], [tabindex], summary, a")) mark(el, "click");
    for (const el of document.querySelectorAll("*")) { const s = seen.get(el); if (s && [...s].some((t) => /click|pointer|mouse|touch/.test(t))) mark(el, "click"); }
    let n = 0;
    for (const r of roots) {
      const root = r === "document" ? document.body : r;
      if (!root) continue;
      for (const el of root.querySelectorAll("td, li, span, label, img, svg, p, h1, h2, h3")) { if (++n > 400) break; mark(el, "click"); }
    }
    if (keys.size) out.push({ el: null, kind: "key", family: "key", desc: "keys " + [...keys].join(",") });
    return out;
  }
  // Pointer events come from the mouse, the pointer the page always has (id 1, primary): a program that captures the
  // pointer on pointerdown (setPointerCapture(event.pointerId), as orbit cameras do) finds it active, as with a real one.
  const mouse = (el, type) => el.dispatchEvent(type.startsWith("pointer")
    ? new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, button: 0, buttons: type.endsWith("down") ? 1 : 0, pointerId: 1, pointerType: "mouse", isPrimary: true })
    : new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, button: 0, buttons: type.endsWith("down") ? 1 : 0 }));
  const setValue = (el, v) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const key = (target, k) => { for (const type of ["keydown", "keyup"]) target.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, composed: true })); };
  function act(c, random) {
    const el = c.el;
    if (c.kind === "click" || c.kind === "check") { el.focus?.(); for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup"]) mouse(el, t); el.click(); return "click"; }
    if (c.kind === "fill") { const v = c.values[Math.floor(random() * c.values.length)]; el.focus(); setValue(el, v); key(el, "Enter"); return "fill " + JSON.stringify(v); }
    if (c.kind === "select") { const v = c.values[Math.floor(random() * c.values.length)]; if (v === undefined) return "select"; setValue(el, v); return "select " + v; }
    const k = ["Enter", "Escape", "ArrowDown", "ArrowUp", "Tab", "a", " "][Math.floor(random() * 7)];
    key(document.activeElement ?? document.body, k);
    return "key " + k;
  }
  async function run(o) {
    const t0 = performance.now();
    let s = o.seed >>> 0 || 1;
    const random = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
    const startCoverage = await settle();
    let cov = startCoverage, idle = 0, actions = 0, stopped = "saturated";
    const tried = new Map(), steps = [];
    for (;;) {
      if (performance.now() - t0 > o.budgetMs) { stopped = "budget"; break; }
      const cands = candidates();
      if (!cands.length) { stopped = "no-candidates"; break; }
      const untried = cands.filter((c) => !tried.has(c.family));
      const again = cands.filter((c) => (tried.get(c.family) ?? 0) > 0 && tried.get(c.family) <= o.repeats);
      if ((!untried.length && idle >= o.idle) || idle >= 3 * o.idle) break;
      const pool = untried.length ? untried : again.length ? again : cands;
      const c = untried.length ? pool[0] : pool[Math.floor(random() * pool.length)];
      let action = c.kind;
      try { action = act(c, random); } catch {}
      actions++;
      const now = await settle(), gain = now - cov;
      cov = now;
      tried.set(c.family, gain > 0 ? (tried.get(c.family) ?? 0) + 1 : o.repeats + 1);
      idle = gain > 0 ? 0 : idle + 1;
      if (gain > 0) steps.push({ action, target: c.desc, gain, coverage: now });
    }
    return { actions, coverage: cov, startCoverage, ms: Math.round(performance.now() - t0), steps, stopped };
  }
  globalThis.__scriptwExplore = { run };
})();`;

export async function explorePage(opts: ExploreOptions): Promise<ExploreResult> {
  const log = opts.log ?? (() => {});
  const page = await ChromePage.launch({ ...(opts.headed ? { headed: true } : {}), ...(opts.browser ? { browser: opts.browser } : {}) });
  log(`explore: ${page.browser.path} (${page.browser.version ?? "version unknown"}, ${page.browser.source})`);
  try {
    await page.addInitScript(opts.package ? PACKAGE_SCRIPT : PAGE_SCRIPT);
    await page.goto(opts.url);
    // The program instantiates asynchronously: wait for its counters.
    const until = Date.now() + 30000;
    while (!(await page.evaluate<boolean>("globalThis.__scriptwProfile !== undefined"))) {
      if (Date.now() > until) throw new Error(`the page never started the program${page.errors.length ? `: ${page.errors[0]!.text}` : ""}`);
      await new Promise((r) => setTimeout(r, 25));
    }
    const run = opts.package ? await explorePackage(page, { budgetMs: opts.budgetMs ?? 30000, seed: opts.seed ?? 1, log }) : await page.evaluate<Omit<ExploreResult, "dump" | "errors" | "browser">>(
      `globalThis.__scriptwExplore.run(${JSON.stringify({ budgetMs: opts.budgetMs ?? 30000, idle: opts.idle ?? 12, repeats: opts.repeats ?? 3, seed: opts.seed ?? 1 })})`);
    if (!opts.package) for (const s of run.steps) log(`explore: ${s.action} ${s.target} +${s.gain} (${s.coverage})`);
    const dump = await page.evaluate<ProfileDump>("globalThis.__scriptwProfile.dump()");
    const extra = await page.evaluate<unknown>("globalThis.__scriptwProfile.extra ? globalThis.__scriptwProfile.extra() : null");
    const errors = page.errors.map((e) => e.text);
    if (errors.length) log(`explore: ${errors.length} page error(s): ${errors.slice(0, 3).join(" || ")}`);
    return { ...run, dump, errors, ...(extra === null || extra === undefined ? {} : { extra }), browser: `${page.browser.version ?? "unknown"} (${page.browser.source})` };
  } finally { await page.close(); }
}
