// A list that a JavaScript literal fills with numbers holds any value that a later write gives it.
// @known-defect(engine,native,native-any): the list gets the checker's inferred type, number[], and an untyped element of another kind is refused at run time
// @known-defect-expect: run: exit:1 expected number
import { makeRow } from "./js-number-list-other-kind-helper.js";

const row: any = makeRow();
console.log(row.put(0, 7), row.push(8), row.last());
console.log(row.put(1, "two"), row.push("five"), row.last());
