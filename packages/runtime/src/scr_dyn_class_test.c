// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/* The prototype read of a class test's walk: `value instanceof C`, for a
 * class of the program, compares each prototype on the value's chain with
 * the class's own.
 *
 * The walk asks a question that has an answer for every value, so this read
 * never refuses one. It decides which values have a chain a program class's
 * prototype can be on, and scr_dyn_get_prototype_for_identity (scr_json.c)
 * reads it: an object, an array or a function whose prototype the program
 * chose, a record's or an array's capsule (its view's prototype), and an
 * island object. Every other value has only builtin prototypes on its chain
 * (typed-array bytes, a native handle such as an ArrayBuffer, an iterator or
 * a URL, a generator object, a typed collection's capsule):
 * Object.setPrototypeOf refuses each of them, and no program class extends
 * the builtin ones (a class extending Date makes instances of its own). A
 * class instance's capsule is answered by its key before the walk starts,
 * and the compiled prototype read answers for the classes that have a
 * prototype of their own. So the walk ends there with null: not an
 * instance.
 *
 * A Proxy has its target's prototype unless its handler has a
 * getPrototypeOf trap, which is called and answers with an object or null.
 * A trap over a target that is not extensible is refused by name: its
 * answer has to be the target's own prototype.
 *
 * A unit of its own, selected only by programs that call
 * dyn.classTestPrototype: scr_json.c is linked by nearly every program, and
 * a string or a static added to that unit renumbers the unit's other
 * statics, so every executable would change for a read only class tests of
 * untyped values reach. */
#include "scr_runtime.h"

#include <string.h>

ScrDyn *scr_dyn_class_test_prototype(ScrDyn *object) {
  switch (object->kind) {
  case SCR_DYN_OBJ:
  case SCR_DYN_ARR:
    break;
  case SCR_DYN_FUNC: {
    /* Function.prototype unless the program replaced it. */
    ScrDyn *table = scr_dyn_function_properties_existing(object);
    ScrDyn *prototype = table && table->prototype ? scr_dyn_retain(table->prototype) : scr_dyn_new_null();
    scr_dyn_release(table);
    return prototype;
  }
  case SCR_DYN_PROXY: {
    ScrDyn *trap = scr_dyn_obj_read(object->v.proxy.handler, "getPrototypeOf", 14);
    bool none = !trap || trap->kind == SCR_DYN_UNDEF || trap->kind == SCR_DYN_NULL;
    if (scr_exc_pending() || none) {
      scr_dyn_release(trap);
      return scr_exc_pending() ? NULL : scr_dyn_class_test_prototype(object->v.proxy.target);
    }
    bool extensible = scr_dyn_is_extensible(object->v.proxy.target);
    if (!extensible && !scr_exc_pending()) scr_dyn_proxy_unsupported("getPrototypeOf traps over a target that is not extensible");
    ScrDyn *answer = NULL;
    if (!scr_exc_pending()) {
      ScrDyn *args[] = { object->v.proxy.target };
      scr_dyn_this_push_dyn(object->v.proxy.handler);
      answer = scr_dyn_call(trap, args, 1, "Proxy trap");
      scr_dyn_this_pop();
    }
    scr_dyn_release(trap);
    if (scr_exc_pending()) { scr_dyn_release(answer); return NULL; }
    if (!answer || answer->kind == SCR_DYN_UNDEF || answer->kind == SCR_DYN_BOOL || answer->kind == SCR_DYN_NUM ||
        answer->kind == SCR_DYN_STR || answer->kind == SCR_DYN_BIGINT || answer->kind == SCR_DYN_SYMBOL) {
      static const char message[] = "'getPrototypeOf' on proxy: trap returned neither object nor null";
      scr_throw_error_msg(SCR_ERR_TYPE, message, sizeof message - 1);
      scr_dyn_release(answer);
      return NULL;
    }
    return answer;
  }
  case SCR_DYN_HANDLE:
    if (!scr_ni_dyn_handle(object)) return scr_dyn_new_null();
    break;
  case SCR_DYN_TYPED_REF: {
    /* A class instance's chain is the compiled class test's, except for an
     * instance Object.setPrototypeOf gave another prototype, which that
     * test declines: its chain continues from the replacement. */
    if (scr_dyn_prototype_replaced(object)) break;
    const char *key = object->v.typed_ref.type_key;
    if (strncmp(key, "record:", 7) && strncmp(key, "array<", 6)) return scr_dyn_new_null();
    break;
  }
  default:
    return scr_dyn_new_null();
  }
  return scr_dyn_get_prototype_for_identity(object);
}
