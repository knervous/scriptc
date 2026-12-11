// @native-only: on engine dyn a generator, or the promise an async arrow returns, handed back through a dynamic call has no channel (the engine lane)
// A generator's body reads the receiver the generator was made with, and an async arrow reads its function's receiver
// after an await.
import { run } from "./js-generator-async-this-receiver-helper.js";
console.log(await run());
