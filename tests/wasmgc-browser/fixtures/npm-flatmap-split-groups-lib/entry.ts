import { buildParts } from "splitgroups";
export function run(): void {
  const packets = [{ id: 1, flipped: false }, { id: 2, flipped: true }, { id: 3, flipped: false }];
  console.log(buildParts(packets, null).join(" "));
  console.log(buildParts(packets, (part: { id: number }[]) => [part.slice(0, 1), part.slice(1)]).join(" "));
}
