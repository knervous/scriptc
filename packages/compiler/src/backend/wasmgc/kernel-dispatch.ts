/* The kernel library's two lane calls (packages/intrinsics/kernel.ts, docs/intrinsics.md "kernel") on WasmGC: each
 * instantiation of `kernelLane` and `kernelDispatch` gets a body that calls the `scriptw:kernels` host module, a
 * typed host module (HOST_IMPORT_ABI section 7) the loader serves:
 * - `kernelLane(name)` asks `lane(name)`;
 * - `kernelAccepts(name, n, io)` calls `check.<signature>(name, n, key0, value0, ...)`, the loader's synchronous
 *   check that the GPU lane can take the run;
 * - `kernelDispatch(name, mode, n, io)` calls `dispatch.<signature>(name, mode, n, key0, value0, key1, value1, ...)`,
 *   each binding of the `io` record by name: a typed array as its view over module memory, a layout view (a class
 *   instance holding a DataView) as the view's bytes, a number as itself. The signature names the kinds in order,
 *   so instantiations with the same kinds share one import.
 * - `kernelCpuRun(name, n, io)` calls `cpu.<signature>(name, n, key0, value0, ...)`, asked before a CPU run while
 *   residents exist: false when a binding's current values are on the device only;
 * - the resident members (DESIGN 5.3): `kernelResident(label, b)` → `resident.<kind>`, `kernelResidentWrite(id, b)` →
 *   `write.<kind>`, `kernelResidentRead(id, b)` → `read.<kind>` (a promise), `kernelResidentRelease(id)` → `release`;
 * - and, where `unknown` is a page value (the browser profile's native dyn), `kernelResidentBuffer(id)` → `buffer`,
 *   `kernelResidentCopy(id, dst, ...)` → `copy` and `useKernelDevice(device)` → `device`. Elsewhere their library
 *   bodies stay (null, false, settled): such a build has no page objects to render with either.
 * A loader that serves no `scriptw:kernels` gets the CPU module (lane 0), so the library's loop runs. Bindings the
 * host cannot receive (a string, a nested record) leave the instantiation's dispatch resolving at once: the kernel
 * analysis refuses such a body for the GPU lane, so its lane is the CPU's. Such a binding cannot be resident either
 * (`resident` answers 0). */
import type { IrClassDef, IrExpr, IrFunction, IrModule, IrStmt, IrType, SrcLoc } from "../../ir/ir.js";
import { intrinsicMemberName, intrinsicModule, isIntrinsicMember } from "../../ir/intrinsic-libraries.js";
import { browserTarget, nativeDyn } from "../../frontend/browser-target.js";

export const KERNEL_HOST_MODULE = "scriptw:kernels";

const STRING: IrType = { kind: "string" };
const F64: IrType = { kind: "f64" };

/** The module with the kernel library's lane calls bound to the host module; the module itself when it does not
 * import the library. */
export function bindKernelHostCalls(mod: IrModule): IrModule {
  const lib = intrinsicModule(mod, "kernel");
  if (lib === null) return mod;
  const classes = new Map<string, IrClassDef>((mod.classes ?? []).map((c) => [c.name, c]));
  const shapes = new Map((mod.records ?? []).map((r) => [r.id, r.fields]));
  let changed = false;
  const functions = mod.functions.map((f) => {
    if (!isIntrinsicMember(lib, f.name)) return f;
    const member = intrinsicMemberName(lib, f.name).replace(/%.*$/, "");
    const body = memberBody(member, f, classes, shapes);
    if (body === null) return f;
    changed = true;
    return withBody(f, body);
  });
  return changed ? { ...mod, functions: pruneDynClassHelpers(mod, functions) } : mod;
}

/** The library body's runtime path hands the bindings record to `unknown`, and the frontend generated class helpers
 * for the classes it holds (`%dyn.class.cast:<class>`, `%dyn.class.properties:...`). With that body replaced, the
 * helpers nothing else reaches are dropped, so the module does not carry (or fail to compile) conversions no code
 * runs. Roots: every other function's body and the module's other tables. */
