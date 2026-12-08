#include "engine.h"

void *lib_alloc(size_t size);
void lib_free(void *pointer);

#define CAPACITY 65536u
#define NONE 0xffffffffu
#define GEOMETRY_BYTES 4096u /* what a real geometry's vertex data would cost: a leak has to show in the process's size */

enum { SCENE = 1, GROUP, OBJECT, MESH, GEOMETRY, BOX, MATERIAL, RENDERER, FOG, TRIANGLE, LINE, VECTOR, COLOR, MATRIX, CANVAS, CONTEXT, TEXTURE, OFFSCREEN, CLASSES };
static const char *const classes[CLASSES] = { "", "Scene", "Group", "Object3D", "Mesh", "BufferGeometry", "BoxGeometry", "MeshStandardMaterial", "WebGPURenderer",
                                              "FogExp2", "Triangle", "LineCurve3", "Vector3", "Color", "Matrix4", "HTMLCanvasElement", "CanvasRenderingContext2D", "CanvasTexture", "OffscreenCanvas" };
static const uint32_t value_sizes[CLASSES] = { [VECTOR] = 3, [COLOR] = 3, [MATRIX] = 16 };
static const struct { uint32_t type; const char *path; uint32_t number; double initial; } properties[] = {
  { BOX, "parameters.width", 0, 1 }, { BOX, "parameters.height", 1, 1 }, { BOX, "parameters.depth", 2, 1 },
  { MATERIAL, "roughness", 0, 1 }, { MATERIAL, "metalness", 1, 0 },
  { MATERIAL, "color.r", 2, 1 }, { MATERIAL, "color.g", 3, 1 }, { MATERIAL, "color.b", 4, 1 },
  { FOG, "density", 3, 0.00025 }, { FOG, "color.r", 0, 1 }, { FOG, "color.g", 1, 1 }, { FOG, "color.b", 2, 1 }, { FOG, "changes", 4, 0 },
  { TRIANGLE, "a.x", 0, 0 }, { TRIANGLE, "a.y", 1, 0 }, { TRIANGLE, "a.z", 2, 0 },
  { LINE, "v2.x", 3, 0 }, { LINE, "v2.y", 4, 0 }, { LINE, "v2.z", 5, 0 },
  { CANVAS, "width", 0, 300 }, { CANVAS, "height", 1, 150 }, /* 2: the context's colour. `data`: a colour for each pixel, once drawn */
  { TEXTURE, "image.width", 0, 0 }, { TEXTURE, "image.height", 1, 0 }, /* 2: what `painted` answers; 3: whether to copy the canvas first */
};
#define PROPERTIES (sizeof properties / sizeof properties[0])

typedef struct object {
  uint32_t type;
  uint8_t live, held, transparent;
  uint32_t generation, references;
  uint32_t parent, first_child, next_sibling, geometry, material;
  eng_object_callback_t callback;
  void *callback_context;
  eng_release_t callback_release;
  char *name;
  void *data;
  double numbers[16];
} object_t;

static double positions[CAPACITY * 3];
static object_t objects[CAPACITY];
static uint32_t free_slots[CAPACITY], free_count, used = 1, live, failures;
static char last_error[256];

static uint64_t length_of(const char *text) { uint64_t n = 0; while (text[n] != 0) n++; return n; }
static int same(const char *a, const char *b) {
  while (*a != 0 && *a == *b) { a++; b++; }
  return *a == *b;
}
static char *copy(const char *text, uint64_t length) {
  char *out = lib_alloc(length + 1);
  for (uint64_t i = 0; i < length; i++) out[i] = text[i];
  out[length] = 0;
  return out;
}

void eng_diagnostic_release(eng_diagnostic_t *d) {
  if (d->message != NULL) lib_free(d->message);
  *d = (eng_diagnostic_t){ 0 };
}
static eng_status_t fail(eng_diagnostic_t *d, eng_status_t status, const char *what, const char *name) {
  eng_diagnostic_release(d);
  uint64_t a = length_of(what), b = length_of(name);
  d->message = copy(what, a + b);
  for (uint64_t i = 0; i <= b; i++) d->message[a + i] = name[i];
  d->code = status;
  return status;
}
#define STALE(d) fail(d, ENG_ERROR_STALE_HANDLE, "stale handle", "")

