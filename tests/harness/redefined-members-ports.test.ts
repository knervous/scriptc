// The members of scriptw's own typed ports (packages/compiler/src/frontend/typed-ports.ts: better-sqlite3 over
// node:sqlite, electron-updater, React's base classes) that the redefined-members guard cannot cover. A build notes such a
// member of the app's code (redefined-members-epoch.test.ts), but not one of a port: the app's authors can't act on it.
// This list pins the ports' own instead, read with SCRIPTC_GUARD_NOTES=all, so a port that gains one is reviewed here.
// Compiled as the untyped-js cases are (JavaScript, native any, LLVM IR: no host needed), with every port class's
// prototype built and a definition on an untyped value, so the guard runs over each of their members.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { compile } from "@scriptc/compiler";
import { TYPED_PORTS } from "../../packages/compiler/src/frontend/typed-ports.js";

const packages = join(import.meta.dirname, "../../packages");
const saved: Record<string, string | undefined> = {};
const set = (name: string, value: string | undefined) => { if (value === undefined) delete process.env[name]; else process.env[name] = value; };
beforeEach(() => {
  for (const name of ["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY", "SCRIPTC_GUARD_NOTES"]) saved[name] = process.env[name];
  set("SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY", "1");
});
afterEach(() => { for (const [name, value] of Object.entries(saved)) set(name, value); });

// The main process's ports (Node's types, the host's node:sqlite), and a page's (React's base classes, the DOM's).
const main = `import Database, { Statement, SqliteError } from ${JSON.stringify(join(packages, "compiler/ports/better-sqlite3/index.ts"))};
import { AppUpdater, MacUpdater, CancellationToken } from ${JSON.stringify(join(packages, "compiler/ports/electron-updater/index.ts"))};
console.log(Object.getOwnPropertyNames(Database.prototype).length, Object.getOwnPropertyNames(Statement.prototype).length,
  Object.getOwnPropertyNames(SqliteError.prototype).length);
console.log(Object.getOwnPropertyNames(AppUpdater.prototype).length, Object.getOwnPropertyNames(MacUpdater.prototype).length,
  Object.getOwnPropertyNames(CancellationToken.prototype).length);
Object.defineProperty([Statement.prototype][0], "extra", { value: 1 });
`;
const page = `import { Component, PureComponent } from ${JSON.stringify(join(packages, "react-ts/react/src/ReactBaseClasses.ts"))};
console.log(Object.getOwnPropertyNames(Component.prototype).length, Object.getOwnPropertyNames(PureComponent.prototype).length);
Object.defineProperty([Component.prototype][0], "extra", { value: 1 });
`;

/** The guard's notes for `program`, each as "<member> <why>". */
async function notes(program: string, node: boolean, all: boolean): Promise<string[]> {
  set("SCRIPTC_GUARD_NOTES", all ? "all" : undefined);
  const dir = mkdtempSync(join(tmpdir(), "redefined-members-ports-"));
  writeFileSync(join(dir, "main.js"), program);
  // As project-gen builds an Electron app with the ports (electron/electron-native.ts): the ports' own paths, and for the
  // main process Node's types and the host's node:sqlite.
  const paths = Object.fromEntries(TYPED_PORTS.flatMap((port) => Object.entries(port.paths).map(([key, target]) => [key, [join(packages, port.root, target)]])));
  if (node) {
    mkdirSync(join(dir, "node_modules"));
    symlinkSync(join(packages, "../node_modules/@types"), join(dir, "node_modules/@types"));
  }
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { allowJs: true, types: node ? ["node"] : [], paths } }));
  const r = await compile(join(dir, "main.js"), {
    outDir: dir, outPath: join(dir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", projectLib: true,
    experimentalTsNativeAny: true, ...(node ? { nodeHost: true, nodeBuiltins: "native", hostModules: ["electron", "node:sqlite"] } : {}),
  });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message} ${d.loc?.file ?? ""}`).join("\n"));
  return (r.notes ?? []).filter((note) => note.includes("redefined-members guard"))
    .map((note) => /^(.+?) \(class at [^)]*\) ([^,]+),/.exec(note)?.slice(1).join(" ") ?? note).sort();
}

test("the ports' members the guard cannot cover are listed only when every note is asked for", async () => {
  expect(await notes(main, true, false)).toEqual([]);
  // better-sqlite3's Statement.iterate is a generator (as better-sqlite3's own is): a program that redefines it keeps the
  // port's body.
  expect(await notes(main, true, true)).toEqual(["Statement.prototype.iterate is a generator"]);
  expect(await notes(page, false, false)).toEqual([]);
  expect(await notes(page, false, true)).toEqual([]);
}, 600_000);
