/* The native-dyn browser forms on the LLVM lane: IR the WasmGC browser frontend's native dyn model produces
 * (SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY, the native host island), lowered onto LLVM's own dyn model. WasmGC reads
 * these against its dyn structs ($typedrec, dyn:arr, $classbase); here typed class instances cross into dyn as
 * TYPED_REF capsules, records as ordinary dyn object copies, and host values as JSVAL nodes. The runtime half is
 * scr_dyn_native.c (and scr_dyn_native_symbol.c). */
import { classRefTest, numberedClassOfKey } from "./class-capsules.js";
import { llvmCommentText } from "./common.js";
import { constructorTable } from "./constructor-table.js";
import { UNDEF_NAN } from "./expr-bytes.js";
import type { LibCallExpr, LlValue, LlvmEmitterContext } from "./expr-context.js";
import { InternalCompilerError } from "../../errors.js";
import { DYN, STRING, type IrExpr } from "../../ir/ir.js";
import { DYN_KIND } from "./dyn.js";
import { emitBorrowedInput } from "./borrowed-inputs.js";
import { emitDateTimeArg } from "./lib-dispatch.js";
import { LlvmUnsupportedError } from "./unsupported.js";

/** The constructor-value libCalls: built once (the runtime keeps each value by id), their operands evaluated only
 * by the build. `id` names the value (`idAt`: the operand that does, or the name itself, also passed to the builder); the
 * builder takes the first `arity` operands, borrowed. */
interface CtorValue { builder: string; arity: number; id?: string; idAt?: number | string }
const CTOR_VALUES: Record<string, CtorValue> = {
  "dyn.arrayConstructorValue": { builder: "scr_dyn_native_array_ctor_value", arity: 3, id: "Array" },
  "dyn.objectConstructorValue": { builder: "scr_dyn_native_object_ctor_value", arity: 2, id: "Object" },
  "dyn.symbolConstructorValue": { builder: "scr_dyn_native_symbol_ctor_value", arity: 3, id: "Symbol" },
  "dyn.constructorStatics": { builder: "scr_dyn_native_ctor_statics", arity: 3, idAt: 3 },
  // `Reflect` and `JSON` read as values: the object holding the frontend's members, once, tagged with its name.
  "dyn.reflectValue": { builder: "scr_dyn_native_namespace_value", arity: 1, idAt: "Reflect" },
  "dyn.namespaceValue": { builder: "scr_dyn_native_namespace_value", arity: 1, idAt: 1 },
};

/** The numeric-key fast tests (scr_dyn_native.c's test numbers). */
const INDEX_TESTS: Record<string, number> = {
  "dyn.isArrayIndex": 0,
  "dyn.isArrayStoreIndex": 1,
  "dyn.isTypedArrayIndex": 2,
  "dyn.isStringIndex": 3,
  "dyn.isArrayReadIndex": 4,
};

