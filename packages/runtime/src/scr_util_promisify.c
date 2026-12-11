// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/* util.promisify over an untyped function. A truthy
 * original[util.promisify.custom] is the answer (Node returns it and marks
 * it with the key); otherwise the wrapper is a native dyn function: each
 * call creates a promise, calls the original with the call's receiver and
 * arguments plus an error-first callback, and answers the promise. Typed
 * functions keep the compiler's static wrapper; this unit links only into
 * programs that promisify an `any` value. All arguments are borrowed. */
#include "scr_runtime.h"

#include <stdlib.h>
#include <string.h>

static ScrBox *up_box(ScrDyn *value /* moves in */) {
  ScrBox *box = scr_box_new_obj(scr_dyn_retain_v, scr_dyn_release_v, scr_dyn_trace_v);
  scr_box_set_ref(box, value);
  return box;
}

static ScrDyn *up_cap(ScrClosure *closure, size_t index) {
  return scr_box_get_ref(closure->caps[index]); /* +1 */
}

/* ── util.promisify over an untyped function ────────────────────────────
 * The wrapper calls original with the call's receiver and arguments plus a
 * callback, and answers a promise the callback settles: a truthy first
 * argument rejects with it, otherwise the second argument fulfills. A
 * synchronous throw rejects, as Node's executor does. The first call
 * resolves the promise, as the executor's resolve and reject functions
 * do: a promise it fulfills with keeps the wrapper's promise pending
 * until it settles, and later calls and throws are ignored meanwhile.
 * caps[0] holds the wrapper's promise and caps[1] whether it has been
 * resolved; caps[2], where present, which of fs's named pairs fulfills it
 * (up_fs_pair). */
static const char *const up_pair_names[][2] = {
  { NULL, NULL }, { "bytesRead", "buffer" }, { "bytesWritten", "buffer" }, { "bytesRead", "buffers" }, { "bytesWritten", "buffers" },
};

/* Node's fs.read, fs.write, fs.readv and fs.writev carry customPromisifyArgs: their promise fulfills with both
 * callback values, named ({ bytesRead, buffer }). Their native callback functions are named after them. */
static int up_fs_pair(const ScrDyn *original) {
  if (original->kind != SCR_DYN_FUNC || !original->v.fn.sig || strcmp(original->v.fn.sig, "native:fs.callback") ||
      !original->v.fn.name)
    return 0;
  const char *name = original->v.fn.name;
  return !strcmp(name, "read") ? 1 : !strcmp(name, "write") ? 2 : !strcmp(name, "readv") ? 3 : !strcmp(name, "writev") ? 4 : 0;
}

static ScrDyn *up_callback(ScrClosure *closure, ScrDyn *const *args, size_t argc) {
  if (scr_box_get_bool(closure->caps[1])) return scr_dyn_retain(scr_dyn_undefined());
  scr_box_set_bool(closure->caps[1], true);
  ScrDyn *settles = up_cap(closure, 0);
  ScrPromise *promise = scr_dyn_promise_of(settles);
  if (promise && scr_promise_is_pending(promise)) {
    ScrDyn *err = argc ? args[0] : scr_dyn_undefined();
    if (scr_dyn_truthy(err)) {
      scr_dyn_throw(scr_dyn_retain(err));
      scr_promise_reject_pending(promise);
    } else if (closure->ncaps > 2) {
      const char *const *names = up_pair_names[(int)scr_box_get_f64(closure->caps[2])];
      ScrDyn *pair = scr_dyn_new_obj();
      scr_dyn_obj_set(pair, names[0], strlen(names[0]), scr_dyn_retain(argc > 1 ? args[1] : scr_dyn_undefined()));
      scr_dyn_obj_set(pair, names[1], strlen(names[1]), scr_dyn_retain(argc > 2 ? args[2] : scr_dyn_undefined()));
      scr_promise_resolve_dyn(promise, pair);
    } else {
      scr_promise_resolve_dyn(promise, scr_dyn_retain(argc > 1 ? args[1] : scr_dyn_undefined()));
    }
  }
  scr_dyn_release(settles);
  return scr_dyn_retain(scr_dyn_undefined());
}

