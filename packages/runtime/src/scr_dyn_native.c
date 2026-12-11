/* scriptc runtime — the native-dyn browser forms of the LLVM lane (the native host island: a program compiled
 * natively with the WasmGC browser frontend's native dyn model and no JS engine). WasmGC lowers these forms onto its
 * own dyn structs; here they are ordinary ScrDyn values.
 *
 * Builtin constructor values (dyn.arrayConstructorValue, dyn.objectConstructorValue, dyn.constructorStatics): what
 * `Array`, `Object`, `Number`, `String`, `Function` answer when read as values on the native host. Each is built once,
 * from the frontend's closures, and keeps one identity for the program's life: the Array value is the runtime's own
 * Array constructor (scr_dyn_array_constructor), so instanceof, construction and `x.constructor` agree with it.
 * Statics are non-enumerable; function statics are writable and configurable and the rest (Number.MAX_VALUE, a
 * constructor's `prototype`) are neither, as in JavaScript. Arguments are borrowed. */
#include "scr_dyn_native.h"

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* The built values by id ("Array", "Object", "Symbol", or a constructorStatics id). Each entry owns one reference
 * until runtime cleanup. */
#define SCR_NATIVE_CTOR_MAX 16
static SCR_TL struct { const char *id; size_t id_len; ScrDyn *value; } scr_native_ctors[SCR_NATIVE_CTOR_MAX];
static SCR_TL size_t scr_native_ctor_count;

static void scr_native_ctors_cleanup(void) {
  for (size_t i = 0; i < scr_native_ctor_count; i++) {
    ScrDyn *value = scr_native_ctors[i].value;
    scr_native_ctors[i].value = NULL;
    scr_dyn_release(value);
  }
  scr_native_ctor_count = 0;
}

/* The prototype objects of the built-in constructors that have no object of their own here (Map, Number, a typed
 * array): one value per constructor, which Object.getPrototypeOf answers and which compares equal to itself and to the
 * constructor's `prototype`. Its `constructor` and its methods are values (each method runs on its receiver,
 * scr_dyn_invoke.c's built-in method values, with the length the member table gives) with the descriptors Node gives
 * them; an accessor read on the prototype itself throws Node's incompatible-receiver TypeError, and any other member is
 * refused, as is a call on the prototype itself. */
#define SCR_NATIVE_PROTOTYPE_MAX 96
static SCR_TL struct { char name[40]; ScrDyn *value; } scr_native_prototypes[SCR_NATIVE_PROTOTYPE_MAX];
static SCR_TL size_t scr_native_prototype_count;

/* Each built-in prototype's own string-keyed members as Node 24 has them: a method's `length`, or -1 for a getter and -2
 * for a getter with a setter (generated from Node: Object.getOwnPropertyNames(C.prototype)). */
