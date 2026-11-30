// Typed loop twins with page buffers kept the page's: a twinned loop over Float32Arrays that view a page ArrayBuffer,
// as its output and as its input (not compiled typed arrays: the guard fails and the loop runs as written).
// @native-only: typed loop twins are a native dyn pass
// @options: {"experimentalTypedLoopTwins": true, "experimentalPageBuffersStayPage": true}
// @ts-ignore: an untyped helper
import { probe } from "./dyn-loop-twin-page-helper.js";
probe().then((text: string) => console.log(text));
