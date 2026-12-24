// Members a program redefines on a class's prototype view (esbuild's __decorateElement and the like: the descriptor read,
// its function wrapped, the descriptor defined back): what instances run, as JavaScript looks a member up on the prototype.
import { dirname, relative } from "node:path";
import { BOOL, DYN, F64, STRING, typeKey, type IrExpr, type IrFunction, type IrStmt, type SrcLoc } from "../../ir/ir.js";
import { dynUndefinedExpr, varRef } from "../../ir/build.js";
import { llvmLaneTarget, nativeDyn, wasmGcLaneTarget } from "../browser-target.js";
import { recordBuildNote } from "../build-notes.js";
import { typedPortFile } from "../typed-ports.js";
import { findMethodOn, type ClassInfo } from "./lower-classes.js";
import type { Lowerer } from "./lowerer.js";
import { keyedHelperName } from "./stable-names.js";

/** One-shot: set by a prototype view's own function (a thunk that calls the compiled member) right before the call, so the
 * member runs its own body for it instead of the replacement that wraps that very function. */
const BYPASS = "%g.%prototype.member.bypass";

/** Whether prototype views are marked and a guarded member compares the runtime's epoch: the LLVM lane, and WasmGC's native
 * object runtime (dyn-object.ts SHAPE_GUARD), where SCRIPTC_NO_WASMGC_PROTOTYPE_EPOCH=1 has every member ask its views at
 * every call instead (an A/B switch). */
export const keepsEpoch = (): boolean => llvmLaneTarget() ||
  nativeDyn() && wasmGcLaneTarget() && process.env["SCRIPTC_NO_WASMGC_PROTOTYPE_EPOCH"] !== "1";

/** The parameter modes a guard passes on as they are (one argument each), and those of a last parameter it spreads. */
const PLAIN_MODES = new Set(["required", "omittable"]);
const REST_MODES = new Set(["rest", "dynRest"]);

/** Why the guard cannot cover a member (null: it can). */
function uncoverable(fn: IrFunction): string | null {
  if (fn.async && fn.generator) return "is an async generator";
  if (fn.async) return "is async";
  if (fn.generator) return "is a generator";
  const modes = fn.paramModes ?? [];
  if (modes.includes("arguments")) return "reads `arguments`";
  if (modes.some((mode, i) => !PLAIN_MODES.has(mode) && !(REST_MODES.has(mode) && i === modes.length - 1))) return "takes a rest parameter of page values";
  const self = fn.params[0];
  if (self?.type.kind !== "object") return `has a receiver of kind ${self?.type.kind ?? "none"}`;
  return null;
}

/** The compile note for a member the guard cannot cover: the program redefines prototype members, and a redefinition of
 * this one is not seen. A member of a typed port the compiler supplies (typed-ports.ts) gets none, as the app's authors
 * cannot act on it, unless SCRIPTC_GUARD_NOTES=all asks for every note (the ports' own list is pinned by a test,
 * tests/harness/redefined-members-ports.test.ts). */
function noteUncovered(lowerer: Lowerer, info: ClassInfo, member: { key: string; kind: string }, why: string): void {
  const file = info.decl?.getSourceFile();
  if (file && process.env["SCRIPTC_GUARD_NOTES"] !== "all" && typedPortFile(file.fileName)) return;
  // The class's file from the entry's folder, or in full when that climbs far (a port the compiler supplies).
  const near = file ? relative(dirname(lowerer.entry.fileName), file.fileName) : "";
  const at = info.decl && file
    ? ` (class at ${near.startsWith("../../../../") ? file.fileName : near}:${file.getLineAndCharacterOfPosition(info.decl.getStart()).line + 1})` : "";
  const shown = `${info.def.jsName || info.def.name}.prototype.${member.key}${member.kind === "value" ? "" : ` (${member.kind}ter)`}`;
  recordBuildNote(`${shown}${at} ${why}, so the redefined-members guard does not cover it: the program redefines prototype ` +
    "members, and instances keep running this member's compiled body after a redefinition");
}

/** `%redefined.replacement(view, key, kind, original)`: the function a view's member holds now (its value, getter or setter,
 * by `kind`) when that is no longer `original`, the function it first held; undefined otherwise. One helper for every
 * guarded member. */
const REPLACEMENT = "%redefined.replacement";

