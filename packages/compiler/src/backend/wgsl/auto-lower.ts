/* Automatic lowering of accepted loops to WGSL kernels (opt-in: experimentalKernelDiscovery "lower"). It lowers one
 * shape: a counted loop (discover.ts accepts it) whose one output is a typed array that the next statement uploads,
 * all of it, with `<device>.queue.writeBuffer(buffer, offset, out.buffer, out.byteOffset, size)`, and that no CPU code
 * reads. Its uses anywhere in the program are element stores, and its `.buffer`/`.byteOffset` in an upload right after
 * a loop that writes it.
 *
 * The site becomes `if (!autoUpload.<site>(...)) { loop; upload; autoVerify.<site>(...) }`. The kernel host
 * (kernel-host.ts) checks the loop's guards, copies the inputs in, runs the kernel into a buffer of its own and copies
 * that into the upload's buffer in queue order. Nothing comes back to the CPU, so the program stays synchronous. A
 * failed guard, a host without a device, or the CPU kernel module answers false: the loop and its upload run as they
 * are. With `verify`, the host computes on the GPU, answers false, and compares the CPU's output when autoVerify gets it.
 *
 * WGSL is generated from the IR. 32-bit arrays bind as `array<u32>`, so a copy is bit for bit. A Float64Array
 * input and every JavaScript number bind as f32 pairs (hi = fround(x), lo = fround(x − hi)). A sum or difference
 * involving a pair is (hi − hi) + (lo − lo) in f32, as the source-level upload kernels compute it (relaxed: 2 ulps, abs 1e-6). */
import type { IrExpr, IrFunction, IrModule, IrStmt, IrType, SrcLoc as SrcLocT } from "../../ir/ir.js";
import { analyzeLoop, discoverKernelLoops, functionName, localDefinitions, ModuleFacts, unwrap, type DiscoveredLoop, type DiscoveryOptions, type LoopPlan } from "./discover.js";
import { KERNEL_HOST_MODULE } from "../wasmgc/kernel-dispatch.js";
import { buildKernel, NotLowered, notLowered, WGSL_HELPERS, type AutoKernel } from "./auto-kernel-gen.js";

export type { AutoKernel, AutoKernelArray, AutoKernelFold, AutoKernelScalar } from "./auto-kernel-gen.js";

/** Why an accepted loop was not lowered (the report's `lowered` is false and this its reason). */
export interface AutoLoweringNote { site: number; lowered: boolean; reason?: string; name?: string; version?: string; mode?: "upload" | "shadow" }

const JSVAL: IrType = { kind: "jsval" };
const BOOL: IrType = { kind: "bool" };
const nameOf = (id: string): string => id.replace(/\.\d+$/, "");
const wgslName = (prefix: string, id: string): string => `${prefix}_${id.replace(/[^A-Za-z0-9_]/g, "_")}`;
const CTOR: Record<string, string> = { f32: "Float32Array", f64: "Float64Array", i32: "Int32Array", u32: "Uint32Array" };
/** IR statements carry a kind and a location and, unlike expressions, no type. */
const isStmt = (x: unknown): x is IrStmt => !!x && typeof x === "object" && typeof (x as { kind?: unknown }).kind === "string" && "loc" in (x as object) && !("type" in (x as object));

/** `<recv>.queue.writeBuffer(buffer, offset, out.buffer, out.byteOffset, size)` in untyped code, as the frontend
 * lowers it: the parts, or null. */
