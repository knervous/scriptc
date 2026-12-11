import { protos } from "docprim";
protos((...a: unknown[]): void => console.log(a.map(String).join(" ")));
