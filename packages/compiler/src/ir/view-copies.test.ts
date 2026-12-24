import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "../index.js";
import type { IrModule } from "./ir.js";
import { findViewCopies } from "./view-copies.js";

/** Each copy of `source`'s program as `line use`, in order. */
async function copies(source: string, sharedLists = false): Promise<string[]> {
  // The copies a list makes where it is handed over as a wider one, as before such lists shared their storage.
  if (!sharedLists) process.env["SCRIPTC_COPIED_LISTS"] = "1";
  const dir = mkdtempSync(join(tmpdir(), "view-copies-")), file = join(dir, "main.ts");
  try {
    writeFileSync(file, source);
    let mod: IrModule | undefined;
    const r = await compile(file, { outDir: dir, outPath: join(dir, "main.ir.json"), outputKind: "ir", browser: true, dynModel: "native", experimentalTsNativeAny: true, interfaceClassArms: true, objectIrSink: (m: IrModule) => { mod = m; } });
    expect(r.ok ? [] : r.diagnostics.map((d) => d.message)).toEqual([]);
    return findViewCopies(mod!).map((c) => `${source.slice(0, c.loc.start).split("\n").length} ${c.use}`).sort((a, b) => parseInt(a) - parseInt(b));
  } finally { delete process.env["SCRIPTC_COPIED_LISTS"]; rmSync(dir, { recursive: true, force: true }); }
}

const ITEMS = `interface Named { name: string }
interface Item extends Named { price: number }
const items: Item[] = [{ name: "a", price: 1 }];
`;

test("a copy is named by what the program does with it", async () => {
  expect(await copies(`${ITEMS}function extend(list: Named[]): void { list.push({ name: "b" }); }
function pass(list: Named[]): void { extend(list); }
function count(list: readonly Named[]): number { return list.length; }
class Shop { shown: readonly Named[] = []; }
const shop = new Shop();
pass(items);
console.log(count(items));
shop.shown = items;
const named: Named[] = items;
named.push({ name: "c" });
console.log(items.length, shop.shown.length);
export {};
`)).toEqual(["9 written", "10 read", "11 kept", "12 written"]);
}, 60_000);

test("a copied list holds the same records: a write to one of them is no write to the copy", async () => {
  expect(await copies(`${ITEMS}function rename(list: Named[]): void { for (const entry of list) entry.name = "b"; }
function pass(list: Named[]): void { rename(list); }
pass(items);
console.log(items[0]!.name);
export {};
`)).toEqual(["6 read"]);
}, 60_000);

test("a new array of the same elements loses a push, not a write to an element", async () => {
  expect(await copies(`interface Point { x: number }
function run(points: Point[]): number {
  const marks: (Point | null)[] = points;
  marks[0]!.x = 2;
  return points[0]!.x;
}
function add(points: Point[]): number {
  const marks: (Point | null)[] = points;
  marks.push(null);
  return points.length;
}
console.log(run([{ x: 1 }]), add([{ x: 1 }]));
export {};
`)).toEqual(["3 read", "8 written"]);
}, 60_000);

test("a list handed over as a wider one is no copy, nor is what it reads back of an added element", async () => {
  expect(await copies(`${ITEMS}function add(list: Named[]): void { list.push({ name: "b" }); for (const entry of list) entry.name = "c"; }
const named: (Named | null)[] = items;
add(items);
console.log(items.length, items[1]!.name, named.length);
export {};
`, true)).toEqual([]);
}, 60_000);

test("a converted result nobody else holds is not listed", async () => {
  expect(await copies(`${ITEMS}const load = (): Item[] => [{ name: "a", price: 1 }];
const named: Named[] = load();
named.push({ name: "b" });
console.log(named.length, items.length);
export {};
`)).toEqual([]);
}, 60_000);
