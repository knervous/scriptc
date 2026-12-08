// An untyped function whose body compiles for untyped arguments but not for the ones a call passes (`case undefined`
// over a string) runs its untyped form; `a && new X()` decides on untyped values.
import { options, scan } from "ufall";
export function run(): void {
  console.log(scan("a b\nc"));
  console.log(JSON.stringify(options({})), JSON.stringify(options({ pretty: false })), JSON.stringify(options({ counter: 5 })));
}
