import { reader } from "./reader.ts";
export interface Props { style?: string; title: string }
export function styleOf(props: Props): string {
  const style = props[STYLE] as string | undefined;
  return style === undefined ? `none (${reader})` : style;
}
export function take(slots: string[]): string {
  if (next >= slots.length) return "past the end";
  const slot = slots[next];
  next++;
  return slot!;
}
export function peek(slots: string[]): string {
  const slot = slots[next];
  return slot ?? "absent";
}
const STYLE = "style";
let next = 0;
