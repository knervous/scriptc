// a conditional type over the type parameter, and a mapped type filled bit by bit
type Plain<T> = T extends (infer E)[] ? Plain<E>[] : T extends object ? { [K in keyof T]: Plain<T[K]> } : T;
interface Options { a?: number; list?: string[]; inner?: { x: number; y?: boolean } }
function deepClone<T>(obj: T): T {
  if (!obj || typeof obj !== "object") return obj;
  const result: any = Array.isArray(obj) ? [] : {};
  Object.entries(obj).forEach(([key, value]) => { result[key] = value && typeof value === "object" ? deepClone(value) : value; });
  return result;
}
const o: Options = { a: 1, list: ["p", "q"], inner: { x: 2 } }, c = deepClone(o);
c.list!.push("r"); c.inner!.x++;
console.log(JSON.stringify(c), JSON.stringify(o), c === o);
function plain<T>(value: T): Plain<T> { return JSON.parse(JSON.stringify(value)) as Plain<T>; }
console.log(plain({ x: 1, list: [{ y: "t" }] }).list[0].y);
interface Source<T> { get(): T }
function readAll<T extends Record<string, Source<any>>>(sources: T): { [K in keyof T]: T[K] extends Source<infer V> ? V : never } & { order: string[] } {
  const data: any = { order: [] };
  for (const key of Object.keys(sources)) { data[key] = sources[key].get(); data.order.push(key); }
  return data;
}
const all = readAll({ n: { get: () => 4 }, s: { get: () => "text" } });
console.log(all.n + 1, all.s.length, all.order.join());
export {};
