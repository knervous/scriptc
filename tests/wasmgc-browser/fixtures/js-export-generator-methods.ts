// @native-only: engine dyn page facades do not carry generator methods (Vec2.prototype[Symbol.iterator] is not available to JavaScript)
// @options: {"wasmLink": {"exports": ["run"]}}
// A module with exports the page calls (link exports) keeps generator methods reachable through untyped values: the
// page's event loop runs them, so `for...of` and spread over a compiled iterable class work in a release build too.
import { Rgb, Vec2, flat, sum } from "./js-export-generator-methods-helper.js";
export function run(): string {
  return `${sum(new Vec2(1, 2))} ${sum(new Rgb(3, 4, 5))} ${flat([new Vec2(6, 7), new Rgb(8, 9, 10)])}`;
}
console.log(run());
