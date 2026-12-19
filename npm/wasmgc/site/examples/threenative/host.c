/* The page's own C beside the generated shim (shim.c): together they are shim.wasm, a small module that runs inside
 * ThreeNative's engine module. It uses the engine's memory, function table and allocator, and calls the engine's
 * exports directly, so a call from the compiled scene reaches the engine wasm to wasm. page.ts loads it.
 *
 * Built with any clang that targets wasm32 (build.mjs): no Emscripten, and the engine module is the one ThreeNative
 * publishes, unchanged. */
#include "tn_abi.h"
#include "bindings.h"

/* The engine module's exports this file calls besides tn_abi.h: its allocator and its web host's draw. */
void *malloc(size_t size);
void free(void *pointer);
int tnw_web_render(const tn_handle_t *scene, const tn_handle_t *camera, double r, double g, double b, double a, int overlay,
                   uint32_t source_frame);
/* shim.c's: the engine handle of an object the program knows by its number. */
tn_handle_t bind_handle(double id);

/* The context the scene's objects are made in, made on first use from the version the engine reports. */
tn_context_t *tn_context(void) {
  static tn_context_t *context = NULL;
  if (context == NULL) {
    tn_version_info_t version = tn_engine_version();
    tn_diagnostic_t diagnostic = {0};
    if (tn_context_create(&context, &version, &diagnostic) != TN_OK) __builtin_trap();
  }
  return context;
}

/* The allocator of the shim and of the compiled module's typed arrays: the engine's malloc, 16-byte aligned as the
 * compiled module needs. The block's own address is kept in the word before the address handed out. */
void *lib_alloc(size_t size) {
  uint8_t *block = malloc(size + 16);
  if (block == NULL) return NULL;
  uint8_t *out = (uint8_t *)(((uintptr_t)block + 16) & ~(uintptr_t)15);
  ((void **)out)[-1] = block;
  return out;
}
void lib_free(void *pointer) {
  if (pointer != NULL) free(((void **)pointer)[-1]);
}

/* ---- Memory: an object's transform, read and written where the engine keeps it ----
 * The config's `memory` numbers (bindings.json). `mesh.position.x = 1` is then a store, with no call: what ThreeNative's
 * own JavaScript facade does, through the same public getter (`__address` of the engine's value object). A rotation
 * written in place is synced into the quaternion here, with the facade's formulas and the page's Math.sin and cos,
 * which the facade's sync uses too. */
#define MEMORY_POSITION 0u
#define MEMORY_SCALE 1u
#define MEMORY_ROTATION 2u
#define MEMORY_QUATERNION 3u
double page_sin(double x);
double page_cos(double x);

/* Where an object's value is: the engine's value object for the member, then its address. */
static double *address_of(tn_handle_t self, const char *member) {
  tn_value_t value = {0}, at = {0};
  tn_diagnostic_t diagnostic = {0};
  double *out = NULL;
  if (tn_get(self, member, &value, &diagnostic) == TN_OK && value.kind == TN_VALUE_HANDLE) {
    tn_handle_t held = value.handle;
    if (tn_get(held, "__address", &at, &diagnostic) == TN_OK && at.kind == TN_VALUE_NUMBER) out = (double *)(uintptr_t)at.number;
    tn_object_release(held, &diagnostic);
  }
  tn_diagnostic_release(&diagnostic);
  return out;
}

/* The rotation and quaternion of each object whose rotation the program holds in place, by handle. */
typedef struct turn { tn_handle_t handle; double *rotation, *quaternion; } turn_t;
static turn_t *turns;
static uint32_t turn_size, turn_count;
static int same(tn_handle_t a, tn_handle_t b) {
  return a.index == b.index && a.generation == b.generation && a.type == b.type && a.context == b.context;
}
static uint32_t turn_home(tn_handle_t h) {
  uint32_t x = (h.index ^ (h.generation * 0x9e3779b1u) ^ ((uint32_t)h.context << 16)) * 0x85ebca6bu;
  return (x ^ (x >> 15)) & (turn_size - 1);
}
static turn_t *turn_of(tn_handle_t h) {
  if (turn_size == 0) return NULL;
  for (uint32_t at = turn_home(h); turns[at].rotation != NULL; at = (at + 1) & (turn_size - 1))
    if (same(turns[at].handle, h)) return &turns[at];
  return NULL;
}
static void turn_enter(turn_t entry) {
  uint32_t at = turn_home(entry.handle);
  while (turns[at].rotation != NULL && !same(turns[at].handle, entry.handle)) at = (at + 1) & (turn_size - 1);
  if (turns[at].rotation == NULL) turn_count++;
  turns[at] = entry;
}
static turn_t *turn_make(tn_handle_t h) {
  turn_t entry = { h, address_of(h, "rotation"), address_of(h, "quaternion") };
  if (entry.rotation == NULL || entry.quaternion == NULL) return NULL;
  if ((turn_count + 1) * 2 > turn_size) {
    turn_t *old = turns;
    uint32_t old_size = turn_size;
    turn_size = turn_size == 0 ? 1024 : turn_size * 2;
    turns = lib_alloc(turn_size * sizeof *turns);
    if (turns == NULL) __builtin_trap();
    for (uint32_t i = 0; i < turn_size; i++) turns[i].rotation = NULL;
    turn_count = 0;
    for (uint32_t i = 0; i < old_size; i++) if (old[i].rotation != NULL) turn_enter(old[i]);
    lib_free(old);
  }
  turn_enter(entry);
  return turn_of(h);
}

