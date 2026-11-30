// @options: {"npmStatic": ["raceu"]}
// @native-only: engine dyn refuses the untyped Promise<any> itself (SC2009), a separate gap; the page programs that meet this build native
import { run } from "./npm-promise-race-untyped-lib/entry.ts";
run();