static const struct { const char *ctor; const char *member; signed char length; } scr_native_members[] = {
  {"Date", "toString", 0},
  {"Date", "toDateString", 0},
  {"Date", "toTimeString", 0},
  {"Date", "toISOString", 0},
  {"Date", "toUTCString", 0},
  {"Date", "toGMTString", 0},
  {"Date", "getDate", 0},
  {"Date", "setDate", 1},
  {"Date", "getDay", 0},
  {"Date", "getFullYear", 0},
  {"Date", "setFullYear", 3},
  {"Date", "getHours", 0},
  {"Date", "setHours", 4},
  {"Date", "getMilliseconds", 0},
  {"Date", "setMilliseconds", 1},
  {"Date", "getMinutes", 0},
  {"Date", "setMinutes", 3},
  {"Date", "getMonth", 0},
  {"Date", "setMonth", 2},
  {"Date", "getSeconds", 0},
  {"Date", "setSeconds", 2},
  {"Date", "getTime", 0},
  {"Date", "setTime", 1},
  {"Date", "getTimezoneOffset", 0},
  {"Date", "getUTCDate", 0},
  {"Date", "setUTCDate", 1},
  {"Date", "getUTCDay", 0},
  {"Date", "getUTCFullYear", 0},
  {"Date", "setUTCFullYear", 3},
  {"Date", "getUTCHours", 0},
  {"Date", "setUTCHours", 4},
  {"Date", "getUTCMilliseconds", 0},
  {"Date", "setUTCMilliseconds", 1},
  {"Date", "getUTCMinutes", 0},
  {"Date", "setUTCMinutes", 3},
  {"Date", "getUTCMonth", 0},
  {"Date", "setUTCMonth", 2},
  {"Date", "getUTCSeconds", 0},
  {"Date", "setUTCSeconds", 2},
  {"Date", "valueOf", 0},
  {"Date", "getYear", 0},
  {"Date", "setYear", 1},
  {"Date", "toJSON", 1},
  {"Date", "toLocaleString", 0},
  {"Date", "toLocaleDateString", 0},
  {"Date", "toLocaleTimeString", 0},
  {"RegExp", "exec", 1},
  {"RegExp", "dotAll", -1},
  {"RegExp", "flags", -1},
  {"RegExp", "global", -1},
  {"RegExp", "hasIndices", -1},
  {"RegExp", "ignoreCase", -1},
  {"RegExp", "multiline", -1},
  {"RegExp", "source", -1},
  {"RegExp", "sticky", -1},
  {"RegExp", "unicode", -1},
  {"RegExp", "unicodeSets", -1},
  {"RegExp", "compile", 2},
  {"RegExp", "toString", 0},
  {"RegExp", "test", 1},
  {"Map", "get", 1},
  {"Map", "set", 2},
  {"Map", "has", 1},
  {"Map", "delete", 1},
  {"Map", "clear", 0},
  {"Map", "entries", 0},
  {"Map", "forEach", 1},
  {"Map", "keys", 0},
  {"Map", "size", -1},
  {"Map", "values", 0},
  {"Set", "has", 1},
  {"Set", "add", 1},
  {"Set", "delete", 1},
  {"Set", "difference", 1},
  {"Set", "clear", 0},
  {"Set", "entries", 0},
  {"Set", "forEach", 1},
  {"Set", "intersection", 1},
  {"Set", "isSubsetOf", 1},
  {"Set", "isSupersetOf", 1},
  {"Set", "isDisjointFrom", 1},
  {"Set", "size", -1},
  {"Set", "symmetricDifference", 1},
  {"Set", "union", 1},
  {"Set", "values", 0},
  {"Set", "keys", 0},
  {"Promise", "then", 2},
  {"Promise", "catch", 1},
  {"Promise", "finally", 1},
  {"WeakMap", "delete", 1},
  {"WeakMap", "get", 1},
  {"WeakMap", "set", 2},
  {"WeakMap", "has", 1},
  {"WeakSet", "delete", 1},
  {"WeakSet", "has", 1},
  {"WeakSet", "add", 1},
  {"FinalizationRegistry", "register", 2},
  {"FinalizationRegistry", "unregister", 1},
  {"SharedArrayBuffer", "byteLength", -1},
  {"SharedArrayBuffer", "slice", 2},
  {"SharedArrayBuffer", "maxByteLength", -1},
  {"SharedArrayBuffer", "growable", -1},
  {"SharedArrayBuffer", "grow", 1},
  {"DataView", "buffer", -1},
  {"DataView", "byteLength", -1},
  {"DataView", "byteOffset", -1},
  {"DataView", "getInt8", 1},
  {"DataView", "setInt8", 2},
  {"DataView", "getUint8", 1},
  {"DataView", "setUint8", 2},
  {"DataView", "getInt16", 1},
  {"DataView", "setInt16", 2},
  {"DataView", "getUint16", 1},
  {"DataView", "setUint16", 2},
  {"DataView", "getInt32", 1},
  {"DataView", "setInt32", 2},
  {"DataView", "getUint32", 1},
  {"DataView", "setUint32", 2},
  {"DataView", "getFloat32", 1},
  {"DataView", "setFloat32", 2},
  {"DataView", "getFloat64", 1},
  {"DataView", "setFloat64", 2},
  {"DataView", "getBigInt64", 1},
  {"DataView", "setBigInt64", 2},
  {"DataView", "getBigUint64", 1},
  {"DataView", "setBigUint64", 2},
  {"DataView", "getFloat16", 1},
  {"DataView", "setFloat16", 2},
  {"WeakRef", "deref", 0},
  {"AbortController", "signal", -1},
  {"AbortController", "abort", 0},
  {"Event", "initEvent", 1},
  {"Event", "stopImmediatePropagation", 0},
  {"Event", "preventDefault", 0},
  {"Event", "target", -1},
  {"Event", "currentTarget", -1},
  {"Event", "srcElement", -1},
  {"Event", "type", -1},
  {"Event", "cancelable", -1},
  {"Event", "defaultPrevented", -1},
  {"Event", "timeStamp", -1},
  {"Event", "composedPath", 0},
  {"Event", "returnValue", -2},
  {"Event", "bubbles", -1},
  {"Event", "composed", -1},
  {"Event", "eventPhase", -1},
  {"Event", "cancelBubble", -2},
  {"Event", "stopPropagation", 0},
  {"Event", "isTrusted", -1},
  {"CustomEvent", "detail", -1},
  {"EventTarget", "addEventListener", 2},
  {"EventTarget", "removeEventListener", 2},
  {"EventTarget", "dispatchEvent", 1},
  {"DOMException", "name", -1},
  {"DOMException", "message", -1},
  {"DOMException", "code", -1}
};

