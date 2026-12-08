// A record handed to a page function keeps its numbers: NaN, the infinities and -0 are not JSON's null and 0.
interface Range { low: number; high: number; steps: number[] }
const range: Range = { low: NaN, high: -Infinity, steps: [Infinity, -0] };
const copy: any = structuredClone(range);
console.log(copy.low, copy.high, copy.steps[0], Object.is(copy.steps[1], -0), copy.steps.length);