const void *tn_memory(tn_handle_t self, uint32_t memory, uint64_t *bytes) {
  *bytes = 0;
  double *at = NULL;
  if (memory == MEMORY_POSITION) at = address_of(self, "position");
  else if (memory == MEMORY_SCALE) at = address_of(self, "scale");
  else if (memory == MEMORY_ROTATION || memory == MEMORY_QUATERNION) {
    turn_t *turn = turn_of(self);
    if (turn == NULL) turn = turn_make(self);
    if (turn != NULL) at = memory == MEMORY_ROTATION ? turn->rotation : turn->quaternion;
  }
  /* A vector is three doubles; an Euler three and its order (an int32 into XYZ, YXZ, ZXY, ZYX, YZX, XZY), a quaternion four. */
  if (at != NULL) *bytes = memory == MEMORY_POSITION || memory == MEMORY_SCALE ? 24 : memory == MEMORY_ROTATION ? 28 : 32;
  return at;
}

/* three.js's Quaternion.setFromEuler: each order only signs the second terms (the engine's order enum, in turn). */
static const double SIGNS[6][4] = { {1, -1, 1, -1}, {1, -1, -1, 1}, {-1, 1, 1, -1}, {-1, 1, -1, 1}, {1, 1, -1, -1}, {-1, -1, 1, 1} };
void tn_memory_changed(tn_handle_t self, uint32_t memory) {
  turn_t *turn = turn_of(self);
  if (turn == NULL) return;
  if (memory == MEMORY_ROTATION) {
    const double *e = turn->rotation;
    uint32_t order = *(const uint32_t *)(e + 3) & 0xff;
    const double *sign = SIGNS[order < 6 ? order : 0];
    double x = e[0] / 2, y = e[1] / 2, z = e[2] / 2;
    double c1 = page_cos(x), c2 = page_cos(y), c3 = page_cos(z), s1 = page_sin(x), s2 = page_sin(y), s3 = page_sin(z);
    double *q = turn->quaternion;
    q[0] = s1 * c2 * c3 + sign[0] * c1 * s2 * s3;
    q[1] = c1 * s2 * c3 + sign[1] * s1 * c2 * s3;
    q[2] = c1 * c2 * s3 + sign[2] * s1 * s2 * c3;
    q[3] = c1 * c2 * c3 + sign[3] * s1 * s2 * s3;
  } else if (memory == MEMORY_QUATERNION) {
    /* The other way, rarer: the engine's own setFromQuaternion, by name. */
    tn_value_t rotation = {0}, quaternion = {0}, ignored = {0};
    tn_diagnostic_t diagnostic = {0};
    if (tn_get(self, "rotation", &rotation, &diagnostic) == TN_OK && rotation.kind == TN_VALUE_HANDLE) {
      if (tn_get(self, "quaternion", &quaternion, &diagnostic) == TN_OK && quaternion.kind == TN_VALUE_HANDLE) {
        tn_invoke(rotation.handle, "setFromQuaternion", &quaternion, 1, &ignored, &diagnostic);
        tn_object_release(quaternion.handle, &diagnostic);
      }
      tn_object_release(rotation.handle, &diagnostic);
    }
    tn_diagnostic_release(&diagnostic);
  }
}

/* Drawing a frame: the scene and camera by the numbers the program knows them by, cleared to the page's colour. */
static double clear_r, clear_g, clear_b;
static uint32_t frame;
void page_clear(double r, double g, double b) {
  clear_r = r;
  clear_g = g;
  clear_b = b;
}
uint32_t page_render(double scene, double camera) {
  tn_handle_t s = bind_handle(scene), c = bind_handle(camera);
  return (uint32_t)tnw_web_render(&s, &c, clear_r, clear_g, clear_b, 1.0, 0, frame++);
}
