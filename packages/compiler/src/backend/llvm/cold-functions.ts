/* Functions compiled for size: the ones a run of the program hardly reaches.
 *
 * LLVM's `minsize` and `optsize`, and the reference counting of untyped values and strings as calls, where hot code has its fast
 * paths inline. The calls keep the caller's registers (preserve_mostcc), so a cold function saves none around them. A small
 * closure's `alwaysinline` goes too: it put a second copy of the body in the function's own wrapper. */
const COUNTED = ["dyn", "str", "map"] as const;
const inline = (op: string, family: string): string => `@sc_rc_${op}_${family}(`;
const called = (op: string, family: string): string => `@sc_cold_${op}_${family}(`;

/** `def` (one function's text, or a function and its wrapper's) compiled for size. `used` collects the helpers it calls. */
export function compileForSize(def: string, used: Set<string>): string {
  let out = def.replace(/^(define [^\n]*?)(\bminsize optsize )?(#\d+(?: ![a-z]+ !\d+)* \{)/gm, (_, head: string, _size, rest: string) => `${head.replace(/ alwaysinline $/, " ")}minsize optsize ${rest}`);
  for (const family of COUNTED) {
    for (const op of ["retain", "release"]) {
      const from = `call ${op === "retain" ? "ptr" : "void"} ${inline(op, family)}`;
      if (!out.includes(from)) continue;
      out = out.replaceAll(from, `call preserve_mostcc ${op === "retain" ? "ptr" : "void"} ${called(op, family)}`);
      used.add(`${op} ${family}`);
    }
  }
  return out;
}

/** The counting helpers cold functions call. */
export const coldHelpers = (used: ReadonlySet<string>, attrs: string): string[] => [...used].sort().flatMap((entry) => {
  const [op, family] = entry.split(" ") as [string, string];
  return op === "retain"
    ? [`define internal preserve_mostcc ptr ${called(op, family)}ptr %v) noinline ${attrs} {`, `  %r = call ptr ${inline(op, family)}ptr %v)`, `  ret ptr %r`, `}`, ``]
    : [`define internal preserve_mostcc void ${called(op, family)}ptr %v) noinline ${attrs} {`, `  call void ${inline(op, family)}ptr %v)`, `  ret void`, `}`, ``];
});
