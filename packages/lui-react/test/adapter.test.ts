// The React <-> LUI adapters in headless Chromium: test/scenarios.tsx is bundled with the adapters, LUI's sources (its
// page DOM) and React, and each scenario runs in a fresh page.
//
// React is a peer dependency, not installed by the workspace: it is taken from this package's node_modules if present,
// else from the LUI sandbox benchmark's (npm --prefix benchmarks/lui-sandbox install). With neither, the suite is
// skipped and says why.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, "..");
const repo = path.resolve(pkg, "../..");
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("tsx/package.json"))("esbuild");

const reactHome = [path.join(pkg, "node_modules"), path.join(repo, "benchmarks/lui-sandbox/node_modules")]
  .find((dir) => fs.existsSync(path.join(dir, "react/package.json")) && fs.existsSync(path.join(dir, "react-dom/package.json")));

let browser: { newPage(): Promise<any>; close(): Promise<void> };
let bundle = "";

describe.skipIf(reactHome === undefined)(`the adapters${reactHome === undefined ? " (skipped: no React; npm --prefix benchmarks/lui-sandbox install)" : ""}`, () => {
  beforeAll(async () => {
    const out = await esbuild.build({
      entryPoints: [path.join(here, "scenarios.tsx")], bundle: true, write: false, format: "iife", globalName: "Adapter",
      platform: "browser", logLevel: "silent", jsx: "automatic", jsxImportSource: "react",
      define: { "process.env.NODE_ENV": '"development"' },
      // One React, wherever the adapters and the scenarios import it from; LUI from its sources, with its page DOM.
      nodePaths: [reactHome!],
      plugins: [{
        name: "lui", setup(b: any) {
          b.onResolve({ filter: /^@scriptw\/lui$/ }, () => ({ path: path.join(repo, "packages/lui/src/index.ts") }));
          b.onResolve({ filter: /^#dom$/ }, () => ({ path: path.join(repo, "packages/lui/src/dom.ts") }));
        },
      }],
    });
    bundle = out.outputFiles[0].text;
    // Playwright as the environment provides it, not a dependency of this package.
    const { chromium } = require("playwright");
    browser = await chromium.launch();
  }, 60000);

  afterAll(async () => {
    await browser?.close();
  });

  async function run(name: string): Promise<any> {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e: Error) => errors.push(String(e)));
    try {
      await page.setContent("<!doctype html><body></body>");
      await page.addScriptTag({ content: bundle });
      const result = await page.evaluate((scenario: string) => (globalThis as any).Adapter.run(scenario), name);
      expect(errors).toEqual([]);
      return result;
    } finally {
      await page.close();
    }
  }

  describe("React hosting LUI", () => {
    it("survives Strict Mode with one live widget, and inputs and outputs flow", async () => {
      const r = await run("reactHostsLui");
      expect(r.afterMount, "Strict Mode left two widgets, or none").toEqual({ subs: 1, text: "first" });
      expect(r.label, "a new input did not reach the widget").toBe("second");
      expect(r.count, "the widget's own state did not update").toBe("2");
      expect(r.picks, "the output used a stale callback").toEqual(["second:2"]);
      expect(r.reactRendersFromLui, "a LUI-internal update re-rendered React").toBe(0);
      expect(r.subsAfterUnmount, "unmount leaked the widget's subscription").toBe(0);
      expect(r.children).toBe(0);
    });

    it("remounts on a key change, never for a new props object", async () => {
      expect(await run("remountOnlyOnKey")).toEqual({ afterProps: 0, afterKey: 1, subs: 1, subsAfter: 0 });
    });

    it("a parent's layout effect after an update reaches the widget with the new inputs", async () => {
      expect(await run("layoutEffectFreshness")).toEqual({ picks: ["second"] });
    });
  });

  describe("LUI hosting React", () => {
    it("an island patched while detached mounts with its newest render", async () => {
      expect(await run("detachedIsland")).toEqual({ beforeConnect: 0, rendered: "latest", after: 0 });
    });

    it("an island removed before it connected never makes a React root", async () => {
      expect(await run("islandRemovedBeforeConnect")).toEqual({ islands: 0, text: "" });
    });

    it("renders an island in the document, re-renders it on patch, and unmounts it with its element", async () => {
      const r = await run("luiHostsReact");
      expect(r.first).toBe("react 1");
      expect(r.second).toBe("react 2");
      expect(r.effectsWhileMounted).toBe(1);
      expect(r.after).toEqual({ islands: 0, text: "", effects: 0 });
    });
  });
});
