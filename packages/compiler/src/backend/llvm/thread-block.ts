// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
/* What a thread-instanced executable's program keeps per thread: its inline caches (@sc_js_ic_N, js-ic.ts; @sc_dyn_read_ic_N,
 * expr-dynamic.ts), module variables, interned function values and class objects.
 *
 * As thread-local variables they cost every thread of the process its own copy, the host's own threads included: Darwin
 * gives a thread that touches any thread-local variable of the executable all of them, and reaching one takes a call. A
 * large program has tens of thousands. So they live in one block per thread and program, which the program's entry makes
 * (scr_thread_block) before any of its code runs. A thread-local pointer holds the block. The property caches lie below it:
 * megabytes whose untouched pages are never committed. Everything else lies above, the module variables first, the ones
 * most used at the front, where an instruction's own offset reaches.
 *
 * Functions are emitted with the variables' symbols. `addressBlock` turns each into an offset from the block, still by name
 * (@slot.<symbol>), so functions that differ only there can share a body (alike-functions.ts); `layOutBlock` then puts the
 * numbers in and writes the constant the block is made from (ScrThreadBlock, scr_fields.h). */
import { InternalCompilerError } from "../../errors.js";
import type { BlockBuilder } from "./blocks.js";
import type { LlvmEmitterContext } from "./expr-context.js";
import { tableRef } from "./field-tables.js";

/** Bytes of one @sc_js_ic_N, one @sc_dyn_read_ic_N, one ScrClosure and one ScrClassObj on a 64-bit target. */
const PROPERTY_CACHE = 168, READ_CACHE = 32, CLOSURE = 56, CLASS_OBJECT = 88;
const VARIABLE_BYTES: Readonly<Record<string, number>> = { i1: 1, i32: 4, double: 8, i64: 8, ptr: 8 };

const BLOCK = "@sc_block", IMAGE = "sc_block_image";

export interface FunctionValueImage { readonly call: string; readonly lending: string | null; readonly kind: number }
export interface ClassObjectImage {
  readonly ctor: string; readonly name: string; readonly baseName: string | null;
  readonly pre: number; readonly post: number; readonly length: number; readonly ownStatics: boolean;
}

export class ThreadBlock {
  /** The module variables in the block: symbol to LLVM type. A type with no entry in VARIABLE_BYTES stays thread-local. */
  private readonly variables = new Map<string, string>();
  readonly functionValues = new Map<string, FunctionValueImage>();
  readonly classObjects = new Map<string, ClassObjectImage>();
  /** What releases a module variable when its thread ends, in order. */
  readonly releases = new Map<string, string>();

  variable(symbol: string, type: string): void {
    if (type in VARIABLE_BYTES) this.variables.set(symbol, type);
  }

  holds(symbol: string): boolean {
    return symbol.startsWith("sc_g_") ? this.variables.has(symbol) : true;
  }

  bytes(symbol: string): number {
    return symbol.startsWith("sc_g_") ? VARIABLE_BYTES[this.variables.get(symbol)!]!
      : symbol.startsWith("sc_fc_") ? CLOSURE : symbol.startsWith("sc_co_") ? CLASS_OBJECT : READ_CACHE;
  }
}

export const BLOCK_DECLARATIONS = [
  `declare void @scr_thread_block(ptr, ptr)`,
  `declare void @scr_thread_block_release(ptr, ptr)`,
  `declare nonnull ptr @llvm.threadlocal.address.p0(ptr nonnull)`,
];
export const BLOCK_POINTER = `${BLOCK} = internal thread_local global ptr null`;
/** The program's entry: makes the thread's block, then runs @sc_entry. A function of its own, as no load of the block's
 * address may move in front of the call. */
export const blockEntry = (symbol: string, attributes: string): string[] => [
  `define i32 @${symbol}(i32 %argc, ptr %argv) ${attributes} {`,
  `entry:`,
  `  call void @scr_thread_block(ptr ${BLOCK}, ptr @${IMAGE})`,
  `  %code = call i32 @sc_entry(i32 %argc, ptr %argv)`,
  `  ret i32 %code`,
  `}`,
  ``,
];
export const BLOCK_RELEASE = `  call void @scr_thread_block_release(ptr ${BLOCK}, ptr @${IMAGE})`;

