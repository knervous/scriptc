/* Splitting a finished module into the code a recorded run reached and the code it did not (experimentalColdSplit).
 *
 * Most of what a compiled-in library brings never runs on a given page: three.js's benchmark scene calls 3,158 of its
 * 18,894 functions. The split leaves those in the first module and moves the rest into one or more others (parts), which
 * the page loads after it has started.
 *
 * The recording only decides where a function goes, never what the program does. A function of a part that the first module
 * or another part can still reach (a direct call, a table slot, a reference, an export) keeps a stub of its type in each
 * module that reaches it. The stub calls the host's `split.load<part>` when its part has not arrived, which loads it on the
 * spot, and then tail-calls the function through the table all the modules share. So a stale recording costs time, not
 * correctness.
 *
 * Two modules that take a reference to one function hold two function objects. WebAssembly has no way to tell, JavaScript
 * has: a module that hands function references to its outside (handsOutFunctions) keeps every stub in the first module,
 * and is not split where a part and the first module would each hold one.
 *
 * This works on the binary's own bytes: a function body is copied with its function, global and table indexes renumbered,
 * and nothing is optimized again. Every module carries the types it names, each with its whole recursion group and what that
 * names: a type is the same type in two modules when its group has the same shape in both, so they agree on the types they
 * share. State is
 * the first module's: a global, table, memory or tag that two modules use is exported by it and imported by the others. A
 * global only one part's functions use moves there with its initializer (initializers have no side effects), and so does
 * an import of the compiler's host. Other function imports (a linked module's, a library's) all stay in the first module as
 * well, so an environment that supplies what the module imports still finds the whole list there. The host (split-host.ts)
 * serves every module's imports and does the loading.
 *
 * The input may be a linked piece with an imported memory, and it may have been processed after the compiler wrote it, its
 * names dropped included: `names` then gives them (functionNames of the bytes before).
 *
 * No Node imports. */

export const SPLIT_SECTION = "scriptc.split";
/** A part's custom section: its build and its number, as `<id> <part>`. */
export const PART_SECTION = "scriptc.split.part";
/** What the record says. The second: parts have stubs of their own, for which the host gives them loaders too. */
export const SPLIT_SCHEMA = "scriptw-split/2", OWN_STUBS_SCHEMA = "scriptw-split/3";
export const RAN_SCHEMA = "scriptw-ran/1";
/** The import module of the split's own imports: `load<part>` and `ready<part>` for each part, and the table `cold`. */
export const SPLIT_MODULE = "split";
/** The most bytes a part may have. Chrome refuses to compile or instantiate a larger module synchronously on a page's main
 * thread, so a call that cannot wait for it would fail: what is larger is split into several parts. */
export const MAX_PART_BYTES = 1 << 23;
/** The import module a part takes the first module's exports from, and the prefix those exports carry. */
export const PRIMARY_MODULE = "first", PRIMARY_PREFIX = "~";
/** The first module's export of the whole module's start function, which the host calls once the module is instantiated: a
 * start function run by the engine could call into a part before the host has the exports a part is linked with. */
export const START_EXPORT = "~start";
/** A recording module's export: whether function `i` (an index into the module's functions) ran. */
export const RAN_EXPORT = "~ran";
/** Its other export: the number its first own function has in the name section (a global). */
export const RAN_BASE = "~base";

/** What the first module says about its parts (custom section scriptc.split, JSON). */
export interface SplitRecord {
  schema: string;
  /** The build, which each part names too: a part of another build has other functions under the same numbers. */
  id: string;
  /** Each part's file name, beside the first module. */
  parts: string[];
  /** Entries of the shared table. */
  slots: number;
  /** Host imports only the parts name, which the host resolves with the first module's. */
  imports: [string, string][];
}
/** A recording: the functions that ran, by their names in the module. */
export interface RanProfile { schema: string; functions: string[] }
export interface SplitReport {
  first: { functions: number; stubs: number; bytes: number };
  parts: { file: string; functions: number; stubs: number; bytes: number }[];
  /** Recorded names the module does not have (the program changed since the recording). */
  stale: number;
  /** What the parts take from the first module. */
  shared: { functions: number; globals: number; tables: number };
}
export interface SplitOptions {
  /** The part's file name, which the first module records. `part` counts from 0; `bytes` are the part's (for a name made
   * from its content). */
  file: (part: number, bytes: Uint8Array) => string;
  /** What a build makes of a part before it is named and measured: the part it returns has to link as the given one does. */
  finishPart?: (part: number, bytes: Uint8Array) => Uint8Array;
  /** Keep the modules' name sections. */
  keepNames?: boolean;
  /** The functions' names by index, for a binary that no longer carries them (functionNames of an earlier stage). */
  names?: ReadonlyMap<number, string>;
  /** The most bytes of a part (MAX_PART_BYTES). A module that only runs in workers can have larger ones. */
  maxPartBytes?: number;
  /** Make at least this many parts (1). */
  minParts?: number;
  /** Give every module the whole type section, as before each got the types it names (SCRIPTC_SPLIT_ALL_TYPES=1 in a build). */
  allTypes?: boolean;
  /** Keep the stubs for calls from one part into another in the first module, as before each part had its own
   * (SCRIPTC_SPLIT_FIRST_STUBS=1 in a build). */
  firstStubs?: boolean;
  /** Recordings of what a visit runs after `ran`, in the order it gets there: what each one adds is a part (or several) of
   * its own, before the parts that hold the rest. The host loads the parts in that order. */
  then?: readonly RanProfile[];
}

/** A construct the split does not handle: the caller keeps the module whole. */
export class SplitUnsupportedError extends Error {}
const refuse = (what: string): never => { throw new SplitUnsupportedError(`the module cannot be split: ${what}`); };

class Reader {
  constructor(readonly b: Uint8Array, public p = 0, readonly end = b.length) {}
  byte(): number { return this.b[this.p++]!; }
  u32(): number { let r = 0, s = 0, x: number; do { x = this.b[this.p++]!; r += (x & 127) * 2 ** s; s += 7; } while (x & 128); return r; }
  /** Skips a LEB128 number of any width. */
  leb(): void { while (this.b[this.p++]! & 128); }
  /** A heap or block type's signed number: its value when it is a type index, else negative. */
  s33(): number { let r = 0, s = 0, x: number; do { x = this.b[this.p++]!; r += (x & 127) * 2 ** s; s += 7; } while (x & 128); return x & 64 ? r - 2 ** s : r; }
  text(): string { const n = this.u32(), t = new TextDecoder().decode(this.b.subarray(this.p, this.p + n)); this.p += n; return t; }
  valtype(): void { const t = this.byte(); if (t === 0x63 || t === 0x64) this.leb(); else if (t < 0x65 && t !== 0x40) refuse(`value type 0x${t.toString(16)}`); }
  storage(): void { const t = this.b[this.p]!; if (t === 0x78 || t === 0x77) this.p++; else this.valtype(); }
}

class Writer {
  b = new Uint8Array(1 << 16); n = 0;
  private room(k: number): void { if (this.n + k > this.b.length) { const g = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); g.set(this.b.subarray(0, this.n)); this.b = g; } }
  byte(...xs: number[]): this { this.room(xs.length); for (const x of xs) this.b[this.n++] = x; return this; }
  bytes(x: Uint8Array): this { this.room(x.length); this.b.set(x, this.n); this.n += x.length; return this; }
  u32(v: number): this { this.room(5); while (v > 127) { this.b[this.n++] = (v % 128) | 128; v = Math.floor(v / 128); } this.b[this.n++] = v; return this; }
  i32(v: number): this { this.room(5); for (;;) { const x = v & 127; v >>= 7; if ((v === 0 && !(x & 64)) || (v === -1 && x & 64)) { this.b[this.n++] = x; return this; } this.b[this.n++] = x | 128; } }
  text(t: string): this { const x = new TextEncoder().encode(t); return this.u32(x.length).bytes(x); }
  done(): Uint8Array { return this.b.subarray(0, this.n); }
}

