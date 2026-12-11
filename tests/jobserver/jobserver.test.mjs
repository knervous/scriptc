// scripts/jobserver.mjs, the GNU make jobserver client of the gate and the runtime pack build: slots taken and given
// back, no jobserver, jobservers it cannot use, and jobs and clients that die holding slots.
//
//   node --test tests/jobserver/jobserver.test.mjs
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JobserverClient, cargoJobserverEnv, jobserver, jobserverAuth, jobserverMakeflags, withJobSlot } from "../../scripts/jobserver.mjs";

const moduleUrl = pathToFileURL(fileURLToPath(new URL("../../scripts/jobserver.mjs", import.meta.url))).href;
const posix = process.platform !== "win32";

/** A fifo holding `tokens` (a string: one byte each), and a descriptor of the test's own to look into it. */
function fifo(tokens = "") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobserver-test-"));
  const file = path.join(dir, "fifo");
  execFileSync("mkfifo", [file]);
  const fd = fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_NONBLOCK);
  if (tokens) fs.writeSync(fd, Buffer.from(tokens));
  return {
    file, auth: `fifo:${file}`,
    /** Every byte the fifo holds, taken out of it. */
    drain() {
      const b = Buffer.alloc(256);
      let got = "";
      for (;;) { try { const n = fs.readSync(fd, b, 0, b.length, null); if (!n) return got; got += b.toString("latin1", 0, n); } catch { return got; } }
    },
    put(bytes) { fs.writeSync(fd, Buffer.from(bytes)); },
    close() { fs.closeSync(fd); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}
const sorted = (s) => [...s].sort().join("");
const quiet = () => { const warnings = []; return { warn: (m) => warnings.push(m), warnings }; };

/** Runs `source` as a module in a child Node with `env` added, and resolves its exit code, signal and output. */
function child(source, env, { onSpawn } = {}) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, ["--input-type=module", "-e", source], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    c.stdout.on("data", (d) => { out += d; onSpawn?.(out, c); });
    c.stderr.on("data", (d) => { out += d; });
    c.on("exit", (code, signal) => resolve({ code, signal, out }));
  });
}

test("the jobserver is read from CARGO_MAKEFLAGS, MAKEFLAGS or MFLAGS, the last flag of the first that names one", () => {
  assert.equal(jobserverAuth({}), null);
  assert.equal(jobserverAuth({ MAKEFLAGS: "-k -j8" }), null);
  assert.equal(jobserverAuth({ MAKEFLAGS: " -j4 --jobserver-auth=fifo:/tmp/a" }), "fifo:/tmp/a");
  assert.equal(jobserverAuth({ MAKEFLAGS: "--jobserver-auth=fifo:/tmp/a --jobserver-auth=fifo:/tmp/b" }), "fifo:/tmp/b");
  assert.equal(jobserverAuth({ MAKEFLAGS: "--jobserver-fds=3,4 -j" }), "3,4");
  assert.equal(jobserverAuth({ CARGO_MAKEFLAGS: "-j --jobserver-auth=fifo:/tmp/c", MAKEFLAGS: "--jobserver-auth=fifo:/tmp/m" }), "fifo:/tmp/c");
  assert.equal(jobserverAuth({ CARGO_MAKEFLAGS: "", MFLAGS: "--jobserver-auth=fifo:/tmp/f" }), "fifo:/tmp/f");
  assert.equal(jobserverMakeflags("/tmp/x", 3, " -j12 --jobserver-auth=fifo:/old -k"), " -j3 --jobserver-auth=fifo:/tmp/x -k");
});

test("cargo is given the jobserver even where a CARGO_MAKEFLAGS without one would hide it", () => {
  const auth = " -j4 --jobserver-auth=fifo:/tmp/p";
  assert.deepEqual(cargoJobserverEnv({ CARGO_MAKEFLAGS: "", MAKEFLAGS: auth, PATH: "/bin" }), { CARGO_MAKEFLAGS: auth, MAKEFLAGS: auth, PATH: "/bin" });
  assert.deepEqual(cargoJobserverEnv({ MAKEFLAGS: auth }), { MAKEFLAGS: auth, CARGO_MAKEFLAGS: auth });
  const own = { CARGO_MAKEFLAGS: "--jobserver-auth=fifo:/tmp/c", MAKEFLAGS: auth };
  assert.equal(cargoJobserverEnv(own), own);
  const none = { CARGO_MAKEFLAGS: "", MAKEFLAGS: "-k" };
  assert.equal(cargoJobserverEnv(none), none);
});

test("without a jobserver nothing is limited", async () => {
  // A child, so this process's own environment (a run under a jobserver) does not decide it.
  const env = { MAKEFLAGS: "", CARGO_MAKEFLAGS: "", MFLAGS: "" };
  const r = await child(`import { jobserver, withJobSlot } from ${JSON.stringify(moduleUrl)}; console.log(jobserver() === null, await withJobSlot(null, async () => 7));`, env);
  assert.equal(r.code, 0, r.out);
  assert.equal(r.out.trim(), "true 7");
});

