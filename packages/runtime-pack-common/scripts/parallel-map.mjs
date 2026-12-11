// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { jobserver } from "../../../scripts/jobserver.mjs";

/** Bounded build work that preserves manifest order and drains in-flight
 * compilers before propagating a failure to the staging-directory cleanup.
 * Under a GNU make jobserver (scripts/jobserver.mjs: make, cargo or a
 * machine-wide pool in MAKEFLAGS) each task also takes a job slot, so no more
 * tasks run at once than the jobserver grants; `client` null runs them as
 * without one. */
export async function parallelMap(items, width, task, client = jobserver()) {
  if (!Number.isInteger(width) || width < 1) throw new Error("invalid build concurrency");
  const results = new Array(items.length);
  let next = 0;
  let failed = false;
  const workers = Array.from({ length: Math.min(width, items.length) }, async () => {
    while (!failed && next < items.length) {
      const slot = client === null ? null : await client.acquire();
      // Another worker may have taken the last item, or failed, while this one waited for its slot.
      if (failed || next >= items.length) {
        client?.release(slot);
        break;
      }
      const index = next++;
      try {
        results[index] = await task(items[index]);
      } catch (error) {
        failed = true;
        throw error;
      } finally {
        client?.release(slot);
      }
    }
  });
  const settled = await Promise.allSettled(workers);
  const failure = settled.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
  return results;
}