/** `ref`: a function that is not called but taken as a value (ref.func). */
type Space = "func" | "ref" | "table" | "global" | "tag" | "elem" | "data" | "memory" | "type";
/** Called for each index an instruction names; answers the index to write. */
type Visit = (space: Space, index: number) => number;

/** Reads types and instructions at `r`, passing every index to `visit`. With `w`, `copy` writes what was read since the last
 * index, and each index goes out renumbered. */
class Walk {
  private from: number;
  constructor(readonly r: Reader, readonly visit: Visit, readonly w?: Writer) { this.from = r.p; }
  copy(to = this.r.p): void { if (this.w) { this.w.bytes(this.r.b.subarray(this.from, to)); this.from = this.r.p; } }
  index(space: Space): void { const at = this.r.p, to = this.visit(space, this.r.u32()); if (this.w) { this.copy(at); this.w.u32(to); } }
  /** A heap type, or the function type of a block: a signed number, which is a type's index unless it is negative. */
  heap(): void {
    const at = this.r.p, i = this.r.s33();
    if (i < 0) { if (this.r.p !== at + 1 || this.r.b[at] === 0x65 || this.r.b[at] === 0x62) refuse(`heap type 0x${this.r.b[at]!.toString(16)}`); return; }
    const to = this.visit("type", i);
    if (this.w) { this.copy(at); this.w.i32(to); }
  }
  value(): void { const t = this.r.byte(); if (t === 0x63 || t === 0x64) this.heap(); else if (t < 0x65 && t !== 0x40) refuse(`value type 0x${t.toString(16)}`); }
  block(): void { const t = this.r.b[this.r.p]!; if (t === 0x63 || t === 0x64) this.value(); else this.heap(); }
  storage(): void { const t = this.r.b[this.r.p]!; if (t === 0x78 || t === 0x77) this.r.p++; else this.value(); }
  /** A recursion group of the type section. */
  group(): void {
    const { r } = this;
    let members = 1;
    if (r.b[r.p] === 0x4e) { r.p++; members = r.u32(); }
    for (; members > 0; members--) {
      let t = r.byte();
      if (t === 0x50 || t === 0x4f) { for (let s = r.u32(); s > 0; s--) this.index("type"); t = r.byte(); }
      if (t === 0x60) for (let side = 0; side < 2; side++) for (let s = r.u32(); s > 0; s--) this.value();
      else if (t === 0x5f) for (let s = r.u32(); s > 0; s--) { this.storage(); r.p++; }
      else if (t === 0x5e) { this.storage(); r.p++; }
      else refuse(`type constructor 0x${t.toString(16)}`);
    }
  }
  /** A body's local declarations. */
  locals(): void { for (let n = this.r.u32(); n > 0; n--) { this.r.leb(); this.value(); } }
}

/** Reads the expression at `r` up to its own `end`, passing every index to `visit`. With `w`, writes it renumbered. */
function expression(r: Reader, visit: Visit, w?: Writer): void {
  let depth = 0;
  const walk = new Walk(r, visit, w), index = (space: Space): void => walk.index(space);
  const memarg = (): void => { const align = r.u32(); if (align & 64) refuse("several memories"); r.leb(); index0(); };
  const index0 = (): void => { visit("memory", 0); };
  const memory = (): void => { if (r.u32() !== 0) refuse("several memories"); index0(); };
  for (;;) {
    const op = r.byte();
    switch (op) {
      case 0x0b: if (depth-- === 0) { walk.copy(); return; } break;
      case 0x02: case 0x03: case 0x04: case 0x06: depth++; walk.block(); break;
      case 0x1f: {
        depth++; walk.block();
        for (let n = r.u32(); n > 0; n--) { const kind = r.byte(); if (kind < 2) index("tag"); else if (kind > 3) refuse(`catch clause ${kind}`); r.leb(); }
        break;
      }
      case 0x07: case 0x08: index("tag"); break;
      case 0x18: depth--; r.leb(); break;
      case 0x09: case 0x0c: case 0x0d: case 0x20: case 0x21: case 0x22: case 0xd5: case 0xd6: case 0x41: case 0x42: r.leb(); break;
      case 0x14: case 0x15: index("type"); break;
      case 0xd0: walk.heap(); break;
      case 0x0e: for (let n = r.u32() + 1; n > 0; n--) r.leb(); break;
      case 0x10: case 0x12: index("func"); break;
      case 0xd2: index("ref"); break;
      case 0x11: case 0x13: index("type"); index("table"); break;
      case 0x1c: for (let n = r.u32(); n > 0; n--) walk.value(); break;
      case 0x23: case 0x24: index("global"); break;
      case 0x25: case 0x26: index("table"); break;
      case 0x3f: case 0x40: memory(); break;
      case 0x43: r.p += 4; break;
      case 0x44: r.p += 8; break;
      case 0x00: case 0x01: case 0x05: case 0x0a: case 0x0f: case 0x19: case 0x1a: case 0x1b: case 0xd1: case 0xd3: case 0xd4: break;
      case 0xfb: {
        const sub = r.u32();
        if (sub <= 1 || sub === 6 || sub === 7 || (sub >= 11 && sub <= 14) || sub === 16) index("type");
        else if (sub >= 20 && sub <= 23) walk.heap();
        else if (sub <= 5 || sub === 8) { index("type"); r.leb(); }
        else if (sub === 17) { index("type"); index("type"); }
        else if (sub === 9 || sub === 18) { index("type"); index("data"); }
        else if (sub === 10 || sub === 19) { index("type"); index("elem"); }
        else if (sub === 24 || sub === 25) { r.byte(); r.leb(); walk.heap(); walk.heap(); }
        else if (sub !== 15 && !(sub >= 26 && sub <= 30)) refuse(`instruction 0xfb ${sub}`);
        break;
      }
      case 0xfc: {
        const sub = r.u32();
        if (sub === 8) { index("data"); memory(); }
        else if (sub === 9) index("data");
        else if (sub === 10) { memory(); memory(); }
        else if (sub === 11) memory();
        else if (sub === 12) { index("elem"); index("table"); }
        else if (sub === 13) index("elem");
        else if (sub === 14) { index("table"); index("table"); }
        else if (sub >= 15 && sub <= 17) index("table");
        else if (sub > 7) refuse(`instruction 0xfc ${sub}`);
        break;
      }
      case 0xfd: {
        const sub = r.u32();
        if (sub <= 11 || sub === 92 || sub === 93) memarg();
        else if (sub === 12 || sub === 13) r.p += 16;
        else if (sub >= 21 && sub <= 34) r.p++;
        else if (sub >= 84 && sub <= 91) { memarg(); r.p++; }
        else if (sub > 0x113) refuse(`instruction 0xfd ${sub}`);
        break;
      }
      case 0xfe: { const sub = r.u32(); if (sub === 3) r.p++; else if (sub <= 2 || (sub >= 0x10 && sub <= 0x4e)) memarg(); else refuse(`instruction 0xfe ${sub}`); break; }
      default:
        if (op >= 0x28 && op <= 0x3e) memarg();
        else if (op < 0x45 || op > 0xc4) refuse(`instruction 0x${op.toString(16)}`);
    }
  }
}

