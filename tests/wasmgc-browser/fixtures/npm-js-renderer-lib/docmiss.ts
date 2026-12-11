import { misses } from "docmiss";
misses((...a: unknown[]): void => console.log(a.map(String).join(" ")));
