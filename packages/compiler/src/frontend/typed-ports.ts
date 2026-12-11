// Typed ports: TypeScript versions of npm packages that scriptw carries, which a build uses in place of the package
// the app installed when the port serves that version. A typed port compiles to typed code (records, fields at fixed
// offsets, direct calls) where the package's JavaScript compiles as untyped code; and a package that can't compile at
// all (a native addon) has its port as its only way into the program.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface TypedPort {
  /** The npm package it stands in for. */
  readonly name: string;
  /** The port's folder, under scriptw's packages folder. */
  readonly root: string;
  /** The tsconfig `paths` the port needs, each target under its folder. */
  readonly paths: Readonly<Record<string, string>>;
  /** The installed versions it serves (absent: any). */
  readonly serves?: (version: string) => boolean;
  /** What it is, for the build's log. */
  readonly what: string;
  /** Packages that must build from their typed ports with it: when the app installed one that has no port here, this
   * package keeps its npm build too (and the build's log says why). */
  readonly pairs?: readonly string[];
}

const minor = (v: string): string => v.split(".").slice(0, 2).join(".");

export const TYPED_PORTS: readonly TypedPort[] = [
  {
    name: "react",
    root: "react-ts",
    // React's own modules, and the reconciler's and DOM bindings' that its types name (type-only imports).
    paths: { "react": "react/index.ts", "react/jsx-runtime": "react/jsx-runtime.ts", "react/*": "react/*", "shared/*": "shared/*", "react-reconciler/*": "react-reconciler/*", "react-dom-bindings/*": "react-dom-bindings/*", "react-dom/src/*": "react-dom/src/*", "dom-stream/*": "../dom-stream/src/*" },
    serves: (v) => minor(v) === "19.2",
    what: "React 19.2.8 in strict TypeScript (packages/react-ts)",
    // npm's React DOM throws as it loads unless React's version is exactly its own, and the typed React DOM renders
    // through the WasmGC DOM stream (packages/dom-stream), so it is not a port here: an app with React DOM keeps npm's
    // React.
    pairs: ["react-dom"],
  },
  {
    name: "scheduler",
    root: "react-ts",
    paths: { "scheduler": "scheduler/index.ts", "scheduler/*": "scheduler/*", "shared/*": "shared/*" },
    serves: (v) => minor(v) === "0.27",
    what: "React 19.2.8's scheduler in strict TypeScript (packages/react-ts)",
  },
  {
    name: "better-sqlite3",
    root: "compiler/ports/better-sqlite3",
    paths: { "better-sqlite3": "index.ts" },
    what: "better-sqlite3's API on node:sqlite (its own engine is a C++ addon, which a native build can't load)",
  },
  {
    name: "electron-updater",
    root: "compiler/ports/electron-updater",
    paths: { "electron-updater": "index.ts" },
    what: "electron-updater's autoUpdater, which reports that a native build has no update feed (the app's feed carries Electron builds)",
  },
];

/** scriptw's packages folder (this file is packages/compiler/dist/frontend/typed-ports.js), or undefined in a layout
 * without one. */
function packagesFolder(): string | undefined {
  const here = dirname(fileURLToPath(import.meta.url));
  const packages = resolve(here, "../../..");
  return existsSync(join(packages, "compiler", "package.json")) ? packages : undefined;
}

/** Whether `file` is part of a typed port this scriptw carries (under a TYPED_PORTS root): code the compiler supplies,
 * which the app's authors neither wrote nor can change. */
export function typedPortFile(file: string): boolean {
  const packages = packagesFolder();
  if (packages === undefined) return false;
  const path = resolve(file).split("\\").join("/");
  return TYPED_PORTS.some((port) => path.startsWith(`${join(packages, port.root).split("\\").join("/")}/`));
}

/** The installed version of `name` as the app at `app` resolves it (its node_modules up the tree), or undefined. */
function installedVersion(app: string, name: string): string | undefined {
  for (let dir = app; ; dir = dirname(dir)) {
    const file = join(dir, "node_modules", name, "package.json");
    if (existsSync(file)) {
      try {
        const v = (JSON.parse(readFileSync(file, "utf8")) as { version?: unknown }).version;
        return typeof v === "string" ? v : "";
      } catch {
        return "";
      }
    }
    if (dirname(dir) === dir) return undefined;
  }
}

/** A port the app's packages could use but don't, and why. */
export interface PortSkip {
  readonly port: TypedPort;
  readonly installed: string;
  readonly why: string;
}

export interface PortUse {
  readonly port: TypedPort;
  readonly installed: string;
  /** Absolute tsconfig paths. */
  readonly paths: Record<string, string[]>;
}

/** The typed ports for the packages the app at `app` installed, each serving its installed version and present in
 * this scriptw (a published compiler carries the ports in its own folder, not react-ts). `taken`: paths keys the
 * app maps itself, whose package keeps the app's target. A port whose `pairs` the app installed without ports goes to
 * `skipped`. */
export function typedPortsFor(app: string, taken: ReadonlySet<string> = new Set(), skipped: PortSkip[] = []): PortUse[] {
  const packages = packagesFolder();
  if (packages === undefined) return [];
  const out: PortUse[] = [];
  const ported = new Set(TYPED_PORTS.map((p) => p.name));
  for (const port of TYPED_PORTS) {
    if (taken.has(port.name)) continue;
    const installed = installedVersion(app, port.name);
    if (installed === undefined || (port.serves && !port.serves(installed))) continue;
    const unpaired = (port.pairs ?? []).find((name) => !ported.has(name) && installedVersion(app, name) !== undefined);
    if (unpaired !== undefined) {
      skipped.push({ port, installed, why: `${unpaired} has no typed port here, and ${port.name} must match it` });
      continue;
    }
    const root = join(packages, port.root);
    const paths: Record<string, string[]> = {};
    let present = true;
    for (const [key, target] of Object.entries(port.paths)) {
      const abs = join(root, target);
      if (!target.endsWith("*") && !existsSync(abs)) present = false;
      paths[key] = [abs];
    }
    if (present) out.push({ port, installed, paths });
  }
  return out;
}