/* The member `key` of the prototype of `ctor`: its index in scr_native_members, or -1. */
static int scr_native_member(const char *ctor, const char *key, size_t len) {
  for (size_t i = 0; i < sizeof scr_native_members / sizeof *scr_native_members; i++)
    if (strcmp(scr_native_members[i].ctor, ctor) == 0 && strlen(scr_native_members[i].member) == len &&
        memcmp(scr_native_members[i].member, key, len) == 0)
      return (int)i;
  return -1;
}

/* The constructors the runtime's global table holds (scr_dyn_invoke.c dyn_global_ctor_names, less Object): only those
 * can answer `constructor` here, as the table traps on any other name (Symbol's prototype, whose constructor is the
 * compiler's own value, keeps its refusal). */
static const char *const scr_native_table_ctors[] = {
  "Date", "RegExp", "Map", "Set", "Promise", "WeakMap", "WeakSet", "FinalizationRegistry", "SharedArrayBuffer", "DataView",
  "BigInt64Array", "BigUint64Array", "Proxy", "WeakRef", "MessageChannel", "AbortController", "Event", "CustomEvent",
  "EventTarget", "DOMException",
};

/* `constructor` (+1), or NULL when the program links no global constructors or the table lacks this one. */
static ScrDyn *scr_native_prototype_constructor(const char *ctor) {
  if (!scr_dyn_global_constructor_hook) return NULL;
  bool held = false;
  for (size_t i = 0; i < sizeof scr_native_table_ctors / sizeof *scr_native_table_ctors; i++)
    if (strcmp(scr_native_table_ctors[i], ctor) == 0) held = true;
  if (!held) return NULL;
  ScrStr *name = scr_str_new(ctor, strlen(ctor));
  ScrDyn *value = scr_dyn_global_constructor_hook(name);
  scr_str_release(name);
  return value;
}

/* A method member's value (+1), or NULL when the program links no built-in method values. */
static ScrDyn *scr_native_prototype_method(const char *ctor, int index) {
  if (!scr_dyn_builtin_method_hook) return NULL;
  ScrStr *owner = scr_str_new(ctor, strlen(ctor));
  ScrStr *member = scr_str_new(scr_native_members[index].member, strlen(scr_native_members[index].member));
  ScrDyn *value = scr_dyn_builtin_method_hook(owner, member, scr_native_members[index].length);
  scr_str_release(owner);
  scr_str_release(member);
  return value;
}

static void *scr_native_prototype_retain(void *entry) { return entry; }
static void scr_native_prototype_release(void *entry) { (void)entry; }

static void scr_native_prototype_refuse(const void *entry, const char *member, size_t len) {
  char message[160];
  int used = snprintf(message, sizeof message, "%s.prototype.%.*s through a prototype value is not supported yet", (const char *)entry, (int)(len > 60 ? 60 : len), member);
  scr_throw_error_msg_code(SCR_ERR_ERROR, message, (size_t)used, "SC2020");
}

static ScrDyn *scr_native_prototype_get(void *entry, const char *key, size_t len) {
  const char *ctor = (const char *)entry;
  if (len == 11 && memcmp(key, "constructor", 11) == 0) {
    ScrDyn *value = scr_native_prototype_constructor(ctor);
    if (value) return value;
  } else {
    int index = scr_native_member(ctor, key, len);
    if (index >= 0 && scr_native_members[index].length < 0) {
      /* An accessor's getter run on the prototype, which is no instance of its class (V8's text). */
      char message[200];
      int used = snprintf(message, sizeof message, "Method get %s.prototype.%.*s called on incompatible receiver #<%s>", ctor,
                          (int)(len > 60 ? 60 : len), key, ctor);
      scr_throw_error_msg(SCR_ERR_TYPE, message, (size_t)used);
      return NULL;
    }
    ScrDyn *value = index >= 0 ? scr_native_prototype_method(ctor, index) : NULL;
    if (value) return value;
  }
  scr_native_prototype_refuse(entry, key, len);
  return NULL;
}

/* Object.getOwnPropertyDescriptor on a built-in prototype (scr_json.c through scr_dyn_builtin_prototype_descriptor_hook):
 * `constructor` and each method as Node describes them (writable, not enumerable, configurable), undefined for a name
 * the prototype does not have; an accessor's descriptor is refused, as its getter is no value here. +1, or NULL with
 * the exception pending. */