function untypedUpload(s: IrStmt, module: ModuleFacts): { device: IrExpr; buffer: IrExpr; offset: IrExpr; out: string; size: IrExpr } | null {
  if (s.kind !== "exprStmt" || s.expr.kind !== "dynInvoke") return null;
  const d = s.expr as IrExpr & { recv: IrExpr; method: string; args: IrExpr[] };
  if (d.method !== "writeBuffer" || d.args.length !== 5) return null;
  const recv = unwrap(d.recv);
  if (module.readKey(recv) !== "queue") return null;
  const device = (recv as IrExpr & { args: IrExpr[] }).args?.[0] ?? (recv as IrExpr & { value: IrExpr }).value;
  const [buffer, offset, buf, byteOffset, size] = d.args as [IrExpr, IrExpr, IrExpr, IrExpr, IrExpr];
  const of = (e: IrExpr, key: string): string | null => {
    const v = unwrap(e);
    if (module.readKey(v) !== key) return null;
    const o = (v as IrExpr & { args?: IrExpr[] }).args?.[0] ?? (v as IrExpr & { value?: IrExpr }).value;
    return o?.kind === "varRef" ? o.localId : null;
  };
  const out = of(buf, "buffer");
  if (!out || of(byteOffset, "byteOffset") !== out || !device) return null;
  return { device, buffer, offset, out, size };
}

/** Every use of a property's arrays is a store, or an upload's `.buffer`/`.byteOffset` right after a loop that writes
 * the array: the CPU never reads it, so a frame whose loop ran on the GPU leaves nothing stale behind. */
function scratchProperty(mod: IrModule, module: ModuleFacts, key: string): string | null {
  for (const f of mod.functions) {
    if (f.name.startsWith("%dyn.class.property.")) continue;
    // Locals holding the property's array, and reads of it that are not bound to a local.
    const holders = new Set<string>();
    let loose: string | null = null;
    const scan = (n: unknown, parentIsDecl: boolean): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) { for (const x of n) scan(x, false); return; }
      const o = n as { kind?: string; localId?: string; init?: IrExpr | null };
      if (o.kind === "varDecl" && o.init && module.readKey(o.init) === key) { holders.add(o.localId!); return; }
      if (!parentIsDecl && (o.kind === "call" || o.kind === "dynKeyGet") && module.readKey(o as IrExpr) === key) loose ??= `${functionName(f.name)} reads it other than into a local`;
      for (const v of Object.values(n)) if (v && typeof v === "object") scan(v, false);
    };
    scan(f.body, false);
    if (loose) return loose;
    if (holders.size === 0) continue;
    const bad = holderUses(f.body, holders, module);
    if (bad) return `${functionName(f.name)}: ${bad}`;
  }
  return null;
}

/** The first use of a holder that is not a store into it or an upload right after a loop that writes it, or null. */
function holderUses(body: IrStmt[], holders: Set<string>, module: ModuleFacts): string | null {
  const writesHolder = (s: IrStmt | undefined, id: string): boolean => !!s && (s.kind === "for" || s.kind === "while") && JSON.stringify(s.body).includes(`"%setReceiver`) && JSON.stringify(s.body).includes(`"localId":"${id}"`);
  let bad: string | null = null;
  const visitList = (list: IrStmt[]): void => {
    for (let j = 0; j < list.length && !bad; j++) {
      const s = list[j]!;
      const up = untypedUpload(s, module);
      if (up && holders.has(up.out)) {
        if (!writesHolder(list[j - 1], up.out)) bad = `'${nameOf(up.out)}' is uploaded without a loop writing it right before`;
        continue;
      }
      visit(s);
    }
  };
  const visit = (n: unknown): void => {
    if (bad || !n || typeof n !== "object") return;
    if (Array.isArray(n)) { if (n.length && n.every(isStmt)) visitList(n as IrStmt[]); else for (const x of n) visit(x); return; }
    const o = n as { kind?: string; localId?: string; stmts?: IrStmt[]; callee?: string; args?: IrExpr[] };
    // A store: `seq { %setReceiver = h; %setKey = k; %setValue = v; index.set }`.
    if (o.kind === "seqExpr" && o.stmts?.length === 4 && o.stmts[0]!.kind === "varDecl" && o.stmts[0]!.localId.startsWith("%setReceiver.")) {
      const r = o.stmts[0]!.init;
      if (r?.kind === "varRef" && holders.has(r.localId)) { for (const st of o.stmts.slice(1)) visit(st); return; }
    }
    if (o.kind === "varRef" && o.localId && holders.has(o.localId)) { bad = `'${nameOf(o.localId)}' is used other than by stores and its upload`; return; }
    for (const v of Object.values(n)) if (v && typeof v === "object") visit(v);
  };
  visitList(body);
  return bad;
}