interface Import { module: string; name: string; kind: number; type: Uint8Array; index: number }
interface Segment { flags: number; table: number; offset: Uint8Array | null; kind: Uint8Array; funcs: number[] | null; exprs: Uint8Array[] | null }
interface Parsed {
  sections: { id: number; start: number; end: number; name?: string }[];
  /** Per type index, a function type's parameter count, else -1. */
  params: number[];
  /** The recursion groups: their bytes, and their first type's index and number of types. */
  typeGroups: { bytes: Uint8Array; first: number; count: number }[];
  imports: Import[];
  /** Imported entries of each index space. */
  imported: { func: number; table: number; memory: number; global: number; tag: number };
  /** Type index per function, imported ones first. */
  funcTypes: number[];
  tables: Uint8Array[]; memories: Uint8Array[]; tags: Uint8Array[];
  globals: { type: Uint8Array; init: Uint8Array }[];
  exports: { name: string; kind: number; index: number }[];
  start: number | null;
  elements: Segment[];
  bodies: Uint8Array[];
  data: { passive: boolean; bytes: Uint8Array }[];
  names: Map<number, string>;
}

function parse(b: Uint8Array): Parsed {
  const m: Parsed = { sections: [], params: [], typeGroups: [], imports: [], imported: { func: 0, table: 0, memory: 0, global: 0, tag: 0 }, funcTypes: [], tables: [],
    memories: [], tags: [], globals: [], exports: [], start: null, elements: [], bodies: [], data: [], names: new Map() };
  const keep: Visit = (_, i) => i;
  const expr = (r: Reader): Uint8Array => { const at = r.p; expression(r, keep); return b.subarray(at, r.p); };
  const slice = (r: Reader, f: () => void): Uint8Array => { const at = r.p; f(); return b.subarray(at, r.p); };
  const limits = (r: Reader): void => { const flags = r.byte(); r.leb(); if (flags & 1) r.leb(); if (flags & 8) refuse("a custom page size"); };
  const top = new Reader(b, 8);
  while (top.p < b.length) {
    const id = top.byte(), n = top.u32(), start = top.p, end = start + n, r = new Reader(b, start, end);
    const section: Parsed["sections"][number] = { id, start, end };
    m.sections.push(section);
    top.p = end;
    if (id === 0) {
      section.name = r.text();
      if (section.name === "name") while (r.p < end) {
        const kind = r.byte(), size = r.u32(), to = r.p + size;
        if (kind === 1) for (let k = r.u32(); k > 0; k--) { const i = r.u32(); m.names.set(i, r.text()); }
        r.p = to;
      }
      continue;
    }
    if (id === 8) { m.start = r.u32(); continue; }
    if (id === 12) continue;
    const count = r.u32();
    for (let k = 0; k < count; k++) switch (id) {
      case 1: {
        const sub = (): void => {
          let t = r.byte();
          if (t === 0x50 || t === 0x4f) { for (let s = r.u32(); s > 0; s--) r.leb(); t = r.byte(); }
          if (t === 0x60) { const params = r.u32(); for (let s = 0; s < params; s++) r.valtype(); for (let s = r.u32(); s > 0; s--) r.valtype(); m.params.push(params); }
          else if (t === 0x5f) { for (let s = r.u32(); s > 0; s--) { r.storage(); r.p++; } m.params.push(-1); }
          else if (t === 0x5e) { r.storage(); r.p++; m.params.push(-1); }
          else refuse(`type constructor 0x${t.toString(16)}`);
        };
        const at = r.p, before = m.params.length;
        if (b[r.p] === 0x4e) { r.p++; for (let s = r.u32(); s > 0; s--) sub(); } else sub();
        m.typeGroups.push({ bytes: b.subarray(at, r.p), first: before, count: m.params.length - before });
        break;
      }
      case 2: {
        const module = r.text(), name = r.text(), kind = r.byte(), at = r.p;
        let index = 0;
        if (kind === 0) { index = m.imported.func++; m.funcTypes.push(new Reader(b, at).u32()); r.leb(); }
        else if (kind === 1) { index = m.imported.table++; r.valtype(); limits(r); }
        else if (kind === 2) { index = m.imported.memory++; limits(r); }
        else if (kind === 3) { index = m.imported.global++; r.valtype(); r.p++; }
        else if (kind === 4) { index = m.imported.tag++; r.p++; r.leb(); }
        else refuse(`import kind ${kind}`);
        m.imports.push({ module, name, kind, type: b.subarray(at, r.p), index });
        break;
      }
      case 3: m.funcTypes.push(r.u32()); break;
      case 4: m.tables.push(slice(r, () => { if (b[r.p] === 0x40) refuse("a table with an initializer"); r.valtype(); limits(r); })); break;
      case 5: m.memories.push(slice(r, () => limits(r))); break;
      case 6: { const type = slice(r, () => { r.valtype(); r.p++; }); m.globals.push({ type, init: expr(r) }); break; }
      case 7: { const name = r.text(), kind = r.byte(); m.exports.push({ name, kind, index: r.u32() }); break; }
      case 9: {
        const flags = r.u32(), s: Segment = { flags, table: 0, offset: null, kind: new Uint8Array(), funcs: null, exprs: null };
        if (!(flags & 1)) { if (flags & 2) s.table = r.u32(); s.offset = expr(r); }
        if (flags & 3) s.kind = slice(r, () => { if (flags & 4) r.valtype(); else r.p++; });
        const items = r.u32();
        if (flags & 4) { s.exprs = []; for (let i = 0; i < items; i++) s.exprs.push(expr(r)); }
        else { s.funcs = []; for (let i = 0; i < items; i++) s.funcs.push(r.u32()); }
        m.elements.push(s);
        break;
      }
      case 10: { const size = r.u32(); m.bodies.push(b.subarray(r.p, r.p + size)); r.p += size; break; }
      case 11: {
        const at = r.p, flags = r.u32();
        if (flags === 0) expr(r); else if (flags !== 1) refuse("several memories");
        const size = r.u32(); r.p += size;
        m.data.push({ passive: flags === 1, bytes: b.subarray(at, r.p) });
        break;
      }
      case 13: m.tags.push(slice(r, () => { r.p++; r.leb(); })); break;
      default: refuse(`section ${id}`);
    }
    if (r.p !== end) refuse(`section ${id} does not end where it says`);
  }
  return m;
}

/** A body's local declarations and its instructions. */
function bodyParts(body: Uint8Array): { locals: Uint8Array; at: number } {
  const r = new Reader(body);
  for (let n = r.u32(); n > 0; n--) { r.leb(); r.valtype(); }
  return { locals: body.subarray(0, r.p), at: r.p };
}
const HEADER = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0);
class ModuleWriter {
  readonly out = new Writer().bytes(HEADER);
  section(id: number, count: number, fill: (w: Writer) => void): void { if (!count) return; const w = new Writer().u32(count); fill(w); this.raw(id, w.done()); }
  raw(id: number, bytes: Uint8Array): void { this.out.byte(id).u32(bytes.length).bytes(bytes); }
  custom(name: string, bytes: Uint8Array): void { this.raw(0, new Writer().text(name).bytes(bytes).done()); }
}
const namesSection = (names: [number, string][]): Uint8Array => {
  const map = new Writer().u32(names.length);
  for (const [i, n] of names.sort((a, b) => a[0] - b[0])) map.u32(i).text(n);
  return new Writer().byte(1).u32(map.n).bytes(map.done()).done();
};

