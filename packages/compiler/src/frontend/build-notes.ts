/* What lowering notes about a program that its build does not show otherwise: a member the redefined-members guard cannot
 * cover, and the like. The compile result lists them (`notes`) in the order met, each once; an executable restored from
 * the build cache lists its stamp's. */

const notes: string[] = [];

/** Starts a compile's list (index.ts clearCompileSessionCaches). */
export function resetBuildNotes(): void {
  notes.length = 0;
}

/** A note about the program being compiled. */
export function recordBuildNote(note: string): void {
  if (!notes.includes(note)) notes.push(note);
}

/** The notes recorded since the compile started. */
export function buildNotes(): string[] {
  return [...notes];
}
