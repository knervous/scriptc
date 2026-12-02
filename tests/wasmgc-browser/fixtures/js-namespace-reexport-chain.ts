// @native-any-only: a namespace read as a value in untyped code is the native dyn model's namespace object
// A namespace import read as a value (`import * as eager from "@ui/react"`, the showcase's eager entry,
// destructured after Promise.resolve and Promise.all), whose module re-exports another's names with `export *` beside
// its own override, those names coming in turn through an `export { … } from` chain. Same output as Node.
import { run } from "./js-namespace-reexport-chain-lib/app.js";
await run((line: string) => console.log(line));