static ScrDyn *scr_native_prototype_descriptor(ScrDyn *prototype, const ScrStr *key) {
  const char *ctor = (const char *)prototype->v.handle.ptr;
  ScrDyn *value = NULL;
  if (key->len == 11 && memcmp(key->data, "constructor", 11) == 0) value = scr_native_prototype_constructor(ctor);
  else {
    int index = scr_native_member(ctor, key->data, key->len);
    if (index < 0) return scr_dyn_retain(scr_dyn_undefined());
    if (scr_native_members[index].length >= 0) value = scr_native_prototype_method(ctor, index);
  }
  if (!value) {
    scr_native_prototype_refuse(ctor, key->data, key->len);
    return NULL;
  }
  ScrDyn *descriptor = scr_dyn_new_obj();
  scr_dyn_obj_set(descriptor, "value", 5, value);
  scr_dyn_obj_set(descriptor, "writable", 8, scr_dyn_new_bool(true));
  scr_dyn_obj_set(descriptor, "enumerable", 10, scr_dyn_new_bool(false));
  scr_dyn_obj_set(descriptor, "configurable", 12, scr_dyn_new_bool(true));
  return descriptor;
}

static ScrDyn *scr_native_prototype_invoke(void *entry, ScrDyn *self, const char *method, ScrDyn *const *args, size_t argc, const char *what) {
  (void)self; (void)args; (void)argc; (void)what;
  scr_native_prototype_refuse(entry, method, strlen(method));
  return NULL;
}

static void scr_native_prototypes_cleanup(void) {
  while (scr_native_prototype_count) scr_dyn_release(scr_native_prototypes[--scr_native_prototype_count].value);
}

static ScrDyn *scr_native_builtin_prototype(const char *constructor) {
  for (size_t i = 0; i < scr_native_prototype_count; i++)
    if (strcmp(scr_native_prototypes[i].name, constructor) == 0) return scr_dyn_retain(scr_native_prototypes[i].value);
  if (scr_native_prototype_count == SCR_NATIVE_PROTOTYPE_MAX || strlen(constructor) >= sizeof scr_native_prototypes[0].name) return NULL;
  static const ScrDynHandleOps ops = { .cls = "Object", .retain = scr_native_prototype_retain, .release = scr_native_prototype_release,
                                       .invoke = scr_native_prototype_invoke, .get = scr_native_prototype_get };
  if (!scr_native_prototype_count) {
    scr_dyn_handle_install(SCR_DYNH_BUILTIN_PROTOTYPE, &ops);
    scr_atexit(scr_native_prototypes_cleanup);
  }
  size_t i = scr_native_prototype_count++;
  strcpy(scr_native_prototypes[i].name, constructor);
  scr_native_prototypes[i].value = scr_dyn_new_handle(scr_native_prototypes[i].name, SCR_DYNH_BUILTIN_PROTOTYPE);
  return scr_dyn_retain(scr_native_prototypes[i].value);
}

__attribute__((constructor)) static void scr_native_prototypes_install(void) {
  scr_dyn_builtin_prototype_hook = scr_native_builtin_prototype;
  scr_dyn_builtin_prototype_descriptor_hook = scr_native_prototype_descriptor;
}

/* +1, or NULL before the value with this id is built. */
ScrDyn *scr_dyn_native_ctor_cached(const char *id, size_t id_len) {
  for (size_t i = 0; i < scr_native_ctor_count; i++)
    if (scr_native_ctors[i].id_len == id_len && memcmp(scr_native_ctors[i].id, id, id_len) == 0)
      return scr_dyn_retain(scr_native_ctors[i].value);
  return NULL;
}

/* Keeps `value` (borrowed; retained) under `id`, a static literal, and answers it +1. */
ScrDyn *scr_dyn_native_ctor_store(const char *id, size_t id_len, ScrDyn *value) {
  if (scr_native_ctor_count == SCR_NATIVE_CTOR_MAX) scr_trap("scriptc: too many native constructor values\n");
  if (scr_native_ctor_count == 0) scr_atexit(scr_native_ctors_cleanup);
  scr_native_ctors[scr_native_ctor_count].id = id;
  scr_native_ctors[scr_native_ctor_count].id_len = id_len;
  scr_native_ctors[scr_native_ctor_count].value = scr_dyn_retain(value);
  scr_native_ctor_count++;
  return scr_dyn_retain(value);
}

/* Defines the non-enumerable data property `key` of `target` (a function or object): `value` borrowed. */
void scr_dyn_native_define_hidden(ScrDyn *target, ScrDyn *key, ScrDyn *value, bool fixed) {
  ScrDyn *descriptor = scr_dyn_new_obj();
  scr_dyn_obj_set(descriptor, "value", 5, scr_dyn_retain(value));
  scr_dyn_obj_set(descriptor, "writable", 8, scr_dyn_new_bool(!fixed));
  scr_dyn_obj_set(descriptor, "enumerable", 10, scr_dyn_new_bool(false));
  scr_dyn_obj_set(descriptor, "configurable", 12, scr_dyn_new_bool(!fixed));
  scr_dyn_release(scr_dyn_define_property(target, key, descriptor));
  scr_dyn_release(descriptor);
}