/** The module with a mark at the start of every function: its export RAN_EXPORT answers whether a function ran. Nothing is
 * renumbered (what is added goes last), so the names it keeps are the ones splitModule matches. */
export function recordingModule(binary: Uint8Array): Uint8Array {
  const m = parse(binary), out = new ModuleWriter();
  if (!m.names.size) refuse("it has no function names");
  const marks = m.params.length, query = marks + 1, flags = m.imported.global + m.globals.length;
  const counted = new Map(m.sections.map((s) => [s.id, s]));
  for (const need of [1, 3, 6, 7, 10]) if (!counted.has(need)) refuse(`it has no section ${need}`);
  for (const s of m.sections) {
    const r = new Reader(binary, s.start, s.end);
    if (s.id === 0 || ![1, 3, 6, 7, 10].includes(s.id)) { out.raw(s.id, binary.subarray(s.start, s.end)); continue; }
    const count = r.u32(), rest = binary.subarray(r.p, s.end);
    if (s.id === 1) out.section(1, count + 2, (w) => w.bytes(rest).byte(0x5e, 0x78, 1).byte(0x60, 1, 0x7f, 1, 0x7f));
    else if (s.id === 3) out.section(3, count + 1, (w) => w.bytes(rest).u32(query));
    else if (s.id === 6) out.section(6, count + 2, (w) => w.bytes(rest).byte(0x64).i32(marks).byte(0, 0x41).i32(m.bodies.length).byte(0xfb, 7).u32(marks).byte(0x0b).byte(0x7f, 0, 0x41).i32(m.imported.func).byte(0x0b));
    else if (s.id === 7) out.section(7, count + 2, (w) => w.bytes(rest).text(RAN_EXPORT).byte(0).u32(m.funcTypes.length).text(RAN_BASE).byte(3).u32(flags + 1));
    else out.section(10, count + 1, (w) => {
      m.bodies.forEach((body, i) => {
        const { locals, at } = bodyParts(body);
        const mark = new Writer().byte(0x23).u32(flags).byte(0x41).i32(i).byte(0x41, 1, 0xfb, 14).u32(marks).done();
        w.u32(body.length + mark.length).bytes(locals).bytes(mark).bytes(body.subarray(at));
      });
      const q = new Writer().byte(0, 0x23).u32(flags).byte(0x20, 0, 0xfb, 13).u32(marks).byte(0x0b).done();
      w.u32(q.length).bytes(q);
    });
  }
  return new Uint8Array(out.out.done());
}

/** The recording of a run of recordingModule's output (`binary`), whose export RAN_EXPORT is `ran`: a page passes its own
 * instance's export, a runner the answers it collected. */
export function recordedFunctions(binary: Uint8Array, ran: (i: number) => unknown): RanProfile {
  const m = parse(binary), functions: string[] = [];
  // The last function is the recording's own.
  for (let i = 0; i < m.bodies.length - 1; i++) if (ran(i)) { const name = m.names.get(m.imported.func + i); if (name !== undefined) functions.push(name); }
  return { schema: RAN_SCHEMA, functions };
}

/** The functions' names by index, imported ones included. */
export function functionNames(binary: Uint8Array): Map<number, string> { return parse(binary).names; }

/** Several recordings of one program as one: what any of them ran. */
export function mergeRecordings(recordings: readonly RanProfile[]): RanProfile {
  for (const r of recordings) if (r.schema !== RAN_SCHEMA || !Array.isArray(r.functions)) throw new Error(`not a recording of the functions that ran (${RAN_SCHEMA})`);
  return { schema: RAN_SCHEMA, functions: [...new Set(recordings.flatMap((r) => r.functions))] };
}

/** The recording a running recording module holds, from what an instance and its module offer: its exports and its name
 * section. Null for any other module. */
export function recordingOf(exports: Record<string, unknown>, nameSection: Uint8Array | undefined): RanProfile | null {
  const ran = exports[RAN_EXPORT] as ((i: number) => number) | undefined;
  if (typeof ran !== "function" || nameSection === undefined) return null;
  const base = (exports[RAN_BASE] as { value: number }).value, functions: string[] = [], r = new Reader(nameSection);
  while (r.p < nameSection.length) {
    const kind = r.byte(), size = r.u32(), to = r.p + size;
    if (kind === 1) for (let k = r.u32(); k > 0; k--) { const i = r.u32(), name = r.text(); if (i >= base && ran(i - base)) functions.push(name); }
    r.p = to;
  }
  return { schema: RAN_SCHEMA, functions };
}

/** The module without its name section. */
export function withoutNames(binary: Uint8Array): Uint8Array {
  const out = new Writer().bytes(HEADER), r = new Reader(binary, 8);
  while (r.p < binary.length) {
    const from = r.p, id = r.byte(), size = r.u32(), end = r.p + size;
    if (id !== 0 || new Reader(binary, r.p).text() !== "name") out.bytes(binary.subarray(from, end));
    r.p = end;
  }
  return new Uint8Array(out.done());
}

/** Splits `binary` by `ran` into the module that runs first and its parts. */
export function splitModule(binary: Uint8Array, ran: RanProfile, opts: SplitOptions): { first: Uint8Array; parts: { file: string; bytes: Uint8Array }[]; report: SplitReport } {
  const m = parse(binary), names = opts.names ?? m.names, most = opts.maxPartBytes ?? MAX_PART_BYTES;
  if (!names.size) refuse("it has no function names");
  const steps = [ran, ...(opts.then ?? [])].map((r) => new Set(mergeRecordings([r]).functions));
  const small = smallFunctions(m, names, steps[0]!);
  // What each later recording adds, then what none names.
  const stages: number[][] = [...steps, null].map(() => []);
  m.bodies.forEach((_, i) => {
    const f = m.imported.func + i, name = names.get(f) ?? "", step = steps.findIndex((s) => s.has(name));
    if (step !== 0 && !small.has(f)) stages[step < 0 ? steps.length : step]!.push(f);
  });
  const groups = stages.slice(1).filter((g) => g.length > 0);
  if (!groups.length) groups.push([]);
  const counts = groups.map(() => 1);
  counts[counts.length - 1] = Math.max(1, (opts.minParts ?? 1) - groups.length + 1);
  for (;;) {
    const cut = groups.map((g, k) => inParts(m, g, counts[k]!)), made = divide(m, binary, names, ran, cut.flat(), opts);
    let at = 0, over = 0;
    cut.forEach((parts, k) => {
      const largest = Math.max(...made.parts.slice(at, at += parts.length).map((p) => p.bytes.length));
      if (largest <= most) return;
      over = Math.max(over, largest);
      // What every part repeats (types, imports) doesn't shrink with their number: a limit near it can't be met.
      const next = Math.max(counts[k]! + 1, Math.ceil(counts[k]! * largest / most));
      if (next > 64 || parts.length < counts[k]!) refuse(`one of its parts would be ${largest} bytes, and a page can load at most ${most} at once when a call needs it`);
      counts[k] = next;
    });
    if (!over) return made;
  }
}

/** The functions the recording doesn't name that are no larger than the stub each would leave, and use only what the first
 * module has anyway: they stay there. Many are called by the engine or the host at no fixed time (a finalizer's), so a
 * recording misses them easily. */
