/* The weak library on the native backend (packages/intrinsics/weak.ts): its primitives call the runtime's weak id
 * tables (scr_weak_ids.c). The table holds no reference. A class whose instances the program enters, and each of its
 * subclasses, tells the table as an instance is freed (LlClassMeta.weakIds). */
import { intrinsicModule, weakIdsMember } from "../../ir/intrinsic-libraries.js";
import type { IrExpr, IrIntrinsicModule, IrModule, IrType } from "../../ir/ir.js";
import { everyStmtList } from "../../ir/traverse.js";
import type { LlValue, LlvmEmitterContext } from "./expr-context.js";
import { retainSym } from "./shapes.js";
import { LlvmUnsupportedError } from "./unsupported.js";

type CallExpr = IrExpr & { kind: "call" };

/** The classes whose instances the module enters in a weak table, by static type. */
export function weakIdsClasses(mod: IrModule): Set<string> {
  const classes = new Set<string>();
  const lib = intrinsicModule(mod, "weak");
  if (!lib) return classes;
  for (const fn of mod.functions)
    everyStmtList(fn.body, {
      stmt: () => true,
      expr: (e) => {
        if (e.kind === "call" && weakIdsMember(lib, e.callee) === "weakHold" && e.args[3]!.type.kind === "object") classes.add(e.args[3]!.type.className);
        return true;
      },
    });
  return classes;
}

/** Lines that tell the weak tables the object `%o` is being freed. */
export function weakIdsDisposedLines(host: { declare(line: string): void }): string[] {
  host.declare(`declare void @scr_weak_ids_disposed(ptr)`);
  return [`  call void @scr_weak_ids_disposed(ptr %o)`];
}

const libraries = new WeakMap<IrModule, IrIntrinsicModule | null>();

function checkClass(host: LlvmEmitterContext, type: IrType, e: CallExpr): void {
  const meta = type.kind === "object" ? host.classMeta.get(type.className) : undefined;
  if (meta === undefined || meta.def.runtime === true)
    throw new LlvmUnsupportedError(`WeakIds of ${type.kind === "object" ? type.className : type.kind} values (only instances of a class the program declares)`, e.loc);
  if (host.programLifetime.has(meta.root.def.name))
    throw new LlvmUnsupportedError(`WeakIds of ${meta.def.name}, a ProgramLifetime class, whose instances are never freed one by one`, e.loc);
}

/** The call's value, or null when it is not a call of the weak library. */
export function emitWeakIdsCall(host: LlvmEmitterContext, e: CallExpr): LlValue | null {
  let lib = libraries.get(host.mod);
  if (lib === undefined) libraries.set(host.mod, (lib = intrinsicModule(host.mod, "weak")));
  const member = weakIdsMember(lib, e.callee);
  if (member === null) return null;
  const B = host.B;
  const call = (type: string, fn: string, args: { type: string; name: string }[]): string => {
    host.declare(`declare ${type} @${fn}(${args.map((a) => a.type).join(", ")})`);
    const text = `call ${type} @${fn}(${args.map((a) => `${a.type} ${a.name}`).join(", ")})`;
    if (type === "void") {
      B.line(text);
      return "";
    }
    const t = B.tmp();
    B.line(`${t} = ${text}`);
    return t;
  };
  const number = (arg: IrExpr) => ({ type: "double", name: host.emitExpr(arg).name });
  switch (member) {
    case "weakOpen":
      return { name: call("double", "scr_weak_ids_open", []), type: e.type };
    case "weakHold": {
      checkClass(host, e.args[3]!.type, e);
      const table = number(e.args[1]!), id = number(e.args[2]!);
      return { name: call("void", "scr_weak_ids_hold", [table, id, { type: "ptr", name: host.emitExpr(e.args[3]!).name }]), type: e.type };
    }
    case "weakHas": {
      const found = call("ptr", "scr_weak_ids_find", [number(e.args[0]!), number(e.args[1]!)]), t = B.tmp();
      B.line(`${t} = icmp ne ptr ${found}, null`);
      return { name: t, type: e.type };
    }
    case "weakFind": {
      checkClass(host, e.type, e);
      const found = call("ptr", "scr_weak_ids_find", [number(e.args[1]!), number(e.args[2]!)]), t = B.tmp();
      B.line(`${t} = call ptr ${retainSym(host.shapeHost, e.type)}(ptr ${found})`);
      return host.own({ name: t, type: e.type });
    }
    case "weakDead":
      return { name: call("double", "scr_weak_ids_dead", [number(e.args[0]!)]), type: e.type };
    case "weakSize":
      return { name: call("double", "scr_weak_ids_size", [number(e.args[0]!)]), type: e.type };
  }
}
