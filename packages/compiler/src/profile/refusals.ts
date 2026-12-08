/* The refusals of a build, grouped for a person deciding what to fix first (project-gen's refusals.json).
 *
 * A place is a source line. A refusal that only repeats another (the use of a declaration that was refused, constructing
 * or extending a refused class) is a follow-on; a place whose refusals are all follow-ons is not a root, and fixing the
 * roots clears it. A group is one code and one message with its quoted names left out. Compiling stops at each refusal, so
 * fixing a root can uncover others behind it. */
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";

export interface RefusalGroup { code: string; shape: string; refusals: number; places: number; followOn: boolean; example: string }
export interface RefusalReport { schema: "scriptw-refusals/1"; refusals: number; places: number; roots: number; files: string[]; groups: RefusalGroup[] }

const isFollowOn = (d: Pick<ScrDiagnostic, "code" | "message">): boolean =>
  d.code === "SC2004" || /whose class has no lowering|whose class declaration was refused|extending classes not declared in the program/.test(d.message);
const shapeOf = (message: string): string =>
  message.replace(/\s+/g, " ").replace(/ \(instantiating .*$/, "").replace(/'[^']*'/g, "'_'").replace(/`[^`]*`/g, "`_`").replace(/\d+/g, "N").slice(0, 100);

/** Groups `diagnostics`. `lineAt` answers the line of an offset in a file, `name` how the report names the file. */
export function refusalReport(diagnostics: readonly ScrDiagnostic[], lineAt: (file: string, offset: number) => number, name: (file: string) => string): RefusalReport {
  const places = new Map<string, boolean>(), files = new Set<string>();
  const groups = new Map<string, Omit<RefusalGroup, "places"> & { at: Set<string> }>();
  for (const d of diagnostics) {
    const file = d.loc?.file ? name(d.loc.file) : "";
    const at = file ? `${file}:${lineAt(d.loc!.file, d.loc!.start)}` : "";
    const followOn = isFollowOn(d);
    places.set(at, (places.get(at) ?? false) || !followOn);
    if (file) files.add(file);
    const shape = shapeOf(d.message), key = `${d.code} ${shape}`;
    let g = groups.get(key);
    if (!g) groups.set(key, g = { code: d.code, shape, refusals: 0, followOn, example: `${at}: ${d.message.replace(/\s+/g, " ").slice(0, 300)}`, at: new Set() });
    g.refusals++;
    g.at.add(at);
  }
  return {
    schema: "scriptw-refusals/1", refusals: diagnostics.length, places: places.size, roots: [...places.values()].filter(Boolean).length, files: [...files].sort(),
    groups: [...groups.values()].map(({ at, ...g }) => ({ ...g, places: at.size })).sort((a, b) => b.places - a.places || (a.shape < b.shape ? -1 : 1)),
  };
}
