// A client of the GNU make jobserver, so the repository's parallel tools (the gate's workers, the runtime pack's
// compiles) share a machine's CPUs with make, cargo, ninja, the LLVM helper and each other instead of each sizing
// itself to every core. The protocol: https://www.gnu.org/software/make/manual/html_node/POSIX-Jobserver.html
//
// A process started under a jobserver finds it in its environment: the first of CARGO_MAKEFLAGS, MAKEFLAGS and MFLAGS
// that carries `--jobserver-auth=fifo:PATH` (the order cargo reads them in; the last such flag in a variable counts).
// The fifo holds one byte per free job slot. A process may always run one job, in its implicit slot, which is never
// written to the fifo; each further job at once first takes a byte from the fifo and writes the same byte back when
// it ends. The implicit slot is the process's own, so a process's jobs share it however its pools are arranged, and a
// child process started for a job runs in that job's slot (its own implicit slot).
//
// Without a jobserver the tools run as they always did: jobserver() answers null. A flag this client cannot use (the
// descriptor form `R,W` of make 4.3 and older, Windows' semaphores, a path that is not a fifo) is reported once on
// stderr and the tool runs as without one; so is a fifo that fails while in use.
//
// The bytes a process holds go back to the fifo when it exits, normally or by an exception (an `exit` handler writes
// them). A job that dies (a compiler that crashes, a worker that is killed) gives its slot back through the process
// that took the slot for it. Only a process killed outright (SIGKILL) loses what it held; whoever made the fifo
// recovers that when the command it ran ends.
//
// A process that gives a byte back takes none for YIELD_MS, so another process (or the broker that lent the bytes to
// this one) can take it first: without that, a process whose jobs end and start again would keep its slots as long as
// it has work, however long others wait.
//
// A job must not wait for other jobs of its own process while it holds a slot: under `-j1` they would wait for its
// slot forever.
import fs from "node:fs";

/** The `--jobserver-auth` (or older `--jobserver-fds`) value the environment names, or null when it names none. */
export function jobserverAuth(env = process.env) {
  for (const name of ["CARGO_MAKEFLAGS", "MAKEFLAGS", "MFLAGS"]) {
    const flags = env[name];
    if (typeof flags !== "string") continue;
    let auth = null;
    for (const m of flags.matchAll(/--jobserver-(?:auth|fds)=(\S+)/g)) auth = m[1];
    if (auth !== null) return auth;
  }
  return null;
}

/** MAKEFLAGS (and CARGO_MAKEFLAGS) for a child that should use the jobserver at `fifo`, keeping `flags`' other
 * options: `jobs` is the slots the pool holds in all, as `make -jN` would say. */
export function jobserverMakeflags(fifo, jobs, flags = "") {
  const kept = flags.split(/\s+/).filter((f) => f && !/^--jobserver-(?:auth|fds)=/.test(f) && !/^-j\d*$/.test(f));
  return [` -j${jobs}`, `--jobserver-auth=fifo:${fifo}`, ...kept].join(" ");
}

/** `env` for cargo: cargo (the jobserver crate) reads the first of CARGO_MAKEFLAGS, MAKEFLAGS and MFLAGS that is set,
 * even one that names no jobserver, so a CARGO_MAKEFLAGS left without one would hide the jobserver MAKEFLAGS names.
 * CARGO_MAKEFLAGS becomes the variable that names it; an environment without a jobserver is returned as it is. */
export function cargoJobserverEnv(env = process.env) {
  const named = ["CARGO_MAKEFLAGS", "MAKEFLAGS", "MFLAGS"].find((name) => typeof env[name] === "string" && /--jobserver-(?:auth|fds)=/.test(env[name]));
  return named === undefined || named === "CARGO_MAKEFLAGS" ? env : { ...env, CARGO_MAKEFLAGS: env[named] };
}

const POLL_MIN_MS = 2, POLL_MAX_MS = 50, YIELD_MS = 5;

/** One job slot: the process's implicit slot, a byte taken from the fifo, or (`free`) a slot of a jobserver that
 * failed, which limits nothing. */
class Slot {
  constructor(kind, byte = null) { this.kind = kind; this.byte = byte; this.released = false; }
  get implicit() { return this.kind === "implicit"; }
}

export class JobserverClient {
  #fd; #implicitFree = true; #held = new Set(); #waiters = []; #timer = null; #delay = POLL_MIN_MS; #warn; #broken = false; #gaveAt = -Infinity;

