/* The browser project-gen runs programs in: found, version-checked, or installed on request.
 *
 * Resolution (`browser` setting, default "auto"):
 *   1. SCRIPTW_CHROME, or a path given as the setting;
 *   2. "auto": an installed Chromium-family browser (Chrome, Chromium, Edge, Brave; the usual install paths and PATH)
 *      at or above MIN_MAJOR, the first release with what record builds need (WasmGC, JSPI);
 *   3. a Chrome for Testing build installed by `scriptw install-browser` (~/.cache/scriptw/browsers, or
 *      SCRIPTW_BROWSER_CACHE). "pinned" uses only this: every machine then explores in the same browser, so a profile
 *      does not depend on which Chrome a machine happens to have.
 *
 * `scriptw install-browser` downloads Chrome for Testing (Google's builds for automation, with a published index of
 * versions and downloads) for this platform: the full browser, or with `shell` chrome-headless-shell (smaller and
 * quicker to start, for pages that need no GPU). Nothing is downloaded unless asked. */
import { execFileSync, spawnSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/** The first Chrome with WasmGC, exnref and JSPI on by default. */
export const MIN_MAJOR = 137;
export type BrowserSetting = "auto" | "pinned" | (string & {});
export interface Browser { path: string; version: string | null; source: "env" | "path" | "installed" | "cache"; headlessShell: boolean }

const CACHE = () => process.env["SCRIPTW_BROWSER_CACHE"] ?? join(homedir(), ".cache", "scriptw", "browsers");
const pf = process.env["PROGRAMFILES"] ?? "C:\\Program Files", pf86 = process.env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", local = process.env["LOCALAPPDATA"] ?? "";
const INSTALLED: Record<string, string[]> = {
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
  ],
  linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium", "/usr/bin/microsoft-edge", "/usr/bin/brave-browser"],
  win32: [
    `${pf}\\Google\\Chrome\\Application\\chrome.exe`, `${pf86}\\Google\\Chrome\\Application\\chrome.exe`, `${local}\\Google\\Chrome\\Application\\chrome.exe`,
    `${pf86}\\Microsoft\\Edge\\Application\\msedge.exe`, `${pf}\\Microsoft\\Edge\\Application\\msedge.exe`, `${pf}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`,
  ],
};
const ON_PATH = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser", "chrome"];

/** A browser binary's version ("137.0.7151.55"), or null when it does not tell. */
export function browserVersion(path: string): string | null {
  if (process.platform === "win32") {
    // chrome.exe prints nothing for --version; its Application folder holds a directory named after the version.
    try { return readdirSync(dirname(path)).filter((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d)).sort().pop() ?? null; } catch { return null; }
  }
  const r = spawnSync(path, ["--version"], { encoding: "utf8", timeout: 5000 });
  return /(\d+\.\d+\.\d+(?:\.\d+)?)/.exec(r.stdout ?? "")?.[1] ?? null;
}
const major = (v: string | null) => (v ? Number(v.split(".")[0]) : 0);

/** The Chrome for Testing build `scriptw install-browser` installed last (its pin), if any. */
function cached(): Browser | null {
  const pin = join(CACHE(), "current.json");
  if (!existsSync(pin)) return null;
  try {
    const p = JSON.parse(readFileSync(pin, "utf8")) as { path: string; version: string; shell: boolean };
    return existsSync(p.path) ? { path: p.path, version: p.version, source: "cache", headlessShell: p.shell } : null;
  } catch { return null; }
}

export function resolveBrowser(setting: BrowserSetting = "auto"): Browser {
  const env = process.env["SCRIPTW_CHROME"];
  const explicit = env ?? (setting !== "auto" && setting !== "pinned" ? setting : undefined);
  if (explicit) {
    if (!existsSync(explicit)) throw new Error(`${env ? "SCRIPTW_CHROME" : "browser"} names ${explicit}, which does not exist`);
    return { path: explicit, version: browserVersion(explicit), source: "env", headlessShell: /headless-shell/.test(explicit) };
  }
  const pinned = cached();
  if (setting === "pinned") {
    if (!pinned) throw new Error(`browser "pinned" needs a browser from \`scriptw install-browser\` (none in ${CACHE()})`);
    return pinned;
  }
  const seen: string[] = [];
  const pathDirs = (process.env["PATH"] ?? "").split(delimiter).filter(Boolean);
  const candidates = [...(INSTALLED[process.platform] ?? []), ...ON_PATH.flatMap((n) => pathDirs.map((d) => join(d, n)))];
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    const version = browserVersion(path);
    if (major(version) >= MIN_MAJOR) return { path, version, source: "installed", headlessShell: false };
    seen.push(`${path} (${version ?? "version unknown"})`);
  }
  if (pinned) return pinned;
  throw new Error(`project-gen runs the program in a Chromium-family browser of version ${MIN_MAJOR} or later (WasmGC, JSPI)` +
    (seen.length ? `; found only ${seen.join(", ")}` : "; found none") +
    `. Install Chrome, set SCRIPTW_CHROME to a browser, or run \`scriptw install-browser\` (downloads Chrome for Testing into ${CACHE()})`);
}

