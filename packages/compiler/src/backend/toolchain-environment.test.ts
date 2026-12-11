import { existsSync } from "node:fs";
import { mkdtemp, mkdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  appleSelectionIdentity,
  toolchainEnvironmentCachePolicy,
  toolchainEnvironmentFingerprint,
  type XcrunProbe,
} from "./toolchain-environment.js";

const CACHED = { completeArtifacts: true, runtimeObjects: true };
const UNCACHED = { completeArtifacts: false, runtimeObjects: false };

/** An SDK folder as Apple lays one out, as far as the identity reads it. */
async function fakeSdk(root: string, name: string, version: string): Promise<string> {
  const sdk = join(root, name);
  await mkdir(sdk, { recursive: true });
  await writeFile(join(sdk, "SDKSettings.json"), JSON.stringify({ CanonicalName: `macosx${version}`, Version: version }));
  return sdk;
}

/** A developer folder whose tools are files of their own, and the xcrun that answers for it. */
async function fakeDeveloperDir(root: string, name: string): Promise<{ dir: string; sdk: string; xcrun: XcrunProbe }> {
  const dir = join(root, name);
  await mkdir(join(dir, "usr", "bin"), { recursive: true });
  for (const tool of ["clang", "ld", "ar", "ranlib", "libtool"]) await writeFile(join(dir, "usr", "bin", tool), `${name} ${tool}\n`);
  const sdk = await fakeSdk(join(dir, "SDKs"), "MacOSX.sdk", "27.0");
  const xcrun: XcrunProbe = (env, args) => {
    const developer = env["DEVELOPER_DIR"] ?? join(root, "default");
    if (args[0] === "--show-sdk-path") return join(developer, "SDKs", "MacOSX.sdk");
    if (args[0] === "--find") {
      const tool = join(developer, "usr", "bin", args[1]!);
      return existsSync(tool) ? tool : null;
    }
    return null;
  };
  return { dir, sdk, xcrun };
}

describe("the toolchain environment's cache policy", () => {
  test("neither selection variable: nothing to identify, and builds cache", () => {
    expect(appleSelectionIdentity({})).toBe("");
    expect(toolchainEnvironmentCachePolicy({})).toEqual(CACHED);
  });

  test("an SDKROOT that is not an SDK stays a mutable input: nothing is reused", () => {
    expect(appleSelectionIdentity({ SDKROOT: "/nonexistent/MacOSX.sdk" })).toBeNull();
    expect(toolchainEnvironmentCachePolicy({ SDKROOT: "/nonexistent/MacOSX.sdk" })).toEqual(UNCACHED);
  });

  test("the other mutable inputs still turn reuse off", () => {
    expect(toolchainEnvironmentCachePolicy({ CPATH: "/x" })).toEqual(UNCACHED);
    expect(toolchainEnvironmentCachePolicy({ LIBRARY_PATH: "/x" })).toEqual({ completeArtifacts: false, runtimeObjects: true });
  });

  test.runIf(process.platform === "darwin")("an SDKROOT that names an SDK caches, keyed by the SDK it names and its settings", async () => {
    const root = await mkdtemp(join(tmpdir(), "scriptc-sdkroot-"));
    try {
      const a = await fakeSdk(root, "MacOSX26.5.sdk", "26.5");
      const b = await fakeSdk(root, "MacOSX27.0.sdk", "27.0");
      const link = join(root, "MacOSX.sdk");
      await symlink(a, link);
      expect(toolchainEnvironmentCachePolicy({ SDKROOT: link })).toEqual(CACHED);
      const first = toolchainEnvironmentFingerprint({ SDKROOT: link });
      expect(toolchainEnvironmentFingerprint({ SDKROOT: link })).toBe(first);
      expect(first).not.toBe(toolchainEnvironmentFingerprint({}));
      // The same spelling, retargeted to another SDK: another key.
      await rm(link);
      await symlink(b, link);
      const retargeted = toolchainEnvironmentFingerprint({ SDKROOT: link });
      expect(retargeted).not.toBe(first);
      // The same folder, its SDK replaced in place (new settings): another key.
      await writeFile(join(b, "SDKSettings.json"), JSON.stringify({ CanonicalName: "macosx27.0", Version: "27.0", Build: "b" }));
      expect(toolchainEnvironmentFingerprint({ SDKROOT: link })).not.toBe(retargeted);
      // Settings gone: not an SDK any more, so not cached.
      await rename(join(b, "SDKSettings.json"), join(b, "moved.json"));
      expect(toolchainEnvironmentCachePolicy({ SDKROOT: link })).toEqual(UNCACHED);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("DEVELOPER_DIR is keyed by its folder, the SDK it selects and each tool it selects", async () => {
    const root = await mkdtemp(join(tmpdir(), "scriptc-developer-dir-"));
    try {
      const clt = await fakeDeveloperDir(root, "CommandLineTools");
      const xcode = await fakeDeveloperDir(root, "Xcode");
      const env = { DEVELOPER_DIR: clt.dir };
      const first = appleSelectionIdentity(env, clt.xcrun);
      expect(first).toMatch(/^[0-9a-f]{64}$/);
      expect(appleSelectionIdentity(env, clt.xcrun)).toBe(first);
      // Another developer folder: another key.
      expect(appleSelectionIdentity({ DEVELOPER_DIR: xcode.dir }, clt.xcrun)).not.toBe(first);
      // A tool replaced in place (a new file at the same path): another key.
      const ld = join(clt.dir, "usr", "bin", "ld");
      await rm(ld);
      await writeFile(ld, "CommandLineTools ld, updated\n");
      const updated = appleSelectionIdentity(env, clt.xcrun);
      expect(updated).not.toBe(first);
      // The selected SDK updated in place: another key.
      await writeFile(join(clt.sdk, "SDKSettings.json"), JSON.stringify({ CanonicalName: "macosx27.1", Version: "27.1" }));
      expect(appleSelectionIdentity(env, clt.xcrun)).not.toBe(updated);
      // An SDKROOT beside it names the SDK instead of the selected one.
      const named = await fakeSdk(root, "MacOSX26.5.sdk", "26.5");
      expect(appleSelectionIdentity({ ...env, SDKROOT: named }, clt.xcrun)).not.toBe(appleSelectionIdentity(env, clt.xcrun));
      // A tool xcrun cannot find: not identified, so nothing is reused.
      await rm(join(clt.dir, "usr", "bin", "libtool"));
      expect(appleSelectionIdentity(env, clt.xcrun)).toBeNull();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test.runIf(process.platform === "darwin" && existsSync("/Library/Developer/CommandLineTools/usr/bin/clang"))(
    "this Mac's Command Line Tools as DEVELOPER_DIR: identified, cached, and keyed apart from the default selection",
    () => {
      const env = { DEVELOPER_DIR: "/Library/Developer/CommandLineTools" };
      expect(appleSelectionIdentity(env)).toMatch(/^[0-9a-f]{64}$/);
      expect(toolchainEnvironmentCachePolicy(env)).toEqual(CACHED);
      expect(toolchainEnvironmentFingerprint(env)).not.toBe(toolchainEnvironmentFingerprint({}));
    },
  );
});
