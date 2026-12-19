// Private fields of an untyped class written with a bare `undefined`: the write held its value in a local of the
// `undefined` type itself, which no local may have (an internal compiler error, "has bare unit type undefinedT"),
// and a native Electron app's settings store (conf) failed to build.
import { Store } from "./js-private-field-unset-helper.js";

const store = new Store();
console.log(store.state());
store.open("settings.json");
console.log(store.state());
store.close();
console.log(store.state());
