/* The functions ffi.json names, over an engine's reflective C ABI. The generator copies this file with the engine's
 * prefix in place of `engine_` and `ENGINE_`, and its header in place of "engine.h". It does not depend on the catalog.
 *
 * The program knows an engine object by a number: a slot of the table below (32 bits) and how often the slot was used
 * before (20 bits), which a double holds exactly. 0 is no object. An engine handle never reaches the program.
 *
 * Single-threaded: the thread that runs the program is the one that calls the engine. */
#include "bindings.h"
#include "engine.h"

/* The application's: the context the program's objects are made in, and the allocator. */
engine_context_t *engine_context(void);
#ifdef BIND_MEMORY
/* Where an object keeps the value the config's `memory` numbers so, NULL when it has none; and that the program changed it. */
const void *engine_memory(engine_handle_t self, uint32_t memory, uint64_t *bytes);
void engine_memory_changed(engine_handle_t self, uint32_t memory);
#endif
/* An engine that can remember a member it looked up takes the name's number too. */
#ifdef BIND_NUMBERED
engine_status_t engine_get_numbered(uint32_t number, engine_handle_t self, const char *name, engine_value_t *result, engine_diagnostic_t *diagnostic);
engine_status_t engine_set_numbered(uint32_t number, engine_handle_t self, const char *name, const engine_value_t *value, engine_diagnostic_t *diagnostic);
engine_status_t engine_invoke_numbered(uint32_t number, engine_handle_t self, const char *name, const engine_value_t *args, uint32_t count, engine_value_t *result, engine_diagnostic_t *diagnostic);
#define engine_get(...) engine_get_numbered(name, __VA_ARGS__)
#define engine_set(...) engine_set_numbered(name, __VA_ARGS__)
#define engine_invoke(...) engine_invoke_numbered(name, __VA_ARGS__)
#endif
#ifdef __wasm__
void *lib_alloc(size_t size);
void lib_free(void *pointer);
#else
#include <stdlib.h>
#define lib_alloc malloc
#define lib_free free
#endif
static void copy(void *to, const void *from, size_t size) {
  for (size_t i = 0; i < size; i++) ((uint8_t *)to)[i] = ((const uint8_t *)from)[i];
}
static void *grown(void *old, size_t size, size_t to) {
  void *out = lib_alloc(to);
  if (out == NULL) __builtin_trap();
  copy(out, old, size);
  for (size_t i = size; i < to; i++) ((uint8_t *)out)[i] = 0;
  if (old != NULL) lib_free(old);
  return out;
}

static engine_diagnostic_t diagnostic;
static engine_status_t status;
static engine_value_t result;

/* ---- names: "\0"-separated, numbered from 0 in order ---- */

static const char **names;
static uint32_t name_count;
void bind_names(const uint8_t *text, size_t length) {
  char *all = grown(NULL, 0, length + 1);
  copy(all, text, length);
  name_count = 1;
  for (size_t i = 0; i < length; i++) name_count += all[i] == 0;
  names = grown(NULL, 0, name_count * sizeof *names);
  uint32_t n = 0;
  names[n++] = all;
  for (size_t i = 0; i < length; i++) if (all[i] == 0) names[n++] = all + i + 1;
}

/* ---- objects ---- */

#define MOST_USES 0xfffffu
typedef struct slot {
  engine_handle_t handle;
  uint32_t uses, next_free;
  uint8_t live;
} slot_t;
static slot_t *slots;
static uint32_t slot_count = 1, slot_capacity, free_slot;
/* Engine handle -> slot, open addressing: an object the engine answers keeps its number. 0 is empty. */
static uint32_t *by_handle, by_handle_size, live_slots;