/** The lowering of a native-dyn form, or null when `e` is none (the caller's dispatch continues). */
export function emitNativeDynLibCall(host: LlvmEmitterContext, e: LibCallExpr): LlValue | null {
  switch (e.fn) {
    // A typed record behind an untyped value: WasmGC keeps the record itself ($typedrec). LLVM copies a record into
    // an ordinary dyn object when it crosses (sc_td_* for a record shape), so no dyn value is a typed record; the
    // class property dispatch's fallback reads that copy exactly as the record access would.
    case "dyn.isTypedRecord": {
      host.emitExpr(e.args[0]!);
      return { name: "false", type: e.type };
    }
    // A number slot holding JS's undefined: the reserved undefined NaN an out-of-range typed-array read answers
    // (expr-bytes.ts UNDEF_NAN, WasmGC's UNDEF_NAN_BITS).
    case "num.undefined":
      return { name: UNDEF_NAN, type: e.type };
    case "num.isUndefined": {
      const value = host.emitExpr(e.args[0]!);
      const bits = host.B.tmp(), is = host.B.tmp();
      host.B.line(`${bits} = bitcast double ${value.name} to i64`);
      host.B.line(`${is} = icmp eq i64 ${bits}, ${BigInt(UNDEF_NAN)}`);
      return { name: is, type: e.type };
    }
    // A record built from untyped data that kept undeclared or reordered own keys (WasmGC's record extension): LLVM's
    // dyn-to-record conversion keeps only the declared fields, so no record answers 1.
    case "record.hasSrc": {
      host.emitExpr(e.args[0]!);
      return { name: "false", type: e.type };
    }
    // No record here stands for a page object.
    case "record.isPage": {
      host.emitExpr(e.args[0]!);
      return { name: "false", type: e.type };
    }
    // The literal, carrying the spread sources' own keys when a source carries any: none does here (record.hasSrc),
    // so it is the literal. The sources are not evaluated again (WasmGC reads them only for that test).
    case "record.carry": return host.emitExpr(e.args[0]!);
    // A checked cast's fast path (`%dyn.class.cast:C`), by class number (class-capsules.ts). A class without one answers
    // false, which keeps the cast's arms: they test the class themselves.
    case "dyn.classInstanceOf": {
      const numbered = e.args[1]!.kind === "strLit" ? numberedClassOfKey(host, e.args[1]!.value) : null;
      if (numbered === null) return { name: "false", type: e.type };
      return { name: classRefTest(host, host.B, host.emitReadReceiver(e.args[0]!).name, numbered, false), type: e.type };
    }
    // A declared field by its name, in the field table of the instance's class (class-capsules.ts renderClassCapsules).
    case "dyn.classFieldGet":
    case "dyn.classFieldHas":
    case "dyn.classFieldSet": {
      const [fn, type] = e.fn === "dyn.classFieldGet" ? ["scr_class_field_get", "ptr"] : e.fn === "dyn.classFieldHas" ? ["scr_class_field_has", "zeroext i1"] : ["scr_class_field_set", "double"];
      const args = e.args.map((a) => host.emitExpr(a).name), result = host.B.tmp();
      host.declare(`declare ${type} @${fn}(${[...args, ""].map(() => "ptr").join(", ")})`);
      host.B.line(`${result} = call ${type} @${fn}(${[...args, "@sc_class_fields"].map((a) => `ptr ${a}`).join(", ")})`);
      const value = { name: result, type: e.type };
      return e.fn === "dyn.classFieldGet" ? host.own(value) : value;
    }
    // `new` of a class value the program's table has (constructor-table.ts).
    case "dyn.constructorTabled":
    case "dyn.constructTabled": {
      const tests = e.fn === "dyn.constructorTabled", fn = tests ? "scr_class_constructs" : "scr_class_construct", type = tests ? "zeroext i1" : "ptr";
      const args = [...e.args.map((a) => host.emitExpr(a).name), constructorTable(host)], result = host.B.tmp();
      host.declare(`declare ${type} @${fn}(${args.map(() => "ptr").join(", ")})`);
      host.B.line(`${result} = call ${type} @${fn}(${args.map((a) => `ptr ${a}`).join(", ")})`);
      if (tests) return { name: result, type: e.type };
      const made = host.own({ name: result, type: e.type });
      host.emitPendingCheck();
      return made;
    }
    // Whether a dyn value is a compiled class instance, or a class value. Every other value is its own property bag, and
    // the class property dispatch reads it directly, so both tests are exact: a live view of a compiled array is a
    // capsule too (its type key is not an `object:` one), and reading it or a string as a bag would answer undefined.
    case "dyn.isClassInstance":
    case "dyn.isClassValue": {
      const B = host.B;
      const instance = e.fn === "dyn.isClassInstance";
      const value = host.emitReadReceiver(e.args[0]!);
      const slot = B.slot();
      B.entryAllocas.push(`${slot} = alloca i1`);
      B.line(`store i1 false, ptr ${slot}`);
      const present = B.tmp(), kind = B.tmp(), at = B.tmp(), field = B.tmp(), is = B.tmp();
      const inspect = B.newLabel("class.inspect"), detail = B.newLabel("class.detail"), done = B.newLabel("class.done");
      B.line(`${present} = icmp ne ptr ${value.name}, null`);
      B.condBr(present, inspect, done);
      B.startBlock(inspect);
      B.line(`${kind} = icmp eq i32 ${host.dynKind(value.name)}, ${instance ? DYN_KIND.TYPED_REF : DYN_KIND.FUNC}`);
      B.condBr(kind, detail, done);
      B.startBlock(detail);
      // v.typed_ref.type_key; v.fn.class_obj.
      B.line(`${at} = getelementptr inbounds i8, ptr ${value.name}, i64 ${instance ? host.abiOffset(40, 28) : host.abiOffset(56, 36)} ; ->v.${llvmCommentText(instance ? "typed_ref.type_key" : "fn.class_obj")}`);
      B.line(`${field} = load ptr, ptr ${at}`);
      if (instance) {
        // `object:` is the one type key starting with an o (ir.ts typeKey).
        const keyed = B.newLabel("class.key"), named = B.tmp(), first = B.tmp();
        B.line(`${named} = icmp ne ptr ${field}, null`);
        B.condBr(named, keyed, done);
        B.startBlock(keyed);
        B.line(`${first} = load i8, ptr ${field}`);
        B.line(`${is} = icmp eq i8 ${first}, ${"o".charCodeAt(0)}`);
      } else B.line(`${is} = icmp ne ptr ${field}, null`);
      B.line(`store i1 ${is}, ptr ${slot}`);
      B.br(done);
      B.startBlock(done);
      const result = B.tmp();
      B.line(`${result} = load i1, ptr ${slot}`);
      return { name: result, type: e.type };
    }
    // `new Array(x)` / `Array(x)` with one untyped argument (WasmGC's $dyn.arr.ctor): the runtime's Array constructor
    // answers it (scr_json.c scr_array_ctor_call): a valid length makes that many holes, an invalid one throws
    // V8's RangeError, any other value is the one element. The constructor value's call is the IR an untyped JS
    // source's `Array(...)` already lowers to (lowerArrayConstructor), so the array is the same native dyn array.
    case "dyn.arrayCtor": {
      const callee: IrExpr = { kind: "libCall", fn: "dyn.arrayConstructor", args: [], type: DYN, loc: e.loc };
      return host.emitExpr({ kind: "dynCall", callee, calleeName: "Array", args: [e.args[0]!], type: e.type, loc: e.loc });
    }
    // A builtin constructor read as a value in browser JavaScript (`AggregateError(...)`, `x instanceof Map`, a record
    // of constructors; lower-exprs.ts pageIdentityGlobal): Map, Set, WeakMap, WeakSet, Promise and the Error
    // constructors. WasmGC interns compiled values; the native runtime interns the same constructors by name
    // (scr_dyn_global_constructor, which answers each of these names), the value `dyn.globalConstructor` reads.
    case "dyn.collectionCtor": return host.emitExpr({ ...e, fn: "dyn.globalConstructor" });
    // Set once a property has left some class instance's property bag (scr_json_delete_member): until then the fields a
    // construction defines are all there (rootDefinedField).
    case "dyn.bagDeleted": {
      const B = host.B, flag = B.tmp(), set = B.tmp(), cold = B.tmp();
      host.declare("@scr_dyn_bag_deleted = external dso_local global i8");
      host.declare("declare i1 @llvm.expect.i1(i1, i1)");
      B.line(`${flag} = load i8, ptr @scr_dyn_bag_deleted`);
      B.line(`${set} = icmp ne i8 ${flag}, 0`);
      B.line(`${cold} = call i1 @llvm.expect.i1(i1 ${set}, i1 false)`);
      return { name: cold, type: e.type };
    }
    // Advanced whenever a member of a marked prototype view changes (scr_dyn_guard_prototype): a guarded member compares it
    // with the epoch at which it last found itself unreplaced (redefined-members.ts).
    case "dyn.prototypeEpoch": {
      const epoch = host.B.tmp();
      host.declare("@scr_dyn_prototype_epoch = external dso_local global double");
      host.B.line(`${epoch} = load double, ptr @scr_dyn_prototype_epoch`);
      return { name: epoch, type: e.type };
    }
    case "dyn.guardAsked": {
      host.declare("declare void @scr_dyn_guard_asked()");
      host.B.line("call void @scr_dyn_guard_asked()");
      return { name: "", type: e.type };
    }
    case "dyn.guardPrototype": {
      const view = host.emitExpr(e.args[0]!);
      host.declare("declare void @scr_dyn_guard_prototype(ptr)");
      host.B.line(`call void @scr_dyn_guard_prototype(ptr ${view.name})`);
      return { name: "", type: e.type };
    }
    // WasmGC's flag for a redefined configurable property: true keeps the bag read on every path.
    case "dyn.definedChanged": {
      for (const a of e.args) host.emitExpr(a);
      return { name: "true", type: e.type };
    }
    // WasmGC's flag for a changed prototype member: true keeps the exact lookup.
    case "dyn.prototypeMemberChanged": {
      for (const a of e.args) host.emitExpr(a);
      return { name: "true", type: e.type };
    }
    // `value instanceof G` for a builtin constructor global G (a literal name): by the value's runtime kind.
    case "dyn.instanceOfGlobal": {
      const global = e.args[1];
      if (global?.kind !== "strLit") throw new InternalCompilerError("llvm emitter bug: dyn.instanceOfGlobal of a computed global");
      const value = host.emitExpr(e.args[0]!);
      const S = host.sizeType;
      host.declare(`declare zeroext i1 @scr_dyn_native_instance_of_global(ptr, ptr, ${S})`);
      const result = host.B.tmp();
      host.B.line(`${result} = call zeroext i1 @scr_dyn_native_instance_of_global(ptr ${value.name}, ptr ${host.cstr(global.value)}, ${S} ${Buffer.byteLength(global.value, "utf8")})`);
      return { name: result, type: e.type };
    }
    // Object.freeze of a typed record: the frozen bit in its rc word (frozen-records.ts), the same record back.
    case "record.freeze": {
      const record = host.emitExpr(e.args[0]!);
      host.declare(`declare void @scr_record_freeze(ptr)`);
      host.B.line(`call void @scr_record_freeze(ptr ${record.name})`);
      return record;
    }
    // A width copy of a record keeps its source's integrity level: the copy, frozen when the source is.
    case "record.inherit": {
      const copy = host.emitExpr(e.args[0]!);
      const source = host.emitExpr(e.args[1]!);
      const [copyType, sourceType] = [e.args[0]!.type, e.args[1]!.type];
      if (copyType.kind === "record" && sourceType.kind === "record" && host.freezableShapes.has(sourceType.shapeId)) {
        host.declare(`declare void @scr_record_inherit(ptr, ptr)`);
        host.B.line(`call void @scr_record_inherit(ptr ${copy.name}, ptr ${source.name})`);
      }
      return copy;
    }
    // Object.freeze of a typed record crossing as an untyped value (a tuple: the frontend boxes it): the record's frozen
    // bit through its capsule (its shape is freezable, frozen-records.ts), the capsule back.
    case "dyn.freeze": {
      const operand = e.args[0];
      if (operand?.kind !== "dynFrom" || operand.value.type.kind !== "record") return null;
      const boxed = host.emitExpr(operand);
      host.declare(`declare ptr @scr_dyn_freeze_record(ptr)`);
      const frozen = host.B.tmp();
      host.B.line(`${frozen} = call ptr @scr_dyn_freeze_record(ptr ${boxed.name})`);
      return host.own({ name: frozen, type: e.type });
    }
    // Object.isFrozen of a typed record (the record crossing as an untyped value): its frozen bit. A record whose
    // shape the program never freezes is never frozen; the dyn copy cannot say (a native snapshot).
    case "dyn.isFrozen": {
      const operand = e.args[0];
      if (operand?.kind !== "dynFrom" || operand.value.type.kind !== "record") return null;
      const record = host.emitExpr(operand.value);
      if (!host.freezableShapes.has(operand.value.type.shapeId)) return { name: "false", type: e.type };
      host.declare(`declare zeroext i1 @scr_record_is_frozen(ptr)`);
      const frozen = host.B.tmp();
      host.B.line(`${frozen} = call zeroext i1 @scr_record_is_frozen(ptr ${record.name})`);
      return { name: frozen, type: e.type };
    }
    // A standard-library function taken as a value: one compiled function (the frontend asks only for Object.is).
    case "dyn.builtinFunction": {
      const [owner, member] = e.args;
      if (owner?.kind !== "strLit" || member?.kind !== "strLit" || `${owner.value}.${member.value}` !== "Object.is")
        throw new InternalCompilerError(`llvm emitter bug: dyn.builtinFunction other than Object.is`);
      const S = host.sizeType;
      host.declare(`declare ptr @scr_dyn_native_builtin_function(ptr, ${S})`);
      const value = host.B.tmp();
      host.B.line(`${value} = call ptr @scr_dyn_native_builtin_function(ptr ${host.cstr("Object.is")}, ${S} 9)`);
      return host.own({ name: value, type: e.type });
    }
  }
  const index = INDEX_TESTS[e.fn];
  if (index !== undefined) {
    // A numeric key's fast test on a compiled dyn value (the class index dispatchers): the runtime's.
    const value = host.emitReadReceiver(e.args[0]!);
    const position = host.emitExpr(e.args[1]!);
    host.declare(`declare zeroext i1 @scr_dyn_native_index_test(ptr, double, i32)`);
    const result = host.B.tmp();
    host.B.line(`${result} = call zeroext i1 @scr_dyn_native_index_test(ptr ${value.name}, double ${position.name}, i32 ${index})`);
    return { name: result, type: e.type };
  }
  switch (e.fn) {
    // arr[i] of a compiled dyn array that passed its test (and an array pattern's element at a position): the
    // element, a hole or past the end reading as the key path does.
    case "dyn.arrayIndexGet":
    case "dyn.arrayPatternElement": {
      const array = host.emitExpr(e.args[0]!);
      const position = host.emitExpr(e.args[1]!);
      host.declare(`declare ptr @scr_dyn_native_array_index_get(ptr, double)`);
      const element = host.B.tmp();
      host.B.line(`${element} = call ptr @scr_dyn_native_array_index_get(ptr ${array.name}, double ${position.name})`);
      return host.own({ name: element, type: e.type });
    }
    // arr[i] = v that passed its test (growth, holes, frozen and sealed arrays throw as in the key write).
    case "dyn.arrayIndexSet": {
      const [array, position, stored] = e.args.map((arg) => host.emitExpr(arg));
      host.declare(`declare void @scr_dyn_native_array_index_set(ptr, double, ptr)`);
      host.B.line(`call void @scr_dyn_native_array_index_set(ptr ${array!.name}, double ${position!.name}, ptr ${stored!.name})`);
      host.emitPendingCheck();
      return { name: "", type: e.type };
    }
    // A typed array's or a string's element that passed its test.
    case "dyn.typedArrayIndexGet":
    case "dyn.stringIndexGet": {
      const value = host.emitExpr(e.args[0]!);
      const position = host.emitExpr(e.args[1]!);
      host.declare(`declare ptr @scr_dyn_native_element_get(ptr, double)`);
      const element = host.B.tmp();
      host.B.line(`${element} = call ptr @scr_dyn_native_element_get(ptr ${value.name}, double ${position.name})`);
      return host.own({ name: element, type: e.type });
    }
    case "dyn.typedArrayIndexSet": {
      const [array, position, stored] = e.args.map((arg) => host.emitExpr(arg));
      host.declare(`declare void @scr_dyn_native_typed_index_set(ptr, double, ptr)`);
      host.B.line(`call void @scr_dyn_native_typed_index_set(ptr ${array!.name}, double ${position!.name}, ptr ${stored!.name})`);
      host.emitPendingCheck();
      return { name: "", type: e.type };
    }
    // new Map(iterable) / new Set(iterable) on an untyped source: a compiled native collection (scr_dyn_native.c).
    case "dyn.newCollection": {
      const kind = e.args[0];
      if (kind?.kind !== "strLit" || (kind.value !== "Map" && kind.value !== "Set"))
        throw new InternalCompilerError("llvm emitter bug: dyn.newCollection of an unknown collection");
      const seed = host.emitExpr(e.args[1]!);
      host.declare(`declare ptr @scr_dyn_native_collection_new(ptr, ptr)`);
      const collection = host.B.tmp();
      host.B.line(`${collection} = call ptr @scr_dyn_native_collection_new(ptr ${host.cstr(kind.value)}, ptr ${seed.name})`);
      const out = host.own({ name: collection, type: e.type });
      host.emitPendingCheck();
      return out;
    }
    // Whether a native consumer must open an untyped source through the class dispatch first: a class instance.
    case "dyn.needsOpen": {
      const value = host.emitReadReceiver(e.args[0]!);
      host.declare(`declare zeroext i1 @scr_dyn_native_needs_open(ptr)`);
      const result = host.B.tmp();
      host.B.line(`${result} = call zeroext i1 @scr_dyn_native_needs_open(ptr ${value.name})`);
      return { name: result, type: e.type };
    }
    // The page's array iterator advanced to where a native for-of pass stopped, for IteratorClose after the body made
    // the protocol non-pristine: never reached here (a dyn array stays pristine on this lane, dyn.isPristineArrayIterable),
    // so the operands are evaluated and the path traps.
    case "dyn.arrayIteratorAt": {
      host.emitExpr(e.args[0]!);
      host.emitExpr(e.args[1]!);
      host.declare(`declare void @scr_trap(ptr)`);
      host.B.line(`call void @scr_trap(ptr ${host.cstr("scriptc: dyn.arrayIteratorAt reached on the LLVM lane\n")})`);
      return host.own({ name: "null", type: e.type });
    }
    // A class instance's opened iterator standing as an iterable: refused loudly (scr_dyn_native_opened says why).
    case "dyn.opened": {
      const iterator = host.emitExpr(e.args[0]!);
      host.declare(`declare ptr @scr_dyn_native_opened(ptr)`);
      const result = host.B.tmp();
      host.B.line(`${result} = call ptr @scr_dyn_native_opened(ptr ${iterator.name})`);
      const out = host.own({ name: result, type: e.type });
      host.emitPendingCheck();
      return out;
    }
    // Destructuring a compiled dyn array reads its elements by index: LLVM's iteration of a dyn array is that same
    // element walk (it consults no page iterator protocol), so every dyn array is pristine.
    case "dyn.isPristineArrayIterable": {
      const B = host.B;
      const value = host.emitReadReceiver(e.args[0]!);
      const slot = B.slot();
      B.entryAllocas.push(`${slot} = alloca i1`);
      B.line(`store i1 false, ptr ${slot}`);
      const present = B.tmp();
      const inspect = B.newLabel("pristine.inspect");
      const done = B.newLabel("pristine.done");
      B.line(`${present} = icmp ne ptr ${value.name}, null`);
      B.condBr(present, inspect, done);
      B.startBlock(inspect);
      const array = B.tmp();
      B.line(`${array} = icmp eq i32 ${host.dynKind(value.name)}, ${DYN_KIND.ARR}`);
      B.line(`store i1 ${array}, ptr ${slot}`);
      B.br(done);
      B.startBlock(done);
      const result = B.tmp();
      B.line(`${result} = load i1, ptr ${slot}`);
      return { name: result, type: e.type };
    }
  }
  if (e.fn === "date.hostNum" || e.fn === "date.hostStr") return emitDateHost(host, e);
  const ctor = CTOR_VALUES[e.fn];
  if (ctor) return emitCtorValue(host, e, ctor);
  return null;
}

