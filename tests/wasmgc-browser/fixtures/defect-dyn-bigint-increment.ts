// `++` and `--` on an untyped value holding a BigInt step the BigInt, as JavaScript does (it threw "Cannot convert a BigInt value to a number" on the native lanes).
import { run } from "./defect-dyn-bigint-increment-helper.js";
run((line: string) => console.log(line));
