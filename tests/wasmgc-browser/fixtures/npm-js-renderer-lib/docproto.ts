import { float, protoTest } from "docproto";
const say = (...a: unknown[]): void => console.log(a.map(String).join(" "));
try { protoTest(say); } catch (e) { say("failed", e); }
say(float(8).x.describe());
