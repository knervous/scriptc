// Module constants that are plain strings are held by their globals from the start (no store at run time): read from other
// modules, through functions, as untyped values and keys, inside templates and as class members; a read before the declaration
// still throws where JavaScript throws, a `var` read early is still undefined, and a `let` is no constant.
import { BANNER, GREETING, JOINED, KEY, Labels, current, describe, rename } from "./module-string-constants-helper.ts";
const LOCAL = "a local text", EMPTY = "", LONE = "\ud800x", NUL = "a\0b";
function early(): string { return LATE; }
function hoisted(): string { return String(maybe); }
try { console.log(early()); } catch (e) { console.log((e as Error).name, (e as Error).message); }
console.log(hoisted());
const LATE = "declared late";
var maybe = "set";
console.log(early(), hoisted());
try { console.log(describeClass()); } catch (e) { console.log((e as Error).name); }
function describeClass(): string { return Named.TITLE; }
class Named { static readonly TITLE = "a title"; static count = "none"; }
console.log(describeClass(), Named.count);
{ const LOCAL = "shadowed"; console.log(LOCAL); }
console.log(BANNER.length, GREETING, JOINED, LOCAL, EMPTY === "", LONE.length, LONE.charCodeAt(0), NUL.length, NUL.indexOf("b"));
console.log(current, describe()); rename("second"); console.log(current, describe());
const bag: any = { other: BANNER }; bag[KEY] = 1; const any: any = GREETING;
console.log(bag["dynamic-" + "key"], bag[KEY], KEY in bag, bag.other === BANNER, any === "hel" + "lo", typeof any, any.toUpperCase());
const table = new Map<string, number>([[GREETING, 1], [LATE, 2]]); console.log(table.get("hello"), table.get("declared " + "late"));
const texts: any = [LOCAL, GREETING, KEY, EMPTY]; console.log(JSON.stringify(texts), texts.indexOf("hello"));
const which: string = any; switch (which) { case BANNER: console.log("banner"); break; case GREETING: console.log("greeting"); break; default: console.log("neither"); }
console.log(Labels.FIRST + Labels.second);
