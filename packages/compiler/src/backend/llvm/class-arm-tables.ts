// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
/** The arms of a class switch as a table, in functions compiled for size.
 *
 * Untyped code's `value.name(...)` asks for the value's class and calls that class's helper, each with the same arguments
 * (ir/class-case.ts). A common name has hundreds of such arms. Here the arms become rows of a constant, a class's number and
 * its helper in four bytes each, which the runtime searches (scr_class_row); the arms that do something else stay. What is left
 * of such a function differs from the next one's only in its table, so they share one body (alike-functions.ts).
 *
 * The pass reads the emitted text, where arms that look alike are alike, their arguments' lifetimes included. */

import { createHash } from "node:crypto";
import type { LlvmEmitterContext } from "./expr-context.js";
import { tableRef } from "./field-tables.js";

interface Row { readonly number: number; readonly callee: string }

/** The tables of a module (ScrClassRow, scr_fields.h): the number of rows, then the rows. Equal ones are one. */
export function classRowTable(host: LlvmEmitterContext): (rows: readonly Row[]) => string {
  const known = new Set<string>();
  host.declare(`declare ptr @scr_class_row(ptr, i32) nounwind willreturn memory(read)`);
  return (rows) => {
    const symbol = `sc_rows_${createHash("sha256").update(rows.map((r) => `${r.number} ${r.callee}`).join()).digest("hex").slice(0, 16)}`;
    if (!known.has(symbol)) {
      known.add(symbol);
      const row = "{ i32, i32 }", text = [`{ i32 ${rows.length}, i32 0 }`, ...rows.map((r) => `{ i32 ${r.number}, ${tableRef(host, symbol, `@${r.callee}`)} }`)];
      host.resolveThunkDefs.push(`@${symbol} = internal constant [${text.length} x ${row}] [${text.map((r) => `${row} ${r}`).join(", ")}], align 4`);
    }
    return `@${symbol}`;
  };
}

/** Below this many arms the switch stays. */
const MIN_ROWS = 4;

const CLASS_SWITCH = /^ {2}switch i32 (%[\w.]+), label %(class\.case\.done\d+) \[ (.*) \]$/;
const CASE_SWITCH = /^ {2}switch i32 (%[\w.]+), label %([\w.]+) \[ (.*) \]$/;
const CASES = /i32 (\d+), label %([\w.]+)/g;
const CALL = /^( {2}(?:%[\w.]+ = )?call (?:zeroext )?(?:ptr|void|i1|i32|double) )@([\w.$]+)(\(.*\))$/;

interface Block { readonly label: string | null; lines: string[] }

const cases = (list: string): { value: number; label: string }[] => [...list.matchAll(CASES)].map((m) => ({ value: Number(m[1]), label: m[2]! }));
const switchOn = (value: string, otherwise: string, list: readonly { value: number; label: string }[]): string =>
  list.length === 0 ? `  br label %${otherwise}` : `  switch i32 ${value}, label %${otherwise} [ ${list.map((c) => `i32 ${c.value}, label %${c.label}`).join(" ")} ]`;

