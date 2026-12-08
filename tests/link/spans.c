// The two span classes that outlive a call (spans.json): `retained-bytes`, the program's storage that the library keeps,
// and `shared-bytes`, the library's storage that the program reads and writes in place.
#include <stddef.h>
#include <stdint.h>

static const uint8_t *kept;
static size_t kept_length;
static uint8_t table[64];

void spans_keep(const uint8_t *bytes, size_t length) {
  kept = bytes;
  kept_length = length;
}

static uint32_t sum(const uint8_t *bytes, size_t length) {
  uint32_t total = 0;
  for (size_t i = 0; i < length; i++) total += bytes[i];
  return total;
}

uint32_t spans_kept_sum(void) { return sum(kept, kept_length); }
uint32_t spans_table_sum(void) { return sum(table, sizeof table); }
void spans_table_set(uint32_t at, uint32_t value) { table[at % sizeof table] = (uint8_t)value; }

// A `shared-bytes` result. On wasm the function packs the span in an i64; a native build calls `<symbol>_native`, which
// answers the address (NULL for none) and writes the length.
#ifdef __wasm__
uint64_t spans_table(void) { return (uint64_t)sizeof table << 32 | (uint32_t)(uintptr_t)table; }
#else
const uint8_t *spans_table_native(uint64_t *length) {
  *length = sizeof table;
  return table;
}
#endif