function smallFunctions(m: Parsed, names: ReadonlyMap<number, string>, reached: ReadonlySet<string>): Set<number> {
  const fi = m.imported.func, gi = m.imported.global, stays = new Set<number>(), funcs = new Set<number>(), globals = new Set<number>();
  const note: Visit = (space, i) => {
    if (space === "func" || space === "ref") funcs.add(i);
    else if (space === "global" && !globals.has(i)) { globals.add(i); if (i >= gi) expression(new Reader(m.globals[i - gi]!.init), note); }
    return i;
  };
  const scan = (f: number): void => { const body = m.bodies[f - fi]!; expression(new Reader(body, bodyParts(body).at), note); };
  const has = (f: number): boolean => f < fi ? funcs.has(f) : stays.has(f) || reached.has(names.get(f) ?? "");
  m.bodies.forEach((_, i) => { if (reached.has(names.get(fi + i) ?? "")) scan(fi + i); });
  let left = m.bodies.flatMap((body, i) => (body.length <= STUB_BYTES + 2 * m.params[m.funcTypes[fi + i]!]! && !reached.has(names.get(fi + i) ?? "") ? [fi + i] : []));
  for (let before = -1; before !== left.length;) {
    before = left.length;
    left = left.filter((f) => {
      const body = m.bodies[f - fi]!;
      let ready = true;
      expression(new Reader(body, bodyParts(body).at), (space, i) => {
        if (space === "func" || space === "ref" ? !has(i) : space === "global" ? !globals.has(i) : space === "elem" || space === "data" || (space === "table" && i >= 0)) ready = false;
        return i;
      });
      if (ready) stays.add(f);
      return !ready;
    });
  }
  return stays;
}
/** About what a stub without parameters takes, its entry in the element segment and the part's included. */
const STUB_BYTES = 20;

/** `functions` in at most `count` runs of about the same size. The order is the module's, where a source file's functions
 * are neighbours. */
function inParts(m: Parsed, functions: number[], count: number): number[][] {
  const parts: number[][] = [[]], size = (f: number): number => m.bodies[f - m.imported.func]!.length, weight = functions.reduce((n, f) => n + size(f), 0);
  let at = 0;
  for (const f of functions) {
    if (at >= weight / count * parts.length && parts.length < count) parts.push([]);
    parts[parts.length - 1]!.push(f);
    at += size(f);
  }
  return parts;
}

/** A build's identity: two 32-bit hashes of its bytes and of the functions each part got, in base 36, always as long. */
function identity(b: Uint8Array, groups: readonly number[][]): string {
  let x = 0x811c9dc5, y = 0x9e3779b9;
  const mix = (v: number): void => { x = Math.imul(x ^ v, 0x01000193); y = Math.imul(y ^ v, 0x5bd1e995) + (y >>> 13) | 0; };
  for (let i = 0; i < b.length; i++) mix(b[i]!);
  for (const g of groups) { mix(-1); for (const f of g) mix(f); }
  const word = (n: number): string => (n >>> 0).toString(36).padStart(7, "0");
  return `${word(x)}-${word(y)}`;
}

