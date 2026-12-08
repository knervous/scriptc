// A field a typed record leaves out is a missing key of its untyped view: a spread over defaults keeps the default, and
// a write through the view reaches the record, whichever way the view was made.
interface Options { size?: number; label?: string; at?: { x: number }; on?: boolean }
interface Other { kind?: string }
const defaults: Record<string, unknown> = { size: 1, label: "base", on: true };
const options: Options = { size: 5 };
const either: Options | Other = JSON.parse("1") === 1 ? options : { kind: "x" };
const held: unknown = options;
const merged = { ...defaults, ...options } as Record<string, unknown>;
const through = { ...defaults, ...either } as Record<string, unknown>;
const assigned = Object.assign({}, defaults, held as Options) as Record<string, unknown>;
console.log(merged["size"], merged["label"], merged["on"], through["label"], assigned["label"], assigned["on"]);
console.log(Object.keys(held as object).join(), "label" in (held as object), JSON.stringify(held));

const view = options as any;
view.label = "set";
view.on = false;
view.at = { x: 1 };
console.log(options.label, options.on, options.at?.x, view.label, view.on);
options.label = "again";
options.size = 6;
options.on = true;
console.log(view.label, view.size, view.on, "label" in view);
export {};