static object_t *resolve(eng_handle_t h) {
  if (h.index == 0 || h.index >= used) return NULL;
  object_t *o = &objects[h.index];
  return o->live && o->generation == h.generation ? o : NULL;
}
/* An object answered to the language: it has a name there, to be released again. */
static eng_value_t value_of(uint32_t index) {
  if (index == NONE) return (eng_value_t){ .kind = ENG_VALUE_NULL };
  objects[index].held = 1;
  return (eng_value_t){ .kind = ENG_VALUE_HANDLE, .handle = { (uint16_t)objects[index].type, 0, index, objects[index].generation } };
}

static void drop_callback(object_t *o) {
  if (o->callback != NULL) o->callback_release(o->callback_context);
  o->callback = NULL;
}
static void collect(uint32_t index);
static void unreference(uint32_t index) {
  if (index == NONE) return;
  objects[index].references--;
  collect(index);
}
static void collect(uint32_t index) {
  object_t *o = &objects[index];
  if (!o->live || o->held || o->references > 0) return;
  o->live = 0;
  live--;
  for (uint32_t child = o->first_child; child != NONE;) {
    uint32_t next = objects[child].next_sibling;
    objects[child].parent = NONE;
    objects[child].next_sibling = NONE;
    unreference(child);
    child = next;
  }
  unreference(o->geometry);
  unreference(o->material);
  drop_callback(o);
  if (o->data != NULL) lib_free(o->data);
  if (o->name != NULL) lib_free(o->name);
  free_slots[free_count++] = index;
}

/* Points a mesh's geometry or material slot at the object `v` names. */
static int assign(uint32_t *slot, const eng_value_t *v, int geometry) {
  object_t *o = v->kind == ENG_VALUE_HANDLE ? resolve(v->handle) : NULL;
  if (o == NULL || (geometry ? o->type != GEOMETRY && o->type != BOX : o->type != MATERIAL)) return 0;
  o->references++;
  uint32_t old = *slot;
  *slot = v->handle.index;
  unreference(old);
  return 1;
}

eng_context_t *eng_context(void) { return NULL; }

/* A canvas: `fillRect` in an opaque "#rrggbb" is all it draws. Its context references it, and has no state of its own. */
static eng_status_t fill_rect(object_t *canvas, const eng_value_t *args, eng_diagnostic_t *d) {
  uint32_t width = (uint32_t)canvas->numbers[0], height = (uint32_t)canvas->numbers[1], size = width * height;
  for (int i = 0; i < 4; i++) if (args[i].kind != ENG_VALUE_NUMBER || args[i].number < 0) return fail(d, ENG_ERROR_INVALID_ARGUMENT, "wrong arguments for fillRect", "");
  if (canvas->data == NULL) {
    canvas->data = lib_alloc(size * sizeof(uint32_t));
    for (uint32_t i = 0; i < size; i++) ((uint32_t *)canvas->data)[i] = 0;
  }
  for (uint32_t y = (uint32_t)args[1].number; y < height && y < args[1].number + args[3].number; y++)
    for (uint32_t x = (uint32_t)args[0].number; x < width && x < args[0].number + args[2].number; x++) ((uint32_t *)canvas->data)[y * width + x] = (uint32_t)canvas->numbers[2];
  return ENG_OK;
}
/* The texture's copy of its canvas: the size, and the sum of the colours in place of the pixels. */
static void draw_texture(object_t *texture) {
  const object_t *canvas = &objects[texture->geometry];
  for (int i = 0; i < 2; i++) texture->numbers[i] = canvas->numbers[i];
  texture->numbers[2] = texture->numbers[3] = 0;
  for (uint32_t i = 0; canvas->data != NULL && i < (uint32_t)(canvas->numbers[0] * canvas->numbers[1]); i++) texture->numbers[2] += ((const uint32_t *)canvas->data)[i];
}

