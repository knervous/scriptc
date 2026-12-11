/* The host island's cell (scr_host_island.c), for the units that work on page objects beside it
 * (scr_page_subclass.c). */
#ifndef SCR_HOST_ISLAND_CELL_H
#define SCR_HOST_ISLAND_CELL_H

#include "scr_runtime.h"
#include "scr_host_island.h"

struct ScrJsval {
  size_t rc;
  uint32_t kind; /* SCR_HV_* */
  bool b;
  bool adopted;   /* SCR_HV_OBJECT: this cell holds the object for its program prototype (scr_page_subclass.c) */
  double num;
  ScrStr *str;    /* SCR_HV_STRING, +1; SCR_HV_BIGINT: its decimal text once a view needed it, +1 */
  ScrHostRef ref; /* SCR_HV_OBJECT (host-owned, one count held) / SCR_HV_CLOSURE (closure id, one count held) */
  ScrBigInt *big; /* SCR_HV_BIGINT, +1 */
};

/* The dyn-tree operations JSVAL values get (NULL: the island's own, scr_hi_dynjs_base), and the release hook of a cell
 * that holds a page object for its program prototype. scr_page_subclass.c sets both when a class over a page
 * constructor first runs. */
extern const ScrDynJsvalOps *scr_hi_dynjs_ops;
extern const ScrDynJsvalOps *const scr_hi_dynjs_base;
extern void (*scr_hi_adopted_forget)(ScrHostRef ref);

#endif
