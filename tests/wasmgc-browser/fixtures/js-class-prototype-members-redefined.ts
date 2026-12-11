// A JavaScript class's getters, setters and methods redefined on its prototype by a decorator helper's pattern (the
// descriptor read, its function wrapped, the descriptor defined back), then read, written and called through instances,
// typed and untyped, and through `super` in a subclass whose own redefined members call their base's.
import { run } from "./js-class-prototype-members-redefined-helper.js";
run((line: string) => console.log(line));
