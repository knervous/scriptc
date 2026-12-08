// `(test && value) || fallback`: the left side is `false` or the value, and `||` drops the false.
interface Entry { promoted?: unknown; size?: number; live?: boolean }
const calls: string[] = [];
const known = (id: string): boolean => { calls.push(id); return id.startsWith("k"); };
function pick(entry: Entry, id: string, old: string | null): string | null {
  return (typeof entry.promoted === "string" && entry.promoted)
    || (known(id) ? id : null)
    || (old && known(old) ? old : null);
}
console.log(pick({ promoted: "p" }, "x", null), calls.length);
console.log(pick({ promoted: "" }, "kx", null), calls.join());
console.log(pick({ promoted: 4 }, "x", "kold"), calls.join());
console.log(pick({}, "x", "old"), pick({}, "x", null), pick({}, "x", ""));
// The value keeps `true` where the left can be it.
function flag(entry: Entry): boolean | string | null { return (entry.size !== undefined && entry.live) || (entry.promoted ? "promoted" : null); }
console.log(flag({ size: 1, live: true }), flag({ size: 1, live: false, promoted: 1 }), flag({ live: true }), flag({ size: 1 }));
const width = (entry: Entry): number | string => (entry.live === true && entry.size) || "none";
console.log(width({ live: true, size: 3 }), width({ live: true, size: 0 }), width({ live: true }), width({ size: 3 }));
