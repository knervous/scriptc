// `scriptw build --capabilities threads=shared` from the assembled package (npm/wasmgc): the flag builds the threaded
// module and explains it, the package's loader runs it on worker_threads with Node's output, and the refusals say
// what is missing. Needs the built workspace (`pnpm -r build`).
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";

const repo = resolve(import.meta.dirname, "../..");
const fixtures = join(repo, "tests/wasmgc-threads");
let dir = "", stage = "";

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "scriptc-wasmgc-threads-cli-"));
  stage = join(dir, "stage");
  const assemble = spawnSync(process.execPath, [join(repo, "npm/wasmgc/scripts/assemble.mjs"), `--out=${stage}`, "--no-pack"], { encoding: "utf8" });
  if (assemble.status !== 0) throw new Error(assemble.stderr || assemble.stdout);
  // The package's typescript dependency, as npm would install it beside the package.
  const ts = join(stage, "node_modules/typescript");
  if (!existsSync(ts)) symlinkSync(realpathSync(join(repo, "packages/compiler/node_modules/typescript")), ts, "dir");
}, 120000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

const scriptw = (...args: string[]) => scriptwIn(dir, ...args);
const scriptwIn = (cwd: string, ...args: string[]) => {
  const r = spawnSync(process.execPath, [join(stage, "bin/cli.mjs"), ...args], { cwd, encoding: "utf8", timeout: 240000 });
  return { stdout: r.stdout, stderr: r.stderr, status: r.status };
};
const drive = (...args: string[]) => {
  const r = spawnSync(process.execPath, [join(fixtures, "drive.mjs"), ...args], { encoding: "utf8", timeout: 120000 });
  return { stdout: r.stdout, stderr: r.stderr, status: r.status };
};

test("build --capabilities threads=shared --explain-capabilities, then the package loader on 3 workers prints what Node prints", () => {
  const out = join(dir, "sum.wasm");
  const built = scriptw("build", join(fixtures, "sum.ts"), "-o", out, "--capabilities", "threads=shared", "--explain-capabilities");
  expect(built.status).toBe(0);
  expect(built.stderr).toContain("scriptw: capabilities: preferred: wgc-cap/1;eh=exnref;views=resizable;relaxed=0;threads=shared\n");
  expect(built.stderr).toContain("scriptw: capabilities: threads: the module imports its memory as a shared env.memory; each thread's instance exports part, report, twice\n");
  expect(built.stderr).toContain("scriptw: wrote sum.wasm\n");
  const host = pathToFileURL(join(stage, "packages/compiler/dist/backend/wasmgc/host.js")).href;
  const node = drive("node", "sum");
  expect(node.status).toBe(0);
  expect(drive("threads", "sum", out, host, "3")).toEqual({ stdout: node.stdout, stderr: "", status: 0 });
  // run: the module's top level on one thread (this fixture's prints nothing).
  expect(scriptw("run", out)).toEqual({ stdout: "", stderr: "", status: 0 });
});

test("the flag's refusals name what is missing and how to provide it", () => {
  const entry = join(fixtures, "sum.ts"), out = join(dir, "refused.wasm");
  const old = scriptw("build", entry, "-o", out, "--capabilities", "threads=shared", "--targets", "safari>=15");
  expect(old.status).toBe(1);
  expect(old.stderr).toBe(`${entry}:1: SC3002: threads=shared needs a shared WebAssembly.Memory (Chrome 74, Firefox 79, Safari 15.2, Node 16.4); targets safari>=15 lack it\n`);
  const auto = scriptw("build", entry, "-o", out, "--capabilities", "threads=auto");
  expect(auto.status).toBe(1);
  expect(auto.stderr).toMatch(/SC3002: threads=auto is not available yet: .* Build with threads=shared for cross-origin-isolated pages and Node, and with threads=off \(the default\) elsewhere\n$/);
  const page = scriptw("build", entry, "-o", out, "--browser", "--capabilities", "threads=shared");
  expect(page.status).toBe(1);
  expect(page.stderr).toMatch(/SC3002: threads=shared builds a module for worker instances on one shared memory, which a page program \(--browser\) is not/);
  const native = scriptw("build", entry, "--target", "native", "--capabilities", "threads=shared");
  expect(native.status).toBe(2);
  expect(native.stderr).toContain("--capabilities, --targets, --explain-capabilities and --compile-packages apply to --target wasmgc");
});

test("the written path is relative to the working directory through a symlink", () => {
  // macOS's temporary directories are under /var, a symlink to /private/var: the child's process.cwd() is the real
  // path, the output path the one given.
  const link = `${dir}-link`;
  symlinkSync(dir, link, "dir");
  try {
    const built = scriptwIn(link, "build", join(fixtures, "sum.ts"), "-o", join(link, "linked.wasm"), "--capabilities", "threads=shared");
    expect(built.status).toBe(0);
    expect(built.stderr).toBe("scriptw: wrote linked.wasm\n");
  } finally {
    rmSync(link, { force: true });
  }
});
