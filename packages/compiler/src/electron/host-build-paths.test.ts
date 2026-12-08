import { expect, test } from "vitest";
import { appBuildPaths, hostBuildPaths } from "./host-build-paths.js";

const program = (...parts: string[]): Buffer => Buffer.from(parts.join("\0\x01"), "latin1");

test("names the host's own build paths once each", () => {
  const generated = "/Users/someone/work/compiler/native/host/target/release/build/style-1/out/properties.rs";
  const crate = "/Users/someone/.cargo/registry/src/index/widget-1.0.0/src/lib.rs";
  expect(hostBuildPaths(program("x", `${generated}already borrowed`, generated, crate), "/Users/someone")).toEqual([generated, crate]);
});

test("leaves the app's source paths and other folders alone", () => {
  expect(hostBuildPaths(program("/Users/someone/app/src/main.ts", "/scriptw/native/host/src/lib.rs", "/cargo/registry/a.rs", "/Users/else/.cargo/a.rs",
    "/Users/someone/work/compiler/native/host/target/release/libhost.a(host-1.cgu.00.rcgu.o)", "/Users/someone/.cargo/registry/src/index/vm-1.0.0/src/"), "/Users/someone")).toEqual([]);
});

test("stops at the limit", () => {
  const paths = Array.from({ length: 9 }, (_, i) => `/home/a/.cargo/registry/${i}.rs`);
  expect(hostBuildPaths(program(...paths), "/home/a", 3)).toHaveLength(3);
});

test("names the program's own paths, without the host's and debug entries", () => {
  const url = "file:///Users/someone/app/src/main.ts";
  expect(appBuildPaths(program(url, url, "/Users/someone/.cargo/registry/a.rs", "/Users/someone/app/out/main.o", "src/main.ts", "/Users/else/app/a.ts"), "/Users/someone"))
    .toEqual(["/Users/someone/app/src/main.ts"]);
});