function divide(m: Parsed, binary: Uint8Array, fnNames: ReadonlyMap<number, string>, ran: RanProfile, groups: number[][], opts: SplitOptions): ReturnType<typeof splitModule> {
  const fi = m.imported.func, gi = m.imported.global, count = groups.length, id = identity(binary, groups);
  const partOf = new Map(groups.flatMap((g, k) => g.map((f) => [f, k] as const)));

  // What each module uses. The first: its functions, what is exported, the start function and the active segments. `held`: the
  // functions named outside of code, which ref.func may name without a declaration.
  type Uses = Record<Exclude<Space, "memory"> | "held", Set<number>> & { memory: boolean };
  const uses = (): Uses => ({ func: new Set(), ref: new Set(), held: new Set(), table: new Set(), global: new Set(), tag: new Set(), elem: new Set(), data: new Set(), type: new Set(), memory: false });
  const one = uses(), rest = groups.map(uses);
  const noting = (u: Uses): Visit => (space, i) => {
    if (space === "memory") u.memory = true; else u[space].add(i);
    if (space === "ref") u.func.add(i);
    return i;
  };
  const hold = (u: Uses, f: number): void => { u.func.add(f); u.held.add(f); };
  const constant = (u: Uses, bytes: Uint8Array, global: (g: number) => void): void => expression(new Reader(bytes), (space, i) => { if (space === "global") global(i); else if (space === "ref") hold(u, i); else if (space === "type") u.type.add(i); return i; });
  /** Adds what the initial values name of the globals `u` uses and makes. */
  const complete = (u: Uses, makes: (g: number) => boolean): void => {
    const work = [...u.global];
    for (let g; (g = work.pop()) !== undefined;) if (g >= gi && makes(g)) constant(u, m.globals[g - gi]!.init, (x) => { if (!u.global.has(x)) { u.global.add(x); work.push(x); } });
  };
  m.bodies.forEach((body, i) => { const k = partOf.get(fi + i), visit = noting(k === undefined ? one : rest[k]!), r = new Reader(body); new Walk(r, visit).locals(); expression(r, visit); });
  for (const e of m.exports) { if (e.kind === 0) hold(one, e.index); else if (e.kind === 1) one.table.add(e.index); else if (e.kind === 2) one.memory = true; else if (e.kind === 3) one.global.add(e.index); else one.tag.add(e.index); }
  if (m.start !== null) one.func.add(m.start);
  const active = m.elements.filter((s) => s.offset !== null);
  for (const s of active) { one.table.add(s.table); for (const x of [s.offset!, ...(s.exprs ?? [])]) constant(one, x, (g) => one.global.add(g)); s.funcs?.forEach((f) => hold(one, f)); }
  if (one.elem.size || rest.some((u) => u.elem.size)) refuse("it copies from element segments");
  if (m.data.some((d) => !d.passive)) one.memory = true;
  // Mutable state keeps one owner: a global of one part's alone moves there, and one that two modules use is the first's.
  complete(one, () => true);
  const owners = new Map<number, number>();
  for (const u of rest) { const all = { ...uses(), global: new Set(u.global) }; complete(all, () => true); for (const g of all.global) if (g >= gi) owners.set(g, (owners.get(g) ?? 0) + 1); }
  for (const [g, n] of owners) if (n > 1) one.global.add(g);
  complete(one, () => true);
  for (const u of rest) complete(u, (g) => !one.global.has(g));
  for (const u of rest) {
    // A passive data segment serves every module as a copy; data.drop would have to reach them all.
    if (u.data.size && u.memory) refuse("a part copies from data segments");
    // Every table, tag and memory is the first module's.
    for (const t of u.table) one.table.add(t);
    for (const t of u.tag) one.tag.add(t);
    if (u.memory) one.memory = true;
  }
  const isMoved = (g: number): boolean => g >= gi && !one.global.has(g) && owners.has(g);
  const shown = handsOutFunctions(m), firstStubs = opts.firstStubs || shown;
  // With every stub in the first module, that one and the function's own part can hold references to it.
  if (shown) rest.forEach((u, k) => { for (const f of [...u.ref, ...u.held]) if (partOf.get(f) === k && (one.ref.has(f) || one.held.has(f) || rest.some((v, j) => j !== k && (v.ref.has(f) || v.held.has(f))))) refuse(`function ${f} would be two objects to the JavaScript it hands function references to`); });
  // What a part calls that is not its own: another part's function through a stub of its own (`far`), and what the first
  // module has (`taken`): its functions, or with firstStubs its stubs.
  const foreign = rest.map((u, k) => [...u.func].filter((f) => f >= fi && partOf.get(f) !== k).sort((a, b) => a - b)), elsewhere = new Set(foreign.flat());
  const far = foreign.map((list) => list.filter((f) => !firstStubs && partOf.has(f))), taken = foreign.map((list) => list.filter((f) => firstStubs || !partOf.has(f)));
  const givenSet = new Set(taken.flat()), given = [...givenSet].sort((a, b) => a - b);

  // What a part hands out has neighbouring slots of the shared table.
  const stubs = groups.map((g) => g.filter((f) => one.func.has(f) || elsewhere.has(f)));
  const starts = stubs.map((_, k) => stubs.slice(0, k).reduce((n, s) => n + s.length, 0)), slots = stubs.reduce((n, s) => n + s.length, 0);
  const slotOf = new Map(stubs.flatMap((s, k) => s.map((f, i) => [f, starts[k]! + i] as const)));
  /** The body of a stub in a module where the loader of the function's part, that part's ready flag and the function's type
   * have these numbers. The shared table is table 0 of every module. */
  const stub = (f: number, load: number, ready: number, type: number): Uint8Array => {
    const s = new Writer().byte(0, 0x23).u32(ready).byte(0x45, 0x04, 0x40, 0x10).u32(load).byte(0x0b);
    for (let p = 0; p < m.params[funcType(f)]!; p++) s.byte(0x20).u32(p);
    return s.byte(0x41).i32(slotOf.get(f)!).byte(0x13).u32(type).byte(0, 0x0b).done();
  };

  // The first module's index spaces: the split's own imports come first, so a stub's bytes stay short.
  const used = (u: Uses, i: Import): boolean => i.kind === 0 ? u.func.has(i.index) : i.kind === 1 ? u.table.has(i.index) : i.kind === 2 ? u.memory : i.kind === 3 ? u.global.has(i.index) : u.tag.has(i.index);
  const ofHost = (i: Import): boolean => i.module === "host" || i.module.endsWith(":host") || i.module.startsWith("wasm:");
  const inFirst = (i: Import): boolean => used(one, i) || (i.kind === 0 && !ofHost(i) && rest.some((u) => used(u, i)));
  const imports1 = m.imports.filter(inFirst);
  const f1 = new Map<number, number>(), g1 = new Map<number, number>(), t1 = new Map<number, number>(), x1 = new Map<number, number>();
  const number = (map: Map<number, number>, from: number) => (i: number): void => { map.set(i, from + map.size); };
  const [nf, ng, nt, nx] = [number(f1, count), number(g1, count), number(t1, 1), number(x1, 0)];
  for (const i of imports1) if (i.kind === 0) nf(i.index); else if (i.kind === 1) nt(i.index); else if (i.kind === 3) ng(i.index); else if (i.kind === 4) nx(i.index);
  const kept = m.bodies.flatMap((_, i) => (!partOf.has(fi + i) || one.func.has(fi + i) || givenSet.has(fi + i) ? [fi + i] : []));
  kept.forEach(nf);
  const globals1 = m.globals.flatMap((_, i) => (one.global.has(gi + i) ? [gi + i] : []));
  globals1.forEach(ng);
  m.tables.forEach((_, i) => nt(m.imported.table + i));
  m.tags.forEach((_, i) => nx(m.imported.tag + i));
  const at = (map: Map<number, number>, i: number, what: string): number => map.get(i) ?? refuse(`${what} ${i} has no place`);
  const visitor = (f: Map<number, number>, g: Map<number, number>, t: Map<number, number>, x: Map<number, number>, y: Map<number, number>): Visit => (space, i) =>
    space === "type" ? at(y, i, "type") : space === "func" || space === "ref" ? at(f, i, "function") : space === "global" ? at(g, i, "global") : space === "table" ? at(t, i, "table") : space === "tag" ? at(x, i, "tag") : i;
  const renumber = (bytes: Uint8Array, visit: Visit): Uint8Array => { const w = new Writer(); expression(new Reader(bytes), visit, w); return w.done(); };
  const body = (bytes: Uint8Array, visit: Visit): Uint8Array => { const w = new Writer(), r = new Reader(bytes), locals = new Walk(r, visit, w); locals.locals(); locals.copy(); expression(r, visit, w); return w.done(); };
  /** What an import, a table, a global or a tag is declared as, by its import kind: its type, then limits or mutability. */
  const declared = (kind: number, bytes: Uint8Array, visit: Visit): Uint8Array => {
    const w = new Writer(), r = new Reader(bytes), walk = new Walk(r, visit, w);
    if (kind === 0) walk.index("type"); else if (kind === 4) { r.p++; walk.index("type"); } else if (kind !== 2) walk.value();
    r.p = bytes.length; walk.copy();
    return w.done();
  };
  /** The types a module names besides those in its code and initial values. */
  const typesOf = (u: Uses, functions: number[], imports: Import[], globals: number[], tables: Uint8Array[], tags: Uint8Array[]): ReturnType<typeof typeSection> => {
    const visit: Visit = (space, i) => { if (space === "type") u.type.add(i); return i; };
    for (const f of functions) u.type.add(funcType(f));
    for (const i of imports) declared(i.kind, i.type, visit);
    for (const g of globals) declared(3, m.globals[g - gi]!.type, visit);
    for (const t of tables) declared(1, t, visit);
    for (const t of tags) declared(4, t, visit);
    return typeSection(m, opts.allTypes ? null : u.type);
  };

  const sharedGlobals = [...new Set(rest.flatMap((u) => [...u.global]))].filter((g) => g >= gi && !isMoved(g)).sort((a, b) => a - b);
  const sharedTables = [...new Set(rest.flatMap((u) => [...u.table]))].sort((a, b) => a - b), sharedTags = [...new Set(rest.flatMap((u) => [...u.tag]))].sort((a, b) => a - b);
  const sharedMemory = rest.some((u) => u.memory);
  const funcType = (f: number): number => m.funcTypes[f]!;
  const tableType = (t: number): Uint8Array => t < m.imported.table ? m.imports.find((i) => i.kind === 1 && i.index === t)!.type : m.tables[t - m.imported.table]!;
  const tagType = (t: number): Uint8Array => t < m.imported.tag ? m.imports.find((i) => i.kind === 4 && i.index === t)!.type : m.tags[t - m.imported.tag]!;
  const memoryType = (): Uint8Array => m.memories[0] ?? m.imports.find((i) => i.kind === 2)?.type ?? refuse("a memory it does not declare");
  // The first module's exports for the parts, by what they were numbered in the whole module.
  const short = (kind: string, i: number): string => PRIMARY_PREFIX + kind + i.toString(36);
  /** The split's own imports: the loaders and flags of the parts `loads`, and the shared table. */
  const splitImports = (w: Writer, loads: number[], type: number): void => {
    for (const k of loads) w.text(SPLIT_MODULE).text(`load${k}`).byte(0).u32(type).text(SPLIT_MODULE).text(`ready${k}`).byte(3, 0x7f, 1);
    w.text(SPLIT_MODULE).text("cold").byte(1, 0x70, 1).u32(slots).u32(slots);
  };
  const named = (map: Map<number, number>, list: number[]): [number, string][] => list.flatMap((f) => fnNames.has(f) ? [[map.get(f)!, fnNames.get(f)!] as [number, string]] : []);
  const declareRefs = (w: Writer, list: number[]): void => { w.u32(3).byte(0).u32(list.length); for (const f of list) w.u32(f); };

  // The type of `load`: no parameters and no results, which every program has (main's).
  const plain = emptyFunctionType(m);

  const parts = groups.map((own, k) => {
    const u = rest[k]!, z = new ModuleWriter(), others = far[k]!;
    // The parts its stubs load, whose loaders and flags come first, as in the first module.
    const loads = [...new Set(others.map((f) => partOf.get(f)!))].sort((a, b) => a - b);
    // Its host imports, what it takes from the first module, then its own.
    const imports = m.imports.filter((i) => used(u, i) && (i.kind === 0 || i.kind === 3)), stubsHere = stubs[k]!;
    const f2 = new Map<number, number>(), g2 = new Map<number, number>(), t2 = new Map<number, number>(), x2 = new Map<number, number>();
    const [mf, mg, mt, mx] = [number(f2, loads.length), number(g2, loads.length), number(t2, 1), number(x2, 0)];
    const globalsIn = [...u.global].filter((g) => g >= gi && !isMoved(g)).sort((a, b) => a - b), tables = [...u.table].sort((a, b) => a - b), tags = [...u.tag].sort((a, b) => a - b);
    for (const i of imports) if (i.kind === 0) mf(i.index); else mg(i.index);
    taken[k]!.forEach(mf); own.forEach(mf); others.forEach(mf); globalsIn.forEach(mg); tables.forEach(mt); tags.forEach(mx);
    const globals = m.globals.flatMap((_, i) => (isMoved(gi + i) && u.global.has(gi + i) ? [gi + i] : []));
    globals.forEach(mg);
    if (loads.length) u.type.add(plain);
    const types = typesOf(u, [...own, ...others, ...taken[k]!], imports, [...globals, ...globalsIn], tables.map(tableType), tags.map(tagType)), visit = visitor(f2, g2, t2, x2, types.at);
    z.section(1, types.count, (w) => w.bytes(types.bytes));
    z.section(2, 2 * loads.length + imports.length + 1 + taken[k]!.length + globalsIn.length + tables.length + tags.length + (u.memory ? 1 : 0), (w) => {
      splitImports(w, loads, loads.length ? visit("type", plain) : 0);
      for (const i of imports) w.text(i.module).text(i.name).byte(i.kind).bytes(declared(i.kind, i.type, visit));
      taken[k]!.forEach((f) => w.text(PRIMARY_MODULE).text(short("f", f)).byte(0).u32(visit("type", funcType(f))));
      tables.forEach((t) => w.text(PRIMARY_MODULE).text(short("t", t)).byte(1).bytes(declared(1, tableType(t), visit)));
      if (u.memory) w.text(PRIMARY_MODULE).text(short("m", 0)).byte(2).bytes(memoryType());
      globalsIn.forEach((g) => w.text(PRIMARY_MODULE).text(short("g", g)).byte(3).bytes(declared(3, m.globals[g - gi]!.type, visit)));
      tags.forEach((t) => w.text(PRIMARY_MODULE).text(short("x", t)).byte(4).bytes(declared(4, tagType(t), visit)));
    });
    z.section(3, own.length + others.length, (w) => [...own, ...others].forEach((f) => w.u32(visit("type", funcType(f)))));
    z.section(6, globals.length, (w) => globals.forEach((g) => w.bytes(declared(3, m.globals[g - gi]!.type, visit)).bytes(renumber(m.globals[g - gi]!.init, visit))));
    const refs = [...u.ref].filter((f) => !u.held.has(f) && !(slotOf.has(f) && partOf.get(f) === k)).map((f) => f2.get(f)!).sort((x, y) => x - y);
    z.section(9, (stubsHere.length ? 1 : 0) + (refs.length ? 1 : 0), (w) => {
      if (stubsHere.length) { w.u32(0).byte(0x41).i32(starts[k]!).byte(0x0b).u32(stubsHere.length); stubsHere.forEach((f) => w.u32(f2.get(f)!)); }
      if (refs.length) declareRefs(w, refs);
    });
    if (u.data.size) z.raw(12, new Writer().u32(m.data.length).done());
    z.section(10, own.length + others.length, (w) => {
      const write = (x: Uint8Array): void => { w.u32(x.length).bytes(x); };
      own.forEach((f) => write(body(m.bodies[f - fi]!, visit)));
      others.forEach((f) => { const at = loads.indexOf(partOf.get(f)!); write(stub(f, at, at, visit("type", funcType(f)))); });
    });
    // Segment numbers stay as they are: one the part does not use is left empty.
    if (u.data.size) z.section(11, m.data.length, (w) => m.data.forEach((d, i) => (u.data.has(i) && d.passive ? w.bytes(d.bytes) : w.byte(1, 0))));
    z.custom(PART_SECTION, new TextEncoder().encode(`${id} ${k}`));
    if (opts.keepNames) z.custom("name", namesSection([...named(f2, taken[k]!), ...named(f2, own), ...named(f2, others)]));
    const written = new Uint8Array(z.out.done()), bytes = opts.finishPart?.(k, written) ?? written;
    return { file: opts.file(k, bytes), bytes, functions: own.length, stubs: others.length };
  });

  const a = new ModuleWriter();
  one.type.add(plain);
  for (const s of active) if (s.flags & 4 && s.kind.length) new Walk(new Reader(s.kind), noting(one)).value();
  const types1 = typesOf(one, kept, imports1, globals1, m.tables, m.tags), visit1 = visitor(f1, g1, t1, x1, types1.at), type1 = (i: number): number => visit1("type", i);
  a.section(1, types1.count, (w) => w.bytes(types1.bytes));
  a.section(2, imports1.length + 2 * count + 1, (w) => {
    splitImports(w, groups.map((_, k) => k), type1(plain));
    for (const i of imports1) w.text(i.module).text(i.name).byte(i.kind).bytes(declared(i.kind, i.type, visit1));
  });
  a.section(3, kept.length, (w) => kept.forEach((f) => w.u32(type1(funcType(f)))));
  a.section(4, m.tables.length, (w) => m.tables.forEach((t) => w.bytes(declared(1, t, visit1))));
  a.section(5, m.memories.length, (w) => m.memories.forEach((t) => w.bytes(t)));
  a.section(13, m.tags.length, (w) => m.tags.forEach((t) => w.bytes(declared(4, t, visit1))));
  a.section(6, globals1.length, (w) => globals1.forEach((g) => w.bytes(declared(3, m.globals[g - gi]!.type, visit1)).bytes(renumber(m.globals[g - gi]!.init, visit1))));
  a.section(7, m.exports.length + given.length + sharedGlobals.length + sharedTables.length + sharedTags.length + (sharedMemory ? 1 : 0) + (m.start === null ? 0 : 1), (w) => {
    for (const e of m.exports) w.text(e.name).byte(e.kind).u32(e.kind === 2 ? e.index : visit1(e.kind === 0 ? "func" : e.kind === 1 ? "table" : e.kind === 3 ? "global" : "tag", e.index));
    given.forEach((f) => w.text(short("f", f)).byte(0).u32(f1.get(f)!));
    sharedTables.forEach((t) => w.text(short("t", t)).byte(1).u32(t1.get(t)!));
    if (sharedMemory) w.text(short("m", 0)).byte(2).u32(0);
    sharedGlobals.forEach((g) => w.text(short("g", g)).byte(3).u32(g1.get(g)!));
    sharedTags.forEach((t) => w.text(short("x", t)).byte(4).u32(x1.get(t)!));
    if (m.start !== null) w.text(START_EXPORT).byte(0).u32(f1.get(m.start)!);
  });
  const segment = (w: Writer, s: Segment, visit: Visit): void => {
    const table = visit("table", s.table);
    // An explicit table index (flag 2) needs the element kind, which a segment on table 0 leaves out: funcref by function index, or its expressions' type.
    w.u32((s.flags & 4) | 2).u32(table).bytes(renumber(s.offset!, visit));
    if (s.flags & 4) w.bytes(s.kind.length ? declared(1, s.kind, visit) : Uint8Array.of(0x70)).u32(s.exprs!.length); else w.byte(0).u32(s.funcs!.length);
    s.funcs?.forEach((f) => w.u32(visit("func", f)));
    s.exprs?.forEach((x) => w.bytes(renumber(x, visit)));
  };
  const declared1 = [...one.ref].filter((f) => !one.held.has(f)).map((f) => f1.get(f)!).sort((x, y) => x - y);
  a.section(9, active.length + (declared1.length ? 1 : 0), (w) => { active.forEach((s) => segment(w, s, visit1)); if (declared1.length) declareRefs(w, declared1); });
  if (m.data.length) a.raw(12, new Writer().u32(m.data.length).done());
  a.section(10, kept.length, (w) => kept.forEach((f) => {
    const part = partOf.get(f), x = part === undefined ? body(m.bodies[f - fi]!, visit1) : stub(f, part, part, type1(funcType(f)));
    w.u32(x.length).bytes(x);
  }));
  a.section(11, m.data.length, (w) => m.data.forEach((d) => w.bytes(d.bytes)));
  const record: SplitRecord = { schema: far.some((list) => list.length) ? OWN_STUBS_SCHEMA : SPLIT_SCHEMA, id, parts: parts.map((p) => p.file), slots,
    imports: m.imports.filter((i) => i.kind === 0 && !i.module.startsWith("wasm:") && !inFirst(i) && rest.some((u) => used(u, i))).map((i) => [i.module, i.name]) };
  for (const s of m.sections) if (s.id === 0 && s.name !== "name") a.raw(0, binary.subarray(s.start, s.end));
  a.custom(SPLIT_SECTION, new TextEncoder().encode(JSON.stringify(record)));
  if (opts.keepNames) a.custom("name", namesSection([...named(f1, m.imports.flatMap((i) => (i.kind === 0 && f1.has(i.index) ? [i.index] : []))), ...named(f1, kept)]));
  const first = new Uint8Array(a.out.done()), known = new Set(fnNames.values());
  return { first, parts: parts.map(({ file, bytes }) => ({ file, bytes })), report: { first: { functions: m.bodies.length - partOf.size, stubs: kept.length - m.bodies.length + partOf.size, bytes: first.length },
    parts: parts.map(({ file, bytes, functions, stubs }) => ({ file, functions, stubs, bytes: bytes.length })),
    stale: ran.functions.filter((n) => !known.has(n)).length, shared: { functions: given.length, globals: sharedGlobals.length, tables: sharedTables.length } } };
}