static void scr_native_hidden(ScrDyn *target, const char *key, ScrDyn *value, bool fixed) {
  ScrStr *name = scr_str_new(key, strlen(key));
  ScrDyn *property = scr_dyn_new_str(name);
  scr_str_release(name);
  scr_dyn_native_define_hidden(target, property, value, fixed);
  scr_dyn_release(property);
}

/* Parallel dyn arrays of names (strings) and values: functions writable and configurable, the rest fixed. */
static void scr_native_statics(ScrDyn *target, const ScrDyn *names, const ScrDyn *values) {
  if (names->kind != SCR_DYN_ARR || values->kind != SCR_DYN_ARR || names->v.arr.len != values->v.arr.len)
    scr_trap("scriptc: native constructor statics are not parallel arrays\n");
  for (size_t i = 0; i < names->v.arr.len && !scr_exc_pending(); i++) {
    ScrDyn *value = values->v.arr.items[i];
    scr_dyn_native_define_hidden(target, names->v.arr.items[i], value, value->kind != SCR_DYN_FUNC);
  }
}

ScrDyn *scr_dyn_native_array_ctor_value(ScrDyn *is_array, ScrDyn *from, ScrDyn *of) {
  ScrDyn *ctor = scr_dyn_array_constructor();
  scr_native_hidden(ctor, "isArray", is_array, false);
  scr_native_hidden(ctor, "from", from, false);
  scr_native_hidden(ctor, "of", of, false);
  ScrDyn *prototype = scr_dyn_array_prototype();
  scr_native_hidden(ctor, "prototype", prototype, true);
  scr_dyn_release(prototype);
  ScrDyn *out = scr_dyn_native_ctor_store("Array", 5, ctor);
  scr_dyn_release(ctor);
  return out;
}

/* Object(value) and new Object(value): a fresh object for nullish (or no) input, the object itself otherwise. The
 * native host has no primitive wrapper objects, so a primitive is refused as on the WasmGC native host. */
static ScrDyn *scr_native_object_call(ScrClosure *closure, ScrDyn *const *args, size_t argc) {
  (void)closure;
  const ScrDyn *value = argc > 0 ? args[0] : NULL;
  if (!value || value->kind == SCR_DYN_UNDEF || value->kind == SCR_DYN_NULL) return scr_dyn_new_obj();
  switch (value->kind) {
  case SCR_DYN_BOOL: case SCR_DYN_NUM: case SCR_DYN_STR: case SCR_DYN_BIGINT: case SCR_DYN_SYMBOL: {
    static const char message[] = "Object(primitive) boxing is not supported on compiled values yet";
    scr_throw_error_msg(SCR_ERR_TYPE, message, sizeof message - 1);
    return NULL;
  }
  default: return scr_dyn_retain((ScrDyn *)value);
  }
}

ScrDyn *scr_dyn_native_object_ctor_value(ScrDyn *names, ScrDyn *values) {
  ScrClosure *closure = scr_closure_new(NULL, 0);
  /* An ordinary constructor: `new` creates the receiver from `prototype` and keeps the call's object result. */
  closure->function_kind = 4;
  ScrDyn *ctor = scr_dyn_new_func(closure, scr_native_object_call, 1, "native:Object", "Object");
  scr_native_statics(ctor, names, values);
  ScrDyn *prototype = scr_dyn_object_prototype();
  scr_native_hidden(ctor, "prototype", prototype, true);
  scr_dyn_release(prototype);
  ScrDyn *out = scr_dyn_native_ctor_store("Object", 6, ctor);
  scr_dyn_release(ctor);
  return out;
}

/* A constructor value carrying statics (String, Number, Function), built once per id (a static literal). The
 * native host keeps no Function.prototype object (functions inherit nothing reflectable here), so Function's value
 * carries no `prototype`. */
ScrDyn *scr_dyn_native_ctor_statics(ScrDyn *ctor, ScrDyn *names, ScrDyn *values, const char *id, size_t id_len) {
  scr_native_statics(ctor, names, values);
  return scr_dyn_native_ctor_store(id, id_len, ctor);
}

/* Object.is as a value (dyn.builtinFunction): SameValue over its first two arguments (missing ones are undefined). */
static ScrDyn *scr_native_object_is(ScrClosure *closure, ScrDyn *const *args, size_t argc) {
  (void)closure;
  const ScrDyn *left = argc > 0 ? args[0] : scr_dyn_undefined();
  const ScrDyn *right = argc > 1 ? args[1] : scr_dyn_undefined();
  return scr_dyn_new_bool(scr_dyn_same_value(left, right));
}

