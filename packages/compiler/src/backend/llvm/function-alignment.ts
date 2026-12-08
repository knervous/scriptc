// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/** The entry alignment of every emitted function with a loop. Each definition
 * pads to it, so a change in one function's size cannot move another
 * function's code relative to a cache-line boundary: the hot loops inside
 * that function keep the alignment, and the timing, they had before the
 * change. */
export const FUNCTION_ENTRY_ALIGNMENT = 64;
/** The entry alignment of the others: a large program has tens of thousands
 * of short helpers and wrappers, and padding them to a cache line was 5% of
 * its emitted code. */
export const STRAIGHT_FUNCTION_ALIGNMENT = 16;

/** Whether the function whose definition line ends at `from` in `parts[index]`
 * branches to a label above the branch. Its text can run over several parts. */
function hasLoop(parts: readonly string[], index: number, from: number): boolean {
  const labels = new Set<string>();
  for (let i = index; i < parts.length; i++, from = 0) {
    const part = parts[i]!;
    const token = /^(?:([-$._A-Za-z0-9]+|"[^"\n]+"):|\})|\blabel %([-$._A-Za-z0-9]+|"[^"\n]+")/gm;
    token.lastIndex = from;
    for (let m = token.exec(part); m !== null; m = token.exec(part)) {
      if (m[1] !== undefined) labels.add(m[1]);
      else if (m[2] === undefined) return false;
      else if (labels.has(m[2])) return true;
    }
  }
  return false;
}

/** Adds the entry alignment to every function definition in `parts`, after
 * its parameter list (where LLVM's grammar puts it, ahead of the attribute
 * group and the personality). A definition that already names an alignment
 * keeps it, so aligning a region the emitter already aligned is a no-op. */
export function alignFunctionEntries(parts: string[]): string[] {
  const align = (line: string, index: number, at: number): string => {
    const open = line.indexOf("(", line.indexOf("@"));
    if (open < 0) return line;
    let depth = 0;
    for (let i = open; i < line.length; i++) {
      if (line[i] === "(") depth++;
      else if (line[i] === ")" && --depth === 0) {
        const rest = line.slice(i + 1);
        if (/^ align \d+/.test(rest)) return line;
        const to = hasLoop(parts, index, at + line.length) ? FUNCTION_ENTRY_ALIGNMENT : STRAIGHT_FUNCTION_ALIGNMENT;
        // The grammar has unnamed_addr before every attribute.
        const unnamed = rest.startsWith(" unnamed_addr") ? " unnamed_addr" : "";
        return `${line.slice(0, i + 1)}${unnamed} align ${to}${rest.slice(unnamed.length)}`;
      }
    }
    return line;
  };
  // Replace in place: the self-compiled compiler emits hundreds of
  // megabytes of definitions, and mapping into a second array would keep
  // every original string alive beside its aligned copy until the pass ends.
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    if (part.includes("define ")) parts[i] = part.replace(/^define .*$/gm, (line, at: number) => align(line, i, at));
  }
  return parts;
}
