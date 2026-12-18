import { useRef } from "pagehooks";

export function main(): void {
  const pending = useRef(new Map<string, number>());
  console.log(pending.current.size === 0 ? "empty" : "full");
  const filled = useRef(new Map<string, number>([["a", 1], ["b", 2]]));
  console.log(`size ${filled.current.size}`);
}
