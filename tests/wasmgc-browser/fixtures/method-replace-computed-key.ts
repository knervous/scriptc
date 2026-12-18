// A method of an untyped class replaced through a write under a key the program computes at run time, through
// receivers that can hold a class instance: `any`, `object` seen as a dictionary, a `Record<string, any>` view, a
// subclass that declares a string index signature, and an anonymous class. Calls through the instance's own type
// reach the replacement, as in Node. A dictionary write on a `Record<string, unknown>` and a record field named
// `prototype` in the same program replace nothing.
import { Bell, Gong } from "./method-replace-computed-key-helper.js";
class Chime extends Bell {
  [slot: string]: unknown;
  tone(): string { return "soft"; }
}
const part = (a: string, b: string): string => a + b;
const first = new Bell(), second = new Bell(), third = new Bell(), fourth = new Chime(), fifth = new Gong(), plain = new Bell();
(first as any)[part("ri", "ng")] = () => "clang";
const seen: object = second;
(seen as Record<string, unknown>)[part("ti", "mes")] = (n: number) => n * 10;
const view: Record<string, any> = third;
view[part("ri", "ng")] = () => "bong";
fourth[part("ri", "ng")] = () => "chime";
const gong: Record<string, any> = fifth;
gong[part("ri", "ng")] = () => "boom";
const settings: Record<string, unknown> = { volume: 3 };
const changes: Record<string, unknown> = JSON.parse('{"volume":5,"muted":true}');
for (const key of Object.keys(changes)) settings[key] = changes[key];
const placed: { id: string; prototype: { size: number } } = { id: "a", prototype: { size: 1 } };
placed.prototype = { size: 2 };
console.log(first.ring(), second.ring(), third.ring(), fourth.ring(), fifth.ring(), plain.ring());
console.log(first.times(2), second.times(2), plain.times(2), fourth.tone());
console.log(JSON.stringify(settings), placed.prototype.size, Object.keys(first).join(","), typeof view.ring);