/** The helpers made for a lowering: the replacement helper, and a call helper per member signature. */
const madeHelpers = new WeakMap<Lowerer, Set<string>>();

function replacementHelper(lowerer: Lowerer, loc: SrcLoc): string {
  const made = madeHelpers.get(lowerer) ?? new Set<string>();
  madeHelpers.set(lowerer, made);
  if (made.has(REPLACEMENT)) return REPLACEMENT;
  made.add(REPLACEMENT);
  const params = [["view", DYN], ["key", DYN], ["kind", STRING], ["original", DYN]] as const;
  const held = varRef("held", DYN, loc);
  const fn: IrFunction = {
    name: REPLACEMENT, returnType: DYN, loc,
    params: params.map(([id, type]) => ({ localId: id, name: id, type })),
    locals: [...params.map(([id, type]) => ({ id, name: id, type, mutable: false })), { id: "held", name: "held", type: DYN, mutable: false }],
    body: [
      { kind: "varDecl", localId: "held", init: { kind: "dynKeyGet", optional: true, key: varRef("kind", STRING, loc),
        value: { kind: "libCall", fn: "dyn.getOwnPropertyDescriptor", args: [varRef("view", DYN, loc), varRef("key", DYN, loc)], type: DYN, loc }, type: DYN, loc }, loc },
      { kind: "if", cond: { kind: "logical", op: "&&",
        left: { kind: "dynScalarEq", left: held, right: varRef("original", DYN, loc), negated: true, identity: true, type: BOOL, loc },
        right: { kind: "dynTest", test: "function", value: held, type: BOOL, loc }, type: BOOL, loc },
      then: [{ kind: "return", value: held, loc }], else_: null, loc },
      { kind: "return", value: dynUndefinedExpr(loc), loc },
    ],
  };
  lowerer.shareHelper(fn);
  lowerer.liftedFns.push(fn);
  return REPLACEMENT;
}

/** `%redefined.call.<signature>(replacement, receiver, ...params)`: the replacement called with the receiver and the member's
 * arguments as untyped values, and its result as the member's type. One helper for every member of the same parameter and
 * result types. */
function callHelper(lowerer: Lowerer, member: IrFunction, loc: SrcLoc): string {
  const params = member.params.slice(1);
  // A rest parameter (the last) spreads into the replacement's arguments, as the caller's arguments were.
  const rest = REST_MODES.has(member.paramModes?.at(-1) ?? "") && params.length > 0 ? params.length - 1 : -1;
  const name = keyedHelperName(lowerer, "%redefined.call", JSON.stringify([params.map((param) => typeKey(param.type)), typeKey(member.returnType), ...(rest >= 0 ? ["rest"] : [])]));
  const made = madeHelpers.get(lowerer) ?? new Set<string>();
  madeHelpers.set(lowerer, made);
  if (made.has(name)) return name;
  made.add(name);
  const args = params.map((param, i) => ({ localId: `p.${i}`, name: param.name, type: param.type }));
  const call: IrExpr = { kind: "dynCall", callee: varRef("replacement", DYN, loc), receiver: varRef("receiver", DYN, loc), calleeName: "replacement",
    args: args.map((arg) => lowerer.coerceToExpected(varRef(arg.localId, arg.type, loc), DYN)),
    ...(rest >= 0 ? { spreads: [{ arg: rest, what: args[rest]!.name }] } : {}), type: DYN, loc };
  const fn: IrFunction = {
    name, returnType: member.returnType, loc,
    params: [{ localId: "replacement", name: "replacement", type: DYN }, { localId: "receiver", name: "receiver", type: DYN }, ...args],
    locals: [{ id: "replacement", name: "replacement", type: DYN, mutable: false }, { id: "receiver", name: "receiver", type: DYN, mutable: false },
      ...args.map((arg) => ({ id: arg.localId, name: arg.name, type: arg.type, mutable: false }))],
    body: member.returnType.kind === "void"
      ? [{ kind: "exprStmt", expr: call, loc }, { kind: "return", value: null, loc }]
      : [{ kind: "return", value: lowerer.coerceToExpected(call, member.returnType), loc }],
  };
  lowerer.shareHelper(fn);
  lowerer.liftedFns.push(fn);
  return name;
}