/* ── the version proof ── */

const MUTATING = new Set(["set", "fill", "copyWithin", "sort", "reverse"]);

/** `if (<param> === <O>.<key>) return …` among the statements before the loop: the library's promise that nothing it
 * uploads changed while `<O>.<key>` did not. The object local and the key, or null. */
function versionGuard(fn: IrFunction, module: ModuleFacts): { object: string; key: string; read: IrExpr } | null {
  const params = new Set(fn.params.map((p) => p.localId));
  for (const s of fn.body) {
    if (s.kind === "for" || s.kind === "while") break;
    if (s.kind !== "if" || s.then.length !== 1 || s.then[0]!.kind !== "return" || s.else_?.length) continue;
    const c = s.cond as IrExpr & { left?: IrExpr; right?: IrExpr; op?: string };
    if (!(c.kind === "dynScalarEq" || (c.kind === "bin" && c.op === "==="))) continue;
    for (const [p, v] of [[c.left, c.right], [c.right, c.left]] as [IrExpr | undefined, IrExpr | undefined][]) {
      const read = v ? unwrap(v) : null;
      if (!p || unwrap(p).kind !== "varRef" || !params.has((unwrap(p) as IrExpr & { localId: string }).localId) || !read) continue;
      const key = module.readKey(read), obj = (read as IrExpr & { args?: IrExpr[]; value?: IrExpr }).args?.[0] ?? (read as IrExpr & { value?: IrExpr }).value;
      if (key && obj?.kind === "varRef") return { object: obj.localId, key, read };
    }
  }
  return null;
}

/** Whether every write to the input properties `inputs` anywhere in the program goes with a change of `version` on the
 * same object: in the function that writes, in a function it hands the object to, or in every caller when the object
 * is a parameter. Also that no input array escapes (returned or stored elsewhere) and none is written in an async
 * function. The reason it does not hold, or null. */
