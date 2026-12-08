// @known-defect(native-any): an omitted optional field held untyped or as a page value (x?: any, unknown, object, AbortSignal) counts as present, so a spread or Object.assign replaces the default with undefined, and keys and `in` report it (native pages answer as Node does)
// @known-defect-expect: stdout: undefined undefined undefined true undefined size,extra true
// @native-any-only: the production recipe's lane
interface Options { size?: number; extra?: any }
interface Shape { size?: number; data?: object }
interface Task { size?: number; signal?: AbortSignal }
interface Plain { size?: number; on?: (x: number) => void }
const omit = JSON.parse("1") === 1;
const on = (x: number): void => { console.log(x); };
const options: Options = omit ? { size: 5 } : { extra: 1 };
const shape: Shape = omit ? { size: 5 } : { data: [] };
const task: Task = omit ? { size: 5 } : {};
const plain: Plain = omit ? { size: 5 } : { on };
const a = { extra: 4, ...options }, b = { data: { k: 1 }, ...shape }, c = { signal: new AbortController().signal, ...task }, d = { on, ...plain };
console.log(a.extra, (b.data as { k: number } | undefined)?.k, c.signal && "signal", d.on === on,
  (Object.assign({}, { extra: 4 } as Options, options) as Options).extra, Object.keys(options).join(), "extra" in options);
export {};