function pruneDynClassHelpers(mod: IrModule, functions: IrFunction[]): IrFunction[] {
  const isHelper = (f: IrFunction) => f.name.startsWith("%dyn.class.");
  const helpers = functions.filter(isHelper);
  if (helpers.length === 0) return functions;
  const { functions: _all, ...tables } = mod;
  const roots = [JSON.stringify(tables), ...functions.filter((f) => !isHelper(f)).map((f) => JSON.stringify(f.body))];
  const live = new Set<string>();
  const pending: IrFunction[] = [];
  for (const h of helpers) if (roots.some((t) => t.includes(JSON.stringify(h.name)))) { live.add(h.name); pending.push(h); }
  while (pending.length) {
    const body = JSON.stringify(pending.pop()!.body);
    for (const h of helpers) if (!live.has(h.name) && body.includes(JSON.stringify(h.name))) { live.add(h.name); pending.push(h); }
  }
  return functions.filter((f) => !isHelper(f) || live.has(f.name));
}

const withBody = (f: IrFunction, body: IrStmt[]): IrFunction => ({ ...f, body });
const ref = (f: IrFunction, k: number): IrExpr => ({ kind: "varRef", localId: f.params[k]!.localId, type: f.params[k]!.type, loc: f.loc });
const str = (value: string, loc: SrcLoc): IrExpr => ({ kind: "strLit", value, type: STRING, loc });
const hostCall = (name: string, operands: IrExpr[], type: IrType, loc: SrcLoc): IrExpr =>
  ({ kind: "libCall", fn: "host.call", args: [str(KERNEL_HOST_MODULE, loc), str(name, loc), ...operands], type, loc } as IrExpr);

function laneBody(f: IrFunction): IrStmt[] {
  return [{ kind: "return", value: hostCall("lane", [ref(f, 0)], F64, f.loc), loc: f.loc }];
}

const JSVAL: IrType = { kind: "jsval" };
/** The library's `unknown` (a dyn) as a page value, where the build has page values: the browser profile's native
 * dyn, where a dyn holding a page object marshals back to that object. Null elsewhere. */
const pageIn = (e: IrExpr): IrExpr | null =>
  e.type.kind === "jsval" ? e : e.type.kind === "dyn" && browserTarget() && nativeDyn() ? { kind: "jsMarshal", value: e, type: JSVAL, loc: e.loc } as IrExpr : null;
/** A page value result in the member's declared type (`unknown`: wrapped by reference). */
const pageOut = (call: IrExpr, t: IrType): IrExpr | null =>
  t.kind === "jsval" ? call : t.kind === "dyn" && browserTarget() && nativeDyn() ? { kind: "dynFromJsval", value: { ...call, type: JSVAL }, type: t, loc: call.loc } as IrExpr : null;