/* A standard-library function taken as a value (dyn.builtinFunction; the compiler admits "Object.is" only): one
 * compiled function for the program's life, +1. */
ScrDyn *scr_dyn_native_builtin_function(const char *id, size_t id_len) {
  ScrDyn *cached = scr_dyn_native_ctor_cached(id, id_len);
  if (cached) return cached;
  if (id_len != 9 || memcmp(id, "Object.is", 9) != 0) scr_trap("scriptc: unknown native builtin function\n");
  ScrDyn *fn = scr_dyn_new_func(scr_closure_new(NULL, 0), scr_native_object_is, 2, "native:Object.is", "is");
  ScrDyn *out = scr_dyn_native_ctor_store(id, id_len, fn);
  scr_dyn_release(fn);
  return out;
}

/* Whether an ordinary object's prototype chain reaches Object.prototype (Object.create(null) and objects built on
 * one do not). Arrays and functions on the chain inherit from Object.prototype themselves. */
static bool scr_native_inherits_object(const ScrDyn *value) {
  ScrDyn *object_prototype = scr_dyn_object_prototype();
  bool result = false;
  for (const ScrDyn *current = value; current; current = current->prototype) {
    if (current == object_prototype) { result = current != value; break; }
    if (current->kind != SCR_DYN_OBJ) { result = true; break; }
    if (!current->prototype) { result = !current->null_proto; break; }
  }
  scr_dyn_release(object_prototype);
  return result;
}

static bool scr_native_name_is(const char *name, size_t len, const char *literal) {
  return len == strlen(literal) && memcmp(name, literal, len) == 0;
}

/* `value instanceof G` for a builtin constructor global G (dyn.instanceOfGlobal): compiled values answer by their
 * kind. A host value (JSVAL, the native host island's page objects) is an Object, a Function when the host says it is
 * callable and an Array when the host says so; the host holds no Map, Set, Date, RegExp or Promise of its own, and
 * the page-brand constructors (Number, String, Boolean, Symbol, BigInt, WeakRef, ...) have no instances among
 * compiled values. */
bool scr_dyn_native_instance_of_global(const ScrDyn *value, const char *name, size_t len) {
  if (!value) return false;
  ScrDynKind kind = value->kind;
  if (kind == SCR_DYN_NULL || kind == SCR_DYN_UNDEF || kind == SCR_DYN_BOOL || kind == SCR_DYN_NUM ||
      kind == SCR_DYN_STR || kind == SCR_DYN_BIGINT || kind == SCR_DYN_SYMBOL)
    return false;
  if (scr_native_name_is(name, len, "Object")) return kind == SCR_DYN_OBJ ? scr_native_inherits_object(value) : true;
  if (scr_native_name_is(name, len, "Function"))
    return kind == SCR_DYN_FUNC || (kind == SCR_DYN_JSVAL && scr_dyn_isl_typeof_is(value, "function"));
  if (scr_native_name_is(name, len, "Array")) return kind == SCR_DYN_ARR || (kind == SCR_DYN_JSVAL && scr_dyn_isl_is_array(value));
  if (scr_native_name_is(name, len, "Promise")) return kind == SCR_DYN_PROMISE;
  if (kind != SCR_DYN_HANDLE) return false;
  ScrDynHandleTag tag = value->v.handle.tag;
  if (scr_native_name_is(name, len, "Map")) return tag == SCR_DYNH_MAP;
  if (scr_native_name_is(name, len, "Set")) return tag == SCR_DYNH_SET;
  if (scr_native_name_is(name, len, "WeakMap")) return tag == SCR_DYNH_WEAK_MAP;
  if (scr_native_name_is(name, len, "WeakSet")) return tag == SCR_DYNH_WEAK_SET;
  if (scr_native_name_is(name, len, "Date")) return tag == SCR_DYNH_DATE;
  if (scr_native_name_is(name, len, "RegExp")) return tag == SCR_DYNH_REGEXP;
  return false;
}

/* SCR_RECORD_FROZEN and scr_record_frozen_word are in scr_dyn_native.h (scr_json.c reads the bit too). */
bool scr_record_is_frozen(const void *record) { return scr_record_frozen_word(record); }

/* Object.freeze of a record crossing as an untyped value (the compiler emits it for freezable shapes only): the
 * record's bit through its capsule, then the capsule's view. A value that is no capsule freezes as itself. +1. */
