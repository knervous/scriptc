// The importer asks for `tone` alone. `ring` is asked of nobody, but ring.ts reaches bell.ts, which the package
// lists as having side effects, so its re-export is kept: Node loads ring.ts and everything it imports.
export { tone } from "./tone.ts";
export { ring } from "./ring.ts";