/** The lowered body of one library member, or null to keep the library's. */
function memberBody(member: string, f: IrFunction, classes: ReadonlyMap<string, IrClassDef>,
  shapes: ReadonlyMap<string, readonly { name: string; type: IrType }[]>): IrStmt[] | null {
  const p = f.params, loc = f.loc;
  const ret = (value: IrExpr): IrStmt[] => [{ kind: "return", value, loc }];
  switch (member) {
    case "kernelLane": return p.length === 1 ? laneBody(f) : null;
    case "kernelDispatch": return p.length === 4 ? dispatchBody(f, classes, shapes, 3, "dispatch", 3) : null;
    case "kernelAccepts": return p.length === 3 ? dispatchBody(f, classes, shapes, 2, "check", 2) : null;
    // A binding the host cannot receive cannot be resident, so the CPU copy is current: true.
    case "kernelCpuRun": return p.length === 3 ? dispatchBody(f, classes, shapes, 2, "cpu", 2, true) : null;
    case "kernelResident": case "kernelResidentWrite": case "kernelResidentRead": {
      if (p.length !== 2) return null;
      const b = bindingValue(ref(f, 1), classes, loc);
      const name = member === "kernelResident" ? "resident" : member === "kernelResidentWrite" ? "write" : "read";
      if (b === null) return member === "kernelResident" ? ret({ kind: "numLit", value: 0, type: F64, loc } as IrExpr)
        : member === "kernelResidentWrite" ? [] : ret({ kind: "intrinsic", name: "promise.resolve", args: [], type: f.returnType, loc } as IrExpr);
      const call = hostCall(`${name}.${b.kind}`, [ref(f, 0), b.value], f.returnType, loc);
      return member === "kernelResidentWrite" ? [{ kind: "exprStmt", expr: call, loc } as IrStmt] : ret(call);
    }
    case "kernelResidentRelease":
      return p.length === 1 ? [{ kind: "exprStmt", expr: hostCall("release", [ref(f, 0)], f.returnType, loc), loc } as IrStmt] : null;
    case "kernelResidentBuffer": {
      if (p.length !== 1) return null;
      const out = pageOut(hostCall("buffer", [ref(f, 0)], JSVAL, loc), f.returnType);
      return out === null ? null : ret(out);
    }
    case "kernelResidentCopy": {
      const dst = p.length === 5 ? pageIn(ref(f, 1)) : null;
      return dst === null ? null : ret(hostCall("copy", [ref(f, 0), dst, ref(f, 2), ref(f, 3), ref(f, 4)], f.returnType, loc));
    }
    case "useKernelDevice": {
      const device = p.length === 1 ? pageIn(ref(f, 0)) : null;
      return device === null ? null : ret(hostCall("device", [device], f.returnType, loc));
    }
    default: return null;
  }
}

/** One binding as the host receives it, with its signature letter, or null when it cannot cross. */
function bindingValue(value: IrExpr, classes: ReadonlyMap<string, IrClassDef>, loc: SrcLoc): { value: IrExpr; kind: string } | null {
  const t = value.type;
  if (t.kind === "f64") return { value, kind: "n" };
  if (t.kind === "bytes") return { value, kind: "b" };
  if (t.kind === "object") {
    // A layout view: the class's one DataView field (named `view` when there are several).
    const cls = classes.get(t.className);
    const views = (cls?.fields ?? []).filter((x) => x.type.kind === "bytes");
    const field = views.find((x) => x.name === "view") ?? (views.length === 1 ? views[0] : undefined);
    if (cls === undefined || field === undefined) return null;
    return { value: { kind: "fieldGet", obj: value, className: cls.name, field: field.name, type: field.type, loc } as IrExpr, kind: "b" };
  }
  return null;
}

/** `kernelDispatch` (a promise; the host's `dispatch.<kinds>`) or `kernelAccepts` (a boolean; `check.<kinds>`): the
 * leading parameters as given, then the record `io` (parameter `ioAt`) binding by binding. */
function dispatchBody(f: IrFunction, classes: ReadonlyMap<string, IrClassDef>, shapes: ReadonlyMap<string, readonly { name: string; type: IrType }[]>,
  ioAt: number, importName: string, leading: number, unpassable = false): IrStmt[] {
  const loc = f.loc;
  const fallback: IrExpr = f.returnType.kind === "bool" ? { kind: "boolLit", value: unpassable, type: f.returnType, loc } as IrExpr
    : { kind: "intrinsic", name: "promise.resolve", args: [], type: f.returnType, loc } as IrExpr;
  const resolved: IrStmt[] = [{ kind: "return", value: fallback, loc }];
  const param = f.params[ioAt]!;
  const fields = param.type.kind === "record" ? shapes.get(param.type.shapeId) : undefined;
  if (param.type.kind !== "record" || fields === undefined) return resolved;
  const io = ref(f, ioAt);
  const operands: IrExpr[] = Array.from({ length: leading }, (_, k) => ref(f, k));
  const kinds: string[] = [];
  for (const field of fields) {
    const read = { kind: "recordGet", obj: io, shapeId: param.type.shapeId, field: field.name, type: field.type, loc } as IrExpr;
    const b = bindingValue(read, classes, loc);
    if (b === null) return resolved;
    operands.push(str(field.name, loc), b.value);
    kinds.push(b.kind);
  }
  return [{ kind: "return", value: hostCall(`${importName}.${kinds.join("")}`, operands, f.returnType, loc), loc }];
}
