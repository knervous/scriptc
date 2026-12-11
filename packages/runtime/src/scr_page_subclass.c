/* JavaScript classes over page constructors on the native page lane (page-class-base.ts: the WasmGC host's
 * js.pageSubclass).
 *
 * `var Notifier = class extends (canUseDOM ? ResizeObserver : Mock) { constructor(cb) { super((e) => cb(e, this)); … } }`:
 * the class value is a native constructor whose construction runs the compiled constructor body as init(superCall,
 * ...args); superCall constructs the base (a page constructor, or a program class) with the arguments it is given and
 * answers the made object, the body's `this` from then on. The made object is the page's own (a real ResizeObserver),
 * and the class's prototype (new.target's: a subclass's constructor builds its own) becomes its prototype for the
 * program: Object.getPrototypeOf, instanceof and the prototype's own members (`constructor`) answer through it, every
 * other member through the page object itself. The program prototype of a page object lives in hi_adopted, keyed by
 * the host's reference (one per object), while the cell the construction made holds the object: its last release
 * forgets the entry, so a reference the host hands out again never inherits it.
 *
 * A unit of its own (the runtime feature pageSubclass), so a page program with no such class links none of it: the host
 * island reaches it through the JSVAL operations this unit puts over its own (ps_install) and the release hook of a cell
 * that holds an adopted object.
 *
 * Over the language's Map or Set (`class OrderedDict extends Map`, owner decision 12-09: real subclasses; the compiler's
 * js.builtinSubclass and js.builtinSuper) the made object is the runtime's own collection, and new.target's prototype
 * is in place before any entry is added: the handle property tables hold it (scr_dyn_handle_props.c's collection
 * prototypes, which this builder alone reaches), so the constructor's adder is the class's own `set` or `add` when it
 * has one, the collection's reads and calls find the class's members first, and `super.name(...)` calls the
 * collection's own method past them. Over another such class the construction is that class's own, with new.target's
 * prototype. A program without such a class links none of this half. */
#include "scr_runtime.h"
#include "scr_host_island_cell.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

_Noreturn static void ps_fail(void) {
  fprintf(stderr, "scriptc page subclass: out of memory\n");
  abort();
}

static void ps_type_error(const char *msg) { scr_throw_error_msg(SCR_ERR_TYPE, msg, strlen(msg)); }

typedef struct HiAdopted HiAdopted;
static HiAdopted *hi_adopted_entry(const ScrJsval *cell);
static ScrDyn *hi_adopted_member(const ScrJsval *cell, const char *key, size_t len);
static ScrDyn *hi_adopted_prototype(const ScrJsval *cell);
static bool hi_adopted_set(ScrJsval *cell, HiAdopted *e, const ScrStr *k, const ScrDyn *v);

/* ── the JSVAL operations over the island's own ────────────────────────────────────────────────────────────────── */

static ScrDynJsvalOps ps_ops;

static void hi_adopted_forget(ScrHostRef ref);

static ScrDyn *ps_key_get(ScrJsval *cell, const ScrStr *k) {
  ScrDyn *own = hi_adopted_member(cell, k->data, k->len);
  return own ? own : scr_hi_dynjs_base->key_get(cell, k);
}

static bool ps_key_set(ScrJsval *cell, const ScrStr *k, const ScrDyn *v) {
  HiAdopted *e = hi_adopted_entry(cell);
  return e ? hi_adopted_set(cell, e, k, v) : scr_hi_dynjs_base->key_set(cell, k, v);
}

static ScrDyn *ps_reflect(ScrJsval *cell, const ScrStr *k) {
  ScrDyn *adopted = k ? NULL : hi_adopted_prototype(cell);
  return adopted ? adopted : scr_hi_dynjs_base->reflect(cell, k);
}

/* A method call on a page object with a program prototype whose own (program) properties or prototypes hold the method:
 * that function, called on the object; else the page object's own. */
static ScrDyn *ps_invoke(ScrJsval *cell, const char *method, ScrDyn *const *args, size_t argc, const char *what) {
  ScrDyn *fn = hi_adopted_member(cell, method, strlen(method));
  if (!fn) return scr_hi_dynjs_base->invoke(cell, method, args, argc, what);
  ScrDyn *self = scr_dyn_from_jsval(cell), *result = NULL;
  if (!scr_dyn_is_callable(fn)) {
    char message[256];
    snprintf(message, sizeof message, "%s is not a function", what ? what : method);
    ps_type_error(message);
  } else {
    scr_dyn_this_push_dyn(self);
    result = scr_dyn_call(fn, args, argc, what ? what : method);
    scr_dyn_this_pop();
  }
  scr_dyn_release(self);
  scr_dyn_release(fn);
  return result;
}

