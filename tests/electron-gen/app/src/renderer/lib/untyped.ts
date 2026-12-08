// What untyped code does with the builtin conversions: passed as functions, given values that are not strings, and an
// object literal of a conditional spread and another, the keys of an object, and a function that ends without returning;
// a record assigned onto a class instance behind an interface; class instances kept by page element; tables of rows
// whose last cell is optional, and lookup tables with some keys; and a constructor the page does not have.
interface Point { x: number; y: number }
class Spot implements Point { constructor(public x = 0, public y = 0) {} }
class Marker {
  readonly at: Point = new Spot();
  move(to: Point): string { Object.assign(this.at, to); return `${this.at.x},${this.at.y}`; }
}

function waiting(): string {
  const spots = new Map<Element, Spot>();
  for (const x of [1, 2, 3]) spots.set(document.createElement("i"), new Spot(x));
  for (const [element, spot] of spots) if (spot.x !== 2) spots.delete(element);
  return `${spots.size}${[...spots].length}${[...new Set(spots.keys())].length}${[...spots.values()].map((spot) => spot.x).join()}`;
}

// The page's interface objects: typeof, instanceof and constructor.
function kinds(): string {
  const query: any = new URLSearchParams("a=1"); // eslint-disable-line @typescript-eslint/no-explicit-any
  return [typeof URLSearchParams, typeof AbortController, typeof WebAssembly, query instanceof URLSearchParams, query.constructor === URLSearchParams].join();
}

type Change = { readonly kind: "cost"; readonly by: number } | { readonly kind: "add"; readonly effect: Effect };
type Effect = { readonly type: "stop" } | { readonly type: "song"; readonly radius: number; readonly loud?: boolean; readonly each: readonly Effect[] };
type Row = [name: string, changes: Change[], opens?: string];
const song = (radius: number, loud: boolean, each: readonly Effect[]): Effect => ({ type: "song", radius, loud, each });
const add = (effect: Effect): Change => ({ kind: "add", effect });
const table = (rows: readonly Row[]): string => rows.map(([name, changes, opens], at) => `${name}${at}${JSON.stringify(changes)}${opens ?? "-"}`).join("");
type Level = 1 | 2 | 8;
type Labels = Readonly<Partial<Record<Level, Partial<Record<"low" | "high", string>>>>>;
const label = (labels: { readonly by?: Labels }, level: Level, end: "low" | "high"): string => labels.by?.[level]?.[end] ?? "none";

function tables(): string {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const absent: any = (globalThis as any).NoSuchConstructor;
  let error = "";
  try { new absent(); } catch (e) { error = String(e); }
  return [table([["a", [{ kind: "cost", by: 2 }, add(song(3, true, []))], "b"], ["c", [add({ type: "song", radius: 4, loud: true, each: [{ type: "stop" }] })]]]),
    label({}, 1, "low"), label({ by: { 2: { high: "top" } } }, 2, "high"), label({ by: { 2: { low: "bottom" }, 8: {} } }, 8, "low"), error].join();
}

export function untyped(): string {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const mixed: any = [1, 0, "", "x", null, "7"];
  const port: any = 5432;
  const init: any = { headers: { accept: "a/b" } };
  const headers = (key: string): any => ({ ...(key ? { "x-key": key } : {}), ...init?.headers });
  const set = (value: any): string => { let keys = ""; for (const key in value) if (value[key]) keys += key; return keys; };
  const found = (value: any): any => { if (value) return value; };
  /* eslint-enable @typescript-eslint/no-explicit-any */
  return [mixed.filter(Boolean).length, mixed.map(String).join("|"), mixed.map(Number).join("|"), parseInt(mixed[2] || port), parseFloat(port),
    isNaN(mixed[3]), isFinite(mixed[5]), JSON.stringify(headers("k")), JSON.stringify(headers("")), new Marker().move({ x: 3, y: 4 }),
    set({ a: 1, b: 0, c: "x" }), String(found("")), found(7), waiting(), kinds(), tables()].join(" ");
}
