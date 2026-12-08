// CommonJS files that show no exports in their text: a universal module, rollup's UMD, and lodash's `freeModule`.
import _ from "cjswrap";
export function run(): void {
  const lib: any = _;
  console.log(typeof lib, lib(1), lib.add(1, 2), lib.check());
}