// ── install ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const INDEX = "https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json";
const VERSIONS = "https://googlechromelabs.github.io/chrome-for-testing/known-good-versions-with-downloads.json";

function platformKey(): string {
  if (process.platform === "darwin") return process.arch === "arm64" ? "mac-arm64" : "mac-x64";
  if (process.platform === "linux" && process.arch === "x64") return "linux64";
  if (process.platform === "win32") return process.arch === "ia32" ? "win32" : "win64";
  throw new Error(`Chrome for Testing has no build for ${process.platform} ${process.arch}: install a Chromium-family browser and set SCRIPTW_CHROME`);
}

/** The binary inside an unpacked download. */
function binaryIn(dir: string, shell: boolean, key: string): string {
  if (shell) return join(dir, `chrome-headless-shell-${key}`, key.startsWith("win") ? "chrome-headless-shell.exe" : "chrome-headless-shell");
  if (key.startsWith("mac")) return join(dir, `chrome-${key}`, "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing");
  return join(dir, `chrome-${key}`, key.startsWith("win") ? "chrome.exe" : "chrome");
}

export interface InstallPlan { version: string; url: string; bytes: number | null; dir: string; binary: string; shell: boolean }

/** What `install` would fetch: the version (the Stable channel's, unless one is named), its URL and size. */
export async function planInstall(opts: { shell?: boolean; version?: string } = {}): Promise<InstallPlan> {
  const key = platformKey(), shell = opts.shell === true, product = shell ? "chrome-headless-shell" : "chrome";
  let version: string, url: string | undefined;
  if (opts.version) {
    const all = await (await fetch(VERSIONS)).json() as { versions: { version: string; downloads: Record<string, { platform: string; url: string }[]> }[] };
    const v = all.versions.filter((x) => x.version === opts.version || x.version.startsWith(`${opts.version}.`)).pop();
    if (!v) throw new Error(`Chrome for Testing has no version ${opts.version}`);
    version = v.version; url = v.downloads[product]?.find((d) => d.platform === key)?.url;
  } else {
    const idx = await (await fetch(INDEX)).json() as { channels: Record<string, { version: string; downloads: Record<string, { platform: string; url: string }[]> }> };
    const stable = idx.channels["Stable"]!;
    version = stable.version; url = stable.downloads[product]?.find((d) => d.platform === key)?.url;
  }
  if (!url) throw new Error(`Chrome for Testing ${version} has no ${product} for ${key}`);
  if (major(version) < MIN_MAJOR) throw new Error(`Chrome for Testing ${version} is older than ${MIN_MAJOR}, which record builds need`);
  const head = await fetch(url, { method: "HEAD" });
  const bytes = Number(head.headers.get("content-length")) || null;
  const dir = join(CACHE(), `${product}-${version}-${key}`);
  return { version, url, bytes, dir, binary: binaryIn(dir, shell, key), shell };
}

/** Downloads and unpacks a planned build, and pins it (current.json). Answers the browser. */
export async function install(plan: InstallPlan, log: (line: string) => void = () => {}): Promise<Browser> {
  if (!existsSync(plan.binary)) {
    const tmp = `${plan.dir}.partial`;
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    const zip = join(tmp, "download.zip");
    log(`install-browser: downloading ${plan.url}${plan.bytes ? ` (${(plan.bytes / 1048576).toFixed(0)} MB)` : ""}`);
    const res = await fetch(plan.url);
    if (!res.ok || !res.body) throw new Error(`download failed: ${res.status} ${res.statusText}`);
    await pipeline(Readable.fromWeb(res.body as any), createWriteStream(zip));
    // The platform's own unzip (macOS and Linux), or tar, which reads zip archives on Windows 10 and later.
    if (process.platform === "win32") execFileSync("tar", ["-xf", zip, "-C", tmp]); else execFileSync("unzip", ["-q", zip, "-d", tmp]);
    rmSync(zip);
    rmSync(plan.dir, { recursive: true, force: true });
    renameSync(tmp, plan.dir);
  }
  const version = browserVersion(plan.binary) ?? plan.version;
  writeFileSync(join(CACHE(), "current.json"), JSON.stringify({ path: plan.binary, version: plan.version, shell: plan.shell }, null, 1) + "\n");
  log(`install-browser: ${plan.shell ? "chrome-headless-shell" : "Chrome for Testing"} ${version} at ${plan.binary} (pinned)`);
  return { path: plan.binary, version, source: "cache", headlessShell: plan.shell };
}
