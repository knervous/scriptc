// @native-only: engine dyn cannot marshal the class values the helper's reflection reads
// One read site of a class getter over instances whose own keys differ and change between reads: plain instances,
// expandos of different names (different own-key sets), a declared field deleted through a computed key and written
// again, and field updates between rounds: every read, own-key test and key list answers as JavaScript's.
import { bump, dropTag, expando, makeAll, readAll, restoreTag } from "./dyn-class-getter-shadow-cache-helper.js";

const list: any = makeAll(6);
console.log(readAll(list));
expando(list[1], "extra");
expando(list[2], "n2");
console.log(readAll(list));
dropTag(list[3]);
bump(list[3], 10);
console.log(readAll(list));
restoreTag(list[3]);
expando(list[4], "extra");
console.log(readAll(list));
for (let r = 0; r < 3; r++) { bump(list[r], 1); console.log(readAll(list)); }
