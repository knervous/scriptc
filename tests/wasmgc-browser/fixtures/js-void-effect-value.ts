// `void e` with an effectful operand where its value is used: the operand runs, then the value is undefined. An
// event-handler arrow (`() => void f()`), a value stored and compared, and an async call whose promise is dropped.
import { run } from "./js-void-effect-value-helper.js";
await run((line: string) => console.log(line));