static int same_handle(engine_handle_t a, engine_handle_t b) {
  return a.index == b.index && a.generation == b.generation && a.type == b.type && a.context == b.context;
}
static uint32_t home(engine_handle_t h) {
  uint32_t x = (h.index ^ (h.generation * 0x9e3779b1u) ^ ((uint32_t)h.context << 16)) * 0x85ebca6bu;
  return (x ^ (x >> 15)) & (by_handle_size - 1);
}
static void enter(uint32_t slot) {
  uint32_t at = home(slots[slot].handle);
  while (by_handle[at] != 0) at = (at + 1) & (by_handle_size - 1);
  by_handle[at] = slot;
}
static double number_of(uint32_t slot) { return (double)(((uint64_t)slots[slot].uses << 32) | slot); }
static double adopt(engine_handle_t h) {
  if (by_handle_size != 0)
    for (uint32_t at = home(h); by_handle[at] != 0; at = (at + 1) & (by_handle_size - 1))
      if (same_handle(slots[by_handle[at]].handle, h)) return number_of(by_handle[at]);
  uint32_t slot = free_slot;
  if (slot != 0) free_slot = slots[slot].next_free;
  else {
    if (slot_count >= slot_capacity) {
      uint32_t to = slot_capacity == 0 ? 256 : slot_capacity * 2;
      slots = grown(slots, slot_capacity * sizeof *slots, to * sizeof *slots);
      slot_capacity = to;
    }
    slot = slot_count++;
  }
  slots[slot].handle = h;
  slots[slot].live = 1;
  if (++live_slots * 2 > by_handle_size) {
    by_handle_size = by_handle_size == 0 ? 512 : by_handle_size * 2;
    if (by_handle != NULL) lib_free(by_handle);
    by_handle = grown(NULL, 0, by_handle_size * sizeof *by_handle);
    for (uint32_t i = 1; i < slot_count; i++) if (slots[i].live) enter(i);
  } else enter(slot);
  return number_of(slot);
}
/* The slot of a program's number, or NULL (and a status) when its object was released. */
static slot_t *find(double id) {
  uint64_t bits = (uint64_t)id;
  uint32_t slot = (uint32_t)bits;
  if (slot != 0 && slot < slot_count && slots[slot].live && slots[slot].uses == (uint32_t)(bits >> 32)) return &slots[slot];
  engine_diagnostic_release(&diagnostic);
  status = ENGINE_ERROR_STALE_HANDLE;
  return NULL;
}
uint32_t bind_release(double id) {
  slot_t *s = find(id);
  if (s == NULL) return status;
  uint32_t slot = (uint32_t)(s - slots), mask = by_handle_size - 1, hole = home(s->handle);
  engine_handle_t handle = s->handle;
  while (by_handle[hole] != slot) hole = (hole + 1) & mask;
  for (uint32_t at = (hole + 1) & mask; by_handle[at] != 0; at = (at + 1) & mask)
    if (((at - home(slots[by_handle[at]].handle)) & mask) >= ((at - hole) & mask)) { by_handle[hole] = by_handle[at]; hole = at; }
  by_handle[hole] = 0;
  s->live = 0;
  live_slots--;
  /* A slot used 2^20 times is retired, so a number never names a second object. */
  if (s->uses < MOST_USES) { s->uses++; s->next_free = free_slot; free_slot = slot; }
  return status = engine_object_release(handle, &diagnostic);
}
uint32_t bind_index(double id) { slot_t *s = find(id); return s == NULL ? 0 : s->handle.index; }
/* For the application's own C functions: the engine's handle of an object the program passed as `object.handle.id`, all
 * zeros for none. */
engine_handle_t bind_handle(double id);
engine_handle_t bind_handle(double id) { slot_t *s = find(id); return s == NULL ? (engine_handle_t){0} : s->handle; }

/* ---- arguments: pushed in order, taken by the call that names their count ---- */

