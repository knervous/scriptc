import { partial, span, sweep } from "tuplem";
export function run(): void {
  console.log(sweep([3, -1.5, 8, 0.25], 40));
  console.log(partial(2.5));
  const [a, b, c, d] = span(-4, 10, 0.75);
  console.log([a, b, c, d].join(" "));
}
