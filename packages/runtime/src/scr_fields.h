/* The tables compiled programs hand the runtime about their classes' fields, and the routines that walk them. Included by
 * scr_json.c alone: the rest of the runtime passes a table on by its address. */
#ifndef SCR_FIELDS_H
#define SCR_FIELDS_H

#include "scr_dyn.h"

/* Field tables: what the compiler writes down about a class's fields instead of
 * generating code per class. A ScrRef is an address in four bytes: on 64-bit
 * targets its distance from the start of the table that holds it (0 for none),
 * so a table needs no fixups when the program loads; on 32-bit targets the
 * address itself. */
typedef int32_t ScrRef;

static inline uintptr_t scr_ref(const void *table, ScrRef ref) {
#if UINTPTR_MAX > UINT32_MAX
  return ref ? (uintptr_t)table + (uintptr_t)(intptr_t)ref : 0;
#else
  (void)table;
  return (uintptr_t)(uint32_t)ref;
#endif
}

/* How a field's native slot goes to an untyped value and back, one per type:
 *   box: the slot's value as a +1 untyped value;
 *   check: the native value of an untyped one (value, path), which throws when
 *     the type does not take it;
 *   release: drops the slot's old value; 0 for a number or a boolean.
 * The slot's kind decides their C types. SCR_SLOT_OWN is a field with a
 * layout of its own: box takes the instance, and there is no check. */
enum { SCR_SLOT_PTR, SCR_SLOT_F64, SCR_SLOT_BOOL, SCR_SLOT_OWN };
typedef struct ScrFieldOps {
  ScrRef box;
  ScrRef check;
  ScrRef release;
  uint32_t slot;
} ScrFieldOps;

typedef struct ScrField {
  ScrRef name; /* immortal ScrStr */
  ScrRef ops;  /* ScrFieldOps */
  uint32_t offset;
} ScrField;

/* A compiled JavaScript class whose instances record their own properties
 * in a property bag and whose views inherit from the class's prototype
 * data, emitted per class by the compiler. The view of such an instance is
 * a fresh object holding exactly the bag's string-keyed properties, where
 * each declared field among them takes its value from the native slot, and
 * whose prototype is the class's. A method call can therefore resolve
 * without building the view (scr_dyn_typed_ref_bag_method).
 *   box: the instance as an untyped value (+1, instance borrowed);
 *   properties: the program's function that gives such a value its bag (+1);
 *     0 when every instance has one;
 *   retain, prototype: the +1 prototype a fresh view takes is
 *     prototype(retain(instance)), or prototype() without a retain;
 *   bag: the offset of the instance's bag, undefined until something asks;
 *   fields: the declared fields whose values come from native slots. */
struct ScrDynTypedBagClassOps {
  ScrRef box;
  ScrRef properties;
  ScrRef retain;
  ScrRef prototype;
  uint32_t bag;
  uint32_t count;
  ScrField fields[];
};

/* The class's view of `instance` (+1; NULL with the exception pending when
 * its prototype could not be built), and the store of a changed view back
 * into the instance: a class's `materialize` and `commit`. */
ScrDyn *scr_dyn_bag_class_view(void *instance, const ScrDynTypedBagClassOps *ops);
void scr_dyn_bag_class_commit(void *instance, ScrDyn *view, const ScrDynTypedBagClassOps *ops);

#endif
