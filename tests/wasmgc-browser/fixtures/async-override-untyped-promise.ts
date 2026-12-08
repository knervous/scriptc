// A JavaScript async method over a plain one that answers an untyped promise (three.js: ObjectLoader.loadAsync).
// @native-any-only: the other lanes keep Promise<any> as a page value, and refuse the override
import { main } from "./async-override-untyped-promise-helper.js";
void main();
