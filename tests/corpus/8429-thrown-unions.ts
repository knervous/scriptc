// A thrown value whose type is a union reaches `catch` as the value itself: a text, a number, an instance, undefined.
class Odd extends Error { code = 7; }
class Base { y = 1; }
class Plain extends Base { x = 4; }
const show = (name: string, run: () => void): void => {
  try { run(); } catch (error) { console.log(name, typeof error, error instanceof Error, error instanceof Odd, error instanceof Plain, String(error), error === "text", error === 5); }
};
const pick = (i: number): string | number => (i === 0 ? "text" : 5);
const pickError = (i: number): Error | string => (i === 0 ? new Odd("odd") : "text");
const pickPlain = (i: number): Plain | undefined => (i === 0 ? new Plain() : undefined);
const pickRecord = (i: number): { a: number } | null => (i === 0 ? { a: 1 } : null);
const pickMany = (i: number): boolean | Error | null | undefined => [true, new Error("e"), null, undefined][i];
for (const i of [0, 1]) {
  show("text or number", () => { throw pick(i); });
  show("error or text", () => { throw pickError(i); });
  show("optional class", () => { throw pickPlain(i); });
  show("record or null", () => { throw pickRecord(i); });
}
for (const i of [0, 1, 2, 3]) show("many", () => { throw pickMany(i); });
const rejected = (i: number): Promise<never> => Promise.reject(pickError(i));
for (const i of [0, 1]) rejected(i).catch((error: unknown) => console.log("rejected", typeof error, error instanceof Odd, String(error)));
const run = async (i: number): Promise<void> => { throw pickError(i); };
for (const i of [0, 1]) run(i).then(() => {}, (error: unknown) => console.log("async", typeof error, error instanceof Odd, String(error)));
const pickList = (i: number): string[] | number => (i === 0 ? ["a", "b"] : 5);
for (const i of [0, 1]) show("list or number", () => { throw pickList(i); });
const kept = { a: 1 };
const keep = (i: number): { a: number } | string => (i === 0 ? kept : "text");
const same = (a: unknown, b: unknown): boolean => a === b;
try { throw keep(0); } catch (error) { console.log("kept", same(error, kept)); }
function* steps(): Generator<number, void, undefined> { try { yield 1; } catch (error) { console.log("generator", typeof error, String(error)); } }
for (const i of [0, 1]) { const run = steps(); run.next(); run.throw(pick(i)); }