static void ps_install(void) {
  if (scr_hi_dynjs_ops == &ps_ops) return;
  ps_ops = *scr_hi_dynjs_base;
  ps_ops.key_get = ps_key_get;
  ps_ops.key_set = ps_key_set;
  ps_ops.reflect = ps_reflect;
  ps_ops.invoke = ps_invoke;
  scr_hi_adopted_forget = hi_adopted_forget;
  scr_hi_dynjs_ops = &ps_ops;
}

struct HiAdopted {
  ScrHostRef ref; /* 0 = free */
  ScrDyn *proto;  /* +1 */
  ScrDyn *own;    /* +1 or NULL: the properties the program set that the page object does not have (`this.label = …`) */
};
static SCR_TL struct {
  HiAdopted *at;
  size_t len, cap; /* cap: a power of two, or 0 */
} hi_adopted;

static size_t hi_adopted_slot(ScrHostRef ref) {
  size_t mask = hi_adopted.cap - 1, i = (size_t)(ref * 0x9E3779B97F4A7C15ull) & mask;
  while (hi_adopted.at[i].ref != 0 && hi_adopted.at[i].ref != ref) i = (i + 1) & mask;
  return i;
}

static void hi_adopted_put(ScrHostRef ref, ScrDyn *proto) {
  if ((hi_adopted.len + 1) * 2 > hi_adopted.cap) {
    HiAdopted *old = hi_adopted.at;
    size_t old_cap = hi_adopted.cap;
    hi_adopted.cap = old_cap ? old_cap * 2 : 16;
    hi_adopted.at = calloc(hi_adopted.cap, sizeof *hi_adopted.at);
    if (!hi_adopted.at) ps_fail();
    for (size_t i = 0; i < old_cap; i++)
      if (old[i].ref) hi_adopted.at[hi_adopted_slot(old[i].ref)] = old[i];
    free(old);
  }
  HiAdopted *e = &hi_adopted.at[hi_adopted_slot(ref)];
  if (e->ref) scr_dyn_release(e->proto);
  else hi_adopted.len++, e->own = NULL;
  e->ref = ref;
  e->proto = proto;
}

static HiAdopted *hi_adopted_entry(const ScrJsval *cell) {
  if (!hi_adopted.len || cell->kind != SCR_HV_OBJECT) return NULL;
  HiAdopted *e = &hi_adopted.at[hi_adopted_slot(cell->ref)];
  return e->ref ? e : NULL;
}

static ScrDyn *hi_adopted_find(const ScrJsval *cell) {
  HiAdopted *e = hi_adopted_entry(cell);
  return e ? e->proto : NULL;
}

static void hi_adopted_forget(ScrHostRef ref) {
  if (!hi_adopted.len) return;
  size_t mask = hi_adopted.cap - 1, i = hi_adopted_slot(ref);
  if (!hi_adopted.at[i].ref) return;
  scr_dyn_release(hi_adopted.at[i].proto);
  if (hi_adopted.at[i].own) scr_dyn_release(hi_adopted.at[i].own);
  hi_adopted.at[i].ref = 0;
  hi_adopted.at[i].proto = NULL;
  hi_adopted.at[i].own = NULL;
  hi_adopted.len--;
  /* Linear probing: the entries after the hole move back where their probe finds them. */
  for (size_t j = (i + 1) & mask; hi_adopted.at[j].ref; j = (j + 1) & mask) {
    HiAdopted moved = hi_adopted.at[j];
    hi_adopted.at[j].ref = 0;
    hi_adopted.at[hi_adopted_slot(moved.ref)] = moved;
  }
}

/* The page object's program prototype (+1), or NULL for one that has none. */
static ScrDyn *hi_adopted_prototype(const ScrJsval *cell) {
  ScrDyn *proto = hi_adopted_find(cell);
  return proto ? scr_dyn_retain(proto) : NULL;
}

/* A member the page object's program prototypes hold as their own (+1), up to the first that is no program object; NULL
 * when none does (the page object answers). */
