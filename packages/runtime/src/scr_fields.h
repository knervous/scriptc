/* The tables compiled programs hand the runtime about their classes' fields, and the routines that walk them. Included by
 * scr_json.c, and by scr_alloc.c for a thread's block: the rest of the runtime passes a table on by its address. */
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
 * layout of its own: box takes the instance, and there is no check.
 * SCR_SLOT_DYN holds an untyped value, a pointer like SCR_SLOT_PTR's, and
 * SCR_SLOT_UNION a union's tag and payload, or a 32-bit integer: box takes
 * the slot's address, and check answers a ScrUnion. */
enum { SCR_SLOT_PTR, SCR_SLOT_F64, SCR_SLOT_BOOL, SCR_SLOT_OWN, SCR_SLOT_DYN, SCR_SLOT_UNION };
typedef struct ScrFieldOps {
  ScrRef box;
  ScrRef check;
  ScrRef release;
  uint8_t slot;
  uint8_t held; /* a record's member of this type is read with scr_dyn_obj_read_held */
  uint8_t undef; /* a number a record is made without is undefined, not a failed check (SCR_UNDEF_NAN_BITS) */
  uint8_t unused;
} ScrFieldOps;

typedef struct ScrField {
  ScrRef name; /* immortal ScrStr */
  ScrRef ops;  /* ScrFieldOps */
  uint32_t offset;
} ScrField;

typedef struct ScrUnionSlot {
  uint32_t tag;
  uint64_t bits;
} ScrUnionSlot;

/* A record shape's fields in the order its view defines them. Their `ops`
 * are ScrRecordFieldOps, whose `check` is 0 in a table nothing stores by:
 *   match: whether the type takes an untyped value; 0 when it takes any;
 *   absent: whether the slot at an address holds no property; 0 for a field
 *     every record of the shape has;
 *   missing: the immortal value the slot gets from an object without such a
 *     property (a ScrUnion for SCR_SLOT_UNION); 0 when the check's does;
 *   sole: what a check says it wanted of an object or array that something
 *     else references too; 0 where that is no failure. */
typedef struct ScrRecordFieldOps {
  ScrFieldOps field;
  ScrRef match;
  ScrRef absent;
  ScrRef missing;
  ScrRef sole;
} ScrRecordFieldOps;
struct ScrRecordTable {
  uint32_t count;
  ScrField fields[];
};
typedef struct ScrRecordTable ScrRecordTable;

/* The view of a record (+1), and the store of a changed view back into it:
 * `check` makes the record the view stands for, whose fields (the bytes from
 * `at` to `end`) change places with the record's. With `keeps` the new
 * record's undeclared properties move too. */
ScrDyn *scr_record_view(void *record, const ScrRecordTable *table);
void scr_record_commit(void *record, ScrDyn *view, void *(*check)(ScrDyn *, void *), void (*release)(void *),
                       uint32_t at, uint32_t end, bool keeps);
/* How untyped values become records of one type, by `self`, and which could
 * (there `self` is the test and the first struct is all there is):
 *   key: the type's key;
 *   names, lens, count: the declared names, for scr_record_source_note;
 *   at, end: the bytes of the fields. */
enum {
  SCR_RECORD_KEEPS = 1,      /* refuses a native reference of another type */
  SCR_RECORD_WRAPPED = 2,    /* `self` runs in a visit session */
  SCR_RECORD_RECURSIVE = 4,  /* the session tells the records made */
  SCR_RECORD_TRACED = 8,
  SCR_RECORD_FREEZABLE = 16, /* frozen like the object it is made of */
};
typedef struct ScrRecordType {
  ScrRef key;
  uint32_t key_len;
  ScrRef self;
  ScrRef table;
  uint32_t flags;
} ScrRecordType;
typedef struct ScrRecordCheck {
  ScrRecordType type;
  ScrRef want;
  ScrRef make;
  ScrRef retain;
  ScrRef release;
  ScrRef names;
  ScrRef lens;
  uint32_t count;
  uint32_t at, end;
} ScrRecordCheck;
bool scr_record_match(const ScrDyn *d, const ScrRecordType *type);
/* The record (+1), or NULL with the exception pending. */
void *scr_record_check(const ScrDyn *d, const ScrDynPath *path, const ScrRecordCheck *type);
/* The same in a program with page objects (scr_host_island.c), which may
 * have a record already. */
typedef struct ScrPageRecords {
  void *(*begin)(void *rec, const ScrDyn *d, const char *type);
  void *(*settle)(void *rec, const ScrDyn *d, size_t offset, size_t size, void *(*retain)(void *),
                  void (*release)(void *));
} ScrPageRecords;
void *scr_record_check_with(const ScrDyn *d, const ScrDynPath *path, const ScrRecordCheck *type,
                            const ScrPageRecords *page);
