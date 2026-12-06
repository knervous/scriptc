/* The wasm build's allocator, which the WasmGC module links as its own (link.json `allocator`): every typed array the
 * compiled program makes takes its storage from here, so one allocator owns the shared memory. Single-threaded, as the
 * example is: an allocator shared with worker threads needs a lock. Size classes of powers of two from 32 bytes, each
 * block a 16-byte header holding its class, payloads 16-byte aligned. */
#include <stddef.h>
#include <stdint.h>

extern unsigned char __heap_base;
static uintptr_t top;
static void *free_lists[32];

void *lib_alloc(size_t size) {
  unsigned cls = 5;
  while (((size_t)1 << cls) < size + 16) cls++;
  void *block = free_lists[cls];
  if (block != NULL) {
    free_lists[cls] = *(void **)((char *)block + 16);
  } else {
    if (top == 0) top = ((uintptr_t)&__heap_base + 15) & ~(uintptr_t)15;
    block = (void *)top;
    top += (uintptr_t)1 << cls;
    uintptr_t have = __builtin_wasm_memory_size(0) * 65536;
    if (top > have && __builtin_wasm_memory_grow(0, (top - have + 65535) / 65536) == (size_t)-1) __builtin_trap();
  }
  *(uint32_t *)block = cls;
  return (char *)block + 16;
}

void lib_free(void *pointer) {
  if (pointer == NULL) return;
  char *block = (char *)pointer - 16;
  unsigned cls = *(uint32_t *)block;
  *(void **)pointer = free_lists[cls];
  free_lists[cls] = block;
}