/** The type section of a module that names the types `used`: their recursion groups, whole, with every group those name, in
 * the order they had (a group follows what it names). `at` gives each type's index there. Null: every type, as it was. */
function typeSection(m: Parsed, used: ReadonlySet<number> | null): { count: number; bytes: Uint8Array; at: Map<number, number> } {
  const groupOf: number[] = [], keep = new Set<number>(), work: number[] = [], at = new Map<number, number>(), w = new Writer();
  m.typeGroups.forEach((g, k) => { for (let i = 0; i < g.count; i++) groupOf.push(k); });
  if (used === null) {
    groupOf.forEach((_, i) => at.set(i, i));
    for (const g of m.typeGroups) w.bytes(g.bytes);
    return { count: m.typeGroups.length, bytes: w.done(), at };
  }
  const need = (i: number): void => { const k = groupOf[i] ?? refuse(`it names a type ${i} it does not have`); if (!keep.has(k)) { keep.add(k); work.push(k); } };
  used.forEach(need);
  while (work.length) new Walk(new Reader(m.typeGroups[work.pop()!]!.bytes), (_, i) => { need(i); return i; }).group();
  const kept = [...keep].sort((x, y) => x - y).map((k) => m.typeGroups[k]!);
  for (const g of kept) for (let i = 0; i < g.count; i++) at.set(g.first + i, at.size);
  for (const g of kept) { const walk = new Walk(new Reader(g.bytes), (_, i) => at.get(i)!, w); walk.group(); walk.copy(); }
  return { count: kept.length, bytes: w.done(), at };
}

