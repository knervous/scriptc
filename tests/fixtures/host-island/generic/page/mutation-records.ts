// @window 400x300
// @native-any
// MutationObserver delivers its records (lib/mutation-records.js): type, target and attribute name, one per change.
import { run } from "./lib/mutation-records.js";

run((line: string) => console.log(line), () => window.close());
