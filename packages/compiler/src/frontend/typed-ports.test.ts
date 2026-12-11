import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";
import { type PortSkip, TYPED_PORTS, typedPortsFor } from "./typed-ports.js";

const apps: string[] = [];
afterEach(() => {
  for (const a of apps.splice(0)) rmSync(a, { recursive: true, force: true });
});

/** An app folder with these packages installed at these versions. */
function app(installed: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "typed-ports-"));
  apps.push(dir);
  for (const [name, version] of Object.entries(installed)) {
    mkdirSync(join(dir, "node_modules", name), { recursive: true });
    writeFileSync(join(dir, "node_modules", name, "package.json"), JSON.stringify({ name, version }));
  }
  return dir;
}

test("a package the app installed builds from its typed port when the port serves that version", () => {
  const uses = typedPortsFor(app({ react: "19.2.4", scheduler: "0.27.0", "better-sqlite3": "13.0.3", "electron-updater": "6.6.2" }));
  expect(uses.map((u) => `${u.port.name} ${u.installed}`)).toEqual(["react 19.2.4", "scheduler 0.27.0", "better-sqlite3 13.0.3", "electron-updater 6.6.2"]);
  const react = uses.find((u) => u.port.name === "react")!;
  expect(Object.keys(react.paths)).toEqual(["react", "react/jsx-runtime", "react/*", "shared/*", "react-reconciler/*", "react-dom-bindings/*", "react-dom/src/*", "dom-stream/*"]);
  expect(react.paths["react"]![0]).toMatch(/[\\/]packages[\\/]react-ts[\\/]react[\\/]index\.ts$/);
});

test("React keeps npm's build beside npm's React DOM, which accepts only its own React version", () => {
  const skipped: PortSkip[] = [];
  const uses = typedPortsFor(app({ react: "19.2.4", "react-dom": "19.2.4", scheduler: "0.27.0" }), new Set(), skipped);
  expect(uses.map((u) => u.port.name)).toEqual(["scheduler"]);
  expect(skipped.map((s) => `${s.port.name}: ${s.why}`)).toEqual(["react: react-dom has no typed port here, and react must match it"]);
});

test("a version the port does not serve, a package the app maps itself, and one it did not install keep the npm package", () => {
  expect(typedPortsFor(app({ react: "18.3.1", scheduler: "0.23.2" }))).toEqual([]);
  expect(typedPortsFor(app({ react: "19.2.4" }), new Set(["react"]))).toEqual([]);
  expect(typedPortsFor(app({ lodash: "4.17.21" }))).toEqual([]);
});

test("every port's files are present in this checkout", () => {
  const all = Object.fromEntries(TYPED_PORTS.map((p) => [p.name, "0"]));
  // Versions the ports serve: React 19.2 and its scheduler, any for the others.
  const uses = typedPortsFor(app({ ...all, react: "19.2.0", scheduler: "0.27.0" }));
  expect(uses.map((u) => u.port.name).sort()).toEqual(TYPED_PORTS.map((p) => p.name).sort());
});

// The React port (React, React DOM and the scheduler) is checked in the app's own program, so it typechecks whether or not
// @types/node is there (an Electron app's tsconfig often lists it): a timer's id is what setTimeout answers in those types
// (a Timeout with @types/node), not a number.
test("the React port typechecks with and without @types/node in the program", () => {
  const require = createRequire(import.meta.url);
  const tsc = join(dirname(require.resolve("typescript/package.json")), "bin/tsc");
  const port = fileURLToPath(new URL("../../../react-ts/", import.meta.url)), types = dirname(dirname(require.resolve("@types/node/package.json")));
  const dir = mkdtempSync(join(tmpdir(), "typed-ports-node-"));
  apps.push(dir);
  const results = [[], ["node"]].map((list) => {
    const config = join(dir, `tsconfig.${list.length}.json`);
    writeFileSync(config, JSON.stringify({ extends: join(port, "tsconfig.json"), compilerOptions: { types: list, typeRoots: [types] } }));
    const r = spawnSync(process.execPath, [tsc, "-p", config], { encoding: "utf8" });
    return `${list.join() || "no types"}: ${r.status === 0 ? "ok" : r.stdout.split("\n").find((l) => l.includes("error")) ?? r.stderr}`;
  });
  expect(results).toEqual(["no types: ok", "node: ok"]);
}, 120_000);
