// @native-only: engine dyn's untyped objects are the page's, which copies them
// @options: {"experimentalNativeSpread":false}
// js-native-spread.ts with the spreads going through the page, as `experimentalNativeSpread: false` asks.
import { calls, objects, otherSources, reducer } from "./js-native-spread-helper.js";
console.log(objects());
console.log(otherSources());
console.log(calls());
console.log(reducer(1001));
