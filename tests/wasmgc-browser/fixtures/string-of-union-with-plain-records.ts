// @native-only: the engine dyn model refuses string conversions of unions with record arms
// String() of unions that hold plain option records beside units, names and
// lists: each converts as its untyped value does ("[object Object]", the
// joined elements), also where the checker has narrowed the value to never.
type Mode = false | "off" | { mode: "off" } | { mode: "fixed"; size: number } | { mode: "shared"; pages: number };

function describe(mode: Mode | undefined): string {
  if (mode === undefined || mode === false || mode === "off") return "off";
  if (typeof mode === "object" && mode.mode === "off") return "off";
  if (typeof mode === "object" && mode.mode === "fixed") return `fixed ${mode.size}`;
  if (typeof mode === "object" && mode.mode === "shared") return `shared ${mode.pages}`;
  throw new Error(`unknown mode ${typeof mode === "object" ? JSON.stringify(mode) : String(mode)}`);
}

function label(value: string | { id: number } | number[] | undefined): string {
  return String(value);
}

console.log(describe(undefined), describe("off"), describe({ mode: "fixed", size: 4 }), describe({ mode: "shared", pages: 2 }));
console.log(label("a"), label({ id: 1 }), label([1, 2, 3]), label(undefined));
