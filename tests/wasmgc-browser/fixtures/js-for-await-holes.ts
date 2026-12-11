// `for await` over a JavaScript list with holes awaits each value (CreateAsyncFromSyncIterator): a literal with holes
// lowers to an untyped list (lowerArrayLiteral), and the untyped loop (lower-stmts.ts lowerForOfDyn) awaits each of its
// values, holes included, with the typed list's microtask turns. Before, it handed the loop the promises themselves.
import { loops } from "./js-for-await-holes-lib/loops.js";
loops().then((log) => console.log(log));
