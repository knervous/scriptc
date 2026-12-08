import { describe, expect, test } from "vitest";
import { bundleDisplayName, bundleIdentifier, infoPlist } from "./bundle.js";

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