/** Guards the members of every class whose complete prototype view the program builds (reflectClassPrototype), in a program
 * that also defines properties on untyped values or writes them (by name: `names`, the members under those names only): each such member, at entry, asks the view for its member and, when that is
 * no longer the function the view first held, calls it with the instance and the arguments instead. Where the runtime keeps an epoch (keepsEpoch) the
 * view, once built, is marked (dyn.guardPrototype), and the runtime advances an epoch whenever any marked member changes
 * (dyn.prototypeEpoch). Each member keeps the epoch at which it last found itself unreplaced (%g.%prototype.checked.<class>.
 * <member>): while the two agree the member's guard is one comparison, and when they differ the member asks in a function
 * of its own: on the LLVM lane %redefined.slow.<class>.<member>, which keeps the new epoch and runs the member's body
 * through the bypass when nothing replaced it; on WasmGC %redefined.ask.<class>.<member>, which keeps the new epoch and
 * answers what replaced it, for the member to call. So one class's redefinition costs every other guarded member one question, and only a member
 * that was replaced keeps asking. The question and the call are shared helpers, one for all members and one per
 * signature. `guarded` names the members already guarded (one call per dispatch wave). True when it changed any function. */
export function guardRedefinedMembers(lowerer: Lowerer, functions: readonly IrFunction[], guarded: Set<string>, names?: ReadonlySet<string>): boolean {
  let changed = false;
  let byName: Map<string, IrFunction> | undefined;
  const marked = keepsEpoch();
  // WasmGC's form of the guard with an epoch: the member's slow function answers the replacement instead of calling it.
  const answered = marked && !llvmLaneTarget();
  for (const info of lowerer.classes.values()) {
    const helperName = info.def.prototypeDataHelper;
    if (!info.prototypeReflectionReady || !info.reflectedMembers?.length || !helperName) continue;
    const helper = lowerer.liftedFnNamed(helperName);
    const init = helper?.body[0];
    if (init?.kind !== "if") continue;
    let guardedHere = false;
    for (const member of info.reflectedMembers) {
      const name = `%${info.def.name}.${member.method}`;
      // (A program that only writes untyped values by name: the members under those names.)
      if (guarded.has(name) || names !== undefined && !names.has(member.key)) continue;
      byName ??= new Map(functions.map((fn) => [fn.name, fn]));
      const fn = byName.get(name);
      if (!fn) continue;
      guarded.add(name);
      const self = fn.params[0];
      const why = uncoverable(fn);
      if (why !== null || self?.type.kind !== "object") {
        noteUncovered(lowerer, info, member, why ?? "has no receiver");
        continue;
      }
      const loc = fn.loc;
      if (!lowerer.globalsList.some((global) => global.id === BYPASS))
        lowerer.globalsList.push({ id: BYPASS, name: "%prototype.member.bypass", type: BOOL, mutable: true });
      // The function the view first held for the member, read back once the view is built.
      const original = `%g.%prototype.member.${info.def.name}.${member.method}`;
      lowerer.globalsList.push({ id: original, name: `${info.def.jsName ?? info.def.name}.prototype.${member.method}`, type: DYN, mutable: true });
      const view = varRef(`%g.${helperName}`, DYN, loc);
      const key: IrExpr = { kind: "dynFrom", value: { kind: "strLit", value: member.key, type: STRING, loc }, type: DYN, loc };
      const kind: IrExpr = { kind: "strLit", value: member.kind, type: STRING, loc };
      init.then.push({ kind: "assign", localId: original, value: { kind: "dynKeyGet", optional: true, key: kind,
        value: { kind: "libCall", fn: "dyn.getOwnPropertyDescriptor", args: [view, key], type: DYN, loc }, type: DYN, loc }, loc });
      guardedHere = true;
      // The question and the call, over the parameters of the function that holds them: first the views of the subclasses
      // that inherit the member (a block each wave refreshes, refreshInherited), then the class's own view. On the LLVM
      // lane the block also says whether any of those views holds a function for the member (`shadowed`): the member then
      // keeps asking, whatever the receiver, as the epoch it keeps says only that no view replaced it.
      const site: InheritedSite = { host: "", info, method: member.method, member: fn.name, key, kind, loc };
      const asked = (host: IrFunction, shadowed?: string): IrStmt[] => {
        site.host = host.name;
        if (shadowed) site.shadowed = shadowed;
        if (answered) site.answers = true;
        sitesOf(lowerer).push(site);
        return [{ kind: "block", labels: [INHERITED], body: [], loc },
          askView(lowerer, host, fn, helperName, key, kind, varRef(original, DYN, loc), answered, loc)];
      };
      const bypass = (on: boolean): IrStmt => ({ kind: "assign", localId: BYPASS, value: { kind: "boolLit", value: on, type: BOOL, loc }, loc });
      // The runtime's epoch at which this member last found itself unreplaced (LLVM lane).
      const checked = `%g.%prototype.checked.${info.def.name}.${member.method}`;
      if (answered) {
        // The member asks only when the runtime's epoch has moved since it last found itself unreplaced (some marked view
        // changed), and then through a function of its own that answers what replaced it for this receiver, undefined when
        // nothing did. That function keeps the epoch once no view holds a function for the member; while one does (for this
        // receiver or another) the member keeps asking. The member makes the call, or goes on into its body.
        lowerer.globalsList.push({ id: checked, name: `${info.def.jsName ?? info.def.name}.prototype.${member.method} (checked)`, type: F64, mutable: true });
        const shadowed = "%redefined.shadowed", receiver = { ...fn.params[0]! };
        const ask: IrFunction = { name: `%redefined.ask.${info.def.name}.${member.method}`, params: [receiver], returnType: DYN, loc,
          locals: [{ id: receiver.localId, name: receiver.name, type: receiver.type, mutable: false },
            { id: shadowed, name: shadowed, type: BOOL, mutable: true }], body: [] };
        ask.body.push({ kind: "varDecl", localId: shadowed, init: { kind: "boolLit", value: false, type: BOOL, loc }, loc },
          ...asked(ask, shadowed),
          { kind: "if", cond: { kind: "unary", op: "!", operand: varRef(shadowed, BOOL, loc), type: BOOL, loc },
            then: [{ kind: "assign", localId: checked, value: epoch(loc), loc }], else_: null, loc },
          { kind: "return", value: dynUndefinedExpr(loc), loc });
        lowerer.liftedFns.push(ask);
        const local = `%redefined.${fn.locals.length}`;
        fn.locals.push({ id: local, name: local, type: DYN, mutable: true });
        const held = varRef(local, DYN, loc);
        fn.body.unshift({ kind: "if", cond: moved(checked, loc), then: [
          { kind: "if", cond: varRef(BYPASS, BOOL, loc), then: [bypass(false)], else_: [
            { kind: "varDecl", localId: local, init: { kind: "call", callee: ask.name, args: [varRef(self.localId, self.type, loc)], type: DYN, loc }, loc },
            { kind: "if", cond: { kind: "dynTest", test: "function", value: held, type: BOOL, loc }, then: replacementCall(lowerer, held, fn, fn, loc), else_: null, loc },
          ], loc },
        ], else_: null, loc });
      } else if (marked) {
        // The member asks only when the runtime's epoch has moved since it last found itself unreplaced (some marked member
        // changed somewhere), and then in a function of its own: when nothing replaced it, that function keeps the epoch and
        // runs the member, whose own path is again one test. A member that was replaced keeps asking, and calls the replacement.
        lowerer.globalsList.push({ id: checked, name: `${info.def.jsName ?? info.def.name}.prototype.${member.method} (checked)`, type: F64, mutable: true });
        const params = fn.params.map((param) => ({ ...param }));
        const shadowed = "%redefined.shadowed";
        const slow: IrFunction = { name: `%redefined.slow.${info.def.name}.${member.method}`, params, returnType: fn.returnType, loc,
          locals: [...params.map((param) => ({ id: param.localId, name: param.name, type: param.type, mutable: false })),
            { id: shadowed, name: shadowed, type: BOOL, mutable: true }], body: [] };
        slow.body.push({ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.guardAsked", args: [], type: { kind: "void" }, loc }, loc },
          { kind: "varDecl", localId: shadowed, init: { kind: "boolLit", value: false, type: BOOL, loc }, loc },
          ...asked(slow, shadowed),
          // Unreplaced for every receiver: the member keeps the epoch, and its own test passes. Shadowed below: the epoch it
          // keeps stays old, so it runs its body through the bypass.
          { kind: "if", cond: { kind: "unary", op: "!", operand: varRef(shadowed, BOOL, loc), type: BOOL, loc },
            then: [{ kind: "assign", localId: checked, value: epoch(loc), loc }], else_: [bypass(true)], loc },
          ...returned({ kind: "call", callee: fn.name, args: params.map((param) => varRef(param.localId, param.type, loc)), type: fn.returnType, loc }, fn, loc));
        lowerer.liftedFns.push(slow);
        fn.body.unshift({ kind: "if", cond: moved(checked, loc), then: [
          { kind: "if", cond: varRef(BYPASS, BOOL, loc), then: [bypass(false)],
            else_: returned({ kind: "call", callee: slow.name, args: fn.params.map((param) => varRef(param.localId, param.type, loc)), type: fn.returnType, loc }, fn, loc), loc },
        ], else_: null, loc });
      } else {
        // Without an epoch (engine dyn, or the A/B switch) the member asks the views every time.
        fn.body.unshift({ kind: "if", cond: varRef(BYPASS, BOOL, loc), then: [bypass(false)], else_: asked(fn), loc });
      }
      // A view function that calls the compiled member (a member that uses `super` or private names): the member runs its own
      // body for it, so a replacement that calls the function it wraps reaches that body, not itself again.
      const thunk = member.thunk ? lowerer.liftedFnNamed(member.thunk) : undefined;
      if (thunk) bypassThunk(thunk, name, marked ? checked : null);
      changed = true;
    }
    // The view, built and its members' first functions read, is marked last: a change to one of them from now on advances
    // the runtime's epoch. (A later wave that guards more members moves the mark after their reads.)
    if (marked && guardedHere) markView(lowerer, helperName);
  }
  if (refreshInherited(lowerer, functions, marked)) changed = true;
  return changed;
}

/** Marks a class's prototype view at the end of its initialization (dyn.guardPrototype), moving an earlier mark there.
 * False when the helper has no initialization to mark. */
export function markView(lowerer: Lowerer, helperName: string): boolean {
  const init = lowerer.liftedFnNamed(helperName)?.body[0];
  if (init?.kind !== "if") return false;
  const loc = init.loc;
  const at = init.then.findIndex((statement) => statement.kind === "exprStmt" && statement.expr.kind === "libCall" && statement.expr.fn === "dyn.guardPrototype");
  if (at >= 0) init.then.splice(at, 1);
  init.then.push({ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.guardPrototype", args: [varRef(`%g.${helperName}`, DYN, loc)], type: { kind: "void" }, loc }, loc });
  return true;
}

/** A view's answer for a member: the function it holds now under `key` (its value, getter or setter, by `kind`) when that
 * is not `original`; undefined otherwise. On WasmGC under native dyn the view's own entry is read in place
 * (dyn.ownMember, a shared helper per kind); elsewhere the shared helper builds the property's descriptor and reads its
 * field by name, which every guarded call paid for. */
function question(lowerer: Lowerer, view: IrExpr, key: IrExpr, kind: IrExpr, original: IrExpr, loc: SrcLoc): IrExpr {
  const constantKey = key.kind === "dynFrom" && key.value.kind === "strLit" ? key.value.value : null;
  const constantKind = kind.kind === "strLit" ? ["value", "get", "set"].indexOf(kind.value) : -1;
  return nativeDyn() && wasmGcLaneTarget() && !llvmLaneTarget() && constantKey !== null && constantKind >= 0
    ? { kind: "libCall", fn: "dyn.ownMember", args: [view, { kind: "strLit", value: constantKey, type: STRING, loc }, { kind: "numLit", value: constantKind, type: F64, loc }, original], type: DYN, loc }
    : { kind: "call", callee: replacementHelper(lowerer, loc), args: [view, key, kind, original], type: DYN, loc };
}

/** `return call(replacement, this, ...args)`: what replaced `member`, called over the parameters of `host`. */
function replacementCall(lowerer: Lowerer, replacement: IrExpr, host: IrFunction, member: IrFunction, loc: SrcLoc): IrStmt[] {
  const [self, ...rest] = host.params;
  return returned({ kind: "call", callee: callHelper(lowerer, member, loc), type: member.returnType, loc,
    args: [replacement, lowerer.coerceToExpected(varRef(self!.localId, self!.type, loc), DYN), ...rest.map((param) => varRef(param.localId, param.type, loc))] }, member, loc);
}

/** `if (<view ready>) { r = replacement(view, key, kind, original); if (r is a function) return call(r, this, ...args) }`:
 * the question of one view, and the call of what replaced the member there, over the parameters of `host`. With `answers`
 * the host answers the replacement itself (`return r`) and the member calls it. */
function askView(lowerer: Lowerer, host: IrFunction, member: IrFunction, helperName: string, key: IrExpr, kind: IrExpr, original: IrExpr, answers: boolean, loc: SrcLoc): IrStmt {
  const local = `%redefined.${host.locals.length}`;
  host.locals.push({ id: local, name: local, type: DYN, mutable: true });
  const replacement = varRef(local, DYN, loc);
  return { kind: "if", cond: varRef(`%g.${helperName}.ready`, BOOL, loc), then: [
    { kind: "varDecl", localId: local, init: question(lowerer, varRef(`%g.${helperName}`, DYN, loc), key, kind, original, loc), loc },
    { kind: "if", cond: { kind: "dynTest", test: "function", value: replacement, type: BOOL, loc },
      then: answers ? [{ kind: "return", value: replacement, loc }] : replacementCall(lowerer, replacement, host, member, loc), else_: null, loc },
  ], else_: null, loc };
}

/** The label of the block, in each function that asks for a guarded member, that asks the views of the subclasses which
 * inherit it. */
const INHERITED = "%redefined.inherited";

/** A function that asks for a guarded member (its slow function, or the member itself on WasmGC), and what it asks. */
interface InheritedSite {
  host: string; info: ClassInfo; method: string; member: string; key: IrExpr; kind: IrExpr; loc: SrcLoc;
  /** The host's local that says a subclass's view holds a function for the member (LLVM lane). */
  shadowed?: string;
  /** The host answers the replacement and the member calls it (WasmGC with an epoch). */
  answers?: boolean;
  /** The views the block asks now, by class name. */
  asked?: string;
}

const sites = new WeakMap<Lowerer, InheritedSite[]>();
function sitesOf(lowerer: Lowerer): InheritedSite[] {
  const list = sites.get(lowerer) ?? [];
  sites.set(lowerer, list);
  return list;
}

/** The classes below `info` whose prototype views the program has built and whose instances run `info`'s `method` (they
 * inherit it, and no class between declares it), deepest first. A member the program defines on one of those views is
 * what such an instance runs, as JavaScript looks the member up from the instance's own prototype; and a call through
 * `super` from a subclass that declares the member looks it up from that subclass's base, which is one of these or the
 * declaring class. */
function inheritingViews(lowerer: Lowerer, info: ClassInfo, method: string): ClassInfo[] {
  const found: { info: ClassInfo; depth: number }[] = [];
  const walk = (parent: ClassInfo, depth: number): void => {
    for (const child of parent.subclasses) {
      if (findMethodOn(lowerer, child, method)?.declarer !== info) continue;
      if (child.prototypeReflectionReady && child.def.prototypeDataHelper) found.push({ info: child, depth });
      walk(child, depth + 1);
    }
  };
  walk(info, 1);
  return found.sort((a, b) => b.depth - a.depth || a.info.def.name.localeCompare(b.info.def.name)).map((c) => c.info);
}

/** Fills each asking function's block with the questions of the views that inherit its member, as the program has built
 * them so far (a later dispatch wave may build more), and marks those views: a member added to a marked view advances the
 * runtime's epoch (the runtime's dictionary append), so the guarded members ask again. True when it changed a function. */
function refreshInherited(lowerer: Lowerer, functions: readonly IrFunction[], marked: boolean): boolean {
  let changed = false;
  for (const site of sites.get(lowerer) ?? []) {
    const views = inheritingViews(lowerer, site.info, site.method);
    const asked = views.map((view) => view.def.name).join(",");
    if (asked === (site.asked ?? "")) continue;
    const host = lowerer.liftedFnNamed(site.host) ?? functions.find((fn) => fn.name === site.host);
    const member = functions.find((fn) => fn.name === site.member) ?? lowerer.liftedFnNamed(site.member);
    const block = host && findBlock(host.body);
    if (!host || !member || !block) continue;
    site.asked = asked;
    const self = host.params[0]!, loc = site.loc;
    // Each view, deepest first: a function it holds for the member is what an instance of its class (or below) runs.
    block.body = views.map((view): IrStmt => {
      const local = `%redefined.${host.locals.length}`, helper = view.def.prototypeDataHelper!;
      host.locals.push({ id: local, name: local, type: DYN, mutable: true });
      const held = varRef(local, DYN, loc);
      const mine: IrStmt = { kind: "if", cond: { kind: "instanceOf", value: varRef(self.localId, self.type, loc), className: view.def.name, type: BOOL, loc },
        then: site.answers ? [{ kind: "return", value: held, loc }] : replacementCall(lowerer, held, host, member, loc), else_: null, loc };
      return { kind: "if", cond: varRef(`%g.${helper}.ready`, BOOL, loc), then: [
        { kind: "varDecl", localId: local, init: question(lowerer, varRef(`%g.${helper}`, DYN, loc), site.key, site.kind, dynUndefinedExpr(loc), loc), loc },
        { kind: "if", cond: { kind: "dynTest", test: "function", value: held, type: BOOL, loc }, then: [
          ...(site.shadowed ? [{ kind: "assign", localId: site.shadowed, value: { kind: "boolLit", value: true, type: BOOL, loc }, loc } as IrStmt] : []),
          mine,
        ], else_: null, loc },
      ], else_: null, loc };
    });
    if (marked) for (const view of views) markView(lowerer, view.def.prototypeDataHelper!);
    changed = true;
  }
  return changed;
}

/** The block labelled INHERITED among `body`'s statements and those of its ifs. */
function findBlock(body: readonly IrStmt[]): Extract<IrStmt, { kind: "block" }> | null {
  for (const statement of body) {
    if (statement.kind === "block" && statement.labels?.includes(INHERITED)) return statement;
    if (statement.kind === "if") {
      const found = findBlock(statement.then) ?? (statement.else_ ? findBlock(statement.else_) : null);
      if (found) return found;
    }
  }
  return null;
}

/** The runtime's epoch (dyn.prototypeEpoch), and whether it has moved since a member's `checked` epoch: the test a member and
 * its view's thunk make (NaN, the epoch once a view could not be marked, never equals one, so its members always ask). */
const epoch = (loc: SrcLoc): IrExpr => ({ kind: "libCall", fn: "dyn.prototypeEpoch", args: [], type: F64, loc });
const moved = (checked: string, loc: SrcLoc): IrExpr => ({ kind: "bin", op: "!==", left: epoch(loc), right: varRef(checked, F64, loc), type: BOOL, loc });

/** `return <call>`, or the call and a bare return for a member without a result. */
function returned(call: IrExpr, member: IrFunction, loc: SrcLoc): IrStmt[] {
  return member.returnType.kind === "void" ? [{ kind: "exprStmt", expr: call, loc }, { kind: "return", value: null, loc }] : [{ kind: "return", value: call, loc }];
}

/** `return member(receiver, ...params)`: the receiver evaluated first, then the one-shot bypass set (where the member keeps
 * an epoch, only while the runtime's has moved from it, as the member tests the bypass only then), then the call. */
function bypassThunk(thunk: IrFunction, member: string, checked: string | null): void {
  const last = thunk.body[0];
  const call = last?.kind === "return" ? last.value : last?.kind === "exprStmt" ? last.expr : null;
  if (!last || call?.kind !== "call" || call.callee !== member || !call.args[0]) return;
  const loc = call.loc;
  const receiver = `%bypass.receiver`;
  thunk.locals.push({ id: receiver, name: receiver, type: call.args[0].type, mutable: false });
  const direct: IrExpr = { ...call, args: [varRef(receiver, call.args[0].type, loc), ...call.args.slice(1)] };
  thunk.body.splice(0, 1,
    { kind: "varDecl", localId: receiver, init: call.args[0], loc },
    checked
      ? { kind: "if", cond: moved(checked, loc), then: [
        { kind: "assign", localId: BYPASS, value: { kind: "boolLit", value: true, type: BOOL, loc }, loc }], else_: null, loc }
      : { kind: "assign", localId: BYPASS, value: { kind: "boolLit", value: true, type: BOOL, loc }, loc },
    last.kind === "return" ? { kind: "return", value: direct, loc } : { kind: "exprStmt", expr: direct, loc });
}
