// Code behind a constant that is false in the source: it may hold what does not compile.
const TRACK = false, SHOW: boolean = false;
let seen = "start";
if (TRACK) {
  const key = "tracked";
  seen = String(new class { mark(x: object): unknown { return (x as any)[key]; } }().mark({}));
} else seen = "off";
if (SHOW) seen += " shown";
console.log(seen);

// A class made only there is not one of an interface's classes.
interface Tracker { track(x: object): void }
class Counting implements Tracker { count = 0; track(x: object): void { this.count++; } }
let tracker: Tracker | null = null;
function setTracker(t: Tracker | null): void { tracker = t; }
if (TRACK) setTracker(new class implements Tracker { track(x: object): void { (x as any)["seen"] = true; } });
function made<T extends object>(x: T): T { tracker?.track(x); return x; }
made({});
const counting = new Counting();
if (seen === "off") setTracker(counting);
made([1]); made({ a: 1 });
console.log(counting.count);
