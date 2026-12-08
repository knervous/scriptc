// @dynamic
// A method call on an engine-held ('any'-typed) receiver whose last argument is a spread: the receiver keeps `this`,
// the arguments before the spread come first, and the spread's elements follow in order.
import { counter, greeter, makeList } from "spreadkit";

const list = makeList();
const more = [3, 4];
const length = list.push(...more) as number;
console.log(`${length} ${JSON.stringify(list)}`);

const words = ["a", "b", "c"];
console.log(`${greeter.join("-", ...words)}`);
const empty: string[] = [];
console.log(`${greeter.join(",", ...empty)}|`);
console.log(`${greeter.join("", "x", ...words.slice(1))}`);

const nums = [4, 9, 2];
console.log(`${counter.add(...nums)} ${counter.add(10, ...nums)} ${counter.calls}`);
