// A record with an optional field of a page type goes through untyped code into a second record type: the field that was
// left out still fits, beside other members of the union too.
export {};
interface Given { value?: string; el?: HTMLElement; inner?: { el?: HTMLElement; n: number } }
interface Taken { value?: string; el?: HTMLElement; inner?: { el?: HTMLElement; n: number }; more?: number }
interface Other { text: string; el: HTMLElement }

const api = { create: ((options?: Taken) => `${options!.value} ${options!.more} ${options!.el === undefined} ${options!.inner?.n}`) as any } as { create(options?: Given): string };
console.log(api.create({ value: "x" }));
console.log(api.create({ value: "y", inner: { n: 3 } }));

const which = (it: Taken | Other | string | undefined) =>
  it === undefined ? "none" : typeof it === "string" ? `text ${it}` : "text" in it ? `other ${it.text}` : `taken ${it.value}`;
const untyped: any = which;
const given: Given = { value: "z" };
console.log(untyped(given), untyped("s"), untyped(undefined));
console.log(untyped(JSON.parse('{"value":"j","more":2}')));