/** Whether JavaScript can get a function reference from the module other than as an export: from an import's arguments, an
 * export's result, or a table, global or tag that crosses. What is inside a GC object it cannot reach. */
function handsOutFunctions(m: Parsed): boolean {
  const isFunction = (r: Reader): boolean => { const t = r.byte(), heap = t === 0x63 || t === 0x64 ? r.s33() : t - 128; return heap === -16 || heap === -13 || (heap >= 0 && m.params[heap]! >= 0); };
  const sides = m.typeGroups.flatMap((g) => {
    const r = new Reader(g.bytes), list: [boolean, boolean][] = [];
    if (r.b[r.p] === 0x4e) { r.p++; r.u32(); }
    for (let i = 0; i < g.count; i++) {
      let t = r.byte();
      if (t === 0x50 || t === 0x4f) { for (let s = r.u32(); s > 0; s--) r.leb(); t = r.byte(); }
      const side = (): boolean => { let any = false; for (let s = r.u32(); s > 0; s--) any = isFunction(r) || any; return any; };
      if (t === 0x60) list.push([side(), side()]);
      else { for (let s = t === 0x5f ? r.u32() : 1; s > 0; s--) { r.storage(); r.p++; } list.push([false, false]); }
    }
    return list;
  });
  const value = (type: Uint8Array): boolean => isFunction(new Reader(type));
  if (m.imports.some((i) => i.kind === 0 ? sides[m.funcTypes[i.index]!]![0] : i.kind === 4 ? sides[new Reader(i.type, 1).u32()]![0] : i.kind !== 2 && value(i.type))) return true;
  const declared = (kind: number, index: number, own: Uint8Array[], imported: number): Uint8Array => index < imported ? m.imports.find((i) => i.kind === kind && i.index === index)!.type : own[index - imported]!;
  return m.exports.some((e) => e.kind === 0 ? sides[m.funcTypes[e.index]!]![1] : e.kind === 4 ? sides[new Reader(declared(4, e.index, m.tags, m.imported.tag), 1).u32()]![0]
    : e.kind === 1 ? value(declared(1, e.index, m.tables, m.imported.table)) : e.kind === 3 && value(declared(3, e.index, m.globals.map((g) => g.type), m.imported.global)));
}

/** The index of a function type with no parameters and no results. */
function emptyFunctionType(m: Parsed): number {
  let r = new Reader(new Uint8Array()), index = 0, found = -1;
  const sub = (): void => {
    let t = r.byte(), plain = true;
    if (t === 0x50 || t === 0x4f) { plain = t === 0x4f; for (let s = r.u32(); s > 0; s--) { r.leb(); plain = false; } t = r.byte(); }
    if (t === 0x60) { const p = r.u32(); for (let s = 0; s < p; s++) r.valtype(); const q = r.u32(); for (let s = 0; s < q; s++) r.valtype(); if (plain && !p && !q && found < 0) found = index; }
    else if (t === 0x5f) for (let s = r.u32(); s > 0; s--) { r.storage(); r.p++; }
    else { r.storage(); r.p++; }
    index++;
  };
  for (const g of m.typeGroups) { r = new Reader(g.bytes); if (r.b[r.p] === 0x4e) { r.p++; r.u32(); } for (let s = 0; s < g.count; s++) sub(); }
  return found < 0 ? refuse("it has no function type without parameters and results") : found;
}
