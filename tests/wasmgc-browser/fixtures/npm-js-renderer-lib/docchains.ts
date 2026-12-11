import { chains } from "docchains";
const say = (...a: unknown[]): void => console.log(a.map(String).join(" "));
void chains(say).then(() => say("done"), (e: unknown) => say("failed", e));