static ScrDyn *hi_adopted_member(const ScrJsval *cell, const char *key, size_t len) {
  HiAdopted *e = hi_adopted_entry(cell);
  if (!e) return NULL;
  ScrDyn *mine = e->own ? scr_dyn_obj_get(e->own, key, len) : NULL;
  if (mine) return scr_dyn_retain(mine);
  for (const ScrDyn *at = e->proto; at && at->kind == SCR_DYN_OBJ; at = scr_dyn_own_prototype(at)) {
    ScrDyn *member = scr_dyn_obj_get(at, key, len);
    if (member) return scr_dyn_retain(member);
  }
  return NULL;
}

/* The program prototype of a page object a construction made: `value` a page object, `proto` borrowed. False for
 * any other value (the caller gives it the prototype the ordinary way). */
static bool hi_adopt_prototype(ScrDyn *value, ScrDyn *proto) {
  if (value->kind != SCR_DYN_JSVAL || value->v.jsval.cell->kind != SCR_HV_OBJECT) return false;
  ps_install();
  value->v.jsval.cell->adopted = true;
  hi_adopted_put(value->v.jsval.cell->ref, scr_dyn_retain(proto));
  return true;
}

/* A write to a page object with a program prototype: the page object's own when it has the property, else the
 * program's own property of the object (a ResizeObserver has none of `this.label = …`). */
static bool hi_adopted_set(ScrJsval *cell, HiAdopted *e, const ScrStr *k, const ScrDyn *v) {
  if (!e->own || !scr_dyn_obj_get(e->own, k->data, k->len)) {
    ScrJsval *current = scr_jsval_get_prop(cell, k);
    if (!current) return false;
    bool page = current->kind != SCR_HV_UNDEFINED;
    scr_jsval_release(current);
    if (page) {
      ScrJsval *vj = scr_jsval_from_dyn_ref(v);
      if (!vj) return false;
      int ok = scr_jsval_set_prop(cell, k, vj);
      scr_jsval_release(vj);
      return ok != 0;
    }
  }
  if (!e->own) e->own = scr_dyn_new_obj();
  scr_dyn_obj_set(e->own, k->data, k->len, scr_dyn_retain((ScrDyn *)v));
  return true;
}

static ScrDyn *hi_subclass_cap(ScrClosure *closure, size_t i) { return scr_box_get_ref(closure->caps[i]); }

static ScrDyn *hi_subclass_construct(ScrClosure *closure, ScrDyn *const *args, size_t argc);

/* The constructor's caps: 0 the base, 1 init (undefined: none of its own), 2 the class's name (a string). The base
 * constructed for new.target's prototype `proto` (Reflect.construct's newTarget): over another such class, that class's
 * own construction runs with it, so a method its constructor calls is the subclass's from the start, as in a browser;
 * over a page constructor or a program class, scr_dyn_construct, and the caller gives the made object the prototype. */
static ScrDyn *hi_subclass_construct_base(ScrClosure *closure, ScrDyn *proto, ScrDyn *const *args, size_t argc) {
  ScrDyn *base = hi_subclass_cap(closure, 0), *name = hi_subclass_cap(closure, 2), *made;
  if (proto && proto->kind == SCR_DYN_OBJ && base->kind == SCR_DYN_FUNC && base->v.fn.thunk == hi_subclass_construct) {
    ScrDyn *receiver = scr_dyn_obj_create(proto);
    scr_dyn_this_push_dyn(receiver);
    made = scr_dyn_call(base, args, argc, name->v.str->data);
    scr_dyn_this_pop();
    scr_dyn_release(receiver);
  } else {
    ScrDyn *list = scr_dyn_new_arr();
    for (size_t i = 0; i < argc; i++) scr_dyn_arr_push(list, scr_dyn_retain(args[i]));
    made = scr_dyn_construct(base, list, name->v.str);
    scr_dyn_release(list);
  }
  scr_dyn_release(name);
  scr_dyn_release(base);
  return made;
}

/* The made object takes new.target's prototype at once, so that the rest of the constructor body (`this.label = …`)
 * writes to an object that has it. */
static void hi_subclass_prototype(ScrDyn *made, ScrDyn *proto) {
  if (!made || !proto || proto->kind != SCR_DYN_OBJ || hi_adopt_prototype(made, proto)) return;
  ScrDyn *set = scr_dyn_set_prototype(made, proto);
  if (set) scr_dyn_release(set);
}

/* superCall's caps: 0 the base, 1 the made object (undefined until it runs), 2 the class's name, 3 new.target's
 * prototype. */
