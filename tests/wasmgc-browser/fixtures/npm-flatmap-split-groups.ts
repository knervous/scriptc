// A package'\''s `[a, b].flatMap(part => ...)` whose callback answers arrays (a renderer's winding split), compiled in:
// reduced from the grid material's SC1090 in compiled-in Babylon Lite.
// @known-defect(native-any): a generic flatMap through an untyped array receiver in a compiled-in package (SC1090)
// @known-defect-expect: run: exit:1 calls of the generic method 'flatMap' through this receiver
// @native-any-only: an npm-static package typed from its JavaScript, reached through TS any
// @options: {"npmStatic": ["splitgroups"]}
import { run } from "./npm-flatmap-split-groups-lib/entry.ts";
run();