/** A builtin constructor value (Array, Object, Symbol, or a constructor carrying statics): the runtime's cached
 * value, or the build from the operands on the first read. */
function emitCtorValue(host: LlvmEmitterContext, e: LibCallExpr, ctor: CtorValue): LlValue {
  const B = host.B;
  const S = host.sizeType;
  const idArg = typeof ctor.idAt === "number" ? e.args[ctor.idAt] : undefined;
  const id = ctor.id ?? (typeof ctor.idAt === "string" ? ctor.idAt : idArg?.kind === "strLit" ? idArg.value : null);
  if (id === null) throw new InternalCompilerError(`llvm emitter bug: ${e.fn} without a literal id`);
  const idPtr = host.cstr(id);
  const idLen = Buffer.byteLength(id, "utf8");
  host.declare(`declare ptr @scr_dyn_native_ctor_cached(ptr, ${S})`);
  const params = Array.from({ length: ctor.arity }, () => "ptr");
  if (!ctor.id) params.push("ptr", S);
  host.declare(`declare ptr @${ctor.builder}(${params.join(", ")})`);
  const slot = B.slot();
  B.entryAllocas.push(`${slot} = alloca ptr`);
  const cached = B.tmp();
  B.line(`${cached} = call ptr @scr_dyn_native_ctor_cached(ptr ${idPtr}, ${S} ${idLen})`);
  B.line(`store ptr ${cached}, ptr ${slot}`);
  const missing = B.tmp();
  B.line(`${missing} = icmp eq ptr ${cached}, null`);
  const build = B.newLabel("ctor.build");
  const join = B.newLabel("ctor.join");
  B.condBr(missing, build, join);
  B.startBlock(build);
  // The operands live in the build's own frame: they die on the path that made them.
  host.frames.push([]);
  const operands = e.args.slice(0, ctor.arity).map((arg) => `ptr ${host.emitExpr(arg).name}`);
  if (!ctor.id) operands.push(`ptr ${idPtr}`, `${S} ${idLen}`);
  const built = B.tmp();
  B.line(`${built} = call ptr @${ctor.builder}(${operands.join(", ")})`);
  B.line(`store ptr ${built}, ptr ${slot}`);
  host.releaseTemps(host.frames.pop()!);
  B.br(join);
  B.startBlock(join);
  const value = B.tmp();
  B.line(`${value} = load ptr, ptr ${slot}`);
  return host.own({ name: value, type: e.type });
}

