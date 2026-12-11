// The command line from a source checkout (after `pnpm install && pnpm -r build`): npm/wasmgc/bin/cli.mjs finds the
// repository's own compiler, which the published package carries beside itself (lib/compiler-dist.mjs).
//   node --test npm/wasmgc/test/checkout.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const cli = fileURLToPath(new URL("../bin/cli.mjs", import.meta.url));
const built = existsSync(fileURLToPath(new URL("../../../packages/compiler/dist/index.js", import.meta.url)));

test("the command line runs from a source checkout and names its commit", { skip: !built && "packages/compiler is not built" }, () => {
  const r = spawnSync(process.execPath, [cli, "--version"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^scriptw \d+\.\d+\.\d+\ncompiler \d+\.\d+\.\d+\n/);
  assert.match(r.stdout, /^commit [0-9a-f]{10} \(source checkout\)$/m);
});

test("project-gen --electron from a source checkout reaches the generator", { skip: !built && "packages/compiler is not built" }, () => {
  const r = spawnSync(process.execPath, [cli, "project-gen", "--electron", "--native", "/nonexistent-app"], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /\/nonexistent-app has no package\.json/);
});

const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
const flagsIn = (text) => new Set(text.match(/--[a-z][a-z-]*[a-z]/g) ?? []);

test("--help after a command prints its usage on stdout and exits 0; project-gen --electron prints its own part", { skip: !built && "packages/compiler is not built" }, () => {
  const electron = run("project-gen", "--electron", "--help");
  assert.equal(electron.status, 0, electron.stderr);
  assert.match(electron.stdout, /^usage:\n {2}scriptw project-gen --electron \[<app dir>\]/);
  assert.match(electron.stdout, /\n {2}--bundle \(config "bundle": true; macOS\)/);
  assert.doesNotMatch(electron.stdout, /install-browser|scriptw build </);
  const build = run("build", "-h");
  assert.equal(build.status, 0, build.stderr);
  assert.match(build.stdout, /^usage:\n {2}scriptw build <entry\.ts>/);
});

test("every flag of project-gen --electron's usage is one it takes, and the docs name no other", { skip: !built && "packages/compiler is not built" }, () => {
  const help = run("project-gen", "--electron", "--help").stdout;
  const usage = flagsIn(help.split("\n\n")[0]);
  const source = readFileSync(cli, "utf8");
  for (const flag of usage) if (flag !== "--electron") assert.ok(source.includes(`a === "${flag}"`), `${flag} is in the usage but the command line does not take it`);
  // The site's CLI section and Electron page, and the npm README's part on native builds.
  const docs = (rel) => readFileSync(fileURLToPath(new URL(`../../../${rel}`, import.meta.url)), "utf8");
  const cliPage = docs("docs/content/docs/cli.mdx").split("## scriptw project-gen --electron")[1];
  const readme = docs("npm/wasmgc/README.md").split("### One native executable")[1]?.split("\n## ")[0];
  for (const [where, text] of [["cli.mdx", cliPage], ["electron.mdx", docs("docs/content/docs/electron.mdx")], ["npm/wasmgc/README.md", readme]]) {
    assert.ok(text, `${where} has its Electron part`);
    for (const flag of flagsIn(text)) assert.ok(usage.has(flag) || flag === "--help", `${where} names ${flag}, which project-gen --electron's usage does not`);
  }
});
