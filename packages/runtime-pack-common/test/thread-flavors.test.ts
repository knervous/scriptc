// The runtime pack matrix's thread flavors: a thread-instanced executable's (thread-release, thread-dev), which carry
// none of the node:worker_threads variants, and the combined mode's (worker-instances-release, -dev: instances that
// run workers too), which carry only them; the library thread flavors stay the library's.
import { expect, test } from "vitest";
import { createRuntimePackMatrix } from "../runtime-pack-matrix.mjs";

const target = { object_format: "elf", triple: "x86_64-unknown-linux-gnu" };

test("the matrix has the thread-instanced executable flavors, without worker variants", () => {
  const matrix = createRuntimePackMatrix({ target, compileFlags: [], systemLibraries: [] });
  expect(Object.keys(matrix.flavors).sort()).toEqual(
    ["dev", "library-dev", "library-release", "library-thread-dev", "library-thread-release", "release", "thread-dev", "thread-release", "worker-instances-dev", "worker-instances-release"],
  );
  for (const name of ["thread-release", "thread-dev"]) {
    const flavor = matrix.flavors[name];
    expect(flavor.defines).toEqual(["SCR_THREAD_INSTANCES"]);
    const defines = flavor.runtime_units.flatMap((unit: { variants: { defines: string[] }[] }) => unit.variants.flatMap((v) => v.defines));
    expect(defines).not.toContain("SCR_WORKERS");
    expect(defines).not.toContain("SCR_LIB");
  }
  for (const name of ["library-thread-release", "library-thread-dev"]) {
    expect(matrix.flavors[name].defines).toEqual(expect.arrayContaining(["SCR_LIB", "SCR_THREAD_INSTANCES"]));
  }
  for (const name of ["worker-instances-release", "worker-instances-dev"]) {
    const flavor = matrix.flavors[name];
    expect(flavor.defines).toEqual(["SCR_THREAD_INSTANCES", "SCR_WORKER_INSTANCES"]);
    for (const unit of flavor.runtime_units as { variants: { defines: string[] }[] }[]) {
      for (const variant of unit.variants) expect(variant.defines).toContain("SCR_WORKERS");
    }
    // The worker-only units are there (scr_worker.c and its event, mailbox and message units).
    expect(flavor.runtime_units.map((u: { source: string }) => u.source)).toEqual(expect.arrayContaining(["scr_worker.c", "scr_mailbox.c"]));
  }
  // No other flavor carries the combined mode's define.
  for (const [name, flavor] of Object.entries(matrix.flavors) as [string, { defines?: string[] }][]) {
    if (!name.startsWith("worker-instances-")) expect(flavor.defines ?? []).not.toContain("SCR_WORKER_INSTANCES");
  }
  const unitDefines = matrix.runtime_units.flatMap((unit: { variants: { defines: string[] }[] }) => unit.variants.flatMap((v) => v.defines));
  expect(unitDefines).not.toContain("SCR_WORKER_INSTANCES");
  // The executable flavors keep both thread-state variants (the units' own lists).
  expect(matrix.flavors.release.runtime_units).toBeUndefined();
});
