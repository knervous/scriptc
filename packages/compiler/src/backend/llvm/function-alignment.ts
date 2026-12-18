// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { bytesOfText, isFileTextPart, type TextPart, textOfPart } from "../../text-parts.js";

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

/** Whether the function whose definition line ends at `from` in `text`
 * branches to a label above the branch. A body that runs past the end of
 * `text` (into the next part) counts as one with a loop: the cache-line
 * alignment is the safe answer for a body this pass cannot see whole. */
function hasLoop(text: string, from: number): boolean {
  const labels = new Set<string>();
  const token = /^(?:([-$._A-Za-z0-9]+|"[^"\n]+"):|\})|\blabel %([-$._A-Za-z0-9]+|"[^"\n]+")/gm;
  token.lastIndex = from;
  for (let m = token.exec(text); m !== null; m = token.exec(text)) {
    if (m[1] !== undefined) labels.add(m[1]);
    else if (m[2] === undefined) return false;
    else if (labels.has(m[2])) return true;
  }
  return true;
}

/** `text` with the entry alignment added to each of its function definitions,
 * after the parameter list (where LLVM's grammar puts it, ahead of the
 * attribute group and the personality). A definition that already names an
 * alignment keeps it, so aligning text that is already aligned is a no-op. */
export function alignFunctionText(text: string): string {
  if (!text.includes("define ")) return text;
  return text.replace(/^define .*$/gm, (line, at: number) => {
    const open = line.indexOf("(", line.indexOf("@"));
    if (open < 0) return line;
    let depth = 0;
    for (let i = open; i < line.length; i++) {
      if (line[i] === "(") depth++;
      else if (line[i] === ")" && --depth === 0) {
        const rest = line.slice(i + 1);
        if (/^ align \d+/.test(rest)) return line;
        const to = hasLoop(text, at + line.length) ? FUNCTION_ENTRY_ALIGNMENT : STRAIGHT_FUNCTION_ALIGNMENT;
        // The grammar has unnamed_addr before every attribute.
        const unnamed = rest.startsWith(" unnamed_addr") ? " unnamed_addr" : "";
        return `${line.slice(0, i + 1)}${unnamed} align ${to}${rest.slice(unnamed.length)}`;
      }
    }
    return line;
  });
}

/** Adds the entry alignment to every function definition in `parts`. A file
 * part is skipped: the module's own function texts are aligned as they are
 * written to their file (`FunctionTexts.add`), so the text it names has the
 * alignment already. */
export function alignFunctionEntries(parts: TextPart[]): TextPart[] {
  // Replace in place: the self-compiled compiler emits hundreds of
  // megabytes of definitions, and mapping into a second array would keep
  // every original string alive beside its aligned copy until the pass ends.
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    if (isFileTextPart(part)) continue;
    const text = textOfPart(part);
    const aligned = alignFunctionText(text);
    if (aligned === text) continue;
    parts[i] = typeof part === "string" ? aligned : bytesOfText(aligned);
  }
  return parts;
}
