// Rebuilds of an unchanged program through the early executable cache, as project-gen makes them: a partial build
// (its first round refused, its second fenced) into the app's own build folder. The second build runs no frontend;
// an edit, an option or a compiler switch runs it again.
import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { compile } from "../index.js";
import { nativeCodegenTarget } from "../backend/targets.js";
import { claimBuildFolder } from "../electron/build-folder.js";
import { ts7Executable } from "../frontend/ts7/executable.js";

const native = nativeCodegenTarget() !== null && process.env["SCRIPTC_NO_CACHE"] !== "1";
const nativeTest = native ? test : test.skip;

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "scriptc-early-rebuild-"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

/** A program with one function the compiler refuses (a partial build fences it) and output from the rest. */
async function writeProgram(dir: string, factor: number): Promise<string> {
  await mkdir(dir, { recursive: true });
  const entry = join(dir, "main.ts");
  await writeFile(entry, [
    `function odd(n: number): number { return n * ${factor}; }`,
    "function refused(): number { return odd.length; }",
    "console.log(odd(14));",
    "if (process.argv.length > 99) console.log(refused());",
    "",
  ].join("\n"));
  return entry;
}

/** A partial build of `entry` into `outDir` with the cache in `cache`: the frontend's runs (its loads) and the output. */
async function build(entry: string, outDir: string, cache: string, options: object = {}): Promise<{ frontends: number; output: string; fences: number }> {
  const timing = process.env["SCRIPTC_TIMING"];
  process.env["SCRIPTC_TIMING"] = "1";
  let frontends = 0;
  const write = process.stderr.write.bind(process.stderr);
  const spy = vi.spyOn(process.stderr, "write").mockImplementation(((chunk: unknown, ...rest: unknown[]) => {
    if (String(chunk).includes('"phase":"frontend-load"')) frontends++;
    return String(chunk).startsWith("scriptc timing") ? true : write(chunk as string, ...(rest as []));
  }) as typeof process.stderr.write);
  try {
    await mkdir(cache, { recursive: true, mode: 0o700 });
    const outPath = join(outDir, "app");
    const result = await compile(entry, { outPath, outDir, partial: true, cacheDir: cache, ...options } as Parameters<typeof compile>[1]);
    if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    const fences = ((result as { partial?: unknown[] }).partial ?? []).length;
    return { frontends, output: execFileSync(outPath, { encoding: "utf8" }).trim(), fences };
  } finally {
    spy.mockRestore();
    if (timing === undefined) delete process.env["SCRIPTC_TIMING"];
    else process.env["SCRIPTC_TIMING"] = timing;
  }
}

/** Builds in the app's own folder (electron/build-folder.ts), each released as project-gen releases it. */
function appBuilds(name: string): { entry: () => Promise<string>; buildIn: (options?: object) => Promise<{ frontends: number; output: string; fences: number }>; edit: (factor: number) => Promise<string> } {
  const app = join(root, name);
  const cache = join(root, `cache-${name}`);
  const buildIn = async (options: object = {}) => {
    const folder = claimBuildFolder(app, "app", root);
    try {
      return await build(join(app, "main.ts"), folder.dir, cache, options);
    } finally {
      folder.release();
    }
  };
  return { entry: () => writeProgram(app, 3), buildIn, edit: (factor) => writeProgram(app, factor) };
}

nativeTest("an unchanged partial build in the app's own folder runs no frontend", { timeout: 600_000 }, async () => {
  const app = appBuilds("unchanged");
  await app.entry();
  const cold = await app.buildIn();
  expect(cold).toMatchObject({ output: "42", fences: 1 });
  // Both rounds lowered the program: the refused one and the fenced one.
  expect(cold.frontends).toBe(2);
  // Unchanged: the first round's refusal and the second round's executable come from the cache.
  expect(await app.buildIn()).toEqual({ frontends: 0, output: "42", fences: 1 });
});

nativeTest("a compiler switch, or an option the key used to leave out, is another build", { timeout: 600_000 }, async () => {
  const app = appBuilds("settings");
  await app.entry();
  expect((await app.buildIn()).frontends).toBe(2);
  // Restoring the first build's executable here would hand back a program built without the switch.
  const previous = process.env["SCRIPTC_EARLY_REBUILD_TEST_SWITCH"];
  process.env["SCRIPTC_EARLY_REBUILD_TEST_SWITCH"] = "1";
  try {
    expect((await app.buildIn()).frontends).toBe(2);
  } finally {
    if (previous === undefined) delete process.env["SCRIPTC_EARLY_REBUILD_TEST_SWITCH"];
    else process.env["SCRIPTC_EARLY_REBUILD_TEST_SWITCH"] = previous;
  }
  // The speed posture links another runtime flavor: it is not the release build.
  expect((await app.buildIn({ optimization: "speed" })).frontends).toBe(2);
});

nativeTest("an edit builds again, and the executable is the edited program", { timeout: 600_000 }, async () => {
  const app = appBuilds("edited");
  await app.entry();
  expect((await app.buildIn()).output).toBe("42");
  await app.edit(4);
  expect(await app.buildIn()).toEqual({ frontends: 2, output: "56", fences: 1 });
  expect(await app.buildIn()).toEqual({ frontends: 0, output: "56", fences: 1 });
});

nativeTest("a fresh folder per build, as project-gen used, runs the frontend every time", { timeout: 600_000 }, async () => {
  const app = join(root, "fresh");
  const cache = join(root, "cache-fresh");
  const entry = await writeProgram(app, 3);
  for (let round = 0; round < 2; round++) {
    const dir = await mkdtemp(join(root, "build-"));
    expect((await build(entry, dir, cache)).frontends).toBe(2);
  }
});

nativeTest("another checker at the same path is another compiler", { timeout: 600_000 }, async () => {
  const app = appBuilds("checker");
  await app.entry();
  // The checker the build runs, behind a wrapper the test can replace in place.
  const real = ts7Executable();
  const wrapper = join(root, "checker-wrapper");
  const install = async (version: string) => {
    await writeFile(wrapper, `#!/bin/sh\n# checker ${version}\nexec "${real}" "$@"\n`);
    await chmod(wrapper, 0o755);
  };
  const previous = process.env["SCRIPTC_TS7_EXECUTABLE"];
  process.env["SCRIPTC_TS7_EXECUTABLE"] = wrapper;
  try {
    await install("one");
    expect((await app.buildIn()).frontends).toBe(2);
    expect((await app.buildIn()).frontends).toBe(0);
    // The same path, another checker: what the frontend asked it could answer otherwise.
    await install("two");
    expect((await app.buildIn()).frontends).toBe(2);
  } finally {
    if (previous === undefined) delete process.env["SCRIPTC_TS7_EXECUTABLE"];
    else process.env["SCRIPTC_TS7_EXECUTABLE"] = previous;
  }
});
