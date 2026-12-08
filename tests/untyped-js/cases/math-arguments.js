// @ts-nocheck
// Math functions convert their arguments by ToNumber, after every one is evaluated; spread lists too.
const show = (name, run) => { try { console.log(name, run()); } catch (error) { console.log(name, "threw", String(error)); } };
const largest = (list) => Math.max(...list), smallest = (list) => Math.min(...list), length = (list) => Math.hypot(...list);
show("max", () => largest([1, 5, 3])); show("max text", () => largest([1, "9", 3])); show("max none", () => largest([])); show("max word", () => largest([1, "x"])); show("min null", () => smallest([4, null]));
show("hypot", () => length([3, 4])); show("hypot text", () => length(["3", 4])); show("set", () => largest(new Set([7, 8]))); show("typed array", () => largest(new Float32Array([1.5, 2.5]))); show("text spread", () => largest("173"));
const mixed = (a, list, b) => Math.max(a, ...list, b); show("mixed", () => mixed(1, [2, 3], 4)); show("mixed text", () => mixed("11", [2, 3], 4)); show("mixed undefined", () => mixed(1, [2, 3]));
const order = []; const value = (name, n) => ({ valueOf() { order.push(name); return n; } });
show("order", () => Math.max(value("a", 1), ...[value("b", 5), value("c", 2)], (order.push("evaluated"), value("d", 3)))); console.log(order.join());
show("bigint", () => largest([1, 2n])); show("symbol", () => Math.max(Symbol("s"), 1));
const list = [1, 2]; const grows = (l) => Math.max(...l, l.push(9)); show("snapshot", () => grows(list));
const two = (a, b) => Math.max(a, b) + Math.min(a, b) + Math.hypot(a, b); show("two", () => two("3", "4")); show("floor", () => Math.floor((() => { let n = 0; n = "7.9"; return n; })())); show("-0", () => Object.is(largest([-0, 0]), 0)); show("pow", () => ((a, b) => Math.pow(a, b))("2", "3"));
function* gen() { yield 4; yield 6; } show("generator", () => Math.max(...gen()));