/** The offset of a function value or class object in the block, for a constant table. */
export const blockSlot = (symbol: string): string => `@slot.${symbol}`;
/** The address `offset` (an i32) bytes into the calling thread's block. */
export function blockAddress(B: BlockBuilder, offset: string): string {
  const at = B.tmp(), block = B.tmp(), address = B.tmp();
  B.line(`${at} = call ptr @llvm.threadlocal.address.p0(ptr ${BLOCK})`);
  B.line(`${block} = load ptr, ptr ${at}, !invariant.load !{}`);
  B.line(`${address} = getelementptr inbounds i8, ptr ${block}, i32 ${offset}`);
  return address;
}

const SITE = /@(sc_(?:js_ic|dyn_read_ic|g|fc|co)_[\w$]+)/g;
/** The end of a constant expression's head before a symbol, and its indices after it. */
const FIELD_HEAD = /getelementptr inbounds \(([^()]+), ptr $/, FIELD_TAIL = /^((?:, i\d+ \d+)+)\)/;
/** Inside a constant expression: an operation with its operands in parentheses, which a call has right after its callee. */
const CONSTANT = /\b(?:getelementptr|inbounds|ptrtoint|inttoptr|icmp \w+|select|trunc|sub|add) \([^()]*$/;

/** A module's parts (whole lines each) with the state addressed in the thread's block. The pointer never changes once
 * compiled code runs, so LLVM merges its loads within a function. */
export function addressBlock(parts: readonly string[], held: ThreadBlock): string[] {
  let count = 0, block: string | null = null;
  const addresses = new Map<string, string>();
  // Another basic block or another function: what one block computed may not reach the next.
  const pass = (text: string): void => {
    if (!/^(?:[^\s;@!}][^\n]*:|\}|define )/m.test(text)) return;
    addresses.clear();
    block = null;
    if (/^define /m.test(text)) count = 0;
  };
  const blockLines = (name: string): string =>
    `  ${name}.at = call ptr @llvm.threadlocal.address.p0(ptr ${BLOCK})\n  ${name} = load ptr, ptr ${name}.at, !invariant.load !{}\n`;
  const addressLine = (name: string, symbol: string, from: string): string =>
    `  ${name} = getelementptr inbounds i8, ptr ${from}, i64 ${symbol.startsWith("sc_js_ic_") ? -(Number(symbol.slice(9)) + 1) * PROPERTY_CACHE : `@slot.${symbol}`}\n`;
  return parts.map((part) => {
    if (!part.includes("@sc_")) { pass(part); return part; }
    const edits: { at: number; end: number; text: string }[] = [];
    let passed = 0;
    SITE.lastIndex = 0;
    for (let match = SITE.exec(part); match !== null; match = SITE.exec(part)) {
      const symbol = match[1]!;
      if (!held.holds(symbol)) continue;
      const line = part.lastIndexOf("\n", match.index) + 1, before = part.slice(line, match.index);
      // A comment, or a definition's own line: LLVM names what is missing if it was neither.
      if (!before.startsWith("  ") || before.includes(" ; ")) continue;
      if (line > passed) { pass(part.slice(passed, line)); passed = line; }
      const head = FIELD_HEAD.exec(before), tail = head ? FIELD_TAIL.exec(part.slice(SITE.lastIndex, SITE.lastIndex + 80)) : null;
      if (before.includes(" = phi ")) {
        // Its value has to exist before the branch here: made at the function's start.
        const define = part.startsWith("define ", part.lastIndexOf("\ndefine ", line) + 1) ? part.lastIndexOf("\ndefine ", line) + 1 : -1;
        if (define < 0 || head) throw new InternalCompilerError(`llvm emitter bug: a thread's variable in "${before}"`);
        let start = part.indexOf("\n", define) + 1;
        if (/^[\w.$-]+:/.test(part.slice(start, start + 200))) start = part.indexOf("\n", start) + 1;
        const name = `%tc.${count++}`;
        edits.push({ at: start, end: start, text: blockLines(`${name}.block`) + addressLine(name, symbol, `${name}.block`) },
          { at: match.index, end: SITE.lastIndex, text: name });
        continue;
      }
      if (CONSTANT.test(before) && !tail) throw new InternalCompilerError(`llvm emitter bug: a thread's variable in the constant "${before}"`);
      let made = "", address = addresses.get(symbol);
      if (address === undefined) {
        if (block === null) {
          block = `%tc.block${count}`;
          made += blockLines(block);
        }
        address = `%tc.${count++}`;
        addresses.set(symbol, address);
        made += addressLine(address, symbol, block);
      }
      if (head) {
        const field = `%tc.${count++}`;
        made += `  ${field} = getelementptr inbounds ${head[1]!}, ptr ${address}${tail![1]!}\n`;
        edits.push({ at: line, end: line, text: made }, { at: match.index - head[0].length, end: SITE.lastIndex + tail![0].length, text: field });
      } else edits.push({ at: line, end: line, text: made }, { at: match.index, end: SITE.lastIndex, text: address });
    }
    pass(passed === 0 ? part : part.slice(passed));
    if (edits.length === 0) return part;
    const out: string[] = [];
    let copied = 0;
    // Stable: two insertions at one place stay in the order they were made.
    for (const edit of edits.sort((a, b) => a.at - b.at)) {
      out.push(part.slice(copied, edit.at), edit.text);
      copied = edit.end;
    }
    out.push(part.slice(copied));
    return out.join("");
  });
}

