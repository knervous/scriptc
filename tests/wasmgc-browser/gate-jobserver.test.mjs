// The browser gate under a GNU make jobserver of two slots (`make -j2`: the implicit slot and one byte in the fifo)
// never compiles more than two programs at once, though it is given --jobs 6; without the jobserver the same slice
// compiles more than two at once. Compiles are counted from outside the gate, in every process it starts
// (tests/jobserver/compile-probe.mjs), so the count does not depend on how the gate limits itself.
//
//   node --test tests/wasmgc-browser/gate-jobserver.test.mjs      (about a minute; needs a built compiler)
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const probe = pathToFileURL(path.resolve(here, "../jobserver/compile-probe.mjs")).href;
// A small domain, cut into programs of at most four cases, so the slice has more programs than slots.
const SLICE = ["--domain", "numbers", "--max-domain", "4", "--lanes", "engine", "--dev", "--jobs", "6"];

/** Runs the gate over SLICE with `env` added; resolves its exit code, output, summary and the most compiles at once. */
function gate(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gate-jobserver-"));
  const summary = path.join(dir, "summary.json");
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(here, "domain-gate.mjs"), ...SLICE, "--summary-json", summary], {
      cwd: here,
      env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${probe}`.trim(), JOBSERVER_COMPILE_PROBE: dir, MAKEFLAGS: "", CARGO_MAKEFLAGS: "", MFLAGS: "", ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    child.on("exit", (code) => {
      const peaks = fs.readdirSync(dir).filter((f) => f.startsWith("peak-")).map((f) => Number(fs.readFileSync(path.join(dir, f), "utf8")));
      const s = fs.existsSync(summary) ? JSON.parse(fs.readFileSync(summary, "utf8")) : null;
      fs.rmSync(dir, { recursive: true, force: true });
      resolve({ code, out, summary: s, compiles: peaks.length, peak: Math.max(0, ...peaks) });
    });
  });
}

const runs = process.arch === "arm64" || process.env.GATE_ANY_ARCH === "1";
test("the gate under a two-slot jobserver compiles at most two programs at once, and gives every slot back", { skip: !runs || process.platform === "win32" }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gate-jobserver-fifo-"));
  const fifo = path.join(dir, "fifo");
  execFileSync("mkfifo", [fifo]);
  const fd = fs.openSync(fifo, fs.constants.O_RDWR | fs.constants.O_NONBLOCK);
  try {
    fs.writeSync(fd, "+");
    const limited = await gate({ MAKEFLAGS: ` -j2 --jobserver-auth=fifo:${fifo}` });
    t.diagnostic(`two slots: ${limited.compiles} compiling processes, at most ${limited.peak} compiles at once; exit ${limited.code}`);
    assert.ok(limited.summary, `the gate wrote no summary (exit ${limited.code}):\n${limited.out.slice(-3000)}`);
    assert.ok(limited.compiles > 0, "no compile was counted");
    assert.ok(limited.peak <= 2, `${limited.peak} programs compiled at once under two job slots`);
    assert.equal(limited.peak, 2, "the second slot was never used");
    assert.ok(limited.summary.concurrency.peak <= 2, `the gate ran ${limited.summary.concurrency.peak} jobs at once`);
    assert.match(limited.summary.concurrency.jobserver?.auth ?? "", /^fifo:/);
    // Every slot came back: the fifo holds its one byte again.
    const b = Buffer.alloc(8);
    let back = 0;
    try { back = fs.readSync(fd, b, 0, b.length, null); } catch {}
    assert.equal(back, 1, "the fifo's byte did not come back");

    // The same slice without a jobserver compiles more than two at once: the limit above is the jobserver's.
    const free = await gate({});
    t.diagnostic(`no jobserver: ${free.compiles} compiling processes, at most ${free.peak} compiles at once; exit ${free.code}`);
    assert.ok(free.summary, `the gate wrote no summary (exit ${free.code}):\n${free.out.slice(-3000)}`);
    assert.ok(free.peak > 2, `without a jobserver the slice compiled only ${free.peak} at once`);
    assert.equal(free.summary.concurrency.jobserver, null);
  } finally {
    fs.closeSync(fd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