/* A value's numbers: the first three, for a vector or a colour. NULL when `v` is not one. */
static double *value_numbers(const eng_value_t *v, uint32_t type) {
  object_t *o = v->kind == ENG_VALUE_HANDLE ? resolve(v->handle) : NULL;
  return o != NULL && o->type == type ? o->numbers : NULL;
}
/* Copies `count` values of `type` into `to`, three numbers each. */
static int take3(double *to, const eng_value_t *from, uint32_t count, uint32_t type) {
  for (uint32_t i = 0; i < count; i++) {
    const double *n = value_numbers(&from[i], type);
    if (n == NULL) return 0;
    for (int k = 0; k < 3; k++) to[i * 3 + k] = n[k];
  }
  return 1;
}
static double root(double x) { return __builtin_sqrt(x); }

eng_status_t eng_construct(eng_context_t *context, const char *class_name, const eng_value_t *args, uint32_t arg_count,
                           eng_handle_t *out, eng_diagnostic_t *d) {
  (void)context;
  uint32_t type = 1;
  while (type < CLASSES && !same(classes[type], class_name)) type++;
  if (type == OFFSCREEN) type = CANVAS; /* the same object, given its size */
  if (type == CLASSES) return fail(d, ENG_ERROR_UNSUPPORTED, "no class ", class_name);
  uint32_t index = free_count > 0 ? free_slots[--free_count] : used < CAPACITY ? used++ : 0;
  if (index == 0) return fail(d, ENG_ERROR_OUT_OF_MEMORY, "out of objects for a ", class_name);
  object_t *o = &objects[index];
  *o = (object_t){ .type = type, .live = 1, .held = 1, .generation = o->generation + 1, .parent = NONE, .first_child = NONE,
                   .next_sibling = NONE, .geometry = NONE, .material = NONE };
  live++;
  for (int i = 0; i < 3; i++) positions[index * 3 + i] = 0;
  for (uint32_t i = 0; i < PROPERTIES; i++) if (properties[i].type == type) o->numbers[properties[i].number] = properties[i].initial;
  for (uint32_t i = 0; type == CANVAS && i < arg_count && i < 2; i++) if (args[i].kind == ENG_VALUE_NUMBER) o->numbers[i] = args[i].number;
  if (type == BOX) {
    for (uint32_t i = 0; i < arg_count && i < 3; i++) if (args[i].kind == ENG_VALUE_NUMBER) o->numbers[i] = args[i].number;
    o->data = lib_alloc(GEOMETRY_BYTES);
    for (uint32_t i = 0; i < GEOMETRY_BYTES / 4; i++) ((volatile uint32_t *)o->data)[i] = index;
  }
  if (type == MESH && (arg_count != 2 || !assign(&o->geometry, &args[0], 1) || !assign(&o->material, &args[1], 0))) {
    o->held = 0;
    collect(index);
    return fail(d, ENG_ERROR_WRONG_TYPE, class_name, " takes a geometry and a material");
  }
  uint32_t wants = type == TRIANGLE ? 3 : type == LINE ? 2 : type == FOG ? 1 : 0;
  if ((arg_count > 0 || type == LINE) && wants > 0 && (arg_count < wants || !take3(o->numbers, args, wants, type == FOG ? COLOR : VECTOR))) {
    o->held = 0;
    collect(index);
    return fail(d, ENG_ERROR_WRONG_TYPE, "wrong arguments for a ", class_name);
  }
  if (type == FOG && arg_count > 1) o->numbers[3] = args[1].number;
  if (type == LINE) {
    /* A curve keeps the two vectors it is given, as three.js does. */
    o->geometry = args[0].handle.index;
    o->material = args[1].handle.index;
    objects[o->geometry].references++;
    objects[o->material].references++;
  }
  if (type == TEXTURE) {
    if (arg_count != 1 || value_numbers(args, CANVAS) == NULL) {
      o->held = 0;
      collect(index);
      return fail(d, ENG_ERROR_WRONG_TYPE, class_name, " takes a canvas");
    }
    o->geometry = args[0].handle.index;
    objects[o->geometry].references++;
    draw_texture(o);
    o->numbers[3] = 1;
  }
  *out = value_of(index).handle;
  return ENG_OK;
}

eng_status_t eng_object_release(eng_handle_t self, eng_diagnostic_t *d) {
  object_t *o = resolve(self);
  if (o == NULL || !o->held) return STALE(d);
  o->held = 0;
  collect(self.index);
  eng_diagnostic_release(d);
  return ENG_OK;
}

