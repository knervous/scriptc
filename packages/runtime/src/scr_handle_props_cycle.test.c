/* White-box checks for the handle own-property table's ownership rules
 * (scr_dyn_handle_props.c):
 *
 * 1. A class whose native object adopts and traces the table (ScrDynHandleOps
 *    .adopt_props) lets the collector reclaim an expando that refers back to
 *    its own handle. The fake class below is the same shape as the fetch
 *    classes: a cycle-headered native object that holds its property table.
 * 2. The serialization guard's visited set is an identity hash, so a wide
 *    JSON graph costs a lookup per object, not a scan over everything it has
 *    already visited.
 * 3. The table holds its handles weakly: a Map or a Date that got an own
 *    property is freed when nothing else holds it, and its slot goes with it,
 *    while a handle that is still held keeps its properties.
 *
 * Built by scr_handle_props_cycle.test.ts with -DSCR_CYC_TESTING and the
 * core runtime plus scr_blob.c and scr_dyn_handle_props.c. */
#include "scr_runtime.h"

#include <assert.h>
#include <stdio.h>

/* The child and dyn-invoke units are out of this white-box link. Only the
 * member query is reached by the writes below; the fake class declares no
 * inherited members, so the borrowed `read` value is the answer. */
void scr_child_on_dyn(ScrChild *child, ScrStr *event, ScrDyn *listener) {
  (void)child;
  (void)event;
  (void)listener;
}

ScrDyn *scr_dyn_inherited_read(const ScrDyn *d, const ScrStr *key, ScrDyn *read) {
  (void)d;
  (void)key;
  return read;
}

#ifdef SCR_CYC_TESTING
extern size_t scr_dyn_handle_props_seen_probes(void);
extern size_t scr_dyn_handle_props_slots(void);
#endif

/* The checked-dynamic keyed write (`h.k = v`), borrowing its operands. */
static void set_key(ScrDyn *recv, const char *key, size_t key_len, ScrDyn *value) {
  ScrStr *k = scr_str_new(key, key_len);
  scr_dyn_key_set(recv, k, value);
  scr_str_release(k);
}

typedef struct {
  size_t rc;
  ScrDyn *props; /* adopted from the table unit */
  int freed;
  int releases;
} FakeHandle;

static int fake_freed;
static int fake_release_total;

static void fake_trace(void *ptr, ScrTraceVisit visit, void *ctx) {
  FakeHandle *h = ptr;
  if (h->props) visit(h->props, ctx);
}

static void fake_gcfree(void *ptr) {
  fake_freed++;
  /* An adopting class reports its free (scr_x509.c, the fetch classes do):
   * the slots hold their handles weakly in this fork, so the slot goes now
   * rather than outlive the handle at an address a later one can reuse. */
  if (scr_dyn_handle_props_hooks != NULL && scr_dyn_handle_props_hooks->released)
    scr_dyn_handle_props_hooks->released(ptr);
  scr_cyc_free(ptr);
}

static void fake_destroy(void *ptr) {
  FakeHandle *h = ptr;
  scr_dyn_release(h->props);
  h->props = NULL;
  fake_gcfree(h);
}

static ScrCycType fake_cyc_type = {
    &fake_trace, &fake_gcfree, SCR_CYC_KIND_NONE, 0};

static void *fake_retain(void *ptr) {
  ((FakeHandle *)ptr)->rc++;
  return ptr;
}

static void fake_release(void *ptr) {
  FakeHandle *h = ptr;
  h->releases++;
  fake_release_total++;
  if (--h->rc == 0) {
    scr_cyc_dead(h);
    scr_rc_destroy(h, fake_destroy);
  } else {
    scr_cyc_released(h);
  }
}

static void fake_adopt_props(void *ptr, ScrDyn *props) {
  ((FakeHandle *)ptr)->props = props;
}

static const ScrDynHandleOps fake_ops = {
    "Response", &fake_retain, &fake_release, NULL, NULL, NULL, NULL,
    .adopt_props = &fake_adopt_props};

static FakeHandle *fake_new(void) {
  FakeHandle *h = scr_cyc_alloc(sizeof *h, &fake_cyc_type);
  h->rc = 1;
  h->props = NULL;
  h->freed = 0;
  h->releases = 0;
  return h;
}

/* 1. The table's value refers back to its handle: the collector reclaims
 * the handle, the table, the value and the handle box together. */
static void check_backreference_is_collected(void) {
  FakeHandle *h = fake_new();
  ScrDyn *box = scr_dyn_new_handle(h, SCR_DYNH_FETCH_RESPONSE);
  fake_release(h); /* the constructor's reference becomes the box's */
  ScrDyn *value = scr_dyn_new_obj();
  set_key(value, "owner", 5, box);
  set_key(box, "context", 7, value);
  scr_dyn_release(value);
  scr_dyn_release(box);
  assert(h->rc == 1); /* the table's value holds the handle box */
  fake_freed = 0;
  scr_collect_cycles();
  assert(fake_freed == 1);
}

/* A handle that stays reachable keeps its table: an external reference to
 * the value makes the whole component survive the pass. */
