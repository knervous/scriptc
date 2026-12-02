// @options: {"experimentalPageBuffersStayPage": true}
// @native-only: experimentalPageBuffersStayPage requires browser native WasmGC (the rule this fixture reaches)
// A JavaScript statement whose value's type crashes the typescript-go checker when the page-buffer rule asks for the
// union's members: the statement compiles (the members are not page buffers) instead of becoming a run-time fence.
import { lights } from "./js-flatmap-entries-checker-panic-helper.js";
console.log(lights({ reach: 40, o: 10, l: 0.5, "studio.key": 3, "studio.fill": 0.25 }));
console.log(lights({ reach: 400, o: 1, l: 1 }));
