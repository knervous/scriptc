/* project-gen --electron --native's macOS bundle (`bundle: true`): the output folder's files become
 * <out>/<productName>.app, laid out as macOS and codesign expect:
 *
 *   Contents/Info.plist          from package.json: the name, productName, version and an app id (electron-builder's
 *                                build.appId, else Electron Forge's packagerConfig.appBundleId, else com.electron.<name>)
 *   Contents/MacOS/<productName> the only code in the bundle, named as Electron's packagers name it
 *   Contents/Resources/app/      the app's files (pages, assets, scriptw-wasm/): the host's app root and document root,
 *                                as a packaged Electron app's resources/app is (scriptc-host-core's exe_dir)
 *   Contents/Resources/<n>.icns  the icon, when the config or package.json names one
 *   Contents/Resources/<to>      the app's extra resources (electron-builder's build.extraResources, Electron Forge's
 *                                packagerConfig.extraResource), beside the app's folder: process.resourcesPath, as
 *                                in a packaged Electron app
 *
 * The bundled executable is stripped of its symbols; <out>/<productName>.unstripped, beside the bundle, is the same
 * build with them, which names a crash report's addresses (docs/electron-native.md, "Packaging").
 *
 * The bundle is signed with `codesign --force --sign <identity>`, ad-hoc ("-") by default, which seals the resources
 * too. A Developer ID identity adds the hardened runtime and a timestamp (and the config's entitlements), which is what
 * notarytool takes; notarizing and stapling stay the developer's (docs/electron-native.md, "Packaging"). The report
 * (scriptw-electron.json) stays beside the bundle, outside it. */
import { spawnSync } from "node:child_process";
import { constants, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join, relative, resolve, sep } from "node:path";
import { ELECTRON_REPORT } from "./electron-gen.js";

export interface MacBundleInput {
  app: string;
  out: string;
  executable: string;
  pkg: Record<string, unknown>;
  icon?: string | undefined;
  signIdentity?: string | undefined;
  entitlements?: string | undefined;
  /** False keeps the symbols in the bundled executable. */
  strip?: boolean | undefined;
  /** The top-level names under <out> that are extra resources (copyExtraResources): they go to Contents/Resources. */
  resources?: readonly string[] | undefined;
  notes: string[];
}

/** One of the app's extra resources: a file or folder of the app (`from`, relative to it) shipped at `to` under the
 * resources folder (process.resourcesPath). */
export interface ExtraResource {
  from: string;
  to: string;
}

/** The app's extra resources, as its packager lists them: electron-builder's `build.extraResources` (and
 * `build.mac.extraResources`): a path, or `{ from, to }`; Electron Forge's `config.forge.packagerConfig.extraResource`:
 * a path or a list of them, each shipped under its own name. A glob or a `filter` is not followed (a note says so). */
