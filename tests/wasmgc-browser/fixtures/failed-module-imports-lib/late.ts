import { count } from "./count.ts";
count.late++;
export const title = `late ${count.late}`;
