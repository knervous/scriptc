import { tm } from "docasync";
const say = (...a: unknown[]): void => console.log(a.map(String).join(" "));
void tm(say).then(() => say("done"), (e: unknown) => say("failed", e));
