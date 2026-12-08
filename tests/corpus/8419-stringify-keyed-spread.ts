// JSON.stringify of a dictionary spread with one key added at run time: a numeric key beside `Record<string, T>` leaves
// the literal the checker's type `{}`, but it holds every key.
interface Pose { x: number; y: number }
const stored = (): Record<string, Pose> => ({ "1": { x: 1, y: 2 }, "3": { x: 5, y: 6 } });
function save(slot: number, pose: Pose): string {
  return JSON.stringify({ ...stored(), [slot]: pose });
}
console.log(save(5, { x: 3, y: 4 }));
console.log(save(3, { x: 0, y: 0 }));
const keysOf = (value: unknown): string => Object.keys(value as object).join();
const slot: number = Number("7");
console.log(keysOf({ ...stored(), [slot]: { x: 1, y: 1 } }));
