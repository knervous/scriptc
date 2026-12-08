// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
/* The inline caches of a thread-instanced executable (@sc_js_ic_N, js-ic.ts; @sc_dyn_read_ic_N, expr-dynamic.ts).
 *
 * As thread-local variables they cost every thread of the process its own copy, the host's own threads included: Darwin
 * gives a thread that touches any thread-local variable of the executable all of them. A large program has tens of
 * thousands of caches, megabytes of them. So they live in one zeroed block per thread and program, which the program's
 * entry allocates (scr_thread_caches) before any of its code runs; untouched pages of it are never committed. A
 * thread-local pointer holds the block: the read caches lie below it and the property caches above, so neither part's
 * size has to be known while functions are emitted. */
import { InternalCompilerError } from "../../errors.js";

/** Bytes of one @sc_js_ic_N and of one @sc_dyn_read_ic_N on a 64-bit target. */
const PROPERTY_CACHE = 168;
const READ_CACHE = 32;

export const THREAD_CACHES = "@sc_caches";

/** The entry's call: the thread's block, for this many caches of each kind. */
export const threadCachesInit = (properties: number, reads: number): string =>
  `  call void @scr_thread_caches(ptr ${THREAD_CACHES}, i64 ${reads * READ_CACHE}, i64 ${reads * READ_CACHE + properties * PROPERTY_CACHE})`;

/** A module's parts (whole lines each) with every cache addressed in the thread's block. The pointer never changes once
 * compiled code runs, so LLVM merges its loads within a function. */
export function addressThreadCaches(parts: readonly string[]): string[] {
  let count = 0, block: string | null = null;
  const addresses = new Map<string, string>();
  // Another basic block or another function: what one block computed may not reach the next.
  const pass = (text: string): void => {
    if (!/^(?:[^\s;@!}][^\n]*:|\}|define )/m.test(text)) return;
    addresses.clear();
    block = null;
    if (/^define /m.test(text)) count = 0;
  };
  return parts.map((part) => {
    const site = /@sc_(js|dyn_read)_ic_(\d+)/g;
    const out: string[] = [];
    let copied = 0;
    for (let match = site.exec(part); match !== null; match = site.exec(part)) {
      const line = Math.max(copied, part.lastIndexOf("\n", match.index) + 1);
      const between = part.slice(copied, line);
      pass(between);
      out.push(between);
      let address = addresses.get(match[0]);
      if (address === undefined) {
        const before = part.slice(line, match.index);
        if (!before.startsWith("  ") || before.includes(" = phi ")) throw new InternalCompilerError(`llvm emitter bug: an inline cache in "${before}"`);
        if (block === null) {
          block = `%tc.block${count}`;
          out.push(`  ${block}.at = call ptr @llvm.threadlocal.address.p0(ptr ${THREAD_CACHES})\n  ${block} = load ptr, ptr ${block}.at, !invariant.load !{}\n`);
        }
        address = `%tc.${count++}`;
        addresses.set(match[0], address);
        const index = Number(match[2]);
        out.push(`  ${address} = getelementptr inbounds i8, ptr ${block}, i64 ${match[1] === "js" ? index * PROPERTY_CACHE : -(index + 1) * READ_CACHE}\n`);
      }
      out.push(part.slice(line, match.index), address);
      copied = match.index + match[0].length;
    }
    pass(copied === 0 ? part : part.slice(copied));
    if (copied === 0) return part;
    out.push(part.slice(copied));
    return out.join("");
  });
}
