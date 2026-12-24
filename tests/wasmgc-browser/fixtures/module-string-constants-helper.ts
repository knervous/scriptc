export const BANNER = `fn main() {
  return;
}`;
export const GREETING = "hello";
export const KEY = "dynamic-key";
export const JOINED = `[${GREETING}, ${KEY}]`;
export let current = "first";
export class Labels { static readonly FIRST = "one"; static second = "two"; }
export function rename(to: string): void { current = to; }
export function describe(): string { return `${GREETING} from ${current}`; }