bool scr_page_record_match(const ScrDyn *d, const ScrRecordType *type);
void *scr_page_record_check(const ScrDyn *d, const ScrDynPath *path, const ScrRecordCheck *type);

/* The same for an array. */
void scr_array_commit(ScrArr *array, ScrDyn *view, ScrArr *(*check)(ScrDyn *, void *));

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
 *   fields: the declared fields whose values come from native slots.
 * A class whose view is built another way has the bag and the fields alone
 * (scr_class_field_get), without a bag an offset of 0. A TypeScript class's
 * table, which nothing builds a view from, has its fields in the order of
 * their names' lengths and SCR_FIELDS_BY_LENGTH in `count`, and a field's
 * offset is the low 24 bits of its `offset`, whose high 8 are the length of
 * its name (255 for any longer): a search reads no name of another length. */
#define SCR_FIELDS_BY_LENGTH 0x80000000u
#define SCR_FIELD_OFFSET(field) ((field)->offset & 0xFFFFFFu)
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

/* A declared field of a class instance by its name. `classes` is the
 * program's list of ScrDynTypedBagClassOps, one ScrRef per class number.
 *   has: whether the class has such a field.
 * An untyped field:
 *   get: its value (+1), undefined when the class has none;
 *   set: 0 when it has none; else the field holds `value`, and the answer is
 *     1, or 2 when the instance's bag has no such property yet.
 * A field of any type of the instance of the class whose table is `table`,
 * as its ScrFieldOps read and store it (a field may have none, or only one
 * of `box` and `check`):
 *   read: its value (+1), NULL when the table can't;
 *   write: false when the table can't; else the field holds `value`, or the
 *     exception of its check is pending. */
bool scr_class_field_has(const ScrDyn *self, ScrStr *key, const ScrRef *classes);
ScrDyn *scr_class_field_get(const ScrDyn *self, ScrStr *key, const ScrRef *classes);
double scr_class_field_set(const ScrDyn *self, ScrStr *key, ScrDyn *value, const ScrRef *classes);
ScrDyn *scr_class_field_read(void *instance, ScrStr *key, const ScrDynTypedBagClassOps *table);
bool scr_class_field_write(void *instance, ScrStr *key, ScrDyn *value, const ScrDynTypedBagClassOps *table);

/* A class whose constructor takes untyped values alone, by the number that
 * stands before its class value's key: the number of parameters + 1 (0 for
 * any other class), and the function that boxes an instance and takes over
 * its reference. */
typedef struct ScrClassConstructor {
  uint32_t count;
  ScrRef box;
} ScrClassConstructor;
#define SCR_CONSTRUCT_MAX 12
bool scr_class_constructs(const ScrDyn *callee, const ScrClassConstructor *classes);
/* `new callee(...args)` for a class the table has (+1; NULL with the
 * exception pending). */
ScrDyn *scr_class_construct(const ScrDyn *callee, const ScrDyn *args, const ScrClassConstructor *classes);

/* The helpers of a class switch, sorted by class number; the first row holds
 * how many follow. Refs count from its start. */
typedef struct ScrClassRow {
  uint32_t number;
  ScrRef helper;
} ScrClassRow;
/* The helper for a class's number, or NULL. */
void *scr_class_row(const ScrClassRow *table, uint32_t number);

/* A program's block on a thread (scr_thread_block): `before` zeroed bytes of
 * inline caches below the address the thread keeps, and `size` bytes above
 * it, zeroed but for the function values and the class objects, which lie
 * in a row each. Refs count from the start of their own row. */
typedef struct ScrFunctionValueImage {
  ScrRef call;
  ScrRef lending; /* ScrClosure's fn_borrowed */
  uint32_t kind;
} ScrFunctionValueImage;
typedef struct ScrClassObjImage {
  ScrRef ctor;
  ScrRef name;
  ScrRef base_name;
  uint32_t pre, post;
  uint32_t length;
  uint32_t own_statics;
} ScrClassObjImage;
typedef struct ScrVariableRelease {
  uint32_t offset;
  ScrRef release;
} ScrVariableRelease;
typedef struct ScrThreadBlock {
  size_t before;
  size_t size;
  const ScrFunctionValueImage *values;
  const ScrClassObjImage *classes;
  const ScrVariableRelease *releases;
  uint32_t values_at, value_count;
  uint32_t classes_at, class_count;
  uint32_t release_count;
} ScrThreadBlock;

#endif
