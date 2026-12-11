import { more, nodes } from "docnodes";
const say = (...a: unknown[]): void => console.log(a.map(String).join(" "));
nodes(say);
void more(say).then(() => say("done"), (e: unknown) => say("failed", e));
