// @native-only: the engine lane refuses deleting a compiled class instance's field
// A member read of a field every instance of a class family has from construction is a subtype test and the field,
// until a delete runs; a class's accessor of the same name, another class, and plain objects answer as before.
import { Part, Bolt, Nut, Gear, Spring, describe, total, relabel, reweigh, remove } from "./js-class-field-reader-front-helper.js";
const list: unknown[] = [new Part("plate"), new Bolt(), new Nut(), new Gear(), new Spring(), { label: "plain", weight: 7, parts: [1, 2] }, { label: "bare" }];
console.log(list.map(describe).join(" "), total(list.slice(0, 6)));
relabel(list[0], "plate2"); relabel(list[2], "nut!"); relabel(list[5], "plain2");
reweigh(list[1], 2.5);
console.log(list.map(describe).join(" "));
console.log(remove(list[1], "label"), list.map(describe).join(" "));
console.log(remove(list[2], "weight"), list.map(describe).join(" "), total(list.slice(2, 4)));