const SLOT = /@slot\.([\w$]+)/g;

/** `parts` with every slot's number in its place, and the definitions the entry makes the block from. */
export function layOutBlock(host: LlvmEmitterContext, held: ThreadBlock, parts: readonly string[], propertyCaches: number): string[] {
  const uses = new Map<string, number>();
  for (const part of parts)
    if (part.includes("@slot.")) for (const match of part.matchAll(SLOT)) uses.set(match[1]!, (uses.get(match[1]!) ?? 0) + 1);
  const at = new Map<string, number>();
  const rank = (symbol: string): number => {
    const bytes = held.bytes(symbol);
    return symbol.startsWith("sc_g_") ? (bytes < 8 ? bytes : 8) : bytes === READ_CACHE ? 9 : bytes === CLASS_OBJECT ? 10 : 11;
  };
  let size = 0;
  for (const [symbol] of [...uses].sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) {
    const bytes = held.bytes(symbol), align = Math.min(bytes, 8);
    size = Math.ceil(size / align) * align;
    at.set(symbol, size);
    size += bytes;
  }
  const resolved = parts.map((part) => part.includes("@slot.") ? part.replace(SLOT, (_, symbol: string) => String(at.get(symbol)!)) : part);
  const image = [...at.keys()], first = (list: readonly string[]): number => (list.length === 0 ? 0 : at.get(list[0]!)!);
  const values = image.filter((s) => s.startsWith("sc_fc_")), classes = image.filter((s) => s.startsWith("sc_co_"));
  const releases = [...held.releases].filter(([symbol]) => at.has(symbol));
  const table = (name: string, row: string, rows: string[]): string =>
    `@${IMAGE}_${name} = internal constant [${rows.length} x ${row}] [${rows.map((r) => `${row} ${r}`).join(", ")}], align 4`;
  const ref = (name: string, target: string | null): string => tableRef(host, `${IMAGE}_${name}`, target);
  const described = <T>(map: ReadonlyMap<string, T>, symbol: string): T => {
    const found = map.get(symbol);
    if (found === undefined) throw new InternalCompilerError(`llvm emitter bug: ${symbol} is used and never defined`);
    return found;
  };
  return [
    ...resolved,
    table("values", "{ i32, i32, i32 }", values.map((symbol) => {
      const v = described(held.functionValues, symbol);
      return `{ ${ref("values", v.call)}, ${ref("values", v.lending)}, i32 ${v.kind} }`;
    })),
    table("classes", "{ i32, i32, i32, i32, i32, i32, i32 }", classes.map((symbol) => {
      const c = described(held.classObjects, symbol);
      return `{ ${ref("classes", c.ctor)}, ${ref("classes", c.name)}, ${ref("classes", c.baseName)}, i32 ${c.pre}, i32 ${c.post}, i32 ${c.length}, i32 ${c.ownStatics ? 1 : 0} }`;
    })),
    table("releases", "{ i32, i32 }", releases.map(([symbol, release]) => `{ i32 ${at.get(symbol)!}, ${ref("releases", release)} }`)),
    `@${IMAGE} = internal constant { i64, i64, ptr, ptr, ptr, i32, i32, i32, i32, i32 } { i64 ${propertyCaches * PROPERTY_CACHE}, i64 ${size}, ptr @${IMAGE}_values, ptr @${IMAGE}_classes, ptr @${IMAGE}_releases, i32 ${first(values)}, i32 ${values.length}, i32 ${first(classes)}, i32 ${classes.length}, i32 ${releases.length} }`,
  ];
}
