// @known-defect(engine,native,native-any): `new TextEncoder() instanceof TextEncoder` and the same for TextDecoder answer false in a browser build; JavaScript answers true (other page classes, AbortController and URL, answer true).
// @known-defect-expect: stdout: false false
// instanceof against the codec classes, beside two page classes that answer correctly.
import { run } from "./defect-text-codec-instanceof-helper.js";
run((line: string) => console.log(line));
