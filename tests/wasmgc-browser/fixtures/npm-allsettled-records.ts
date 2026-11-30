// @options: {"npmStatic": ["settledrec"]}
// The records of Promise.allSettled over an array literal in untyped code, read field by field (status, value, reason).
// Under engine dyn this built an invalid module (a record field typed any checked as the native dyn value).
import { run } from "./npm-allsettled-records-lib/entry.ts";
run();