/** The calendar getters' runtime stems (scr_date_get_<stem>_local / _utc). */
const DATE_GETTERS: Record<string, string> = {
  FullYear: "full_year", Month: "month", Date: "date", Day: "day", Hours: "hours", Minutes: "minutes", Seconds: "seconds",
};

/** The browser frontend's host-backed Date members (date.hostNum / date.hostStr: the page's own Date there). The
 * members are the runtime's own date functions over the Date's time value (an f64; a Date object's ScrDate.ms): the getters,
 * getTime / valueOf, getTimezoneOffset, Date.UTC, toISOString, toJSON and toString / toDateString / toTimeString, and the
 * setters on a Date object (its ScrDate.ms rewritten; a time-value local has no identity to mutate, so a setter on one
 * has no lowering). The locale and display formatters (no runtime formatter) have none either. */
function emitDateHost(host: LlvmEmitterContext, e: LibCallExpr): LlValue {
  const B = host.B;
  const methodArg = e.args[0];
  if (methodArg?.kind !== "strLit") throw new InternalCompilerError(`llvm emitter bug: ${e.fn} without a literal member`);
  const method = methodArg.value;
  const call = (sym: string, operands: string[], ret: "double" | "ptr"): string => {
    host.declare(`declare ${ret} @${sym}(${operands.map(() => "double").join(", ")})`);
    const t = B.tmp();
    B.line(`${t} = call ${ret} @${sym}(${operands.map((o) => `double ${o}`).join(", ")})`);
    return t;
  };
  if (method === "UTC") {
    // Date.UTC at the call's own arity: the spec's defaults complete the seven parts (month 0, date 1, time 0).
    const parts = e.args.slice(1).map((arg) => host.emitExpr(arg).name);
    const defaults = ["0.0", "0.0", "1.0", "0.0", "0.0", "0.0", "0.0"];
    return { name: call("scr_date_utc", defaults.map((d, i) => parts[i] ?? d), "double"), type: e.type };
  }
  // A setter on a Date object: the runtime's scr_date_set_fields (SCR_DATE_SET_* codes, | 8 for the UTC forms) over its
  // time value, stored back into the object; setTime TimeClips its argument. The new time value is the call's result.
  const setter = /^set(UTC)?(Milliseconds|Seconds|Minutes|Hours|Date|Month|FullYear)$/.exec(method);
  if (setter !== null || method === "setTime") {
    const receiver = e.args[1]!;
    // A time value with no object: a temporary's setter answers the new value with nothing to store; a local's would
    // have to rewrite the local, which this call cannot reach.
    const timeOnly = receiver.kind === "libCall" && receiver.fn === "date.fromTime";
    if (timeOnly && receiver.args[0]?.kind === "varRef") throw new LlvmUnsupportedError(`${e.fn}:${method} on a time-value local`, e.loc);
    const date = timeOnly ? undefined : emitBorrowedInput(host, receiver).name;
    const field = date === undefined ? undefined : B.tmp();
    let time: string;
    if (date === undefined || field === undefined) {
      time = emitDateTimeArg(host, receiver);
    } else {
      time = B.tmp();
      B.line(`${field} = getelementptr inbounds i8, ptr ${date}, i64 8 ; ->ms`);
      B.line(`${time} = load double, ptr ${field}`);
    }
    const parts = e.args.slice(2).map((arg) => host.emitExpr(arg).name);
    let next: string;
    if (setter === null) {
      next = call("scr_date_new_ms", [parts[0] ?? "0x7FF8000000000000"], "double");
    } else {
      const codes: Record<string, number> = { Milliseconds: 0, Seconds: 1, Minutes: 2, Hours: 3, Date: 4, Month: 5, FullYear: 6 };
      const code = codes[setter[2]!]! | (setter[1] ? 8 : 0);
      next = call("scr_date_set_fields", [time, `${code}.0`, `${parts.length}.0`, ...[0, 1, 2, 3].map((i) => parts[i] ?? "0x7FF8000000000000")], "double");
    }
    if (field !== undefined) B.line(`store double ${next}, ptr ${field}`);
    return { name: next, type: e.type };
  }
  const getter = /^get(UTC)?(FullYear|Month|Date|Day|Hours|Minutes|Seconds|Milliseconds)$/.exec(method);
  const formats: Record<string, string> = { toString: "0.0", toDateString: "1.0", toTimeString: "2.0" };
  const known = getter !== null || method in formats || ["getTime", "valueOf", "getTimezoneOffset", "toISOString", "toJSON"].includes(method);
  if (!known) throw new LlvmUnsupportedError(`${e.fn}:${method}`, e.loc);
  // The receiver: a time value, or (upstream's backend, where a Date is an object) a Date, whose time value the
  // runtime functions take.
  const receiver = e.args[1]!;
  const time = receiver.type.kind === "date" ? emitDateTimeArg(host, receiver) : host.emitExpr(receiver).name;
  if (getter) {
    const field = getter[2]!;
    const sym = field === "Milliseconds" ? "scr_date_get_milliseconds" : `scr_date_get_${DATE_GETTERS[field]}_${getter[1] ? "utc" : "local"}`;
    return { name: call(sym, [time], "double"), type: e.type };
  }
  // The display forms in V8's shape (the runtime's scr_date_to_string_form; the zone named by its abbreviation).
  if (Object.hasOwn(formats, method)) return host.own({ name: call("scr_date_to_string_form", [time, formats[method]!], "ptr"), type: e.type });
  if (method === "getTime" || method === "valueOf") return { name: call("scr_date_get_time", [time], "double"), type: e.type };
  if (method === "getTimezoneOffset") return { name: call("scr_date_get_timezone_offset", [time], "double"), type: e.type };
  if (method === "toJSON") {
    // toJSON answers null for an invalid time value, which a string cannot hold: loud, as on WasmGC.
    const invalid = B.tmp(), refuse = B.newLabel("tojson.invalid"), format = B.newLabel("tojson.format");
    B.line(`${invalid} = fcmp uno double ${time}, ${time}`);
    B.condBr(invalid, refuse, format);
    B.startBlock(refuse);
    const message = "Date.prototype.toJSON of an invalid Date is null, which a string cannot hold";
    host.declare(`declare void @scr_throw_error_msg(i32, ptr, ${host.sizeType})`);
    B.line(`call void @scr_throw_error_msg(i32 1, ptr ${host.cstr(message)}, ${host.sizeType} ${Buffer.byteLength(message, "utf8")})`);
    host.emitPendingCheck();
    B.br(format);
    B.startBlock(format);
  }
  // toISOString (and a valid toJSON): Node's ISO format; an invalid time value throws its RangeError.
  const text = host.own({ name: call("scr_date_to_iso", [time], "ptr"), type: e.type });
  host.emitPendingCheck();
  return text;
}
