#undef NDEBUG
#include "scr_runtime.h"
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

/* The weak id tables against a plain array: random entries, replacements
 * and disposals over two tables, with every report accounted for. */
_Noreturn void scr_trap(const char *msg) {
  fputs(msg, stderr);
  abort();
}
static void (*exit_fn)(void);
int scr_context_atexit(void (*fn)(void)) {
  exit_fn = fn;
  return 0;
}

enum { TABLES = 2, IDS = 700, OBJECTS = 500, STEPS = 200000 };

static char objects[OBJECTS][16];
static int model[TABLES][IDS]; /* the object's index + 1, or 0 */
static int owed[TABLES][IDS];  /* deaths of this number not yet taken */

static double number(int i) { return i % 3 == 0 ? i : i % 3 == 1 ? i * 4294967296.0 + 7 : -i - 0.5; }

int main(void) {
  double tables[TABLES];
  for (int t = 0; t < TABLES; t++) tables[t] = scr_weak_ids_open();
  scr_weak_ids_disposed(objects[0]); /* nothing entered yet */
  assert(isnan(scr_weak_ids_dead(tables[0])));
  srand(7);
  for (int step = 0; step < STEPS; step++) {
    int t = rand() % TABLES, i = rand() % IDS, o = rand() % OBJECTS;
    if (rand() % 3 != 0) {
      scr_weak_ids_hold(tables[t], number(i), objects[o]);
      model[t][i] = o + 1;
    } else {
      scr_weak_ids_disposed(objects[o]);
      for (int u = 0; u < TABLES; u++)
        for (int j = 0; j < IDS; j++)
          if (model[u][j] == o + 1) {
            model[u][j] = 0;
            owed[u][j]++;
          }
    }
    void *found = scr_weak_ids_find(tables[t], number(i));
    assert(found == (model[t][i] ? objects[model[t][i] - 1] : NULL));
    if (step % 1000 != 0) continue;
    for (int u = 0; u < TABLES; u++) {
      for (double id = scr_weak_ids_dead(tables[u]); id == id; id = scr_weak_ids_dead(tables[u])) {
        int j = 0;
        while (j < IDS && number(j) != id) j++;
        assert(j < IDS && owed[u][j]-- > 0);
      }
      int size = 0;
      for (int j = 0; j < IDS; j++) {
        assert(owed[u][j] == 0);
        size += model[u][j] != 0;
      }
      assert(scr_weak_ids_size(tables[u]) == size);
    }
  }
  scr_weak_ids_hold(tables[0], 0.0, objects[1]);
  assert(scr_weak_ids_find(tables[0], -0.0) == objects[1]);
  exit_fn();
  scr_weak_ids_disposed(objects[1]); /* an object that outlives the tables */
  puts("weak id tables match the model");
  return 0;
}
