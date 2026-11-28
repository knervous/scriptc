/* The arena window's thread limit in the combined mode (SCR_WORKER_INSTANCES: thread instances that also run
 * workers; scr_rc.h, scr_alloc.c). Built by scr_alloc_threads.test.ts with the combined defines.
 *
 * - SCR_SA_ARENAS (32) threads hold an arena at once. A thread past that allocates from the system allocator: its
 *   blocks keep their contents, and blocks freed on another thread (arena to system, system to arena) go back to
 *   their owner, so nothing is corrupted.
 * - A host thread that exits parks its arena (the thread-exit key, as in a thread-instanced executable), so the next
 *   threads claim the arenas again.
 * - A program that stores references in 32-bit fields (scr_sa_require_window) cannot use a system block for them:
 *   the thread past the limit ends the process with a message that names the limit.
 * - The program-lifetime region (SCR_COMPACT_REFS) hands every thread its own chunk (scr_plr_chunk is thread-local,
 *   the region's cursor locked): threads past the arena limit included, their objects never overlap. */
#include "scr_runtime.h"
#include <assert.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

const char *scr_context_getenv(const char *name) { return getenv(name); }
void scr_context_env_process_lock(void) {}
void scr_context_env_process_unlock(void) {}

_Noreturn void scr_trap(const char *msg) {
  fputs(msg, stderr);
  abort();
}

#define THREADS 40
#define BLOCKS 256

static pthread_barrier_t held, freed;
static unsigned char *blocks[THREADS][BLOCKS];
static _Atomic int with_arena;

static size_t size_of(int t, int i) { return 16 + (size_t)((t * 31 + i * 7) % 400); }
static unsigned char seed_of(int t, int i) { return (unsigned char)(t * 13 + i); }

/* Whether p is a block of the calling thread's arena (scr_alloc.test.c's owned). */
static bool owned(const void *p) {
  uintptr_t off = (uintptr_t)p - scr_sa.base;
  return off < scr_sa.span && (scr_sa_chunks[off >> SCR_SA_CHUNK_SHIFT] & 0xff00) == scr_sa.tag;
}

static void *hold(void *arg) {
  int t = (int)(intptr_t)arg;
  bool arena = true;
  for (int i = 0; i < BLOCKS; i++) {
    unsigned char *p = scr_mem_alloc(size_of(t, i));
    assert(p);
    memset(p, seed_of(t, i), size_of(t, i));
    if (!owned(p)) arena = false;
    blocks[t][i] = p;
  }
  if (arena) with_arena++;
  /* Every thread holds its blocks at once: SCR_SA_ARENAS of them in arenas, the rest in system blocks. */
  pthread_barrier_wait(&held);
  /* Free the next thread's blocks here, after checking them: frees across threads and allocators. */
  int other = (t + 1) % THREADS;
  for (int i = 0; i < BLOCKS; i++) {
    for (size_t k = 0; k < size_of(other, i); k++) assert(blocks[other][i][k] == seed_of(other, i));
    scr_mem_free(blocks[other][i]);
  }
  pthread_barrier_wait(&freed);
  return NULL;
}

static void *claim(void *arg) {
  (void)arg;
  void *p = scr_mem_alloc(64);
  if (owned(p)) with_arena++;
  scr_mem_free(p);
  pthread_barrier_wait(&held);
  return NULL;
}

/* Part B, in a child: 32 threads hold arenas, and the 33rd allocates a reference block. */
static pthread_barrier_t child_held;
static void *child_hold(void *arg) {
  (void)arg;
  void *p = scr_mem_alloc_ref(64);
  assert(p);
  pthread_barrier_wait(&child_held);
  for (;;) pause();
  return NULL;
}
static void *child_past(void *arg) {
  (void)arg;
  (void)scr_mem_alloc_ref(64);
  fputs("the thread past the limit got a block\n", stderr);
  _exit(3);
}

#ifdef SCR_COMPACT_REFS
#define REGION_OBJECTS 2000
static uint64_t *region[THREADS][REGION_OBJECTS];
static void *region_fill(void *arg) {
  int t = (int)(intptr_t)arg;
  for (int i = 0; i < REGION_OBJECTS; i++) {
    uint64_t *o = scr_plr_alloc(24);
    assert(o && ((uintptr_t)o & 7) == 0 && o[0] == 0 && o[1] == 0 && o[2] == 0);
    o[0] = o[1] = o[2] = ((uint64_t)t << 32) | (uint64_t)i;
    region[t][i] = o;
  }
  pthread_barrier_wait(&held);
  return NULL;
}
#endif

int main(void) {
  pthread_t threads[THREADS];
  assert(pthread_barrier_init(&held, NULL, THREADS) == 0);
  assert(pthread_barrier_init(&freed, NULL, THREADS) == 0);
  for (int t = 0; t < THREADS; t++) assert(pthread_create(&threads[t], NULL, hold, (void *)(intptr_t)t) == 0);
  for (int t = 0; t < THREADS; t++) assert(pthread_join(threads[t], NULL) == 0);
  assert(with_arena == 32);
  pthread_barrier_destroy(&held);
  pthread_barrier_destroy(&freed);

  /* The exited threads parked their arenas: 32 new threads claim them all again. */
  with_arena = 0;
  assert(pthread_barrier_init(&held, NULL, 32) == 0);
  for (int t = 0; t < 32; t++) assert(pthread_create(&threads[t], NULL, claim, NULL) == 0);
  for (int t = 0; t < 32; t++) assert(pthread_join(threads[t], NULL) == 0);
  assert(with_arena == 32);
  pthread_barrier_destroy(&held);

#ifdef SCR_COMPACT_REFS
  scr_plr_init();
  assert(pthread_barrier_init(&held, NULL, THREADS) == 0);
  for (int t = 0; t < THREADS; t++) assert(pthread_create(&threads[t], NULL, region_fill, (void *)(intptr_t)t) == 0);
  for (int t = 0; t < THREADS; t++) assert(pthread_join(threads[t], NULL) == 0);
  for (int t = 0; t < THREADS; t++)
    for (int i = 0; i < REGION_OBJECTS; i++) {
      uint64_t want = ((uint64_t)t << 32) | (uint64_t)i;
      assert(region[t][i][0] == want && region[t][i][1] == want && region[t][i][2] == want);
    }
  pthread_barrier_destroy(&held);
#endif

  int err[2];
  assert(pipe(err) == 0);
  fflush(NULL);
  pid_t child = fork();
  assert(child >= 0);
  if (child == 0) {
    dup2(err[1], 2);
    close(err[0]);
    scr_sa_require_window();
    assert(pthread_barrier_init(&child_held, NULL, 33) == 0);
    pthread_t t;
    for (int i = 0; i < 32; i++) assert(pthread_create(&t, NULL, child_hold, NULL) == 0);
    pthread_barrier_wait(&child_held);
    assert(pthread_create(&t, NULL, child_past, NULL) == 0);
    pthread_join(t, NULL);
    _exit(4);
  }
  close(err[1]);
  char text[512] = {0};
  size_t got = 0;
  ssize_t n;
  while (got < sizeof text - 1 && (n = read(err[0], text + got, sizeof text - 1 - got)) > 0) got += (size_t)n;
  int status = 0;
  assert(waitpid(child, &status, 0) == child);
  assert(WIFSIGNALED(status) && WTERMSIG(status) == SIGABRT);
  assert(strstr(text, "FATAL ERROR: more than 32 threads allocate at once") != NULL);
  printf("arena window thread limit holds\n");
  return 0;
}