  /** A client of the fifo jobserver `auth` names, or null (with one warning) when this client cannot use it. */
  static open(auth, { warn = (m) => process.stderr.write(`${m}\n`) } = {}) {
    const fail = (why) => { warn(`jobserver: ${why}; running without it`); return null; };
    if (!auth.startsWith("fifo:")) return fail(`--jobserver-auth=${auth} is not the fifo form this tool reads (GNU make 4.4 and cargo use fifo:PATH)`);
    if (process.platform === "win32") return fail("a fifo jobserver on Windows");
    const file = auth.slice("fifo:".length);
    let fd;
    try {
      if (!fs.statSync(file).isFIFO()) return fail(`${file} is not a fifo`);
      // Read and write on one descriptor: the fifo never reads as ended, and a byte taken from it can be written back.
      fd = fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_NONBLOCK);
    } catch (e) {
      return fail(`cannot open ${file} (${e.code ?? e.message})`);
    }
    return new JobserverClient(auth, fd, warn);
  }

  constructor(auth, fd, warn) {
    this.auth = auth;
    this.#fd = fd;
    this.#warn = warn;
    /** The most slots this process held at once, the jobs that waited for one, and how long they waited in all. */
    this.stats = { peak: 0, waits: 0, waitedMs: 0 };
  }

  /** The slots this process holds now (the implicit slot included). */
  get held() { return this.#held.size + (this.#implicitFree ? 0 : 1); }

  /** A slot if one is free now, else null. */
  tryAcquire() {
    if (this.#implicitFree) { this.#implicitFree = false; return this.#took(new Slot("implicit")); }
    if (this.#broken || this.#fd === null) return this.#took(new Slot("free"));
    if (performance.now() - this.#gaveAt < YIELD_MS) return null;
    const byte = Buffer.alloc(1);
    try {
      if (fs.readSync(this.#fd, byte, 0, 1, null) === 1) { const slot = new Slot("token", byte[0]); this.#held.add(slot); return this.#took(slot); }
    } catch (e) {
      if (e.code === "EAGAIN" || e.code === "EWOULDBLOCK") return null;
      this.#fail(`reading ${this.auth} failed (${e.code ?? e.message})`);
      return this.#took(new Slot("free"));
    }
    // Zero bytes: nothing can write to the fifo any more (it cannot happen while this descriptor is open).
    this.#fail(`${this.auth} ended`);
    return this.#took(new Slot("free"));
  }

  /** A slot, when one is free: the implicit slot, or a byte from the fifo once another process gives one back. */
  acquire() {
    const slot = this.#waiters.length ? null : this.tryAcquire();
    if (slot) return Promise.resolve(slot);
    this.stats.waits++;
    return new Promise((resolve) => { this.#waiters.push({ resolve, since: performance.now() }); this.#poll(0); });
  }

  /** Gives a slot back: the implicit slot to this process, a byte to the fifo. Twice is once. */
  release(slot) {
    if (!slot || slot.released) return;
    slot.released = true;
    if (slot.kind === "implicit") this.#implicitFree = true;
    else if (slot.kind === "token") { this.#held.delete(slot); this.#give(slot.byte); }
    if (this.#waiters.length) this.#poll(0);
  }

  /** Writes back every byte this process holds and closes the fifo. The `exit` handler of jobserver() calls it. */
  close() {
    if (this.#timer) { clearTimeout(this.#timer); this.#timer = null; }
    for (const slot of this.#held) { slot.released = true; this.#give(slot.byte); }
    this.#held.clear();
    if (this.#fd !== null) { try { fs.closeSync(this.#fd); } catch {} this.#fd = null; }
    // Waiters still queued get slots that limit nothing: the client is gone.
    for (const w of this.#waiters.splice(0)) w.resolve(this.#took(new Slot("free")));
  }

  #took(slot) { this.stats.peak = Math.max(this.stats.peak, this.held + (slot.kind === "free" ? 1 : 0)); return slot; }

  #give(byte) {
    if (this.#fd === null) return;
    for (let tries = 0; ; tries++) {
      try { fs.writeSync(this.#fd, Buffer.of(byte)); this.#gaveAt = performance.now(); return; } catch (e) {
        // The fifo holds at most the pool's bytes, far below a pipe's buffer; a full one would be another's bug.
        if ((e.code === "EAGAIN" || e.code === "EWOULDBLOCK") && tries < 100) continue;
        this.#fail(`giving a slot back to ${this.auth} failed (${e.code ?? e.message})`);
        return;
      }
    }
  }

  #fail(why) {
    if (this.#broken) return;
    this.#broken = true;
    this.#warn(`jobserver: ${why}; running without it from here on`);
  }

  // Waiters are served in order, polling the fifo (it has no way to say a byte arrived without taking it): soon after
  // a release here, else backing off to POLL_MAX_MS.
  #poll(delay) {
    if (delay === 0) this.#delay = POLL_MIN_MS;
    if (this.#timer) { if (delay !== 0) return; clearTimeout(this.#timer); }
    this.#timer = setTimeout(() => {
      this.#timer = null;
      while (this.#waiters.length) {
        const slot = this.tryAcquire();
        if (!slot) break;
        const w = this.#waiters.shift();
        this.stats.waitedMs += performance.now() - w.since;
        w.resolve(slot);
      }
      if (!this.#waiters.length) return;
      // Within YIELD_MS of giving a byte back: look again when it ends, else back off.
      const yieldLeft = this.#gaveAt + YIELD_MS - performance.now();
      if (yieldLeft > 0) this.#timer = setTimeout(() => { this.#timer = null; this.#poll(0); }, Math.ceil(yieldLeft));
      else { this.#delay = Math.min(POLL_MAX_MS, this.#delay * 2); this.#poll(this.#delay); }
    }, delay);
  }
}

let processClient;

/** This process's client of the jobserver its environment names, or null when there is none (or none it can use).
 * Every pool of a process uses this one client, so they share the process's implicit slot. */
export function jobserver(env = process.env) {
  if (processClient !== undefined) return processClient;
  const auth = jobserverAuth(env);
  processClient = auth === null ? null : JobserverClient.open(auth);
  if (processClient) process.on("exit", () => processClient.close());
  return processClient;
}

/** Runs `job` in a job slot of `client` (none when client is null), giving the slot back however the job ends. */
export async function withJobSlot(client, job) {
  if (client === null) return job();
  const slot = await client.acquire();
  try { return await job(); } finally { client.release(slot); }
}