static ScrDyn *hi_subclass_super(ScrClosure *closure, ScrDyn *const *args, size_t argc) {
  ScrDyn *proto = hi_subclass_cap(closure, 3);
  ScrDyn *made = hi_subclass_construct_base(closure, proto, args, argc);
  if (!made) {
    scr_dyn_release(proto);
    return NULL;
  }
  hi_subclass_prototype(made, proto);
  scr_dyn_release(proto);
  scr_box_set_ref(closure->caps[1], scr_dyn_retain(made));
  return made;
}

static ScrBox *hi_subclass_box(ScrDyn *value) {
  ScrBox *box = scr_box_new_obj(scr_dyn_retain_v, scr_dyn_release_v, scr_dyn_trace_v);
  scr_box_set_ref(box, value);
  return box;
}

static ScrDyn *hi_builtin_super(ScrClosure *closure, ScrDyn *const *args, size_t argc);
static ScrDyn *hi_builtin_make(ScrClosure *closure, ScrDyn *proto, ScrDyn *const *args, size_t argc);
static void hi_builtin_prototype(ScrDyn *made, ScrDyn *proto);

/* A construction of the class value: `builtin` is the js.builtinSubclass builder's (a constant in each caller). */
static inline __attribute__((always_inline)) ScrDyn *hi_construct(ScrClosure *closure, ScrDyn *const *args, size_t argc, bool builtin) {
  ScrDyn *self = scr_dyn_this_get(), *name = hi_subclass_cap(closure, 2), *made = NULL;
  if (self->kind != SCR_DYN_OBJ) {
    char message[256];
    snprintf(message, sizeof message, "Class constructor %.*s cannot be invoked without 'new'", (int)name->v.str->len, name->v.str->data);
    ps_type_error(message);
  } else {
    /* (new.target's prototype: the receiver scr_dyn_construct made for this construction.) */
    ScrDyn *proto = scr_dyn_get_prototype(self), *init = hi_subclass_cap(closure, 1);
    if (init->kind == SCR_DYN_UNDEF || init->kind == SCR_DYN_NULL) {
      made = builtin ? hi_builtin_make(closure, proto, args, argc) : hi_subclass_construct_base(closure, proto, args, argc);
    } else {
      ScrClosure *call = scr_closure_new(NULL, 4);
      call->caps[0] = hi_subclass_box(hi_subclass_cap(closure, 0));
      call->caps[1] = hi_subclass_box(scr_dyn_retain(scr_dyn_undefined()));
      call->caps[2] = hi_subclass_box(scr_dyn_retain(name));
      call->caps[3] = hi_subclass_box(proto ? scr_dyn_retain(proto) : scr_dyn_retain(scr_dyn_undefined()));
      ScrDyn *super_call = scr_dyn_new_func(call, builtin ? hi_builtin_super : hi_subclass_super, 0, "native:page-subclass", "super");
      ScrDyn **argv = malloc((argc + 1) * sizeof *argv);
      if (!argv) ps_fail();
      argv[0] = super_call;
      for (size_t i = 0; i < argc; i++) argv[i + 1] = args[i];
      ScrDyn *result = scr_dyn_call(init, argv, argc + 1, name->v.str->data);
      free(argv);
      if (result) {
        scr_dyn_release(result);
        made = scr_box_get_ref(call->caps[1]);
        if (made->kind == SCR_DYN_UNDEF) {
          scr_dyn_release(made);
          made = NULL;
          static const char message[] = "Must call super constructor in derived class before accessing 'this' or returning from derived constructor";
          scr_throw_error_msg(SCR_ERR_REFERENCE, message, sizeof message - 1);
        }
      }
      scr_dyn_release(super_call);
    }
    scr_dyn_release(init);
    if (builtin) hi_builtin_prototype(made, proto);
    else hi_subclass_prototype(made, proto);
    if (proto) scr_dyn_release(proto);
  }
  scr_dyn_release(name);
  scr_dyn_release(self);
  return made;
}

static ScrDyn *hi_subclass_construct(ScrClosure *closure, ScrDyn *const *args, size_t argc) {
  return hi_construct(closure, args, argc, false);
}

/* The class value (+1) over `construct`. Its prototype inherits the base's when that is a program object (a program
 * class); over a page constructor (or Map or Set) it is a program object of its own, which the made objects adopt. */
