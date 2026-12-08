/** One body for functions that differ only in constants.
 *
 * Untyped code over classes needs a helper per member name and class: the same dozen instructions with another name, slot or
 * callee. In a large program that is tens of thousands of functions in a few hundred forms. Here each form keeps one body, which
 * takes what differs as arguments, and every function of the form becomes a tail call that passes them. A program's own functions
 * repeat too, but too seldom to pay for the jumps.
 *
 * The comparison is textual and accepts only the operands listed in `operands`: a function it cannot read keeps its own body. */

import { createHash } from "node:crypto";

/** Registers for a shared body's arguments, its own parameters included: more would go through memory. */
const MAX_ARGUMENTS = 8;
/** Functions of a form before it is worth a body of its own. */
const MIN_ALIKE = 3;

interface Operand {
  readonly type: "ptr" | "i32" | "i64";
  readonly value: string;
}

/** A definition's lines: one of the entry's definitions (a function and its wrapper are one entry). */
interface Definition {
  lines: readonly string[];
}

interface Parsed {
  readonly definition: Definition;
  readonly operands: readonly Operand[];
}

interface Signature {
  readonly symbol: string;
  readonly result: string;
  readonly params: readonly { readonly type: string; readonly name: string }[];
  readonly attributes: string;
}

const DEFINE = /^define internal ((?:zeroext )?(?:ptr|void|i1|i32|i64|double)) @([\w.$]+)\(([^()]*)\) ([^{]*)\{[^\n]*$/;
const PARAM = /^((?:ptr|i1 zeroext|i1|i32|i64|double)) (%[\w.]+)$/;
/** A line whose constants stay as they are: intrinsics want constants, and a constant expression can't hold a local. */
const FIXED = /@llvm\.|\basm\b|getelementptr (?:inbounds )?\(|^\s*(?:switch|\]|i\d+ -?\d+, label)|\bphi\b|\balloca\b|ptrtoint|inttoptr \(/;
/** In order: a field of a struct, an offset, a compared number, a called function, an address, a number passed on. */
const OPERAND =
  /getelementptr inbounds (%[\w.$]+), ptr (%[\w.]+), i64 0, i32 (\d+)(?=$|,)|(?<=getelementptr inbounds i8, ptr %[\w.]+, i64 )(-?\d+)|(?<=icmp eq i32 %[\w.]+, )(-?\d+)|(?<=call (?:zeroext )?(?:ptr|void|i1|i32|i64|double) )@([\w.$]+)(?=\()|(?<=\bptr )@([\w.$]+)|(?<=[(,] ?i32 )(-?\d+)(?=[,)])|(?<=[(,] ?i64 )(-?\d+)(?=[,)])/g;
const COMMENT = / ; [^"]*$/;
const ALIAS_TAG = /, !tbaa !\d+/;

/** What a tail call can't stand in front of, or a second function can't do for the first. */
const OWN_BODY = /!dbg|\bmusttail\b|@llvm\.(?:coro|eh|returnaddress|localescape|va_)|\bblockaddress\b|\bpersonality\b|\breturns_twice\b/;

function signature(line: string): Signature | null {
  const m = DEFINE.exec(line);
  if (!m) return null;
  const params: { type: string; name: string }[] = [];
  for (const text of m[3] === "" ? [] : m[3]!.split(", ")) {
    const p = PARAM.exec(text);
    if (!p) return null;
    params.push({ type: p[1]!, name: p[2]! });
  }
  return { symbol: m[2]!, result: m[1]!, params, attributes: m[4]! };
}

/** Calls `each` with every operand of `line`, and gives the line with what it answers (null leaves the operand). */
function operands(line: string, each: (operand: Operand, base: string | null) => string | null): string {
  if (FIXED.test(line)) return line;
  return line.replace(OPERAND, (whole: string, struct?: string, base?: string, field?: string, offset?: string, compared?: string, callee?: string, address?: string, int?: string, long?: string) => {
    const operand: Operand = struct !== undefined
      ? { type: "i64", value: `ptrtoint (ptr getelementptr (${struct}, ptr null, i64 0, i32 ${field!}) to i64)` }
      : offset !== undefined || long !== undefined ? { type: "i64", value: (offset ?? long)! }
      : compared !== undefined || int !== undefined ? { type: "i32", value: (compared ?? int)! }
      : { type: "ptr", value: `@${(callee ?? address)!}` };
    return each(operand, struct !== undefined ? base! : null) ?? whole;
  });
}

/** The form's own arguments for `members`, as columns of operand positions that always agree, or null for too many. */
function columns(members: readonly Parsed[], room: number): number[][] | null {
  const byValues = new Map<string, number[]>();
  const first = members[0]!.operands;
  for (let at = 0; at < first.length; at++) {
    if (members.every((m) => m.operands[at]!.value === first[at]!.value)) continue;
    const values = members.map((m) => m.operands[at]!.value).join("\n") + first[at]!.type;
    const known = byValues.get(values);
    if (known) known.push(at);
    else {
      if (byValues.size === room) return null;
      byValues.set(values, [at]);
    }
  }
  return [...byValues.values()];
}

/** `members` in groups that fit `room` arguments: apart by the varying operand with the fewest values, as often as it takes. */
function fitting(members: readonly Parsed[], room: number): { members: readonly Parsed[]; columns: number[][] }[] {
  if (members.length < MIN_ALIKE) return [];
  const fit = columns(members, room);
  if (fit) return [{ members, columns: fit }];
  let best = -1, fewest = Infinity;
  for (let at = 0; at < members[0]!.operands.length; at++) {
    const count = new Set(members.map((m) => m.operands[at]!.value)).size;
    if (count > 1 && count < fewest) [best, fewest] = [at, count];
  }
  const parts = new Map<string, Parsed[]>();
  for (const m of members) {
    const value = m.operands[best]!.value;
    const part = parts.get(value);
    if (part) part.push(m);
    else parts.set(value, [m]);
  }
  return [...parts.values()].flatMap((part) => fitting(part, room));
}

/** Replaces, in `defs`, each definition of an `eligible` entry that has enough others alike, and gives the bodies they share. */
export function shareAlikeFunctions(defs: string[], eligible: (index: number) => boolean): string[] {
  const forms = new Map<string, Parsed[]>();
  const entries: { index: number; definitions: Definition[] }[] = [];
  defs.forEach((text, index) => {
    if (!eligible(index) || OWN_BODY.test(text)) return;
    const definitions = text.split(/\n(?=define )/).map((part): Definition => ({ lines: part.trimEnd().split("\n") }));
    entries.push({ index, definitions });
    for (const definition of definitions) {
      const { lines } = definition;
      const sig = signature(lines[0]!);
      if (!sig || lines.length < 12 || lines.at(-1) !== "}" || lines.indexOf("}") !== lines.length - 1) continue;
      const found: Operand[] = [];
      const hash = createHash("sha1").update(`${sig.result} ${sig.params.map((p) => `${p.type} ${p.name}`).join()} ${sig.attributes}`);
      for (let i = 1; i < lines.length; i++)
        hash.update("\n" + operands(lines[i]!.replace(COMMENT, "").replace(ALIAS_TAG, ""), (operand, base) => {
          found.push(operand);
          return `<${operand.type}${base === null ? "" : ` at ${base}`}>`;
        }));
      const form = hash.digest("hex");
      const known = forms.get(form);
      if (known) known.push({ definition, operands: found });
      else forms.set(form, [{ definition, operands: found }]);
    }
  });
  const shared: string[] = [];
  for (const [form, all] of forms) {
    const { params, result, attributes } = signature(all[0]!.definition.lines[0]!)!;
    const own = params.map((p) => `${p.type} ${p.name}`);
    fitting(all, MAX_ARGUMENTS - own.length).forEach((group, part) => {
      const first = group.members[0]!;
      const { lines } = first.definition;
      if (lines.length < 10 + 2 * group.columns.length) return;
      const symbol = `sc_alike_${form.slice(0, 16)}_${part}`;
      const argumentOf = new Map(group.columns.flatMap((positions, i) => positions.map((at) => [at, i] as const)));
      const types = group.columns.map((positions) => first.operands[positions[0]!]!.type);
      let at = 0;
      const body = lines.slice(1, -1).map((line) => operands(line.replace(COMMENT, "").replace(ALIAS_TAG, ""), (_, base) => {
        const argument = argumentOf.get(at++);
        if (argument === undefined) return null;
        return base === null ? `%alike.${argument}` : `getelementptr inbounds i8, ptr ${base}, i64 %alike.${argument}`;
      }));
      shared.push(
        `define internal ${result} @${symbol}(${[...own, ...types.map((type, i) => `${type} %alike.${i}`)].join(", ")}) noinline ${attributes}{ ; ${group.members.length} alike`,
        ...body, `}`, ``);
      const value = result.replace("zeroext ", "");
      for (const { definition, operands: mine } of group.members) {
        const call = `tail call ${result} @${symbol}(${[...own, ...group.columns.map((positions, i) => `${types[i]!} ${mine[positions[0]!]!.value}`)].join(", ")})`;
        definition.lines = [
          `define internal ${result} @${signature(definition.lines[0]!)!.symbol}(${own.join(", ")}) align 4 ${attributes.replace(/\balign \d+ ?/, "")}{`,
          `entry:`,
          ...(value === "void" ? [`  ${call}`, `  ret void`] : [`  %alike.result = ${call}`, `  ret ${value} %alike.result`]),
          `}`,
        ];
      }
    });
  }
  for (const { index, definitions } of entries) defs[index] = definitions.map((d) => d.lines.join("\n")).join("\n\n") + "\n";
  return shared;
}