static void detach(uint32_t child) {
  object_t *c = &objects[child];
  if (c->parent == NONE) return;
  uint32_t *link = &objects[c->parent].first_child;
  while (*link != child) link = &objects[*link].next_sibling;
  *link = c->next_sibling;
  c->parent = c->next_sibling = NONE;
  unreference(child);
}

/* Depth first: each mesh's callback, and the sum of the x positions. */
static double visit(uint32_t index, uint32_t scene) {
  object_t *o = &objects[index];
  if (o->callback != NULL) {
    eng_value_t null = { .kind = ENG_VALUE_NULL };
    eng_value_t args[6] = { null, value_of(scene), null, value_of(o->geometry), value_of(o->material), null };
    if (o->callback(o->callback_context, args, 6, last_error, sizeof last_error) != ENG_OK) failures++;
  }
  double sum = positions[index * 3];
  for (uint32_t child = o->first_child; child != NONE; child = objects[child].next_sibling) sum += visit(child, scene);
  return sum;
}

static void world_position(uint32_t index, double *out) {
  out[0] = out[1] = out[2] = 0;
  for (; index != NONE; index = objects[index].parent) for (int k = 0; k < 3; k++) out[k] += positions[index * 3 + k];
}

/* Writes `n` to the vector `target`, or to a new one, and answers it. */
static eng_status_t answer(const eng_value_t *target, const double *n, eng_value_t *result, eng_diagnostic_t *d) {
  eng_handle_t made;
  *result = target != NULL ? *target : (eng_value_t){ .kind = ENG_VALUE_HANDLE };
  if (target == NULL) {
    eng_status_t status = eng_construct(NULL, "Vector3", NULL, 0, &made, d);
    if (status != ENG_OK) return status;
    result->handle = made;
  }
  double *to = value_numbers(result, VECTOR);
  if (to == NULL) return fail(d, ENG_ERROR_WRONG_TYPE, "the target is not a Vector3", "");
  for (int k = 0; k < 3; k++) to[k] = n[k];
  return ENG_OK;
}

