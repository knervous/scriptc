// @native-only: the engine dyn model keeps untyped objects on the page
// A frozen untyped object refuses writes in sloppy-mode code silently, as Node does: the helper is CommonJS (sloppy), and
// each write it attempts is ignored rather than throwing.
import { report } from "./object-freeze-sloppy-untyped-helper.cjs";

for (const line of report()) console.log(line);
