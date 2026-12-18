// await adopts a thenable as JavaScript's Promise Resolve steps do: an object or a function whose `then` is callable
// settles the await through that `then` (a class instance, a rejecting one, and a function value with a `then`
// property); a `then` that is not callable leaves the value itself.
import { adoptAll } from "./await-thenable-adoption-helper.js";

async function main(): Promise<void> {
  await adoptAll((line: string) => console.log(line));
}

main();