static inline __attribute__((always_inline)) ScrDyn *hi_class_value(ScrDyn *base, ScrDyn *init, ScrStr *name, ScrDynThunk construct) {
  ScrClosure *closure = scr_closure_new(NULL, 3);
  closure->function_kind = SCR_CLOSURE_KIND_OWN_PROTOTYPE;
  closure->caps[0] = hi_subclass_box(scr_dyn_retain(base));
  closure->caps[1] = hi_subclass_box(scr_dyn_retain(init));
  /* The function keeps the pointer its name is given: the text of the string the closure holds for its life. */
  ScrStr *label = scr_str_new(name->data, name->len);
  closure->caps[2] = hi_subclass_box(scr_dyn_new_str(label));
  ScrDyn *ctor = scr_dyn_new_func(closure, construct, 0, "native:page-subclass", label->data);
  scr_str_release(label);
  ScrDyn *inherited = base->kind == SCR_DYN_FUNC ? scr_dyn_fn_get(base, "prototype", 9) : NULL;
  ScrDyn *prototype = inherited && inherited->kind == SCR_DYN_OBJ ? scr_dyn_obj_create(inherited) : scr_dyn_new_obj();
  if (inherited) scr_dyn_release(inherited);
  /* The statics inherit a plain function's (a program class's statics are its own capsule's, which no prototype reaches). */
  if (base->kind == SCR_DYN_FUNC && !base->v.fn.class_obj) {
    ScrDyn *linked = scr_dyn_set_prototype(ctor, base);
    if (linked) scr_dyn_release(linked);
  }
  /* `constructor`: writable and configurable, not enumerable, as a class's prototype has it. */
  ScrDyn *ctor_key = scr_dyn_take_str(scr_str_new("constructor", 11));
  ScrDyn *ctor_desc = scr_dyn_new_obj();
  scr_dyn_obj_set(ctor_desc, "value", 5, scr_dyn_retain(ctor));
  scr_dyn_obj_set(ctor_desc, "writable", 8, scr_dyn_new_bool(true));
  scr_dyn_obj_set(ctor_desc, "configurable", 12, scr_dyn_new_bool(true));
  ScrDyn *ctor_defined = scr_dyn_define_property(prototype, ctor_key, ctor_desc);
  if (ctor_defined) scr_dyn_release(ctor_defined);
  scr_dyn_release(ctor_desc);
  scr_dyn_release(ctor_key);
  ScrDyn *key = scr_dyn_take_str(scr_str_new("prototype", 9));
  ScrDyn *descriptor = scr_dyn_new_obj();
  scr_dyn_obj_set(descriptor, "value", 5, prototype);
  ScrDyn *defined = scr_dyn_define_property(ctor, key, descriptor);
  if (defined) scr_dyn_release(defined);
  scr_dyn_release(descriptor);
  scr_dyn_release(key);
  return ctor;
}

/* js.pageSubclass(base, init, name): the class value (+1). */
ScrDyn *scr_js_page_subclass(ScrDyn *base, ScrDyn *init, ScrStr *name) {
  ps_install();
  return hi_class_value(base, init, name, hi_subclass_construct);
}


/* js.pageSuper: `super.name(...args)` in a method of such a class, the base's member called on `self`. Over a page
 * constructor, the page object's own member (past the program prototype it took); over a program class, its prototype's. */
ScrDyn *scr_js_page_super(ScrDyn *base, ScrDyn *self, ScrDyn *name, ScrDyn *args) {
  if (name->kind != SCR_DYN_STR) { ps_type_error("super member name is not a string"); return NULL; }
  ScrDyn *const *items = args->kind == SCR_DYN_ARR ? args->v.arr.items : NULL;
  size_t count = args->kind == SCR_DYN_ARR ? args->v.arr.len : 0;
  if (base->kind == SCR_DYN_JSVAL && self->kind == SCR_DYN_JSVAL && self->v.jsval.cell->kind == SCR_HV_OBJECT) {
    ScrJsval **cells = count ? malloc(count * sizeof *cells) : NULL;
    if (count && !cells) ps_fail();
    size_t made = 0;
    for (; made < count; made++) if (!(cells[made] = scr_jsval_from_dyn(items[made]))) break;
    ScrJsval *r = made == count ? scr_jsval_call_method(self->v.jsval.cell, name->v.str, (int)count, cells) : NULL;
    for (size_t i = 0; i < made; i++) scr_jsval_release(cells[i]);
    free(cells);
    if (!r) return NULL;
    ScrDyn *result = scr_dyn_from_jsval(r);
    scr_jsval_release(r);
    return result;
  }
  ScrDyn *prototype_key = scr_dyn_take_str(scr_str_new("prototype", 9));
  ScrDyn *prototype = scr_dyn_reflect_get(base, prototype_key, base);
  scr_dyn_release(prototype_key);
  if (!prototype) return NULL;
  ScrDyn *fn = scr_dyn_reflect_get(prototype, name, self);
  scr_dyn_release(prototype);
  if (!fn) return NULL;
  ScrDyn *result = NULL;
  if (!scr_dyn_is_callable(fn)) {
    ps_type_error("(intermediate value).method is not a function");
  } else {
    scr_dyn_this_push_dyn(self);
    result = scr_dyn_call(fn, items, count, "super method");
    scr_dyn_this_pop();
  }
  scr_dyn_release(fn);
  return result;
}

