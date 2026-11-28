import { early, Lights } from "tafield";
export function run(): void {
  const l = new Lights();
  l.grow(2);
  console.log(l.update(1.5));
  console.log(l.update(2));
  console.log(early());
}
