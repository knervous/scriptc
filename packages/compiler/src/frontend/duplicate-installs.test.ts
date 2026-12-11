import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { duplicateInstallReason } from "./pipeline.js";
import { FrontendInputTracker } from "./input-tracker.js";

let dirs: string[] = [];
afterEach(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); dirs = []; });

function app(installs: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "scriptw-dup-"));
  dirs.push(root);
  for (const [path, version] of Object.entries(installs)) {
    const dir = join(root, "node_modules", path);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: path.split("node_modules/").at(-1), version }));
  }
  return join(root, "node_modules");
}

test("a package installed twice at one version (npm's nesting) is named, with both folders", () => {
  const top = app({ ajv: "6.12.6", "conf/node_modules/ajv": "8.17.1", "ajv-formats/node_modules/ajv": "8.17.1", "@scope/x/node_modules/ajv": "8.0.0" });
  expect(duplicateInstallReason("ajv", join(top, "conf/node_modules/ajv/dist/ajv.js"), new Map()))
    .toBe("it is installed twice at 8.17.1 (ajv-formats/node_modules/ajv, conf/node_modules/ajv), and the checker reads both copies' declarations as one package");
});

test("copies at different versions, or one copy, are not duplicates", () => {
  const top = app({ semver: "6.3.1", "conf/node_modules/semver": "7.7.4", "@scope/x/node_modules/semver": "7.6.0" });
  expect(duplicateInstallReason("semver", join(top, "conf/node_modules/semver/index.js"), new Map())).toBeNull();
  expect(duplicateInstallReason("lodash", join(top, "lodash/index.js"), new Map())).toBeNull();
});

test("the folders and manifests looked at are inputs of the build", () => {
  const top = app({ ajv: "8.17.1", "conf/node_modules/ajv": "8.17.1" });
  const tracker = new FrontendInputTracker();
  expect(tracker.run(() => duplicateInstallReason("ajv", join(top, "conf/node_modules/ajv/dist/ajv.js"), new Map()))).not.toBeNull();
  const probes = tracker.snapshot().probes.map((p) => `${p.op} ${p.path.slice(top.length)}`);
  // Another copy installed or one removed is another build: the listings and both manifests were read.
  expect(probes).toEqual(expect.arrayContaining(["entries ", "entries /conf/node_modules", "file /ajv/package.json", "file /conf/node_modules/ajv/package.json"]));
});
