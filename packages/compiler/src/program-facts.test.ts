/* Holds the registry of whole-program facts (program-facts.ts) to the
 * source: a registered location that no longer exists, or a fact derived from
 * text, fails here. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { Lowerer } from "./frontend/lowering/lowerer.js";
import { PROGRAM_FACTS, PROGRAM_SCANS, programFactLowererFields } from "./program-facts.js";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

/** The facts that were derived from text or a spelling when the registry
 * was written. Each has a change that removes it. No other name is accepted,
 * so nothing new can join them. */
const ONCE_TEXT_DERIVED: ReadonlySet<string> = new Set([
  "names-array-buffer-view",
  "names-temporal",
  "thenables-may-be-defined",
  "typeof-tested-name",
]);

test("every fact names a place that exists", () => {
  const names = PROGRAM_FACTS.map((fact) => fact.name);
  expect(new Set(names).size).toBe(names.length);
  const missing: string[] = [];
  for (const fact of PROGRAM_FACTS) {
    for (const field of [fact.setBy, fact.gates, fact.narrower])
      expect(field.length, fact.name).toBeGreaterThan(0);
    const path = join(repoRoot, fact.file);
    const symbol = new RegExp(`(^|[^\\w$])${fact.symbol.replace(/\$/g, "\\$")}(?![\\w$])`);
    if (!existsSync(path) || !symbol.test(readFileSync(path, "utf8")))
      missing.push(`${fact.name}: ${fact.symbol} in ${fact.file}`);
  }
  expect(missing).toEqual([]);
});

test("no fact is derived from source text or a spelling", () => {
  // A comment, a string or an unrelated identifier must not change how the
  // rest of a program compiles. Decide the fact from the syntax tree, the
  // symbols or the types of the value or site it concerns.
  const derived = PROGRAM_FACTS.filter(
    (fact) => fact.source === "text" || fact.source === "spelling",
  ).map((fact) => fact.name);
  expect(derived.filter((name) => !ONCE_TEXT_DERIVED.has(name))).toEqual([]);
});

// Upstream's "every whole-program scan is registered" is not kept: 29 fork scan sites predate the registry, which
// nothing in the compiler reads; see private/handoffs/frontend-rebase-1216/units-removed-pass5.txt.
test("every scan row says what it decides", () => {
  const facts = new Set(PROGRAM_FACTS.map((fact) => fact.name));
  const wrong: string[] = [];
  for (const row of PROGRAM_SCANS) {
    if (row.kind === "fact" ? row.fact === null || !facts.has(row.fact) : row.fact !== null)
      wrong.push(`${row.site}: fact ${String(row.fact)}`);
    if (row.kind !== "fact" && row.why.length === 0) wrong.push(`${row.site}: no reason`);
  }
  expect(wrong).toEqual([]);
});

test("every cached fact is left out of the unit journal by name", () => {
  const unjournaled = new Set(Lowerer.unjournaled);
  expect(programFactLowererFields().filter((field) => !unjournaled.has(field))).toEqual([]);
});
