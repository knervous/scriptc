// JavaScript Error subclasses (two levels deep) whose constructors add own fields after super(message): built in
// JavaScript and read through key lists, for-in, own-property and `in` tests, and their members.
import { report, make, keysOf } from "./js-error-subclass-fields-helper.js";
console.log(report());
const over = make("over", "from typed code");
console.log(over instanceof Error, over.message, over.name, keysOf(over));
try {
  throw make("ledger", 7);
} catch (err) {
  console.log(err instanceof Error, (err as Error).message, keysOf(err));
}
try {
  throw make("over", "narrowed");
} catch (err) {
  if (err instanceof Error) console.log(err.name, err.message, err.stack !== undefined, String(err));
}
