/* The load side of threads=shared (docs/capabilities.md §4.3, §4.4): which memory a threaded module imports, the
 * shared WebAssembly.Memory a host makes for it, and the refusal when this engine or page cannot share memory.
 *
 * No Node imports: pages and Workers load it as is. */

import { CAPABILITY_SECTION, decodeCapabilitySection, detectCapabilities, missingRequirements, readCustomSections, refusalText, type EngineCapabilities, type Requirement } from "./capabilities.js";

export type ThreadsOption = "auto" | "off" | "shared";

/** A memory a module imports: where, its limits in 64 KiB pages (`maximum` absent when it declares none), and whether
 * it is shared. */
export interface MemoryImport { module: string; name: string; initial: number; maximum?: number; shared: boolean }

/** The size of the shared memory a host makes when the caller supplies none, in 64 KiB pages: the module's own
 * minimum, growing to 1 GiB (the module may grow it that far; it declares up to 4 GiB, which a host reserves up front
 * for a shared memory). */
export const DEFAULT_THREAD_MEMORY_MAXIMUM = 16384;

interface WasmApi {
  Module: { imports(module: object): { module: string; name: string; kind: string }[]; customSections(module: object, name: string): ArrayBuffer[] };
  Memory: new (descriptor: { initial: number; maximum?: number; shared?: boolean }) => { buffer: unknown };
}
const W = (): WasmApi => (globalThis as unknown as { WebAssembly: WasmApi }).WebAssembly;

/** The memory imports of a binary, read from its import section (the JS API reports no limits). */
export function memoryImports(bytes: Uint8Array): MemoryImport[] {
  let p = 8;
  const u32 = (): number => {
    let result = 0, shift = 0, b: number;
    do { b = bytes[p++]!; result |= (b & 0x7f) << shift; shift += 7; } while (b & 0x80);
    return result >>> 0;
  };
  const skipLeb = () => { while (bytes[p++]! & 0x80) { /* continuation */ } };
  const name = () => { const n = u32(); const s = new TextDecoder().decode(bytes.subarray(p, p + n)); p += n; return s; };
  // A value or reference type: one byte, or (ref null? <heap type>) with a signed LEB heap type.
  const valType = () => { const b = bytes[p++]!; if (b === 0x63 || b === 0x64) skipLeb(); };
  const limits = (): { flags: number; min: number; max?: number } => {
    const flags = bytes[p++]!;
    const min = u32();
    return flags & 1 ? { flags, min, max: u32() } : { flags, min };
  };
  const out: MemoryImport[] = [];
  while (p < bytes.length) {
    const id = bytes[p++]!, size = u32(), end = p + size;
    if (id !== 2) { p = end; continue; }
    for (let count = u32(); count > 0; count--) {
      const module = name(), field = name(), kind = bytes[p++]!;
      if (kind === 0 || kind === 4) { if (kind === 4) p++; u32(); }
      else if (kind === 1) { valType(); limits(); }
      else if (kind === 2) {
        const l = limits();
        out.push({ module, name: field, initial: l.min, ...(l.max === undefined ? {} : { maximum: l.max }), shared: (l.flags & 2) !== 0 });
      } else if (kind === 3) { valType(); p++; }
      else break;
    }
    break;
  }
  return out;
}

/** Whether a module (bytes or a compiled WebAssembly.Module) was built threads=shared, and the shared memory it
 * imports, if any. */
export function threadedModule(binary: Uint8Array | object): { threads: "shared"; memory: MemoryImport | null } | null {
  const section = binary instanceof Uint8Array ? readCustomSections(binary, CAPABILITY_SECTION)[0] : W().Module.customSections(binary, CAPABILITY_SECTION)[0];
  const record = section ? decodeCapabilitySection(section) : null;
  if (record?.mode.threads !== "shared") return null;
  const memory = binary instanceof Uint8Array
    ? memoryImports(binary).find(m => m.shared) ?? null
    : (() => {
      const i = W().Module.imports(binary).find(i => i.kind === "memory");
      // The compiled module does not report its limits: the compiler declares a shared link memory as 1 to 65536 pages.
      return i ? { module: i.module, name: i.name, initial: 1, maximum: 65536, shared: true } : null;
    })();
  return { threads: "shared", memory };
}

/** Refuses, with what is missing and how to provide it, when this engine or page cannot run threads=shared. */
export function requireThreads(caps: EngineCapabilities = detectCapabilities()): void {
  const missing = missingRequirements(["shared-memory", "cross-origin-isolation"] as Requirement[], caps);
  if (missing.length) throw new Error(`this module is built threads=shared, which requires ${refusalText(missing)}; this engine lacks it`);
}

/** The shared memory for a threaded module: the caller's (a WebAssembly.Memory, used as is, or a descriptor), else one
 * from the module's own minimum up to DEFAULT_THREAD_MEMORY_MAXIMUM pages. */
export function threadMemory(imported: MemoryImport, given?: object | { initial?: number; maximum?: number }): object {
  const g = given as { buffer?: unknown; initial?: number; maximum?: number } | undefined;
  if (g && "buffer" in g) return g;
  const initial = Math.max(imported.initial, g?.initial ?? 0);
  const maximum = Math.min(imported.maximum ?? 65536, g?.maximum ?? Math.max(initial, DEFAULT_THREAD_MEMORY_MAXIMUM));
  return new (W().Memory)({ initial, maximum, shared: true });
}
