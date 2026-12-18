/* Parameter types a package publishes (its own declarations, or its @types package: profile/published-types.ts), found
 * for the functions of its shipped JavaScript by name: an exported function, or a method by its class. The program's own
 * JavaScript is read the same way where a declaration file sits beside it (lib.d.mts, lib.mjs).
 *
 * Only number, string and boolean parameters are taken, and only where every declaration of the function agrees on the
 * type and requires the argument: an optional one may be undefined. The result has the shape of a run's observed
 * parameters, so both become edits the same way (profile-rules.ts), each type-checked. A published type and a run that
 * saw something else are both left out, and counted. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { walkPreorder } from "../frontend/ts7/ast.js";
import { SyntaxKind } from "../frontend/ts7/enums.js";
import { parseSourceFile } from "../frontend/ts7/source-parser-node.js";
import type { ObservedParam } from "./profile-rules.js";

interface AnyNode { readonly kind: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }
const PRIMITIVE: Record<number, string> = { [SyntaxKind.NumberKeyword]: "number", [SyntaxKind.StringKeyword]: "string", [SyntaxKind.BooleanKeyword]: "boolean" };
/** "name" of a function, "Class.name" of a method; its parameters' types by position (null: not a required primitive). */
export type PublishedSignatures = Map<string, (string | null)[]>;

const nameOf = (n: AnyNode | undefined): string | null => (n?.name && n.name.kind === SyntaxKind.Identifier ? n.name.getText() : null);

/** The signatures in declaration files. Overloads, and same-named declarations of two modules, keep what they share. */
export function publishedSignatures(files: Iterable<readonly [string, string]>): PublishedSignatures {
  const found: PublishedSignatures = new Map();
  for (const [file, text] of files) {
    walkPreorder(parseSourceFile(file, text, "ts") as never, (node) => {
      const n = node as unknown as AnyNode, own = nameOf(n);
      if (own === null || !Array.isArray(n["parameters"]?.nodes)) return;
      const method = n.kind === SyntaxKind.MethodDeclaration || n.kind === SyntaxKind.MethodSignature;
      if (!method && n.kind !== SyntaxKind.FunctionDeclaration) return;
      const owner = method ? nameOf(n.parent) : null;
      if (method && owner === null) return;
      const key = method ? `${owner}.${own}` : own;
      const types = (n["parameters"].nodes as AnyNode[]).map((p) => (p.questionToken || p.dotDotDotToken || !p.type ? null : PRIMITIVE[p.type.kind] ?? null));
      const before = found.get(key);
      found.set(key, before ? before.map((t, i) => (types[i] === t ? t : null)) : types);
    });
  }
  return found;
}

/** The declaration files under a directory. */
export function* declarationFiles(dir: string): Generator<[string, string]> {
  for (const f of readdirSync(dir, { recursive: true }).map(String).sort())
    if (/\.d\.[cm]?ts$/.test(f) && !/(^|[\\/])node_modules[\\/]/.test(f)) yield [join(dir, f), readFileSync(join(dir, f), "utf8")];
}

/** The parameters of a JavaScript file that `published` types. Those the file's own JSDoc types already (`documented`)
 * need no edit. */
export function publishedParams(file: string, text: string, published: PublishedSignatures): (ObservedParam & { documented?: true })[] {
  const out: (ObservedParam & { documented?: true })[] = [];
  walkPreorder(parseSourceFile(file, text, /\.jsx$/.test(file) ? "jsx" : "js") as never, (node) => {
    const n = node as unknown as AnyNode, own = nameOf(n);
    if (own === null || !n["body"]) return;
    const method = n.kind === SyntaxKind.MethodDeclaration;
    if (!method && (n.kind !== SyntaxKind.FunctionDeclaration || n.parent?.kind !== SyntaxKind.SourceFile)) return;
    const owner = method ? nameOf(n.parent) : null;
    if (method && owner === null) return;
    const types = published.get(method ? `${owner}.${own}` : own);
    if (!types) return;
    const before = text.slice(0, n.getStart()).trimEnd(), doc = before.endsWith("*/") ? before.slice(before.lastIndexOf("/**")) : "";
    const typed = new Set([...doc.matchAll(/@param\s*\{[^}]*\}\s*\[?([\w$]+)/g)].map((m) => m[1]!));
    (n["parameters"].nodes as AnyNode[]).forEach((p, index) => {
      const type = types[index], param = nameOf(p);
      if (type && param && !p.initializer) out.push({ file, start: n.getStart(), end: n.end, index, param, kind: "param", type, ...(typed.has(param) ? { documented: true as const } : {}) });
    });
  });
  return out;
}

export interface PublishedMatch { agreed: ObservedParam[]; unseen: ObservedParam[]; differ: (ObservedParam & { saw: string })[] }

/** Published parameters beside what a run saw in the same ones. `observed` has a `type` where the run saw one kind. */
export function comparePublished(published: readonly ObservedParam[], observed: readonly (ObservedParam & { kinds?: string[] })[]): PublishedMatch {
  const key = (p: ObservedParam): string => `${p.file}:${p.start}:${p.index}`, seen = new Map(observed.filter((o) => o.kind === "param").map((o) => [key(o), o]));
  const out: PublishedMatch = { agreed: [], unseen: [], differ: [] };
  for (const p of published) {
    const o = seen.get(key(p)), saw = o && (o.type === "int32" ? "number" : o.type ?? o.kinds?.join(" | ") ?? "more than one kind");
    if (saw === undefined) out.unseen.push(p); else if (saw === p.type) out.agreed.push(p); else out.differ.push({ ...p, saw });
  }
  return out;
}
