// @ts-nocheck
// The first function compiled reads an element into a number local; nothing before it needs the module's memory.
export function first(e) { const a = e[0], b = e[1]; return a * b + a; }
export function copy(to, from) { for (let i = 0; i < 2; i++) to[i] = from[i]; return to; }
