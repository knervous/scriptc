// @native-only: the engine lane has no dynamic test for bytes (`instanceof Uint8Array`), unrelated to this fixture
// An array of Uint8Arrays held in an untyped JavaScript `let`: length, index reads, for-of and element writes see the
// same byte arrays (a UI renderer's instrument writes its RGBE channels this way).
import { run } from "./js-byte-array-list-helper.js";
run((line: string) => console.log(line));