test("jobservers this client cannot use are reported once and leave the tool unlimited", { skip: !posix }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobserver-test-"));
  try {
    const plain = path.join(dir, "plain");
    fs.writeFileSync(plain, "+++");
    for (const [auth, why] of [[`fifo:${path.join(dir, "missing")}`, /cannot open .*missing \(ENOENT\)/], [`fifo:${plain}`, /plain is not a fifo/], ["3,4", /not the fifo form/]]) {
      const q = quiet();
      assert.equal(JobserverClient.open(auth, q), null);
      assert.equal(q.warnings.length, 1);
      assert.match(q.warnings[0], why);
      assert.match(q.warnings[0], /running without it$/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("slots: the implicit slot first, then the fifo's bytes, each byte given back as it was taken", { skip: !posix }, async () => {
  const f = fifo("ab");
  const c = JobserverClient.open(f.auth, quiet());
  try {
    const s0 = c.tryAcquire(), s1 = c.tryAcquire(), s2 = c.tryAcquire();
    assert.equal(s0.implicit, true);
    assert.deepEqual([s1.kind, s2.kind], ["token", "token"]);
    assert.equal(sorted(String.fromCharCode(s1.byte, s2.byte)), "ab");
    assert.equal(c.tryAcquire(), null, "a fourth slot is not free");
    assert.equal(c.held, 3);
    c.release(s1);
    c.release(s1);
    assert.equal(f.drain(), String.fromCharCode(s1.byte), "the byte goes back once");
    // A waiter gets the next byte another process gives back.
    const waiting = c.acquire();
    let got = null;
    waiting.then((s) => { got = s; });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(got, null);
    f.put("z");
    const s3 = await waiting;
    assert.equal(String.fromCharCode(s3.byte), "z");
    // Releasing the implicit slot serves the first waiter at once, ahead of the fifo.
    const w1 = c.acquire(), w2 = c.acquire();
    c.release(s0);
    assert.equal((await w1).implicit, true);
    c.release(s2);
    assert.equal((await w2).kind, "token");
    assert.equal(c.stats.peak, 3);
    assert.equal(c.stats.waits, 3);
  } finally {
    c.close();
    // close() gives back every byte still held: s3 ("z") and the one w2 took.
    assert.equal(f.drain().length, 2);
    f.close();
  }
});

test("a process that gives a byte back lets another take it before it takes one again", { skip: !posix }, async () => {
  const f = fifo("+");
  const c = JobserverClient.open(f.auth, quiet());
  try {
    const implicit = c.tryAcquire(), token = c.tryAcquire();
    c.release(token);
    assert.equal(c.tryAcquire(), null, "the byte it just gave back");
    assert.equal(f.drain(), "+", "another process takes it");
    // Its own waiter gets the next byte given back once the moment has passed.
    const waiting = c.acquire();
    f.put("+");
    assert.equal((await waiting).kind, "token");
    c.release(implicit);
  } finally {
    c.close();
    f.close();
  }
});

test("withJobSlot gives the slot back when the job throws", { skip: !posix }, async () => {
  const f = fifo("+");
  const c = JobserverClient.open(f.auth, quiet());
  try {
    const hold = c.tryAcquire();
    await assert.rejects(withJobSlot(c, async () => { throw new Error("compile failed"); }), /compile failed/);
    assert.equal(c.held, 1);
    c.release(hold);
    assert.equal(f.drain(), "+");
  } finally {
    c.close();
    f.close();
  }
});

test("a job that dies while it holds a slot gives the slot back", { skip: !posix }, async () => {
  const f = fifo("+");
  const c = JobserverClient.open(f.auth, quiet());
  try {
    // Two jobs at once: the implicit slot and the fifo's byte; both are killed.
    const kill = () => withJobSlot(c, () => new Promise((resolve) => {
      const p = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
      p.on("exit", (_code, signal) => resolve(signal));
      setTimeout(() => p.kill("SIGKILL"), 50);
    }));
    assert.deepEqual(await Promise.all([kill(), kill()]), ["SIGKILL", "SIGKILL"]);
    assert.equal(c.stats.peak, 2);
    assert.equal(c.held, 0);
    assert.equal(f.drain(), "+");
  } finally {
    c.close();
    f.close();
  }
});

test("a client that exits by an exception or process.exit while it holds slots gives them back", { skip: !posix }, async () => {
  const f = fifo("+++");
  try {
    for (const end of ["throw new Error('crashed')", "process.exit(3)"]) {
      const r = await child(`import { jobserver } from ${JSON.stringify(moduleUrl)};
        const c = jobserver(); const held = [c.tryAcquire(), c.tryAcquire(), c.tryAcquire()].map((s) => s.kind);
        console.log(held.join(",")); ${end};`, { MAKEFLAGS: ` -j4 --jobserver-auth=${f.auth}`, CARGO_MAKEFLAGS: "" });
      assert.notEqual(r.code, 0);
      assert.match(r.out, /^implicit,token,token$/m);
      assert.equal(f.drain(), "+++", `after ${end}`);
      f.put("+++");
    }
  } finally {
    f.close();
  }
});

test("the process's pools share one client and one implicit slot", { skip: !posix }, async () => {
  const f = fifo("");
  try {
    const r = await child(`import { jobserver } from ${JSON.stringify(moduleUrl)};
      const a = jobserver(), b = jobserver();
      console.log(a === b, a.tryAcquire().implicit, b.tryAcquire());`, { MAKEFLAGS: ` -j1 --jobserver-auth=${f.auth}`, CARGO_MAKEFLAGS: "" });
    assert.equal(r.code, 0, r.out);
    assert.equal(r.out.trim(), "true true null");
  } finally {
    f.close();
  }
});