export function extraResourcesOf(pkg: Record<string, unknown>, notes: string[]): ExtraResource[] {
  const out: ExtraResource[] = [];
  const build = (pkg["build"] ?? {}) as Record<string, unknown>;
  const mac = (build["mac"] ?? {}) as Record<string, unknown>;
  const list = (v: unknown): unknown[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  const glob = /[*?{}[\]!]/;
  for (const entry of [...list(build["extraResources"]), ...list(mac["extraResources"])]) {
    const from = typeof entry === "string" ? entry : str((entry as Record<string, unknown> | null)?.["from"]);
    if (from === undefined) continue;
    const to = typeof entry === "string" ? entry : str((entry as Record<string, unknown>)["to"]) ?? from;
    if (glob.test(from) || (typeof entry === "object" && entry !== null && "filter" in entry)) {
      notes.push(`extraResources: ${JSON.stringify(entry)} names a pattern, which is not followed: ship that resource by its path`);
      continue;
    }
    out.push({ from, to });
  }
  const forge = (((pkg["config"] as Record<string, unknown> | undefined)?.["forge"] ?? {}) as Record<string, unknown>)["packagerConfig"] as Record<string, unknown> | undefined;
  for (const from of list(forge?.["extraResource"])) {
    if (typeof from === "string") out.push({ from, to: basename(from) });
  }
  return out;
}

/** Copies the app's extra resources to `<out>/<to>`: beside a bare executable its folder is process.resourcesPath, and
 * writeMacBundle moves them to Contents/Resources. The top-level names written. */
export function copyExtraResources(app: string, out: string, resources: readonly ExtraResource[], notes: string[]): string[] {
  const names = new Set<string>();
  for (const { from, to } of resources) {
    const source = resolve(app, from), target = resolve(out, to);
    if (!existsSync(source)) { notes.push(`extraResources: ${from} is not in the app`); continue; }
    if (relative(out, target).startsWith("..")) { notes.push(`extraResources: ${to} is outside the resources folder`); continue; }
    mkdirSync(join(target, ".."), { recursive: true });
    if (statSync(source).isDirectory()) cpSync(source, target, { recursive: true });
    else copyFileSync(source, target);
    names.add(relative(out, target).split(sep)[0]!);
  }
  return [...names];
}

export interface MacBundle {
  bundle: string;
  executable: string;
  identity: string;
  /** The bundled executable with its symbols, beside the bundle. */
  unstripped?: string;
  /** Where a path written under <out> is now. */
  moved(path: string): string;
  /** The files the bundle step wrote itself (Info.plist, the icon). */
  written: string[];
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined);
const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

/** The app id: electron-builder's build.appId, Electron Forge's packagerConfig.appBundleId, else com.electron.<name>
 * (electron-builder's own default), each reduced to the characters a bundle identifier allows. */
export function bundleIdentifier(pkg: Record<string, unknown>): string {
  const build = obj(pkg["build"]);
  const forge = obj(obj(obj(pkg["config"])["forge"])["packagerConfig"]);
  const named = str(build["appId"]) ?? str(forge["appBundleId"]);
  const id = named ?? `com.electron.${str(pkg["name"])?.replace(/^@[^/]+\//, "") ?? "app"}`;
  return id.replace(/[^A-Za-z0-9.-]+/g, "-");
}

/** The bundle's display name: package.json's productName (or electron-builder's build.productName), else its name. */
export function bundleDisplayName(pkg: Record<string, unknown>): string {
  return str(pkg["productName"]) ?? str(obj(pkg["build"])["productName"]) ?? str(pkg["name"])?.replace(/^@[^/]+\//, "") ?? "app";
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** An Info.plist (XML) holding string and boolean keys, in order. */
export function infoPlist(entries: [string, string | boolean][]): string {
  const body = entries
    .map(([k, v]) => `\t<key>${xml(k)}</key>\n\t${typeof v === "boolean" ? (v ? "<true/>" : "<false/>") : `<string>${xml(v)}</string>`}`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${body}\n</dict>\n</plist>\n`;
}

/** The icon the config or package.json names (relative to the app), when the file is there. */
function iconSource(app: string, pkg: Record<string, unknown>, icon: string | undefined, notes: string[]): string | undefined {
  const build = obj(pkg["build"]);
  const named = icon ?? str(obj(build["mac"])["icon"]) ?? str(build["icon"]);
  if (named === undefined) return undefined;
  const path = resolve(app, named);
  if (existsSync(path)) return path;
  if (icon !== undefined) throw new Error(`project-gen --electron --native: the icon ${named} is not a file`);
  notes.push(`bundle: package.json names the icon ${named}, which is not a file; the bundle has no icon`);
  return undefined;
}

export function writeMacBundle(input: MacBundleInput): MacBundle {
  const { app, out, pkg, notes } = input;
  const display = bundleDisplayName(pkg);
  // The bundle and its executable are both named after the display name, spaces kept, as Electron Packager and
  // electron-builder name them (Contents/MacOS/<productName>).
  const fileName = display.replace(/[/:]+/g, "-");
  const bundle = join(out, `${fileName}.app`);
  const contents = join(bundle, "Contents");
  const resources = join(contents, "Resources", "app");
  const extras = new Set(input.resources ?? []);
  mkdirSync(join(contents, "MacOS"), { recursive: true });
  mkdirSync(resources, { recursive: true });
  const exe = join(contents, "MacOS", fileName);
  // Everything else under <out> but the report and the bundle itself goes under Resources/app.
  const moves = new Map<string, string>([[resolve(input.executable), exe]]);
  renameSync(input.executable, exe);
  const symbols = join(out, `${fileName}.unstripped`);
  for (const e of readdirSync(out)) {
    const from = join(out, e);
    if (e === ELECTRON_REPORT || resolve(from) === resolve(bundle) || resolve(from) === resolve(symbols)) continue;
    // The app's extra resources sit beside its folder, in Contents/Resources (process.resourcesPath).
    const to = extras.has(e) ? join(contents, "Resources", e) : join(resources, e);
    renameSync(from, to);
    moves.set(resolve(from), to);
  }
  const moved = (path: string): string => {
    const p = resolve(path);
    for (const [from, to] of moves) {
      if (p === from) return to;
      if (p.startsWith(from + sep)) return join(to, relative(from, p));
    }
    return path;
  };

  const written: string[] = [];
  const version = str(pkg["version"]) ?? "0.0.0";
  const entries: [string, string | boolean][] = [
    ["CFBundleDevelopmentRegion", "en"],
    ["CFBundleDisplayName", display],
    ["CFBundleExecutable", basename(exe)],
    ["CFBundleIdentifier", bundleIdentifier(pkg)],
    ["CFBundleInfoDictionaryVersion", "6.0"],
    ["CFBundleName", display.slice(0, 15)],
    ["CFBundlePackageType", "APPL"],
    ["CFBundleShortVersionString", version],
    ["CFBundleVersion", version],
    ["NSHighResolutionCapable", true],
    ["NSPrincipalClass", "NSApplication"],
  ];
  const icon = iconSource(app, pkg, input.icon, notes);
  if (icon !== undefined) {
    const icns = join(contents, "Resources", `${basename(exe)}.icns`);
    if (extname(icon).toLowerCase() === ".icns") copyFileSync(icon, icns);
    else {
      // sips (macOS) writes an .icns from a PNG or JPEG.
      const r = spawnSync("sips", ["-s", "format", "icns", icon, "--out", icns], { encoding: "utf8" });
      if (r.status !== 0 || !existsSync(icns)) throw new Error(`project-gen --electron --native: sips could not make an .icns of ${icon}: ${(r.stderr || r.stdout || String(r.error)).trim()}`);
    }
    entries.push(["CFBundleIconFile", basename(icns)]);
    written.push(icns);
  }
  entries.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  writeFileSync(join(contents, "Info.plist"), infoPlist(entries));
  writeFileSync(join(contents, "PkgInfo"), "APPL????");
  written.push(join(contents, "Info.plist"), join(contents, "PkgInfo"));

  // Before signing: stripping changes the code the signature covers. Both files keep the link's UUID, so atos and the
  // debugger match a crash report of one with the symbols of the other.
  let unstripped: string | undefined;
  rmSync(symbols, { force: true });
  if (input.strip !== false) {
    copyFileSync(exe, symbols, constants.COPYFILE_FICLONE);
    const r = spawnSync("strip", [exe], { encoding: "utf8" });
    if (r.status === 0) unstripped = symbols;
    else {
      copyFileSync(symbols, exe);
      rmSync(symbols);
      notes.push(`bundle: the executable keeps its symbols, strip failed: ${(r.stderr || String(r.error)).trim()}`);
    }
  }

  // The signature seals the resources too; the linker's own ad-hoc signature covers the executable alone.
  const identity = input.signIdentity ?? "-";
  const real = identity !== "-";
  const args = ["--force", "--sign", identity, ...(real ? ["--options", "runtime", "--timestamp"] : []),
    ...(real && input.entitlements ? ["--entitlements", resolve(app, input.entitlements)] : []), bundle];
  const signed = spawnSync("codesign", args, { encoding: "utf8" });
  if (signed.status !== 0) throw new Error(`project-gen --electron --native: codesign ${args.join(" ")} failed: ${(signed.stderr || String(signed.error)).trim()}`);
  return { bundle, executable: exe, identity, ...(unstripped !== undefined ? { unstripped } : {}), moved, written };
}