ScrDyn *scr_dyn_freeze_record(ScrDyn *value) {
  if (value->kind != SCR_DYN_TYPED_REF) return scr_dyn_freeze(value);
  scr_record_freeze(value->v.typed_ref.ptr);
  if (value->v.typed_ref.materialized) scr_dyn_release(scr_dyn_freeze(value->v.typed_ref.materialized));
  return scr_dyn_retain(value);
}

/* A width copy of a record keeps its source's integrity level (a frozen record's copy is frozen). */
void scr_record_inherit(void *copy, const void *source) {
  if (scr_record_frozen_word(source)) scr_record_freeze(copy);
}

/* The dyn copy of a frozen record is frozen too (Object.isFrozen, and a write through the untyped value throws
 * before it could commit to the record). Runs before the copy is marked a native snapshot. */
void scr_record_freeze_view(const void *record, ScrDyn *view) {
  if (scr_record_frozen_word(record)) scr_dyn_release(scr_dyn_freeze(view));
}


/* ── numeric keys on compiled dyn values (dyn.isArrayIndex & co) ──────────
 * The class index dispatchers' fast tests: a compiled dyn array with an integer index below its length (a store: at most
 * its length; isArrayReadIndex: a typed list held as an untyped value below its length too, and an array whose prototype
 * is Array's own, which has no elements, past its end), a typed
 * array with an integer index in i32 range, a string with an integer index below its UTF-16 length. The accessors read and write
 * exactly as the ToString(index) key path does, without making the string. */
static double scr_dyn_native_utf16_len(const ScrDyn *value) { return scr_str_utf16_len(value->v.str); }

enum { SCR_NATIVE_INDEX_ARRAY = 0, SCR_NATIVE_INDEX_ARRAY_STORE = 1, SCR_NATIVE_INDEX_TYPED = 2, SCR_NATIVE_INDEX_STRING = 3, SCR_NATIVE_INDEX_ARRAY_READ = 4 };

bool scr_dyn_native_index_test(const ScrDyn *value, double index, int test) {
  if (!value || !(index >= 0) || floor(index) != index) return false;
  switch (test) {
  case SCR_NATIVE_INDEX_ARRAY: return value->kind == SCR_DYN_ARR && index < (double)value->v.arr.len;
  case SCR_NATIVE_INDEX_ARRAY_STORE: return value->kind == SCR_DYN_ARR && index <= (double)value->v.arr.len;
  /* A DataView has no elements: its numeric keys are named properties. */
  case SCR_NATIVE_INDEX_TYPED: return value->kind == SCR_DYN_BYTES && !value->v.bytes->is_data_view && index < 2147483648.0;
  case SCR_NATIVE_INDEX_STRING: return value->kind == SCR_DYN_STR && index < scr_dyn_native_utf16_len(value);
  case SCR_NATIVE_INDEX_ARRAY_READ:
    if (value->kind == SCR_DYN_TYPED_REF) return index < scr_dyn_arr_len(value);
    return value->kind == SCR_DYN_ARR && (index < (double)value->v.arr.len || (!value->prototype && index < 4294967295.0));
  default: return false;
  }
}

/* arr[index] of a compiled dyn array (the test passed): the element, a hole or past the end reading as the key
 * path does. A list that a loop's body handed to typed code is a typed list's capsule by now. +1. */
ScrDyn *scr_dyn_native_array_index_get(const ScrDyn *array, double index) {
  if (!array || (array->kind != SCR_DYN_ARR && array->kind != SCR_DYN_TYPED_REF)) scr_trap("scriptc: dyn.arrayIndexGet of a non-array\n");
  return scr_dyn_arr_at(array, index);
}

/* arr[index] = value (the test passed): growth, holes, frozen and sealed arrays as in the key write. Borrows. */
void scr_dyn_native_array_index_set(ScrDyn *array, double index, ScrDyn *value) {
  if (!array || array->kind != SCR_DYN_ARR) scr_trap("scriptc: dyn.arrayIndexSet of a non-array\n");
  scr_dyn_arr_index_set(array, (size_t)index, value);
}

/* typed[index] and string[index] (the test passed). +1. */
ScrDyn *scr_dyn_native_element_get(const ScrDyn *value, double index) {
  if (!value || (value->kind != SCR_DYN_STR && value->kind != SCR_DYN_BYTES)) scr_trap("scriptc: dyn.typedArrayIndexGet of another value\n");
  ScrDyn *element = value->kind == SCR_DYN_STR ? scr_dyn_string_index_get(value, index) : scr_dyn_bytes_index_get(value, index);
  return element ? element : scr_dyn_retain(scr_dyn_undefined());
}

/* typed[index] = value (the test passed): the value is converted even when the index is past the end, which then stores
 * nothing. Borrows. */
