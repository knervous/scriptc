/* Weak id tables (the weak intrinsic library): see scr_weak_ids.h.
 *
 * One pool of entries per thread, threaded on two hash chains: by table and
 * number, for the program's lookups, and by object, for its disposal. A free
 * entry is on the free list through `next_id`. */

#include "scr_runtime.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>

#define NONE UINT32_MAX

typedef struct {
  void *object;
  double id;
  uint32_t table;
  uint32_t next_id, next_object;
} ScrWeakId;

typedef struct {
  double *gone; /* the numbers of dead objects the program has not taken */
  size_t ngone, cap;
  size_t size;
} ScrWeakTable;

typedef struct {
  ScrWeakTable *tables;
  uint32_t ntables;
  ScrWeakId *entries;
  uint32_t *by_id, *by_object; /* `cap` chain heads each: a power of two */
  uint32_t cap, used, live, free;
} ScrWeakIds;

static SCR_TL ScrWeakIds scr_weak_ids;

static _Noreturn void scr_weak_ids_oom(void) { scr_trap("scriptc: out of memory\n"); }

static uint32_t scr_weak_ids_mix(uint64_t x) {
  x *= UINT64_C(0x9E3779B97F4A7C15);
  return (uint32_t)(x >> 32) ^ (uint32_t)x >> 7;
}

static uint32_t *scr_weak_ids_id_head(ScrWeakIds *w, uint32_t table, double id) {
  uint64_t bits;
  id += 0.0; /* -0 is 0 */
  memcpy(&bits, &id, sizeof bits);
  /* Small integers differ only in a double's high bits. */
  return &w->by_id[scr_weak_ids_mix((bits ^ bits >> 32) + table) & (w->cap - 1)];
}

static uint32_t *scr_weak_ids_object_head(ScrWeakIds *w, const void *object) {
  return &w->by_object[scr_weak_ids_mix((uint64_t)(uintptr_t)object >> 3) & (w->cap - 1)];
}

static void scr_weak_ids_link(ScrWeakIds *w, uint32_t e) {
  ScrWeakId *entry = &w->entries[e];
  uint32_t *id = scr_weak_ids_id_head(w, entry->table, entry->id), *object = scr_weak_ids_object_head(w, entry->object);
  entry->next_id = *id;
  *id = e;
  entry->next_object = *object;
  *object = e;
}

/* Every entry is in use when this runs. */
static void scr_weak_ids_grow(ScrWeakIds *w) {
  if (w->cap > UINT32_MAX / 4) scr_weak_ids_oom();
  uint32_t cap = w->cap ? w->cap * 2 : 64;
  ScrWeakId *entries = realloc(w->entries, (size_t)cap * sizeof *entries);
  if (entries == NULL) scr_weak_ids_oom();
  w->entries = entries;
  free(w->by_id);
  free(w->by_object);
  w->by_id = malloc((size_t)cap * sizeof *w->by_id);
  w->by_object = malloc((size_t)cap * sizeof *w->by_object);
  if (w->by_id == NULL || w->by_object == NULL) scr_weak_ids_oom();
  memset(w->by_id, 0xff, (size_t)cap * sizeof *w->by_id);
  memset(w->by_object, 0xff, (size_t)cap * sizeof *w->by_object);
  w->cap = cap;
  for (uint32_t e = 0; e < w->used; e++) scr_weak_ids_link(w, e);
}

/* Takes the entry out of its number's chain and puts it on the free list. */
static void scr_weak_ids_drop(ScrWeakIds *w, uint32_t e) {
  ScrWeakId *entry = &w->entries[e];
  uint32_t *at = scr_weak_ids_id_head(w, entry->table, entry->id);
  while (*at != e) at = &w->entries[*at].next_id;
  *at = entry->next_id;
  entry->object = NULL;
  entry->next_id = w->free;
  w->free = e;
  w->live--;
  w->tables[entry->table].size--;
}

static uint32_t scr_weak_ids_lookup(ScrWeakIds *w, uint32_t table, double id) {
  if (w->live == 0) return NONE;
  uint32_t e = *scr_weak_ids_id_head(w, table, id);
  while (e != NONE && !(w->entries[e].table == table && w->entries[e].id == id)) e = w->entries[e].next_id;
  return e;
}

/* The objects that outlive the tables find no entry when they are freed. */
static void scr_weak_ids_exit(void) {
  ScrWeakIds *w = &scr_weak_ids;
  for (uint32_t t = 0; t < w->ntables; t++) free(w->tables[t].gone);
  free(w->tables);
  free(w->entries);
  free(w->by_id);
  free(w->by_object);
  *w = (ScrWeakIds){0};
}

double scr_weak_ids_open(void) {
  ScrWeakIds *w = &scr_weak_ids;
  if (w->ntables == 0) {
    w->free = NONE;
    scr_atexit(scr_weak_ids_exit);
  }
  ScrWeakTable *tables = realloc(w->tables, ((size_t)w->ntables + 1) * sizeof *tables);
  if (tables == NULL) scr_weak_ids_oom();
  w->tables = tables;
  tables[w->ntables] = (ScrWeakTable){0};
  return (double)w->ntables++;
}

void scr_weak_ids_hold(double table, double id, void *object) {
  ScrWeakIds *w = &scr_weak_ids;
  uint32_t t = (uint32_t)table, e = scr_weak_ids_lookup(w, t, id);
  if (e != NONE) {
    uint32_t *at = scr_weak_ids_object_head(w, w->entries[e].object);
    while (*at != e) at = &w->entries[*at].next_object;
    *at = w->entries[e].next_object;
    scr_weak_ids_drop(w, e);
  }
  if (w->free != NONE) {
    e = w->free;
    w->free = w->entries[e].next_id;
  } else {
    if (w->used == w->cap) scr_weak_ids_grow(w);
    e = w->used++;
  }
  w->entries[e] = (ScrWeakId){.object = object, .id = id, .table = t};
  scr_weak_ids_link(w, e);
  w->live++;
  w->tables[t].size++;
}

void *scr_weak_ids_find(double table, double id) {
  ScrWeakIds *w = &scr_weak_ids;
  uint32_t e = scr_weak_ids_lookup(w, (uint32_t)table, id);
  return e == NONE ? NULL : w->entries[e].object;
}

double scr_weak_ids_dead(double table) {
  ScrWeakTable *t = &scr_weak_ids.tables[(uint32_t)table];
  return t->ngone == 0 ? NAN : t->gone[--t->ngone];
}

double scr_weak_ids_size(double table) { return (double)scr_weak_ids.tables[(uint32_t)table].size; }

void scr_weak_ids_disposed(void *object) {
  ScrWeakIds *w = &scr_weak_ids;
  if (w->live == 0) return;
  uint32_t *at = scr_weak_ids_object_head(w, object);
  while (*at != NONE) {
    uint32_t e = *at;
    ScrWeakId *entry = &w->entries[e];
    if (entry->object != object) {
      at = &entry->next_object;
      continue;
    }
    *at = entry->next_object;
    ScrWeakTable *t = &w->tables[entry->table];
    if (t->ngone == t->cap) {
      size_t cap = t->cap ? t->cap * 2 : 16;
      double *gone = realloc(t->gone, cap * sizeof *gone);
      if (gone == NULL) scr_weak_ids_oom();
      t->gone = gone;
      t->cap = cap;
    }
    t->gone[t->ngone++] = entry->id;
    scr_weak_ids_drop(w, e);
  }
}
