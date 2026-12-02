// @options: {"npmStatic": ["tsrc-a", "tsrc-b"]}
// @profile: Node refuses to strip types under node_modules (ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING), so the oracle cannot run these packages; the expected line is what Node prints for the same program built for it
// @expect: wrapped root(3): demo b-1
// Two npm-static packages that ship only their TypeScript sources (exports naming `./src/index.ts`), one re-exporting
// and wrapping the other (the showcase's typed @ui/react shim over ui-react-real): both compile as
// program modules. Before, the wrapper's import of the other package resolved to nothing (the npm-static resolver looks
// for runtime JavaScript) and its bindings fell back to page globals. (Node does not strip types under node_modules, so the expected line is declared.)
import { mount, version } from "./npm-static-ts-source-lib/entry.ts";
console.log(mount({ label: "root", size: 3 }, "demo"), version);