/* ── classes over Map or Set (js.builtinSubclass, js.builtinSuper) ─────────────────────────────────────────────── */

/* scr_dyn_handle_props.c's collection prototypes: the handle tables (+ adopt, prototype, member and base_invoke), which
 * the call installs. A program with such a class installs the handle tables (the compiler's handle-properties.ts), so
 * it links that unit; a reference without it is weak. Mach-O refuses an undefined weak reference in an executable, so
 * Apple gets a weak definition that answers NULL, which the unit's own replaces (as scr_fetch.c's references do). */
const ScrDynHandlePropsHooks *scr_dyn_handle_props_protos(void) __attribute__((weak));
#if defined(__APPLE__)
const ScrDynHandlePropsHooks *scr_dyn_handle_props_protos(void) { return NULL; }
#endif

static const ScrDynHandlePropsHooks *bs_tables(void) {
  return scr_dyn_handle_props_protos ? scr_dyn_handle_props_protos() : NULL;
}

/* Whether `base` is the language's Map (1) or Set (2) constructor (the runtime's own constructor values); 0 for any
 * other. */
static int bs_collection_base(const ScrDyn *base) {
  if (base->kind != SCR_DYN_FUNC || !base->v.fn.sig || !base->v.fn.name || strcmp(base->v.fn.sig, "native:constructor") != 0) return 0;
  return strcmp(base->v.fn.name, "Map") == 0 ? 1 : strcmp(base->v.fn.name, "Set") == 0 ? 2 : 0;
}

/* The made object takes new.target's prototype: a collection in the handle tables, any other object as
 * hi_subclass_prototype gives it. */
static void hi_builtin_prototype(ScrDyn *made, ScrDyn *proto) {
  if (made && proto && proto->kind == SCR_DYN_OBJ && made->kind == SCR_DYN_HANDLE) {
    const ScrDynHandlePropsHooks *tables = bs_tables();
    if (tables && tables->adopt(made, proto)) return;
  }
  hi_subclass_prototype(made, proto);
}

/* A property read on an iterator, a result or an entry: a native handle's (the runtime's own iterators) through its
 * ops, any other value as Get does. +1, or NULL with the exception pending. */
static ScrDyn *bs_get(ScrDyn *object, const char *key) {
  ScrStr *text = scr_str_new(key, strlen(key));
  if (object->kind == SCR_DYN_HANDLE) {
    ScrDyn *value = scr_dyn_handle_key_get(object, text);
    scr_str_release(text);
    return value;
  }
  ScrDyn *name = scr_dyn_take_str(text);
  ScrDyn *value = scr_dyn_reflect_get(object, name, object);
  scr_dyn_release(name);
  return value;
}

/* IteratorStepValue over (iterator, next): the value, or NULL with the exception pending. */
static ScrDyn *bs_step(ScrDyn *iterator, ScrDyn *next, bool *done) {
  *done = false;
  if (scr_dyn_iterator_can_step(iterator, next)) {
    ScrDyn *value = scr_dyn_iterator_step(iterator);
    if (value) *done = scr_dyn_iterator_step_done(iterator);
    return value;
  }
  scr_dyn_this_push_dyn(iterator);
  ScrDyn *raw = scr_dyn_call(next, NULL, 0, "next");
  scr_dyn_this_pop();
  if (!raw) return NULL;
  ScrDyn *result = scr_dyn_iterator_result(raw);
  scr_dyn_release(raw);
  if (!result) return NULL;
  ScrDyn *finished = bs_get(result, "done");
  if (!finished) {
    scr_dyn_release(result);
    return NULL;
  }
  *done = scr_dyn_truthy(finished);
  scr_dyn_release(finished);
  ScrDyn *value = *done ? scr_dyn_retain(scr_dyn_undefined()) : bs_get(result, "value");
  scr_dyn_release(result);
  return value;
}

