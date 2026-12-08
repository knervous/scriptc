// A class extending a generic class it names through a namespace import.
import * as events from "./namespace-generic-base-lib/events.ts";

class Keys extends events.Emitter<{ key: string }> {
  last = "";
  press(key: string): void { this.last = key; this.fire({ key }); }
}
class Counts extends events.Emitter<number> {}

const keys = new Keys(), heard: string[] = [];
keys.on((e) => { heard.push(e.key); });
keys.press("x");
keys.press("y");
const counts = new Counts();
counts.on((n) => { heard.push(String(n + 1)); });
counts.fire(2);
console.log(heard.join(), keys.last, keys instanceof events.Emitter);
