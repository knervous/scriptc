import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { bundleDisplayName, bundleIdentifier, copyExtraResources, extraResourcesOf, infoPlist } from "./bundle.js";

describe("the macOS bundle's Info.plist", () => {
  test("the app id: electron-builder's appId, else Forge's appBundleId, else com.electron.<name>", () => {
    expect(bundleIdentifier({ name: "a", build: { appId: "com.example.app" }, config: { forge: { packagerConfig: { appBundleId: "com.forge.app" } } } })).toBe("com.example.app");
    expect(bundleIdentifier({ name: "a", config: { forge: { packagerConfig: { appBundleId: "com.forge.app" } } } })).toBe("com.forge.app");
    expect(bundleIdentifier({ name: "@scope/my app_1" })).toBe("com.electron.my-app-1");
    expect(bundleIdentifier({})).toBe("com.electron.app");
  });
  test("the display name: productName, else build.productName, else the package name without its scope", () => {
    expect(bundleDisplayName({ name: "a", productName: "My App", build: { productName: "Other" } })).toBe("My App");
    expect(bundleDisplayName({ name: "a", build: { productName: "Other" } })).toBe("Other");
    expect(bundleDisplayName({ name: "@scope/a" })).toBe("a");
  });
  test("string and boolean keys, escaped", () => {
    const plist = infoPlist([["CFBundleName", "A & <B>"], ["NSHighResolutionCapable", true]]);
    expect(plist).toContain("<key>CFBundleName</key>\n\t<string>A &amp; &lt;B&gt;</string>");
    expect(plist).toContain("<key>NSHighResolutionCapable</key>\n\t<true/>");
    expect(plist.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist')).toBe(true);
  });
});

describe("the app's extra resources", () => {
  test("electron-builder's extraResources and Forge's extraResource, by path; a pattern is named, not followed", () => {
    const notes: string[] = [];
    const pkg = {
      build: { extraResources: [{ from: "src/mcp/index.mjs", to: "mcp/index.mjs" }, "assets/extra", { from: "assets/*.png", to: "png" }], mac: { extraResources: "mac.txt" } },
      config: { forge: { packagerConfig: { extraResource: ["vendor/tool", "data.json"] } } },
    };
    expect(extraResourcesOf(pkg, notes)).toEqual([
      { from: "src/mcp/index.mjs", to: "mcp/index.mjs" }, { from: "assets/extra", to: "assets/extra" }, { from: "mac.txt", to: "mac.txt" },
      { from: "vendor/tool", to: "tool" }, { from: "data.json", to: "data.json" },
    ]);
    expect(notes).toEqual(['extraResources: {"from":"assets/*.png","to":"png"} names a pattern, which is not followed: ship that resource by its path']);
  });

  test("they are copied under the output folder by their `to` paths (todometer's MCP server script)", () => {
    const app = realpathSync(mkdtempSync(join(tmpdir(), "scriptw-extra-"))), out = join(app, "out"), notes: string[] = [];
    try {
      mkdirSync(join(app, "src/mcp"), { recursive: true });
      writeFileSync(join(app, "src/mcp/index.mjs"), "// the MCP server\n");
      mkdirSync(join(app, "assets/extra/deep"), { recursive: true });
      writeFileSync(join(app, "assets/extra/deep/a.txt"), "a");
      const names = copyExtraResources(app, out, [{ from: "src/mcp/index.mjs", to: "mcp/index.mjs" }, { from: "assets/extra", to: "extra" }, { from: "missing", to: "m" }], notes);
      expect(names).toEqual(["mcp", "extra"]);
      expect(readFileSync(join(out, "mcp/index.mjs"), "utf8")).toBe("// the MCP server\n");
      expect(readFileSync(join(out, "extra/deep/a.txt"), "utf8")).toBe("a");
      expect(notes).toEqual(["extraResources: missing is not in the app"]);
    } finally { rmSync(app, { recursive: true, force: true }); }
  });
});