/* IteratorClose(iterator, the pending throw completion): `return` runs, and the adder's exception stands. */
static void bs_close(ScrDyn *iterator) {
  ScrCaught *first = scr_exc_pending() ? scr_exc_take() : NULL;
  ScrDyn *closer = bs_get(iterator, "return");
  if (closer && closer->kind != SCR_DYN_UNDEF && closer->kind != SCR_DYN_NULL && scr_dyn_is_callable(closer)) {
    scr_dyn_this_push_dyn(iterator);
    ScrDyn *result = scr_dyn_call(closer, NULL, 0, "return");
    scr_dyn_this_pop();
    if (result) scr_dyn_release(result);
  }
  if (closer) scr_dyn_release(closer);
  if (scr_exc_pending()) {
    ScrCaught *dropped = scr_exc_take();
    if (dropped) scr_caught_release(dropped);
  }
  if (first) {
    scr_rethrow(first);
    scr_caught_release(first);
  }
}

/* Call(adder, collection, the iterated value's arguments): `add` takes the value, `set` a Map entry's 0 and 1 members
 * (AddEntriesFromIterable checks the entry is an object). False with the exception pending. */
static bool bs_add(ScrDyn *collection, ScrDyn *adder, ScrDyn *value, bool map) {
  ScrDyn *call_args[2] = { value, NULL };
  size_t argc = 1;
  if (map) {
    ScrDyn *entry = scr_dyn_map_seed_entry(value);
    if (!entry) return false;
    bool array = entry->kind == SCR_DYN_ARR;
    call_args[0] = array ? scr_dyn_retain(entry->v.arr.len > 0 ? entry->v.arr.items[0] : scr_dyn_undefined()) : bs_get(entry, "0");
    call_args[1] = !call_args[0] ? NULL : array ? scr_dyn_retain(entry->v.arr.len > 1 ? entry->v.arr.items[1] : scr_dyn_undefined()) : bs_get(entry, "1");
    scr_dyn_release(entry);
    if (!call_args[1]) {
      if (call_args[0]) scr_dyn_release(call_args[0]);
      return false;
    }
    argc = 2;
  }
  scr_dyn_this_push_dyn(collection);
  ScrDyn *result = scr_dyn_call(adder, call_args, argc, map ? "set" : "add");
  scr_dyn_this_pop();
  if (map) {
    scr_dyn_release(call_args[0]);
    scr_dyn_release(call_args[1]);
  }
  if (!result) return false;
  scr_dyn_release(result);
  return true;
}

/* `new Map(iterable)` for a class over Map (or Set): the empty collection, new.target's prototype in place, then
 * AddEntriesFromIterable with the adder read off the new collection. The class's own `set`/`add` takes each entry with
 * the collection as `this`; without one the collection's own bulk insert takes the iterable (the adder is the
 * collection's own method, whose read runs nothing). NULL with the exception pending. */
static ScrDyn *bs_collection_construct(ScrDyn *base, ScrDyn *proto, ScrDyn *const *args, size_t argc, const ScrStr *name, bool map) {
  ScrDyn *none = scr_dyn_new_arr();
  ScrDyn *made = scr_dyn_construct(base, none, name);
  scr_dyn_release(none);
  if (!made) return NULL;
  hi_builtin_prototype(made, proto);
  if (scr_exc_pending()) {
    scr_dyn_release(made);
    return NULL;
  }
  const ScrDyn *seed = argc ? args[0] : scr_dyn_undefined();
  if (seed->kind == SCR_DYN_UNDEF || seed->kind == SCR_DYN_NULL) return made;
  const ScrDynHandlePropsHooks *tables = bs_tables();
  const char *adder_name = map ? "set" : "add";
  bool own = false;
  ScrDyn *adder = tables ? tables->member(made, adder_name, strlen(adder_name), &own) : NULL;
  if (!own) {
    if (scr_exc_pending() || !scr_dyn_native_collection_insert_seed(made, seed)) {
      scr_dyn_release(made);
      return NULL;
    }
    return made;
  }
  bool ok = adder != NULL;
  if (ok && !scr_dyn_is_callable(adder)) {
    ScrStr *shown = scr_dyn_string_coerce_js(adder);
    char message[320];
    snprintf(message, sizeof message, "'%.*s' returned for property '%s' of object '#<%.*s>' is not a function",
             shown ? (int)(shown->len > 100 ? 100 : shown->len) : 0, shown ? shown->data : "", adder_name,
             (int)(name->len > 100 ? 100 : name->len), name->data);
    if (shown) scr_str_release(shown);
    ps_type_error(message);
    ok = false;
  }
  if (ok) {
    /* Each step sees the entries the adder has added so far: the iterable is stepped as the program's adder runs. */
    ScrDyn *iterator = scr_dyn_iterator(seed, NULL);
    ScrDyn *next = iterator ? bs_get(iterator, "next") : NULL;
    ok = next != NULL;
    while (ok) {
      bool done = false;
      ScrDyn *value = bs_step(iterator, next, &done);
      if (!value) { ok = false; break; }
      if (done) { scr_dyn_release(value); break; }
      ok = bs_add(made, adder, value, map);
      scr_dyn_release(value);
      if (!ok) bs_close(iterator);
    }
    if (next) scr_dyn_release(next);
    if (iterator) scr_dyn_release(iterator);
  }
  if (adder) scr_dyn_release(adder);
  if (!ok) {
    scr_dyn_release(made);
    return NULL;
  }
  return made;
}

