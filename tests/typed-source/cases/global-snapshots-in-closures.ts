/// <reference types="node" />
// A const snapshot of a global that both the page and Node declare, read inside a closure. React's scheduler keeps
// `performance` this way: `const localPerformance = performance; getCurrentTime = () => localPerformance.now();`.
let getCurrentTime: () => number;
const hasPerformanceNow = typeof performance === "object" && typeof performance.now === "function";
if (hasPerformanceNow) {
  const localPerformance = performance;
  getCurrentTime = () => localPerformance.now();
} else {
  const localDate = Date;
  const initialTime = localDate.now();
  getCurrentTime = () => localDate.now() - initialTime;
}
const t = getCurrentTime();
console.log(typeof t, t >= 0, getCurrentTime() >= t);

const clock = performance;
function elapsedSince(start: number): boolean {
  return clock.now() >= start;
}
console.log(elapsedSince(t));

function report(): void {
  const localConsole = console;
  const say = (line: string) => localConsole.log(line);
  say("logged through a snapshot");
}
report();
