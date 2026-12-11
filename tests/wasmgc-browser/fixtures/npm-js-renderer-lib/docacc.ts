import { covers, gone } from "docacc";
covers((...a: unknown[]): void => console.log(a.map(String).join(" ")));
gone((...a: unknown[]): void => console.log(a.map(String).join(" ")));