#define MOST_ARGS 64u
static engine_value_t args[MOST_ARGS];
static uint32_t pushed;
static void push(engine_value_t value) { if (pushed < MOST_ARGS) args[pushed] = value; pushed++; }
static void *kept(const uint8_t *data, size_t length) {
  char *out = grown(NULL, 0, length + 1);
  copy(out, data, length);
  return out;
}
void bind_push_number(double value) { push((engine_value_t){ .kind = ENGINE_VALUE_NUMBER, .number = value }); }
void bind_push_bool(uint8_t value) { push((engine_value_t){ .kind = ENGINE_VALUE_BOOL, .boolean = value }); }
void bind_push_null(void) { push((engine_value_t){ .kind = ENGINE_VALUE_NULL }); }
void bind_push_undefined(void) { push((engine_value_t){ .kind = ENGINE_VALUE_UNDEFINED }); }
void bind_push_text(const uint8_t *text, size_t length) { push((engine_value_t){ .kind = ENGINE_VALUE_STRING, .text = kept(text, length), .count = length }); }
/* The bytes of doubles. */
void bind_push_numbers(const uint8_t *data, size_t length) { push((engine_value_t){ .kind = ENGINE_VALUE_NUMBERS, .numbers = kept(data, length), .count = length / 8 }); }
/* A typed array: its bytes, its constructor's name and its element size. */
void bind_push_bytes(const uint8_t *data, size_t length, uint32_t type, uint32_t size) {
  push((engine_value_t){ .kind = ENGINE_VALUE_BYTES, .text = names[type], .bytes = kept(data, length), .count = length / size });
}
/* A released object's number goes on as a handle no engine resolves. */
static engine_value_t handle_value(double id) {
  slot_t *s = find(id);
  return (engine_value_t){ .kind = ENGINE_VALUE_HANDLE, .handle = s == NULL ? (engine_handle_t){ 0 } : s->handle };
}
void bind_push_handle(double id) { push(handle_value(id)); }
/* An array of objects: the bytes of their numbers. */
void bind_push_handles(const uint8_t *ids, size_t length) {
  size_t count = length / 8;
  engine_value_t *items = grown(NULL, 0, count * sizeof *items + 1);
  for (size_t i = 0; i < count; i++) {
    double id;
    copy(&id, ids + i * 8, 8);
    items[i] = handle_value(id);
  }
  push((engine_value_t){ .kind = ENGINE_VALUE_ARRAY, .values = items, .count = count });
}
/* A callback the engine runs inside a call pushes above the call's own arguments, which stay where they are. */
static const engine_value_t *taken(uint32_t count) {
  if (pushed <= MOST_ARGS && count <= pushed) return &args[pushed - count];
  engine_diagnostic_release(&diagnostic);
  status = ENGINE_ERROR_INVALID_ARGUMENT;
  return NULL;
}
/* An optional argument left out at the end is not passed: an engine may ask how many it got. */
static uint32_t given(const engine_value_t *a, uint32_t count) {
  while (count > 0 && a[count - 1].kind == ENGINE_VALUE_UNDEFINED) count--;
  return count;
}
static void drop(uint32_t count) {
  for (; count > 0 && pushed > 0; count--) {
    if (--pushed >= MOST_ARGS) continue;
    if (args[pushed].kind == ENGINE_VALUE_STRING) lib_free((void *)args[pushed].text);
    if (args[pushed].kind == ENGINE_VALUE_NUMBERS) lib_free((void *)args[pushed].numbers);
    if (args[pushed].kind == ENGINE_VALUE_BYTES) lib_free((void *)args[pushed].bytes);
    if (args[pushed].kind == ENGINE_VALUE_ARRAY) lib_free((void *)args[pushed].values);
  }
}

/* ---- calls ---- */

double bind_construct(uint32_t name, uint32_t count) {
  engine_handle_t made = { 0 };
  const engine_value_t *a = taken(count);
  if (a != NULL) status = engine_construct(engine_context(), names[name], a, given(a, count), &made, &diagnostic);
  drop(count);
  return a != NULL && status == ENGINE_OK ? adopt(made) : 0;
}
uint32_t bind_invoke(double id, uint32_t name, uint32_t count) {
  const engine_value_t *a = taken(count);
  slot_t *s = a == NULL ? NULL : find(id);
  if (s != NULL) {
    /* Not into `result` directly: a callback's own calls write there. */
    engine_value_t out = { .kind = ENGINE_VALUE_UNDEFINED };
    status = engine_invoke(s->handle, names[name], a, given(a, count), &out, &diagnostic);
    result = out;
  }
  drop(count);
  return status;
}
uint32_t bind_get(double id, uint32_t name) {
  slot_t *s = find(id);
  return s == NULL ? status : (status = engine_get(s->handle, names[name], &result, &diagnostic));
}
uint32_t bind_set(double id, uint32_t name) {
  const engine_value_t *a = taken(1);
  slot_t *s = a == NULL ? NULL : find(id);
  if (s != NULL) status = engine_set(s->handle, names[name], a, &diagnostic);
  drop(1);
  return status;
}
uint32_t bind_set_number(double id, uint32_t name, double value) {
  slot_t *s = find(id);
  engine_value_t v = { .kind = ENGINE_VALUE_NUMBER, .number = value };
  return s == NULL ? status : (status = engine_set(s->handle, names[name], &v, &diagnostic));
}

/* The last result, until the next call. */
uint32_t bind_result_kind(void) { return result.kind; }
double bind_result_number(void) { return result.kind == ENGINE_VALUE_BOOL ? result.boolean != 0 : result.number; }
double bind_result_handle(void) { return result.kind == ENGINE_VALUE_HANDLE ? adopt(result.handle) : 0; }
/* An array of objects, one by one. */
uint32_t bind_result_count(void) { return result.kind == ENGINE_VALUE_ARRAY ? (uint32_t)result.count : 0; }
double bind_result_item(uint32_t at) {
  return at < bind_result_count() && result.values[at].kind == ENGINE_VALUE_HANDLE ? adopt(result.values[at].handle) : 0;
}
uint32_t bind_status(void) { return status; }

