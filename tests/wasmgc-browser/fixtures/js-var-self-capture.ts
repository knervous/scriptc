// @native-only: the engine backend has no array destructuring of untyped values (dynIterN)
// Names bound by array destructuring that closures reach before the binding runs: a facade inside the binding's own
// initializer (`const [ref] = useState(() => ({ get current() { return ref.value; } }))`, Fluent's useCallbackRef),
// and callbacks built earlier in the function calling a setter destructured later (`const [open, setOpen] = ...`).
// The closures run after the binding and see its value.
import { run } from "./js-var-self-capture-helper.js";
run((line: string) => console.log(line));