function versionProof(mod: IrModule, module: ModuleFacts, version: string, inputs: ReadonlySet<string>): string | null {
  const fns = mod.functions.filter((f) => !f.name.startsWith("%dyn.class."));
  const byName = new Map(fns.map((f) => [f.name, f]));
  /** The object local an expression reads an input from, and the input's key. */
  const inputOf = (e: IrExpr, holders: Map<string, { key: string; obj: string }>): { key: string; obj: string } | null => {
    // (A value handed to the page or returned crosses as jsMarshal: it is the same array.)
    const v = unwrap(e.kind === "jsMarshal" ? (e as IrExpr & { value: IrExpr }).value : e);
    if (v.kind === "varRef") return holders.get(v.localId) ?? null;
    const key = module.readKey(v);
    if (!key || !inputs.has(key)) return null;
    const o = (v as IrExpr & { args?: IrExpr[] }).args?.[0] ?? (v as IrExpr & { value?: IrExpr }).value;
    return o?.kind === "varRef" ? { key, obj: o.localId } : { key, obj: "?" };
  };
  // Functions that change the version of their parameter k (directly, or by handing it on).
  const bumpsParam = new Map<string, Set<number>>();
  const bumpsLocal = (f: IrFunction, id: string): boolean => {
    let found = false;
    const walk = (n: unknown): void => {
      if (found || !n || typeof n !== "object") return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      const o = n as { kind?: string; callee?: string; fn?: string; args?: IrExpr[] };
      const isId = (a: IrExpr | undefined) => !!a && unwrap(a).kind === "varRef" && (unwrap(a) as IrExpr & { localId: string }).localId === id;
      if (o.kind === "call" && o.callee) {
        const h = module.helperKey(o.callee);
        if (h?.setter && h.key === version && isId(o.args?.[0])) { found = true; return; }
        const ks = bumpsParam.get(o.callee);
        if (ks && o.args?.some((a, k) => ks.has(k) && isId(a))) { found = true; return; }
      }
      if (o.kind === "libCall" && o.fn === "dyn.keySet" && isId(o.args?.[0]) && o.args?.[1]?.kind === "strLit" && (o.args[1] as IrExpr & { value: string }).value === version) { found = true; return; }
      for (const v of Object.values(n)) if (v && typeof v === "object") walk(v);
    };
    walk(f.body);
    return found;
  };
  for (let changed = true; changed;) {
    changed = false;
    for (const f of fns) f.params.forEach((p, k) => {
      const set = bumpsParam.get(f.name) ?? new Set<number>();
      if (!set.has(k) && bumpsLocal(f, p.localId)) { set.add(k); bumpsParam.set(f.name, set); changed = true; }
    });
  }
  // Callers of each function, and functions used other than as a direct callee (their callers are not all visible).
  const callers = new Map<string, { f: IrFunction; args: IrExpr[] }[]>();
  const asValue = new Set<string>();
  for (const f of fns) {
    const walk = (n: unknown, callee: boolean): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) { n.forEach((x) => walk(x, false)); return; }
      const o = n as { kind?: string; callee?: string; args?: IrExpr[]; fnName?: string; name?: string };
      if (o.kind === "call" && o.callee && byName.has(o.callee)) callers.set(o.callee, [...(callers.get(o.callee) ?? []), { f, args: o.args ?? [] }]);
      for (const [k, v] of Object.entries(n)) {
        if (typeof v === "string" && byName.has(v) && !(o.kind === "call" && k === "callee") && k !== "name" && k !== "className") asValue.add(v);
        if (v && typeof v === "object") walk(v, callee);
      }
    };
    walk(f.body, false);
  }
  /** A write on `obj` in `f` is covered: f changes obj's version, or obj is a parameter and every caller covers what it passes. */
  const covered = (f: IrFunction, obj: string, depth: number): boolean => {
    if (bumpsLocal(f, obj)) return true;
    const k = f.params.findIndex((p) => p.localId === obj);
    if (k < 0 || depth >= 3 || asValue.has(f.name)) return false;
    const sites = callers.get(f.name) ?? [];
    return sites.length > 0 && sites.every(({ f: g, args }) => { const a = args[k] ? unwrap(args[k]!) : null; return a?.kind === "varRef" && covered(g, a.localId, depth + 1); });
  };
  for (const f of fns) {
    const holders = new Map<string, { key: string; obj: string }>();
    let why: string | null = null;
    const write = (where: { key: string; obj: string }, what: string) => {
      if (why) return;
      if ((f as unknown as { async?: unknown }).async) { why = `'${where.key}' is ${what} in an async function (${functionName(f.name)})`; return; }
      if (where.obj === "?" || !covered(f, where.obj, 0)) why = `'${where.key}' is ${what} in ${functionName(f.name)} without a change of '${version}'`;
    };
    const walk = (n: unknown): void => {
      if (why || !n || typeof n !== "object") return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      const o = n as { kind?: string; localId?: string; init?: IrExpr | null; stmts?: IrStmt[]; recv?: IrExpr; method?: string; args?: IrExpr[]; callee?: string; value?: IrExpr; receiver?: IrExpr; arr?: IrExpr; fields?: { value: IrExpr }[] };
      // A local holding an input, or a subarray of one (the input itself).
      if (o.kind === "varDecl" && o.init) {
        const init = unwrap(o.init);
        const sub = init.kind === "dynInvoke" && (init as IrExpr & { method: string }).method === "subarray" ? (init as IrExpr & { recv: IrExpr }).recv
          : init.kind === "bytesIntrinsic" && init.method === "subarray" ? init.receiver! : null;
        const held = inputOf(sub ?? init, holders);
        if (held) { holders.set(o.localId!, held); if (sub) { walk((init as IrExpr & { args?: IrExpr[] }).args); } return; }
      }
      // Stores into an input.
      if (o.kind === "seqExpr" && o.stmts?.length === 4 && o.stmts[0]!.kind === "varDecl" && o.stmts[0]!.localId.startsWith("%setReceiver.")) {
        const held = inputOf(o.stmts[0]!.init!, holders);
        if (held) { write(held, "written"); for (const st of o.stmts.slice(1)) walk(st); return; }
      }
      if (o.kind === "bytesSet" && o.arr) { const held = inputOf(o.arr, holders); if (held) write(held, "written"); }
      if (o.kind === "bytesIntrinsic" && o.receiver && (MUTATING.has(o.method ?? "") || (o.method ?? "").startsWith("dvSet"))) { const held = inputOf(o.receiver, holders); if (held) write(held, `changed by ${o.method}`); }
      if (o.kind === "dynInvoke" && o.recv) {
        const held = inputOf(o.recv, holders);
        if (held && MUTATING.has(o.method ?? "")) write(held, `changed by ${o.method}`);
        if (held) { walk(o.args); return; }
      }
      // An input handed to a call may be written there; returned or stored, it escapes.
      if ((o.kind === "call" || o.kind === "dynInvoke") && o.args) {
        // The frontend's readers take an input without writing it: an element read, a getter, a computed read.
        const reader = o.kind === "call" && (o.callee === "%dyn.class.index.get" || (o.callee?.startsWith("%dyn.class.computed.") && o.args.length === 2)
          || (module.helperKey(o.callee ?? "") !== null && !module.helperKey(o.callee ?? "")!.setter));
        if (!reader) for (const a of o.args) {
          const held = inputOf(a, holders);
          if (held) write(held, `handed to ${o.kind === "call" ? functionName(o.callee ?? "") : (o as { method?: string }).method}`);
        }
        const h = o.kind === "call" ? module.helperKey(o.callee ?? "") : null;
        if (h?.setter && o.args[1] && inputOf(o.args[1], holders) && !inputs.has(h.key)) { why = `an input is stored under '${h.key}' in ${functionName(f.name)}`; return; }
      }
      if (o.kind === "return" && o.value && inputOf(o.value, holders)) { why = `an input is returned by ${functionName(f.name)}`; return; }
      // Copied to another local it is the same array; to a module variable, or captured by a closure, it escapes.
      if (o.kind === "assign" && o.localId && o.value) {
        const held = inputOf(o.value, holders);
        if (held) { if (o.localId.startsWith("%g.")) { why = `an input is stored in a module variable in ${functionName(f.name)}`; return; } holders.set(o.localId, held); }
      }
      if (o.kind === "closure" && ((o as { captures?: string[] }).captures ?? []).some((id) => holders.has(id))) { why = `an input is captured by a closure in ${functionName(f.name)}`; return; }
      if (o.kind === "dynObjLit") for (const fl of o.fields ?? []) if (inputOf(fl.value, holders) && unwrap(fl.value).kind === "varRef") { why = `an input is stored in an object literal in ${functionName(f.name)}`; return; }
      for (const v of Object.values(n)) if (v && typeof v === "object") walk(v);
    };
    walk(f.body);
    if (why) return why;
  }
  return null;
}

