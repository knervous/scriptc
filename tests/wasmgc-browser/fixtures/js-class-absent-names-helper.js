// Untyped reads of names a class instance does not have, before and after the name appears somewhere: on an unrelated
// object, on a prototype, on the instance, by Object.assign.
export class Node2 { constructor() { this.isNode2 = true; this.kids = []; } }
export class Leaf extends Node2 { constructor() { super(); this.isLeaf = true; } }
export class Twig extends Node2 {}
export class Other { constructor() { this.isOther = 1; } }
export function probe(o) { return `${o.isLeaf}|${o.isTwigLike}|${o.isFresh}|${o.flagged}|${o.viaProto}|${o.viaStruct}|${typeof o.toString}|${o.hasOwnProperty === Object.prototype.hasOwnProperty}`; }
export function plain() { return { isFresh: "plain" }; }
export function mark(C) { C.prototype.isTwigLike = "proto"; }
export function define(o) { Object.defineProperty(o, "flagged", { value: "own", enumerable: false }); }
function layout(v) { return { viaStruct: v, n: 1 }; }
export function structs() { return layout("a").viaStruct + layout("b").viaStruct; }
export function assign(o) { Object.assign(o, { viaProto: "assigned" }); }
function readError(o) { return `${o.message}|${o.name}|${o.isFresh}|${o.flagged}`; }
export function errors() { return `${readError(new RangeError("bad"))} ${readError(new TypeError("worse"))}`; }
