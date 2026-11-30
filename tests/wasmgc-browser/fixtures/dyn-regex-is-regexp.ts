// IsRegExp through untyped code: String.prototype.includes/startsWith/endsWith refuse a regex with a TypeError, and
// Symbol.match overrides what counts as one.
// @ts-ignore: an untyped helper
import { probe } from "./dyn-regex-is-regexp-helper.js";
for (const line of probe() as string[]) console.log(line);