export interface AutoLowering { module: IrModule; kernels: AutoKernel[]; wgsl: string; notes: AutoLoweringNote[] }

/** IR statements carry a kind and a location and, unlike expressions, no type. */
const isStmt2 = isStmt;

/** The module with every fused-upload site the discovery accepts lowered (the replacement lane), and with `shadow`, every
 * other accepted loop (the outermost of its nest) run beside the GPU's kernel and compared with it (the shadow lane, for test and bench
 * builds only). The kernels' WGSL has bindings numbered from `firstBinding`; a note per accepted loop. */
export function lowerAutoKernels(mod: IrModule, opts: DiscoveryOptions, firstBinding: number, shadow = false): AutoLowering {
  const copy = structuredClone(mod) as IrModule;
  const module = new ModuleFacts(copy);
  const entries = new Map<IrStmt, DiscoveredLoop>();
  discoverKernelLoops(copy, { ...opts, onLoop: (loop, entry) => entries.set(loop, entry) });
  const kernels: AutoKernel[] = [], notes: AutoLoweringNote[] = [], wgsl: string[] = [];
  let next = firstBinding;
  const marshalOf = (loc: SrcLocT) => (e: IrExpr): IrExpr => (e.type.kind === "jsval" ? e : { kind: "jsMarshal", value: e.type.kind === "dyn" ? e : { kind: "dynFrom", value: e, type: { kind: "dyn" }, loc } as IrExpr, type: JSVAL, loc } as IrExpr);
  const hostCall = (loc: SrcLocT) => (field: string, operands: IrExpr[], type: IrType): IrExpr => ({ kind: "libCall", fn: "host.call",
    args: [{ kind: "strLit", value: KERNEL_HOST_MODULE, type: { kind: "string" }, loc }, { kind: "strLit", value: field, type: { kind: "string" }, loc }, ...operands], type, loc } as IrExpr);
  /** The expression the call passes for a binding or a number: its local, or the field read it was found as. */
  const argOf = (s: IrStmt, key: string, expr: IrExpr | undefined): IrExpr => expr ? structuredClone(expr) : { kind: "varRef", localId: key, type: findType(s, key) ?? { kind: "dyn" }, loc: s.loc } as IrExpr;

  const lowerUpload = (fn: IrFunction, list: IrStmt[], j: number, locals: Map<string, IrExpr>, entry: DiscoveredLoop): void => {
    const s = list[j]!;
    const mySite = entry.site;
    const up = list[j + 1] ? untypedUpload(list[j + 1]!, module) : null;
    if (!up) notLowered("the loop is not followed by an upload of its output (its output would come back to the CPU)");
    const { plan, inlined } = analyzeLoop(s, module, locals, fn);
    if (!plan) notLowered("the analysis did not reproduce");
    if (plan!.folds.length) notLowered("the loop folds a value the CPU reads");
    const written = [...plan!.arrays].filter(([, a]) => a.written);
    if (written.length !== 1 || written[0]![0] !== up!.out) notLowered("the upload is not of the loop's one output");
    const [outId, out] = written[0]!;
    // The output: every element of each iteration's record, `scale * i + [0, k)`, k = scale * step.
    const ws = plan!.writes.filter((w) => w.array === out.name);
    const scale = ws[0]!.index.scale, perIteration = scale * plan!.step;
    const coverage = new Set<number>();
    for (const w of ws) for (let k = w.index.min; k <= w.index.max; k++) coverage.add(k);
    if (ws.some((w) => w.index.symbolic || w.index.scale !== scale) || coverage.size !== perIteration || Math.min(...coverage) !== 0 || Math.max(...coverage) !== perIteration - 1)
      notLowered("the loop does not write every element of its output's records");
    if (out.elem !== "f32" && out.elem !== "i32" && out.elem !== "u32") notLowered(`the output holds ${out.elem} elements`);
    // The output's property must be scratch: no CPU code reads it.
    const outInit = locals.get(outId);
    const key = outInit ? module.readKey(outInit) : null;
    if (!key) notLowered("the output is not a property of an object");
    const why = scratchProperty(copy, module, key!);
    if (why) notLowered(`the output '${key}' is not scratch: ${why}`);
    // Residency: the inputs' versioned object and key, when the program proves it.
    let version: AutoKernel["version"] = null;
    const guard = versionGuard(fn, module);
    let versionNote: string | null = null;
    if (guard) {
      const inputKeys = new Map<string, string>();
      for (const [id, a] of plan!.arrays) if (a.read && !a.written) {
        const init = locals.get(id), k = init ? module.readKey(init) : null;
        const o = init ? ((unwrap(init) as IrExpr & { args?: IrExpr[] }).args?.[0] ?? (unwrap(init) as IrExpr & { value?: IrExpr }).value) : undefined;
        if (k && o?.kind === "varRef" && o.localId === guard.object) inputKeys.set(a.name, k);
      }
      const readCount = [...plan!.arrays.values()].filter((a) => a.read && !a.written).length;
      if (inputKeys.size === readCount && readCount > 0) {
        const no = versionProof(copy, module, guard.key, new Set(inputKeys.values()));
        if (no === null) version = { object: guard.object.replace(/\.\d+$/, ""), key: guard.key, inputs: [...inputKeys.keys()] };
        else versionNote = no;
      } else versionNote = "an input is not a property of the guarded object";
    }
    const built = buildKernel({ site: mySite, mode: "upload", fnName: functionName(fn.name), source: { file: entry.file, line: entry.line }, precision: entry.precision!,
      guards: entry.guards ?? [], plan: plan!, loop: inlined, firstBinding: next, output: { array: out.name, elementsPerIteration: perIteration }, version, allowReadWrite: false });
    next = built.nextBinding;
    wgsl.push(...built.wgsl);
    kernels.push(built.kernel);
    // The site: if (!autoUpload.<site>(device, buffer, offset, size, bound, version, arrays..., scalars...)) { loop; upload; autoVerify.<site>(out) }
    const loc = s.loc, marshal = marshalOf(loc), call = hostCall(loc);
    const versionArg: IrExpr = guard && version ? structuredClone(guard.read) : { kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: { kind: "undefinedT" }, loc }, type: { kind: "dyn" }, loc } as IrExpr;
    const arrayArgs = built.kernel.arrays.map((a) => marshal(argOf(s, a.key, plan!.arrays.get(a.key)!.expr)));
    const scalarArgs = [...plan!.scalars].filter(([, sc]) => built.kernel.scalars.some((k) => k.name === sc.name && !sc.lengthOf)).map(([k, sc]) => marshal(argOf(s, k, sc.expr)));
    const run = call(`autoUpload.${mySite}`, [marshal(up!.device), marshal(up!.buffer), marshal(up!.offset), marshal(up!.size), marshal(plan!.bound), marshal(versionArg), ...arrayArgs, ...scalarArgs], BOOL);
    const verify: IrStmt = { kind: "exprStmt", expr: call(`autoVerify.${mySite}`, [marshal(argOf(s, outId, undefined))], { kind: "void" }), loc } as IrStmt;
    const lowered: IrStmt = { kind: "if", cond: { kind: "unary", op: "!", operand: run, type: BOOL, loc } as IrExpr, then: [s, list[j + 1]!, verify], else_: null, loc } as IrStmt;
    list.splice(j, 2, lowered);
    notes.push({ site: mySite, lowered: true, name: built.kernel.name, mode: "upload", ...(version ? { version: `${version.object}.${version.key}` } : versionNote ? { reason: `inputs uploaded every run: ${versionNote}` } : {}) });
  };

  /** The shadow lane: `autoShadow.<site>(bound, arrays..., scalars..., fold inits...); loop; autoCompare.<site>(written arrays..., folds...)`. */
  const lowerShadow = (fn: IrFunction, list: IrStmt[], j: number, locals: Map<string, IrExpr>, entry: DiscoveredLoop): void => {
    const s = list[j]!;
    const { plan, inlined } = analyzeLoop(s, module, locals, fn);
    if (!plan) notLowered("the analysis did not reproduce");
    const built = buildKernel({ site: entry.site, mode: "shadow", fnName: functionName(fn.name), source: { file: entry.file, line: entry.line }, precision: entry.precision!,
      guards: entry.guards ?? [], plan: plan!, loop: inlined, firstBinding: next, output: null, version: null, allowReadWrite: true });
    next = built.nextBinding;
    wgsl.push(...built.wgsl);
    kernels.push(built.kernel);
    const loc = s.loc, marshal = marshalOf(loc), call = hostCall(loc);
    const arrayArgs = built.kernel.arrays.map((a) => marshal(argOf(s, a.key, plan!.arrays.get(a.key)!.expr)));
    const scalarArgs = [...plan!.scalars].filter(([, sc]) => built.kernel.scalars.some((k) => k.name === sc.name && !sc.lengthOf)).map(([k, sc]) => marshal(argOf(s, k, sc.expr)));
    const foldArgs = plan!.folds.map((f) => marshal({ kind: "varRef", localId: f.id, type: findType(s, f.id) ?? { kind: "f64" }, loc } as IrExpr));
    const before: IrStmt = { kind: "exprStmt", expr: call(`autoShadow.${entry.site}`, [marshal(plan!.bound), ...arrayArgs, ...scalarArgs, ...foldArgs], { kind: "void" }), loc } as IrStmt;
    const written = built.kernel.arrays.filter((a) => a.access === "read_write").map((a) => marshal(argOf(s, a.key, plan!.arrays.get(a.key)!.expr)));
    const after: IrStmt = { kind: "exprStmt", expr: call(`autoCompare.${entry.site}`, [...written, ...plan!.folds.map((f) => marshal({ kind: "varRef", localId: f.id, type: findType(s, f.id) ?? { kind: "f64" }, loc } as IrExpr))], { kind: "void" }), loc } as IrStmt;
    list.splice(j, 1, { kind: "block", body: [before, s, after], loc } as IrStmt);
    notes.push({ site: entry.site, lowered: true, name: built.kernel.name, mode: "shadow" });
  };

  for (const fn of copy.functions) {
    const locals = localDefinitions(fn.body);
    // Every statement list, depth first; a lowered site's loop moves into the `if` (or block), which is not visited again.
    const visit = (n: unknown): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) {
        if (n.length && n.every(isStmt2)) {
          for (let j = 0; j < n.length; j++) {
            const st = n[j] as IrStmt, entry = entries.get(st);
            // The outermost accepted loop of its nest: a lowered loop's body is not visited again, so an inner loop
            // is a site only under loops that were not lowered (a frame loop around an accepted update).
            if (entry?.verdict === "accept") {
              let why: string | null = null;
              try { lowerUpload(fn, n as IrStmt[], j, locals, entry); continue; } catch (e) { if (!(e instanceof NotLowered)) throw e; why = e.message; }
              if (shadow) {
                try { lowerShadow(fn, n as IrStmt[], j, locals, entry); continue; } catch (e) { if (!(e instanceof NotLowered)) throw e; why = `${why}; no shadow kernel: ${e.message}`; }
              }
              notes.push({ site: entry.site, lowered: false, reason: why! });
            }
            visit(st);
          }
          return;
        }
        for (const x of n) visit(x);
        return;
      }
      for (const [k, v] of Object.entries(n)) if (k !== "loc" && k !== "type" && v && typeof v === "object") visit(v);
    };
    visit(fn.body);
  }
  const needsHelpers = wgsl.some((l) => l.includes("auto_add64") || l.includes("auto_i64"));
  return { module: copy, kernels, wgsl: [...(needsHelpers ? [WGSL_HELPERS] : []), ...wgsl].join("\n"), notes };
}

/** The type a loop gives a local where it reads it. */
function findType(n: unknown, id: string): IrType | null {
  if (!n || typeof n !== "object") return null;
  if (Array.isArray(n)) { for (const x of n) { const t = findType(x, id); if (t) return t; } return null; }
  const o = n as { kind?: string; localId?: string; type?: IrType };
  if (o.kind === "varRef" && o.localId === id && o.type) return o.type;
  for (const v of Object.values(n)) if (v && typeof v === "object") { const t = findType(v, id); if (t) return t; }
  return null;
}