static ScrDyn *hi_builtin_construct(ScrClosure *closure, ScrDyn *const *args, size_t argc);

/* The base's construction with new.target's prototype in place: over Map or Set before the entries are added, and over
 * another such class through its own construction with that prototype (Reflect.construct's newTarget), so a subclass's
 * members (its adder) answer from the start. */
static ScrDyn *hi_builtin_make(ScrClosure *closure, ScrDyn *proto, ScrDyn *const *args, size_t argc) {
  ScrDyn *base = hi_subclass_cap(closure, 0);
  int collection = bs_collection_base(base);
  ScrDyn *made;
  if (collection) {
    ScrDyn *name = hi_subclass_cap(closure, 2);
    made = bs_collection_construct(base, proto, args, argc, name->v.str, collection == 1);
    scr_dyn_release(name);
  } else if (proto && proto->kind == SCR_DYN_OBJ && base->kind == SCR_DYN_FUNC && base->v.fn.thunk == hi_builtin_construct) {
    ScrDyn *receiver = scr_dyn_obj_create(proto);
    ScrDyn *name = hi_subclass_cap(closure, 2);
    scr_dyn_this_push_dyn(receiver);
    made = scr_dyn_call(base, args, argc, name->v.str->data);
    scr_dyn_this_pop();
    scr_dyn_release(name);
    scr_dyn_release(receiver);
  } else {
    made = hi_subclass_construct_base(closure, proto, args, argc);
    hi_builtin_prototype(made, proto);
  }
  scr_dyn_release(base);
  return made;
}

/* superCall's caps as hi_subclass_super's. */
static ScrDyn *hi_builtin_super(ScrClosure *closure, ScrDyn *const *args, size_t argc) {
  ScrDyn *proto = hi_subclass_cap(closure, 3);
  ScrDyn *made = hi_builtin_make(closure, proto, args, argc);
  scr_dyn_release(proto);
  if (!made) return NULL;
  scr_box_set_ref(closure->caps[1], scr_dyn_retain(made));
  return made;
}

static ScrDyn *hi_builtin_construct(ScrClosure *closure, ScrDyn *const *args, size_t argc) {
  return hi_construct(closure, args, argc, true);
}

/* js.builtinSubclass(base, init, name): the class value (+1) of a class whose base can be Map or Set. */
ScrDyn *scr_js_builtin_subclass(ScrDyn *base, ScrDyn *init, ScrStr *name) {
  ps_install();
  return hi_class_value(base, init, name, hi_builtin_construct);
}

/* js.builtinSuper: `super.name(...args)` in such a class. Over Map or Set, the collection's own method on `self`, past
 * the class's members and the collection's own properties; over any other base, as js.pageSuper. */
ScrDyn *scr_js_builtin_super(ScrDyn *base, ScrDyn *self, ScrDyn *name, ScrDyn *args) {
  const ScrDynHandlePropsHooks *tables = self->kind == SCR_DYN_HANDLE && name->kind == SCR_DYN_STR && bs_collection_base(base) ? bs_tables() : NULL;
  if (!tables) return scr_js_page_super(base, self, name, args);
  ScrDyn *const *items = args->kind == SCR_DYN_ARR ? args->v.arr.items : NULL;
  size_t count = args->kind == SCR_DYN_ARR ? args->v.arr.len : 0;
  return tables->base_invoke(self, name->v.str->data, items, count);
}
