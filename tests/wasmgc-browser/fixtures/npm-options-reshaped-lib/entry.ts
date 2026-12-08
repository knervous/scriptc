import { change, rules, strip } from "optshape";
interface Options { message?: string; n: number; error?: string }
export function run(): void {
  const options: Options = { message: "m", n: 1 };
  console.log(change(options, (seen: Options) => { seen.n += 4; return seen === options; }));
  console.log(options.n, options.error, options.message, JSON.stringify(options), Object.keys(options).join());
  console.log(rules.check((s: string) => s.length > 2, { message: "short" }), rules.check((s: string) => s.length > 0, { message: "long" }));
  const frozen: Options = Object.freeze({ message: "kept", n: 2 });
  console.log(strip(frozen), JSON.stringify(frozen));
}
