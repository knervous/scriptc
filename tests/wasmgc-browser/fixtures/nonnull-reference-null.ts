// `!` is type-only: a reference-typed value that holds null or undefined keeps it when the assertion's destination
// holds null or undefined (a return, a conditional branch or an argument typed `T | null`), and fails only where
// JavaScript fails (a call, a member read). The dom-stream shape: `return ok ? own[type]! : null` on a `Handler | null`
// slot from a function returning `Handler | null`.
type Handler = (n: number) => string;
class Node2 { label = "n"; }
const handlers: Record<string, Handler | null> = { click: (n) => `click ${n}`, empty: null };
const table: (Handler | null)[] = [(n) => `first ${n}`, null];
const items: (Node2 | null | undefined)[] = [new Node2(), null, undefined];
const byName = new Map<string, Node2>([["a", new Node2()]]);
interface Opts { node?: Node2; handler?: Handler | null }
const opts: Opts = { handler: null };

function handlerOf(type: number): Handler | null { return type < table.length ? table[type]! : null; }
function cell(key: string): Handler | null | undefined { return handlers[key]!; }
function item(i: number): Node2 | null | undefined { return items[i]!; }
function named(key: string): Node2 | undefined { return byName.get(key)!; }
function optNode(): Node2 | undefined { return opts.node!; }
function optHandler(): Handler | null | undefined { return opts.handler!; }
function show(label: string, v: unknown): void { console.log(label, v === null, v === undefined, typeof v); }
function takesNullable(h: Handler | null | undefined): string { return h === null ? "null" : h === undefined ? "undefined" : h(1); }
function takesNode(n: Node2 | null | undefined): string { return n === null ? "null" : n === undefined ? "undefined" : n.label; }

show("table present", handlerOf(0));
show("table null", handlerOf(1));
show("table past end", handlerOf(5));
show("dictionary present", cell("click"));
show("dictionary null", cell("empty"));
show("dictionary missing", cell("none"));
show("array present", item(0));
show("array null", item(1));
show("array undefined", item(2));
show("map get present", named("a"));
show("map get missing", named("zz"));
show("optional field", optNode());
show("optional handler null", optHandler());

const stored = handlerOf(1);
console.log("stored", stored === null, stored === undefined, handlerOf(0) === null);
console.log("args", takesNullable(handlerOf(1)), takesNullable(cell("none")), takesNullable(handlerOf(0)), takesNullable(table[1]!), takesNullable(handlers["none"]!));
console.log("nodes", takesNode(items[1]!), takesNode(items[2]!), takesNode(byName.get("zz")!), takesNode(opts.node!), takesNode(items[0]!));

try { handlerOf(1)!(1); } catch (e) { console.log("call", (e as Error).name); }
try { console.log(items[1]!.label); } catch (e) { console.log("member", (e as Error).name); }
try { console.log(byName.get("zz")!.label); } catch (e) { console.log("map member", (e as Error).name); }
try { console.log(opts.node!.label); } catch (e) { console.log("optional member", (e as Error).name); }
console.log(handlerOf(0)!(2), cell("click")!(3), byName.get("a")!.label);
