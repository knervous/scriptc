import { run } from "dociter";
run((...a: unknown[]): void => console.log(a.map(String).join(" ")));