static eng_status_t invoke_value(eng_handle_t self, object_t *o, const char *method, const eng_value_t *args, uint32_t arg_count,
                                 eng_value_t *result, eng_diagnostic_t *d) {
  static eng_value_t items[64];
  double n[9];
  if (value_sizes[o->type] > 0 && same(method, "toArray")) {
    *result = (eng_value_t){ .kind = ENG_VALUE_NUMBERS, .numbers = o->numbers, .count = value_sizes[o->type] };
    return ENG_OK;
  }
  if (value_sizes[o->type] > 0 && same(method, "fromArray") && arg_count == 1 && args[0].count == value_sizes[o->type]) {
    for (uint32_t i = 0; i < args[0].count; i++) o->numbers[i] = args[0].numbers[i];
    return ENG_OK;
  }
  if (o->type <= MESH && same(method, "getWorldPosition") && arg_count == 1) {
    world_position(self.index, n);
    return answer(args, n, result, d);
  }
  if (o->type <= MESH && same(method, "localToWorld") && arg_count == 1 && take3(n + 3, args, 1, VECTOR)) {
    world_position(self.index, n);
    for (int k = 0; k < 3; k++) n[k] += n[3 + k];
    return answer(args, n, result, d);
  }
  if (o->type <= MESH && same(method, "lookAt") && arg_count == 1 && take3(n + 3, args, 1, VECTOR)) {
    /* Kept for getWorldDirection, which is all that turns. */
    world_position(self.index, n);
    for (int k = 0; k < 3; k++) n[k] = n[3 + k] - n[k];
    for (int k = 0; k < 3; k++) o->numbers[k] = n[k] / root(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
    return ENG_OK;
  }
  if (o->type <= MESH && same(method, "getWorldDirection") && arg_count == 1) return answer(args, o->numbers, result, d);
  if (o->type <= MESH && same(method, "applyMatrix4") && arg_count == 1 && value_numbers(args, MATRIX) != NULL) {
    /* A translation: the stub turns nothing. */
    for (int k = 0; k < 3; k++) positions[self.index * 3 + k] += value_numbers(args, MATRIX)[12 + k];
    return ENG_OK;
  }
  if (o->type <= MESH && same(method, "updateMatrixWorld")) return ENG_OK; /* it is computed when it is read */
  if (o->type == TRIANGLE && same(method, "getMidpoint") && arg_count == 1) {
    for (int k = 0; k < 3; k++) n[k] = (o->numbers[k] + o->numbers[3 + k] + o->numbers[6 + k]) * (1.0 / 3);
    return answer(args, n, result, d);
  }
  if (o->type == TRIANGLE && same(method, "getArea")) {
    const double *p = o->numbers;
    double u[3] = { p[6] - p[3], p[7] - p[4], p[8] - p[5] }, v[3] = { p[0] - p[3], p[1] - p[4], p[2] - p[5] };
    double x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0];
    *result = (eng_value_t){ .kind = ENG_VALUE_NUMBER, .number = root(x * x + y * y + z * z) * 0.5 };
    return ENG_OK;
  }
  if (o->type == TRIANGLE && same(method, "setFromPointsAndIndices") && arg_count == 4 && args[0].kind == ENG_VALUE_ARRAY) {
    for (uint32_t i = 0; i < 3; i++)
      if (!(args[i + 1].number < (double)args[0].count) || !take3(n + i * 3, &args[0].values[(uint32_t)args[i + 1].number], 1, VECTOR))
        return fail(d, ENG_ERROR_INVALID_ARGUMENT, "no such point", "");
    for (int i = 0; i < 9; i++) o->numbers[i] = n[i];
    return ENG_OK;
  }
  uint32_t many = o->type == LINE && same(method, "getPoints") ? arg_count > 0 ? (uint32_t)args[0].number : 5 : 0;
  if (many > 63) return fail(d, ENG_ERROR_INVALID_ARGUMENT, "too many points", "");
  if (many > 0 || (o->type == LINE && same(method, "getPoint") && arg_count > 0)) {
    for (uint32_t i = 0; i <= many; i++) {
      double t = many > 0 ? (double)i / many : args[0].number;
      const double *from = objects[o->geometry].numbers, *to = objects[o->material].numbers;
      for (int k = 0; k < 3; k++) n[k] = t == 1 ? to[k] : (to[k] - from[k]) * t + from[k];
      eng_status_t status = answer(many == 0 && arg_count > 1 ? &args[1] : NULL, n, many > 0 ? &items[i] : result, d);
      if (status != ENG_OK) return status;
    }
    if (many > 0) *result = (eng_value_t){ .kind = ENG_VALUE_ARRAY, .values = items, .count = many + 1 };
    return ENG_OK;
  }
  return fail(d, ENG_ERROR_UNSUPPORTED, "no method ", method);
}

eng_status_t eng_invoke(eng_handle_t self, const char *method, const eng_value_t *args, uint32_t arg_count,
                        eng_value_t *result, eng_diagnostic_t *d) {
  object_t *o = resolve(self), *other = arg_count == 1 && args[0].kind == ENG_VALUE_HANDLE ? resolve(args[0].handle) : NULL;
  if (o == NULL) return STALE(d);
  *result = (eng_value_t){ .kind = ENG_VALUE_UNDEFINED };
  if (o->type <= MESH && other != NULL && other->type <= MESH) {
    uint32_t child = args[0].handle.index;
    if (same(method, "add")) {
      other->references++;
      detach(child);
      uint32_t *link = &o->first_child;
      while (*link != NONE) link = &objects[*link].next_sibling;
      *link = child;
      other->parent = self.index;
      return ENG_OK;
    }
    if (same(method, "remove")) {
      if (other->parent == self.index) detach(child);
      return ENG_OK;
    }
  }
  if (o->type == RENDERER && same(method, "render")) {
    if (other == NULL || other->type != SCENE) return fail(d, ENG_ERROR_WRONG_TYPE, method, " takes a scene");
    *result = (eng_value_t){ .kind = ENG_VALUE_NUMBER, .number = visit(args[0].handle.index, args[0].handle.index) };
    return ENG_OK;
  }
  if (o->type == RENDERER && same(method, "painted") && other != NULL && other->type == TEXTURE) {
    if (other->numbers[3] != 0) draw_texture(other);
    *result = (eng_value_t){ .kind = ENG_VALUE_NUMBER, .number = other->numbers[2] };
    return ENG_OK;
  }
  if (o->type == CANVAS && same(method, "getContext")) {
    uint32_t context = 1;
    while (context < used && !(objects[context].live && objects[context].type == CONTEXT && objects[context].geometry == self.index)) context++;
    if (context == used) {
      eng_handle_t made;
      eng_status_t status = eng_construct(NULL, "CanvasRenderingContext2D", NULL, 0, &made, d);
      if (status != ENG_OK) return status;
      context = made.index;
      objects[context].geometry = self.index;
      o->references++;
    }
    *result = value_of(context);
    return ENG_OK;
  }
  if (o->type == CONTEXT && same(method, "fillRect") && arg_count == 4) return fill_rect(&objects[o->geometry], args, d);
  return invoke_value(self, o, method, args, arg_count, result, d);
}

