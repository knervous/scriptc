// @native-any-only: package JavaScript whose documented types do not hold
// @options: {"npmStatic": ["dociter"]}
// A Proxy whose get trap answers Symbol.iterator with a generator function, and generators held in untyped code.
import "./npm-js-renderer-lib/dociter.ts";