static void check_reachable_backreference_survives(void) {
  FakeHandle *h = fake_new();
  ScrDyn *box = scr_dyn_new_handle(h, SCR_DYNH_FETCH_RESPONSE);
  fake_release(h);
  ScrDyn *value = scr_dyn_new_obj();
  ScrDyn *root = scr_dyn_new_obj();
  set_key(value, "owner", 5, box);
  set_key(box, "context", 7, value);
  set_key(root, "keep", 4, value);
  scr_dyn_release(value);
  scr_dyn_release(box);
  fake_freed = 0;
  scr_collect_cycles();
  assert(fake_freed == 0);
  assert(h->props != NULL);
  scr_dyn_release(root); /* drops the external reference */
  fake_freed = 0;
  scr_collect_cycles();
  assert(fake_freed == 1);
}

/* 2. A wide graph with no handle in it costs one lookup per object. */
static void check_wide_guard_is_linear(void) {
  FakeHandle *h = fake_new();
  ScrDyn *box = scr_dyn_new_handle(h, SCR_DYNH_FETCH_RESPONSE);
  fake_release(h);
  ScrDyn *one = scr_dyn_new_num(1);
  set_key(box, "context", 7, one);
  scr_dyn_release(one);
  scr_dyn_release(box);

  enum { WIDTH = 2000 };
  ScrDyn *wide = scr_dyn_new_arr();
  for (size_t i = 0; i < WIDTH; i++) {
    ScrDyn *item = scr_dyn_new_obj();
    scr_dyn_arr_push(wide, item);
  }
  ScrStr *consumer = scr_str_new("JSON.stringify", 14);
  size_t before = scr_dyn_handle_props_seen_probes();
  ScrDyn *kept = scr_dyn_handle_props_guard(wide, consumer);
  size_t probes = scr_dyn_handle_props_seen_probes() - before;
  assert(kept != NULL);
  assert(!scr_exc_pending());
  scr_dyn_release(kept);
  scr_str_release(consumer);
  /* The hash probes a few slots per object; the linear scan probed
   * WIDTH * WIDTH / 2 times. */
  if (probes > WIDTH * 4) {
    fprintf(stderr, "wide guard probes: %zu for %d objects\n", probes, WIDTH);
    assert(0);
  }
  scr_dyn_release(wide);
  scr_collect_cycles(); /* reclaims the handle and its table */
}

/* 3. Own properties do not keep their handle alive. The free is watched
 * through the dispose observers, as any native free is reported. */
static const void *watched;
static int watched_frees;

static void watch_disposed(void *object) {
  if (object != watched) return;
  watched_frees++;
  watched = NULL;
  scr_page_record_unobserve();
}

static void check_label_frees_with(ScrDyn *handle) {
  size_t before = scr_dyn_handle_props_slots();
  ScrStr *text = scr_str_new("kept", 4);
  ScrDyn *label = scr_dyn_new_str(text);
  scr_str_release(text);
  set_key(handle, "label", 5, label);
  scr_dyn_release(label);
  assert(scr_dyn_handle_props_slots() == before + 1);
  /* Held: the property reads back. */
  ScrStr *key = scr_str_new("label", 5);
  ScrDyn *read = scr_dyn_handle_key_get(handle, key);
  scr_str_release(key);
  assert(read && read->kind == SCR_DYN_STR && read->v.str->len == 4);
  scr_dyn_release(read);
  /* Released: the box held the only reference, so the object is freed and
   * its slot goes. */
  watched = handle->v.handle.ptr;
  watched_frees = 0;
  scr_page_record_observe(watched, watch_disposed);
  scr_dyn_release(handle);
  assert(watched_frees == 1);
  assert(scr_dyn_handle_props_slots() == before);
}

static void check_own_properties_do_not_keep_handles(void) {
  check_label_frees_with(scr_dyn_native_map_new(scr_dyn_undefined()));
  check_label_frees_with(scr_dyn_native_date_from_ms(0));
}

/* 4. A class that adopts its own-property table is held weakly there: the
 * native object owns and releases the table, so the thread's cleanup must
 * not release the handle again while something else still holds it. Case 3
 * made a real Date, which installed the real Date ops, so the fake ones go
 * back first. */
void scr_dyn_handle_props_cleanup_for_test(void);

static void check_cleanup_skips_adopted_handles(void) {
  scr_dyn_handle_install(SCR_DYNH_DATE, &fake_ops);
  FakeHandle *h = fake_new();
  ScrDyn *box = scr_dyn_new_handle(h, SCR_DYNH_DATE);
  fake_release(h); /* the box holds the constructor's reference */
  ScrStr *key = scr_str_new("x", 1);
  ScrDyn *table = scr_dyn_handle_props_hooks->write_table(box, key);
  scr_str_release(key);
  assert(table != NULL);
  assert(h->props == table);
  int releases_before = fake_release_total;
  scr_dyn_handle_props_cleanup_for_test();
  /* The cleanup found the weak slot and released the handle: a certificate
   * frozen and still held would be freed twice. */
  if (fake_release_total != releases_before) {
    fprintf(stderr, "cleanup released an adopted handle %d time(s)\n",
            fake_release_total - releases_before);
    assert(0);
  }
  scr_dyn_release(box); /* the box's own release frees it once */
  assert(fake_release_total == releases_before + 1);
}

int main(void) {
  scr_init();
  scr_dyn_handle_install(SCR_DYNH_FETCH_RESPONSE, &fake_ops);
  scr_dyn_handle_install(SCR_DYNH_DATE, &fake_ops);
  scr_dyn_handle_props_install(0.0);
  check_backreference_is_collected();
  check_reachable_backreference_survives();
  check_wide_guard_is_linear();
  check_own_properties_do_not_keep_handles();
  check_cleanup_skips_adopted_handles();
  puts("handle property ownership and guard width ok");
  return 0;
}