/** An arm that only calls a function and returns: its text without the callee, and the callee. */
function plainArm(lines: readonly string[]): { form: string; callee: string } | null {
  const calls = lines.filter((line) => /\b(?:call|invoke)\b/.test(line)), call = calls.length === 1 ? CALL.exec(calls[0]!.replace(/ ; [^"]*$/, "")) : null;
  if (!call || !/^ {2}ret /.test(lines.at(-1)!) || call[2]!.startsWith("llvm.")) return null;
  const names = new Map<string, string>();
  const form = lines.map((line) => (line === calls[0] ? `${call[1]!}<callee>${call[3]!}` : line.replace(/ ; [^"]*$/, ""))).join("\n")
    .replace(/%t\d+\b/g, (name) => { let known = names.get(name); if (known === undefined) names.set(name, known = `%#${names.size}`); return known; });
  return { form, callee: call[2]! };
}

/** `def` (one function's text) with its class switches' plain arms in tables; `table` gives a table's symbol for its rows. */
export function tableClassArms(def: string, table: (rows: readonly Row[]) => string): string {
  if (!def.includes("label %class.case.done")) return def;
  const lines = def.split("\n"), end = lines.indexOf("}");
  const blocks: Block[] = [{ label: null, lines: [lines[0]!] }];
  for (const line of lines.slice(1, end)) {
    const label = /^([\w.$-]+):/.exec(line);
    if (label) blocks.push({ label: label[1]!, lines: [] });
    else blocks.at(-1)!.lines.push(line);
  }
  const at = new Map(blocks.flatMap((block) => (block.label === null ? [] : [[block.label, block] as const])));
  const uses = new Map<string, number>();
  for (const m of def.matchAll(/%((?:sw|class)\.[\w.]+)/g)) uses.set(m[1]!, (uses.get(m[1]!) ?? 0) + 1);
  const dropped = new Set<Block>();
  let count = 0;
  for (const block of [...blocks]) {
    const selector = CLASS_SWITCH.exec(block.lines.at(-1)!), done = selector && at.get(selector[2]!);
    const chosen = done && CASE_SWITCH.exec(done.lines.at(-1)!);
    if (!chosen) continue;
    const arms = new Map(cases(chosen[3]!).map(({ value, label }) => [value, { label, arm: uses.get(label) === 1 ? plainArm(at.get(label)!.lines) : null }] as const));
    const classes = cases(selector[3]!).map((c) => {
      const number = /^ {2}store i32 (\d+), ptr %[\w.]+$/.exec(at.get(c.label)!.lines[0]!);
      return { ...c, chosen: number && at.get(c.label)!.lines.length === 2 && uses.get(c.label) === 1 ? Number(number[1]) : null };
    });
    const forms = new Map<string, typeof classes>();
    for (const c of classes) {
      const arm = c.chosen === null ? null : arms.get(c.chosen)?.arm;
      if (arm) forms.set(arm.form, [...(forms.get(arm.form) ?? []), c]);
    }
    const rows = [...forms.values()].sort((a, b) => b.length - a.length)[0];
    if (!rows || rows.length < MIN_ROWS) continue;
    const moved = new Set(rows.map((c) => c.chosen!)), name = `ct${count++}`, first = at.get(arms.get(rows[0]!.chosen!)!.label)!;
    const symbol = table(rows.map((c) => ({ number: c.value, callee: arms.get(c.chosen!)!.arm!.callee })).sort((a, b) => a.number - b.number));
    block.lines.splice(-1, 1,
      `  %${name}.f = call ptr @scr_class_row(ptr ${symbol}, i32 ${selector[1]!})`,
      `  %${name}.h = icmp ne ptr %${name}.f, null`,
      `  br i1 %${name}.h, label %${name}.arm, label %${name}.rest`);
    blocks.splice(blocks.indexOf(block) + 1, 0,
      { label: `${name}.arm`, lines: first.lines.map((line) => { const call = CALL.exec(line.replace(/ ; [^"]*$/, "")); return call ? `${call[1]!}%${name}.f${call[3]!}` : line; }) },
      { label: `${name}.rest`, lines: [switchOn(selector[1]!, selector[2]!, classes.filter((c) => !rows.includes(c)))] });
    done.lines.splice(-1, 1, switchOn(chosen[1]!, chosen[2]!, cases(chosen[3]!).filter((c) => !moved.has(c.value))));
    for (const c of rows) dropped.add(at.get(c.label)!);
    for (const value of moved) dropped.add(at.get(arms.get(value)!.label)!);
  }
  if (count === 0) return def;
  return renumbered([...blocks.flatMap((block) => (dropped.has(block) ? [] : [...(block.label === null ? [] : [`${block.label}:`]), ...block.lines])), ...lines.slice(end)].join("\n"));
}

/** `def` with its blocks and temporaries named by their order: two functions that had more or fewer arms then read the same. */
function renumbered(def: string): string {
  const names = new Map<string, string>();
  for (const m of def.matchAll(/^([\w.$-]+):/gm)) if (m[1] !== "entry") names.set(m[1]!, `b${names.size}`);
  let temporaries = 0;
  return def.replace(/^([\w.$-]+):/gm, (whole, label: string) => (names.has(label) ? `${names.get(label)!}:` : whole))
    .replace(/%([\w.$-]+)/g, (whole, name: string) => {
      let known = names.get(name);
      if (known === undefined && /^[ts]\d+$/.test(name)) names.set(name, known = `t${temporaries++}`);
      return known === undefined ? whole : `%${known}`;
    });
}
