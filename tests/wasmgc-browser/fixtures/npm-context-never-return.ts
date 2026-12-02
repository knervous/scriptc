// @options: {"npmStatic": ["tabsui"]}
// A compiled-in JavaScript function whose checker-inferred return is never (a context created from undefined, read and
// guarded: A UI library's Tabs `useTabs`), called with a typed argument, returns the value the provider stored.
import { run } from "./npm-context-never-return-lib/entry.ts";
run();
