// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/** Worker executables use the same runtime ABI with context-local state.
 * Every selected runtime object must agree on TLS, including optional units.
 * Ordinary and library executables retain their existing object variants. */
export function withWorkerRuntimeVariants(matrix) {
  if (matrix.target.object_format === "wasm") return matrix;
  const sources = ["scr_worker.c", "scr_worker_events.c", "scr_mailbox.c", "scr_message.c"];
  return {
    ...matrix,
    runtime_units: [
      ...matrix.runtime_units.map((unit) => ({
        ...unit,
        variants: unit.variants.flatMap((variant) => [
          { ...variant, when: { ...variant.when, workers: false } },
          ...(variant.defines.includes("SCR_DYNAMIC")
            ? []
            : [
                {
                  ...variant,
                  id: `${variant.id}-workers`,
                  when: { ...variant.when, workers: true },
                  defines: [...variant.defines, "SCR_WORKERS"],
                },
              ]),
        ]),
      })),
      ...sources.map((source) => ({
        source,
        predicate: "workers",
        // scr_message.c also has an object model build: a message's transfer
        // list can detach an ArrayBuffer through the mutable-buffers registry,
        // whose table exists only in SCR_JS_OBJECT_MODEL builds. A worker
        // program with the object model links that twin; every other worker
        // program keeps the plain worker object.
        variants:
          source === "scr_message.c" || source === "scr_worker_events.c"
            ? [
                { id: "workers", when: { workers: true }, defines: ["SCR_WORKERS"] },
                {
                  id: "js-om-workers",
                  when: { workers: true, jsObjectModel: true },
                  defines: ["SCR_WORKERS", "SCR_JS_OBJECT_MODEL"],
                },
              ]
            : [{ id: "workers", when: { workers: true }, defines: ["SCR_WORKERS"] }],
      })),
    ],
  };
}

/** Thread-instanced executables (SCR_THREAD_INSTANCES without SCR_LIB): an executable whose page-style worker pieces
 * run on threads of their own, each in its own runtime instance (the compiler's NativeLinkFeatures.threadInstances).
 * Their flavors, thread-release and thread-dev, compile every unit of the executable flavor with the define; the worker
 * variants are left out (node:worker_threads is the other native thread model). */
export function withThreadInstanceFlavors(matrix) {
  if (matrix.target.object_format === "wasm") return matrix;
  const units = matrix.runtime_units
    .map((unit) => ({ ...unit, variants: unit.variants.filter((variant) => !variant.defines.includes("SCR_WORKERS")) }))
    .filter((unit) => unit.variants.length > 0);
  const flavors = { ...matrix.flavors };
  for (const name of ["release", "dev"]) {
    const spec = matrix.flavors[name];
    if (spec === undefined) continue;
    flavors[`thread-${name}`] = { ...spec, defines: [...(spec.defines ?? []), "SCR_THREAD_INSTANCES"], runtime_units: units };
  }
  return { ...matrix, flavors };
}

/** The combined mode (SCR_WORKER_INSTANCES: thread instances that also run node:worker_threads workers, DESIGN: one
 * native thread model). Its flavors, worker-instances-release and worker-instances-dev, compile every unit's workers
 * variant (and the worker-only units) with SCR_THREAD_INSTANCES and SCR_WORKER_INSTANCES besides; units without a
 * workers variant (the dynamic-only builds) are left out. The define appears in these flavors only: every other
 * flavor's objects are unchanged. */
export function withWorkerInstanceFlavors(matrix) {
  if (matrix.target.object_format === "wasm") return matrix;
  const units = matrix.runtime_units
    .map((unit) => ({ ...unit, variants: unit.variants.filter((variant) => variant.defines.includes("SCR_WORKERS")) }))
    .filter((unit) => unit.variants.length > 0);
  const flavors = { ...matrix.flavors };
  for (const name of ["release", "dev"]) {
    const spec = matrix.flavors[name];
    if (spec === undefined) continue;
    flavors[`worker-instances-${name}`] = {
      ...spec,
      defines: [...(spec.defines ?? []), "SCR_THREAD_INSTANCES", "SCR_WORKER_INSTANCES"],
      runtime_units: units,
    };
  }
  return { ...matrix, flavors };
}
