// A source package whose package.json declares sideEffects (a pattern list): its index re-exports a module no importer
// asks a name of, but that module's tree has side effects, so the re-export is kept and Node evaluates it, with every
// module it imports. The compiled program loads that module's imports too (they were left out of the program, and the
// module's top-level reads of their bindings had no lowering, SC1090).
import { tone } from "./source-package-kept-reexport-lib/chimes/src/index.ts";
console.log("tone", tone(4));