/* Memory the engine owns, read in place. */
typedef struct span { const void *data; uint64_t length; } span_t;
static span_t result_text(void) { return (span_t){ result.text, result.kind == ENGINE_VALUE_STRING ? result.count : 0 }; }
static span_t result_numbers(void) { return (span_t){ result.numbers, result.kind == ENGINE_VALUE_NUMBERS ? result.count * 8 : 0 }; }
static span_t error_text(void) {
  span_t s = { diagnostic.message, 0 };
  if (s.data != NULL) while (diagnostic.message[s.length] != 0) s.length++;
  return s;
}
static span_t column(uint32_t number) {
  span_t s = { NULL, 0 };
#ifdef BIND_COLUMNS
  s.data = engine_column(number, &s.length);
#else
  (void)number;
#endif
  return s;
}
/* The memory of one of an object's values, which does not move while the object lives. */
static span_t memory(double id, uint32_t number) {
  span_t s = { NULL, 0 };
#ifdef BIND_MEMORY
  slot_t *of = find(id);
  if (of != NULL) s.data = engine_memory(of->handle, number, &s.length);
#else
  (void)id; (void)number;
#endif
  return s;
}
void bind_memory_changed(double id, uint32_t number) {
#ifdef BIND_MEMORY
  slot_t *of = find(id);
  if (of != NULL) engine_memory_changed(of->handle, number);
#else
  (void)id; (void)number;
#endif
}
static const double nothing[1];
#ifdef __wasm__
static uint64_t packed(span_t s) { return (s.length << 32) | (uint32_t)(uintptr_t)(s.length == 0 ? nothing : s.data); }
uint64_t bind_result_text(void) { return packed(result_text()); }
uint64_t bind_result_numbers(void) { return packed(result_numbers()); }
uint64_t bind_error(void) { return packed(error_text()); }
uint64_t bind_column(uint32_t number) { return packed(column(number)); }
uint64_t bind_memory(double id, uint32_t number) { return packed(memory(id, number)); }
#else
static const uint8_t *unpacked(span_t s, uint64_t *length) { *length = s.length; return s.length == 0 ? (const uint8_t *)nothing : s.data; }
const uint8_t *bind_result_text_native(uint64_t *length) { return unpacked(result_text(), length); }
const uint8_t *bind_result_numbers_native(uint64_t *length) { return unpacked(result_numbers(), length); }
const uint8_t *bind_error_native(uint64_t *length) { return unpacked(error_text(), length); }
const uint8_t *bind_column_native(uint32_t number, uint64_t *length) { return unpacked(column(number), length); }
const uint8_t *bind_memory_native(double id, uint32_t number, uint64_t *length) { return unpacked(memory(id, number), length); }
#endif

/* ---- callbacks: every one is on_callback, which calls the program's one dispatcher ---- */

#ifdef __wasm__
/* The program is another module, instantiated after this one: the host puts its export in this module's table. */
static bind_dispatch_t bind_dispatch;
void bind_set_dispatcher(bind_dispatch_t dispatch) { bind_dispatch = dispatch; }
#endif
typedef struct target { double id; uint32_t callback; } target_t;
typedef struct frame { const engine_value_t *args; uint32_t count; char *error; uint32_t capacity; } frame_t;
static frame_t frame;

static engine_status_t on_callback(void *context, const engine_value_t *a, uint32_t count, char *error, uint32_t capacity) {
  /* Copied: the program may set the callback again while it runs, which frees `context`. */
  target_t target = *(target_t *)context;
  frame_t outer = frame;
  frame = (frame_t){ a, count, error, capacity };
  if (capacity > 0) error[0] = 0;
  engine_status_t answered = (engine_status_t)bind_dispatch(target.id, target.callback);
  frame = outer;
  return answered;
}
static void on_release(void *context) { lib_free(context); }
uint32_t bind_set_callback(double id, uint32_t name, uint32_t callback) {
  slot_t *s = find(id);
  if (s == NULL) return status;
  target_t *target = grown(NULL, 0, sizeof *target);
  *target = (target_t){ id, callback };
  status = engine_set_callback(s->handle, names[name], on_callback, target, on_release, &diagnostic);
  if (status != ENGINE_OK) lib_free(target);
  return status;
}
/* The running callback's arguments. */
double bind_argument_handle(uint32_t at) { return at < frame.count && frame.args[at].kind == ENGINE_VALUE_HANDLE ? adopt(frame.args[at].handle) : 0; }
double bind_argument_number(uint32_t at) { return at >= frame.count ? 0 : frame.args[at].kind == ENGINE_VALUE_BOOL ? frame.args[at].boolean != 0 : frame.args[at].number; }
/* The message of a callback that threw, as UTF-8. Called by the dispatcher before it answers its status. */
void bind_callback_error(const uint8_t *message, size_t length) {
  if (frame.error == NULL || frame.capacity == 0) return;
  size_t n = length < frame.capacity - 1 ? length : frame.capacity - 1;
  copy(frame.error, message, n);
  frame.error[n] = 0;
}
