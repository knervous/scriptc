import { coordinate, prot2 } from "docproto2";
const say = (...a: unknown[]): void => console.log(a.map(String).join(" "));
prot2(say);
say(coordinate.sub(coordinate).describe());
