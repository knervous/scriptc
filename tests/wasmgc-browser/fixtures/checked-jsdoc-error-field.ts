// @options: {"experimentalCheckedJsdoc": true}
// @native-only: engine dyn cannot construct an anonymous class expression (new (class extends Error {})()), in any mode
// Checked JSDoc's untyped compile: a JavaScript Error subclass that redeclares name and message as class fields writes the
// inherited slots (Svelte's StaleReactionError).
import { run } from "./checked-jsdoc-error-field-helper.js";
run((line: string) => console.log(line));
