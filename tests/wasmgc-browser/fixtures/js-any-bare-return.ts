// A JavaScript function returning page values (the checker infers its return as `any`) with a bare `return;` among
// its value returns: the caller receives undefined there, as from `return void 0`.
import { run } from "./js-any-bare-return-helper.js";
run((line: string) => console.log(line));