void scr_dyn_native_typed_index_set(ScrDyn *value, double index, ScrDyn *stored) {
  if (!value || value->kind != SCR_DYN_BYTES) scr_trap("scriptc: dyn.typedArrayIndexSet of another value\n");
  ScrBytes *bytes = value->v.bytes;
#ifdef SCR_JS_OBJECT_MODEL
  if (scr_bytes_elem_is_bigint(bytes->elem)) {
    scr_bytes_set_bigint(bytes, index, stored);
    return;
  }
#endif
  double number;
  if (!scr_dyn_number_coerce_js(stored, &number)) return;
  if (index < (double)bytes->len) scr_bytes_set(bytes, index, number);
}

/* ── new Map(iterable) / new Set(iterable) on untyped values (dyn.newCollection) ──
 * A compiled native collection (the runtime's Map<unknown, unknown> / Set<unknown> handles), seeded from the source
 * the frontend has opened: undefined and null seed nothing; anything else iterates (a non-iterable throws Node's
 * TypeError there). A Map entry is an object whose "0" and "1" are its key and value. */
static ScrDyn *scr_native_entry_read(const ScrDyn *entry, size_t index) {
  if (entry->kind == SCR_DYN_ARR) return scr_dyn_arr_at(entry, (double)index);
  if (entry->kind == SCR_DYN_TYPED_REF) {
    ScrDyn *view = scr_dyn_typed_ref_materialize(entry);
    if (!view) return NULL;
    ScrDyn *out = scr_native_entry_read(view, index);
    scr_dyn_release(view);
    return out;
  }
  const char key = (char)('0' + index);
  ScrDyn *value = entry->kind == SCR_DYN_OBJ ? scr_dyn_obj_get(entry, &key, 1) : NULL;
  return scr_dyn_retain(value ? value : scr_dyn_undefined());
}

static bool scr_native_is_entry_object(const ScrDyn *entry) {
  return entry->kind == SCR_DYN_ARR || entry->kind == SCR_DYN_OBJ || entry->kind == SCR_DYN_TYPED_REF ||
         entry->kind == SCR_DYN_FUNC || entry->kind == SCR_DYN_HANDLE;
}

/* A Map of dyn keys and values: both sides retained and traced. */
static const ScrMapOps scr_native_map_ops = {
  scr_dyn_retain_v, scr_dyn_release_v, scr_dyn_trace_v,
  scr_dyn_retain_v, scr_dyn_release_v, scr_dyn_trace_v, NULL
};

static ScrDyn *scr_native_map_new(const ScrDyn *seed) {
  ScrDyn *entries = NULL;
  if (seed->kind != SCR_DYN_NULL && seed->kind != SCR_DYN_UNDEF) {
    entries = scr_dyn_destructure_rest(seed, NULL);
    if (!entries) return NULL;
  }
  ScrMap *map = scr_map_new(SCR_MAP_KEY_DYN, SCR_MAP_VAL_REF, &scr_native_map_ops);
  for (size_t i = 0; entries && i < entries->v.arr.len && !scr_exc_pending(); i++) {
    const ScrDyn *entry = entries->v.arr.items[i];
    if (!scr_native_is_entry_object(entry)) {
      ScrStr *shown = scr_dyn_display(entry);
      size_t capacity = shown->len + 48;
      char *message = malloc(capacity);
      if (!message) scr_trap("scriptc: out of memory\n");
      int used = snprintf(message, capacity, "Iterator value %.*s is not an entry object", (int)shown->len, shown->data);
      scr_str_release(shown);
      scr_throw_error_msg(SCR_ERR_TYPE, message, (size_t)used);
      free(message);
      break;
    }
    ScrDyn *key = scr_native_entry_read(entry, 0);
    ScrDyn *value = key ? scr_native_entry_read(entry, 1) : NULL;
    if (key && value) scr_map_dyn_set(map, key, value, false);
    scr_dyn_release(key);
    scr_dyn_release(value);
  }
  scr_dyn_release(entries);
  if (scr_exc_pending()) { scr_map_release(map); return NULL; }
  ScrDyn *result = scr_dyn_native_map(map);
  scr_map_release(map);
  return result;
}

/* +1, or NULL with the TypeError pending. `kind` is "Map" or "Set" (the compiler admits only those). */
ScrDyn *scr_dyn_native_collection_new(const char *kind, const ScrDyn *seed) {
  if (strcmp(kind, "Set") == 0) return scr_dyn_native_set_new(seed);
  if (strcmp(kind, "Map") == 0) return scr_native_map_new(seed);
  scr_trap("scriptc: dyn.newCollection of an unknown collection\n");
}

/* dyn.needsOpen and dyn.opened (scr_dyn_native_needs_open, scr_dyn_native_opened) are in scr_dyn_native_open.c, a
 * base unit: static programs reach them too. */