static double *number_at(eng_handle_t self, const char *path) {
  for (uint32_t i = 0; i < PROPERTIES; i++)
    if (properties[i].type == objects[self.index].type && same(properties[i].path, path)) {
      const object_t *o = &objects[self.index];
      uint32_t number = properties[i].number;
      return o->type == LINE ? &objects[number < 3 ? o->geometry : o->material].numbers[number % 3] : &objects[self.index].numbers[number];
    }
  return NULL;
}

eng_status_t eng_get(eng_handle_t self, const char *path, eng_value_t *result, eng_diagnostic_t *d) {
  object_t *o = resolve(self);
  if (o == NULL) return STALE(d);
  double *number = number_at(self, path);
  if (number != NULL) *result = (eng_value_t){ .kind = ENG_VALUE_NUMBER, .number = *number };
  else if (same(path, "type") || same(path, "name")) {
    const char *text = same(path, "type") ? classes[o->type] : o->name != NULL ? o->name : "";
    *result = (eng_value_t){ .kind = ENG_VALUE_STRING, .text = text, .count = length_of(text) };
  } else if (o->type == MATERIAL && same(path, "transparent")) *result = (eng_value_t){ .kind = ENG_VALUE_BOOL, .boolean = o->transparent };
  else if (o->type == TEXTURE && same(path, "image")) *result = (eng_value_t){ .kind = ENG_VALUE_BOOL, .boolean = 1 }; /* there is one */
  else if (o->type == MESH && same(path, "geometry")) *result = value_of(o->geometry);
  else if (o->type == MESH && same(path, "material")) *result = value_of(o->material);
  else if (o->type <= MESH && same(path, "matrixWorld.elements")) {
    static double elements[16];
    for (int i = 0; i < 16; i++) elements[i] = i % 5 == 0;
    world_position(self.index, elements + 12);
    *result = (eng_value_t){ .kind = ENG_VALUE_NUMBERS, .numbers = elements, .count = 16 };
  } else return fail(d, ENG_ERROR_UNSUPPORTED, "no property ", path);
  return ENG_OK;
}

eng_status_t eng_set(eng_handle_t self, const char *path, const eng_value_t *value, eng_diagnostic_t *d) {
  object_t *o = resolve(self);
  if (o == NULL) return STALE(d);
  double *number = number_at(self, path);
  if (number != NULL && value->kind == ENG_VALUE_NUMBER) {
    *number = value->number;
    if (o->type == CANVAS && o->data != NULL) { /* a resized canvas is empty */
      lib_free(o->data);
      o->data = NULL;
    }
  } else if (o->type == TEXTURE && same(path, "needsUpdate") && value->kind == ENG_VALUE_BOOL) {
    if (value->boolean != 0) o->numbers[3] = 1;
  } else if (o->type == CONTEXT && same(path, "fillStyle") && value->kind == ENG_VALUE_STRING && value->count == 7) {
    uint32_t colour = 0;
    for (int i = 1; i < 7; i++) colour = colour * 16 + (uint32_t)(value->text[i] <= '9' ? value->text[i] - '0' : value->text[i] - 'a' + 10);
    objects[o->geometry].numbers[2] = colour;
  }
  else if (same(path, "name") && value->kind == ENG_VALUE_STRING) {
    if (o->name != NULL) lib_free(o->name);
    o->name = copy(value->text, value->count);
  } else if (o->type == MATERIAL && same(path, "transparent") && value->kind == ENG_VALUE_BOOL) o->transparent = value->boolean != 0;
  else if (o->type == MESH && same(path, "geometry") && assign(&o->geometry, value, 1)) return ENG_OK;
  else if (o->type == MESH && same(path, "material") && assign(&o->material, value, 0)) return ENG_OK;
  else return fail(d, ENG_ERROR_UNSUPPORTED, "cannot set ", path);
  return ENG_OK;
}

