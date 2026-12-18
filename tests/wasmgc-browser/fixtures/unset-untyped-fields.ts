// @known-defect(native-any): an omitted optional field held as a page value (signal?: AbortSignal) counts as present, so a spread replaces the default with undefined, and Object.assign and Object.keys report an omitted untyped field (extra?: any); since the front-end rebase the untyped (any, object) spreads and `in` answer as Node does (native pages answer as Node does)
// @known-defect-expect: stdout: 4 1 undefined true undefined size,extra false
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
