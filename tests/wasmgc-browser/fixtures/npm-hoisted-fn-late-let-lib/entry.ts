import { Pi } from "stratalib";
export function run(): void {
  const children = [{ id: "a", hidden: false }, { id: "b", hidden: true }, { id: "c", hidden: false }];
  const lines: string[] = [];
  const handle = Pi({ container: { children }, state: () => ({ mode: "gpu" }) }, { log: (line: string) => lines.push(line) });
  queueMicrotask(() => {
    handle.stop();
    console.log(lines.join(" | "));
  });
}
