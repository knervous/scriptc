/* A small stub of a retained-mode 3D engine behind a reflective C ABI, for the class-binding test
 * (tests/harness/link-engine.test.ts): classes, methods and properties by name, opaque generation-checked handles, status
 * codes with owned messages, objects the engine references itself (a parent holds its children, a mesh its geometry and
 * material), positions in a column the engine owns, and one callback it runs while rendering. It draws nothing.
 * scripts/bindings/shim.c is written against this shape (docs/linking.md lists what it uses). */
#ifndef LINK_ENGINE_H
#define LINK_ENGINE_H
#include <stddef.h>
#include <stdint.h>

typedef uint32_t eng_status_t;
#define ENG_OK 0u
#define ENG_ERROR_INVALID_ARGUMENT 1u
#define ENG_ERROR_STALE_HANDLE 3u
#define ENG_ERROR_WRONG_TYPE 4u
#define ENG_ERROR_OUT_OF_MEMORY 5u
#define ENG_ERROR_UNSUPPORTED 6u

typedef struct eng_handle {
  uint16_t type;
  uint16_t context;
  uint32_t index;
  uint32_t generation;
} eng_handle_t;

/* Zeroed at first; a call that fails replaces the message, which eng_diagnostic_release frees. */
typedef struct eng_diagnostic {
  char *message;
  uint32_t code;
} eng_diagnostic_t;
void eng_diagnostic_release(eng_diagnostic_t *diagnostic);

#define ENG_VALUE_NULL 0u
#define ENG_VALUE_NUMBER 1u
#define ENG_VALUE_BOOL 2u
#define ENG_VALUE_STRING 3u
#define ENG_VALUE_HANDLE 4u
#define ENG_VALUE_NUMBERS 5u
#define ENG_VALUE_ARRAY 6u
#define ENG_VALUE_UNDEFINED 8u
#define ENG_VALUE_BYTES 9u
/* The kind says which fields are read. A result's text, numbers and values are the engine's until its next call. A vector,
 * a colour or a matrix is an object too: the engine copies one it is given, writes to one it is given as a target, and
 * answers that one. */
typedef struct eng_value {
  uint32_t kind;
  uint32_t boolean;
  double number;
  eng_handle_t handle;
  const char *text;
  uint64_t count; /* bytes of text, or elements */
  union { const double *numbers; const struct eng_value *values; const void *bytes; };
} eng_value_t;

typedef struct eng_context eng_context_t;
eng_context_t *eng_context(void);

eng_status_t eng_construct(eng_context_t *context, const char *class_name, const eng_value_t *args, uint32_t arg_count,
                           eng_handle_t *out, eng_diagnostic_t *diagnostic);
/* The language's wrapper is gone. The object is destroyed once no other engine object references it either. */
eng_status_t eng_object_release(eng_handle_t self, eng_diagnostic_t *diagnostic);
eng_status_t eng_invoke(eng_handle_t self, const char *method, const eng_value_t *args, uint32_t arg_count,
                        eng_value_t *result, eng_diagnostic_t *diagnostic);
eng_status_t eng_get(eng_handle_t self, const char *path, eng_value_t *result, eng_diagnostic_t *diagnostic);
eng_status_t eng_set(eng_handle_t self, const char *path, const eng_value_t *value, eng_diagnostic_t *diagnostic);

/* `invoke` answers ENG_OK, or another status with a NUL-terminated message of at most `capacity` bytes in `error`.
 * `release` runs once, when the engine drops the pair. The one callback is a mesh's `onBeforeRender`, with three's six
 * arguments; the renderer, the camera and the group are null. */
typedef eng_status_t (*eng_object_callback_t)(void *context, const eng_value_t *args, uint32_t arg_count, char *error, uint32_t capacity);
typedef void (*eng_release_t)(void *context);
eng_status_t eng_set_callback(eng_handle_t self, const char *name, eng_object_callback_t invoke, void *context,
                              eng_release_t release, eng_diagnostic_t *diagnostic);

/* Column 0: position (x, y, z) of the object with index i at [3i .. 3i+2], in doubles. A column never moves. */
const void *eng_column(uint32_t column, uint64_t *bytes);

/* Memory 0: a fog's colour (r, g, b), whose changes it counts. Memory 1: a value object's own numbers. Both stay where
 * they are while the object lives. NULL and no bytes: the object has none, and its members are used by name. */
const void *eng_memory(eng_handle_t self, uint32_t memory, uint64_t *bytes);
void eng_memory_changed(eng_handle_t self, uint32_t memory);

/* The same calls with the number the bindings give the name, so that an engine can remember what it found for it. */
eng_status_t eng_get_numbered(uint32_t number, eng_handle_t self, const char *path, eng_value_t *result, eng_diagnostic_t *diagnostic);
eng_status_t eng_set_numbered(uint32_t number, eng_handle_t self, const char *path, const eng_value_t *value, eng_diagnostic_t *diagnostic);
eng_status_t eng_invoke_numbered(uint32_t number, eng_handle_t self, const char *method, const eng_value_t *args, uint32_t arg_count,
                                 eng_value_t *result, eng_diagnostic_t *diagnostic);
#endif
