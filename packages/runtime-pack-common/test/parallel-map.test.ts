import { spawn, execFileSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readSync, rmSync, writeSync, constants } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { JobserverClient } from "../../../scripts/jobserver.mjs";
import { parallelMap } from "../scripts/parallel-map.mjs";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test("build tasks overlap within their budget and retain manifest order", async () => {
  const first = deferred();
  const secondStarted = deferred();
  let active = 0,
    peak = 0;
  const completed: number[] = [];
  const work = parallelMap([0, 1, 2, 3], 2, async (item: number) => {
    active++;
    peak = Math.max(peak, active);
    if (item === 0) await first.promise;
    else secondStarted.resolve();
    active--;
    completed.push(item);
    return `artifact-${item}`;
  }, null);
  await secondStarted.promise;
  expect(completed).toContain(1);
  expect(completed).not.toContain(0);
  first.resolve();
  expect(await work).toEqual(["artifact-0", "artifact-1", "artifact-2", "artifact-3"]);
  expect(peak).toBe(2);
});

test("failed builds finish in-flight compilers before staging cleanup can run", async () => {
  const running = deferred();
  const failure = new Error("compiler failed");
  const seen: number[] = [];
  let finished = false;
  const work = parallelMap([0, 1, 2, 3], 2, async (item: number) => {
    seen.push(item);
    if (item === 0) throw failure;
    await running.promise;
  }, null);
  const checked = expect(work).rejects.toBe(failure);
  void work.then(
    () => {
      finished = true;
    },
    () => {
      finished = true;
    },
  );
  await Promise.resolve();
  expect(finished).toBe(false);
  expect(seen).toEqual([0, 1]);
  running.resolve();
  await checked;
  expect(seen).toEqual([0, 1]);
  expect(finished).toBe(true);
});

test("empty build queues finish and malformed concurrency fails", async () => {
  expect(
    await parallelMap(
      [],
      2,
      () => {
        throw new Error("unexpected task");
      },
      null,
    ),
  ).toEqual([]);
  for (const width of [0, -1, 1.5, NaN, Infinity])
    await expect(parallelMap([0], width, () => 0, null)).rejects.toThrow("invalid build concurrency");
});

// A jobserver fifo holding `tokens` bytes, as `make -j<tokens + 1>` makes one, and what it holds when asked.
function jobserverFifo(tokens: number) {
  const dir = mkdtempSync(join(tmpdir(), "parallel-map-jobserver-"));
  const path = join(dir, "fifo");
  execFileSync("mkfifo", [path]);
  const fd = openSync(path, constants.O_RDWR | constants.O_NONBLOCK);
  if (tokens > 0) writeSync(fd, Buffer.alloc(tokens, "+"));
  return {
    client: () => JobserverClient.open(`fifo:${path}`)!,
    /** Takes every byte the fifo holds and counts them (the fifo is empty afterwards). */
    drain() {
      let n = 0;
      const b = Buffer.alloc(64);
      for (;;) {
        try {
          const got = readSync(fd, b, 0, b.length, null);
          if (got === 0) return n;
          n += got;
        } catch {
          return n;
        }
      }
    },
    close() {
      closeSync(fd);
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test.skipIf(process.platform === "win32")("under a jobserver of two slots, at most two tasks run at once and every slot goes back", async () => {
  const fifo = jobserverFifo(1);
  const client = fifo.client();
  try {
    let active = 0,
      peak = 0;
    const out = await parallelMap([0, 1, 2, 3, 4, 5, 6, 7], 8, async (item: number) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 20));
      active--;
      return item * 2;
    }, client);
    expect(out).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(peak).toBe(2);
    expect(client.held).toBe(0);
    client.close();
    expect(fifo.drain()).toBe(1);
  } finally {
    fifo.close();
  }
});

test.skipIf(process.platform === "win32")("a compiler killed while it runs gives its job slot back", async () => {
  const fifo = jobserverFifo(1);
  const client = fifo.client();
  try {
    // Both compilers run at once (the implicit slot and the fifo's byte); each is killed, as execFile then rejects.
    const work = parallelMap([0, 1], 2, () =>
      new Promise<void>((resolve, reject) => {
        const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
        child.on("exit", (_code, signal) => reject(new Error(`compiler killed by ${signal}`)));
        setTimeout(() => child.kill("SIGKILL"), 50);
      }),
    client);
    await expect(work).rejects.toThrow("compiler killed by SIGKILL");
    expect(client.stats.peak).toBe(2);
    expect(client.held).toBe(0);
    client.close();
    expect(fifo.drain()).toBe(1);
  } finally {
    fifo.close();
  }
});