static ScrDyn *up_call(ScrClosure *closure, ScrDyn *const *args, size_t argc) {
  ScrDyn *original = up_cap(closure, 0);
  ScrDyn *receiver = scr_dyn_this_get();
  ScrPromise *promise = scr_promise_new();
  ScrDyn *result = scr_dyn_new_promise(promise);
  int pair = up_fs_pair(original);
  ScrClosure *settle = scr_closure_new(NULL, pair ? 3 : 2);
  settle->caps[0] = up_box(scr_dyn_retain(result));
  settle->caps[1] = scr_box_new(SCR_BOX_BOOL);
  if (pair) {
    settle->caps[2] = scr_box_new(SCR_BOX_F64);
    scr_box_set_f64(settle->caps[2], pair);
  }
  ScrDyn *callback = scr_dyn_new_func(settle, up_callback, 2, "native:util.promisify", "");
  ScrDyn **full = malloc((argc + 1) * sizeof *full);
  if (!full) scr_trap("out of memory");
  for (size_t i = 0; i < argc; i++) full[i] = args[i];
  full[argc] = callback;
  scr_dyn_this_push_dyn(receiver);
  ScrDyn *returned = scr_dyn_call(original, full, argc + 1, "function");
  scr_dyn_this_pop();
  free(full);
  if (returned) {
    scr_dyn_release(returned);
  } else if (!scr_box_get_bool(settle->caps[1])) {
    scr_box_set_bool(settle->caps[1], true);
    scr_promise_reject_pending(promise);
  } else {
    scr_exc_clear();
  }
  scr_dyn_release(callback);
  scr_dyn_release(receiver);
  scr_dyn_release(original);
  scr_promise_release(promise);
  return result;
}

/* util.promisify(original), Node's promisify outside the typed lowerings:
 * a truthy `original[util.promisify.custom]` IS the answer (it must be a
 * function, and takes the custom key itself); otherwise the wrapper calls
 * original with the call's receiver and arguments plus an error-first
 * callback and answers a promise, and takes the original's [[Prototype]],
 * the custom key with itself as its value, and the original's own property
 * descriptors (name, length, prototype and every other own member), in
 * Node's order. The [[Prototype]] step copies only one the program
 * replaced: the wrapper is born with Function.prototype, which is every
 * other function's, so the step is skipped there. */
ScrDyn *scr_util_promisify(ScrDyn *original) {
  if (!scr_dyn_is_callable(original)) {
    scr_dyn_arg_type_fail("original", "of type function", original);
    return NULL;
  }
  ScrDyn *custom = scr_util_promisify_custom(original);
  if (scr_exc_pending()) {
    scr_dyn_release(custom);
    return NULL;
  }
  if (scr_dyn_truthy(custom)) return custom;
  scr_dyn_release(custom);
  ScrClosure *closure = scr_closure_new(NULL, 1);
  closure->caps[0] = up_box(scr_dyn_retain(original));
  ScrDyn *wrapper = scr_dyn_new_func(closure, up_call, 0, "native:util.promisify", "");
  /* Only a replaced [[Prototype]] is copied: every other function's is Function.prototype, which the wrapper already
   * has (a native function, such as fs.chmod, answers it through the builtin prototypes, which the wrapper cannot
   * take as a replacement). */
  bool replaced = false;
  if (original->kind == SCR_DYN_FUNC && scr_dyn_fn_props(original)) {
    ScrDyn *table = scr_dyn_fn_properties(original);
    replaced = table->prototype || table->null_proto;
    scr_dyn_release(table);
  }
  if (replaced) {
    ScrDyn *prototype = scr_dyn_get_prototype(original); /* +1, or NULL with a fence */
    if (!prototype) {
      scr_exc_clear();
    } else {
      ScrDyn *applied = scr_dyn_set_prototype(wrapper, prototype);
      scr_dyn_release(prototype);
      if (!applied) {
        scr_dyn_release(wrapper);
        return NULL;
      }
      scr_dyn_release(applied);
    }
  }
  ScrDyn *marked = scr_util_promisify_mark(wrapper, original);
  if (marked == NULL) {
    scr_dyn_release(wrapper);
    return NULL;
  }
  scr_dyn_release(marked);
  return wrapper;
}
