// A package's JavaScript compiled into a native page program (npm-static, the browser target on the LLVM lane), where
// an any-typed expression's value is a compiled one:
// - `x.replace(/([A-Z])/g, "_$1").toLowerCase()` with `x` an any-typed parameter: the replace is lowered on the
//   string, and the chained call, an any-typed receiver, was handed to a page method with the compiled string as its
//   receiver (SC9001 "jsOp callMethod arg must be jsval, got string"). It now runs on the string tables.
// - `listen(name).catch(...)` where `listen` is an async function the checker types `any` at a recursive call (its
//   return type is still being inferred): the call's promise, with a checked-dynamic payload, crossed to the page's
//   `.catch`, and the LLVM emitter had no payload tag for it (an uncaught "jsMarshal of a promise outside the bridge
//   payload domain"). The host island settles the page's promise with the dyn value (HI_PAYLOAD_DYN).
// Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

function project(name: string, files: Record<string, string>, main: string): string {
  const dir = mkdtempSync(join(tmpdir(), `${name}-`));
  mkdirSync(join(dir, "out"));
  mkdirSync(join(dir, "node_modules/pkg"), { recursive: true });
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler" } }));
  writeFileSync(join(dir, "node_modules/pkg/package.json"), JSON.stringify({ name: "pkg", version: "1.0.0", type: "module", exports: { ".": { types: "./index.d.ts", import: "./index.js" } } }));
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, "node_modules/pkg", file), text);
  writeFileSync(join(dir, "main.ts"), main);
  return dir;
}

async function codes(dir: string): Promise<string[]> {
  const r = await compile(join(dir, "main.ts"), {
    outDir: join(dir, "out"), outPath: join(dir, "out/main.ll"), outputKind: "llvm", backend: "llvm",
    browser: true, dynModel: "native", npmStatic: "auto",
  });
  return r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`);
}

test("an any-typed chain whose first step lowered to a string runs its next method on the string", async () => {
  const dir = project("npm-static-string-chain", {
    "index.js": [
      "export const toKebab = x => x.replace(/_/g, '-')",
      "export const fromCamel = x => x.replace(/([A-Z])/g, '_$1').toLowerCase()",
      "fromCamel.column = { to: fromCamel }",
      "",
    ].join("\n"),
    "index.d.ts": "export declare function toKebab(x: string): string;\nexport declare function fromCamel(x: string): string;\n",
  }, 'import { toKebab, fromCamel } from "pkg";\nconsole.log(toKebab("a_b"), fromCamel("someName"));\n');
  expect(await codes(dir)).toEqual([]);
}, 600_000);

test("an any-typed async call's promise crosses to a page method with its checked-dynamic payload", async () => {
  const dir = project("npm-static-dyn-promise", {
    "index.js": [
      "export function make(run) {",
      "  async function listen(name, fn) {",
      "    const sql = listen.sql || (listen.sql = run({",
      "      onclose() {",
      "        Object.entries(listen.channels).forEach(([name, { listeners }]) => {",
      "          delete listen.channels[name]",
      "          Promise.all(listeners.map(l => listen(name, l.fn).catch(() => {})))",
      "        })",
      "      }",
      "    }))",
      "    const channels = listen.channels || (listen.channels = {})",
      "    channels[name] = { result: sql(name), listeners: [{ fn }] }",
      "    const result = await channels[name].result",
      "    return { state: result.state }",
      "  }",
      "  return listen",
      "}",
      "",
    ].join("\n"),
    "index.d.ts": "export declare function make(run: (o: { onclose(): void }) => (name: string) => Promise<{ state: string }>): (name: string, fn: (x: string) => void) => Promise<{ state: string }>;\n",
  }, [
    'import { make } from "pkg";',
    "let close = (): void => {};",
    "const listen = make((o) => { close = () => o.onclose(); return async (name: string) => ({ state: `on ${name}` }); });",
    'void listen("a", (x) => console.log(x)).then((r) => { console.log(r.state); close(); });',
    "",
  ].join("\n"));
  expect(await codes(dir)).toEqual([]);
}, 600_000);
