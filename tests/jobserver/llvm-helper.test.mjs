// The LLVM helper's partition pools under a GNU make jobserver (native/llvm-codegen/src/jobserver.h): a build of eight
// partitions on eight threads runs at most two at once under `make -j2`, gives the fifo's byte back, takes up slots
// that free up while it runs, and runs all eight at once without a jobserver. The helper reports each pool's most
// tasks at once to SCRIPTC_LLVM_TRACE_LANES.
//
//   node --test tests/jobserver/llvm-helper.test.mjs     (needs the helper: pnpm --filter @scriptc/llvm-<host> build:native)
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = `${process.platform}-${process.arch}${process.platform === "linux" ? "-gnu" : ""}`;
const helper = path.join(root, "packages", `llvm-${host}`, "bin", "scriptc-llvm-codegen");
const triple = { "darwin-arm64": "arm64-apple-macosx14.0.0", "darwin-x64": "x86_64-apple-macosx14.0.0", "linux-x64-gnu": "x86_64-unknown-linux-gnu", "linux-arm64-gnu": "aarch64-unknown-linux-gnu" }[host];
const skip = !fs.existsSync(helper) || !triple ? `no LLVM helper built for ${host} (${path.relative(root, helper)})` : false;

/** A module of 3000 small loops, enough that eight partitions compile for a while each. */
function moduleText() {
  let s = `target triple = "${triple}"\n\n`;
  for (let i = 0; i < 3000; i++) {
    s += `define i64 @f${i}(i64 %n) {\nentry:\n  br label %loop\nloop:\n  %i = phi i64 [0, %entry], [%i1, %loop]\n  %a = phi i64 [${i}, %entry], [%a3, %loop]\n  %a1 = mul i64 %a, 6364136223846793005\n  %a2 = add i64 %a1, %i\n  %a3 = xor i64 %a2, ${i * 7 + 1}\n  %i1 = add i64 %i, 1\n  %c = icmp slt i64 %i1, %n\n  br i1 %c, label %loop, label %exit\nexit:\n  ret i64 %a3\n}\n\n`;
  }
  return s;
}

/** Emits the module as eight partitions on eight threads with `env`; resolves the most tasks at once of each pool. */
function emit(dir, env) {
  const trace = path.join(dir, `lanes-${Math.random().toString(36).slice(2)}.txt`);
  const outputs = Array.from({ length: 8 }, (_, i) => path.join(dir, i === 0 ? "m.o" : `m.part${i}.o`));
  return new Promise((resolve, reject) => {
    const child = spawn(helper, ["emit", "--input", path.join(dir, "m.ll"), ...outputs.flatMap((o) => ["--output", o]), "--filetype", "obj", "--target", triple, "--opt-level", "2", "--relocation-model", "pic", "--diagnostic-format", "json", "--source-path", "m.ts", "--jobs", "8"], {
      env: { ...process.env, MAKEFLAGS: "", CARGO_MAKEFLAGS: "", MFLAGS: "", SCRIPTC_LLVM_TRACE_LANES: trace, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    child.on("exit", (code) => {
      if (code !== 0) return reject(new Error(`the helper exited ${code}: ${out}`));
      if (!fs.existsSync(trace)) return reject(new Error("the helper traced no pool (SCRIPTC_LLVM_TRACE_LANES): is it older than native/llvm-codegen/src/jobserver.cpp?"));
      const lanes = Object.fromEntries([...fs.readFileSync(trace, "utf8").matchAll(/^(\w+) lanes (\d+) of (\d+) threads, (\d+) tasks, jobserver (yes|no)$/gm)].map((m) => [m[1], { lanes: Number(m[2]), threads: Number(m[3]), tasks: Number(m[4]), jobserver: m[5] === "yes" }]));
      for (const o of outputs) fs.rmSync(o, { force: true });
      resolve(lanes);
    });
  });
}

test("the helper's partitions take job slots: two at once under make -j2, more as slots free up, eight without", { skip }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "llvm-helper-jobserver-"));
  const fifo = path.join(dir, "fifo");
  execFileSync("mkfifo", [fifo]);
  const fd = fs.openSync(fifo, fs.constants.O_RDWR | fs.constants.O_NONBLOCK);
  const drain = () => { let n = 0; const b = Buffer.alloc(16); for (;;) { try { const got = fs.readSync(fd, b, 0, b.length, null); if (!got) return n; n += got; } catch { return n; } } };
  try {
    fs.writeFileSync(path.join(dir, "m.ll"), moduleText());
    const auth = { MAKEFLAGS: ` -j2 --jobserver-auth=fifo:${fifo}` };

    fs.writeSync(fd, "+");
    const two = await emit(dir, auth);
    t.diagnostic(`make -j2: ${JSON.stringify(two)}`);
    assert.equal(two.partitions.threads, 8);
    assert.equal(two.partitions.jobserver, true);
    assert.ok(two.partitions.lanes <= 2 && two.assemble.lanes <= 2, "more than two partitions at once under two job slots");
    assert.equal(two.partitions.lanes, 2, "the fifo's byte was never used");
    assert.equal(drain(), 1, "the fifo's byte did not come back");

    // No byte at the start; three arrive while the partitions compile (another build gave them back).
    const late = emit(dir, auth);
    setTimeout(() => fs.writeSync(fd, "+++"), 300);
    const grown = await late;
    t.diagnostic(`slots freed while it ran: ${JSON.stringify(grown)}`);
    assert.ok(grown.partitions.lanes > 1 && grown.partitions.lanes <= 4, `${grown.partitions.lanes} partitions at once with slots freed while they ran`);
    assert.equal(drain(), 3, "the bytes taken did not come back");

    const free = await emit(dir, {});
    t.diagnostic(`no jobserver: ${JSON.stringify(free)}`);
    assert.equal(free.partitions.jobserver, false);
    assert.ok(free.partitions.lanes > 2, `without a jobserver only ${free.partitions.lanes} partitions ran at once`);
  } finally {
    fs.closeSync(fd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
