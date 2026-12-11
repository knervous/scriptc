// The Electron host answers a read of an object's method with that method as a function, as Electron does
// (native/host/crates/electron-host/src: `methods_of` in lib.rs, and the `<X>_METHODS` lists beside the dispatchers). The
// lists are kept by hand beside the dispatchers that serve the calls. This check fails when:
// - a dispatcher `object_call_method` names has no list;
// - a dispatcher answers a name its list leaves out, or a list names a method no dispatcher answers;
// - an object's calls are answered inline rather than by a named dispatcher;
// - `methods_of` does not read a list.
// No build needed: it reads the source.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../native/host/crates/electron-host/src");
const sources = Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith(".rs")).map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]));
const lib = sources["lib.rs"];

/** The body of a top-level `fn <name>(...)` in any file of the crate (to its closing brace at column 0). */
function body(name) {
  for (const source of Object.values(sources)) {
    const start = source.search(new RegExp(`\\n(?:pub(?:\\(crate\\))? )?fn ${name}\\(`));
    if (start < 0) continue;
    const end = source.indexOf("\n}\n", start + 1);
    return source.slice(start, end < 0 ? undefined : end);
  }
  return null;
}

/** The string literals of a function's match arms. */
function arms(text) {
  const names = new Set();
  for (const m of text.matchAll(/^\s+((?:"[A-Za-z_]+"\s*\|\s*)*"[A-Za-z_]+")\s*(?:if [^=\n]*)?=>/gm)) {
    for (const n of m[1].matchAll(/"([A-Za-z_]+)"/g)) names.add(n[1]);
  }
  return names;
}

/** The names in `const <name>: &[&str] = &[...]` in any file of the crate, or null. */
function list(name) {
  for (const source of Object.values(sources)) {
    const m = source.match(new RegExp(`const ${name}: &\\[&str\\] = &\\[([^\\]]*)\\]`));
    if (m) return new Set([...m[1].matchAll(/"([A-Za-z_]+)"/g)].map((n) => n[1]));
  }
  return null;
}

const failures = [];
// Every object `object_call_method` serves, by its dispatcher.
const dispatch = body("object_call_method") ?? (() => {
  const start = lib.indexOf("fn object_call_method(");
  return lib.slice(start, lib.indexOf("\n    }\n", start));
})();
const dispatchers = [];
for (const m of dispatch.matchAll(/^\s+Kind::(\w+)(?:\([^)]*\))? => (.*)$/gm)) {
  const call = /^(?:\w+::)?(\w+_call)\(/.exec(m[2].trim());
  if (!call) {
    failures.push(`object_call_method answers Kind::${m[1]} inline (${m[2].trim().slice(0, 40)}): name a dispatcher <x>_call with its <X>_METHODS list`);
    continue;
  }
  dispatchers.push([m[1], call[1]]);
}
const methodsOf = body("methods_of") ?? "";
for (const [kind, fn] of [...dispatchers, ["(EventEmitter)", "emitter_call"]]) {
  const text = body(fn);
  if (text === null) { failures.push(`no fn ${fn} (Kind::${kind}'s dispatcher)`); continue; }
  const consts = fn === "contents_call" ? "CONTENTS_METHODS" : `${fn.slice(0, -"_call".length).toUpperCase()}_METHODS`;
  const listed = list(consts);
  if (listed === null) { failures.push(`${fn} (Kind::${kind}) has no ${consts} list: a read of its methods would be undefined`); continue; }
  const served = arms(text);
  const unlisted = [...served].filter((n) => !listed.has(n)), unserved = [...listed].filter((n) => !served.has(n));
  if (unlisted.length) failures.push(`${fn} answers ${unlisted.join(", ")}, which ${consts} leaves out`);
  if (unserved.length) failures.push(`${consts} names ${unserved.join(", ")}, which ${fn} does not answer`);
  if (fn !== "emitter_call" && !new RegExp(`\\b${consts}\\b`).test(methodsOf)) failures.push(`methods_of does not read ${consts} (Kind::${kind})`);
}
if (dispatchers.length < 10) failures.push(`found only ${dispatchers.length} dispatchers in object_call_method: the check no longer reads it`);
if (failures.length) {
  for (const f of failures) console.error(`host-methods: FAIL ${f}`);
  process.exit(1);
}
console.log(`host-methods: ok (${dispatchers.length} dispatchers)`);
