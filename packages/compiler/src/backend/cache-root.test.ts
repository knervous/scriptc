import { afterEach, expect, test } from "vitest";
import {
  buildCacheCapSetting,
  buildCacheDirConfigured,
  resolveBuildCacheRoot,
  resolveCompilerStateRoot,
  withBuildCacheSettings,
} from "./cache-root.js";

const saved = { ...process.env };
afterEach(() => {
  for (const name of ["SCRIPTC_CACHE_DIR", "SCRIPTC_CACHE_MAX_MB", "SCRIPTC_NO_CACHE"]) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

test("a compile's cacheDir and cacheMaxMb take the place of the environment's", async () => {
  process.env["SCRIPTC_CACHE_DIR"] = "/var/tmp/from-env";
  process.env["SCRIPTC_CACHE_MAX_MB"] = "100";
  delete process.env["SCRIPTC_NO_CACHE"];
  expect(resolveBuildCacheRoot()).toBe("/var/tmp/from-env");
  await withBuildCacheSettings({ dir: "/var/tmp/from-option", maxMb: 250 }, async () => {
    // Across an await, as a compile's work runs.
    await Promise.resolve();
    expect(resolveBuildCacheRoot()).toBe("/var/tmp/from-option");
    expect(buildCacheCapSetting()).toBe("250");
    expect(buildCacheDirConfigured()).toBe(true);
    // A nested compile keeps what it does not set.
    await withBuildCacheSettings({ dir: "/var/tmp/nested" }, async () => {
      expect(resolveBuildCacheRoot()).toBe("/var/tmp/nested");
      expect(buildCacheCapSetting()).toBe("250");
    });
  });
  // Outside the compile, the environment again.
  expect(resolveBuildCacheRoot()).toBe("/var/tmp/from-env");
  expect(buildCacheCapSetting()).toBe("100");

  // "" turns the build cache and the compiler-level store off.
  withBuildCacheSettings({ dir: "" }, () => {
    expect(resolveBuildCacheRoot()).toBeNull();
    expect(resolveCompilerStateRoot()).toBeNull();
  });
  // SCRIPTC_NO_CACHE=1 still turns everything off.
  process.env["SCRIPTC_NO_CACHE"] = "1";
  withBuildCacheSettings({ dir: "/var/tmp/from-option" }, () => {
    expect(resolveBuildCacheRoot()).toBeNull();
  });
  // An explicit environment passed for inspection is not the compile's.
  withBuildCacheSettings({ dir: "/var/tmp/from-option" }, () => {
    expect(resolveBuildCacheRoot({}, "linux", "/home/tester")).toBe("/home/tester/.cache/scriptc/build");
  });
});

test("without the options, the platform default is the only unconfigured directory", () => {
  delete process.env["SCRIPTC_CACHE_DIR"];
  expect(buildCacheDirConfigured()).toBe(false);
  withBuildCacheSettings({ maxMb: 10 }, () => expect(buildCacheDirConfigured()).toBe(false));
});
