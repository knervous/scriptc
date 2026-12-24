// @native-only: named properties on compiled functions reached through untyped code
// One untyped member read (`o.size`, `o.name`, ...) over every kind of receiver. The reader's front answers a plain object, so
// its out-of-line body has no arm for one; everything else, typed records and lists of them included, still reads there.
import { run } from "./js-class-reader-receivers-helper.js";
interface Box { size: number; name: string; note?: string }
interface Wide extends Box { extra: { size: number } }
const box: Box = { size: 3, name: "box" }, wide: Wide = { size: 4, name: "wide", note: "n", extra: { size: 5 } };
class Typed { size = 6; name: string; constructor(name: string) { this.name = name; } get note(): string { return `typed ${this.name}`; } }
run((line: string) => console.log(line), [box, wide, wide.extra, new Typed("t"), [box], new Map([[1, 2]]), new Date(0)]);
box.size = 30;
run((line: string) => console.log(line), [box]);
