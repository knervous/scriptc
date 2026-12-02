// @native-any-only: the engine and plain native models do not run an object literal's method stored in a page ref (walker.next)
// @options: {"npmStatic": ["hookuser"]}
// JavaScript compiled against a page package (as an application's bundle meets React when React stays page JavaScript):
// writes through a ref's current value (`zone.current.isInside = true`, Fluent's safe-zone and tree-walker refs), a
// rest-args forwarder through a ref (`(...args) => ref.current?.(...args)`), methods called through a ref, and
// `delete context.Consumer` on a page object. Same output as Node.
import { run } from "./js-page-ref-writes-lib/entry.ts";
run((line: string) => console.log(line));