eng_status_t eng_set_callback(eng_handle_t self, const char *name, eng_object_callback_t invoke, void *context,
                              eng_release_t release, eng_diagnostic_t *d) {
  object_t *o = resolve(self);
  if (o == NULL) return STALE(d);
  if (o->type != MESH || !same(name, "onBeforeRender")) return fail(d, ENG_ERROR_UNSUPPORTED, "no callback ", name);
  drop_callback(o);
  o->callback = invoke;
  o->callback_context = context;
  o->callback_release = release;
  return ENG_OK;
}

const void *eng_memory(eng_handle_t self, uint32_t memory, uint64_t *bytes) {
  object_t *o = resolve(self);
  *bytes = o == NULL ? 0 : memory == 0 && o->type == FOG ? 24 : memory == 1 ? value_sizes[o->type] * 8 : 0;
  return *bytes == 0 ? NULL : o->numbers;
}
void eng_memory_changed(eng_handle_t self, uint32_t memory) {
  object_t *o = resolve(self);
  if (o != NULL && memory == 0) o->numbers[4]++;
}
/* This engine looks a name up in a short list, so it has nothing to remember by the name's number. */
eng_status_t eng_get_numbered(uint32_t number, eng_handle_t self, const char *path, eng_value_t *result, eng_diagnostic_t *d) { (void)number; return eng_get(self, path, result, d); }
eng_status_t eng_set_numbered(uint32_t number, eng_handle_t self, const char *path, const eng_value_t *value, eng_diagnostic_t *d) { (void)number; return eng_set(self, path, value, d); }
eng_status_t eng_invoke_numbered(uint32_t number, eng_handle_t self, const char *method, const eng_value_t *args, uint32_t arg_count, eng_value_t *result, eng_diagnostic_t *d) {
  (void)number;
  return eng_invoke(self, method, args, arg_count, result, d);
}

const void *eng_column(uint32_t column, uint64_t *bytes) {
  *bytes = column == 0 ? sizeof positions : 0;
  return column == 0 ? positions : NULL;
}

/* What the test programs ask besides (engine.ffi.json). */
uint32_t probe_live_objects(void) { return live; }
uint32_t probe_failed_callbacks(void) { return failures; }
double probe_nop(double value) { return value + 1; }
#ifdef __wasm__
uint64_t probe_last_error(void) { return (length_of(last_error) << 32) | (uint32_t)(uintptr_t)last_error; }
#else
const uint8_t *probe_last_error_native(uint64_t *length) {
  *length = length_of(last_error);
  return (const uint8_t *)last_error;
}

/* The process's size in bytes, and a collection now where the host has one. On wasm both are JavaScript's (engine.link.json). */
#include <stdlib.h>
void *lib_alloc(size_t size) { return malloc(size); }
void lib_free(void *pointer) { free(pointer); }
void probe_collect(void) {}
#ifdef __APPLE__
#include <mach/mach.h>
double probe_process_bytes(void) {
  task_vm_info_data_t info;
  mach_msg_type_number_t count = TASK_VM_INFO_COUNT;
  return task_info(mach_task_self(), TASK_VM_INFO, (task_info_t)&info, &count) == KERN_SUCCESS ? (double)info.phys_footprint : 0;
}
#else
#include <stdio.h>
#include <unistd.h>
double probe_process_bytes(void) {
  long size = 0, resident = 0;
  FILE *f = fopen("/proc/self/statm", "r");
  if (f == NULL) return 0;
  if (fscanf(f, "%ld %ld", &size, &resident) != 2) resident = 0;
  fclose(f);
  return (double)resident * (double)sysconf(_SC_PAGESIZE);
}
#endif
#endif
