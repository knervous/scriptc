// tests/electron-gen/notes.mjs: which of project-gen --electron --native's notes fail run-native.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { sortNotes } from "./notes.mjs";

test("the module workers' note is information: the egen run goes on and prints it", () => {
  const note = "the module workers scriptw_child_1.ts, scriptw_child_2.ts, ../../src/renderer/page-worker.ts share 0.0% of their code (cutoff 20%): one piece each (pageWorkersTogether: true compiles them as one program)";
  assert.deepEqual(sortNotes([note]), { unexpected: [], information: [note] });
});

test("a note the build adds later is information until it is declared", () => {
  assert.deepEqual(sortNotes(["bundle: an .app is a macOS bundle; on linux the output stays a bare executable"]).unexpected, []);
});

test("the declared kinds fail, each with its kind", () => {
  const notes = [
    "no host archive with the network (build it with node native/host/scripts/build-electron-host.mjs, or name it with hostLibNet or SCRIPTW_ELECTRON_HOST_LIB_NET): fetch of an http(s) URL fails unless the app's own host archive has it",
    "no worker src/thread/index.ts: src/main/index.ts:12 starts it; add \"index\" to \"packageWorkers\" if the app uses it",
    "2 assets not shipped: the source path map gives no absolute path for a.png, b.png",
    "this executable names 3 paths in your home folder (the app's file: URLs, through compile.sourcePathPrefixMap)",
    "1 .wasm file not precompiled: no scriptc-wasm-aot",
    "egen-pool 1.0.0 keeps its npm build: its port wants 2.x",
  ];
  const { unexpected, information } = sortNotes(notes);
  assert.deepEqual(information, []);
  assert.deepEqual(unexpected.map((u) => u.kind), [
    "no network host archive", "a worker left out", "an asset not shipped", "a build machine's path in the executable",
    "WebAssembly not precompiled", "a port that keeps its npm build",
  ]);
});
