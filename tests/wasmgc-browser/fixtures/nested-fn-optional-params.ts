// Nested function declarations with optional and defaulted parameters (a UI renderer: `recordTiming(key, value,
// layerId?, bytes?)`, `clearGeometry(removeProbe = true)`, `frames(count = 60, shift = 40, shade = 0.5)`), called
// directly with and without the trailing arguments, called above the declaration, and one escaping into an object whose
// interface spells the same optional parameters. Same output as Node.
interface Runtime { frames(count?: number, shift?: number): string; total(): number }
function createRuntime(): Runtime {
  const log: string[] = [];
  let sum = 0;
  clearGeometry(); // hoisted
  function recordTiming(key: string, value: number, layerId?: string, bytes?: number) {
    sum += value;
    log.push(`${key}=${value}${layerId ? "@" + layerId : ""}${bytes !== undefined ? "/" + bytes : ""}`);
  }
  function clearGeometry(removeProbe = true) {
    log.push(removeProbe ? "clear+probe" : "clear");
  }
  function frames(count = 60, shift = 40) {
    recordTiming("frames", count);
    return `${count}x${shift}`;
  }
  recordTiming("work", 2);
  recordTiming("capture", 3, "layer-a", 4096);
  clearGeometry(false);
  return { frames, total: () => { console.log(log.join(" ")); return sum; } };
}
const rt = createRuntime();
console.log(rt.frames(), rt.frames(10), rt.frames(1, 2));
console.log(rt.total());
