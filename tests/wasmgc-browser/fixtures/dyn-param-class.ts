// Module-private JavaScript functions whose parameter is one class at every call site: the positive case (an Euler
// proxy's closures over its quaternion parameter), and the cases that must stay dynamic (an escaped function, a
// subclass at one site, undefined and an omitted argument, a reassigned parameter, two classes, .call and arguments).
// @native-any-only: an npm-static package typed from its JavaScript, reached through TS any
// @options: {"npmStatic": ["paramclass"]}
import { run } from "./dyn-param-class-lib/entry.ts";
run();
