/* A small C library for the linking example (docs/linking.md). The same source builds twice: for wasm32, as a module
 * linked beside a WasmGC module in one shared memory, and natively, as an archive the native lane links. */
#include <stddef.h>
#include <stdint.h>

double lib_add(double a, double b) { return a + b; }

/* `bytes`: a borrowed, read-only span, valid only during the call. */
uint32_t lib_sum(const uint8_t *bytes, size_t length) {
  uint32_t sum = 0;
  for (size_t i = 0; i < length; i++) sum += bytes[i];
  return sum;
}

/* `mutable-bytes`: a borrowed span the callee may write in place, within its length. */
void lib_invert(uint8_t *bytes, size_t length) {
  for (size_t i = 0; i < length; i++) bytes[i] = (uint8_t)(255 - bytes[i]);
}

uint32_t lib_fnv1a(const uint8_t *bytes, size_t length) {
  uint32_t hash = 2166136261u;
  for (size_t i = 0; i < length; i++) hash = (hash ^ bytes[i]) * 16777619u;
  return hash;
}
